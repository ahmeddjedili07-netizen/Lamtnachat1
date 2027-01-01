import React, { useEffect, useState } from 'react';
import { Gift } from 'lucide-react';
import {
  detectPackedAlphaLayout,
  resolveProxiedMediaUrl,
  setCachedAlphaLayout,
  setCachedNonAlpha,
} from './AlphaVideoPlayer';
import {
  getEncryptedThumb,
  getHotMediaUrl,
  getHotThumbSync,
  isGiftPlaybackBusy,
  onGiftPlaybackIdle,
  resolveEncryptedOrStreamUrl,
  saveEncryptedThumb,
} from '../services/secureMediaCache';

interface GiftVideoThumbnailProps {
  videoUrl: string;
  previewImageUrl?: string;
  fallbackImageUrl?: string;
  alt: string;
  className?: string;
}

const inflightThumbs = new Map<string, Promise<string | null>>();

const MAX_CONCURRENT = 2;
let activeExtractions = 0;
const pendingQueue: Array<() => void> = [];

function pumpExtractionQueue() {
  if (isGiftPlaybackBusy()) return;
  while (activeExtractions < MAX_CONCURRENT && pendingQueue.length > 0) {
    const next = pendingQueue.shift();
    if (next) next();
  }
}

onGiftPlaybackIdle(() => {
  pumpExtractionQueue();
});

function scheduleExtraction<T>(task: () => Promise<T>): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const run = () => {
      if (isGiftPlaybackBusy()) {
        pendingQueue.unshift(run);
        return;
      }
      activeExtractions++;
      task()
        .then(resolve, reject)
        .finally(() => {
          activeExtractions--;
          pumpExtractionQueue();
        });
    };
    if (!isGiftPlaybackBusy() && activeExtractions < MAX_CONCURRENT) {
      run();
    } else {
      pendingQueue.push(run);
    }
  });
}

function measureFrameEnergy(data: Uint8ClampedArray): { nonZeroRatio: number; avgLuma: number } {
  let nonZero = 0;
  let lumaSum = 0;
  const total = data.length / 4;
  for (let i = 0; i < data.length; i += 16) {
    const r = data[i];
    const g = data[i + 1];
    const b = data[i + 2];
    const luma = (r + g + b) / 3;
    lumaSum += luma;
    if (luma > 16) nonZero++;
  }
  const sampled = Math.max(1, Math.floor(total / 4));
  return { nonZeroRatio: nonZero / sampled, avgLuma: lumaSum / sampled };
}

function encodeCompactCanvas(canvas: HTMLCanvasElement): string {
  try {
    const webp = canvas.toDataURL('image/webp', 0.82);
    if (webp.startsWith('data:image/webp')) return webp;
  } catch {
    // fallback to png
  }
  return canvas.toDataURL('image/png');
}

function extractSingleThumbnail(videoUrl: string): Promise<string | null> {
  const hot = getHotThumbSync(videoUrl);
  if (hot) return Promise.resolve(hot);
  const existing = inflightThumbs.get(videoUrl);
  if (existing) return existing;

  const promise = (async (): Promise<string | null> => {
    // 1. Fast path: check encrypted IndexedDB thumbnail vault first (~4ms, ZERO video download!)
    const fromVault = await getEncryptedThumb(videoUrl);
    if (fromVault) return fromVault;

    // 2. Otherwise extract once via bounded queue (automatically pauses during live gift playback)
    return scheduleExtraction<string | null>(
      () =>
        new Promise<string | null>((resolve) => {
          const video = document.createElement('video');
          video.crossOrigin = 'anonymous';
          video.muted = true;
          video.defaultMuted = true;
          video.playsInline = true;
          video.setAttribute('playsinline', '');
          video.setAttribute('webkit-playsinline', '');
          video.preload = 'auto';

          const proxied = resolveProxiedMediaUrl(videoUrl);
          // If the full video is ALREADY decrypted in local cache, use the local blob: URL (0ms!)
          const hotVideo = getHotMediaUrl(videoUrl);
          let settled = false;
          let retriedDirect = false;
          let captured = false;

          const cleanup = () => {
            video.onloadedmetadata = null;
            video.onloadeddata = null;
            video.onseeked = null;
            video.ontimeupdate = null;
            video.onerror = null;
            try {
              video.pause();
              video.removeAttribute('src');
              video.load();
            } catch {
              // ignore
            }
          };

          const finish = (dataUrl: string | null) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timeoutId);
            cleanup();
            if (dataUrl) {
              void saveEncryptedThumb(videoUrl, dataUrl);
            }
            resolve(dataUrl);
          };

          const timeoutId = window.setTimeout(() => finish(null), 9000);

          const captureCurrentFrame = (allowDarkFallback: boolean): boolean => {
            if (settled || captured) return true;
            const vw = video.videoWidth;
            const vh = video.videoHeight;
            if (!vw || !vh || video.readyState < 2) return false;

            const sampleW = Math.min(280, vw);
            const sampleH = Math.max(8, Math.round((vh * sampleW) / vw));
            const srcCanvas = document.createElement('canvas');
            srcCanvas.width = sampleW;
            srcCanvas.height = sampleH;
            const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
            if (!srcCtx) {
              finish(null);
              return true;
            }

            try {
              srcCtx.drawImage(video, 0, 0, sampleW, sampleH);
              const imgData = srcCtx.getImageData(0, 0, sampleW, sampleH).data;
              const energy = measureFrameEnergy(imgData);

              // Skip pure black fade-in frames if video can advance slightly
              if (!allowDarkFallback && energy.nonZeroRatio < 0.03 && energy.avgLuma < 8) {
                return false;
              }

              const detected = detectPackedAlphaLayout(imgData, sampleW, sampleH);
              const outCanvas = document.createElement('canvas');
              const outCtx = outCanvas.getContext('2d');
              if (!outCtx) {
                finish(null);
                return true;
              }

              const TARGET = 152;
              if (detected) {
                const scaleX = vw / sampleW;
                const scaleY = vh / sampleH;
                setCachedAlphaLayout(
                  videoUrl,
                  {
                    rgbX: Math.round(detected.rgbX * scaleX),
                    rgbY: Math.round(detected.rgbY * scaleY),
                    rgbW: Math.max(1, Math.round(detected.rgbW * scaleX)),
                    rgbH: Math.max(1, Math.round(detected.rgbH * scaleY)),
                    alphaX: Math.round(detected.alphaX * scaleX),
                    alphaY: Math.round(detected.alphaY * scaleY),
                    alphaW: Math.max(1, Math.round(detected.alphaW * scaleX)),
                    alphaH: Math.max(1, Math.round(detected.alphaH * scaleY)),
                    alphaFirst: detected.alphaFirst,
                  },
                  vw,
                  vh,
                );

                const outW = TARGET;
                const outH = Math.max(1, Math.round((detected.rgbH * outW) / Math.max(1, detected.rgbW)));
                outCanvas.width = outW;
                outCanvas.height = outH;

                const rgbC = document.createElement('canvas');
                rgbC.width = outW;
                rgbC.height = outH;
                const rgbCtx = rgbC.getContext('2d', { willReadFrequently: true });
                const alphaC = document.createElement('canvas');
                alphaC.width = outW;
                alphaC.height = outH;
                const alphaCtx = alphaC.getContext('2d', { willReadFrequently: true });
                if (!rgbCtx || !alphaCtx) {
                  finish(null);
                  return true;
                }

                rgbCtx.drawImage(
                  video,
                  detected.rgbX * scaleX,
                  detected.rgbY * scaleY,
                  detected.rgbW * scaleX,
                  detected.rgbH * scaleY,
                  0,
                  0,
                  outW,
                  outH,
                );
                alphaCtx.drawImage(
                  video,
                  detected.alphaX * scaleX,
                  detected.alphaY * scaleY,
                  detected.alphaW * scaleX,
                  detected.alphaH * scaleY,
                  0,
                  0,
                  outW,
                  outH,
                );

                const rgbFrame = rgbCtx.getImageData(0, 0, outW, outH);
                const alphaFrame = alphaCtx.getImageData(0, 0, outW, outH);
                const rData = rgbFrame.data;
                const aData = alphaFrame.data;
                for (let i = 0; i < rData.length; i += 4) {
                  const luma = 0.299 * aData[i] + 0.587 * aData[i + 1] + 0.114 * aData[i + 2];
                  const t = Math.max(0, Math.min(1, (luma - 14) / (241 - 14)));
                  rData[i + 3] = Math.round(t * t * (3 - 2 * t) * 255);
                }
                outCtx.putImageData(rgbFrame, 0, 0);
                captured = true;
                finish(encodeCompactCanvas(outCanvas));
                return true;
              }

              // Non-alpha regular video thumbnail
              if (energy.nonZeroRatio >= 0.08 && energy.avgLuma >= 14) {
                setCachedNonAlpha(videoUrl);
              }
              const outW = TARGET;
              const outH = Math.max(1, Math.round((vh * outW) / vw));
              outCanvas.width = outW;
              outCanvas.height = outH;
              outCtx.drawImage(video, 0, 0, vw, vh, 0, 0, outW, outH);
              captured = true;
              finish(encodeCompactCanvas(outCanvas));
              return true;
            } catch {
              finish(null);
              return true;
            }
          };

          let seekedOnce = false;

          video.onloadedmetadata = () => {
            if (settled) return;
            const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 2;
            const target = Math.min(Math.max(dur * 0.5, 0.8), Math.max(0.25, dur - 0.15));
            if (!seekedOnce) {
              seekedOnce = true;
              try {
                video.currentTime = target;
              } catch {
                // ignore
              }
            }
            // CRITICAL for iOS Safari: briefly invoke muted play() so Safari actually decodes a frame!
            const p = video.play();
            if (p && typeof p.catch === 'function') {
              p.catch(() => {});
            }
          };

          video.onloadeddata = () => {
            if (settled) return;
            if (video.currentTime >= 0.2) {
              captureCurrentFrame(false);
            }
          };

          video.onseeked = () => {
            if (settled) return;
            if (!captureCurrentFrame(false)) {
              // Advance playback briefly to find a bright frame
              const p = video.play();
              if (p && typeof p.catch === 'function') {
                p.catch(() => {
                  captureCurrentFrame(true);
                });
              }
            }
          };

          video.ontimeupdate = () => {
            if (settled) return;
            if (video.currentTime >= 0.25) {
              if (captureCurrentFrame(video.currentTime >= 1.2)) {
                try {
                  video.pause();
                } catch {
                  // ignore
                }
              }
            }
          };

          video.onerror = () => {
            if (!retriedDirect && video.src !== videoUrl) {
              retriedDirect = true;
              video.src = videoUrl;
              video.load();
              return;
            }
            finish(null);
          };

          video.src = hotVideo || proxied;
          video.load();
          // Kick Safari decoder early
          const p = video.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {});
          }
        }),
    );
  })().finally(() => {
    inflightThumbs.delete(videoUrl);
  });

  inflightThumbs.set(videoUrl, promise);
  return promise;
}

/**
 * Renders an instant, crisp image icon for MP4 gifts:
 * - Static Storage preview image (cached encrypted on-device) if available
 * - Otherwise instant 0ms hit from encrypted local IndexedDB thumbnail vault
 * - Otherwise extracts 1 compact frame reliably on both iOS Safari and Desktop and persists it encrypted forever.
 */
export const GiftVideoThumbnail: React.FC<GiftVideoThumbnailProps> = ({
  videoUrl,
  previewImageUrl,
  fallbackImageUrl,
  alt,
  className = 'w-12 h-12 object-contain',
}) => {
  const effectivePreviewUrl = previewImageUrl || fallbackImageUrl;
  const [resolvedPreviewSrc, setResolvedPreviewSrc] = useState<string | null>(() => {
    if (effectivePreviewUrl) {
      return getHotMediaUrl(effectivePreviewUrl) || resolveProxiedMediaUrl(effectivePreviewUrl);
    }
    return null;
  });

  const [thumb, setThumb] = useState<string | null>(() =>
    effectivePreviewUrl ? null : getHotThumbSync(videoUrl),
  );

  // Cache static preview image encrypted on-device
  useEffect(() => {
    if (!effectivePreviewUrl) {
      setResolvedPreviewSrc(null);
      return;
    }
    let cancelled = false;
    const proxied = resolveProxiedMediaUrl(effectivePreviewUrl);
    setResolvedPreviewSrc(getHotMediaUrl(effectivePreviewUrl) || proxied);

    void resolveEncryptedOrStreamUrl(effectivePreviewUrl, proxied, undefined, true).then((res) => {
      if (!cancelled && res.url) {
        setResolvedPreviewSrc(res.url);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [effectivePreviewUrl]);

  // Resolve or extract thumbnail when no static preview image exists
  useEffect(() => {
    if (effectivePreviewUrl || !videoUrl) return;
    const hot = getHotThumbSync(videoUrl);
    if (hot) {
      setThumb(hot);
      return;
    }
    let cancelled = false;
    void extractSingleThumbnail(videoUrl).then((res) => {
      if (!cancelled && res) setThumb(res);
    });
    return () => {
      cancelled = true;
    };
  }, [videoUrl, effectivePreviewUrl]);

  if (effectivePreviewUrl && resolvedPreviewSrc) {
    return (
      <img
        src={resolvedPreviewSrc}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="eager"
        decoding="async"
        className={className}
      />
    );
  }

  if (thumb) {
    return (
      <img
        src={thumb}
        alt={alt}
        decoding="async"
        className={className}
      />
    );
  }

  return (
    <div className="w-12 h-12 rounded-xl bg-white/[0.06] border border-amber-300/15 flex items-center justify-center">
      <Gift className="w-5 h-5 text-amber-300/55" />
    </div>
  );
};
