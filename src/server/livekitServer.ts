import crypto from 'node:crypto';
import fs from 'node:fs';
import type http from 'node:http';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { AccessToken, TrackSource } from 'livekit-server-sdk';
import WebSocket, { WebSocketServer, type RawData } from 'ws';

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const LIVEKIT_PROXY_PREFIX = '/api/livekit-signal';
const ROOM_ID_RE = /^[A-Za-z0-9_-]{1,80}$/;

interface VerifiedFirebaseUser {
  uid: string;
  name?: string;
  email?: string;
}

interface ValidatedLiveKitConfig {
  wsOrigin: string;
  httpOrigin: string;
  isTlsUpstream: boolean;
  apiKey: string;
  apiSecret: string;
}

let cachedFirebaseProjectId: string | null = null;
let cachedGoogleCerts: { certs: Record<string, string>; expiresAt: number } | null = null;

function getFirebaseProjectId(): string {
  if (cachedFirebaseProjectId) return cachedFirebaseProjectId;
  try {
    const configPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
    const parsed = JSON.parse(fs.readFileSync(configPath, 'utf8')) as { projectId?: string };
    if (typeof parsed.projectId === 'string' && parsed.projectId.trim()) {
      cachedFirebaseProjectId = parsed.projectId.trim();
      return cachedFirebaseProjectId;
    }
  } catch {
    // Fall through
  }
  return '';
}

function base64UrlDecodeToBuffer(segment: string): Buffer {
  const padded = segment.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (cachedGoogleCerts && now < cachedGoogleCerts.expiresAt) {
    return cachedGoogleCerts.certs;
  }

  const resp = await fetch(GOOGLE_CERTS_URL, {
    headers: { Accept: 'application/json' },
  });
  if (!resp.ok) {
    throw new Error(`Failed to fetch Firebase public certificates (${resp.status})`);
  }

  const certs = (await resp.json()) as Record<string, string>;
  const cacheControl = resp.headers.get('cache-control') || '';
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/i);
  const ttlSec = maxAgeMatch ? Math.min(21_600, Math.max(60, Number(maxAgeMatch[1]))) : 3600;

  cachedGoogleCerts = {
    certs,
    expiresAt: now + ttlSec * 1000,
  };
  return certs;
}

/**
 * Cryptographically verifies a Firebase Auth ID Token (RS256) against Google's
 * official X.509 certificates without requiring IAM or Firebase Admin credentials.
 */
export async function verifyFirebaseIdToken(idToken: string): Promise<VerifiedFirebaseUser | null> {
  const projectId = getFirebaseProjectId();
  if (!projectId || !idToken || idToken.length > 8192) return null;

  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    name?: string;
    email?: string;
  };

  try {
    header = JSON.parse(base64UrlDecodeToBuffer(parts[0]).toString('utf8'));
    payload = JSON.parse(base64UrlDecodeToBuffer(parts[1]).toString('utf8'));
  } catch {
    return null;
  }

  if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) {
    return null;
  }

  const nowSec = Math.floor(Date.now() / 1000);
  if (payload.aud !== projectId) return null;
  if (payload.iss !== `https://securetoken.google.com/${projectId}`) return null;
  if (typeof payload.sub !== 'string' || !payload.sub.trim() || payload.sub.length > 128) return null;
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;

  let certs: Record<string, string>;
  try {
    certs = await fetchGooglePublicCerts();
  } catch {
    return null;
  }

  let pem = certs[header.kid];
  if (!pem) {
    // Key may have rotated; force a single refresh
    cachedGoogleCerts = null;
    try {
      certs = await fetchGooglePublicCerts();
      pem = certs[header.kid];
    } catch {
      return null;
    }
  }
  if (!pem) return null;

  try {
    const verifier = crypto.createVerify('RSA-SHA256');
    verifier.update(`${parts[0]}.${parts[1]}`);
    verifier.end();
    const signature = base64UrlDecodeToBuffer(parts[2]);
    if (!verifier.verify(pem, signature)) {
      return null;
    }
  } catch {
    return null;
  }

  return {
    uid: payload.sub.trim(),
    name: typeof payload.name === 'string' ? payload.name.trim() : undefined,
    email: typeof payload.email === 'string' ? payload.email.trim() : undefined,
  };
}

function isDisallowedHost(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (!lower) return true;
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower === '::1' ||
    lower === '0.0.0.0' ||
    lower.startsWith('fe80:') ||
    lower.startsWith('fc') ||
    lower.startsWith('fd')
  ) {
    return true;
  }

  // Block IPv4 loopback, private, and cloud metadata ranges (SSRF protection)
  const ipv4Match = lower.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (ipv4Match) {
    const [a, b] = [Number(ipv4Match[1]), Number(ipv4Match[2])];
    if (a === 127 || a === 10 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 192 && b === 168) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
  }
  return false;
}

export function getValidatedLiveKitConfig(): ValidatedLiveKitConfig | null {
  const rawUrl = (process.env.LIVEKIT_URL ?? '').trim();
  const apiKey = (process.env.LIVEKIT_API_KEY ?? '').trim();
  const apiSecret = (process.env.LIVEKIT_API_SECRET ?? '').trim();

  if (!rawUrl || !apiKey || !apiSecret) return null;

  // Normalize bare IP/host (e.g. "135.126.204.236" -> "ws://135.126.204.236:7880")
  let normalizedUrl = rawUrl;
  if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(normalizedUrl)) {
    const withoutSlashes = normalizedUrl.replace(/^\/+|\/+$/g, '');
    const hasPort = /:\d+$/.test(withoutSlashes);
    normalizedUrl = `ws://${withoutSlashes}${hasPort ? '' : ':7880'}`;
  }

  let parsed: URL;
  try {
    parsed = new URL(normalizedUrl);
  } catch {
    return null;
  }

  if (!['ws:', 'wss:', 'http:', 'https:'].includes(parsed.protocol)) {
    return null;
  }
  if (isDisallowedHost(parsed.hostname)) {
    return null;
  }

  const isTlsUpstream = parsed.protocol === 'wss:' || parsed.protocol === 'https:';
  const defaultPort = !parsed.port && !isTlsUpstream ? '7880' : parsed.port;
  const hostWithPort = defaultPort ? `${parsed.hostname}:${defaultPort}` : parsed.hostname;
  const wsOrigin = `${isTlsUpstream ? 'wss' : 'ws'}://${hostWithPort}`;
  const httpOrigin = `${isTlsUpstream ? 'https' : 'http'}://${hostWithPort}`;

  return {
    wsOrigin,
    httpOrigin,
    isTlsUpstream,
    apiKey,
    apiSecret,
  };
}

function sanitizeDisplayName(value: unknown, fallback: string): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, 60);
  return cleaned || fallback;
}

function toSafeCloseCode(code?: number): number | undefined {
  if (typeof code !== 'number') return undefined;
  if (code < 1000 || code >= 5000) return 1000;
  if (code === 1004 || code === 1005 || code === 1006 || code === 1015) return 1000;
  return code;
}

function extractBearer(req: Request): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader !== 'string' || !authHeader.startsWith('Bearer ')) return '';
  return authHeader.slice(7).trim();
}

export function registerLiveKitRoutesAndProxy(app: Express, httpServer: http.Server): void {
  /**
   * GET /api/livekit/health
   * Secret-free end-to-end verification that LIVEKIT_URL is reachable and
   * LIVEKIT_API_KEY + LIVEKIT_API_SECRET sign tokens accepted by the LiveKit server.
   */
  app.get('/api/livekit/health', async (_req: Request, res: Response) => {
    const config = getValidatedLiveKitConfig();
    if (!config) {
      res.status(503).json({
        ok: false,
        configured: false,
        upstreamReachable: false,
        credentialsValid: false,
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 7000);
    try {
      const probeToken = new AccessToken(config.apiKey, config.apiSecret, {
        identity: `healthcheck_${crypto.randomBytes(4).toString('hex')}`,
        ttl: '1m',
      });
      probeToken.addGrant({
        roomJoin: true,
        room: 'lammatna_healthcheck',
        canPublish: false,
        canSubscribe: false,
      });
      const jwt = await probeToken.toJwt();
      const params = new URLSearchParams({
        access_token: jwt,
        protocol: '15',
        sdk: 'js',
        version: '2.18.0',
      });
      const upstream = await fetch(`${config.httpOrigin}/rtc/validate?${params.toString()}`, {
        method: 'GET',
        signal: controller.signal,
      });
      const upstreamBody = (await upstream.text()).trim().slice(0, 120);
      const credentialsValid = upstream.status === 200;
      res.status(credentialsValid ? 200 : 502).json({
        ok: credentialsValid,
        configured: true,
        upstreamReachable: true,
        credentialsValid,
        upstreamStatus: upstream.status,
        ...(credentialsValid ? {} : { upstreamReason: upstreamBody }),
      });
    } catch {
      res.status(502).json({
        ok: false,
        configured: true,
        upstreamReachable: false,
        credentialsValid: false,
      });
    } finally {
      clearTimeout(timer);
    }
  });

  /**
   * POST /api/livekit/token
   * Mints a signed LiveKit audio-only JWT for an authenticated Firebase user.
   * When the LiveKit server runs on plain ws://, automatically routes browser
   * signaling over same-origin wss://.../api/livekit-signal to prevent Mixed Content errors.
   */
  app.post('/api/livekit/token', async (req: Request, res: Response) => {
    const idToken = extractBearer(req);
    const verifiedUser = await verifyFirebaseIdToken(idToken);
    if (!verifiedUser) {
      res.status(401).json({
        ok: false,
        error: 'يجب تسجيل الدخول بحسابك أولاً للاتصال بالصوت المباشر.',
      });
      return;
    }

    const config = getValidatedLiveKitConfig();
    if (!config) {
      res.status(503).json({
        ok: false,
        code: 'LIVEKIT_NOT_CONFIGURED',
        error:
          'سيرفر الصوت LiveKit غير مهيأ بعد — يرجى إضافة LIVEKIT_URL و LIVEKIT_API_KEY و LIVEKIT_API_SECRET في إعدادات الأسرار (Secrets).',
      });
      return;
    }

    const rawRoomId = typeof req.body?.roomId === 'string' ? req.body.roomId.trim() : '';
    if (!ROOM_ID_RE.test(rawRoomId)) {
      res.status(400).json({ ok: false, error: 'معرّف الغرفة غير صالح.' });
      return;
    }

    const roomName = `lammatna_${rawRoomId}`;
    const participantName = sanitizeDisplayName(
      req.body?.participantName,
      verifiedUser.name || 'عضو لمتنا'
    );

    try {
      const accessToken = new AccessToken(config.apiKey, config.apiSecret, {
        identity: verifiedUser.uid,
        name: participantName,
        ttl: '2h',
      });

      accessToken.addGrant({
        roomJoin: true,
        room: roomName,
        canPublish: true,
        canSubscribe: true,
        canPublishData: true,
        canPublishSources: [TrackSource.MICROPHONE],
      });

      const jwt = await accessToken.toJwt();

      // Determine browser-safe signaling URL:
      // - If LiveKit VPS already has TLS (wss://), connect directly.
      // - If LiveKit VPS uses plain ws://, route signaling through our same-origin WSS proxy.
      let wsUrl = config.wsOrigin;
      if (!config.isTlsUpstream) {
        const forwardedProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http')
          .split(',')[0]
          .trim()
          .toLowerCase();
        const host = req.get('host');
        if (host) {
          const scheme = forwardedProto === 'https' ? 'wss' : 'ws';
          wsUrl = `${scheme}://${host}${LIVEKIT_PROXY_PREFIX}`;
        }
      }

      res.json({
        ok: true,
        token: jwt,
        wsUrl,
        roomName,
        identity: verifiedUser.uid,
      });
    } catch (err) {
      console.error('Failed to mint LiveKit token:', err);
      res.status(500).json({ ok: false, error: 'تعذر إنشاء تذكرة الاتصال الصوتي.' });
    }
  });

  /**
   * GET /api/livekit-signal/rtc/validate and /api/livekit-signal/rtc/v1/validate
   * Read-only pre-flight validate proxy strictly pinned to server-configured LiveKit host.
   */
  app.get(
    [`${LIVEKIT_PROXY_PREFIX}/rtc/validate`, `${LIVEKIT_PROXY_PREFIX}/rtc/v1/validate`],
    async (req: Request, res: Response) => {
      const config = getValidatedLiveKitConfig();
      if (!config) {
        res.status(503).send('LiveKit not configured');
        return;
      }

      const parsedIncoming = new URL(req.originalUrl, 'http://localhost');
      const upstreamPath = parsedIncoming.pathname.slice(LIVEKIT_PROXY_PREFIX.length);
      if (upstreamPath !== '/rtc/validate' && upstreamPath !== '/rtc/v1/validate') {
        res.status(403).send('Forbidden');
        return;
      }
      const targetUrl = `${config.httpOrigin}${upstreamPath}${parsedIncoming.search}`;

      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 8000);
      try {
        const headers: Record<string, string> = {};
        if (typeof req.headers.authorization === 'string' && req.headers.authorization) {
          headers.authorization = req.headers.authorization;
        }
        const upstream = await fetch(targetUrl, {
          method: 'GET',
          headers,
          signal: controller.signal,
        });
        const text = await upstream.text();
        res.status(upstream.status).type('text/plain').send(text);
      } catch {
        res.status(502).send('LiveKit signaling upstream unavailable');
      } finally {
        clearTimeout(timer);
      }
    }
  );

  /**
   * Same-origin WebSocket signaling proxy for /api/livekit-signal/rtc
   * Bridges HTTPS/WSS browser signaling cleanly to plain ws:// LiveKit VPS servers.
   * WebRTC audio media continues encrypted directly via DTLS-SRTP over VPS ICE ports.
   */
  const wss = new WebSocketServer({ noServer: true, maxPayload: 2 * 1024 * 1024 });

  httpServer.on('upgrade', (req, socket, head) => {
    const rawUrl = req.url || '';
    if (!rawUrl.startsWith(`${LIVEKIT_PROXY_PREFIX}/rtc`)) {
      return;
    }

    const config = getValidatedLiveKitConfig();
    if (!config) {
      socket.write('HTTP/1.1 503 Service Unavailable\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    let parsedReqUrl: URL;
    try {
      parsedReqUrl = new URL(rawUrl, 'http://localhost');
    } catch {
      socket.write('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    if (!parsedReqUrl.searchParams.get('access_token') && !req.headers.authorization) {
      socket.write('HTTP/1.1 401 Unauthorized\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const upstreamPath = parsedReqUrl.pathname.slice(LIVEKIT_PROXY_PREFIX.length);
    if (upstreamPath !== '/rtc' && upstreamPath !== '/rtc/v1') {
      socket.write('HTTP/1.1 403 Forbidden\r\nConnection: close\r\n\r\n');
      socket.destroy();
      return;
    }

    const upstreamUrl = `${config.wsOrigin}${upstreamPath}${parsedReqUrl.search}`;
    const upstreamHeaders: Record<string, string> = {};
    if (typeof req.headers.authorization === 'string' && req.headers.authorization) {
      upstreamHeaders.authorization = req.headers.authorization;
    }

    wss.handleUpgrade(req, socket, head, (clientWs) => {
      const upstreamWs = new WebSocket(upstreamUrl, {
        handshakeTimeout: 10_000,
        perMessageDeflate: false,
        headers: upstreamHeaders,
      });

      const pendingToUpstream: Array<{ data: RawData; isBinary: boolean }> = [];

      const closeBoth = (code?: number, reason?: Buffer | string) => {
        const safeCode = toSafeCloseCode(code);
        const reasonStr = typeof reason === 'string' ? reason : reason ? reason.toString('utf8').slice(0, 120) : '';
        try {
          if (clientWs.readyState === WebSocket.OPEN || clientWs.readyState === WebSocket.CONNECTING) {
            clientWs.close(safeCode, reasonStr);
          }
        } catch {
          clientWs.terminate();
        }
        try {
          if (upstreamWs.readyState === WebSocket.OPEN || upstreamWs.readyState === WebSocket.CONNECTING) {
            upstreamWs.close(safeCode, reasonStr);
          }
        } catch {
          upstreamWs.terminate();
        }
      };

      upstreamWs.on('open', () => {
        while (pendingToUpstream.length > 0 && upstreamWs.readyState === WebSocket.OPEN) {
          const next = pendingToUpstream.shift()!;
          upstreamWs.send(next.data, { binary: next.isBinary });
        }
      });

      upstreamWs.on('message', (data, isBinary) => {
        if (clientWs.readyState === WebSocket.OPEN) {
          clientWs.send(data, { binary: isBinary });
        }
      });

      clientWs.on('message', (data, isBinary) => {
        if (upstreamWs.readyState === WebSocket.OPEN) {
          upstreamWs.send(data, { binary: isBinary });
        } else if (upstreamWs.readyState === WebSocket.CONNECTING && pendingToUpstream.length < 64) {
          pendingToUpstream.push({ data, isBinary });
        }
      });

      upstreamWs.on('close', (code, reason) => closeBoth(code, reason));
      clientWs.on('close', (code, reason) => closeBoth(code, reason));

      upstreamWs.on('error', () => {
        closeBoth(1011, 'LiveKit upstream error');
      });
      clientWs.on('error', () => {
        closeBoth(1011, 'Client socket error');
      });
    });
  });
}
