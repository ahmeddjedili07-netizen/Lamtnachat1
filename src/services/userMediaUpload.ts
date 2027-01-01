import { getDownloadURL, ref, uploadBytes } from 'firebase/storage';
import { auth, storage } from '../lib/firebase';
import { uploadBlobToFirestoreMedia } from './firestoreMediaStore';

export type UserMediaCategory = 'avatars' | 'covers' | 'rooms' | 'dm';

function sanitizeSegment(raw: string): string {
  const clean = (raw || 'anon').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 64);
  return clean || 'anon';
}

/**
 * Compresses an image file on an offscreen canvas (preserving GIFs untouched)
 * and returns a Blob + extension + contentType ready for upload.
 */
async function prepareImageBlob(
  file: File,
  maxDimension: number,
  quality = 0.85
): Promise<{ blob: Blob; ext: string; contentType: string }> {
  // Keep animated GIFs as-is (up to 6 MB)
  if (file.type === 'image/gif' || file.name.toLowerCase().endsWith('.gif')) {
    if (file.size > 6 * 1024 * 1024) {
      throw new Error('حجم صورة GIF كبير جدًا (الحد الأقصى 6 ميجابايت)');
    }
    return { blob: file, ext: 'gif', contentType: 'image/gif' };
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    const objectUrl = URL.createObjectURL(file);
    img.onload = () => {
      try {
        URL.revokeObjectURL(objectUrl);
        let { width, height } = img;
        if (width > maxDimension || height > maxDimension) {
          if (width >= height) {
            height = Math.max(1, Math.round((height * maxDimension) / width));
            width = maxDimension;
          } else {
            width = Math.max(1, Math.round((width * maxDimension) / height));
            height = maxDimension;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve({ blob: file, ext: 'jpg', contentType: file.type || 'image/jpeg' });
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              resolve({ blob: file, ext: 'jpg', contentType: file.type || 'image/jpeg' });
              return;
            }
            resolve({ blob, ext: 'jpg', contentType: 'image/jpeg' });
          },
          'image/jpeg',
          quality
        );
      } catch (err) {
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error('تعذر قراءة ملف الصورة'));
    };
    img.src = objectUrl;
  });
}

/**
 * Uploads a user-selected image permanently:
 * 1. Saves directly to permanent Firestore `/uploadedMedia/{id}` (survives restarts, syncs across all devices & allows cleanup of old replaced images)
 * 2. Secondary fallback to Firebase Storage under `lamtna_uploads/{category}/{ownerKey}/...`
 * Never silently saves to ephemeral server disk.
 */
export async function uploadUserImageToStorage(
  category: UserMediaCategory,
  ownerKey: string,
  file: File,
  maxDimension = 960
): Promise<string> {
  const { blob, ext, contentType } = await prepareImageBlob(file, maxDimension, 0.82);
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('يجب تسجيل الدخول لرفع وحفظ الصورة');
  }
  try {
    return await uploadBlobToFirestoreMedia(blob, contentType, uid);
  } catch (fsErr) {
    console.warn('Firestore media upload failed, trying Firebase Storage:', fsErr);
    try {
      const safeOwner = sanitizeSegment(ownerKey);
      const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
      const storagePath = `lamtna_uploads/${category}/${safeOwner}/${uniqueName}`;
      const storageRef = ref(storage, storagePath);
      const snap = await uploadBytes(storageRef, blob, {
        contentType,
        cacheControl: 'public, max-age=31536000',
      });
      return await getDownloadURL(snap.ref);
    } catch (storageErr) {
      console.error('Permanent media upload failed:', storageErr);
      throw new Error('تعذر حفظ الصورة بشكل دائم — تأكد من نشر قواعد Firestore والمحاولة مجدداً');
    }
  }
}

/**
 * Uploads a recorded direct-message voice note permanently to Firestore `/uploadedMedia/{id}`,
 * falling back to Firebase Storage if needed (never ephemeral server disk).
 */
export async function uploadVoiceBlobToStorage(
  threadId: string,
  blob: Blob,
  mimeType = 'audio/webm'
): Promise<string> {
  const normalizedMime = (mimeType || blob.type || 'audio/webm').split(';')[0].trim().toLowerCase();
  await auth.authStateReady();
  const uid = auth.currentUser?.uid;
  if (!uid) {
    throw new Error('يجب تسجيل الدخول لإرسال الرسالة الصوتية');
  }
  try {
    return await uploadBlobToFirestoreMedia(blob, normalizedMime || 'audio/webm', uid);
  } catch (fsErr) {
    console.warn('Firestore voice upload failed, trying Firebase Storage:', fsErr);
    const safeThread = sanitizeSegment(threadId);
    const ext = normalizedMime.includes('mp4') || normalizedMime.includes('m4a')
      ? 'm4a'
      : normalizedMime.includes('ogg')
        ? 'ogg'
        : normalizedMime.includes('mpeg') || normalizedMime.includes('mp3')
          ? 'mp3'
          : normalizedMime.includes('aac')
            ? 'aac'
            : 'webm';
    const uniqueName = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}.${ext}`;
    const storagePath = `lamtna_uploads/dm_voice/${safeThread}/${uniqueName}`;
    try {
      const storageRef = ref(storage, storagePath);
      const snap = await uploadBytes(storageRef, blob, {
        contentType: normalizedMime || 'audio/webm',
        cacheControl: 'public, max-age=31536000',
      });
      return await getDownloadURL(snap.ref);
    } catch (storageErr) {
      console.error('Permanent voice upload failed:', storageErr);
      throw new Error('تعذر حفظ الرسالة الصوتية بشكل دائم — حاول مجدداً');
    }
  }
}
