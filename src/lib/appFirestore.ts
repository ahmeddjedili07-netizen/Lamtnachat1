import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type { CountryCode, RoomSummary, SocialUser } from '../types/app';
import {
  sanitizeLuckyPrices,
  type LuckyDrawRecord,
  type LuckyGiftConfig,
} from '../types/luckyGifts';
import { auth, db, handleFirestoreError, OperationType } from './firebase';
import {
  ADMIN_EMAIL,
  resolveVipTierFromPoints,
  type FirestoreUserWallet,
  type UserRole,
} from './walletFirestore';

import type { EquippedStoreLoadout } from '../utils/storeInventory';

export interface PublicProfileDoc {
  uid: string;
  accountId?: string;
  displayName: string;
  photoURL?: string;
  previousStaticPhotoURL?: string;
  animatedAvatarExpiresAt?: number;
  animatedAvatarIsGif?: boolean;
  coverUrl?: string;
  equippedFrameUrl?: string;
  equippedFrameKind?: 'svga' | 'video' | 'image';
  equippedFrameName?: string;
  equippedFrameExpiresAt?: number;
  equippedWaveUrl?: string;
  equippedWaveKind?: 'svga' | 'video' | 'image';
  equippedWaveExpiresAt?: number;
  equippedEntryUrl?: string;
  equippedEntryKind?: 'svga' | 'video' | 'image';
  equippedEntryExpiresAt?: number;
  equippedBubbleUrl?: string;
  equippedBubbleKind?: 'svga' | 'video' | 'image';
  equippedBubbleExpiresAt?: number;
  equippedBannerUrl?: string;
  equippedBannerKind?: 'svga' | 'video' | 'image';
  equippedBannerExpiresAt?: number;
  ownedFramesCount?: number;
  ownedVehiclesCount?: number;
  country: CountryCode;
  gender?: 'male' | 'female';
  age?: number;
  bio?: string;
  vipTier: number;
  charmLevel: number;
  wealthLevel: number;
  cpScore: number;
  isOnline: boolean;
  currentRoomId?: string;
  ownedRoomId?: string;
  ownedRoomNumber?: string;
  roomLocked: boolean;
  lastActiveAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface VoiceRoomDoc {
  id: string;
  roomNumber?: string;
  title: string;
  hostId: string;
  hostName: string;
  country: CountryCode;
  category: 'Party' | 'Chat';
  listeners: number;
  theme: RoomSummary['theme'];
  tag: string;
  isLocked: boolean;
  coverUrl?: string;
  coverExpiresAt?: number;
  backgroundUrl?: string;
  backgroundExpiresAt?: number;
  micLayout?: number;
  moderators?: string[];
  lockedSeats?: number[];
  textChatEnabled?: boolean;
  micApprovalRequired?: boolean;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface AdminGrantDoc {
  uid: string;
  note?: string;
  grantedBy: string;
  createdAt?: Timestamp | null;
}

export interface AppAgencyConfig {
  agencyName?: string;
  agencyId?: string;
  contactNote?: string;
  updatedAt?: Timestamp | null;
}

export function mapVoiceRoomDocToSummary(room: VoiceRoomDoc, index: number): RoomSummary {
  const coverExpired =
    typeof room.coverExpiresAt === 'number' &&
    room.coverExpiresAt > 0 &&
    Date.now() >= room.coverExpiresAt;
  return {
    id: room.id,
    roomNumber: room.roomNumber,
    hostId: room.hostId,
    title: room.title,
    hostName: room.hostName,
    country: room.country,
    category: room.category,
    listeners: room.listeners,
    rank: index === 0 ? 1 : index === 1 ? 2 : index === 2 ? 3 : undefined,
    theme: room.theme,
    coverType: index % 2 === 0 ? 'crown' : 'stage',
    coverSrc: coverExpired ? undefined : room.coverUrl,
    tag: room.tag,
  };
}

export function resolveEffectivePublicPhotoUrl(
  p: Pick<PublicProfileDoc, 'photoURL' | 'previousStaticPhotoURL' | 'animatedAvatarExpiresAt' | 'animatedAvatarIsGif' | 'vipTier'> | null | undefined,
  nowMs: number = Date.now(),
  freeMinVipTier = 7,
): string | undefined {
  if (!p) return undefined;
  const hasFreeVip = (p.vipTier || 0) >= freeMinVipTier;
  const isExpiredPaidGif =
    Boolean(p.animatedAvatarIsGif) &&
    !hasFreeVip &&
    typeof p.animatedAvatarExpiresAt === 'number' &&
    p.animatedAvatarExpiresAt > 0 &&
    nowMs >= p.animatedAvatarExpiresAt;
  if (isExpiredPaidGif) {
    return p.previousStaticPhotoURL || undefined;
  }
  return p.photoURL || undefined;
}

export function mapPublicProfileToSocialUser(
  p: PublicProfileDoc,
  followingSet: Set<string>
): SocialUser {
  const lastActiveMs = p.lastActiveAt?.toMillis?.() ?? Date.now();
  const daysAgo = Math.max(0, Math.floor((Date.now() - lastActiveMs) / (1000 * 60 * 60 * 24)));
  const hueOptions = [
    'from-amber-500 to-rose-900',
    'from-purple-500 to-indigo-900',
    'from-emerald-500 to-teal-900',
    'from-fuchsia-500 to-purple-900',
  ];
  const hueIdx = p.uid.charCodeAt(0) % hueOptions.length;
  const nowMs = Date.now();
  const isExpired = (exp?: number) => typeof exp === 'number' && exp > 0 && exp <= nowMs;
  const activeFrameUrl = !isExpired(p.equippedFrameExpiresAt) && p.equippedFrameUrl ? p.equippedFrameUrl : undefined;
  const activeWaveUrl = !isExpired(p.equippedWaveExpiresAt) && p.equippedWaveUrl ? p.equippedWaveUrl : undefined;
  const activeEntryUrl = !isExpired(p.equippedEntryExpiresAt) && p.equippedEntryUrl ? p.equippedEntryUrl : undefined;
  const activeBubbleUrl = !isExpired(p.equippedBubbleExpiresAt) && p.equippedBubbleUrl ? p.equippedBubbleUrl : undefined;
  const activeBannerUrl = !isExpired(p.equippedBannerExpiresAt) && p.equippedBannerUrl ? p.equippedBannerUrl : undefined;
  const effectiveAvatar = resolveEffectivePublicPhotoUrl(p, nowMs);
  return {
    id: p.uid,
    accountId: p.accountId,
    name: p.displayName,
    bio: p.bio || '',
    gender: p.gender === 'female' ? 'female' : 'male',
    age: typeof p.age === 'number' && p.age >= 13 && p.age <= 99 ? Math.floor(p.age) : 0,
    country: p.country,
    vipTier: p.vipTier,
    charmLevel: p.charmLevel,
    wealthLevel: p.wealthLevel,
    isFollowing: followingSet.has(p.uid),
    initials: (p.displayName[0] || 'م').toUpperCase(),
    hue: hueOptions[hueIdx],
    avatarSrc: effectiveAvatar,
    coverSrc: p.coverUrl,
    frameUrl: activeFrameUrl,
    frameKind: activeFrameUrl ? p.equippedFrameKind : undefined,
    frameName: activeFrameUrl ? p.equippedFrameName : undefined,
    frameExpiresAt: activeFrameUrl ? p.equippedFrameExpiresAt : undefined,
    waveUrl: activeWaveUrl,
    waveKind: activeWaveUrl ? p.equippedWaveKind : undefined,
    waveExpiresAt: activeWaveUrl ? p.equippedWaveExpiresAt : undefined,
    entryUrl: activeEntryUrl,
    entryKind: activeEntryUrl ? p.equippedEntryKind : undefined,
    entryExpiresAt: activeEntryUrl ? p.equippedEntryExpiresAt : undefined,
    bubbleUrl: activeBubbleUrl,
    bubbleKind: activeBubbleUrl ? p.equippedBubbleKind : undefined,
    bubbleExpiresAt: activeBubbleUrl ? p.equippedBubbleExpiresAt : undefined,
    bannerUrl: activeBannerUrl,
    bannerKind: activeBannerUrl ? p.equippedBannerKind : undefined,
    bannerExpiresAt: activeBannerUrl ? p.equippedBannerExpiresAt : undefined,
    ownedFramesCount: p.ownedFramesCount ?? 0,
    ownedVehiclesCount: p.ownedVehiclesCount ?? 0,
    currentRoomId: p.currentRoomId,
    ownedRoomId: p.ownedRoomId,
    ownedRoomNumber: p.ownedRoomNumber,
    roomLocked: p.roomLocked,
    lastActiveDaysAgo: daysAgo,
    isHost: Boolean(p.ownedRoomId),
  };
}

/** Check if the given uid has a delegated admin grant document. */
export async function checkIsDelegatedAdmin(uid: string): Promise<boolean> {
  try {
    const snap = await getDoc(doc(db, 'admins', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

/** Live subscription to real voice rooms in Firestore. */
export function subscribeRooms(
  onData: (rooms: VoiceRoomDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'rooms';
  const q = query(collection(db, path), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as VoiceRoomDoc)
        .sort((a, b) => b.listeners - a.listeners);
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

/** Reserve a unique permanent 7-digit Room ID (distinct from account IDs and other rooms). */
async function reserveUniqueRoomNumber(
  hostId: string,
  excludeAccountId?: string
): Promise<string> {
  for (let attempt = 0; attempt < 25; attempt++) {
    const candidate = String(1000000 + Math.floor(Math.random() * 8999999));
    if (excludeAccountId && candidate === excludeAccountId) continue;
    try {
      const [roomNumSnap, accIdSnap] = await Promise.all([
        getDoc(doc(db, 'roomNumbers', candidate)),
        getDoc(doc(db, 'accountIds', candidate)),
      ]);
      if (roomNumSnap.exists() || accIdSnap.exists()) continue;
      await setDoc(doc(db, 'roomNumbers', candidate), {
        roomNumber: candidate,
        roomId: hostId,
        hostId,
        createdAt: serverTimestamp(),
      });
      return candidate;
    } catch {
      // Collision or race — try another candidate
    }
  }
  // Fallback deterministic-ish 8-digit numeric ID
  const fallback = String(10000000 + Math.floor(Math.random() * 89999999));
  try {
    await setDoc(doc(db, 'roomNumbers', fallback), {
      roomNumber: fallback,
      roomId: hostId,
      hostId,
      createdAt: serverTimestamp(),
    });
  } catch {
    // ignore if reservation already exists
  }
  return fallback;
}

/** Create or update the user's single canonical personal room (/rooms/{hostId}) and remove any legacy duplicate rooms. */
export async function createRealRoom(params: {
  title: string;
  hostId: string;
  hostName: string;
  accountId?: string;
  country: CountryCode;
  category: 'Party' | 'Chat';
  tag: string;
  theme: RoomSummary['theme'];
  isLocked?: boolean;
}): Promise<{ roomId: string; roomNumber: string }> {
  try {
    const roomId = params.hostId;
    const roomRef = doc(db, 'rooms', roomId);
    const [canonicalSnap, existingSnap] = await Promise.all([
      getDoc(roomRef),
      getDocs(query(collection(db, 'rooms'), where('hostId', '==', params.hostId), limit(15))),
    ]);

    const legacyDuplicates = existingSnap.docs.filter((d) => d.id !== roomId);
    const canonicalData = canonicalSnap.exists() ? (canonicalSnap.data() as VoiceRoomDoc) : null;

    let roomNumber =
      canonicalData?.roomNumber && /^[0-9]{6,8}$/.test(canonicalData.roomNumber)
        ? canonicalData.roomNumber
        : undefined;
    if (!roomNumber) {
      roomNumber = await reserveUniqueRoomNumber(params.hostId, params.accountId);
    }

    // Preserve coverUrl/backgroundUrl from canonical room (or fallback from legacy doc if canonical had none)
    const fallbackCover =
      canonicalData?.coverUrl ||
      legacyDuplicates.map((d) => (d.data() as VoiceRoomDoc)?.coverUrl).find(Boolean);
    const fallbackBg =
      canonicalData?.backgroundUrl ||
      legacyDuplicates.map((d) => (d.data() as VoiceRoomDoc)?.backgroundUrl).find(Boolean);

    const batch = writeBatch(db);
    if (canonicalSnap.exists()) {
      const updatePayload: Record<string, unknown> = {
        title: params.title.trim().slice(0, 80),
        hostName: params.hostName.trim().slice(0, 80),
        country: params.country,
        category: params.category,
        theme: params.theme,
        tag: (params.tag.trim() || 'مجلس صوتي').slice(0, 40),
        isLocked: Boolean(params.isLocked),
        listeners: Math.max(1, Number(canonicalData?.listeners ?? 1)),
        updatedAt: serverTimestamp(),
      };
      if (!canonicalData?.roomNumber && roomNumber) {
        updatePayload.roomNumber = roomNumber;
      }
      if (!canonicalData?.coverUrl && fallbackCover && fallbackCover.length <= 1000) {
        updatePayload.coverUrl = fallbackCover;
      }
      if (!canonicalData?.backgroundUrl && fallbackBg && fallbackBg.length <= 1000) {
        updatePayload.backgroundUrl = fallbackBg;
      }
      batch.update(roomRef, updatePayload);
    } else {
      const createPayload: Record<string, unknown> = {
        id: roomId,
        roomNumber,
        title: params.title.trim().slice(0, 80),
        hostId: params.hostId,
        hostName: params.hostName.trim().slice(0, 80),
        country: params.country,
        category: params.category,
        listeners: 1,
        theme: params.theme,
        tag: (params.tag.trim() || 'مجلس صوتي').slice(0, 40),
        isLocked: Boolean(params.isLocked),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (fallbackCover && fallbackCover.length <= 1000) {
        createPayload.coverUrl = fallbackCover;
      }
      if (fallbackBg && fallbackBg.length <= 1000) {
        createPayload.backgroundUrl = fallbackBg;
      }
      batch.set(roomRef, createPayload);
    }

    // Delete any legacy duplicate room docs created by this same host so only 1 room exists per account
    legacyDuplicates.forEach((dup) => {
      batch.delete(dup.ref);
    });

    batch.set(
      doc(db, 'publicProfiles', params.hostId),
      {
        ownedRoomId: roomId,
        ownedRoomNumber: roomNumber,
        currentRoomId: roomId,
        roomLocked: Boolean(params.isLocked),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();
    return { roomId, roomNumber };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, 'rooms');
  }
}

/** Max age without a heartbeat before a room member is considered disconnected (75s). */
export const ROOM_MEMBER_STALE_MS = 75_000;
/** Max age without any room update/heartbeat before a ghost room is hidden from Discovery (5 min). */
export const ROOM_IDLE_HIDE_MS = 5 * 60_000;

export function isRoomMemberActive(
  member: { joinedAtMs?: number; updatedAtMs?: number },
  nowMs: number = Date.now(),
): boolean {
  const lastSeen = Math.max(member.updatedAtMs ?? 0, member.joinedAtMs ?? 0);
  // Treat pending local serverTimestamp (0) as active so freshly joined users never flicker out
  if (lastSeen <= 0) return true;
  return nowMs - lastSeen <= ROOM_MEMBER_STALE_MS;
}

/** Registers the authenticated user as a live member inside a room and updates exact active listener count. */
export async function joinRoomSessionInFirestore(
  roomId: string,
  user: {
    uid: string;
    displayName: string;
    accountId?: string;
    photoURL?: string;
  }
): Promise<number> {
  if (!roomId || roomId === '__default__' || !/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
    return 1;
  }
  try {
    const nowMs = Date.now();
    const roomRef = doc(db, 'rooms', roomId);
    const roomSnap = await getDoc(roomRef);
    if (!roomSnap.exists()) return 0;

    const roomData = roomSnap.data() ?? {};
    const hostId = String(roomData.hostId || '');
    const mods = Array.isArray(roomData.moderators) ? (roomData.moderators as string[]) : [];
    const isHost = hostId === user.uid || roomId === user.uid;
    const canCleanup = isHost || mods.includes(user.uid);

    const memberRef = doc(db, 'rooms', roomId, 'members', user.uid);
    const [memberSnap, membersSnap] = await Promise.all([
      getDoc(memberRef),
      getDocs(query(collection(db, 'rooms', roomId, 'members'), limit(200))),
    ]);

    const staleMemberDocs = membersSnap.docs.filter((d) => {
      if (d.id === user.uid) return false;
      const md = d.data() as { joinedAt?: Timestamp | null; updatedAt?: Timestamp | null };
      return !isRoomMemberActive(
        {
          joinedAtMs: md.joinedAt?.toMillis?.() ?? 0,
          updatedAtMs: md.updatedAt?.toMillis?.() ?? 0,
        },
        nowMs,
      );
    });
    const activeOtherCount = membersSnap.docs.length - (memberSnap.exists() ? 1 : 0) - staleMemberDocs.length;
    const nextListeners = Math.max(1, activeOtherCount + 1);

    const payload: Record<string, unknown> = {
      uid: user.uid,
      displayName: (user.displayName || 'مستخدم').trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (user.accountId && /^[0-9]{6,8}$/.test(user.accountId)) {
      payload.accountId = user.accountId;
    }
    if (user.photoURL && user.photoURL.length <= 1000) {
      payload.photoURL = user.photoURL;
    }

    const batch = writeBatch(db);
    const currentListeners = Number(roomData.listeners ?? 0);
    if (canCleanup) {
      staleMemberDocs.forEach((staleDoc) => batch.delete(staleDoc.ref));
    }
    if (memberSnap.exists()) {
      batch.update(memberRef, payload);
      if (isHost && (currentListeners !== nextListeners || staleMemberDocs.length > 0)) {
        batch.update(roomRef, {
          listeners: nextListeners,
          updatedAt: serverTimestamp(),
        });
      }
    } else {
      payload.joinedAt = serverTimestamp();
      batch.set(memberRef, payload);
      batch.update(roomRef, {
        listeners: isHost ? nextListeners : Math.min(nextListeners, currentListeners + 1),
        updatedAt: serverTimestamp(),
      });
    }
    batch.set(
      doc(db, 'publicProfiles', user.uid),
      {
        currentRoomId: roomId,
        isOnline: true,
        lastActiveAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();
    return nextListeners;
  } catch (err) {
    console.warn('joinRoomSessionInFirestore skipped:', err);
    return 1;
  }
}

/** Keeps the user's room presence alive and, when called by host/owner, evicts disconnected ghost viewers & stale mic seats. */
export async function heartbeatRoomSessionInFirestore(
  roomId: string,
  user: {
    uid: string;
    displayName: string;
    accountId?: string;
    photoURL?: string;
  },
  options?: { canCleanup?: boolean },
): Promise<void> {
  if (!roomId || roomId === '__default__' || !user.uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
    return;
  }
  try {
    const memberRef = doc(db, 'rooms', roomId, 'members', user.uid);
    const payload: Record<string, unknown> = {
      uid: user.uid,
      displayName: (user.displayName || 'مستخدم').trim().slice(0, 80),
      updatedAt: serverTimestamp(),
    };
    if (user.accountId && /^[0-9]{6,8}$/.test(user.accountId)) {
      payload.accountId = user.accountId;
    }
    if (user.photoURL && user.photoURL.length <= 1000) {
      payload.photoURL = user.photoURL;
    }

    const memberSnap = await getDoc(memberRef);
    if (!options?.canCleanup) {
      if (memberSnap.exists()) {
        await updateDoc(memberRef, payload);
      } else {
        await joinRoomSessionInFirestore(roomId, user);
      }
      return;
    }

    const nowMs = Date.now();
    const roomRef = doc(db, 'rooms', roomId);
    const [roomSnap, membersSnap, seatsSnap] = await Promise.all([
      getDoc(roomRef),
      getDocs(query(collection(db, 'rooms', roomId, 'members'), limit(200))),
      getDocs(query(collection(db, 'rooms', roomId, 'seats'), limit(30))),
    ]);

    const activeUids = new Set<string>([user.uid]);
    const staleMembers: typeof membersSnap.docs = [];
    for (const d of membersSnap.docs) {
      if (d.id === user.uid) continue;
      const md = d.data() as { joinedAt?: Timestamp | null; updatedAt?: Timestamp | null };
      const alive = isRoomMemberActive(
        {
          joinedAtMs: md.joinedAt?.toMillis?.() ?? 0,
          updatedAtMs: md.updatedAt?.toMillis?.() ?? 0,
        },
        nowMs,
      );
      if (alive) {
        activeUids.add(d.id);
      } else {
        staleMembers.push(d);
      }
    }

    const staleSeats = seatsSnap.docs.filter((s) => {
      const sUid = String(s.data()?.uid || '');
      return sUid && !activeUids.has(sUid);
    });

    const batch = writeBatch(db);
    if (memberSnap.exists()) {
      batch.update(memberRef, payload);
    } else {
      batch.set(memberRef, { ...payload, joinedAt: serverTimestamp() });
    }
    staleMembers.forEach((d) => batch.delete(d.ref));
    staleSeats.forEach((s) => batch.delete(s.ref));

    if (roomSnap.exists()) {
      const roomData = roomSnap.data() ?? {};
      const isHostOrAdmin = roomData.hostId === user.uid || roomId === user.uid;
      if (isHostOrAdmin || options?.canCleanup) {
        batch.update(roomRef, {
          listeners: activeUids.size,
          updatedAt: serverTimestamp(),
        });
      }
    }
    await batch.commit();
  } catch (err) {
    console.warn('heartbeatRoomSessionInFirestore skipped:', err);
  }
}

/** Removes the authenticated user from a room's live members & mic seats, updating listeners strictly to active count (0 hides room). */
export async function leaveRoomSessionInFirestore(
  roomId: string,
  uid: string,
  senderInfo?: {
    name?: string;
    avatar?: string;
    accountId?: string;
    vipTier?: number;
    isHost?: boolean;
  },
): Promise<number> {
  if (!roomId || roomId === '__default__' || !uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
    return 0;
  }
  try {
    const nowMs = Date.now();
    const roomRef = doc(db, 'rooms', roomId);
    const [roomSnap, membersSnap, seatsSnap] = await Promise.all([
      getDoc(roomRef),
      getDocs(query(collection(db, 'rooms', roomId, 'members'), limit(200))),
      getDocs(query(collection(db, 'rooms', roomId, 'seats'), where('uid', '==', uid), limit(30))),
    ]);

    const roomData = roomSnap.data() ?? {};
    const isHost = roomData.hostId === uid || roomId === uid;
    const mods = Array.isArray(roomData.moderators) ? (roomData.moderators as string[]) : [];
    const canCleanup = isHost || mods.includes(uid);

    const myMemberDoc = membersSnap.docs.find((d) => d.id === uid);
    const hasMemberDoc = Boolean(myMemberDoc);
    const otherDocs = membersSnap.docs.filter((d) => d.id !== uid);
    const staleOtherDocs = otherDocs.filter((d) => {
      const md = d.data() as { joinedAt?: Timestamp | null; updatedAt?: Timestamp | null };
      return !isRoomMemberActive(
        {
          joinedAtMs: md.joinedAt?.toMillis?.() ?? 0,
          updatedAtMs: md.updatedAt?.toMillis?.() ?? 0,
        },
        nowMs,
      );
    });
    const activeRemainingCount = Math.max(0, otherDocs.length - staleOtherDocs.length);
    const currentListeners = Math.max(0, Number(roomData.listeners ?? 0));
    const safeRemainingForRule = isHost
      ? activeRemainingCount
      : Math.min(activeRemainingCount, currentListeners);

    const batch = writeBatch(db);
    if (hasMemberDoc) {
      batch.delete(doc(db, 'rooms', roomId, 'members', uid));
    }
    if (canCleanup) {
      staleOtherDocs.forEach((staleDoc) => batch.delete(staleDoc.ref));
    }
    seatsSnap.docs.forEach((s) => batch.delete(s.ref));
    if (roomSnap.exists() && (hasMemberDoc || isHost)) {
      batch.update(roomRef, {
        listeners: safeRemainingForRule,
        updatedAt: serverTimestamp(),
      });
    }
    if (roomSnap.exists() && (hasMemberDoc || seatsSnap.docs.length > 0 || isHost)) {
      const memberData = (myMemberDoc?.data() ?? {}) as {
        name?: string;
        avatar?: string;
        accountId?: string;
        vipTier?: number;
      };
      const displayName = (senderInfo?.name || memberData.name || 'مستخدم').trim().slice(0, 80) || 'مستخدم';
      const leaveIsHost = Boolean(senderInfo?.isHost || isHost);
      const leaveMsgId = `leave_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
      const leavePayload: Record<string, unknown> = {
        id: leaveMsgId,
        senderUid: uid,
        senderName: displayName,
        text: leaveIsHost ? `غادر مالك الغرفة ${displayName} الغرفة` : `غادر ${displayName} الغرفة`,
        type: 'system',
        senderRole: leaveIsHost ? 'host' : mods.includes(uid) ? 'mod' : 'guest',
        createdAt: serverTimestamp(),
      };
      const acctId = senderInfo?.accountId || memberData.accountId;
      if (acctId && /^[0-9]{6,8}$/.test(acctId)) {
        leavePayload.senderAccountId = acctId;
      }
      const avatarCandidate = senderInfo?.avatar || memberData.avatar;
      if (
        avatarCandidate &&
        !avatarCandidate.startsWith('data:') &&
        avatarCandidate.length <= 1000
      ) {
        leavePayload.senderAvatar = avatarCandidate;
      }
      const vipCandidate =
        typeof senderInfo?.vipTier === 'number' ? senderInfo.vipTier : memberData.vipTier;
      if (typeof vipCandidate === 'number' && vipCandidate >= 0 && vipCandidate <= 10) {
        leavePayload.senderVipTier = Math.floor(vipCandidate);
      }
      batch.set(doc(db, 'rooms', roomId, 'messages', leaveMsgId), leavePayload);
    }
    batch.set(
      doc(db, 'publicProfiles', uid),
      {
        currentRoomId: '',
        lastActiveAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      },
      { merge: true }
    );
    await batch.commit();
    return activeRemainingCount;
  } catch (err) {
    console.warn('leaveRoomSessionInFirestore skipped:', err);
    return 0;
  }
}

/** Direct Firestore lookup of a user profile by 6-8 digit numeric account ID or UID. */
export async function lookupPublicProfileById(rawTerm: string): Promise<PublicProfileDoc | null> {
  const term = rawTerm.trim();
  if (!term) return null;
  try {
    if (/^[0-9]{6,8}$/.test(term)) {
      const idSnap = await getDoc(doc(db, 'accountIds', term));
      if (idSnap.exists()) {
        const uid = String(idSnap.data()?.uid || '');
        if (uid) {
          const profSnap = await getDoc(doc(db, 'publicProfiles', uid));
          if (profSnap.exists()) {
            return profSnap.data() as PublicProfileDoc;
          }
        }
      }
      // Fallback: query publicProfiles directly by accountId
      const qSnap = await getDocs(
        query(collection(db, 'publicProfiles'), where('accountId', '==', term), limit(1))
      );
      if (!qSnap.empty) {
        return qSnap.docs[0].data() as PublicProfileDoc;
      }
      return null;
    }
    if (/^[a-zA-Z0-9_-]{6,128}$/.test(term)) {
      const profSnap = await getDoc(doc(db, 'publicProfiles', term));
      if (profSnap.exists()) {
        return profSnap.data() as PublicProfileDoc;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Direct Firestore lookup of a voice room by its unique 6-8 digit numeric Room ID, host UID, or room document ID. */
export async function lookupRoomById(rawTerm: string): Promise<VoiceRoomDoc | null> {
  const term = rawTerm.trim();
  if (!term) return null;
  try {
    if (/^[0-9]{6,8}$/.test(term)) {
      const numSnap = await getDoc(doc(db, 'roomNumbers', term));
      if (numSnap.exists()) {
        const roomId = String(numSnap.data()?.roomId || '');
        if (roomId) {
          const roomSnap = await getDoc(doc(db, 'rooms', roomId));
          if (roomSnap.exists()) {
            return roomSnap.data() as VoiceRoomDoc;
          }
        }
      }
      // Fallback: query rooms directly by roomNumber
      const qSnap = await getDocs(
        query(collection(db, 'rooms'), where('roomNumber', '==', term), limit(1))
      );
      if (!qSnap.empty) {
        return qSnap.docs[0].data() as VoiceRoomDoc;
      }
      return null;
    }
    if (/^[a-zA-Z0-9_-]{6,128}$/.test(term)) {
      const roomSnap = await getDoc(doc(db, 'rooms', term));
      if (roomSnap.exists()) {
        return roomSnap.data() as VoiceRoomDoc;
      }
    }
    return null;
  } catch {
    return null;
  }
}

export async function deleteRealRoom(roomId: string): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await deleteDoc(doc(db, 'rooms', roomId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function toggleRoomLock(roomId: string, isLocked: boolean): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      isLocked,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateRoomSettingsInFirestore(
  roomId: string,
  patch: {
    title?: string;
    tag?: string;
    micLayout?: number;
    isLocked?: boolean;
    coverUrl?: string;
    coverExpiresAt?: number;
    backgroundUrl?: string;
    backgroundExpiresAt?: number;
    hostName?: string;
    country?: CountryCode;
    moderators?: string[];
    lockedSeats?: number[];
    textChatEnabled?: boolean;
    micApprovalRequired?: boolean;
  }
): Promise<void> {
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.title === 'string' && patch.title.trim()) {
    clean.title = patch.title.trim().slice(0, 80);
  }
  if (typeof patch.tag === 'string' && patch.tag.trim()) {
    clean.tag = patch.tag.trim().slice(0, 40);
  }
  if (typeof patch.micLayout === 'number') clean.micLayout = patch.micLayout;
  if (typeof patch.isLocked === 'boolean') clean.isLocked = patch.isLocked;
  if (Array.isArray(patch.moderators)) {
    clean.moderators = Array.from(new Set(patch.moderators.filter((u) => typeof u === 'string' && u.length > 0))).slice(0, 20);
  }
  if (Array.isArray(patch.lockedSeats)) {
    clean.lockedSeats = Array.from(
      new Set(patch.lockedSeats.filter((n) => typeof n === 'number' && Number.isInteger(n) && n >= 1 && n <= 30))
    ).slice(0, 30);
  }
  if (typeof patch.textChatEnabled === 'boolean') {
    clean.textChatEnabled = patch.textChatEnabled;
  }
  if (typeof patch.micApprovalRequired === 'boolean') {
    clean.micApprovalRequired = patch.micApprovalRequired;
  }
  if (
    typeof patch.coverUrl === 'string' &&
    !patch.coverUrl.startsWith('data:') &&
    patch.coverUrl.length <= 1000
  ) {
    clean.coverUrl = patch.coverUrl;
  }
  if (typeof patch.coverExpiresAt === 'number' && Number.isFinite(patch.coverExpiresAt) && patch.coverExpiresAt >= 0) {
    clean.coverExpiresAt = Math.floor(patch.coverExpiresAt);
  }
  if (
    typeof patch.backgroundUrl === 'string' &&
    !patch.backgroundUrl.startsWith('data:') &&
    patch.backgroundUrl.length <= 1000
  ) {
    clean.backgroundUrl = patch.backgroundUrl;
  }
  if (
    typeof patch.backgroundExpiresAt === 'number' &&
    Number.isFinite(patch.backgroundExpiresAt) &&
    patch.backgroundExpiresAt >= 0
  ) {
    clean.backgroundExpiresAt = Math.floor(patch.backgroundExpiresAt);
  }
  if (Object.keys(clean).length <= 1) return;
  const roomRef = doc(db, 'rooms', roomId);
  try {
    const snap = await getDoc(roomRef);
    if (snap.exists()) {
      await updateDoc(roomRef, clean);
    } else if (auth.currentUser && (roomId === auth.currentUser.uid || roomId.startsWith('room_'))) {
      // Create the host's persistent room document on first customization so cover/background/name never get lost
      const uid = auth.currentUser.uid;
      const roomNumber = await reserveUniqueRoomNumber(uid);
      await setDoc(roomRef, {
        id: roomId,
        roomNumber,
        title: (typeof clean.title === 'string' && clean.title) || 'غرفة لمتنا الملكية',
        hostId: uid,
        hostName: (patch.hostName || auth.currentUser.displayName || 'مضيف').trim().slice(0, 80),
        country: patch.country || 'DZ',
        category: 'Party',
        listeners: 1,
        theme: 'violet',
        tag: (typeof clean.tag === 'string' && clean.tag) || 'Party',
        isLocked: typeof clean.isLocked === 'boolean' ? clean.isLocked : false,
        ...(typeof clean.micLayout === 'number' ? { micLayout: clean.micLayout } : { micLayout: 9 }),
        ...(typeof clean.coverUrl === 'string' ? { coverUrl: clean.coverUrl } : {}),
        ...(typeof clean.backgroundUrl === 'string' ? { backgroundUrl: clean.backgroundUrl } : {}),
        ...(typeof clean.backgroundExpiresAt === 'number' ? { backgroundExpiresAt: clean.backgroundExpiresAt } : {}),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch {
    // Non-host or non-Firestore rooms persist locally without throwing
  }
}

/** Direct real-time subscription to the authenticated user's own /publicProfiles/{uid} document. */
export function subscribeOwnPublicProfile(
  uid: string,
  onData: (profile: PublicProfileDoc | null) => void,
): Unsubscribe {
  if (!uid) {
    onData(null);
    return () => {};
  }
  const ref = doc(db, 'publicProfiles', uid);
  return onSnapshot(
    ref,
    (snap) => {
      onData(snap.exists() ? (snap.data() as PublicProfileDoc) : null);
    },
    (err) => {
      console.error('subscribeOwnPublicProfile failed:', err);
    },
  );
}

/** Live subscription to non-PII public profiles for discovery and leaderboards. */
export function subscribePublicProfiles(
  onData: (profiles: PublicProfileDoc[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'publicProfiles';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      onData(snap.docs.map((d) => d.data() as PublicProfileDoc));
    },
    (error) => {
      console.error('subscribePublicProfiles failed:', error);
      onError?.(error instanceof Error ? error : new Error(String(error)));
    }
  );
}

/** Fetches specific missing public profiles (e.g. for followers/following/leaderboards beyond list limit). */
export async function fetchPublicProfilesByIds(uids: string[]): Promise<PublicProfileDoc[]> {
  const clean = Array.from(
    new Set(uids.filter((id) => typeof id === 'string' && /^[a-zA-Z0-9_-]{1,128}$/.test(id))),
  ).slice(0, 60);
  if (clean.length === 0) return [];
  const results = await Promise.all(
    clean.map(async (uid) => {
      try {
        const snap = await getDoc(doc(db, 'publicProfiles', uid));
        return snap.exists() ? (snap.data() as PublicProfileDoc) : null;
      } catch {
        return null;
      }
    }),
  );
  return results.filter((p): p is PublicProfileDoc => p !== null);
}

/** Sync owner's edited non-PII fields across /users/{uid}, /publicProfiles/{uid}, and their canonical room /rooms/{uid}. */
export async function updateOwnProfileInFirestore(
  uid: string,
  patch: {
    displayName?: string;
    bio?: string;
    country?: CountryCode;
    gender?: 'male' | 'female';
    age?: number;
    onboardingCompleted?: boolean;
    photoURL?: string;
    previousStaticPhotoURL?: string;
    animatedAvatarExpiresAt?: number;
    animatedAvatarIsGif?: boolean;
    coverUrl?: string;
  }
): Promise<void> {
  const userClean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const pubClean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  const roomClean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.displayName !== undefined) {
    const cleanName = patch.displayName.trim().slice(0, 80);
    if (cleanName) {
      userClean.displayName = cleanName;
      pubClean.displayName = cleanName;
      roomClean.hostName = cleanName;
    }
  }
  if (patch.bio !== undefined) {
    const cleanBio = patch.bio.trim().slice(0, 300);
    userClean.bio = cleanBio;
    pubClean.bio = cleanBio;
  }
  if (patch.country !== undefined) {
    userClean.country = patch.country;
    pubClean.country = patch.country;
    roomClean.country = patch.country;
  }
  if (patch.gender === 'male' || patch.gender === 'female') {
    userClean.gender = patch.gender;
    pubClean.gender = patch.gender;
  }
  if (
    typeof patch.age === 'number' &&
    Number.isFinite(patch.age) &&
    patch.age >= 13 &&
    patch.age <= 99
  ) {
    const cleanAge = Math.floor(patch.age);
    userClean.age = cleanAge;
    pubClean.age = cleanAge;
  }
  if (typeof patch.onboardingCompleted === 'boolean') {
    userClean.onboardingCompleted = patch.onboardingCompleted;
  }
  if (
    typeof patch.photoURL === 'string' &&
    !patch.photoURL.startsWith('data:') &&
    patch.photoURL.length <= 1000
  ) {
    pubClean.photoURL = patch.photoURL;
  }
  if (
    typeof patch.previousStaticPhotoURL === 'string' &&
    !patch.previousStaticPhotoURL.startsWith('data:') &&
    patch.previousStaticPhotoURL.length <= 1000
  ) {
    pubClean.previousStaticPhotoURL = patch.previousStaticPhotoURL;
  }
  if (
    typeof patch.animatedAvatarExpiresAt === 'number' &&
    Number.isFinite(patch.animatedAvatarExpiresAt) &&
    patch.animatedAvatarExpiresAt >= 0
  ) {
    pubClean.animatedAvatarExpiresAt = Math.floor(patch.animatedAvatarExpiresAt);
  }
  if (typeof patch.animatedAvatarIsGif === 'boolean') {
    pubClean.animatedAvatarIsGif = patch.animatedAvatarIsGif;
  }
  if (
    typeof patch.coverUrl === 'string' &&
    !patch.coverUrl.startsWith('data:') &&
    patch.coverUrl.length <= 1000
  ) {
    pubClean.coverUrl = patch.coverUrl;
  }

  if (Object.keys(userClean).length <= 1 && Object.keys(pubClean).length <= 1) return;

  try {
    const batch = writeBatch(db);
    if (Object.keys(userClean).length > 1) {
      batch.set(doc(db, 'users', uid), userClean, { merge: true });
    }
    if (Object.keys(pubClean).length > 1) {
      batch.set(doc(db, 'publicProfiles', uid), pubClean, { merge: true });
    }
    await batch.commit();

    // Keep user's personal room country & hostName strictly synced with their account
    if (Object.keys(roomClean).length > 1) {
      const roomRef = doc(db, 'rooms', uid);
      const roomSnap = await getDoc(roomRef);
      if (roomSnap.exists()) {
        await updateDoc(roomRef, roomClean).catch(() => {});
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `publicProfiles/${uid}`);
  }
}

/** Real per-user follow toggle persisted under /users/{uid}/follows, /userFollows/{myUid}_{targetUid}, AND sends a real follow notification to /users/{targetUid}/notifications. */
export async function toggleFollowInFirestore(
  myUid: string,
  target: { uid: string; displayName: string; country?: string },
  currentlyFollowing: boolean,
  followerInfo?: { name?: string; avatar?: string; accountId?: string } | string
): Promise<void> {
  const path = `users/${myUid}/follows/${target.uid}`;
  const edgeId = `${myUid}_${target.uid}`;
  const followerName =
    (typeof followerInfo === 'string' ? followerInfo : followerInfo?.name)?.trim().slice(0, 80) ||
    'مستخدم';
  const followerAvatar =
    typeof followerInfo === 'object' &&
    followerInfo?.avatar &&
    !followerInfo.avatar.startsWith('data:') &&
    followerInfo.avatar.length <= 1000
      ? followerInfo.avatar
      : undefined;
  const followerAccountId =
    typeof followerInfo === 'object' &&
    followerInfo?.accountId &&
    /^[0-9]{6,8}$/.test(followerInfo.accountId)
      ? followerInfo.accountId
      : undefined;

  try {
    const privateRef = doc(db, 'users', myUid, 'follows', target.uid);
    const edgeRef = doc(db, 'userFollows', edgeId);
    const batch = writeBatch(db);

    if (currentlyFollowing) {
      batch.delete(privateRef);
      batch.delete(edgeRef);
      await batch.commit();
    } else {
      batch.set(privateRef, {
        targetUid: target.uid,
        displayName: target.displayName.slice(0, 80),
        country: (target.country || 'DZ').slice(0, 4),
        createdAt: serverTimestamp(),
      });
      batch.set(edgeRef, {
        followerUid: myUid,
        targetUid: target.uid,
        followerName,
        targetName: target.displayName.slice(0, 80),
        createdAt: serverTimestamp(),
      });
      await batch.commit();

      // Send real system notification to the followed user's inbox
      try {
        const notifId = `flw-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        const notifPayload: Record<string, unknown> = {
          type: 'follow',
          fromUid: myUid,
          fromName: followerName,
          text: `قام ${followerName} بمتابعتك الآن!`,
          read: false,
          createdAt: serverTimestamp(),
        };
        if (followerAvatar) notifPayload.fromAvatar = followerAvatar;
        if (followerAccountId) notifPayload.fromAccountId = followerAccountId;
        await setDoc(doc(db, 'users', target.uid, 'notifications', notifId), notifPayload);
      } catch (notifErr) {
        console.warn('Follow notification skipped:', notifErr);
      }
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function blockUserInFirestore(
  myUid: string,
  target: { uid: string; displayName: string; country?: string }
): Promise<void> {
  const path = `users/${myUid}/blocks/${target.uid}`;
  try {
    await setDoc(doc(db, 'users', myUid, 'blocks', target.uid), {
      targetUid: target.uid,
      displayName: target.displayName.slice(0, 80),
      country: (target.country || 'DZ').slice(0, 4),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function unblockUserInFirestore(myUid: string, targetUid: string): Promise<void> {
  const path = `users/${myUid}/blocks/${targetUid}`;
  try {
    await deleteDoc(doc(db, 'users', myUid, 'blocks', targetUid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeUserRelations(
  uid: string,
  kind: 'follows' | 'blocks',
  onData: (items: { targetUid: string; displayName: string; country?: string }[]) => void
): Unsubscribe {
  const q = query(collection(db, 'users', uid, kind), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      onData(
        snap.docs.map((d) => {
          const data = d.data() as { targetUid: string; displayName: string; country?: string };
          return {
            targetUid: data.targetUid || d.id,
            displayName: data.displayName || 'مستخدم',
            country: data.country,
          };
        })
      );
    },
    (err) => {
      console.error(`subscribeUserRelations(${kind}) failed:`, err);
    }
  );
}

/** OWNER / ADMIN ONLY: live subscription to all registered user accounts (with real email/phone/UID). */
export function subscribeAllUsersAdmin(
  onData: (users: FirestoreUserWallet[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'users';
  const q = query(collection(db, path), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as FirestoreUserWallet)
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

/** OWNER / ADMIN ONLY: update user coins, diamonds, VIP points, or ban status atomically. */
export async function adminUpdateUserAccount(
  targetUid: string,
  patch: {
    coins?: number;
    diamonds?: number;
    vipPoints?: number;
    banned?: boolean;
    role?: UserRole;
  }
): Promise<void> {
  const path = `users/${targetUid}`;
  try {
    const userPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    const pubPatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.coins !== undefined) userPatch.coins = Math.max(0, Math.floor(patch.coins));
    if (patch.diamonds !== undefined) userPatch.diamonds = Math.max(0, Math.floor(patch.diamonds));
    if (patch.vipPoints !== undefined) {
      const pts = Math.max(0, Math.floor(patch.vipPoints));
      const tier = resolveVipTierFromPoints(pts);
      userPatch.vipPoints = pts;
      userPatch.vipTier = tier;
      pubPatch.vipTier = tier;
    }
    if (patch.banned !== undefined) userPatch.banned = patch.banned;
    if (patch.role !== undefined) userPatch.role = patch.role;

    const batch = writeBatch(db);
    batch.update(doc(db, 'users', targetUid), userPatch);
    if (Object.keys(pubPatch).length > 1) {
      batch.set(doc(db, 'publicProfiles', targetUid), pubPatch, { merge: true });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** OWNER ONLY (verified Ahmeddjedili7@gmail.com): list/grant/revoke delegated admins. */
export function subscribeAdminGrants(
  onData: (admins: AdminGrantDoc[]) => void
): Unsubscribe {
  const q = query(collection(db, 'admins'), limit(50));
  return onSnapshot(
    q,
    (snap) => onData(snap.docs.map((d) => d.data() as AdminGrantDoc)),
    () => onData([])
  );
}

export async function grantAdminByUid(uid: string, note: string): Promise<void> {
  const cleanUid = uid.trim();
  const path = `admins/${cleanUid}`;
  try {
    await setDoc(doc(db, 'admins', cleanUid), {
      uid: cleanUid,
      note: note.trim().slice(0, 120),
      grantedBy: ADMIN_EMAIL,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function revokeAdminByUid(uid: string): Promise<void> {
  const path = `admins/${uid}`;
  try {
    await deleteDoc(doc(db, 'admins', uid));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export function subscribeAgencyConfig(
  onData: (config: AppAgencyConfig | null) => void
): Unsubscribe {
  return onSnapshot(
    doc(db, 'appConfig', 'agency'),
    (snap) => onData(snap.exists() ? (snap.data() as AppAgencyConfig) : null),
    () => onData(null)
  );
}

export async function saveAgencyConfig(config: {
  agencyName: string;
  agencyId: string;
  contactNote: string;
}): Promise<void> {
  const path = 'appConfig/agency';
  try {
    await setDoc(doc(db, 'appConfig', 'agency'), {
      agencyName: config.agencyName.trim().slice(0, 80),
      agencyId: config.agencyId.trim().slice(0, 64),
      contactNote: config.contactNote.trim().slice(0, 240),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export interface UserReportDoc {
  id: string;
  reporterUid: string;
  reporterName?: string;
  targetType: 'user' | 'room' | 'photo';
  targetId: string;
  targetName?: string;
  reason: string;
  details?: string;
  status: 'pending' | 'resolved' | 'dismissed';
  resolutionNote?: string;
  createdAt?: Timestamp | null;
  reviewedAt?: Timestamp | null;
}

export function subscribeReports(
  onData: (reports: UserReportDoc[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const path = 'reports';
  const q = query(collection(db, path), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<UserReportDoc, 'id'>) }))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    },
  );
}

export async function submitUserReport(params: {
  reporterUid: string;
  reporterName?: string;
  targetType: 'user' | 'room' | 'photo';
  targetId: string;
  targetName?: string;
  reason: string;
  details?: string;
}): Promise<string> {
  const reportId = `rep-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const path = `reports/${reportId}`;
  try {
    const payload: Record<string, unknown> = {
      reporterUid: params.reporterUid,
      targetType: params.targetType,
      targetId: params.targetId.slice(0, 128),
      reason: params.reason.trim().slice(0, 200),
      status: 'pending',
      createdAt: serverTimestamp(),
    };
    if (params.reporterName) payload.reporterName = params.reporterName.trim().slice(0, 80);
    if (params.targetName) payload.targetName = params.targetName.trim().slice(0, 80);
    if (params.details) payload.details = params.details.trim().slice(0, 600);
    await setDoc(doc(db, 'reports', reportId), payload);
    return reportId;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateReportStatus(
  reportId: string,
  status: 'pending' | 'resolved' | 'dismissed',
  resolutionNote?: string,
): Promise<void> {
  const path = `reports/${reportId}`;
  try {
    const clean: Record<string, unknown> = {
      status,
      reviewedAt: serverTimestamp(),
    };
    if (resolutionNote !== undefined) clean.resolutionNote = resolutionNote.trim().slice(0, 240);
    await updateDoc(doc(db, 'reports', reportId), clean);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteReport(reportId: string): Promise<void> {
  const path = `reports/${reportId}`;
  try {
    await deleteDoc(doc(db, 'reports', reportId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

/** Owner-only: clear or update a user's public profile photo URL. */
export async function adminUpdateProfilePhoto(uid: string, photoURL: string): Promise<void> {
  const path = `publicProfiles/${uid}`;
  try {
    await updateDoc(doc(db, 'publicProfiles', uid), {
      photoURL: photoURL.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

/** Owner-only: update or clear a room's cover/background URL. */
export async function adminUpdateRoomCover(roomId: string, coverUrl: string): Promise<void> {
  const path = `rooms/${roomId}`;
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      coverUrl: coverUrl.trim().slice(0, 500),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export interface RoomGiftEventDoc {
  id: string;
  senderUid: string;
  senderName: string;
  senderAvatar?: string;
  recipientName?: string;
  recipientUids?: string[];
  recipientNames?: string[];
  recipientSeats?: number[];
  giftId: string;
  giftName: string;
  categoryLabel?: string;
  quantity: number;
  unitPrice: number;
  totalCoins: number;
  videoUrl?: string;
  svgaUrl?: string;
  imageUrl?: string;
  isLucky?: boolean;
  luckyGiftId?: string;
  isWin?: boolean;
  multiplier?: number;
  prizeCoins?: number;
  drawId?: string;
  createdAt?: Timestamp | null;
}

/** Broadcasts a sent gift into /rooms/{roomId}/giftEvents so everyone in the room plays it live. */
export async function broadcastRoomGiftEvent(
  roomId: string,
  event: Omit<RoomGiftEventDoc, 'id' | 'createdAt'>,
): Promise<string | null> {
  if (!roomId || roomId === '__default__') return null;
  const eventId = `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const payload: Record<string, unknown> = {
    senderUid: event.senderUid,
    senderName: event.senderName.trim().slice(0, 80) || 'مستخدم',
    giftId: event.giftId.slice(0, 300),
    giftName: event.giftName.trim().slice(0, 120) || 'هدية',
    quantity: Math.max(1, Math.min(99, Math.floor(event.quantity))),
    unitPrice: Math.max(0, Math.floor(event.unitPrice)),
    totalCoins: Math.max(0, Math.floor(event.totalCoins)),
    createdAt: serverTimestamp(),
  };
  if (
    event.senderAvatar &&
    !event.senderAvatar.startsWith('data:') &&
    (event.senderAvatar.startsWith('http') ||
      event.senderAvatar.startsWith('/') ||
      event.senderAvatar.startsWith('fsmedia://')) &&
    event.senderAvatar.length <= 1000
  ) {
    payload.senderAvatar = event.senderAvatar;
  }
  if (event.recipientName) {
    payload.recipientName = event.recipientName.trim().slice(0, 160);
  }
  if (Array.isArray(event.recipientUids) && event.recipientUids.length > 0) {
    payload.recipientUids = event.recipientUids.slice(0, 30);
  }
  if (Array.isArray(event.recipientNames) && event.recipientNames.length > 0) {
    payload.recipientNames = event.recipientNames.slice(0, 30);
  }
  if (Array.isArray(event.recipientSeats) && event.recipientSeats.length > 0) {
    payload.recipientSeats = event.recipientSeats.slice(0, 30);
  }
  if (event.categoryLabel) {
    payload.categoryLabel = event.categoryLabel.trim().slice(0, 60);
  }
  if (event.videoUrl && event.videoUrl.length <= 1200) {
    payload.videoUrl = event.videoUrl;
  }
  if (event.svgaUrl && event.svgaUrl.length <= 1200) {
    payload.svgaUrl = event.svgaUrl;
  }
  if (event.imageUrl && event.imageUrl.length <= 1200) {
    payload.imageUrl = event.imageUrl;
  }
  if (typeof event.isLucky === 'boolean') payload.isLucky = event.isLucky;
  if (event.luckyGiftId) payload.luckyGiftId = event.luckyGiftId.slice(0, 64);
  if (typeof event.isWin === 'boolean') payload.isWin = event.isWin;
  if (typeof event.multiplier === 'number') payload.multiplier = Math.max(0, Math.min(500, event.multiplier));
  if (typeof event.prizeCoins === 'number') payload.prizeCoins = Math.max(0, Math.floor(event.prizeCoins));
  if (event.drawId && /^[a-zA-Z0-9_-]{1,128}$/.test(event.drawId)) payload.drawId = event.drawId;

  try {
    await setDoc(doc(db, 'rooms', roomId, 'giftEvents', eventId), payload);
    return eventId;
  } catch (err) {
    console.error('broadcastRoomGiftEvent failed:', err);
    return null;
  }
}

/** Subscribes to newly added gift events in a Firestore room (ordered newest-first so gifts ALWAYS sync past 30 events). */
export function subscribeRoomGiftEvents(
  roomId: string,
  onNewEvent: (ev: RoomGiftEventDoc) => void,
): Unsubscribe {
  if (!roomId || roomId === '__default__') {
    return () => {};
  }
  const seen = new Set<string>();
  let initialized = false;
  const q = query(
    collection(db, 'rooms', roomId, 'giftEvents'),
    orderBy('createdAt', 'desc'),
    limit(20),
  );
  return onSnapshot(
    q,
    (snap) => {
      if (!initialized) {
        snap.docs.forEach((d) => seen.add(d.id));
        initialized = true;
        return;
      }
      snap.docChanges().forEach((change) => {
        if (change.type !== 'added') return;
        if (seen.has(change.doc.id)) return;
        seen.add(change.doc.id);
        const data = change.doc.data() as Omit<RoomGiftEventDoc, 'id'>;
        onNewEvent({ id: change.doc.id, ...data });
      });
    },
    (err) => {
      console.error('subscribeRoomGiftEvents failed:', roomId, err);
    },
  );
}

// ============================================================================
// REAL-TIME MIC SEATS (Strictly real Firebase accounts — ZERO fake occupants)
// ============================================================================
export interface RoomSeatDoc {
  seatNum: number;
  uid: string;
  accountId?: string;
  name: string;
  avatar?: string;
  muted: boolean;
  reaction?: string;
  frameUrl?: string;
  frameKind?: 'svga' | 'video' | 'image';
  waveUrl?: string;
  waveKind?: 'svga' | 'video' | 'image';
  joinedAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export function subscribeRoomSeats(
  roomId: string,
  onData: (seats: Record<number, RoomSeatDoc>) => void,
): Unsubscribe {
  if (!roomId || roomId === '__default__') {
    onData({});
    return () => {};
  }
  const q = query(collection(db, 'rooms', roomId, 'seats'), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      // Deduplicate by uid: if a user briefly has >1 seat doc, keep only the newest one
      const bestSeatByUid = new Map<string, { seatNum: number; tsMs: number; doc: RoomSeatDoc }>();
      snap.docs.forEach((d) => {
        const data = d.data() as RoomSeatDoc;
        const num = Number(data.seatNum || d.id);
        if (!Number.isFinite(num) || num < 1 || num > 30 || !data.uid) return;
        const hasPendingWrite = d.metadata.hasPendingWrites || data.joinedAt === null;
        const tsMs = hasPendingWrite
          ? Number.MAX_SAFE_INTEGER
          : (data.joinedAt?.toMillis?.() ?? data.updatedAt?.toMillis?.() ?? 0);
        const existing = bestSeatByUid.get(data.uid);
        if (
          !existing ||
          tsMs > existing.tsMs ||
          (tsMs === existing.tsMs && num < existing.seatNum)
        ) {
          bestSeatByUid.set(data.uid, {
            seatNum: num,
            tsMs,
            doc: { ...data, seatNum: num },
          });
        }
      });
      const map: Record<number, RoomSeatDoc> = {};
      bestSeatByUid.forEach((entry) => {
        map[entry.seatNum] = entry.doc;
      });
      onData(map);
    },
    (err) => {
      console.warn('subscribeRoomSeats error:', err);
    },
  );
}

export async function ensurePersonalRoomInFirestore(
  roomId: string,
  host: {
    uid: string;
    name: string;
    accountId?: string;
    country?: string;
    title?: string;
    coverUrl?: string;
  },
): Promise<{ ok: boolean; roomNumber?: string }> {
  if (!roomId || roomId === '__default__' || roomId !== host.uid) return { ok: false };
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) return { ok: false };
  try {
    const roomRef = doc(db, 'rooms', roomId);
    const [snap, hostRoomsSnap] = await Promise.all([
      getDoc(roomRef),
      getDocs(query(collection(db, 'rooms'), where('hostId', '==', host.uid), limit(15))),
    ]);

    const legacyDuplicates = hostRoomsSnap.docs.filter((d) => d.id !== roomId);
    const existingData = snap.exists() ? (snap.data() as VoiceRoomDoc) : null;

    let roomNumber =
      existingData?.roomNumber && /^[0-9]{6,8}$/.test(existingData.roomNumber)
        ? existingData.roomNumber
        : undefined;
    if (!roomNumber) {
      roomNumber = await reserveUniqueRoomNumber(host.uid, host.accountId);
    }

    const fallbackCover =
      existingData?.coverUrl ||
      host.coverUrl ||
      legacyDuplicates.map((d) => (d.data() as VoiceRoomDoc)?.coverUrl).find(Boolean);
    const fallbackBg =
      existingData?.backgroundUrl ||
      legacyDuplicates.map((d) => (d.data() as VoiceRoomDoc)?.backgroundUrl).find(Boolean);

    const batch = writeBatch(db);
    let needsCommit = false;

    if (snap.exists()) {
      const patch: Record<string, unknown> = {};
      if (!existingData?.roomNumber && roomNumber) {
        patch.roomNumber = roomNumber;
      }
      if (!existingData?.coverUrl && fallbackCover && fallbackCover.length <= 1000) {
        patch.coverUrl = fallbackCover;
      }
      if (!existingData?.backgroundUrl && fallbackBg && fallbackBg.length <= 1000) {
        patch.backgroundUrl = fallbackBg;
      }
      if (Object.keys(patch).length > 0) {
        patch.updatedAt = serverTimestamp();
        batch.update(roomRef, patch);
        needsCommit = true;
      }
    } else {
      const country =
        host.country && host.country.length >= 2 && host.country.length <= 4
          ? host.country
          : 'DZ';
      const title = (host.title || 'غرفة لمتنا الملكية').trim().slice(0, 80) || 'غرفة لمتنا الملكية';
      const createPayload: Record<string, unknown> = {
        id: roomId,
        roomNumber,
        title,
        hostId: host.uid,
        hostName: host.name.trim().slice(0, 80) || 'مستخدم',
        country,
        category: 'Party',
        listeners: 1,
        theme: 'violet',
        tag: 'مجلس صوتي',
        isLocked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (fallbackCover && fallbackCover.length <= 1000) {
        createPayload.coverUrl = fallbackCover;
      }
      if (fallbackBg && fallbackBg.length <= 1000) {
        createPayload.backgroundUrl = fallbackBg;
      }
      batch.set(roomRef, createPayload);
      needsCommit = true;
    }

    // Delete any legacy duplicate rooms created earlier by the same host
    if (legacyDuplicates.length > 0) {
      legacyDuplicates.forEach((dup) => batch.delete(dup.ref));
      needsCommit = true;
    }

    // Keep publicProfiles ownedRoomId & ownedRoomNumber always in sync
    batch.set(
      doc(db, 'publicProfiles', host.uid),
      {
        ownedRoomId: roomId,
        ownedRoomNumber: roomNumber,
        roomLocked: Boolean(existingData?.isLocked),
        updatedAt: serverTimestamp(),
      },
      { merge: true },
    );
    needsCommit = true;

    if (needsCommit) {
      await batch.commit();
    }
    return { ok: true, roomNumber };
  } catch (err) {
    console.warn('ensurePersonalRoomInFirestore failed:', err);
    return { ok: false };
  }
}

export async function takeRoomSeatInFirestore(
  roomId: string,
  params: {
    seatNum: number;
    previousSeatNum?: number;
    uid: string;
    accountId?: string;
    name: string;
    avatar?: string;
    muted: boolean;
    frameUrl?: string;
    frameKind?: 'svga' | 'video' | 'image';
    waveUrl?: string;
    waveKind?: 'svga' | 'video' | 'image';
    roomMeta?: {
      title?: string;
      country?: string;
    };
  },
): Promise<{ ok: boolean; message?: string }> {
  if (!roomId || roomId === '__default__') {
    return { ok: false, message: 'معرّف الغرفة غير صالح.' };
  }
  const seatNum = Math.floor(params.seatNum);
  if (seatNum < 1 || seatNum > 30) {
    return { ok: false, message: 'رقم الميكروفون غير صالح.' };
  }
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
    return { ok: false, message: 'معرّف الغرفة غير مدعوم.' };
  }

  try {
    const roomRef = doc(db, 'rooms', roomId);
    const seatRef = doc(db, 'rooms', roomId, 'seats', String(seatNum));
    const [roomSnap, seatSnap] = await Promise.all([getDoc(roomRef), getDoc(seatRef)]);

    // If this seat is already occupied by someone else, reject cleanly
    if (seatSnap.exists() && seatSnap.data()?.uid && seatSnap.data()?.uid !== params.uid) {
      return {
        ok: false,
        message: `هذا الميكروفون مشغول حالياً بواسطة ${seatSnap.data()?.name || 'مستخدم آخر'}.`,
      };
    }

    // If the user is already sitting on this exact seat, refresh state AND purge any stale duplicate seats for this uid
    if (seatSnap.exists() && seatSnap.data()?.uid === params.uid) {
      const updatePayload: Record<string, unknown> = {
        name: params.name.trim().slice(0, 80) || 'مستخدم',
        muted: Boolean(params.muted),
        frameUrl: params.frameUrl && params.frameUrl.length <= 1000 ? params.frameUrl : '',
        waveUrl: params.waveUrl && params.waveUrl.length <= 1000 ? params.waveUrl : '',
        updatedAt: serverTimestamp(),
      };
      if (params.frameKind) updatePayload.frameKind = params.frameKind;
      if (params.waveKind) updatePayload.waveKind = params.waveKind;
      if (params.accountId && /^[0-9]{6,8}$/.test(params.accountId)) {
        updatePayload.accountId = params.accountId;
      }
      if (params.avatar && params.avatar.length <= 1000) {
        updatePayload.avatar = params.avatar;
      }
      const dupSnap = await getDocs(
        query(collection(db, 'rooms', roomId, 'seats'), where('uid', '==', params.uid), limit(30)),
      );
      const cleanupBatch = writeBatch(db);
      cleanupBatch.update(seatRef, updatePayload);
      dupSnap.docs.forEach((d) => {
        const docSeatNum = Number(d.data()?.seatNum || d.id);
        if (d.id !== String(seatNum) && docSeatNum !== seatNum) {
          cleanupBatch.delete(d.ref);
        }
      });
      await cleanupBatch.commit();
      return { ok: true };
    }

    const batch = writeBatch(db);

    // Auto-create personal room document atomically if the user entered "غرفتي" (roomId === uid)
    if (!roomSnap.exists()) {
      if (roomId !== params.uid) {
        return {
          ok: false,
          message: 'هذه الغرفة غير مسجلة في قاعدة البيانات بعد — أعد الدخول أو أنشئ غرفة جديدة.',
        };
      }
      const country =
        params.roomMeta?.country &&
        params.roomMeta.country.length >= 2 &&
        params.roomMeta.country.length <= 4
          ? params.roomMeta.country
          : 'DZ';
      const title =
        (params.roomMeta?.title || 'غرفة لمتنا الملكية').trim().slice(0, 80) ||
        'غرفة لمتنا الملكية';
      batch.set(roomRef, {
        id: roomId,
        title,
        hostId: params.uid,
        hostName: params.name.trim().slice(0, 80) || 'مستخدم',
        country,
        category: 'Party',
        listeners: 1,
        theme: 'violet',
        tag: 'مجلس صوتي',
        isLocked: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }

    // Remove ALL other seats belonging to this user so they can never appear duplicated across mics
    const existingUserSeatsSnap = await getDocs(
      query(collection(db, 'rooms', roomId, 'seats'), where('uid', '==', params.uid), limit(30)),
    );
    const deletedSeatIds = new Set<string>();
    existingUserSeatsSnap.docs.forEach((d) => {
      const docSeatNum = Number(d.data()?.seatNum || d.id);
      if (d.id !== String(seatNum) && docSeatNum !== seatNum) {
        batch.delete(d.ref);
        deletedSeatIds.add(d.id);
      }
    });
    if (
      params.previousSeatNum &&
      params.previousSeatNum >= 1 &&
      params.previousSeatNum <= 30 &&
      params.previousSeatNum !== seatNum
    ) {
      const prevId = String(Math.floor(params.previousSeatNum));
      if (!deletedSeatIds.has(prevId)) {
        const prevRef = doc(db, 'rooms', roomId, 'seats', prevId);
        const prevSnap = await getDoc(prevRef);
        if (prevSnap.exists() && prevSnap.data()?.uid === params.uid) {
          batch.delete(prevRef);
        }
      }
    }

    const payload: Record<string, unknown> = {
      seatNum,
      uid: params.uid,
      name: params.name.trim().slice(0, 80) || 'مستخدم',
      muted: Boolean(params.muted),
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.accountId && /^[0-9]{6,8}$/.test(params.accountId)) {
      payload.accountId = params.accountId;
    }
    if (params.avatar && params.avatar.length <= 1000) {
      payload.avatar = params.avatar;
    }
    if (params.frameUrl && params.frameUrl.length <= 1000) {
      payload.frameUrl = params.frameUrl;
      if (params.frameKind) payload.frameKind = params.frameKind;
    }
    if (params.waveUrl && params.waveUrl.length <= 1000) {
      payload.waveUrl = params.waveUrl;
      if (params.waveKind) payload.waveKind = params.waveKind;
    }
    batch.set(seatRef, payload);

    await batch.commit();
    return { ok: true };
  } catch (err) {
    console.warn('takeRoomSeatInFirestore failed:', err);
    return { ok: false, message: 'تعذر الجلوس على الميكروفون — تحقق من الاتصال وصلاحيات الغرفة' };
  }
}

export async function leaveRoomSeatInFirestore(roomId: string, seatNum: number): Promise<void> {
  if (!roomId || roomId === '__default__' || seatNum < 1 || seatNum > 30) return;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'seats', String(Math.floor(seatNum))));
  } catch (err) {
    console.warn('leaveRoomSeatInFirestore failed:', err);
  }
}

export async function updateRoomSeatStateInFirestore(
  roomId: string,
  seatNum: number,
  patch: {
    muted?: boolean;
    reaction?: string | null;
    frameUrl?: string;
    frameKind?: 'svga' | 'video' | 'image';
    waveUrl?: string;
    waveKind?: 'svga' | 'video' | 'image';
  },
): Promise<void> {
  if (!roomId || roomId === '__default__' || seatNum < 1 || seatNum > 30) return;
  const clean: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (typeof patch.muted === 'boolean') clean.muted = patch.muted;
  if (patch.reaction === null) {
    // Firestore rule allows omitting reaction via clean string or empty string
    clean.reaction = '';
  } else if (typeof patch.reaction === 'string') {
    clean.reaction = patch.reaction.slice(0, 24);
  }
  if (typeof patch.frameUrl === 'string' && patch.frameUrl.length <= 1000) {
    clean.frameUrl = patch.frameUrl;
  }
  if (patch.frameKind) clean.frameKind = patch.frameKind;
  if (typeof patch.waveUrl === 'string' && patch.waveUrl.length <= 1000) {
    clean.waveUrl = patch.waveUrl;
  }
  if (patch.waveKind) clean.waveKind = patch.waveKind;
  try {
    await updateDoc(doc(db, 'rooms', roomId, 'seats', String(Math.floor(seatNum))), clean);
  } catch {
    // Ignore transient update failure if user already stepped down
  }
}

// ============================================================================
// REAL-TIME ROOM DOC, SYNCED CHAT, MIC APPROVAL QUEUE, TAKEDOWN & BLACKLIST
// ============================================================================

export interface RoomChatMessageDoc {
  id: string;
  senderUid: string;
  senderAccountId?: string;
  senderName: string;
  senderAvatar?: string;
  senderVipTier?: number;
  senderRole?: 'host' | 'mod' | 'guest';
  text: string;
  type: 'chat' | 'join' | 'gift' | 'system';
  createdAt?: Timestamp | null;
}

export interface RoomMicRequestDoc {
  uid: string;
  accountId?: string;
  name: string;
  avatar?: string;
  vipTier?: number;
  frameUrl?: string;
  frameKind?: 'svga' | 'video' | 'image';
  waveUrl?: string;
  waveKind?: 'svga' | 'video' | 'image';
  seatNum: number;
  status: 'pending' | 'approved' | 'rejected';
  reviewedByUid?: string;
  reviewedByName?: string;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface RoomBannedUserDoc {
  uid: string;
  accountId?: string;
  displayName: string;
  avatar?: string;
  reason?: string;
  bannedByUid: string;
  bannedByName?: string;
  bannedAt?: Timestamp | null;
}

export function subscribeRoomDoc(
  roomId: string,
  onData: (room: VoiceRoomDoc | null) => void,
): Unsubscribe {
  if (!roomId || roomId === '__default__') {
    onData(null);
    return () => {};
  }
  return onSnapshot(
    doc(db, 'rooms', roomId),
    (snap) => {
      onData(snap.exists() ? (snap.data() as VoiceRoomDoc) : null);
    },
    () => onData(null),
  );
}

export function subscribeRoomMessages(
  roomId: string,
  onData: (messages: RoomChatMessageDoc[]) => void,
): Unsubscribe {
  if (!roomId || roomId === '__default__') {
    onData([]);
    return () => {};
  }
  let cancelled = false;
  let activeUnsub: Unsubscribe | null = null;
  let usedFallback = false;

  const sortMessagesAsc = (docs: Array<{ id: string; data: () => unknown }>): RoomChatMessageDoc[] => {
    const items = docs.map((d) => {
      const raw = d.data() as RoomChatMessageDoc;
      return { ...raw, id: raw.id || d.id };
    });
    items.sort((a, b) => {
      const aMs = a.createdAt?.toMillis?.();
      const bMs = b.createdAt?.toMillis?.();
      const aVal = typeof aMs === 'number' ? aMs : Number.MAX_SAFE_INTEGER;
      const bVal = typeof bMs === 'number' ? bMs : Number.MAX_SAFE_INTEGER;
      if (aVal !== bVal) return aVal - bVal;
      return String(a.id || '').localeCompare(String(b.id || ''));
    });
    return items;
  };

  const attachFallback = () => {
    if (cancelled || usedFallback) return;
    usedFallback = true;
    const fallbackQ = query(collection(db, 'rooms', roomId, 'messages'), limit(200));
    activeUnsub = onSnapshot(
      fallbackQ,
      (snap) => onData(sortMessagesAsc(snap.docs)),
      (err) => {
        console.warn(`subscribeRoomMessages(${roomId}) fallback error:`, err);
      },
    );
  };

  const primaryQ = query(
    collection(db, 'rooms', roomId, 'messages'),
    orderBy('createdAt', 'desc'),
    limit(150),
  );
  activeUnsub = onSnapshot(
    primaryQ,
    (snap) => onData(sortMessagesAsc(snap.docs)),
    (err) => {
      const code = (err as { code?: string })?.code || '';
      if (code === 'failed-precondition') {
        activeUnsub?.();
        attachFallback();
        return;
      }
      console.warn(`subscribeRoomMessages(${roomId}) error:`, err);
    },
  );

  return () => {
    cancelled = true;
    activeUnsub?.();
  };
}

export async function sendRoomMessageInFirestore(params: {
  roomId: string;
  senderUid: string;
  senderAccountId?: string;
  senderName: string;
  senderAvatar?: string;
  senderVipTier?: number;
  senderRole?: 'host' | 'mod' | 'guest';
  text: string;
  type?: 'chat' | 'join' | 'gift' | 'system';
}): Promise<boolean> {
  if (!params.roomId || params.roomId === '__default__') return false;
  const cleanText = params.text.trim().slice(0, 400);
  if (!cleanText) return false;
  const messageId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const payload: Record<string, unknown> = {
    id: messageId,
    senderUid: params.senderUid,
    senderName: (params.senderName || 'مستخدم').trim().slice(0, 80),
    text: cleanText,
    type: params.type || 'chat',
    createdAt: serverTimestamp(),
  };
  if (params.senderAccountId && /^[0-9]{6,8}$/.test(params.senderAccountId)) {
    payload.senderAccountId = params.senderAccountId;
  }
  if (
    params.senderAvatar &&
    !params.senderAvatar.startsWith('data:') &&
    params.senderAvatar.length <= 1000
  ) {
    payload.senderAvatar = params.senderAvatar;
  }
  if (typeof params.senderVipTier === 'number' && params.senderVipTier >= 0 && params.senderVipTier <= 10) {
    payload.senderVipTier = Math.floor(params.senderVipTier);
  }
  if (params.senderRole) {
    payload.senderRole = params.senderRole;
  }
  try {
    await setDoc(doc(db, 'rooms', params.roomId, 'messages', messageId), payload);
    return true;
  } catch (err) {
    console.warn('sendRoomMessageInFirestore failed:', err);
    return false;
  }
}

export function subscribeRoomMicRequests(
  roomId: string,
  onData: (requests: RoomMicRequestDoc[]) => void,
): Unsubscribe {
  if (!roomId || roomId === '__default__') {
    onData([]);
    return () => {};
  }
  const q = query(collection(db, 'rooms', roomId, 'micRequests'), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as RoomMicRequestDoc)
        .sort((a, b) => (a.createdAt?.toMillis?.() ?? 0) - (b.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    () => onData([]),
  );
}

export async function requestMicSeatInFirestore(params: {
  roomId: string;
  uid: string;
  accountId?: string;
  name: string;
  avatar?: string;
  vipTier?: number;
  frameUrl?: string;
  frameKind?: 'svga' | 'video' | 'image';
  waveUrl?: string;
  waveKind?: 'svga' | 'video' | 'image';
  seatNum: number;
}): Promise<{ ok: boolean; message?: string }> {
  if (!params.roomId || params.roomId === '__default__') {
    return { ok: false, message: 'الغرفة غير متصلة بعد' };
  }
  const seatNum = Math.floor(params.seatNum);
  if (seatNum < 1 || seatNum > 30) {
    return { ok: false, message: 'رقم الميكروفون غير صالح' };
  }
  const payload: Record<string, unknown> = {
    uid: params.uid,
    name: (params.name || 'مستخدم').trim().slice(0, 80),
    seatNum,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.accountId && /^[0-9]{6,8}$/.test(params.accountId)) {
    payload.accountId = params.accountId;
  }
  if (params.avatar && !params.avatar.startsWith('data:') && params.avatar.length <= 1000) {
    payload.avatar = params.avatar;
  }
  if (typeof params.vipTier === 'number' && params.vipTier >= 0 && params.vipTier <= 10) {
    payload.vipTier = Math.floor(params.vipTier);
  }
  if (params.frameUrl && params.frameUrl.length <= 1000) {
    payload.frameUrl = params.frameUrl;
    if (params.frameKind) payload.frameKind = params.frameKind;
  }
  if (params.waveUrl && params.waveUrl.length <= 1000) {
    payload.waveUrl = params.waveUrl;
    if (params.waveKind) payload.waveKind = params.waveKind;
  }
  try {
    await setDoc(doc(db, 'rooms', params.roomId, 'micRequests', params.uid), payload);
    return { ok: true };
  } catch (err) {
    console.warn('requestMicSeatInFirestore failed:', err);
    return { ok: false, message: 'تعذر إرسال طلب الصعود للميكروفون' };
  }
}

export async function cancelMicRequestInFirestore(roomId: string, uid: string): Promise<void> {
  if (!roomId || roomId === '__default__' || !uid) return;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'micRequests', uid));
  } catch {
    // Ignore
  }
}

export async function approveMicRequestInFirestore(params: {
  roomId: string;
  request: RoomMicRequestDoc;
  reviewerUid: string;
  reviewerName: string;
  targetSeatNum?: number;
}): Promise<{ ok: boolean; message?: string }> {
  if (!params.roomId || params.roomId === '__default__') {
    return { ok: false, message: 'الغرفة غير متاحة' };
  }
  const seatNum = Math.floor(params.targetSeatNum ?? params.request.seatNum);
  if (seatNum < 1 || seatNum > 30) {
    return { ok: false, message: 'رقم الميكروفون غير صالح' };
  }
  try {
    const seatsCol = collection(db, 'rooms', params.roomId, 'seats');
    const existingSnap = await getDocs(seatsCol);
    const targetDoc = existingSnap.docs.find((d) => Number(d.id) === seatNum);
    if (targetDoc && (targetDoc.data() as { uid?: string }).uid !== params.request.uid) {
      return { ok: false, message: `الميكروفون (${seatNum}) مشغول حالياً` };
    }

    const batch = writeBatch(db);
    // Remove requester from any previous seat
    existingSnap.docs.forEach((d) => {
      const occ = d.data() as { uid?: string };
      if (occ.uid === params.request.uid && Number(d.id) !== seatNum) {
        batch.delete(d.ref);
      }
    });

    const seatPayload: Record<string, unknown> = {
      seatNum,
      uid: params.request.uid,
      name: params.request.name.slice(0, 80),
      muted: false,
      joinedAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (params.request.accountId && /^[0-9]{6,8}$/.test(params.request.accountId)) {
      seatPayload.accountId = params.request.accountId;
    }
    if (
      params.request.avatar &&
      !params.request.avatar.startsWith('data:') &&
      params.request.avatar.length <= 1000
    ) {
      seatPayload.avatar = params.request.avatar;
    }
    if (params.request.frameUrl && params.request.frameUrl.length <= 1000) {
      seatPayload.frameUrl = params.request.frameUrl;
      if (params.request.frameKind) seatPayload.frameKind = params.request.frameKind;
    }
    if (params.request.waveUrl && params.request.waveUrl.length <= 1000) {
      seatPayload.waveUrl = params.request.waveUrl;
      if (params.request.waveKind) seatPayload.waveKind = params.request.waveKind;
    }

    batch.set(doc(db, 'rooms', params.roomId, 'seats', String(seatNum)), seatPayload);
    batch.update(doc(db, 'rooms', params.roomId, 'micRequests', params.request.uid), {
      status: 'approved',
      seatNum,
      reviewedByUid: params.reviewerUid,
      reviewedByName: params.reviewerName.slice(0, 80),
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { ok: true };
  } catch (err) {
    console.warn('approveMicRequestInFirestore failed:', err);
    return { ok: false, message: 'تعذر قبول طلب الصعود للمايك' };
  }
}

export async function rejectMicRequestInFirestore(params: {
  roomId: string;
  requesterUid: string;
  reviewerUid: string;
  reviewerName: string;
}): Promise<boolean> {
  if (!params.roomId || params.roomId === '__default__') return false;
  try {
    await updateDoc(doc(db, 'rooms', params.roomId, 'micRequests', params.requesterUid), {
      status: 'rejected',
      reviewedByUid: params.reviewerUid,
      reviewedByName: params.reviewerName.slice(0, 80),
      updatedAt: serverTimestamp(),
    });
    return true;
  } catch (err) {
    console.warn('rejectMicRequestInFirestore failed:', err);
    return false;
  }
}

export async function removeUserFromMicSeatInFirestore(
  roomId: string,
  targetUid: string,
  seatNum?: number,
): Promise<boolean> {
  if (!roomId || roomId === '__default__' || !targetUid) return false;
  try {
    if (typeof seatNum === 'number' && seatNum >= 1 && seatNum <= 30) {
      await deleteDoc(doc(db, 'rooms', roomId, 'seats', String(Math.floor(seatNum))));
      return true;
    }
    const snap = await getDocs(collection(db, 'rooms', roomId, 'seats'));
    const batch = writeBatch(db);
    let found = false;
    snap.docs.forEach((d) => {
      if ((d.data() as { uid?: string }).uid === targetUid) {
        batch.delete(d.ref);
        found = true;
      }
    });
    if (found) await batch.commit();
    return found;
  } catch (err) {
    console.warn('removeUserFromMicSeatInFirestore failed:', err);
    return false;
  }
}

export function subscribeRoomBannedUsers(
  roomId: string,
  onData: (banned: RoomBannedUserDoc[]) => void,
): Unsubscribe {
  if (!roomId || roomId === '__default__') {
    onData([]);
    return () => {};
  }
  const q = query(collection(db, 'rooms', roomId, 'banned'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as RoomBannedUserDoc)
        .sort((a, b) => (b.bannedAt?.toMillis?.() ?? 0) - (a.bannedAt?.toMillis?.() ?? 0));
      onData(items);
    },
    () => onData([]),
  );
}

export async function checkIsUserBannedInRoom(roomId: string, uid: string): Promise<boolean> {
  if (!roomId || roomId === '__default__' || !uid) return false;
  try {
    const snap = await getDoc(doc(db, 'rooms', roomId, 'banned', uid));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function kickAndBlacklistUserFromRoomInFirestore(params: {
  roomId: string;
  targetUid: string;
  targetAccountId?: string;
  targetName: string;
  targetAvatar?: string;
  bannedByUid: string;
  bannedByName: string;
  reason?: string;
}): Promise<{ ok: boolean; message?: string }> {
  if (!params.roomId || params.roomId === '__default__' || !params.targetUid) {
    return { ok: false, message: 'بيانات المستخدم غير صالحة' };
  }
  try {
    const seatsSnap = await getDocs(collection(db, 'rooms', params.roomId, 'seats'));
    const batch = writeBatch(db);
    // Drop user off any mic seat
    seatsSnap.docs.forEach((d) => {
      if ((d.data() as { uid?: string }).uid === params.targetUid) {
        batch.delete(d.ref);
      }
    });
    // Remove from active members & pending mic requests
    batch.delete(doc(db, 'rooms', params.roomId, 'members', params.targetUid));
    batch.delete(doc(db, 'rooms', params.roomId, 'micRequests', params.targetUid));

    const banPayload: Record<string, unknown> = {
      uid: params.targetUid,
      displayName: (params.targetName || 'مستخدم').trim().slice(0, 80),
      bannedByUid: params.bannedByUid,
      bannedByName: (params.bannedByName || 'المالك').trim().slice(0, 80),
      reason: (params.reason || 'طرد من الغرفة').trim().slice(0, 200),
      bannedAt: serverTimestamp(),
    };
    if (params.targetAccountId && /^[0-9]{6,8}$/.test(params.targetAccountId)) {
      banPayload.accountId = params.targetAccountId;
    }
    if (
      params.targetAvatar &&
      !params.targetAvatar.startsWith('data:') &&
      params.targetAvatar.length <= 1000
    ) {
      banPayload.avatar = params.targetAvatar;
    }

    batch.set(doc(db, 'rooms', params.roomId, 'banned', params.targetUid), banPayload);
    await batch.commit();
    return { ok: true };
  } catch (err) {
    console.warn('kickAndBlacklistUserFromRoomInFirestore failed:', err);
    return { ok: false, message: 'تعذر طرد المستخدم — تحقق من صلاحياتك في الغرفة' };
  }
}

export async function unbanUserFromRoomInFirestore(roomId: string, targetUid: string): Promise<boolean> {
  if (!roomId || roomId === '__default__' || !targetUid) return false;
  try {
    await deleteDoc(doc(db, 'rooms', roomId, 'banned', targetUid));
    return true;
  } catch (err) {
    console.warn('unbanUserFromRoomInFirestore failed:', err);
    return false;
  }
}

export async function toggleRoomModeratorInFirestore(
  roomId: string,
  targetUid: string,
  currentModerators: string[],
): Promise<{ ok: boolean; isNowMod: boolean }> {
  if (!roomId || roomId === '__default__' || !targetUid) {
    return { ok: false, isNowMod: false };
  }
  const exists = currentModerators.includes(targetUid);
  const next = exists
    ? currentModerators.filter((u) => u !== targetUid)
    : Array.from(new Set([...currentModerators, targetUid])).slice(0, 20);
  try {
    await updateDoc(doc(db, 'rooms', roomId), {
      moderators: next,
      updatedAt: serverTimestamp(),
    });
    return { ok: true, isNowMod: !exists };
  } catch (err) {
    console.warn('toggleRoomModeratorInFirestore failed:', err);
    return { ok: false, isNowMod: exists };
  }
}

// ============================================================================
// LUCKY GIFTS CONFIG, WINNERS LOG & ATOMIC SETTLEMENT
// ============================================================================

export interface LuckyWinnerDoc {
  drawId: string;
  requestId: string;
  roomId: string;
  senderUid: string;
  senderName: string;
  senderAvatar?: string;
  recipientUids: string[];
  recipientNames: string[];
  recipientSeats: number[];
  giftId: string;
  giftName: string;
  unitPrice: number;
  quantity: number;
  totalCost: number;
  winRateUsed: number;
  isWin: boolean;
  multiplier: number;
  prizeCoins: number;
  netCoinsDelta: number;
  serverSignature: string;
  createdAt?: Timestamp | null;
}

export function subscribeLuckyGiftConfigFirestore(
  onData: (cfg: LuckyGiftConfig | null) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'appConfig', 'luckyGifts'),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      const d = snap.data() as {
        enabled?: boolean;
        winRatePercent?: number;
        prices?: LuckyGiftConfig['prices'];
        updatedAt?: Timestamp | null;
        updatedByUid?: string;
      };
      if (!d.prices) {
        onData(null);
        return;
      }
      onData({
        enabled: typeof d.enabled === 'boolean' ? d.enabled : true,
        winRatePercent: Number(d.winRatePercent ?? 25),
        prices: sanitizeLuckyPrices(d.prices),
        updatedAt: d.updatedAt?.toDate?.()?.toISOString?.() || new Date().toISOString(),
        updatedByUid: d.updatedByUid,
      });
    },
    () => onData(null),
  );
}

export async function saveLuckyGiftConfigFirestore(
  uid: string,
  config: Pick<LuckyGiftConfig, 'enabled' | 'winRatePercent' | 'prices'>,
): Promise<void> {
  await setDoc(doc(db, 'appConfig', 'luckyGifts'), {
    enabled: Boolean(config.enabled),
    winRatePercent: Math.max(0, Math.min(100, Number(config.winRatePercent))),
    prices: sanitizeLuckyPrices(config.prices),
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  });
}

export function subscribeLuckyWinners(
  onData: (winners: LuckyWinnerDoc[]) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'luckyDraws'),
    where('isWin', '==', true),
    limit(25),
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => d.data() as LuckyWinnerDoc)
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    () => onData([]),
  );
}

export type SettleLuckyDrawResult =
  | { ok: true; newBalance: number }
  | { ok: false; reason: 'insufficient' | 'duplicate' | 'error'; balance?: number; message: string };

/**
 * Atomically settles a server-signed Lucky Gift draw inside Firestore:
 * 1. Verifies wallet balance >= totalCost BEFORE deducting
 * 2. Writes immutable /luckyDraws/{drawId}
 * 3. Writes matching invoice (/users/{uid}/invoices/{drawId})
 * 4. Updates /users/{uid}.coins = prev + (prizeCoins - totalCost) with lastLuckyDrawId
 */
export async function settleLuckyDrawInFirestore(
  draw: LuckyDrawRecord,
  options?: { isOwnerInfinite?: boolean },
): Promise<SettleLuckyDrawResult> {
  const walletRef = doc(db, 'users', draw.senderUid);
  const agencyRef = doc(db, 'rechargeAgencies', draw.senderUid);
  const drawRef = doc(db, 'luckyDraws', draw.drawId);
  const invoiceRef = doc(db, 'users', draw.senderUid, 'invoices', draw.drawId);

  const uniqueRecipientUids = Array.from(
    new Set(draw.recipients.map((r) => r.uid).filter((id) => id && /^[a-zA-Z0-9_-]{1,128}$/.test(id))),
  ).slice(0, 20);
  const perRecipientDiamonds = Math.max(0, Math.floor(draw.unitPrice) * Math.floor(draw.quantity));
  const otherRecipientUids =
    perRecipientDiamonds > 0 ? uniqueRecipientUids.filter((rUid) => rUid !== draw.senderUid) : [];
  const senderIncludesSelf =
    perRecipientDiamonds > 0 && uniqueRecipientUids.includes(draw.senderUid);

  const attemptSettle = () =>
    runTransaction(db, async (tx) => {
      // Never read/write other users' private /users/{uid} docs (blocked by security rules for non-owners).
      // Other recipients receive an immutable giftDiamondCredits doc with claimed: false and claim it atomically.
      const [walletSnap, agencySnap, drawSnap] = await Promise.all([
        tx.get(walletRef),
        tx.get(agencyRef),
        tx.get(drawRef),
      ]);
      if (drawSnap.exists()) {
        throw new Error('LUCKY_DUPLICATE');
      }
      if (!walletSnap.exists()) {
        throw new Error('WALLET_NOT_FOUND');
      }
      const senderData = walletSnap.data() ?? {};
      const currentCoins = Math.max(0, Math.floor(Number(senderData.coins ?? 0)));
      const hasActiveAgency =
        agencySnap.exists() && agencySnap.data()?.status === 'active';
      const agencyCoins = hasActiveAgency
        ? Math.max(0, Math.floor(Number(agencySnap.data()?.coinBalance ?? 0)))
        : 0;
      const isInfiniteOwner = Boolean(
        options?.isOwnerInfinite || senderData.role === 'owner',
      );

      let nextCoins = currentCoins;
      if (isInfiniteOwner) {
        nextCoins = currentCoins;
      } else if (hasActiveAgency) {
        const unifiedBalance = Math.max(currentCoins, agencyCoins);
        if (!Number.isFinite(unifiedBalance) || unifiedBalance < draw.totalCost) {
          const err = new Error('INSUFFICIENT_COINS') as Error & { balance?: number };
          err.balance = Math.max(0, unifiedBalance);
          throw err;
        }
        nextCoins = Math.max(0, unifiedBalance + draw.netCoinsDelta);
        if (agencyCoins !== nextCoins) {
          tx.update(agencyRef, {
            coinBalance: nextCoins,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        if (!Number.isFinite(currentCoins) || currentCoins < draw.totalCost) {
          const err = new Error('INSUFFICIENT_COINS') as Error & { balance?: number };
          err.balance = Math.max(0, currentCoins);
          throw err;
        }
        nextCoins = Math.max(0, currentCoins + draw.netCoinsDelta);
      }

      const recipientUids = draw.recipients.map((r) => r.uid).slice(0, 30);
      const recipientNames = draw.recipients.map((r) => r.name.slice(0, 80)).slice(0, 30);
      const recipientSeats = draw.recipients.map((r) => Math.trunc(r.seatNum)).slice(0, 30);

      const drawDoc: Record<string, unknown> = {
        drawId: draw.drawId,
        requestId: draw.requestId,
        roomId: draw.roomId,
        senderUid: draw.senderUid,
        senderName: draw.senderName.slice(0, 80),
        recipientUids,
        recipientNames,
        recipientSeats,
        giftId: draw.giftId,
        giftName: draw.giftName.slice(0, 80),
        unitPrice: draw.unitPrice,
        quantity: draw.quantity,
        totalCost: draw.totalCost,
        winRateUsed: draw.winRateUsed,
        isWin: draw.isWin,
        multiplier: draw.multiplier,
        prizeCoins: draw.prizeCoins,
        netCoinsDelta: draw.netCoinsDelta,
        serverSignature: draw.serverSignature,
        createdAt: serverTimestamp(),
      };
      if (
        draw.senderAvatar &&
        !draw.senderAvatar.startsWith('data:') &&
        (draw.senderAvatar.startsWith('http') ||
          draw.senderAvatar.startsWith('/') ||
          draw.senderAvatar.startsWith('fsmedia://')) &&
        draw.senderAvatar.length <= 1000
      ) {
        drawDoc.senderAvatar = draw.senderAvatar;
      }

      const senderUpdate: Record<string, unknown> = {
        coins: nextCoins,
        lastLuckyDrawId: draw.drawId,
        lastActiveAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const recipientNameMap = new Map<string, string>();
      draw.recipients.forEach((r) => {
        if (r.uid && r.name) recipientNameMap.set(r.uid, r.name.slice(0, 80));
      });

      // Credit sender if sender is also sitting on a selected mic seat (1 coin = 1 diamond)
      if (senderIncludesSelf) {
        const selfCreditId = `ldm-${draw.drawId.slice(0, 48)}-s`;
        const prevDiamonds = Math.max(0, Math.floor(Number(senderData.diamonds ?? 0)));
        senderUpdate.diamonds = prevDiamonds + perRecipientDiamonds;
        senderUpdate.lastDiamondCreditId = selfCreditId;
        tx.set(doc(db, 'giftDiamondCredits', selfCreditId), {
          creditId: selfCreditId,
          senderUid: draw.senderUid,
          senderName: draw.senderName.slice(0, 80),
          recipientUid: draw.senderUid,
          recipientName: (recipientNameMap.get(draw.senderUid) || draw.senderName).slice(0, 80),
          roomId: draw.roomId,
          giftId: draw.giftId,
          giftName: draw.giftName.slice(0, 80),
          unitPrice: Math.floor(draw.unitPrice),
          quantity: Math.floor(draw.quantity),
          diamondsAwarded: perRecipientDiamonds,
          sourceType: 'lucky_gift',
          drawId: draw.drawId,
          claimed: true,
          createdAt: serverTimestamp(),
        });
      }

      tx.set(drawRef, drawDoc);
      tx.set(invoiceRef, {
        userId: draw.senderUid,
        type: draw.isWin ? 'lucky_win' : 'gift',
        title: (
          draw.isWin
            ? `فوز هدية حظ ${draw.giftName} (×${draw.multiplier}) +${draw.prizeCoins.toLocaleString('en-US')}`
            : `إرسال هدية حظ ${draw.giftName} ×${draw.quantity}`
        ).slice(0, 120),
        amountLabel:
          draw.netCoinsDelta >= 0
            ? `+${draw.netCoinsDelta.toLocaleString('en-US')}`
            : `${draw.netCoinsDelta.toLocaleString('en-US')}`,
        deltaCoins: draw.netCoinsDelta,
        status: 'completed',
        createdAt: serverTimestamp(),
      });
      tx.update(walletRef, senderUpdate);

      // Write unclaimed 1:1 diamond receipt for every other selected mic recipient (recipient claims atomically on their device)
      otherRecipientUids.forEach((rUid, idx) => {
        const creditId = `ldm-${draw.drawId.slice(0, 48)}-${idx}`;
        const rName = recipientNameMap.get(rUid) || '';
        tx.set(doc(db, 'giftDiamondCredits', creditId), {
          creditId,
          senderUid: draw.senderUid,
          senderName: draw.senderName.slice(0, 80),
          recipientUid: rUid,
          ...(rName ? { recipientName: rName.slice(0, 80) } : {}),
          roomId: draw.roomId,
          giftId: draw.giftId,
          giftName: draw.giftName.slice(0, 80),
          unitPrice: Math.floor(draw.unitPrice),
          quantity: Math.floor(draw.quantity),
          diamondsAwarded: perRecipientDiamonds,
          sourceType: 'lucky_gift',
          drawId: draw.drawId,
          claimed: false,
          createdAt: serverTimestamp(),
        });
      });

      return nextCoins;
    });

  try {
    let newBalance: number;
    try {
      newBalance = await attemptSettle();
    } catch (firstErr) {
      const firstCode = (firstErr as { code?: string })?.code;
      if (firstCode === 'aborted' || firstCode === 'unavailable') {
        newBalance = await attemptSettle();
      } else {
        throw firstErr;
      }
    }
    return { ok: true, newBalance };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    const code = (err as { code?: string })?.code || '';
    if (msg === 'LUCKY_DUPLICATE') {
      return { ok: false, reason: 'duplicate', message: 'تم احتساب هذه الهدية مسبقاً.' };
    }
    if (msg === 'INSUFFICIENT_COINS') {
      const bal = (err as { balance?: number }).balance ?? 0;
      return {
        ok: false,
        reason: 'insufficient',
        balance: bal,
        message: 'رصيد الكونزات غير كافٍ — قم بالشحن من المحفظة',
      };
    }
    console.error('settleLuckyDrawInFirestore error:', code, err);
    return {
      ok: false,
      reason: 'error',
      message: code
        ? `تعذرت تسوية السحب (${code}) — حاول مرة أخرى.`
        : 'تعذرت تسوية نتيجة السحب حالياً — تحقق من الاتصال أو صلاحيات القواعد.',
    };
  }
}

// ============================================================================
// REAL EQUIPPED STORE LOADOUT SYNC (/publicProfiles/{uid})
// ============================================================================

function toVisualKind(kind?: string): 'svga' | 'video' | 'image' | undefined {
  if (kind === 'svga' || kind === 'video' || kind === 'image') return kind;
  return undefined;
}

export async function syncEquippedLoadoutToFirestore(
  uid: string,
  loadout: EquippedStoreLoadout,
  counts?: { ownedFramesCount?: number; ownedVehiclesCount?: number }
): Promise<void> {
  if (!uid) return;
  const patch: Record<string, unknown> = { updatedAt: serverTimestamp() };

  const frameUrl = loadout.frame?.url && loadout.frame.url.length <= 1000 ? loadout.frame.url : '';
  const frameKind = toVisualKind(loadout.frame?.kind);
  patch.equippedFrameUrl = frameUrl;
  if (frameKind) patch.equippedFrameKind = frameKind;
  patch.equippedFrameName = (loadout.frame?.name || '').slice(0, 80);
  patch.equippedFrameExpiresAt = Number(loadout.frame?.expiresAt ?? 0);

  const waveUrl = loadout.wave?.url && loadout.wave.url.length <= 1000 ? loadout.wave.url : '';
  const waveKind = toVisualKind(loadout.wave?.kind);
  patch.equippedWaveUrl = waveUrl;
  if (waveKind) patch.equippedWaveKind = waveKind;
  patch.equippedWaveExpiresAt = loadout.wave?.permanent ? 0 : Math.max(0, Math.floor(Number(loadout.wave?.expiresAt ?? 0)));

  const entryUrl = loadout.entry?.url && loadout.entry.url.length <= 1000 ? loadout.entry.url : '';
  const entryKind = toVisualKind(loadout.entry?.kind);
  patch.equippedEntryUrl = entryUrl;
  if (entryKind) patch.equippedEntryKind = entryKind;
  patch.equippedEntryExpiresAt = loadout.entry?.permanent ? 0 : Math.max(0, Math.floor(Number(loadout.entry?.expiresAt ?? 0)));

  const bubbleUrl = loadout.bubble?.url && loadout.bubble.url.length <= 1000 ? loadout.bubble.url : '';
  const bubbleKind = toVisualKind(loadout.bubble?.kind);
  patch.equippedBubbleUrl = bubbleUrl;
  if (bubbleKind) patch.equippedBubbleKind = bubbleKind;
  patch.equippedBubbleExpiresAt = loadout.bubble?.permanent ? 0 : Math.max(0, Math.floor(Number(loadout.bubble?.expiresAt ?? 0)));

  const bannerUrl = loadout.banner?.url && loadout.banner.url.length <= 1000 ? loadout.banner.url : '';
  const bannerKind = toVisualKind(loadout.banner?.kind);
  patch.equippedBannerUrl = bannerUrl;
  if (bannerKind) patch.equippedBannerKind = bannerKind;
  patch.equippedBannerExpiresAt = loadout.banner?.permanent ? 0 : Math.max(0, Math.floor(Number(loadout.banner?.expiresAt ?? 0)));

  if (typeof counts?.ownedFramesCount === 'number') {
    patch.ownedFramesCount = Math.max(0, Math.min(1000, Math.floor(counts.ownedFramesCount)));
  }
  if (typeof counts?.ownedVehiclesCount === 'number') {
    patch.ownedVehiclesCount = Math.max(0, Math.min(1000, Math.floor(counts.ownedVehiclesCount)));
  }

  try {
    await setDoc(doc(db, 'publicProfiles', uid), patch, { merge: true });
  } catch (err) {
    console.warn('syncEquippedLoadoutToFirestore skipped:', err);
  }
}

// ============================================================================
// REAL SOCIAL GRAPH (Following / Followers / Mutual Friends via /userFollows)
// ============================================================================

export interface SocialGraphSnapshot {
  followingIds: string[];
  followerIds: string[];
  friendIds: string[];
}

export function subscribeMySocialGraph(
  uid: string,
  onData: (snapshot: SocialGraphSnapshot) => void
): Unsubscribe {
  if (!uid) {
    onData({ followingIds: [], followerIds: [], friendIds: [] });
    return () => {};
  }
  let followingIds: string[] = [];
  let followerIds: string[] = [];

  const emit = () => {
    const followerSet = new Set(followerIds);
    const friendIds = followingIds.filter((id) => followerSet.has(id));
    onData({ followingIds, followerIds, friendIds });
  };

  const unsubFollowing = onSnapshot(
    query(collection(db, 'userFollows'), where('followerUid', '==', uid), limit(100)),
    (snap) => {
      followingIds = snap.docs
        .map((d) => String(d.data()?.targetUid || ''))
        .filter(Boolean);
      emit();
    },
    (err) => {
      console.error('subscribeMySocialGraph(following) failed:', err);
    }
  );

  const unsubFollowers = onSnapshot(
    query(collection(db, 'userFollows'), where('targetUid', '==', uid), limit(100)),
    (snap) => {
      followerIds = snap.docs
        .map((d) => String(d.data()?.followerUid || ''))
        .filter(Boolean);
      emit();
    },
    (err) => {
      console.error('subscribeMySocialGraph(followers) failed:', err);
    }
  );

  return () => {
    unsubFollowing();
    unsubFollowers();
  };
}

export async function fetchUserSocialGraph(uid: string): Promise<SocialGraphSnapshot> {
  if (!uid) return { followingIds: [], followerIds: [], friendIds: [] };
  try {
    const [followingSnap, followerSnap] = await Promise.all([
      getDocs(query(collection(db, 'userFollows'), where('followerUid', '==', uid), limit(100))),
      getDocs(query(collection(db, 'userFollows'), where('targetUid', '==', uid), limit(100))),
    ]);
    const followingIds = followingSnap.docs
      .map((d) => String(d.data()?.targetUid || ''))
      .filter(Boolean);
    const followerIds = followerSnap.docs
      .map((d) => String(d.data()?.followerUid || ''))
      .filter(Boolean);
    const followerSet = new Set(followerIds);
    const friendIds = followingIds.filter((id) => followerSet.has(id));
    return { followingIds, followerIds, friendIds };
  } catch (err) {
    console.error('fetchUserSocialGraph failed:', err);
    return { followingIds: [], followerIds: [], friendIds: [] };
  }
}

// ============================================================================
// REAL SYSTEM NOTIFICATIONS (/users/{uid}/notifications)
// ============================================================================

export interface SystemNotificationDoc {
  id: string;
  type: 'follow' | 'system';
  fromUid: string;
  fromName: string;
  fromAvatar?: string;
  fromAccountId?: string;
  text: string;
  read: boolean;
  createdAt?: Timestamp | null;
}

export function subscribeMyNotifications(
  uid: string,
  onData: (items: SystemNotificationDoc[]) => void
): Unsubscribe {
  if (!uid) {
    onData([]);
    return () => {};
  }
  const q = query(collection(db, 'users', uid, 'notifications'), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<SystemNotificationDoc, 'id'>),
        }))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(items);
    },
    () => onData([])
  );
}

export async function markNotificationReadInFirestore(
  uid: string,
  notifId: string
): Promise<void> {
  if (!uid || !notifId) return;
  try {
    await updateDoc(doc(db, 'users', uid, 'notifications', notifId), { read: true });
  } catch {
    // Ignore transient failure
  }
}

// ============================================================================
// REAL TIMESTAMPED PROFILE VISITORS (/publicProfiles/{uid}/visitors)
// Records EVERY single visit separately with exact server timestamp!
// ============================================================================

export interface ProfileVisitDoc {
  id: string;
  visitorUid: string;
  visitorName: string;
  visitorAvatar?: string;
  visitorAccountId?: string;
  visitorCountry?: string;
  visitorVipTier?: number;
  visitorFrameUrl?: string;
  visitorFrameKind?: 'svga' | 'video' | 'image';
  visitedAt?: Timestamp | null;
}

export async function recordProfileVisitInFirestore(
  targetUid: string,
  visitor: {
    uid: string;
    name: string;
    avatar?: string;
    accountId?: string;
    country?: string;
    vipTier?: number;
    frameUrl?: string;
    frameKind?: 'svga' | 'video' | 'image';
  }
): Promise<void> {
  if (!targetUid || !visitor.uid || targetUid === visitor.uid) return;
  const visitId = `vis-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const payload: Record<string, unknown> = {
    visitorUid: visitor.uid,
    visitorName: (visitor.name || 'زائر').trim().slice(0, 80),
    visitedAt: serverTimestamp(),
  };
  if (visitor.avatar && !visitor.avatar.startsWith('data:') && visitor.avatar.length <= 1000) {
    payload.visitorAvatar = visitor.avatar;
  }
  if (visitor.accountId && /^[0-9]{6,8}$/.test(visitor.accountId)) {
    payload.visitorAccountId = visitor.accountId;
  }
  if (visitor.country && visitor.country.length >= 2 && visitor.country.length <= 4) {
    payload.visitorCountry = visitor.country;
  }
  if (typeof visitor.vipTier === 'number' && visitor.vipTier >= 0 && visitor.vipTier <= 10) {
    payload.visitorVipTier = visitor.vipTier;
  }
  if (visitor.frameUrl && !visitor.frameUrl.startsWith('data:') && visitor.frameUrl.length <= 1000) {
    payload.visitorFrameUrl = visitor.frameUrl;
  }
  if (visitor.frameKind) {
    payload.visitorFrameKind = visitor.frameKind;
  }
  try {
    await setDoc(doc(db, 'publicProfiles', targetUid, 'visitors', visitId), payload);
  } catch (err) {
    console.warn('recordProfileVisitInFirestore skipped:', err);
  }
}

export function subscribeMyProfileVisitors(
  uid: string,
  onData: (visits: ProfileVisitDoc[]) => void
): Unsubscribe {
  if (!uid) {
    onData([]);
    return () => {};
  }
  const q = query(collection(db, 'publicProfiles', uid, 'visitors'), limit(60));
  return onSnapshot(
    q,
    (snap) => {
      const visits = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<ProfileVisitDoc, 'id'>),
        }))
        .sort((a, b) => (b.visitedAt?.toMillis?.() ?? 0) - (a.visitedAt?.toMillis?.() ?? 0));
      onData(visits);
    },
    () => onData([])
  );
}

// ============================================================================
// REAL-TIME 1-TO-1 DIRECT MESSAGES (/dmThreads & /dmThreads/{id}/messages)
// Supports text, image gallery uploads, and voice recordings
// ============================================================================

export interface FirestoreDmThread {
  threadId: string;
  participantA: string;
  participantB: string;
  nameA?: string;
  nameB?: string;
  avatarA?: string;
  avatarB?: string;
  vipA?: number;
  vipB?: number;
  frameUrlA?: string;
  frameUrlB?: string;
  lastMessage: string;
  lastSenderUid: string;
  lastMessageAt?: Timestamp | null;
  unreadA: number;
  unreadB: number;
  updatedAt?: Timestamp | null;
}

export interface FirestoreDmMessage {
  id: string;
  senderUid: string;
  senderName: string;
  type: 'text' | 'image' | 'voice';
  text: string;
  imageUrl?: string;
  audioUrl?: string;
  audioDurationSec?: number;
  createdAt?: Timestamp | null;
}

export function buildDmThreadId(uid1: string, uid2: string): string {
  return uid1 < uid2 ? `${uid1}_${uid2}` : `${uid2}_${uid1}`;
}

export function subscribeMyDmThreads(
  myUid: string,
  onData: (threads: FirestoreDmThread[]) => void
): Unsubscribe {
  if (!myUid) {
    onData([]);
    return () => {};
  }
  const mapA = new Map<string, FirestoreDmThread>();
  const mapB = new Map<string, FirestoreDmThread>();

  const emit = () => {
    const merged = new Map<string, FirestoreDmThread>();
    mapA.forEach((v, k) => merged.set(k, v));
    mapB.forEach((v, k) => merged.set(k, v));
    const nowFallback = Date.now();
    const list = Array.from(merged.values()).sort(
      (a, b) =>
        (b.lastMessageAt?.toMillis?.() ?? b.updatedAt?.toMillis?.() ?? nowFallback) -
        (a.lastMessageAt?.toMillis?.() ?? a.updatedAt?.toMillis?.() ?? nowFallback)
    );
    onData(list);
  };

  const unsubA = onSnapshot(
    query(collection(db, 'dmThreads'), where('participantA', '==', myUid), limit(80)),
    (snap) => {
      mapA.clear();
      snap.docs.forEach((d) => mapA.set(d.id, d.data() as FirestoreDmThread));
      emit();
    },
    () => {}
  );

  const unsubB = onSnapshot(
    query(collection(db, 'dmThreads'), where('participantB', '==', myUid), limit(80)),
    (snap) => {
      mapB.clear();
      snap.docs.forEach((d) => mapB.set(d.id, d.data() as FirestoreDmThread));
      emit();
    },
    () => {}
  );

  return () => {
    unsubA();
    unsubB();
  };
}

export function subscribeDmMessages(
  threadId: string,
  onData: (messages: FirestoreDmMessage[]) => void
): Unsubscribe {
  if (!threadId) {
    onData([]);
    return () => {};
  }
  const q = query(collection(db, 'dmThreads', threadId, 'messages'), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({
          id: d.id,
          ...(d.data() as Omit<FirestoreDmMessage, 'id'>),
        }))
        .sort(
          (a, b) =>
            (a.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER) -
            (b.createdAt?.toMillis?.() ?? Number.MAX_SAFE_INTEGER)
        );
      onData(items);
    },
    () => onData([])
  );
}

export async function sendDirectMessageInFirestore(params: {
  sender: { uid: string; name: string; avatar?: string; vipTier?: number; frameUrl?: string };
  peer: { uid: string; name: string; avatar?: string; vipTier?: number; frameUrl?: string };
  text: string;
  type?: 'text' | 'image' | 'voice';
  imageUrl?: string;
  audioUrl?: string;
  audioDurationSec?: number;
}): Promise<string> {
  const { sender, peer } = params;
  const msgType = params.type || 'text';
  const cleanText = (params.text || '').trim().slice(0, 1000);
  if (msgType === 'text' && !cleanText) {
    throw new Error('EMPTY_MESSAGE');
  }

  const threadId = buildDmThreadId(sender.uid, peer.uid);
  const senderIsA = sender.uid < peer.uid;
  const participantA = senderIsA ? sender.uid : peer.uid;
  const participantB = senderIsA ? peer.uid : sender.uid;

  const threadRef = doc(db, 'dmThreads', threadId);
  const existingSnap = await getDoc(threadRef);
  const existingData = existingSnap.exists() ? (existingSnap.data() as Partial<FirestoreDmThread>) : null;

  const nextUnreadA = senderIsA ? 0 : Math.min(10000, Number(existingData?.unreadA ?? 0) + 1);
  const nextUnreadB = senderIsA ? Math.min(10000, Number(existingData?.unreadB ?? 0) + 1) : 0;

  const previewText =
    msgType === 'image'
      ? '📷 صورة'
      : msgType === 'voice'
        ? `🎤 رسالة صوتية (${Math.max(1, Math.round(params.audioDurationSec || 1))} ث)`
        : cleanText.slice(0, 300);

  const mutableThreadFields: Record<string, unknown> = {
    nameA: (senderIsA ? sender.name : peer.name).trim().slice(0, 80) || 'مستخدم',
    nameB: (senderIsA ? peer.name : sender.name).trim().slice(0, 80) || 'مستخدم',
    vipA: Math.max(0, Math.min(10, Number(senderIsA ? sender.vipTier ?? 0 : peer.vipTier ?? 0))),
    vipB: Math.max(0, Math.min(10, Number(senderIsA ? peer.vipTier ?? 0 : sender.vipTier ?? 0))),
    lastMessage: previewText,
    lastSenderUid: sender.uid,
    lastMessageAt: serverTimestamp(),
    unreadA: nextUnreadA,
    unreadB: nextUnreadB,
    updatedAt: serverTimestamp(),
  };

  const avatarA = senderIsA ? sender.avatar : peer.avatar;
  const avatarB = senderIsA ? peer.avatar : sender.avatar;
  const frameUrlA = senderIsA ? sender.frameUrl : peer.frameUrl;
  const frameUrlB = senderIsA ? peer.frameUrl : sender.frameUrl;
  if (avatarA && !avatarA.startsWith('data:') && avatarA.length <= 1000) mutableThreadFields.avatarA = avatarA;
  if (avatarB && !avatarB.startsWith('data:') && avatarB.length <= 1000) mutableThreadFields.avatarB = avatarB;
  if (frameUrlA && !frameUrlA.startsWith('data:') && frameUrlA.length <= 1000) mutableThreadFields.frameUrlA = frameUrlA;
  if (frameUrlB && !frameUrlB.startsWith('data:') && frameUrlB.length <= 1000) mutableThreadFields.frameUrlB = frameUrlB;

  const msgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const msgPayload: Record<string, unknown> = {
    id: msgId,
    senderUid: sender.uid,
    senderName: sender.name.trim().slice(0, 80) || 'مستخدم',
    type: msgType,
    text: cleanText,
    createdAt: serverTimestamp(),
  };
  if (params.imageUrl && params.imageUrl.length <= 1200) {
    msgPayload.imageUrl = params.imageUrl;
  }
  if (params.audioUrl && params.audioUrl.length <= 1200) {
    msgPayload.audioUrl = params.audioUrl;
  }
  if (typeof params.audioDurationSec === 'number' && params.audioDurationSec >= 0) {
    msgPayload.audioDurationSec = Math.min(600, Math.round(params.audioDurationSec));
  }

  const batch = writeBatch(db);
  if (existingSnap.exists()) {
    batch.update(threadRef, mutableThreadFields);
  } else {
    batch.set(threadRef, {
      threadId,
      participantA,
      participantB,
      ...mutableThreadFields,
    });
  }
  batch.set(doc(db, 'dmThreads', threadId, 'messages', msgId), msgPayload);
  await batch.commit();
  return threadId;
}

export async function markDmThreadReadInFirestore(
  threadId: string,
  myUid: string
): Promise<void> {
  if (!threadId || !myUid) return;
  try {
    const threadRef = doc(db, 'dmThreads', threadId);
    const snap = await getDoc(threadRef);
    if (!snap.exists()) return;
    const data = snap.data() as Partial<FirestoreDmThread>;
    if (data.participantA === myUid && Number(data.unreadA ?? 0) > 0) {
      await updateDoc(threadRef, { unreadA: 0, updatedAt: serverTimestamp() });
    } else if (data.participantB === myUid && Number(data.unreadB ?? 0) > 0) {
      await updateDoc(threadRef, { unreadB: 0, updatedAt: serverTimestamp() });
    }
  } catch {
    // Ignore transient failure
  }
}

// ============================================================================
// REAL USER RECEIVED GIFTS & TOP SUPPORTERS (from /giftDiamondCredits)
// ============================================================================

export interface ReceivedGiftSummary {
  giftId: string;
  giftName: string;
  totalCount: number;
  totalDiamonds: number;
}

export interface TopSupporterSummary {
  senderUid: string;
  senderName: string;
  totalDiamonds: number;
  giftsCount: number;
}

export async function fetchUserReceivedGiftStats(targetUid: string): Promise<{
  gifts: ReceivedGiftSummary[];
  supporters: TopSupporterSummary[];
}> {
  if (!targetUid) return { gifts: [], supporters: [] };
  try {
    let snap;
    try {
      snap = await getDocs(
        query(
          collection(db, 'giftDiamondCredits'),
          where('recipientUid', '==', targetUid),
          orderBy('createdAt', 'desc'),
          limit(200),
        ),
      );
    } catch (indexErr) {
      const code = (indexErr as { code?: string })?.code || '';
      if (code === 'failed-precondition') {
        snap = await getDocs(
          query(
            collection(db, 'giftDiamondCredits'),
            where('recipientUid', '==', targetUid),
            limit(200),
          ),
        );
      } else {
        throw indexErr;
      }
    }
    const giftMap = new Map<string, ReceivedGiftSummary>();
    const supporterMap = new Map<string, TopSupporterSummary>();

    snap.docs.forEach((d) => {
      const data = d.data() as {
        giftId?: string;
        giftName?: string;
        quantity?: number;
        diamondsAwarded?: number;
        senderUid?: string;
        senderName?: string;
      };
      const giftId = String(data.giftId || 'gift');
      const giftName = String(data.giftName || 'هدية');
      const qty = Math.max(1, Number(data.quantity ?? 1));
      const diamonds = Math.max(0, Number(data.diamondsAwarded ?? 0));

      const prevGift = giftMap.get(giftId);
      if (prevGift) {
        prevGift.totalCount += qty;
        prevGift.totalDiamonds += diamonds;
      } else {
        giftMap.set(giftId, {
          giftId,
          giftName,
          totalCount: qty,
          totalDiamonds: diamonds,
        });
      }

      if (data.senderUid) {
        const prevSup = supporterMap.get(data.senderUid);
        if (prevSup) {
          prevSup.totalDiamonds += diamonds;
          prevSup.giftsCount += qty;
        } else {
          supporterMap.set(data.senderUid, {
            senderUid: data.senderUid,
            senderName: data.senderName || 'داعم',
            totalDiamonds: diamonds,
            giftsCount: qty,
          });
        }
      }
    });

    const gifts = Array.from(giftMap.values()).sort((a, b) => b.totalDiamonds - a.totalDiamonds);
    const supporters = Array.from(supporterMap.values())
      .sort((a, b) => b.totalDiamonds - a.totalDiamonds)
      .slice(0, 10);
    return { gifts, supporters };
  } catch {
    return { gifts: [], supporters: [] };
  }
}

// ============================================================================
// REAL-TIME ROOM MEMBERS (EYE VIEWERS) & LIVE LEADERBOARD GIFT CREDITS
// ============================================================================

export interface RoomMemberDoc {
  uid: string;
  displayName: string;
  accountId?: string;
  photoURL?: string;
  joinedAtMs: number;
  updatedAtMs: number;
}

export function subscribeRoomMembers(
  roomId: string,
  onMembers: (members: RoomMemberDoc[]) => void,
): Unsubscribe {
  if (!roomId || roomId === '__default__' || !/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
    onMembers([]);
    return () => {};
  }
  const q = query(collection(db, 'rooms', roomId, 'members'), limit(200));
  return onSnapshot(
    q,
    (snap) => {
      const list: RoomMemberDoc[] = snap.docs
        .map((d) => {
          const data = d.data() as {
            uid?: string;
            displayName?: string;
            accountId?: string;
            photoURL?: string;
            joinedAt?: Timestamp | null;
            updatedAt?: Timestamp | null;
          };
          return {
            uid: String(data.uid || d.id),
            displayName: String(data.displayName || 'مستخدم'),
            accountId: data.accountId,
            photoURL: data.photoURL,
            joinedAtMs: data.joinedAt?.toMillis?.() ?? 0,
            updatedAtMs: data.updatedAt?.toMillis?.() ?? 0,
          };
        })
        .sort((a, b) => b.joinedAtMs - a.joinedAtMs);
      onMembers(list);
    },
    (err) => {
      handleFirestoreError(err, OperationType.LIST, `rooms/${roomId}/members`);
      onMembers([]);
    },
  );
}

export type RankingTimePeriod = 'daily' | 'weekly' | 'monthly' | 'lastMonth';

export interface GiftCreditLeaderboardRow {
  id: string;
  senderUid: string;
  senderName?: string;
  recipientUid: string;
  recipientName?: string;
  roomId: string;
  giftName: string;
  diamondsAwarded: number;
  sourceType: 'gift' | 'lucky_gift';
  createdAtMs: number;
}

// Saudi Arabia Standard Time (Asia/Riyadh, UTC+3 year-round, zero DST)
export const SAUDI_UTC_OFFSET_MS = 3 * 60 * 60 * 1000;

function saudiMidnightUtcMs(year: number, monthIndex: number, day: number): number {
  return Date.UTC(year, monthIndex, day, 0, 0, 0, 0) - SAUDI_UTC_OFFSET_MS;
}

/**
 * Exact calendar windows in Saudi Arabia Time (UTC+3):
 * - daily:     00:00 AST today -> 00:00 AST tomorrow
 * - weekly:    00:00 AST Sunday (start of Saudi week) -> 00:00 AST next Sunday
 * - monthly:   1st of current month 00:00 AST -> 1st of next month 00:00 AST
 * - lastMonth: 1st of previous month 00:00 AST -> 1st of current month 00:00 AST
 */
export function getSaudiCalendarWindow(
  period: RankingTimePeriod,
  nowMs: number = Date.now(),
): { startMs: number; endMs: number } {
  const saudi = new Date(nowMs + SAUDI_UTC_OFFSET_MS);
  const year = saudi.getUTCFullYear();
  const month = saudi.getUTCMonth();
  const day = saudi.getUTCDate();

  if (period === 'daily') {
    return {
      startMs: saudiMidnightUtcMs(year, month, day),
      endMs: saudiMidnightUtcMs(year, month, day + 1),
    };
  }
  if (period === 'weekly') {
    const dayOfWeek = saudi.getUTCDay(); // 0 = Sunday (Saudi week start)
    return {
      startMs: saudiMidnightUtcMs(year, month, day - dayOfWeek),
      endMs: saudiMidnightUtcMs(year, month, day - dayOfWeek + 7),
    };
  }
  if (period === 'monthly') {
    return {
      startMs: saudiMidnightUtcMs(year, month, 1),
      endMs: saudiMidnightUtcMs(year, month + 1, 1),
    };
  }
  // lastMonth
  return {
    startMs: saudiMidnightUtcMs(year, month - 1, 1),
    endMs: saudiMidnightUtcMs(year, month, 1),
  };
}

export function isTimestampInRankingPeriod(
  createdAtMs: number,
  period: RankingTimePeriod,
  nowMs: number = Date.now(),
): boolean {
  if (!createdAtMs || createdAtMs <= 0) return period !== 'lastMonth';
  const { startMs, endMs } = getSaudiCalendarWindow(period, nowMs);
  return createdAtMs >= startMs && createdAtMs < endMs;
}

export function getSaudiPeriodResetCountdown(
  period: RankingTimePeriod,
  nowMs: number = Date.now(),
): string {
  if (period === 'lastMonth') return 'مكتمل (الشهر الماضي)';
  const { endMs } = getSaudiCalendarWindow(period, nowMs);
  const diffSec = Math.max(0, Math.floor((endMs - nowMs) / 1000));
  const days = Math.floor(diffSec / 86400);
  const hours = Math.floor((diffSec % 86400) / 3600);
  const mins = Math.floor((diffSec % 3600) / 60);
  const secs = diffSec % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(days)}Days ${pad(hours)}:${pad(mins)}:${pad(secs)}`;
}

/**
 * Exact weekly mic-heart support calendar window in Saudi Arabia Time (Asia/Riyadh, UTC+3).
 * Resets automatically every Friday at 00:00 AST (end of Thursday -> entering Friday resets to 0).
 */
export function getFridayWeeklySupportWindow(
  nowMs: number = Date.now(),
): { startMs: number; endMs: number } {
  const saudi = new Date(nowMs + SAUDI_UTC_OFFSET_MS);
  const year = saudi.getUTCFullYear();
  const month = saudi.getUTCMonth();
  const day = saudi.getUTCDate();
  const dayOfWeek = saudi.getUTCDay(); // 0=Sun..4=Thu, 5=Fri, 6=Sat
  const daysSinceFriday = (dayOfWeek - 5 + 7) % 7;
  return {
    startMs: saudiMidnightUtcMs(year, month, day - daysSinceFriday),
    endMs: saudiMidnightUtcMs(year, month, day - daysSinceFriday + 7),
  };
}

export function formatHeartSupportScore(value: number): string {
  const n = Math.max(0, Math.floor(Number(value) || 0));
  if (n >= 1_000_000_000) {
    return `${(n / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '')}B`;
  }
  if (n >= 999_950) {
    return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  if (n >= 1_000) {
    return `${(Math.floor(n / 100) / 10).toFixed(1).replace(/\.0$/, '')}K`;
  }
  return String(n);
}

export function formatCompactScore(value: number): string {
  const n = Math.max(0, Math.floor(Number(value) || 0));
  if (n >= 1_000_000_000) {
    return `${(n / 1_000_000_000).toFixed(2).replace(/\.?0+$/, '')}B`;
  }
  if (n >= 1_000_000) {
    return `${(n / 1_000_000).toFixed(2).replace(/\.?0+$/, '')}M`;
  }
  if (n >= 10_000) {
    return `${(n / 1_000).toFixed(1).replace(/\.?0+$/, '')}K`;
  }
  return n.toLocaleString('en-US');
}

function mapGiftCreditDoc(id: string, raw: Record<string, unknown>): GiftCreditLeaderboardRow {
  const created = raw.createdAt as Timestamp | null | undefined;
  return {
    id,
    senderUid: String(raw.senderUid || ''),
    senderName: typeof raw.senderName === 'string' ? raw.senderName : undefined,
    recipientUid: String(raw.recipientUid || ''),
    recipientName: typeof raw.recipientName === 'string' ? raw.recipientName : undefined,
    roomId: String(raw.roomId || ''),
    giftName: String(raw.giftName || 'هدية'),
    diamondsAwarded: Math.max(0, Number(raw.diamondsAwarded ?? 0)),
    sourceType: raw.sourceType === 'lucky_gift' ? 'lucky_gift' : 'gift',
    createdAtMs: created?.toMillis?.() ?? Date.now(),
  };
}

/**
 * Watches incoming unclaimed giftDiamondCredits for the signed-in recipient
 * and atomically claims each into /users/{uid}.diamonds with claimed: false -> true.
 */
export function subscribeAndClaimIncomingGiftDiamonds(
  uid: string,
  onClaimed?: (claimedTotal: number, count: number) => void,
): Unsubscribe {
  if (!uid || !/^[a-zA-Z0-9_-]{1,128}$/.test(uid)) {
    return () => {};
  }
  const inFlight = new Set<string>();
  const q = query(
    collection(db, 'giftDiamondCredits'),
    where('recipientUid', '==', uid),
    where('claimed', '==', false),
    limit(50),
  );
  return onSnapshot(
    q,
    (snap) => {
      snap.docs.forEach((creditDoc) => {
        const creditId = creditDoc.id;
        if (inFlight.has(creditId)) return;
        const raw = creditDoc.data() as { diamondsAwarded?: number; claimed?: boolean };
        if (raw.claimed !== false) return;
        const awarded = Math.max(0, Math.floor(Number(raw.diamondsAwarded ?? 0)));
        if (awarded <= 0) return;
        inFlight.add(creditId);
        void runTransaction(db, async (tx) => {
          const creditRef = doc(db, 'giftDiamondCredits', creditId);
          const userRef = doc(db, 'users', uid);
          const [cSnap, uSnap] = await Promise.all([tx.get(creditRef), tx.get(userRef)]);
          if (!cSnap.exists() || !uSnap.exists()) return 0;
          const cData = cSnap.data() as { claimed?: boolean; recipientUid?: string; diamondsAwarded?: number };
          if (cData.recipientUid !== uid || cData.claimed !== false) return 0;
          const creditAmt = Math.max(0, Math.floor(Number(cData.diamondsAwarded ?? 0)));
          if (creditAmt <= 0) return 0;
          const prevDiamonds = Math.max(0, Math.floor(Number(uSnap.data()?.diamonds ?? 0)));
          tx.update(creditRef, {
            claimed: true,
            claimedAt: serverTimestamp(),
          });
          tx.update(userRef, {
            diamonds: prevDiamonds + creditAmt,
            lastDiamondCreditId: creditId,
            updatedAt: serverTimestamp(),
          });
          return creditAmt;
        })
          .then((claimedAmt) => {
            if (claimedAmt && claimedAmt > 0) {
              onClaimed?.(claimedAmt, 1);
            }
          })
          .catch((err) => {
            console.warn('claimIncomingGiftDiamond failed:', creditId, err);
          })
          .finally(() => {
            inFlight.delete(creditId);
          });
      });
    },
    (err) => {
      console.warn('subscribeAndClaimIncomingGiftDiamonds skipped:', err);
    },
  );
}

export function subscribeGlobalGiftCredits(
  onRows: (rows: GiftCreditLeaderboardRow[]) => void,
): Unsubscribe {
  let cancelled = false;
  let activeUnsub: Unsubscribe | null = null;
  let usedFallback = false;

  const attachFallback = () => {
    if (cancelled || usedFallback) return;
    usedFallback = true;
    const fallbackQ = query(collection(db, 'giftDiamondCredits'), limit(2000));
    activeUnsub = onSnapshot(
      fallbackQ,
      (snap) => {
        const list = snap.docs
          .map((d) => mapGiftCreditDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        onRows(list);
      },
      (err) => {
        console.error('subscribeGlobalGiftCredits fallback failed:', err);
      },
    );
  };

  const primaryQ = query(
    collection(db, 'giftDiamondCredits'),
    orderBy('createdAt', 'desc'),
    limit(1500),
  );
  activeUnsub = onSnapshot(
    primaryQ,
    (snap) => {
      onRows(snap.docs.map((d) => mapGiftCreditDoc(d.id, d.data() as Record<string, unknown>)));
    },
    (err) => {
      const code = (err as { code?: string })?.code || '';
      if (code === 'failed-precondition') {
        activeUnsub?.();
        attachFallback();
        return;
      }
      console.error('subscribeGlobalGiftCredits failed:', err);
    },
  );

  return () => {
    cancelled = true;
    activeUnsub?.();
  };
}

export function subscribeRoomGiftCredits(
  roomId: string,
  onRows: (rows: GiftCreditLeaderboardRow[]) => void,
): Unsubscribe {
  if (!roomId || roomId === '__default__' || !/^[a-zA-Z0-9_-]{1,128}$/.test(roomId)) {
    onRows([]);
    return () => {};
  }
  let cancelled = false;
  let activeUnsub: Unsubscribe | null = null;
  let usedFallback = false;

  const attachFallback = () => {
    if (cancelled || usedFallback) return;
    usedFallback = true;
    const fallbackQ = query(
      collection(db, 'giftDiamondCredits'),
      where('roomId', '==', roomId),
      limit(2000),
    );
    activeUnsub = onSnapshot(
      fallbackQ,
      (snap) => {
        const list = snap.docs
          .map((d) => mapGiftCreditDoc(d.id, d.data() as Record<string, unknown>))
          .sort((a, b) => b.createdAtMs - a.createdAtMs);
        onRows(list);
      },
      (err) => {
        console.error(`subscribeRoomGiftCredits(${roomId}) fallback failed:`, err);
      },
    );
  };

  const primaryQ = query(
    collection(db, 'giftDiamondCredits'),
    where('roomId', '==', roomId),
    orderBy('createdAt', 'desc'),
    limit(1500),
  );
  activeUnsub = onSnapshot(
    primaryQ,
    (snap) => {
      const list = snap.docs
        .map((d) => mapGiftCreditDoc(d.id, d.data() as Record<string, unknown>))
        .sort((a, b) => b.createdAtMs - a.createdAtMs);
      onRows(list);
    },
    (err) => {
      const code = (err as { code?: string })?.code || '';
      if (code === 'failed-precondition') {
        activeUnsub?.();
        attachFallback();
        return;
      }
      console.error(`subscribeRoomGiftCredits(${roomId}) failed:`, err);
    },
  );

  return () => {
    cancelled = true;
    activeUnsub?.();
  };
}


