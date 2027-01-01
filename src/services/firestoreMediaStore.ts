import { useEffect, useState } from 'react';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
} from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

export const FSMEDIA_PREFIX = 'fsmedia://';
const MAX_SINGLE_DOC_BASE64 = 620_000;
const CHUNK_SIZE_BASE64 = 580_000;
const MAX_CHUNKS = 14; // ~6 MB binary max

const memoryUrlCache = new Map<string, string>();
const inFlightResolutions = new Map<string, Promise<string>>();

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      if (commaIdx === -1) {
        reject(new Error('تعذر ترميز الملف'));
        return;
      }
      resolve(result.slice(commaIdx + 1));
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف'));
    reader.readAsDataURL(blob);
  });
}

function base64ToBlob(base64: string, contentType: string): Blob {
  const binary = atob(base64);
  const len = binary.length;
  const bytes = new Uint8Array(len);
  for (let i = 0; i < len; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return new Blob([bytes], { type: contentType });
}

function normalizeAllowedContentType(raw: string): string {
  const clean = (raw || 'image/jpeg').split(';')[0].trim().toLowerCase();
  const allowed = new Set([
    'image/jpeg',
    'image/png',
    'image/webp',
    'image/gif',
    'audio/webm',
    'audio/mp4',
    'audio/mpeg',
    'audio/ogg',
    'audio/aac',
  ]);
  if (allowed.has(clean)) return clean;
  if (clean === 'image/jpg') return 'image/jpeg';
  return 'image/jpeg';
}

export function isFirestoreMediaUrl(url?: string): boolean {
  return typeof url === 'string' && url.startsWith(FSMEDIA_PREFIX);
}

/** Accepts permanent remote URLs, app-relative assets, and fsmedia:// Firestore assets (never raw data: blobs). */
export function isPersistableMediaUrl(url?: string): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 1000 || trimmed.startsWith('data:')) return false;
  return (
    trimmed.startsWith('https://') ||
    trimmed.startsWith('http://') ||
    trimmed.startsWith('/') ||
    trimmed.startsWith(FSMEDIA_PREFIX)
  );
}

/**
 * Deletes a previously uploaded `fsmedia://{mediaId}` document (and any chunks)
 * when a user replaces their avatar, cover, room cover, or room background.
 */
export async function deleteFirestoreMediaUrl(url?: string): Promise<void> {
  if (!isFirestoreMediaUrl(url) || !url) return;
  const mediaId = url.slice(FSMEDIA_PREFIX.length).trim();
  if (!mediaId || !/^[a-zA-Z0-9_-]{1,128}$/.test(mediaId)) return;
  try {
    await auth.authStateReady();
    if (!auth.currentUser) return;
    const mediaRef = doc(db, 'uploadedMedia', mediaId);
    const snap = await getDoc(mediaRef);
    if (!snap.exists()) return;
    const data = snap.data() as { ownerUid?: string; chunkCount?: number };
    if (data.ownerUid && data.ownerUid !== auth.currentUser.uid) return;
    if (typeof data.chunkCount === 'number' && data.chunkCount > 0) {
      const chunkSnap = await getDocs(
        query(collection(db, 'uploadedMedia', mediaId, 'chunks'), limit(MAX_CHUNKS + 2)),
      );
      await Promise.all(chunkSnap.docs.map((d) => deleteDoc(d.ref).catch(() => {})));
    }
    await deleteDoc(mediaRef);
    const cached = memoryUrlCache.get(url);
    if (cached) {
      try {
        URL.revokeObjectURL(cached);
      } catch {
        // Ignore
      }
      memoryUrlCache.delete(url);
    }
  } catch (err) {
    console.warn('deleteFirestoreMediaUrl skipped:', err);
  }
}

/**
 * Permanently persists an uploaded image/GIF/audio blob in Firestore (/uploadedMedia/{mediaId})
 * so avatars, animated GIFs, room covers, and room backgrounds survive container restarts
 * and synchronize instantly across every user & device.
 */
export async function uploadBlobToFirestoreMedia(
  blob: Blob,
  contentType: string,
  ownerUid: string,
): Promise<string> {
  if (!ownerUid) {
    throw new Error('يجب تسجيل الدخول لحفظ الوسائط');
  }
  const safeContentType = normalizeAllowedContentType(contentType || blob.type);
  const base64 = await blobToBase64(blob);
  const mediaId = `m_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
  const mediaRef = doc(db, 'uploadedMedia', mediaId);

  if (base64.length <= MAX_SINGLE_DOC_BASE64) {
    await setDoc(mediaRef, {
      id: mediaId,
      ownerUid,
      contentType: safeContentType,
      chunkCount: 0,
      dataBase64: base64,
      createdAt: serverTimestamp(),
    });
  } else {
    const chunks: string[] = [];
    for (let offset = 0; offset < base64.length; offset += CHUNK_SIZE_BASE64) {
      chunks.push(base64.slice(offset, offset + CHUNK_SIZE_BASE64));
    }
    if (chunks.length > MAX_CHUNKS) {
      throw new Error('حجم الملف كبير جداً (الحد الأقصى 6 ميجابايت)');
    }
    await setDoc(mediaRef, {
      id: mediaId,
      ownerUid,
      contentType: safeContentType,
      chunkCount: chunks.length,
      createdAt: serverTimestamp(),
    });
    await Promise.all(
      chunks.map((chunkData, idx) =>
        setDoc(doc(db, 'uploadedMedia', mediaId, 'chunks', `c${idx}`), {
          index: idx,
          ownerUid,
          dataBase64: chunkData,
          createdAt: serverTimestamp(),
        }),
      ),
    );
  }

  const canonicalUrl = `${FSMEDIA_PREFIX}${mediaId}`;
  // Cache immediately in memory so the uploader sees zero delay
  const objectUrl = URL.createObjectURL(blob);
  memoryUrlCache.set(canonicalUrl, objectUrl);
  return canonicalUrl;
}

/**
 * Resolves a `fsmedia://{mediaId}` reference into a cached browser Blob URL.
 * Non-fsmedia URLs are returned untouched.
 */
export async function resolveFirestoreMediaUrl(url: string): Promise<string> {
  if (!isFirestoreMediaUrl(url)) return url;

  const cached = memoryUrlCache.get(url);
  if (cached) return cached;

  const existingPromise = inFlightResolutions.get(url);
  if (existingPromise) return existingPromise;

  const mediaId = url.slice(FSMEDIA_PREFIX.length).trim();
  if (!mediaId || !/^[a-zA-Z0-9_-]{1,128}$/.test(mediaId)) {
    return '';
  }

  const task = (async () => {
    try {
      await auth.authStateReady();
      if (!auth.currentUser) return '';
      const snap = await getDoc(doc(db, 'uploadedMedia', mediaId));
      if (!snap.exists()) return '';
      const data = snap.data() as {
        contentType?: string;
        chunkCount?: number;
        dataBase64?: string;
      };
      const mime = data.contentType || 'image/jpeg';
      let fullBase64 = '';

      if (typeof data.dataBase64 === 'string' && data.dataBase64.length > 0) {
        fullBase64 = data.dataBase64;
      } else if (typeof data.chunkCount === 'number' && data.chunkCount > 0) {
        const chunkSnap = await getDocs(
          query(
            collection(db, 'uploadedMedia', mediaId, 'chunks'),
            orderBy('index', 'asc'),
            limit(MAX_CHUNKS + 2),
          ),
        );
        const parts = chunkSnap.docs
          .map((d) => d.data() as { index?: number; dataBase64?: string })
          .sort((a, b) => Number(a.index ?? 0) - Number(b.index ?? 0))
          .map((c) => c.dataBase64 || '');
        fullBase64 = parts.join('');
      }

      if (!fullBase64) return '';
      const blob = base64ToBlob(fullBase64, mime);
      const objectUrl = URL.createObjectURL(blob);
      memoryUrlCache.set(url, objectUrl);
      return objectUrl;
    } catch (err) {
      console.warn('resolveFirestoreMediaUrl failed:', url, err);
      return '';
    } finally {
      inFlightResolutions.delete(url);
    }
  })();

  inFlightResolutions.set(url, task);
  return task;
}

/**
 * React hook that synchronously returns standard URLs or cached fsmedia Blob URLs,
 * and transparently hydrates uncached `fsmedia://` assets from Firestore.
 */
export function useResolvedMediaUrl(url?: string): string | undefined {
  const [resolved, setResolved] = useState<string | undefined>(() => {
    if (!url) return undefined;
    if (!isFirestoreMediaUrl(url)) return url;
    return memoryUrlCache.get(url);
  });

  useEffect(() => {
    if (!url) {
      setResolved(undefined);
      return;
    }
    if (!isFirestoreMediaUrl(url)) {
      setResolved(url);
      return;
    }
    const cached = memoryUrlCache.get(url);
    if (cached) {
      setResolved(cached);
      return;
    }
    let active = true;
    void resolveFirestoreMediaUrl(url).then((result) => {
      if (active) setResolved(result || undefined);
    });
    return () => {
      active = false;
    };
  }, [url]);

  return resolved;
}
