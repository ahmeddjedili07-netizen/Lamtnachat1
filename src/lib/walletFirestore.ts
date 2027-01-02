import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { RECHARGE_PACKAGES, type OfficialCoinPackage } from '../data/assets';
import { auth, db, handleFirestoreError, OperationType } from './firebase';

export type AuthProviderKind = 'email' | 'phone' | 'google';
export type UserRole = 'owner' | 'admin' | 'user';

export interface FirestoreUserWallet {
  uid: string;
  accountId?: string;
  displayName: string;
  email?: string;
  phoneNumber?: string;
  authProvider?: AuthProviderKind;
  role?: UserRole;
  banned?: boolean;
  country?: string;
  gender?: 'male' | 'female';
  age?: number;
  onboardingCompleted?: boolean;
  bio?: string;
  coins: number;
  diamonds: number;
  vipPoints: number;
  vipTier: number;
  lastActiveAt?: Timestamp | null;
  createdAt?: Timestamp | null;
  updatedAt?: Timestamp | null;
}

export interface FirestoreRechargeOrder {
  id: string;
  userId: string;
  userName: string;
  packageId: string;
  coins: number;
  vipPoints: number;
  priceUsd: number;
  priceLabel: string;
  channel: 'agency_request';
  status: 'pending' | 'approved' | 'rejected';
  createdAt?: Timestamp | null;
}

export interface FirestoreWalletInvoice {
  id: string;
  userId: string;
  type: 'recharge_request' | 'recharge' | 'exchange' | 'vip' | 'gift';
  title: string;
  amountLabel: string;
  deltaCoins?: number;
  deltaVipPoints?: number;
  deltaDiamonds?: number;
  priceUsd?: string;
  status: 'pending' | 'completed' | 'rejected';
  createdAt?: Timestamp | null;
}

export const OWNER_EMAILS = [
  'ahmeddjedili7@gmail.com',
  'ahmeddjedili07@gmail.com',
] as const;
export const ADMIN_EMAIL = 'ahmeddjedili7@gmail.com';
/** Existing Wessal Live Firebase Auth email bound to owner publicIds/20752125 & ID 50910963. */
export const LEGACY_OWNER_AUTH_EMAIL = 'id_20752125@accounts.wisallive.app';
export const OWNER_ACCOUNT_ID = '50910963';
export const OWNER_SECONDARY_ACCOUNT_ID = '50910964';
export const OWNER_ACCOUNT_IDS = [OWNER_ACCOUNT_ID, OWNER_SECONDARY_ACCOUNT_ID] as const;
export const OWNER_ACCOUNT_IDS_BY_EMAIL: Record<string, string> = {
  'ahmeddjedili7@gmail.com': OWNER_ACCOUNT_ID,
  'ahmeddjedili07@gmail.com': OWNER_SECONDARY_ACCOUNT_ID,
  [LEGACY_OWNER_AUTH_EMAIL]: OWNER_ACCOUNT_ID,
};
const NUMERIC_ACCOUNT_ID_REGEX = /^[0-9]{6,8}$/;

export function isOwnerAccountId(id?: string | null): boolean {
  return id === OWNER_ACCOUNT_ID || id === OWNER_SECONDARY_ACCOUNT_ID;
}

export function getPreferredOwnerAccountId(email?: string | null): string {
  if (!email) return OWNER_ACCOUNT_ID;
  return OWNER_ACCOUNT_IDS_BY_EMAIL[email.toLowerCase()] || OWNER_ACCOUNT_ID;
}

export function isValidNumericAccountId(id: string | undefined | null): id is string {
  return typeof id === 'string' && NUMERIC_ACCOUNT_ID_REGEX.test(id);
}

export function isLegacySyntheticEmail(email?: string | null): boolean {
  return typeof email === 'string' && email.toLowerCase().endsWith('@accounts.wisallive.app');
}

function isListedOwnerEmail(email?: string | null): boolean {
  if (!email) return false;
  const lower = email.toLowerCase();
  return OWNER_EMAILS.some((e) => e.toLowerCase() === lower);
}

/**
 * Generates a random digits-only account ID of length 6, 7, or 8 digits.
 * Never returns the owner-reserved IDs ('50910963', '50910964') or leading zeros.
 */
function generateRandomNumericAccountId(): string {
  const lengths = [6, 7, 8] as const;
  const len = lengths[Math.floor(Math.random() * lengths.length)];
  const min = Math.pow(10, len - 1);
  const max = Math.pow(10, len) - 1;
  let candidate = OWNER_ACCOUNT_ID;
  while (isOwnerAccountId(candidate)) {
    const val = Math.floor(min + Math.random() * (max - min + 1));
    candidate = String(val);
  }
  return candidate;
}

export function isUserAdminEmail(
  user: User | null,
  wallet?: Partial<FirestoreUserWallet> | null
): boolean {
  if (!user) return false;
  // 1. Verified primary email matching one of the two official owner emails
  if (user.emailVerified && isListedOwnerEmail(user.email)) {
    return true;
  }
  // 2. Linked provider email (e.g., Google) matching one of the two official owner emails
  if (
    Array.isArray(user.providerData) &&
    user.providerData.some((p) => isListedOwnerEmail(p.email))
  ) {
    return true;
  }
  // 3. Existing Wessal Live owner Auth account (publicIds/20752125 -> ID 50910963)
  if (user.email && user.email.toLowerCase() === LEGACY_OWNER_AUTH_EMAIL) {
    return true;
  }
  // 4. Server-protected Firestore role === 'owner'
  if (wallet?.role === 'owner') {
    return true;
  }
  return false;
}

export function isUnverifiedOwnerEmail(user: User | null): boolean {
  if (!user || user.emailVerified || !user.email) return false;
  return isListedOwnerEmail(user.email);
}

/**
 * Returns the user's real email for display (never showing internal @accounts.wisallive.app
 * synthetic email when the owner's real email is known).
 */
export function resolveDisplayEmail(
  user: User | null,
  wallet?: Partial<FirestoreUserWallet> | null
): string | null {
  if (!user) return null;
  const linkedReal = user.providerData?.find(
    (p) => p.email && !isLegacySyntheticEmail(p.email)
  )?.email;
  if (linkedReal) return linkedReal;
  if (user.email && !isLegacySyntheticEmail(user.email)) return user.email;
  if (wallet?.email && !isLegacySyntheticEmail(wallet.email)) return wallet.email;
  if (
    (user.email && user.email.toLowerCase() === LEGACY_OWNER_AUTH_EMAIL) ||
    wallet?.role === 'owner'
  ) {
    return ADMIN_EMAIL;
  }
  return user.email || user.phoneNumber || null;
}

export function detectAuthProvider(user: User): AuthProviderKind {
  const providerIds = user.providerData.map((p) => p.providerId);
  if (providerIds.includes('google.com')) return 'google';
  if (providerIds.includes('phone') || (!user.email && user.phoneNumber)) return 'phone';
  return 'email';
}

export function resolveSafeDisplayName(user: User, preferred?: string): string {
  const candidate =
    preferred?.trim() ||
    user.displayName?.trim() ||
    user.email?.split('@')[0]?.trim() ||
    (user.phoneNumber ? `مستخدم ${user.phoneNumber.slice(-4)}` : 'مستخدم لمتنا');
  return candidate.slice(0, 80) || 'مستخدم لمتنا';
}

/**
 * Ensures a clean real account document exists in /users/{uid},
 * atomically reserves a unique permanent numeric accountId (6-8 digits) in /accountIds/{accountId}
 * (strictly '50910963' for verified official owner emails),
 * preserves the exact E.164 phoneNumber on /users/{uid},
 * AND mirrors ONLY non-PII fields into /publicProfiles/{uid}.
 */
export async function ensureUserWalletDoc(
  user: User,
  options?: { displayName?: string; country?: string }
): Promise<string> {
  const path = `users/${user.uid}`;
  const provider = detectAuthProvider(user);
  const safeName = resolveSafeDisplayName(user, options?.displayName);
  const safeCountry = (options?.country || 'DZ').toUpperCase().slice(0, 4);
  const isOwner =
    (user.emailVerified && isListedOwnerEmail(user.email)) ||
    (Boolean(user.email) && user.email!.toLowerCase() === LEGACY_OWNER_AUTH_EMAIL);
  const verifiedPhone = user.phoneNumber?.trim().slice(0, 30) || '';

  try {
    const assignedAccountId = await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', user.uid);
      const publicRef = doc(db, 'publicProfiles', user.uid);
      const [userSnap, pubSnap] = await Promise.all([tx.get(userRef), tx.get(publicRef)]);

      const existingUser = userSnap.exists()
        ? (userSnap.data() as Partial<FirestoreUserWallet>)
        : null;
      const existingPub = pubSnap.exists()
        ? (pubSnap.data() as { accountId?: string; displayName?: string; vipTier?: number })
        : null;

      let chosenAccountId = '';
      let needReserve = false;

      if (isOwner) {
        const preferredId = getPreferredOwnerAccountId(user.email);
        const reserveRef = doc(db, 'accountIds', preferredId);
        const reserveSnap = await tx.get(reserveRef);
        const ownerIdHolder = reserveSnap.exists()
          ? String(reserveSnap.data()?.uid || '')
          : '';
        if (!reserveSnap.exists()) {
          chosenAccountId = preferredId;
          needReserve = true;
        } else if (ownerIdHolder === user.uid) {
          chosenAccountId = preferredId;
        } else if (
          existingUser &&
          isValidNumericAccountId(existingUser.accountId) &&
          existingUser.accountId !== preferredId
        ) {
          // Keep existing unique numeric account ID if already assigned
          chosenAccountId = existingUser.accountId;
        } else {
          // Fallback: reserve another unique numeric ID so owner is never blocked
          for (let attempt = 0; attempt < 10; attempt++) {
            const candidate = generateRandomNumericAccountId();
            const candRef = doc(db, 'accountIds', candidate);
            const candSnap = await tx.get(candRef);
            if (!candSnap.exists()) {
              chosenAccountId = candidate;
              needReserve = true;
              break;
            }
          }
          if (!chosenAccountId) {
            throw new Error('تعذر توليد معرف رقمي فريد حاليًا. يرجى إعادة المحاولة.');
          }
        }
      } else if (
        existingUser &&
        isValidNumericAccountId(existingUser.accountId) &&
        !isOwnerAccountId(existingUser.accountId)
      ) {
        chosenAccountId = existingUser.accountId;
      } else {
        // Reserve a brand-new unique 6-8 digit numeric account ID atomically
        for (let attempt = 0; attempt < 10; attempt++) {
          const candidate = generateRandomNumericAccountId();
          const reserveRef = doc(db, 'accountIds', candidate);
          const reserveSnap = await tx.get(reserveRef);
          if (!reserveSnap.exists()) {
            chosenAccountId = candidate;
            needReserve = true;
            break;
          }
        }
        if (!chosenAccountId) {
          throw new Error('تعذر توليد معرف رقمي فريد حاليًا. يرجى إعادة المحاولة.');
        }
      }

      if (needReserve) {
        tx.set(doc(db, 'accountIds', chosenAccountId), {
          accountId: chosenAccountId,
          uid: user.uid,
          createdAt: serverTimestamp(),
        });
      }

      if (!existingUser) {
        const payload: Record<string, unknown> = {
          uid: user.uid,
          accountId: chosenAccountId,
          displayName: safeName,
          authProvider: provider,
          role: isOwner ? 'owner' : 'user',
          banned: false,
          country: safeCountry,
          onboardingCompleted: false,
          bio: '',
          coins: 0,
          diamonds: 0,
          vipPoints: 0,
          vipTier: 0,
          lastActiveAt: serverTimestamp(),
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (user.email) payload.email = user.email.slice(0, 120);
        if (verifiedPhone) payload.phoneNumber = verifiedPhone;
        tx.set(userRef, payload);
      } else {
        const patch: Record<string, unknown> = {
          lastActiveAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (!existingUser.displayName) patch.displayName = safeName;
        if (!existingUser.authProvider) patch.authProvider = provider;
        if (typeof existingUser.banned !== 'boolean') patch.banned = false;
        if (!existingUser.country) patch.country = safeCountry;
        if (typeof existingUser.coins !== 'number') patch.coins = 0;
        if (typeof existingUser.diamonds !== 'number') patch.diamonds = 0;
        if (typeof existingUser.vipPoints !== 'number') patch.vipPoints = 0;
        if (typeof existingUser.vipTier !== 'number') patch.vipTier = 0;
        if (isOwner && existingUser.role !== 'owner') patch.role = 'owner';
        else if (!existingUser.role) patch.role = 'user';
        if (existingUser.accountId !== chosenAccountId) {
          patch.accountId = chosenAccountId;
        }
        if (verifiedPhone && existingUser.phoneNumber !== verifiedPhone) {
          patch.phoneNumber = verifiedPhone;
        }
        const displayEmail = resolveDisplayEmail(user, existingUser);
        if (displayEmail && isOwner && (!existingUser.email || isLegacySyntheticEmail(existingUser.email))) {
          patch.email = displayEmail.slice(0, 120);
        }
        if (options?.displayName && options.displayName.trim() !== existingUser.displayName) {
          patch.displayName = safeName;
        }
        tx.update(userRef, patch);
      }

      // Mirror ONLY non-PII fields into /publicProfiles/{uid} (NO email, NO phoneNumber)
      if (!existingPub) {
        const pubPayload: Record<string, unknown> = {
          uid: user.uid,
          accountId: chosenAccountId,
          displayName: safeName,
          country: safeCountry,
          bio: '',
          vipTier: 0,
          charmLevel: 1,
          wealthLevel: 1,
          cpScore: 0,
          isOnline: true,
          roomLocked: false,
          lastActiveAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (user.photoURL && user.photoURL.length <= 500) {
          pubPayload.photoURL = user.photoURL;
        }
        tx.set(publicRef, pubPayload);
      } else {
        const pubPatch: Record<string, unknown> = {
          isOnline: true,
          lastActiveAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (existingPub.accountId !== chosenAccountId) {
          pubPatch.accountId = chosenAccountId;
        }
        if (options?.displayName) {
          pubPatch.displayName = safeName;
        } else if (existingUser?.displayName && existingPub.displayName !== existingUser.displayName) {
          pubPatch.displayName = existingUser.displayName;
        }
        if (options?.country) pubPatch.country = safeCountry;
        const authoritativeVipTier =
          typeof existingUser?.vipTier === 'number' ? existingUser.vipTier : 0;
        if (existingPub.vipTier !== authoritativeVipTier) {
          pubPatch.vipTier = authoritativeVipTier;
        }
        tx.update(publicRef, pubPatch);
      }

      return chosenAccountId;
    });

    return assignedAccountId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserWallet(
  uid: string,
  onData: (wallet: FirestoreUserWallet | null) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}`;
  return onSnapshot(
    doc(db, 'users', uid),
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as FirestoreUserWallet);
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.GET, path);
      } catch (e) {
        onError?.(e instanceof Error ? e : new Error(String(e)));
      }
    }
  );
}

export function subscribeUserInvoices(
  uid: string,
  onData: (invoices: FirestoreWalletInvoice[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = `users/${uid}/invoices`;
  const q = query(
    collection(db, 'users', uid, 'invoices'),
    where('userId', '==', uid),
    limit(50)
  );
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<FirestoreWalletInvoice, 'id'>) }))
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

export function subscribeActiveRechargePackages(
  onData: (packages: OfficialCoinPackage[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'rechargePackages';
  const q = query(
    collection(db, path),
    where('active', '==', true),
    limit(20)
  );
  return onSnapshot(
    q,
    (snap) => {
      if (snap.empty) {
        onData([]);
        return;
      }
      const items = snap.docs
        .map((d) => {
          const raw = d.data() as {
            id: string;
            order: number;
            coins: number;
            vipPoints: number;
            priceUsd: number;
            priceLabel: string;
          };
          return {
            id: raw.id || d.id,
            order: raw.order,
            coins: raw.coins,
            vipPoints: Math.floor(raw.coins / 1000), // Enforce exact 1,000 Coins = 1 VIP Point
            priceUsd: raw.priceUsd,
            price: raw.priceLabel,
          };
        })
        .sort((a, b) => a.order - b.order);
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

/** Explicit admin-only action to write the 8 official Coin & VIP packages into Firestore lamtna2. */
export async function seedOfficialRechargePackages(): Promise<void> {
  const path = 'rechargePackages';
  try {
    const batch = writeBatch(db);
    for (const pkg of RECHARGE_PACKAGES) {
      batch.set(doc(db, path, pkg.id), {
        id: pkg.id,
        order: pkg.order,
        coins: pkg.coins,
        vipPoints: Math.floor(pkg.coins / 1000),
        priceUsd: pkg.priceUsd,
        priceLabel: pkg.price,
        active: true,
      });
    }
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

/** Atomically submits a real pending agency recharge order + invoice inside Firestore. */
export async function submitAgencyRechargeOrder(
  user: User,
  pkg: OfficialCoinPackage
): Promise<string> {
  const orderId = `ord-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const path = `rechargeOrders/${orderId}`;
  const exactVipPoints = Math.floor(pkg.coins / 1000);
  const safeName = (user.displayName || user.email?.split('@')[0] || 'مستخدم لمتنا').slice(0, 80);

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'rechargeOrders', orderId), {
      userId: user.uid,
      userName: safeName,
      packageId: pkg.id,
      coins: pkg.coins,
      vipPoints: exactVipPoints,
      priceUsd: pkg.priceUsd,
      priceLabel: pkg.price,
      channel: 'agency_request',
      status: 'pending',
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'users', user.uid, 'invoices', orderId), {
      userId: user.uid,
      type: 'recharge_request',
      title: `طلب شحن ${pkg.coins.toLocaleString('en-US')} كوينز (${exactVipPoints.toLocaleString('en-US')} نقطة VIP)`,
      amountLabel: `+${pkg.coins.toLocaleString('en-US')}`,
      deltaCoins: pkg.coins,
      deltaVipPoints: exactVipPoints,
      priceUsd: pkg.price,
      status: 'pending',
      createdAt: serverTimestamp(),
    });
    await batch.commit();
    return orderId;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export function subscribeUserRechargeOrders(
  uid: string,
  isAdmin: boolean,
  onData: (orders: FirestoreRechargeOrder[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'rechargeOrders';
  const q = isAdmin
    ? query(collection(db, path), limit(50))
    : query(collection(db, path), where('userId', '==', uid), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const items = snap.docs
        .map((d) => ({ id: d.id, ...(d.data() as Omit<FirestoreRechargeOrder, 'id'>) }))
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

/** Calculates exact VIP tier (1..10 strictly, NO VIP 11+) from cumulative VIP points. */
export function resolveVipTierFromPoints(points: number): number {
  const thresholds: [number, number][] = [
    [10, 500_000],
    [9, 300_000],
    [8, 100_000],
    [7, 80_000],
    [6, 30_000],
    [5, 20_000],
    [4, 10_000],
    [3, 4_000],
    [2, 2_000],
    [1, 500],
  ];
  for (const [tier, req] of thresholds) {
    if (points >= req) return tier;
  }
  return 0;
}

/** Admin-only atomic approval: increments coins (+ active 4-day month-end coin bonus %) & VIP points (+ active 3-day month-end VIP bonus %, default 100%) on user wallet, updates order & invoices. */
export async function approveRechargeOrder(order: FirestoreRechargeOrder): Promise<{
  bonusCoins: number;
  bonusPercent: number;
  bonusVipPoints: number;
  bonusVipPercent: number;
}> {
  const path = `rechargeOrders/${order.id}`;
  try {
    const walletRef = doc(db, 'users', order.userId);
    const bonusRef = doc(db, 'appConfig', 'monthEndBonus');
    const vipBonusRef = doc(db, 'appConfig', 'vipMonthEndBonus');
    const [walletSnap, bonusSnap, vipBonusSnap] = await Promise.all([
      getDoc(walletRef),
      getDoc(bonusRef),
      getDoc(vipBonusRef),
    ]);
    if (!walletSnap.exists()) {
      throw new Error('محفظة المستخدم غير موجودة في قاعدة البيانات.');
    }

    const now = new Date();
    const daysInMonth = new Date(now.getFullYear(), now.getMonth() + 1, 0).getDate();

    // 1. Coin bonus (default: last 4 days of month = 20%)
    let bonusPercent = 0;
    let bonusCoins = 0;
    if (bonusSnap.exists()) {
      const b = bonusSnap.data() as {
        enabled?: boolean;
        bonusPercent?: number;
        durationDays?: number;
        overrideActive?: boolean;
      };
      const enabled = b.enabled !== false;
      const pct = Math.max(0, Math.min(60, Math.round(Number(b.bonusPercent ?? 20))));
      const dur = Math.max(1, Math.min(15, Math.round(Number(b.durationDays ?? 4))));
      const inWindow = now.getDate() >= daysInMonth - dur + 1;
      if (enabled && (b.overrideActive === true || inWindow) && pct > 0) {
        bonusPercent = pct;
        bonusCoins = Math.floor(order.coins * (pct / 100));
      }
    } else if (now.getDate() >= daysInMonth - 4 + 1) {
      bonusPercent = 20;
      bonusCoins = Math.floor(order.coins * 0.2);
    }

    // 2. VIP points bonus (separate system, default: last 3 days of month = 100%)
    let bonusVipPercent = 0;
    let bonusVipPoints = 0;
    if (vipBonusSnap.exists()) {
      const vb = vipBonusSnap.data() as {
        enabled?: boolean;
        bonusPercent?: number;
        durationDays?: number;
        overrideActive?: boolean;
      };
      const enabled = vb.enabled !== false;
      const pct = Math.max(0, Math.min(200, Math.round(Number(vb.bonusPercent ?? 100))));
      const dur = Math.max(1, Math.min(15, Math.round(Number(vb.durationDays ?? 3))));
      const inWindow = now.getDate() >= daysInMonth - dur + 1;
      if (enabled && (vb.overrideActive === true || inWindow) && pct > 0) {
        bonusVipPercent = pct;
        bonusVipPoints = Math.floor(order.vipPoints * (pct / 100));
      }
    } else if (now.getDate() >= daysInMonth - 3 + 1) {
      bonusVipPercent = 100;
      bonusVipPoints = Math.floor(order.vipPoints * 1.0);
    }

    const totalCoinsAdded = order.coins + bonusCoins;
    const totalVipPointsAdded = order.vipPoints + bonusVipPoints;
    const currentVip = Number(walletSnap.data()?.vipPoints ?? 0);
    const nextVip = currentVip + totalVipPointsAdded;
    const nextTier = resolveVipTierFromPoints(nextVip);

    const batch = writeBatch(db);
    batch.update(doc(db, 'rechargeOrders', order.id), {
      status: 'approved',
    });
    batch.update(doc(db, 'users', order.userId, 'invoices', order.id), {
      status: 'completed',
    });
    if (bonusCoins > 0) {
      batch.set(doc(db, 'users', order.userId, 'invoices', `${order.id}_bonus`), {
        userId: order.userId,
        type: 'recharge',
        title: `مكافأة عرض نهاية الشهر (${bonusPercent}%)`,
        amountLabel: `+${bonusCoins.toLocaleString('en-US')}`,
        deltaCoins: bonusCoins,
        status: 'completed',
        createdAt: serverTimestamp(),
      });
    }
    if (bonusVipPoints > 0) {
      batch.set(doc(db, 'users', order.userId, 'invoices', `${order.id}_vip_bonus`), {
        userId: order.userId,
        type: 'vip',
        title: `مكافأة نقاط VIP نهاية الشهر (${bonusVipPercent}%)`,
        amountLabel: `+${bonusVipPoints.toLocaleString('en-US')} VIP`,
        deltaVipPoints: bonusVipPoints,
        status: 'completed',
        createdAt: serverTimestamp(),
      });
    }
    batch.update(walletRef, {
      coins: increment(totalCoinsAdded),
      vipPoints: increment(totalVipPointsAdded),
      vipTier: nextTier,
      updatedAt: serverTimestamp(),
    });
    batch.update(doc(db, 'publicProfiles', order.userId), {
      vipTier: nextTier,
      updatedAt: serverTimestamp(),
    });
    await batch.commit();
    return { bonusCoins, bonusPercent, bonusVipPoints, bonusVipPercent };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
    return { bonusCoins: 0, bonusPercent: 0, bonusVipPoints: 0, bonusVipPercent: 0 };
  }
}

export async function rejectRechargeOrder(order: FirestoreRechargeOrder): Promise<void> {
  const path = `rechargeOrders/${order.id}`;
  try {
    const batch = writeBatch(db);
    batch.update(doc(db, 'rechargeOrders', order.id), {
      status: 'rejected',
    });
    batch.update(doc(db, 'users', order.userId, 'invoices', order.id), {
      status: 'rejected',
    });
    await batch.commit();
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function countFirestorePackages(): Promise<number> {
  try {
    const snap = await getDocs(query(collection(db, 'rechargePackages'), limit(20)));
    return snap.size;
  } catch {
    return 0;
  }
}

export type SpendGiftResult =
  | { ok: true; newBalance: number; invoiceId: string }
  | { ok: false; reason: 'insufficient' | 'missing_wallet' | 'error'; balance?: number; message: string };

export const DIAMOND_TO_AGENCY_BONUS_COINS = 50_000;
export type DiamondExchangeMode = 'to_coins' | 'to_agency';

export interface DiamondExchangeQuote {
  diamondsSpent: number;
  leftoverDiamond: number;
  halfCoins: number;
  bonusCoins: number;
  totalCoinsCredited: number;
}

export function computeDiamondExchangeQuote(
  rawDiamonds: number,
  mode: DiamondExchangeMode,
): DiamondExchangeQuote {
  const safeInput = Math.max(0, Math.floor(Number(rawDiamonds) || 0));
  const halfCoins = Math.floor(safeInput / 2);
  const diamondsSpent = halfCoins * 2;
  const leftoverDiamond = safeInput - diamondsSpent;
  const bonusCoins = mode === 'to_agency' && diamondsSpent >= 2 ? DIAMOND_TO_AGENCY_BONUS_COINS : 0;
  return {
    diamondsSpent,
    leftoverDiamond,
    halfCoins,
    bonusCoins,
    totalCoinsCredited: halfCoins + bonusCoins,
  };
}

export interface FirestoreDiamondExchange {
  id: string;
  exchangeId: string;
  userId: string;
  userName?: string;
  mode: DiamondExchangeMode;
  diamondsSpent: number;
  halfCoins: number;
  bonusCoins: number;
  totalCoinsCredited: number;
  agencyName?: string;
  agencyAccountId?: string;
  status: 'pending' | 'completed' | 'rejected';
  createdAt?: Timestamp | null;
}

export interface FirestoreGiftDiamondCredit {
  id: string;
  creditId: string;
  senderUid: string;
  senderName?: string;
  recipientUid: string;
  roomId: string;
  giftId: string;
  giftName: string;
  unitPrice: number;
  quantity: number;
  diamondsAwarded: number;
  sourceType: 'gift' | 'lucky_gift';
  drawId?: string;
  createdAt?: Timestamp | null;
}

/**
 * Atomically deducts coins from /users/{uid}.coins in Firestore, records an immutable
 * gift invoice, AND credits every real recipient 1:1 in diamonds (1 coin = 1 diamond).
 */
export function formatCoinDisplay(coins: number, isInfinite?: boolean): string {
  if (isInfinite) return '∞';
  return Math.max(0, Math.floor(Number(coins) || 0)).toLocaleString('en-US');
}

export async function spendCoinsForGiftInFirestore(params: {
  uid: string;
  senderName?: string;
  roomId?: string;
  giftId?: string;
  giftName: string;
  unitPrice?: number;
  quantity: number;
  totalCoins: number;
  categoryLabel?: string;
  recipients?: { uid: string; name: string }[];
  isOwnerInfinite?: boolean;
}): Promise<SpendGiftResult> {
  const safeTotal = Math.max(0, Math.floor(params.totalCoins));
  const safeQty = Math.max(1, Math.min(99, Math.floor(params.quantity)));
  if (safeTotal <= 0) {
    return { ok: true, newBalance: -1, invoiceId: '' };
  }

  const invoiceId = `gft-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const walletRef = doc(db, 'users', params.uid);
  const agencyRef = doc(db, 'rechargeAgencies', params.uid);
  const invoiceRef = doc(db, 'users', params.uid, 'invoices', invoiceId);
  const titleBase = params.categoryLabel
    ? `إرسال هدية ${params.giftName} (${params.categoryLabel}) ×${safeQty}`
    : `إرسال هدية ${params.giftName} ×${safeQty}`;
  const safeTitle = titleBase.slice(0, 120);

  const uniqueRecipientUids = Array.from(
    new Set((params.recipients ?? []).map((r) => r.uid).filter((id) => id && /^[a-zA-Z0-9_-]{1,128}$/.test(id))),
  ).slice(0, 20);
  const inferredUnitPrice =
    params.unitPrice && params.unitPrice >= 1
      ? Math.floor(params.unitPrice)
      : uniqueRecipientUids.length > 0
        ? Math.floor(safeTotal / (safeQty * uniqueRecipientUids.length))
        : Math.floor(safeTotal / safeQty);
  const perRecipientDiamonds = Math.max(0, inferredUnitPrice * safeQty);
  const safeRoomId =
    params.roomId && /^[a-zA-Z0-9_-]{1,128}$/.test(params.roomId) ? params.roomId : 'room_default';
  const safeGiftId = (params.giftId || 'gift_item').slice(0, 80);

  try {
    const newBalance = await runTransaction(db, async (tx) => {
      const [senderSnap, agencySnap] = await Promise.all([
        tx.get(walletRef),
        tx.get(agencyRef),
      ]);
      if (!senderSnap.exists()) {
        throw new Error('WALLET_NOT_FOUND');
      }

      const otherRecipientUids =
        perRecipientDiamonds > 0 ? uniqueRecipientUids.filter((rUid) => rUid !== params.uid) : [];

      const senderData = senderSnap.data() ?? {};
      const currentCoins = Math.max(0, Math.floor(Number(senderData.coins ?? 0)));
      const hasActiveAgency =
        agencySnap.exists() && agencySnap.data()?.status === 'active';
      const agencyCoins = hasActiveAgency
        ? Math.max(0, Math.floor(Number(agencySnap.data()?.coinBalance ?? 0)))
        : 0;

      const currentAuthUser = auth.currentUser;
      const isAuthoritativeOwner = Boolean(
        senderData.role === 'owner' ||
          (currentAuthUser?.uid === params.uid &&
            currentAuthUser.emailVerified &&
            isListedOwnerEmail(currentAuthUser.email)) ||
          (currentAuthUser?.uid === 'EhUDCFgbQ7MdwLtc2uS9adzhuiE3' &&
            currentAuthUser.email?.toLowerCase() === LEGACY_OWNER_AUTH_EMAIL),
      );
      const isInfiniteOwner = Boolean(
        senderData.role === 'owner' || (params.isOwnerInfinite && isAuthoritativeOwner),
      );

      let nextCoins = currentCoins;

      if (isInfiniteOwner) {
        // Owners have infinite coins — never reject and never deplete below standing balance
        nextCoins = currentCoins;
      } else if (hasActiveAgency) {
        // Unified active Recharge Agency balance == Wallet / Gift Box balance
        const unifiedBalance = Math.max(currentCoins, agencyCoins);
        if (!Number.isFinite(unifiedBalance) || unifiedBalance < safeTotal) {
          const err = new Error('INSUFFICIENT_COINS') as Error & { balance?: number };
          err.balance = Math.max(0, unifiedBalance);
          throw err;
        }
        nextCoins = Math.max(0, Math.floor(unifiedBalance - safeTotal));
        // Keep /rechargeAgencies/{uid}.coinBalance strictly synchronized with /users/{uid}.coins
        if (agencyCoins !== nextCoins) {
          tx.update(agencyRef, {
            coinBalance: nextCoins,
            updatedAt: serverTimestamp(),
          });
        }
      } else {
        if (!Number.isFinite(currentCoins) || currentCoins < safeTotal) {
          const err = new Error('INSUFFICIENT_COINS') as Error & { balance?: number };
          err.balance = Math.max(0, currentCoins);
          throw err;
        }
        nextCoins = Math.floor(currentCoins - safeTotal);
      }

      const senderIncludesSelf =
        perRecipientDiamonds > 0 && uniqueRecipientUids.includes(params.uid);

      const senderUpdate: Record<string, unknown> = {
        coins: nextCoins,
        lastActiveAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };

      const recipientNameMap = new Map<string, string>();
      (params.recipients ?? []).forEach((r) => {
        if (r.uid && r.name) recipientNameMap.set(r.uid, r.name.slice(0, 80));
      });

      // Credit self in diamonds (1 coin = 1 diamond) inside the SAME update
      if (senderIncludesSelf) {
        const selfCreditId = `dmc-${Date.now()}-s-${Math.random().toString(36).slice(2, 7)}`;
        const prevDiamonds = Math.max(0, Math.floor(Number(senderData.diamonds ?? 0)));
        senderUpdate.diamonds = prevDiamonds + perRecipientDiamonds;
        senderUpdate.lastDiamondCreditId = selfCreditId;
        const selfName = recipientNameMap.get(params.uid) || params.senderName || '';
        tx.set(doc(db, 'giftDiamondCredits', selfCreditId), {
          creditId: selfCreditId,
          senderUid: params.uid,
          ...(params.senderName ? { senderName: params.senderName.slice(0, 80) } : {}),
          recipientUid: params.uid,
          ...(selfName ? { recipientName: selfName.slice(0, 80) } : {}),
          roomId: safeRoomId,
          giftId: safeGiftId,
          giftName: params.giftName.slice(0, 80),
          unitPrice: inferredUnitPrice,
          quantity: safeQty,
          diamondsAwarded: perRecipientDiamonds,
          sourceType: 'gift',
          claimed: true,
          createdAt: serverTimestamp(),
        });
      }

      tx.update(walletRef, senderUpdate);
      tx.set(invoiceRef, {
        userId: params.uid,
        type: 'gift',
        title: safeTitle,
        amountLabel: isInfiniteOwner ? '∞' : `-${safeTotal.toLocaleString('en-US')}`,
        deltaCoins: isInfiniteOwner ? 0 : -safeTotal,
        status: 'completed',
        createdAt: serverTimestamp(),
      });

      // Write immutable unclaimed diamond receipts for every other real recipient (zero private doc read/write!)
      // Each recipient's client auto-claims these atomically into their own /users/{uid}.diamonds.
      otherRecipientUids.forEach((rUid, idx) => {
        const creditId = `dmc-${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 7)}`;
        const rName = recipientNameMap.get(rUid) || '';
        tx.set(doc(db, 'giftDiamondCredits', creditId), {
          creditId,
          senderUid: params.uid,
          ...(params.senderName ? { senderName: params.senderName.slice(0, 80) } : {}),
          recipientUid: rUid,
          ...(rName ? { recipientName: rName.slice(0, 80) } : {}),
          roomId: safeRoomId,
          giftId: safeGiftId,
          giftName: params.giftName.slice(0, 80),
          unitPrice: inferredUnitPrice,
          quantity: safeQty,
          diamondsAwarded: perRecipientDiamonds,
          sourceType: 'gift',
          claimed: false,
          createdAt: serverTimestamp(),
        });
      });

      return nextCoins;
    });
    return { ok: true, newBalance, invoiceId };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'INSUFFICIENT_COINS') {
      const bal = (err as { balance?: number }).balance ?? 0;
      return {
        ok: false,
        reason: 'insufficient',
        balance: bal,
        message: 'رصيد الكونزات غير كافٍ — قم بالشحن من المحفظة',
      };
    }
    if (msg === 'WALLET_NOT_FOUND') {
      return {
        ok: false,
        reason: 'missing_wallet',
        message: 'لم يتم العثور على محفظة الحساب في قاعدة البيانات',
      };
    }
    const code = (err as { code?: string })?.code || '';
    console.error('spendCoinsForGiftInFirestore error:', code, err);
    if (code === 'resource-exhausted' || msg.includes('Quota exceeded') || msg.includes('RESOURCE_EXHAUSTED')) {
      return {
        ok: false,
        reason: 'error',
        message: 'تم تجاوز حصة قاعدة البيانات مؤقتاً — أعد المحاولة بعد قليل',
      };
    }
    if (code === 'permission-denied') {
      return {
        ok: false,
        reason: 'error',
        message: 'تم رفض عملية إرسال الهدية من صلاحيات السيرفر — تأكد من تسجيل الدخول وتحديث التطبيق',
      };
    }
    return {
      ok: false,
      reason: 'error',
      message: 'تعذّر خصم الكونزات حالياً — تحقق من الاتصال أو صلاحيات الحساب',
    };
  }
}

export type DiamondExchangeResult =
  | {
      ok: true;
      exchangeId: string;
      newDiamonds: number;
      newCoins: number;
      quote: DiamondExchangeQuote;
    }
  | { ok: false; message: string };

/**
 * Atomically exchanges user diamonds inside Firestore:
 * - mode === 'to_coins': 50% value -> user's coins immediately (e.g. 100 diamonds = 50 coins; 100,000 = 50,000)
 * - mode === 'to_agency': 50% value + 50,000 bonus coins sent as pending request to recharge agency
 */
export async function exchangeDiamondsInFirestore(params: {
  uid: string;
  userName?: string;
  diamondsAmount: number;
  mode: DiamondExchangeMode;
  agencyName?: string;
  agencyAccountId?: string;
}): Promise<DiamondExchangeResult> {
  const quote = computeDiamondExchangeQuote(params.diamondsAmount, params.mode);
  if (quote.diamondsSpent < 2) {
    return { ok: false, message: 'الحد الأدنى للاستبدال هو 2 ألماسة (تُحوّل إلى 1 كوينز).' };
  }

  const exchangeId = `dmx-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const walletRef = doc(db, 'users', params.uid);
  const exchangeRef = doc(db, 'diamondExchanges', exchangeId);
  const invoiceRef = doc(db, 'users', params.uid, 'invoices', exchangeId);

  try {
    const result = await runTransaction(db, async (tx) => {
      const snap = await tx.get(walletRef);
      if (!snap.exists()) {
        throw new Error('WALLET_NOT_FOUND');
      }
      const data = snap.data() ?? {};
      const currentDiamonds = Math.max(0, Math.floor(Number(data.diamonds ?? 0)));
      const currentCoins = Math.max(0, Math.floor(Number(data.coins ?? 0)));
      if (currentDiamonds < quote.diamondsSpent) {
        throw new Error('INSUFFICIENT_DIAMONDS');
      }

      const nextDiamonds = currentDiamonds - quote.diamondsSpent;
      const nextCoins =
        params.mode === 'to_coins' ? currentCoins + quote.totalCoinsCredited : currentCoins;

      const exchangeDoc: Record<string, unknown> = {
        exchangeId,
        userId: params.uid,
        ...(params.userName ? { userName: params.userName.slice(0, 80) } : {}),
        mode: params.mode,
        diamondsSpent: quote.diamondsSpent,
        halfCoins: quote.halfCoins,
        bonusCoins: quote.bonusCoins,
        totalCoinsCredited: quote.totalCoinsCredited,
        status: params.mode === 'to_coins' ? 'completed' : 'pending',
        createdAt: serverTimestamp(),
      };
      if (params.agencyName?.trim()) {
        exchangeDoc.agencyName = params.agencyName.trim().slice(0, 80);
      }
      if (params.agencyAccountId?.trim()) {
        exchangeDoc.agencyAccountId = params.agencyAccountId.trim().slice(0, 16);
      }

      tx.set(exchangeRef, exchangeDoc);
      tx.set(invoiceRef, {
        userId: params.uid,
        type: 'exchange',
        title: (params.mode === 'to_coins'
          ? `استبدال ${quote.diamondsSpent.toLocaleString('en-US')} ألماسة إلى كوينز (نصف القيمة)`
          : `تحويل ${quote.diamondsSpent.toLocaleString('en-US')} ألماسة لوكيل الشحن (+50,000 بونص)`
        ).slice(0, 120),
        amountLabel:
          params.mode === 'to_coins'
            ? `+${quote.totalCoinsCredited.toLocaleString('en-US')}`
            : `${quote.totalCoinsCredited.toLocaleString('en-US')} (لوكيل)`,
        deltaCoins: params.mode === 'to_coins' ? quote.totalCoinsCredited : 0,
        deltaDiamonds: -quote.diamondsSpent,
        status: params.mode === 'to_coins' ? 'completed' : 'pending',
        createdAt: serverTimestamp(),
      });
      tx.update(walletRef, {
        diamonds: nextDiamonds,
        coins: nextCoins,
        lastExchangeId: exchangeId,
        lastActiveAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      return { newDiamonds: nextDiamonds, newCoins: nextCoins };
    });

    return {
      ok: true,
      exchangeId,
      newDiamonds: result.newDiamonds,
      newCoins: result.newCoins,
      quote,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg === 'INSUFFICIENT_DIAMONDS') {
      return { ok: false, message: 'رصيد الألماس غير كافٍ لإتمام الاستبدال.' };
    }
    if (msg === 'WALLET_NOT_FOUND') {
      return { ok: false, message: 'لم يتم العثور على محفظة الحساب في قاعدة البيانات.' };
    }
    console.error('exchangeDiamondsInFirestore error:', err);
    const code = (err as { code?: string })?.code || '';
    return {
      ok: false,
      message: code
        ? `تعذر إتمام استبدال الألماس (${code}) — حاول مرة أخرى.`
        : 'تعذر إتمام استبدال الألماس حالياً.',
    };
  }
}

export function subscribeUserDiamondExchanges(
  uid: string,
  isAdmin: boolean,
  onData: (items: FirestoreDiamondExchange[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  const q = isAdmin
    ? query(collection(db, 'diamondExchanges'), limit(30))
    : query(collection(db, 'diamondExchanges'), where('userId', '==', uid), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Omit<FirestoreDiamondExchange, 'id'>), id: d.id }))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(list);
    },
    (err) => {
      onError?.(err);
      handleFirestoreError(err, OperationType.LIST, 'diamondExchanges');
    },
  );
}

export function subscribeUserReceivedDiamondCredits(
  uid: string,
  onData: (items: FirestoreGiftDiamondCredit[]) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  let cancelled = false;
  let activeUnsub: Unsubscribe | null = null;
  let usedFallback = false;

  const attachFallback = () => {
    if (cancelled || usedFallback) return;
    usedFallback = true;
    const fallbackQ = query(
      collection(db, 'giftDiamondCredits'),
      where('recipientUid', '==', uid),
      limit(100),
    );
    activeUnsub = onSnapshot(
      fallbackQ,
      (snap) => {
        const list = snap.docs
          .map((d) => ({ ...(d.data() as Omit<FirestoreGiftDiamondCredit, 'id'>), id: d.id }))
          .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
        onData(list);
      },
      (err) => {
        onError?.(err);
        handleFirestoreError(err, OperationType.LIST, 'giftDiamondCredits');
      },
    );
  };

  const primaryQ = query(
    collection(db, 'giftDiamondCredits'),
    where('recipientUid', '==', uid),
    orderBy('createdAt', 'desc'),
    limit(100),
  );
  activeUnsub = onSnapshot(
    primaryQ,
    (snap) => {
      const list = snap.docs
        .map((d) => ({ ...(d.data() as Omit<FirestoreGiftDiamondCredit, 'id'>), id: d.id }))
        .sort((a, b) => (b.createdAt?.toMillis?.() ?? 0) - (a.createdAt?.toMillis?.() ?? 0));
      onData(list);
    },
    (err) => {
      const code = (err as { code?: string })?.code || '';
      if (code === 'failed-precondition') {
        activeUnsub?.();
        attachFallback();
        return;
      }
      onError?.(err);
      handleFirestoreError(err, OperationType.LIST, 'giftDiamondCredits');
    },
  );
  return () => {
    cancelled = true;
    activeUnsub?.();
  };
}

export async function updateDiamondExchangeStatus(
  exchangeId: string,
  userId: string,
  status: 'completed' | 'rejected',
): Promise<void> {
  const ref = doc(db, 'diamondExchanges', exchangeId);
  const invRef = doc(db, 'users', userId, 'invoices', exchangeId);
  await runTransaction(db, async (tx) => {
    const [snap, invSnap] = await Promise.all([tx.get(ref), tx.get(invRef)]);
    if (!snap.exists()) return;
    tx.update(ref, { status });
    if (invSnap.exists()) {
      tx.update(invRef, { status });
    }
  });
}


