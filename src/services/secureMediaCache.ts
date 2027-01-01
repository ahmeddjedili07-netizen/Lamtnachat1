/**
 * Encrypted & Obfuscated Local Device Media & Catalog Vault (IndexedDB + WebCrypto AES-GCM 256).
 *
 * Security design:
 * - Every cached URL (video, audio, SVGA, image, thumbnail, catalog) is mapped to an opaque
 *   SHA-256 hex key so no filenames, extensions, or Storage URLs are exposed in IndexedDB.
 * - All binary payloads are encrypted at rest with AES-GCM (256-bit) using a device-local
 *   non-extractable CryptoKey stored in IndexedDB. Raw blobs cannot be opened or reused outside the app.
 * - Decrypted media is served via short-lived in-memory blob: URLs for 0ms repeat playback.
 * - Automatic LRU eviction keeps storage bounded (~180 MB max) on mobile browsers.
 */

const DB_NAME = 'lamtna_vault_v1';
const DB_VERSION = 1;
const STORE_KEYS = 'vk';
const STORE_MEDIA = 'vm';
const STORE_THUMBS = 'vt';
const STORE_CATALOG = 'vc';

const DEVICE_KEY_ID = 'aes_master_v1';
const MAX_MEDIA_VAULT_BYTES = 180 * 1024 * 1024; // 180 MB LRU budget
const MAX_SINGLE_FILE_BYTES = 28 * 1024 * 1024; // 28 MB max per media file

const MIME_TO_CODE: Record<string, number> = {
  'video/mp4': 1,
  'audio/mpeg': 2,
  'application/octet-stream': 3,
  'image/png': 4,
  'image/webp': 5,
  'image/jpeg': 6,
  'video/webm': 7,
  'image/gif': 8,
};

const CODE_TO_MIME: Record<number, string> = {
  1: 'video/mp4',
  2: 'audio/mpeg',
  3: 'application/octet-stream',
  4: 'image/png',
  5: 'image/webp',
  6: 'image/jpeg',
  7: 'video/webm',
  8: 'image/gif',
};

interface EncryptedVaultRecord {
  id: string;
  iv: Uint8Array;
  cipher: ArrayBuffer;
  size: number;
  mc: number;
  at: number;
}

interface KeyRecord {
  id: string;
  key?: CryptoKey;
  salt?: Uint8Array;
}

// Hot in-memory caches for 0ms synchronous hits
const hotMediaBlobUrls = new Map<string, string>();
const hotThumbDataUrls = new Map<string, string>();
const inflightMediaSaves = new Map<string, Promise<string | null>>();
const inflightMediaReads = new Map<string, Promise<string | null>>();

let dbPromise: Promise<IDBDatabase | null> | null = null;
let masterKeyPromise: Promise<CryptoKey | null> | null = null;

// Playback priority gate: pause background prefetches while a live gift is playing
let playbackBusyCount = 0;
const busyListeners = new Set<() => void>();

export function setGiftPlaybackBusy(busy: boolean): void {
  if (busy) {
    playbackBusyCount++;
  } else {
    playbackBusyCount = Math.max(0, playbackBusyCount - 1);
  }
  if (playbackBusyCount === 0) {
    busyListeners.forEach((fn) => {
      try {
        fn();
      } catch {
        // ignore
      }
    });
  }
}

export function isGiftPlaybackBusy(): boolean {
  return playbackBusyCount > 0;
}

export function onGiftPlaybackIdle(cb: () => void): () => void {
  busyListeners.add(cb);
  return () => {
    busyListeners.delete(cb);
  };
}

function isCryptoSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof indexedDB !== 'undefined' &&
    Boolean(window.crypto?.subtle)
  );
}

function openVaultDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === 'undefined') return Promise.resolve(null);
  if (dbPromise) return dbPromise;

  dbPromise = new Promise<IDBDatabase | null>((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_KEYS)) {
          db.createObjectStore(STORE_KEYS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_MEDIA)) {
          const mediaStore = db.createObjectStore(STORE_MEDIA, { keyPath: 'id' });
          mediaStore.createIndex('at', 'at', { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_THUMBS)) {
          db.createObjectStore(STORE_THUMBS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_CATALOG)) {
          db.createObjectStore(STORE_CATALOG, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  return dbPromise;
}

function idbGet<T>(db: IDBDatabase, storeName: string, key: string): Promise<T | null> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readonly');
      const req = tx.objectStore(storeName).get(key);
      req.onsuccess = () => resolve((req.result as T) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function idbPut(db: IDBDatabase, storeName: string, value: unknown): Promise<boolean> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).put(value);
      tx.oncomplete = () => resolve(true);
      tx.onerror = () => resolve(false);
      tx.onabort = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

function idbDelete(db: IDBDatabase, storeName: string, key: string): Promise<void> {
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(storeName, 'readwrite');
      tx.objectStore(storeName).delete(key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

async function getMasterKey(): Promise<CryptoKey | null> {
  if (!isCryptoSupported()) return null;
  if (masterKeyPromise) return masterKeyPromise;

  masterKeyPromise = (async () => {
    const db = await openVaultDb();
    if (!db) return null;

    const existing = await idbGet<KeyRecord>(db, STORE_KEYS, DEVICE_KEY_ID);
    if (existing?.key) {
      return existing.key;
    }

    // Try generating a non-extractable AES-GCM 256-bit key stored natively in IndexedDB
    try {
      const key = await window.crypto.subtle.generateKey(
        { name: 'AES-GCM', length: 256 },
        false, // Non-extractable: raw key bytes cannot be exported even from DevTools
        ['encrypt', 'decrypt'],
      );
      const saved = await idbPut(db, STORE_KEYS, { id: DEVICE_KEY_ID, key });
      if (saved) return key;
    } catch {
      // Fallback below for browsers that cannot structured-clone CryptoKey
    }

    // Deterministic per-device PBKDF2 fallback with random stored salt
    try {
      let salt = existing?.salt;
      if (!salt) {
        salt = window.crypto.getRandomValues(new Uint8Array(16));
        await idbPut(db, STORE_KEYS, { id: DEVICE_KEY_ID, salt });
      }
      const enc = new TextEncoder();
      const seed = `${window.location.origin}::lamtna-vault-v1::${navigator.userAgent.slice(0, 48)}`;
      const baseKey = await window.crypto.subtle.importKey(
        'raw',
        enc.encode(seed),
        'PBKDF2',
        false,
        ['deriveKey'],
      );
      return await window.crypto.subtle.deriveKey(
        {
          name: 'PBKDF2',
          salt: salt as BufferSource,
          iterations: 45000,
          hash: 'SHA-256',
        },
        baseKey,
        { name: 'AES-GCM', length: 256 },
        false,
        ['encrypt', 'decrypt'],
      );
    } catch {
      return null;
    }
  })();

  return masterKeyPromise;
}

const hashCache = new Map<string, string>();

async function opaqueKeyFor(rawKey: string): Promise<string> {
  const cached = hashCache.get(rawKey);
  if (cached) return cached;

  if (isCryptoSupported()) {
    try {
      const bytes = new TextEncoder().encode(`lamtna::${rawKey}`);
      const digest = await window.crypto.subtle.digest('SHA-256', bytes);
      const hex = Array.from(new Uint8Array(digest))
        .map((b) => b.toString(16).padStart(2, '0'))
        .join('');
      const id = `v_${hex.slice(0, 40)}`;
      hashCache.set(rawKey, id);
      return id;
    } catch {
      // fall through
    }
  }

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b1;
  for (let i = 0; i < rawKey.length; i++) {
    const c = rawKey.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 0x01000193);
    h2 = Math.imul(h2 ^ (c + i), 0x85ebca6b);
  }
  const id = `v_${(h1 >>> 0).toString(16)}${(h2 >>> 0).toString(16)}_${rawKey.length}`;
  hashCache.set(rawKey, id);
  return id;
}

function inferMimeType(url: string, explicitMime?: string): string {
  if (explicitMime) {
    const clean = explicitMime.split(';')[0].trim().toLowerCase();
    if (MIME_TO_CODE[clean]) return clean;
  }
  const lower = url.toLowerCase();
  if (lower.includes('.mp4')) return 'video/mp4';
  if (lower.includes('.mp3')) return 'audio/mpeg';
  if (lower.includes('.webm')) return 'video/webm';
  if (lower.includes('.png')) return 'image/png';
  if (lower.includes('.webp')) return 'image/webp';
  if (lower.includes('.jpg') || lower.includes('.jpeg')) return 'image/jpeg';
  if (lower.includes('.gif')) return 'image/gif';
  return 'application/octet-stream';
}

async function encryptBuffer(
  plain: ArrayBuffer,
  mimeType: string,
  id: string,
): Promise<EncryptedVaultRecord | null> {
  const key = await getMasterKey();
  if (!key) return null;
  try {
    const iv = window.crypto.getRandomValues(new Uint8Array(12));
    const cipher = await window.crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, plain);
    return {
      id,
      iv,
      cipher,
      size: cipher.byteLength,
      mc: MIME_TO_CODE[mimeType] ?? 3,
      at: Date.now(),
    };
  } catch {
    return null;
  }
}

async function decryptRecord(rec: EncryptedVaultRecord): Promise<{ buffer: ArrayBuffer; mime: string } | null> {
  const key = await getMasterKey();
  if (!key) return null;
  try {
    const ivBuf = new Uint8Array(rec.iv);
    const buffer = await window.crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: ivBuf },
      key,
      rec.cipher,
    );
    return {
      buffer,
      mime: CODE_TO_MIME[rec.mc] ?? 'application/octet-stream',
    };
  } catch {
    return null;
  }
}

async function enforceMediaBudget(db: IDBDatabase, incomingBytes: number): Promise<void> {
  try {
    const records = await new Promise<Array<{ id: string; size: number; at: number }>>((resolve) => {
      const list: Array<{ id: string; size: number; at: number }> = [];
      const tx = db.transaction(STORE_MEDIA, 'readonly');
      const req = tx.objectStore(STORE_MEDIA).openCursor();
      req.onsuccess = () => {
        const cursor = req.result;
        if (!cursor) {
          resolve(list);
          return;
        }
        const val = cursor.value as EncryptedVaultRecord;
        list.push({ id: val.id, size: val.size || 0, at: val.at || 0 });
        cursor.continue();
      };
      req.onerror = () => resolve(list);
    });

    let total = records.reduce((acc, r) => acc + r.size, 0) + incomingBytes;
    if (total <= MAX_MEDIA_VAULT_BYTES) return;

    // Evict oldest accessed items first
    records.sort((a, b) => a.at - b.at);
    const target = MAX_MEDIA_VAULT_BYTES * 0.8;
    for (const r of records) {
      if (total <= target) break;
      await idbDelete(db, STORE_MEDIA, r.id);
      total -= r.size;
    }
  } catch {
    // ignore cleanup errors
  }
}

// ============================================================================
// PUBLIC MEDIA CACHE API (Videos, Companion Audio, SVGA, Images)
// ============================================================================

/** Synchronous 0ms lookup in hot memory cache. */
export function getHotMediaUrl(rawUrl: string): string | null {
  if (!rawUrl) return null;
  return hotMediaBlobUrls.get(rawUrl) ?? null;
}

/**
 * Checks memory -> encrypted IndexedDB vault.
 * Returns a decrypted local `blob:` URL if cached, or `null` if not cached yet.
 */
export async function getEncryptedMediaBlobUrl(rawUrl: string): Promise<string | null> {
  if (!rawUrl) return null;
  const hot = hotMediaBlobUrls.get(rawUrl);
  if (hot) return hot;

  const existingRead = inflightMediaReads.get(rawUrl);
  if (existingRead) return existingRead;

  const task = (async (): Promise<string | null> => {
    const db = await openVaultDb();
    if (!db) return null;
    const id = await opaqueKeyFor(rawUrl);
    const rec = await idbGet<EncryptedVaultRecord>(db, STORE_MEDIA, id);
    if (!rec) return null;

    const decrypted = await decryptRecord(rec);
    if (!decrypted) {
      await idbDelete(db, STORE_MEDIA, id);
      return null;
    }

    const blob = new Blob([decrypted.buffer], { type: decrypted.mime });
    const blobUrl = URL.createObjectURL(blob);
    hotMediaBlobUrls.set(rawUrl, blobUrl);

    // Touch access timestamp asynchronously
    void idbPut(db, STORE_MEDIA, { ...rec, at: Date.now() });
    return blobUrl;
  })();

  inflightMediaReads.set(rawUrl, task);
  try {
    return await task;
  } finally {
    inflightMediaReads.delete(rawUrl);
  }
}

/**
 * Downloads a remote/proxied media asset, encrypts it with AES-GCM, stores it in IndexedDB,
 * and caches a decrypted blob: URL in memory for 0ms instant future playback.
 */
export async function saveMediaToEncryptedCache(
  rawUrl: string,
  fetchUrl: string,
  explicitMime?: string,
): Promise<string | null> {
  if (!rawUrl || !fetchUrl || typeof fetch !== 'function') return null;
  const hot = hotMediaBlobUrls.get(rawUrl);
  if (hot) return hot;

  const inflight = inflightMediaSaves.get(rawUrl);
  if (inflight) return inflight;

  const task = (async (): Promise<string | null> => {
    // Check if already in IndexedDB before hitting network
    const fromVault = await getEncryptedMediaBlobUrl(rawUrl);
    if (fromVault) return fromVault;

    try {
      const res = await fetch(fetchUrl, { method: 'GET', credentials: 'same-origin' });
      if (!res.ok) return null;
      const contentLen = Number(res.headers.get('content-length') || '0');
      if (contentLen > MAX_SINGLE_FILE_BYTES) return null;

      const buffer = await res.arrayBuffer();
      if (buffer.byteLength === 0 || buffer.byteLength > MAX_SINGLE_FILE_BYTES) return null;

      const mime = inferMimeType(rawUrl, explicitMime || res.headers.get('content-type') || undefined);
      const blobUrl = URL.createObjectURL(new Blob([buffer], { type: mime }));
      hotMediaBlobUrls.set(rawUrl, blobUrl);

      const db = await openVaultDb();
      if (db) {
        const id = await opaqueKeyFor(rawUrl);
        const rec = await encryptBuffer(buffer, mime, id);
        if (rec) {
          await enforceMediaBudget(db, rec.size);
          await idbPut(db, STORE_MEDIA, rec);
        }
      }
      return blobUrl;
    } catch {
      return null;
    }
  })();

  inflightMediaSaves.set(rawUrl, task);
  try {
    return await task;
  } finally {
    inflightMediaSaves.delete(rawUrl);
  }
}

/**
 * Resolves a playable URL immediately:
 * - If in hot RAM -> returns `blob:` URL in 0ms.
 * - If in encrypted IndexedDB -> decrypts (~4ms) and returns `blob:` URL.
 * - If not cached yet -> returns `fallbackFetchUrl` immediately AND silently caches encrypted in background!
 */
export async function resolveEncryptedOrStreamUrl(
  rawUrl: string,
  fallbackFetchUrl: string,
  explicitMime?: string,
  cacheOnMiss = true,
): Promise<{ url: string; fromCache: boolean }> {
  const hot = getHotMediaUrl(rawUrl);
  if (hot) return { url: hot, fromCache: true };

  const vaultUrl = await getEncryptedMediaBlobUrl(rawUrl);
  if (vaultUrl) return { url: vaultUrl, fromCache: true };

  if (cacheOnMiss) {
    // Schedule encrypted background caching shortly after stream starts so playback bandwidth is never starved
    window.setTimeout(() => {
      if (!hotMediaBlobUrls.has(rawUrl)) {
        void saveMediaToEncryptedCache(rawUrl, fallbackFetchUrl, explicitMime);
      }
    }, 350);
  }

  return { url: fallbackFetchUrl, fromCache: false };
}

// ============================================================================
// BACKGROUND PREFETCH QUEUE (Respects Active Gift Playback Priority!)
// ============================================================================
interface PrefetchItem {
  rawUrl: string;
  fetchUrl: string;
  mime?: string;
}

const prefetchQueue: PrefetchItem[] = [];
const prefetchQueuedSet = new Set<string>();
let prefetchActive = 0;
const MAX_PREFETCH_CONCURRENT = 2;

function pumpPrefetchQueue(): void {
  if (isGiftPlaybackBusy()) return;
  while (prefetchActive < MAX_PREFETCH_CONCURRENT && prefetchQueue.length > 0) {
    const next = prefetchQueue.shift();
    if (!next) break;
    if (hotMediaBlobUrls.has(next.rawUrl)) continue;
    prefetchActive++;
    void saveMediaToEncryptedCache(next.rawUrl, next.fetchUrl, next.mime).finally(() => {
      prefetchActive--;
      if (!isGiftPlaybackBusy()) {
        pumpPrefetchQueue();
      }
    });
  }
}

onGiftPlaybackIdle(() => {
  pumpPrefetchQueue();
});

export function enqueueEncryptedMediaPrefetch(
  rawUrl: string,
  fetchUrl: string,
  mime?: string,
  highPriority = false,
): void {
  if (!rawUrl || !fetchUrl) return;
  if (hotMediaBlobUrls.has(rawUrl)) return;
  if (prefetchQueuedSet.has(rawUrl) && !highPriority) return;
  prefetchQueuedSet.add(rawUrl);
  const item: PrefetchItem = { rawUrl, fetchUrl, mime };
  if (highPriority) {
    prefetchQueue.unshift(item);
  } else {
    prefetchQueue.push(item);
  }
  pumpPrefetchQueue();
}

// ============================================================================
// ENCRYPTED GIFT THUMBNAIL CACHE (0ms Repeat Gift Icons)
// ============================================================================

export function getHotThumbSync(videoUrl: string): string | null {
  if (!videoUrl) return null;
  return hotThumbDataUrls.get(videoUrl) ?? null;
}

export async function getEncryptedThumb(videoUrl: string): Promise<string | null> {
  if (!videoUrl) return null;
  const hot = hotThumbDataUrls.get(videoUrl);
  if (hot) return hot;

  const db = await openVaultDb();
  if (!db) return null;
  const id = await opaqueKeyFor(`thumb::${videoUrl}`);
  const rec = await idbGet<EncryptedVaultRecord>(db, STORE_THUMBS, id);
  if (!rec) return null;

  const decrypted = await decryptRecord(rec);
  if (!decrypted) {
    await idbDelete(db, STORE_THUMBS, id);
    return null;
  }

  try {
    const dataUrl = new TextDecoder().decode(decrypted.buffer);
    if (dataUrl.startsWith('data:image/')) {
      hotThumbDataUrls.set(videoUrl, dataUrl);
      return dataUrl;
    }
  } catch {
    // ignore
  }
  return null;
}

export async function saveEncryptedThumb(videoUrl: string, dataUrl: string): Promise<void> {
  if (!videoUrl || !dataUrl || !dataUrl.startsWith('data:image/')) return;
  hotThumbDataUrls.set(videoUrl, dataUrl);

  const db = await openVaultDb();
  if (!db) return;
  const id = await opaqueKeyFor(`thumb::${videoUrl}`);
  const encoded = new TextEncoder().encode(dataUrl);
  const rec = await encryptBuffer(encoded.buffer, 'image/webp', id);
  if (rec) {
    await idbPut(db, STORE_THUMBS, rec);
  }
}

// ============================================================================
// ENCRYPTED CATALOG CACHE (0ms Startup for Gifts & Store Sections)
// ============================================================================

const hotCatalogs = new Map<string, { data: unknown; savedAt: number }>();

export function getHotCatalogSync<T>(key: string): T | null {
  const entry = hotCatalogs.get(key);
  return entry ? (entry.data as T) : null;
}

export async function loadEncryptedCatalog<T>(
  key: string,
  maxAgeMs = 1000 * 60 * 60 * 12, // 12 hours
): Promise<T | null> {
  const hot = hotCatalogs.get(key);
  if (hot && Date.now() - hot.savedAt <= maxAgeMs) {
    return hot.data as T;
  }

  const db = await openVaultDb();
  if (!db) return null;
  const id = await opaqueKeyFor(`cat::${key}`);
  const rec = await idbGet<EncryptedVaultRecord>(db, STORE_CATALOG, id);
  if (!rec) return null;
  if (Date.now() - (rec.at || 0) > maxAgeMs) {
    return null;
  }

  const decrypted = await decryptRecord(rec);
  if (!decrypted) {
    await idbDelete(db, STORE_CATALOG, id);
    return null;
  }

  try {
    const parsed = JSON.parse(new TextDecoder().decode(decrypted.buffer)) as T;
    hotCatalogs.set(key, { data: parsed, savedAt: rec.at });
    return parsed;
  } catch {
    return null;
  }
}

export async function saveEncryptedCatalog<T>(key: string, data: T): Promise<void> {
  hotCatalogs.set(key, { data, savedAt: Date.now() });
  const db = await openVaultDb();
  if (!db) return;
  try {
    const id = await opaqueKeyFor(`cat::${key}`);
    const encoded = new TextEncoder().encode(JSON.stringify(data));
    const rec = await encryptBuffer(encoded.buffer, 'application/octet-stream', id);
    if (rec) {
      await idbPut(db, STORE_CATALOG, rec);
    }
  } catch {
    // ignore serialization errors
  }
}

// ============================================================================
// CACHE SIZE INSPECTION & CLEAR (Settings Screen)
// ============================================================================

export async function clearEncryptedMediaCache(): Promise<{ freedBytes: number }> {
  let freedBytes = 0;
  try {
    const db = await openVaultDb();
    if (db) {
      for (const storeName of [STORE_MEDIA, STORE_THUMBS, STORE_CATALOG]) {
        const tx = db.transaction(storeName, 'readwrite');
        const store = tx.objectStore(storeName);
        await new Promise<void>((resolve) => {
          const curReq = store.openCursor();
          curReq.onsuccess = () => {
            const cur = curReq.result;
            if (!cur) {
              store.clear();
              resolve();
              return;
            }
            const val = cur.value as EncryptedVaultRecord;
            freedBytes += val?.size || 0;
            cur.continue();
          };
          curReq.onerror = () => resolve();
        });
      }
    }
  } catch {
    // ignore
  }

  hotMediaBlobUrls.forEach((blobUrl) => {
    try {
      URL.revokeObjectURL(blobUrl);
    } catch {
      // ignore
    }
  });
  hotMediaBlobUrls.clear();
  hotThumbDataUrls.clear();
  hotCatalogs.clear();
  prefetchQueuedSet.clear();
  prefetchQueue.length = 0;

  return { freedBytes };
}
