import {
  collection,
  doc,
  getDoc,
  getDocs,
  increment,
  limit,
  onSnapshot,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  where,
  type Timestamp,
  type Unsubscribe,
} from 'firebase/firestore';
import { db } from './firebase';
import type {
  AgencyProfitLogEntry,
  AgencyPurchaseRequest,
  AgencyWithdrawalRequest,
  RechargeAgencyAccount,
  RechargeAgencyAdminOverview,
  RechargeAgencyLedgerEntry,
  RechargeAgencyLevel,
  RechargeAgencyPackage,
  RechargeAgencyPublicState,
  RechargeAgencySettings,
} from '../types/rechargeAgency';
import {
  computePackageBreakdown,
  computeTargetWindowStatus,
  createDefaultPackages,
  roundUsd,
} from '../utils/rechargeAgencyMath';

export const DEFAULT_AGENCY_SETTINGS: RechargeAgencySettings = {
  timeZone: 'Asia/Riyadh',
  coinsPerUsd: 50_000,
  targetProfitPercent: 100,
  packageImmediateTargetPercent: 50,
};

interface AgencyConfigDoc {
  timeZone: string;
  coinsPerUsd: number;
  targetProfitPercent: number;
  packageImmediateTargetPercent: number;
  packages: RechargeAgencyPackage[];
  updatedByUid?: string;
  updatedAt?: Timestamp | null;
}

function tsToIso(ts: unknown): string {
  if (!ts) return new Date().toISOString();
  if (typeof ts === 'string') return ts;
  const maybeTs = ts as { toDate?: () => Date; toMillis?: () => number };
  if (typeof maybeTs.toDate === 'function') {
    return maybeTs.toDate().toISOString();
  }
  if (typeof maybeTs.toMillis === 'function') {
    return new Date(maybeTs.toMillis()).toISOString();
  }
  return new Date().toISOString();
}

function tsToMillis(ts: unknown): number {
  if (!ts) return 0;
  if (typeof ts === 'string') {
    const parsed = Date.parse(ts);
    return Number.isFinite(parsed) ? parsed : 0;
  }
  const maybeTs = ts as { toMillis?: () => number };
  if (typeof maybeTs.toMillis === 'function') return maybeTs.toMillis();
  return 0;
}

function newFsId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function mapAgencyDoc(id: string, raw: Record<string, unknown>): RechargeAgencyAccount {
  return {
    id,
    userId: String(raw.userId || id),
    ownerName: String(raw.ownerName || 'وكيل شحن'),
    agencyName: String(raw.agencyName || 'وكالة شحن'),
    level: (Number(raw.level) || 1) as RechargeAgencyLevel,
    status: raw.status === 'suspended' ? 'suspended' : 'active',
    coinBalance: Math.max(0, Math.floor(Number(raw.coinBalance || 0))),
    totalProfitsUsd: roundUsd(Number(raw.totalProfitsUsd || 0)),
    availableProfitsUsd: roundUsd(Number(raw.availableProfitsUsd || 0)),
    pendingWithdrawalsUsd: roundUsd(Number(raw.pendingWithdrawalsUsd || 0)),
    withdrawnUsd: roundUsd(Number(raw.withdrawnUsd || 0)),
    totalPackagesPurchased: Math.max(0, Math.floor(Number(raw.totalPackagesPurchased || 0))),
    totalCoinsSold: Math.max(0, Math.floor(Number(raw.totalCoinsSold || 0))),
    totalTargetCoinsReceived: Math.max(0, Math.floor(Number(raw.totalTargetCoinsReceived || 0))),
    createdAt: tsToIso(raw.createdAt),
    updatedAt: tsToIso(raw.updatedAt),
  };
}

function mapLedgerDoc(id: string, raw: Record<string, unknown>): RechargeAgencyLedgerEntry {
  return {
    id,
    requestId: String(raw.requestId || id),
    agencyId: String(raw.agencyId || ''),
    agencyName: String(raw.agencyName || ''),
    type: (raw.type as RechargeAgencyLedgerEntry['type']) || 'sale',
    status: (raw.status as RechargeAgencyLedgerEntry['status']) || 'completed',
    senderName: String(raw.senderName || ''),
    senderId: String(raw.senderId || raw.senderUid || ''),
    recipientName: String(raw.recipientName || ''),
    recipientId: String(raw.recipientId || raw.recipientUid || ''),
    coinsAmount: Math.max(0, Math.floor(Number(raw.coinsAmount || 0))),
    usdAmount: roundUsd(Number(raw.usdAmount || 0)),
    ...(raw.packageLevel ? { packageLevel: Number(raw.packageLevel) as RechargeAgencyLevel } : {}),
    ...(typeof raw.baseCoins === 'number' ? { baseCoins: raw.baseCoins } : {}),
    ...(typeof raw.bonusCoins === 'number' ? { bonusCoins: raw.bonusCoins } : {}),
    note: String(raw.note || ''),
    timestamp: tsToIso(raw.createdAt),
  };
}

function mapPurchaseRequestDoc(id: string, raw: Record<string, unknown>): AgencyPurchaseRequest {
  return {
    id,
    requestId: String(raw.requestId || id),
    userId: String(raw.userId || ''),
    ownerName: String(raw.ownerName || ''),
    agencyName: String(raw.agencyName || ''),
    level: (Number(raw.level) || 1) as RechargeAgencyLevel,
    priceUsd: roundUsd(Number(raw.priceUsd || 0)),
    expectedBaseCoins: Math.floor(Number(raw.expectedBaseCoins || 0)),
    expectedBonusCoins: Math.floor(Number(raw.expectedBonusCoins || 0)),
    expectedTotalCoins: Math.floor(Number(raw.expectedTotalCoins || 0)),
    status: (raw.status as AgencyPurchaseRequest['status']) || 'pending',
    requestedAt: tsToIso(raw.createdAt),
    ...(raw.status !== 'pending' ? { reviewedAt: tsToIso(raw.updatedAt) } : {}),
    ...(raw.reviewNote ? { reviewNote: String(raw.reviewNote) } : {}),
  };
}

function mapWithdrawalDoc(id: string, raw: Record<string, unknown>): AgencyWithdrawalRequest {
  return {
    id,
    requestId: String(raw.requestId || id),
    agencyId: String(raw.agencyId || ''),
    agencyName: String(raw.agencyName || ''),
    amountUsd: roundUsd(Number(raw.amountUsd || 0)),
    method: String(raw.method || ''),
    destination: String(raw.destination || ''),
    status: (raw.status as AgencyWithdrawalRequest['status']) || 'pending',
    requestedAt: tsToIso(raw.createdAt),
    ...(raw.status !== 'pending' ? { reviewedAt: tsToIso(raw.updatedAt) } : {}),
    ...(raw.reviewNote ? { reviewNote: String(raw.reviewNote) } : {}),
  };
}

function deriveProfitLogsFromLedger(ledger: RechargeAgencyLedgerEntry[]): AgencyProfitLogEntry[] {
  return ledger
    .filter((l) => l.type === 'profit_credit' || l.type === 'target_receive')
    .map((l) => ({
      id: l.id,
      requestId: l.requestId,
      agencyId: l.agencyId,
      source: l.type === 'profit_credit' ? 'package_immediate_50' : 'target_receive',
      sourceLabel: l.note || (l.type === 'profit_credit' ? 'ربح فوري 50% من الباقة' : 'ربح استلام التارجت'),
      coinsReference: l.coinsAmount,
      usdAmount: l.usdAmount,
      percentageApplied: l.type === 'profit_credit' ? 50 : 100,
      senderName: l.senderName,
      senderId: l.senderId,
      timestamp: l.timestamp,
    }));
}

export async function loadAgencyConfigFromFirestore(): Promise<{
  settings: RechargeAgencySettings;
  packages: RechargeAgencyPackage[];
}> {
  try {
    const snap = await getDoc(doc(db, 'appConfig', 'rechargeAgency'));
    if (snap.exists()) {
      const data = snap.data() as Partial<AgencyConfigDoc>;
      const settings: RechargeAgencySettings = {
        timeZone: data.timeZone || DEFAULT_AGENCY_SETTINGS.timeZone,
        coinsPerUsd: Number(data.coinsPerUsd) || DEFAULT_AGENCY_SETTINGS.coinsPerUsd,
        targetProfitPercent:
          typeof data.targetProfitPercent === 'number'
            ? data.targetProfitPercent
            : DEFAULT_AGENCY_SETTINGS.targetProfitPercent,
        packageImmediateTargetPercent:
          typeof data.packageImmediateTargetPercent === 'number'
            ? data.packageImmediateTargetPercent
            : DEFAULT_AGENCY_SETTINGS.packageImmediateTargetPercent,
      };
      const packages =
        Array.isArray(data.packages) && data.packages.length === 7
          ? data.packages
          : createDefaultPackages();
      return { settings, packages };
    }
  } catch {
    // Fall back to official defaults
  }
  return {
    settings: { ...DEFAULT_AGENCY_SETTINGS },
    packages: createDefaultPackages(),
  };
}

/**
 * Resolves ANY user identifier (6-8 digit numeric Account ID like "50910963" OR Firebase UID)
 * into the user's real Firebase Auth UID, numeric accountId, and displayName.
 */
export async function resolveUserTargetInFirestore(rawInput: string): Promise<{
  uid: string;
  accountId: string;
  displayName: string;
}> {
  const clean = rawInput.trim();
  if (!clean) {
    throw new Error('يرجى إدخال آيدي المستخدم (ID) بشكل صحيح.');
  }

  // 1. Numeric 6-8 digit accountId lookup via /accountIds/{id}
  if (/^[0-9]{6,8}$/.test(clean)) {
    const resSnap = await getDoc(doc(db, 'accountIds', clean));
    if (resSnap.exists()) {
      const uid = String(resSnap.data()?.uid || '');
      if (uid) {
        const pubSnap = await getDoc(doc(db, 'publicProfiles', uid)).catch(() => null);
        const pubData = pubSnap?.exists() ? pubSnap.data() : null;
        return {
          uid,
          accountId: clean,
          displayName: String(pubData?.displayName || `مستخدم ${clean}`),
        };
      }
    }
    // Fallback query on publicProfiles by accountId
    const q = query(collection(db, 'publicProfiles'), where('accountId', '==', clean), limit(1));
    const qSnap = await getDocs(q);
    if (!qSnap.empty) {
      const d = qSnap.docs[0];
      const data = d.data();
      return {
        uid: d.id,
        accountId: clean,
        displayName: String(data?.displayName || `مستخدم ${clean}`),
      };
    }
    throw new Error(`لم يتم العثور على حساب مسجّل بالمعرّف (${clean}). تأكد من الرقم وحاول مرة أخرى.`);
  }

  // 2. Direct Firebase UID lookup via /publicProfiles/{uid}
  if (/^[a-zA-Z0-9_-]{6,128}$/.test(clean)) {
    const pubSnap = await getDoc(doc(db, 'publicProfiles', clean));
    if (pubSnap.exists()) {
      const data = pubSnap.data();
      return {
        uid: clean,
        accountId: String(data?.accountId || ''),
        displayName: String(data?.displayName || 'مستخدم لمتنا'),
      };
    }
  }

  throw new Error(`لم يتم العثور على مستخدم مطابق للمعرّف (${clean}).`);
}

// ============================================================================
// REAL-TIME AGENCY SUBSCRIPTIONS (USER & ADMIN)
// ============================================================================

export function subscribeMyRechargeAgencyDoc(
  uid: string,
  onAgency: (agency: RechargeAgencyAccount | null) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'rechargeAgencies', uid),
    (snap) => {
      onAgency(snap.exists() ? mapAgencyDoc(snap.id, snap.data() as Record<string, unknown>) : null);
    },
    () => {
      onAgency(null);
    },
  );
}

/**
 * Permanently ensures an active Level 7 Recharge Agency document exists in Firestore
 * for official owner accounts (ahmeddjedili7@gmail.com & ahmeddjedili07@gmail.com)
 * so it NEVER disappears or asks the owner to submit an activation request.
 */
export async function ensureOwnerRechargeAgencyInFirestore(params: {
  uid: string;
  accountId?: string;
  ownerName: string;
}): Promise<RechargeAgencyAccount | null> {
  const agencyRef = doc(db, 'rechargeAgencies', params.uid);
  const safeOwnerName = (params.ownerName?.trim() || 'مالك المنصة').slice(0, 80);
  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(agencyRef);
      if (snap.exists()) {
        const d = snap.data() as Record<string, unknown>;
        if (d.status !== 'active') {
          tx.update(agencyRef, {
            status: 'active',
            updatedAt: serverTimestamp(),
          });
        }
        return;
      }
      const docPayload: Record<string, unknown> = {
        id: params.uid,
        userId: params.uid,
        ownerName: safeOwnerName,
        agencyName: 'وكالة المالك الرسمية',
        level: 7,
        status: 'active',
        coinBalance: 999_999_999,
        totalProfitsUsd: 0,
        availableProfitsUsd: 0,
        pendingWithdrawalsUsd: 0,
        withdrawnUsd: 0,
        totalPackagesPurchased: 1,
        totalCoinsSold: 0,
        totalTargetCoinsReceived: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (params.accountId && /^[0-9]{6,8}$/.test(params.accountId)) {
        docPayload.accountId = params.accountId;
      }
      tx.set(agencyRef, docPayload);
    });
    const finalSnap = await getDoc(agencyRef);
    return finalSnap.exists()
      ? mapAgencyDoc(finalSnap.id, finalSnap.data() as Record<string, unknown>)
      : null;
  } catch (err) {
    console.error('ensureOwnerRechargeAgencyInFirestore failed:', err);
    return null;
  }
}

export function subscribeUserAgencyState(
  uid: string,
  onState: (state: RechargeAgencyPublicState) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  let settings = { ...DEFAULT_AGENCY_SETTINGS };
  let packages = createDefaultPackages();
  let agency: RechargeAgencyAccount | null = null;
  let agencyLoaded = false;
  let ledger: RechargeAgencyLedgerEntry[] = [];
  let withdrawals: AgencyWithdrawalRequest[] = [];
  let requests: AgencyPurchaseRequest[] = [];

  const emit = () => {
    // Never flash "no agency" before the primary rechargeAgencies/{uid} doc resolves
    if (!agencyLoaded) return;
    const windowStatus = computeTargetWindowStatus(new Date(), settings.timeZone);
    onState({
      windowStatus,
      settings,
      packages,
      agency,
      ledger,
      profitLogs: deriveProfitLogsFromLedger(ledger),
      withdrawals,
      pendingPurchaseRequests: requests.filter((r) => r.status === 'pending'),
    });
  };

  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'appConfig', 'rechargeAgency'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<AgencyConfigDoc>;
          settings = {
            timeZone: data.timeZone || DEFAULT_AGENCY_SETTINGS.timeZone,
            coinsPerUsd: Number(data.coinsPerUsd) || DEFAULT_AGENCY_SETTINGS.coinsPerUsd,
            targetProfitPercent:
              typeof data.targetProfitPercent === 'number'
                ? data.targetProfitPercent
                : DEFAULT_AGENCY_SETTINGS.targetProfitPercent,
            packageImmediateTargetPercent:
              typeof data.packageImmediateTargetPercent === 'number'
                ? data.packageImmediateTargetPercent
                : DEFAULT_AGENCY_SETTINGS.packageImmediateTargetPercent,
          };
          if (Array.isArray(data.packages) && data.packages.length === 7) {
            packages = data.packages;
          }
        }
        emit();
      },
      () => emit(),
    ),
  );

  unsubs.push(
    onSnapshot(
      doc(db, 'rechargeAgencies', uid),
      (snap) => {
        agencyLoaded = true;
        agency = snap.exists() ? mapAgencyDoc(snap.id, snap.data() as Record<string, unknown>) : null;
        emit();
      },
      (err) => {
        agencyLoaded = true;
        onError?.(err instanceof Error ? err : new Error(String(err)));
      },
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'rechargeAgencyLedger'), where('agencyId', '==', uid), limit(80)),
      (snap) => {
        ledger = snap.docs
          .map((d) => ({
            entry: mapLedgerDoc(d.id, d.data() as Record<string, unknown>),
            ms: tsToMillis(d.data()?.createdAt),
          }))
          .sort((a, b) => b.ms - a.ms)
          .map((x) => x.entry);
        emit();
      },
      () => {},
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'rechargeAgencyWithdrawals'), where('agencyId', '==', uid), limit(40)),
      (snap) => {
        withdrawals = snap.docs
          .map((d) => ({
            item: mapWithdrawalDoc(d.id, d.data() as Record<string, unknown>),
            ms: tsToMillis(d.data()?.createdAt),
          }))
          .sort((a, b) => b.ms - a.ms)
          .map((x) => x.item);
        emit();
      },
      () => {},
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'rechargeAgencyRequests'), where('userId', '==', uid), limit(30)),
      (snap) => {
        requests = snap.docs
          .map((d) => ({
            item: mapPurchaseRequestDoc(d.id, d.data() as Record<string, unknown>),
            ms: tsToMillis(d.data()?.createdAt),
          }))
          .sort((a, b) => b.ms - a.ms)
          .map((x) => x.item);
        emit();
      },
      () => {},
    ),
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

export function subscribeAdminAgencyOverview(
  onOverview: (overview: RechargeAgencyAdminOverview) => void,
  onError?: (err: Error) => void,
): Unsubscribe {
  let settings = { ...DEFAULT_AGENCY_SETTINGS };
  let packages = createDefaultPackages();
  let agencies: RechargeAgencyAccount[] = [];
  let ledger: RechargeAgencyLedgerEntry[] = [];
  let withdrawals: AgencyWithdrawalRequest[] = [];
  let purchaseRequests: AgencyPurchaseRequest[] = [];

  const emit = () => {
    const windowStatus = computeTargetWindowStatus(new Date(), settings.timeZone);
    onOverview({
      windowStatus,
      settings,
      packages,
      agencies,
      ledger,
      profitLogs: deriveProfitLogsFromLedger(ledger),
      withdrawals,
      purchaseRequests,
    });
  };

  const unsubs: Unsubscribe[] = [];

  unsubs.push(
    onSnapshot(
      doc(db, 'appConfig', 'rechargeAgency'),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() as Partial<AgencyConfigDoc>;
          settings = {
            timeZone: data.timeZone || DEFAULT_AGENCY_SETTINGS.timeZone,
            coinsPerUsd: Number(data.coinsPerUsd) || DEFAULT_AGENCY_SETTINGS.coinsPerUsd,
            targetProfitPercent:
              typeof data.targetProfitPercent === 'number'
                ? data.targetProfitPercent
                : DEFAULT_AGENCY_SETTINGS.targetProfitPercent,
            packageImmediateTargetPercent:
              typeof data.packageImmediateTargetPercent === 'number'
                ? data.packageImmediateTargetPercent
                : DEFAULT_AGENCY_SETTINGS.packageImmediateTargetPercent,
          };
          if (Array.isArray(data.packages) && data.packages.length === 7) {
            packages = data.packages;
          }
        }
        emit();
      },
      () => emit(),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'rechargeAgencies'), limit(100)),
      (snap) => {
        agencies = snap.docs
          .map((d) => ({
            item: mapAgencyDoc(d.id, d.data() as Record<string, unknown>),
            ms: tsToMillis(d.data()?.createdAt),
          }))
          .sort((a, b) => b.ms - a.ms)
          .map((x) => x.item);
        emit();
      },
      (err) => onError?.(err instanceof Error ? err : new Error(String(err))),
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'rechargeAgencyLedger'), limit(150)),
      (snap) => {
        ledger = snap.docs
          .map((d) => ({
            item: mapLedgerDoc(d.id, d.data() as Record<string, unknown>),
            ms: tsToMillis(d.data()?.createdAt),
          }))
          .sort((a, b) => b.ms - a.ms)
          .map((x) => x.item);
        emit();
      },
      () => {},
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'rechargeAgencyWithdrawals'), limit(100)),
      (snap) => {
        withdrawals = snap.docs
          .map((d) => ({
            item: mapWithdrawalDoc(d.id, d.data() as Record<string, unknown>),
            ms: tsToMillis(d.data()?.createdAt),
          }))
          .sort((a, b) => b.ms - a.ms)
          .map((x) => x.item);
        emit();
      },
      () => {},
    ),
  );

  unsubs.push(
    onSnapshot(
      query(collection(db, 'rechargeAgencyRequests'), limit(100)),
      (snap) => {
        purchaseRequests = snap.docs
          .map((d) => ({
            item: mapPurchaseRequestDoc(d.id, d.data() as Record<string, unknown>),
            ms: tsToMillis(d.data()?.createdAt),
          }))
          .sort((a, b) => b.ms - a.ms)
          .map((x) => x.item);
        emit();
      },
      () => {},
    ),
  );

  return () => {
    unsubs.forEach((u) => u());
  };
}

// ============================================================================
// AGENCY OWNER OPERATIONS (ALL REAL & ATOMIC IN FIRESTORE)
// ============================================================================

export async function requestAgencyActivationInFirestore(params: {
  requestId: string;
  userId: string;
  accountId?: string;
  ownerName: string;
  agencyName: string;
  level: RechargeAgencyLevel;
}): Promise<{ ok: true; message: string }> {
  const { packages } = await loadAgencyConfigFromFirestore();
  const pkg = packages.find((p) => p.level === params.level) ?? createDefaultPackages()[0];
  const reqId = newFsId('agreq');
  const safeOwner = params.ownerName.trim().slice(0, 80) || 'وكيل شحن';
  const safeAgency = params.agencyName.trim().slice(0, 80);
  if (safeAgency.length < 2) {
    throw new Error('يرجى إدخال اسم وكالة شحن صالح.');
  }

  const payload: Record<string, unknown> = {
    id: reqId,
    requestId: params.requestId.slice(0, 128),
    userId: params.userId,
    ownerName: safeOwner,
    agencyName: safeAgency,
    level: pkg.level,
    priceUsd: pkg.priceUsd,
    expectedBaseCoins: pkg.baseCoins,
    expectedBonusCoins: pkg.bonusCoinsAfterBoost,
    expectedTotalCoins: pkg.totalCoins,
    status: 'pending',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (params.accountId && /^[0-9]{6,8}$/.test(params.accountId)) {
    payload.accountId = params.accountId;
  }

  await setDoc(doc(db, 'rechargeAgencyRequests', reqId), payload);
  return {
    ok: true,
    message: `تم إرسال طلب تفعيل وكالة «${safeAgency}» (Level ${pkg.level}) للإدارة بنجاح.`,
  };
}

/**
 * REAL INSTANT ATOMIC COIN TRANSFER FROM AGENCY TO ANY USER ID (6-8 digit numeric ID or UID).
 * Works 24/7 — deducts from /rechargeAgencies/{agencyOwnerUid}.coinBalance AND credits
 * directly onto /users/{recipientUid}.coins + writes receipt invoice + permanent ledger entry.
 */
export async function sellAgencyCoinsInFirestore(params: {
  requestId: string;
  agencyOwnerUid: string;
  recipientInput: string;
  recipientName?: string;
  coinsAmount: number;
  note?: string;
  isOwnerInfinite?: boolean;
}): Promise<{
  ok: true;
  message: string;
  recipientUid: string;
  recipientAccountId: string;
  recipientName: string;
  coinsAmount: number;
}> {
  const safeCoins = Math.floor(Number(params.coinsAmount));
  if (!Number.isFinite(safeCoins) || safeCoins <= 0 || safeCoins > 10_000_000_000) {
    throw new Error('يرجى إدخال عدد كوينز صحيح وموجب.');
  }

  // 1. Resolve numeric Account ID (e.g. 50910963) or UID -> real Firebase UID
  const target = await resolveUserTargetInFirestore(params.recipientInput);
  const resolvedRecipientName =
    (params.recipientName?.trim() || target.displayName || `مستخدم ${target.accountId || target.uid.slice(0, 6)}`).slice(0, 80);
  const safeNote = (params.note?.trim() || `شحن فوري إلى ${resolvedRecipientName}`).slice(0, 240);

  // If non-owner agent charges their own ID, their agency balance is already unified with their wallet!
  if (!params.isOwnerInfinite && target.uid === params.agencyOwnerUid) {
    return {
      ok: true,
      message: 'رصيد وكالتك متزامن بالفعل 100% مع محفظتك وصندوق الهدايا — يمكنك الإرسال مباشرة!',
      recipientUid: target.uid,
      recipientAccountId: target.accountId,
      recipientName: resolvedRecipientName,
      coinsAmount: 0,
    };
  }

  const entryId = newFsId('agsale');
  const agencyRef = doc(db, 'rechargeAgencies', params.agencyOwnerUid);
  const senderWalletRef = doc(db, 'users', params.agencyOwnerUid);
  const ledgerRef = doc(db, 'rechargeAgencyLedger', entryId);
  const recipientWalletRef = doc(db, 'users', target.uid);
  const recipientAgencyRef = doc(db, 'rechargeAgencies', target.uid);
  const recipientInvoiceRef = doc(db, 'users', target.uid, 'invoices', entryId);

  const { settings } = await loadAgencyConfigFromFirestore();
  const usdEstimate = roundUsd(safeCoins / Math.max(1, settings.coinsPerUsd));

  await runTransaction(db, async (tx) => {
    const [agencySnap, senderWalletSnap, recipientAgencySnap] = await Promise.all([
      tx.get(agencyRef),
      tx.get(senderWalletRef),
      params.isOwnerInfinite && target.uid !== params.agencyOwnerUid
        ? tx.get(recipientAgencyRef)
        : Promise.resolve(null),
    ]);
    if (!agencySnap.exists()) {
      throw new Error('لم يتم تفعيل وكالة شحن لحسابك بعد.');
    }
    const agencyData = agencySnap.data() as Record<string, unknown>;
    if (agencyData.status !== 'active') {
      throw new Error('وكالة الشحن موقوفة حالياً — يرجى التواصل مع الإدارة.');
    }
    const currentAgencyCoins = Math.max(0, Math.floor(Number(agencyData.coinBalance || 0)));
    const isInfinite = Boolean(params.isOwnerInfinite);
    if (!isInfinite && currentAgencyCoins < safeCoins) {
      throw new Error(
        `رصيد الوكالة غير كافٍ. المتاح حالياً: ${currentAgencyCoins.toLocaleString('en-US')} كوينز.`,
      );
    }

    const agencyName = String(agencyData.agencyName || 'وكالة الشحن').slice(0, 80);
    const ownerName = String(agencyData.ownerName || 'الوكيل').slice(0, 80);
    const prevSold = Math.max(0, Math.floor(Number(agencyData.totalCoinsSold || 0)));
    const nextAgencyBalance = isInfinite
      ? currentAgencyCoins
      : Math.max(0, currentAgencyCoins - safeCoins);

    // 1. Write immutable ledger proof doc (verified by Firestore rules via existsAfter/getAfter)
    tx.set(ledgerRef, {
      id: entryId,
      requestId: params.requestId.slice(0, 128),
      agencyId: params.agencyOwnerUid,
      agencyName,
      type: 'sale',
      status: 'completed',
      senderUid: params.agencyOwnerUid,
      senderName: ownerName,
      senderId: String(agencyData.accountId || params.agencyOwnerUid).slice(0, 128),
      recipientUid: target.uid,
      recipientName: resolvedRecipientName,
      recipientId: (target.accountId || target.uid).slice(0, 128),
      coinsAmount: safeCoins,
      usdAmount: usdEstimate,
      note: safeNote,
      createdAt: serverTimestamp(),
    });

    // 2. Update agency stock (owner infinite agency never depletes; regular agency deducts exact amount)
    tx.update(agencyRef, {
      coinBalance: nextAgencyBalance,
      totalCoinsSold: prevSold + safeCoins,
      updatedAt: serverTimestamp(),
    });

    // 2b. For non-owner agency selling to another user, keep agent's personal wallet synced 1:1 with agency balance
    if (!isInfinite && target.uid !== params.agencyOwnerUid && senderWalletSnap.exists()) {
      const senderWalletCoins = Math.max(0, Math.floor(Number(senderWalletSnap.data()?.coins || 0)));
      if (senderWalletCoins !== nextAgencyBalance && nextAgencyBalance < senderWalletCoins) {
        tx.update(senderWalletRef, {
          coins: nextAgencyBalance,
          updatedAt: serverTimestamp(),
        });
      }
    }

    // 3. Credit exact amount directly onto recipient's real Firestore wallet
    if (target.uid !== params.agencyOwnerUid || !isInfinite) {
      tx.update(recipientWalletRef, {
        coins: increment(safeCoins),
        lastAgencyCreditId: entryId,
        updatedAt: serverTimestamp(),
      });
    }

    // 3b. If owner charges another active agent, also keep recipient's agency balance synced
    if (
      isInfinite &&
      recipientAgencySnap &&
      recipientAgencySnap.exists() &&
      recipientAgencySnap.data()?.status === 'active'
    ) {
      tx.update(recipientAgencyRef, {
        coinBalance: Math.max(0, Math.floor(Number(recipientAgencySnap.data()?.coinBalance || 0))) + safeCoins,
        updatedAt: serverTimestamp(),
      });
    }

    // 4. Write permanent receipt invoice inside recipient's wallet
    tx.set(recipientInvoiceRef, {
      userId: target.uid,
      type: 'recharge',
      title: `شحن فوري من وكالة ${agencyName}`.slice(0, 120),
      amountLabel: `+${safeCoins.toLocaleString('en-US')}`,
      deltaCoins: safeCoins,
      status: 'completed',
      createdAt: serverTimestamp(),
    });
  });

  return {
    ok: true,
    message: `تم شحن ${safeCoins.toLocaleString('en-US')} كوينز إلى ${resolvedRecipientName} (${target.accountId || target.uid.slice(0, 8)}) فوراً!`,
    recipientUid: target.uid,
    recipientAccountId: target.accountId,
    recipientName: resolvedRecipientName,
    coinsAmount: safeCoins,
  };
}

export async function receiveAgencyTargetInFirestore(params: {
  requestId: string;
  agencyOwnerUid: string;
  senderId: string;
  senderName: string;
  coinsAmount: number;
  note?: string;
}): Promise<{ ok: true; message: string }> {
  const safeCoins = Math.floor(Number(params.coinsAmount));
  if (!Number.isFinite(safeCoins) || safeCoins <= 0 || safeCoins > 10_000_000_000) {
    throw new Error('يرجى إدخال قيمة كوينز التارجت بشكل صحيح.');
  }
  const safeSenderId = params.senderId.trim().slice(0, 128);
  const safeSenderName = (params.senderName.trim() || 'عميل').slice(0, 80);
  if (!safeSenderId) {
    throw new Error('يرجى إدخال معرّف المرسل.');
  }

  const { settings } = await loadAgencyConfigFromFirestore();
  const usdValue = roundUsd((safeCoins / Math.max(1, settings.coinsPerUsd)) * (settings.targetProfitPercent / 100));
  const entryId = newFsId('agtgt');
  const agencyRef = doc(db, 'rechargeAgencies', params.agencyOwnerUid);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(agencyRef);
    if (!snap.exists()) throw new Error('لا توجد وكالة شحن مفعلة لهذا الحساب.');
    const data = snap.data() as Record<string, unknown>;
    if (data.status !== 'active') throw new Error('وكالة الشحن موقوفة حالياً.');

    const agencyName = String(data.agencyName || 'وكالة الشحن').slice(0, 80);
    const ownerName = String(data.ownerName || 'الوكيل').slice(0, 80);

    tx.set(doc(db, 'rechargeAgencyLedger', entryId), {
      id: entryId,
      requestId: params.requestId.slice(0, 128),
      agencyId: params.agencyOwnerUid,
      agencyName,
      type: 'target_receive',
      status: 'completed',
      senderUid: params.agencyOwnerUid,
      senderName: safeSenderName,
      senderId: safeSenderId,
      recipientName: ownerName,
      recipientId: String(data.accountId || params.agencyOwnerUid).slice(0, 128),
      coinsAmount: safeCoins,
      usdAmount: usdValue,
      note: (params.note?.trim() || `استلام تارجت من ${safeSenderName}`).slice(0, 240),
      createdAt: serverTimestamp(),
    });

    tx.update(agencyRef, {
      coinBalance: Math.floor(Number(data.coinBalance || 0)) + safeCoins,
      totalTargetCoinsReceived: Math.floor(Number(data.totalTargetCoinsReceived || 0)) + safeCoins,
      totalProfitsUsd: roundUsd(Number(data.totalProfitsUsd || 0) + usdValue),
      availableProfitsUsd: roundUsd(Number(data.availableProfitsUsd || 0) + usdValue),
      updatedAt: serverTimestamp(),
    });
  });

  return {
    ok: true,
    message: `تم تسجيل استلام ${safeCoins.toLocaleString('en-US')} كوينز تارجت وإضافة $${usdValue.toFixed(2)} إلى أرباح الوكالة.`,
  };
}

export async function requestAgencyWithdrawalInFirestore(params: {
  requestId: string;
  agencyOwnerUid: string;
  amountUsd: number;
  method: string;
  destination: string;
}): Promise<{ ok: true; message: string }> {
  const safeUsd = roundUsd(Number(params.amountUsd));
  if (!Number.isFinite(safeUsd) || safeUsd <= 0 || safeUsd > 10_000_000) {
    throw new Error('يرجى إدخال مبلغ سحب صالح بالدولار.');
  }
  const safeMethod = params.method.trim().slice(0, 60);
  const safeDest = params.destination.trim().slice(0, 120);
  if (!safeMethod || !safeDest) {
    throw new Error('يرجى إدخال وسيلة الدفع وبيانات الوجهة.');
  }

  const wdId = newFsId('agwd');
  const ledgerId = newFsId('agwdl');
  const agencyRef = doc(db, 'rechargeAgencies', params.agencyOwnerUid);

  await runTransaction(db, async (tx) => {
    const snap = await tx.get(agencyRef);
    if (!snap.exists()) throw new Error('لا توجد وكالة شحن مفعلة لهذا الحساب.');
    const data = snap.data() as Record<string, unknown>;
    if (data.status !== 'active') throw new Error('وكالة الشحن موقوفة حالياً.');

    const available = roundUsd(Number(data.availableProfitsUsd || 0));
    if (available < safeUsd) {
      throw new Error(`الأرباح المتاحة غير كافية للسحب ($${available.toFixed(2)}).`);
    }

    const agencyName = String(data.agencyName || 'وكالة الشحن').slice(0, 80);
    const ownerName = String(data.ownerName || 'الوكيل').slice(0, 80);

    tx.set(doc(db, 'rechargeAgencyWithdrawals', wdId), {
      id: wdId,
      requestId: params.requestId.slice(0, 128),
      agencyId: params.agencyOwnerUid,
      agencyName,
      amountUsd: safeUsd,
      method: safeMethod,
      destination: safeDest,
      status: 'pending',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    tx.set(doc(db, 'rechargeAgencyLedger', ledgerId), {
      id: ledgerId,
      requestId: params.requestId.slice(0, 128),
      agencyId: params.agencyOwnerUid,
      agencyName,
      type: 'withdrawal_request',
      status: 'pending',
      senderUid: params.agencyOwnerUid,
      senderName: ownerName,
      senderId: String(data.accountId || params.agencyOwnerUid).slice(0, 128),
      recipientName: safeMethod,
      recipientId: safeDest,
      coinsAmount: 0,
      usdAmount: safeUsd,
      note: `طلب سحب أرباح $${safeUsd.toFixed(2)} عبر ${safeMethod}`.slice(0, 240),
      createdAt: serverTimestamp(),
    });

    tx.update(agencyRef, {
      availableProfitsUsd: roundUsd(available - safeUsd),
      pendingWithdrawalsUsd: roundUsd(Number(data.pendingWithdrawalsUsd || 0) + safeUsd),
      updatedAt: serverTimestamp(),
    });
  });

  return {
    ok: true,
    message: `تم إرسال طلب سحب أرباح بقيمة $${safeUsd.toFixed(2)} بنجاح.`,
  };
}

// ============================================================================
// OWNER / ADMIN OPERATIONS (DIRECTLY AUTHENTICATED BY FIREBASE OWNER EMAIL)
// ============================================================================

export async function adminCreateAgencyInFirestore(params: {
  adminUid: string;
  requestId: string;
  userIdInput: string;
  ownerName?: string;
  agencyName: string;
  level: RechargeAgencyLevel;
  confirmInitialPackage: boolean;
}): Promise<{ ok: true; message: string }> {
  const target = await resolveUserTargetInFirestore(params.userIdInput);
  const { settings, packages } = await loadAgencyConfigFromFirestore();
  const pkg = packages.find((p) => p.level === params.level) ?? createDefaultPackages()[0];
  const safeAgencyName = params.agencyName.trim().slice(0, 80);
  if (safeAgencyName.length < 2) {
    throw new Error('يرجى إدخال اسم الوكالة.');
  }
  const safeOwnerName = (params.ownerName?.trim() || target.displayName || 'وكيل شحن').slice(0, 80);

  const agencyRef = doc(db, 'rechargeAgencies', target.uid);
  const pkgLedgerId = newFsId('agpkg');
  const profitLedgerId = newFsId('agprf');

  const initialCoins = params.confirmInitialPackage ? pkg.totalCoins : 0;
  const immediateProfitUsd = params.confirmInitialPackage
    ? roundUsd(pkg.priceUsd * (settings.packageImmediateTargetPercent / 100))
    : 0;

  const userWalletRef = doc(db, 'users', target.uid);
  await runTransaction(db, async (tx) => {
    const [existing, walletSnap] = await Promise.all([
      tx.get(agencyRef),
      tx.get(userWalletRef),
    ]);
    let nextAgencyBalance = initialCoins;
    if (existing.exists()) {
      // Update / reactivate existing agency & grant package if checked
      const d = existing.data() as Record<string, unknown>;
      nextAgencyBalance = Math.floor(Number(d.coinBalance || 0)) + initialCoins;
      tx.update(agencyRef, {
        ownerName: safeOwnerName,
        agencyName: safeAgencyName,
        ...(target.accountId ? { accountId: target.accountId } : {}),
        level: pkg.level,
        status: 'active',
        coinBalance: nextAgencyBalance,
        totalProfitsUsd: roundUsd(Number(d.totalProfitsUsd || 0) + immediateProfitUsd),
        availableProfitsUsd: roundUsd(Number(d.availableProfitsUsd || 0) + immediateProfitUsd),
        totalPackagesPurchased:
          Math.floor(Number(d.totalPackagesPurchased || 0)) + (params.confirmInitialPackage ? 1 : 0),
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingWalletCoins = walletSnap.exists()
        ? Math.max(0, Math.floor(Number(walletSnap.data()?.coins || 0)))
        : 0;
      nextAgencyBalance = existingWalletCoins + initialCoins;
      const docPayload: Record<string, unknown> = {
        id: target.uid,
        userId: target.uid,
        ownerName: safeOwnerName,
        agencyName: safeAgencyName,
        level: pkg.level,
        status: 'active',
        coinBalance: nextAgencyBalance,
        totalProfitsUsd: immediateProfitUsd,
        availableProfitsUsd: immediateProfitUsd,
        pendingWithdrawalsUsd: 0,
        withdrawnUsd: 0,
        totalPackagesPurchased: params.confirmInitialPackage ? 1 : 0,
        totalCoinsSold: 0,
        totalTargetCoinsReceived: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (target.accountId && /^[0-9]{6,8}$/.test(target.accountId)) {
        docPayload.accountId = target.accountId;
      }
      tx.set(agencyRef, docPayload);
    }

    // Keep user's real Wallet & Gift Box synced 1:1 with agency coinBalance
    if (walletSnap.exists()) {
      tx.update(userWalletRef, {
        coins: nextAgencyBalance,
        updatedAt: serverTimestamp(),
      });
    }

    if (params.confirmInitialPackage) {
      tx.set(doc(db, 'rechargeAgencyLedger', pkgLedgerId), {
        id: pkgLedgerId,
        requestId: params.requestId.slice(0, 128),
        agencyId: target.uid,
        agencyName: safeAgencyName,
        type: 'package_purchase',
        status: 'completed',
        senderUid: params.adminUid,
        senderName: 'إدارة المنصة',
        senderId: 'ADMIN',
        recipientUid: target.uid,
        recipientName: safeOwnerName,
        recipientId: (target.accountId || target.uid).slice(0, 128),
        coinsAmount: pkg.totalCoins,
        usdAmount: pkg.priceUsd,
        packageLevel: pkg.level,
        baseCoins: pkg.baseCoins,
        bonusCoins: pkg.bonusCoinsAfterBoost,
        note: `تفعيل وكالة وباقة التأسيس Level ${pkg.level} (${pkg.totalCoins.toLocaleString('en-US')} كوينز)`.slice(0, 240),
        createdAt: serverTimestamp(),
      });

      if (immediateProfitUsd > 0) {
        tx.set(doc(db, 'rechargeAgencyLedger', profitLedgerId), {
          id: profitLedgerId,
          requestId: `${params.requestId}_p`.slice(0, 128),
          agencyId: target.uid,
          agencyName: safeAgencyName,
          type: 'profit_credit',
          status: 'completed',
          senderUid: params.adminUid,
          senderName: 'إدارة المنصة',
          senderId: 'ADMIN',
          recipientUid: target.uid,
          recipientName: safeOwnerName,
          recipientId: (target.accountId || target.uid).slice(0, 128),
          coinsAmount: pkg.totalCoins,
          usdAmount: immediateProfitUsd,
          packageLevel: pkg.level,
          note: `ربح فوري (${settings.packageImmediateTargetPercent}%) من باقة التأسيس Level ${pkg.level}`.slice(0, 240),
          createdAt: serverTimestamp(),
        });
      }
    }
  });

  return {
    ok: true,
    message: `تم تفعيل وكالة «${safeAgencyName}» للحساب (${target.accountId || target.uid.slice(0, 8)}) وحفظها نهائياً في قاعدة البيانات!`,
  };
}

export async function adminUpdateAgencyInFirestore(
  agencyId: string,
  patch: { level?: RechargeAgencyLevel; status?: 'active' | 'suspended'; agencyName?: string },
): Promise<{ ok: true; message: string }> {
  const ref = doc(db, 'rechargeAgencies', agencyId);
  await runTransaction(db, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('الوكالة غير موجودة.');
    const update: Record<string, unknown> = { updatedAt: serverTimestamp() };
    if (patch.level) update.level = patch.level;
    if (patch.status) update.status = patch.status;
    if (patch.agencyName?.trim()) update.agencyName = patch.agencyName.trim().slice(0, 80);
    tx.update(ref, update);
  });
  return { ok: true, message: 'تم تحديث بيانات الوكالة وحفظها فوراً.' };
}

export async function adminGrantPackageInFirestore(params: {
  adminUid: string;
  agencyId: string;
  requestId: string;
  level: RechargeAgencyLevel;
  note?: string;
}): Promise<{ ok: true; message: string }> {
  const { settings, packages } = await loadAgencyConfigFromFirestore();
  const pkg = packages.find((p) => p.level === params.level) ?? createDefaultPackages()[0];
  const immediateProfitUsd = roundUsd(pkg.priceUsd * (settings.packageImmediateTargetPercent / 100));
  const agencyRef = doc(db, 'rechargeAgencies', params.agencyId);
  const pkgLedgerId = newFsId('agpkg');
  const profitLedgerId = newFsId('agprf');

  const userWalletRef = doc(db, 'users', params.agencyId);
  await runTransaction(db, async (tx) => {
    const [snap, walletSnap] = await Promise.all([
      tx.get(agencyRef),
      tx.get(userWalletRef),
    ]);
    if (!snap.exists()) throw new Error('الوكالة غير موجودة.');
    const d = snap.data() as Record<string, unknown>;
    const agencyName = String(d.agencyName || 'وكالة الشحن').slice(0, 80);
    const ownerName = String(d.ownerName || 'الوكيل').slice(0, 80);
    const recipientId = String(d.accountId || params.agencyId).slice(0, 128);
    const nextAgencyBalance = Math.floor(Number(d.coinBalance || 0)) + pkg.totalCoins;

    tx.update(agencyRef, {
      level: Math.max(Number(d.level || 1), pkg.level),
      coinBalance: nextAgencyBalance,
      totalProfitsUsd: roundUsd(Number(d.totalProfitsUsd || 0) + immediateProfitUsd),
      availableProfitsUsd: roundUsd(Number(d.availableProfitsUsd || 0) + immediateProfitUsd),
      totalPackagesPurchased: Math.floor(Number(d.totalPackagesPurchased || 0)) + 1,
      updatedAt: serverTimestamp(),
    });
    if (walletSnap.exists()) {
      tx.update(userWalletRef, {
        coins: nextAgencyBalance,
        updatedAt: serverTimestamp(),
      });
    }

    tx.set(doc(db, 'rechargeAgencyLedger', pkgLedgerId), {
      id: pkgLedgerId,
      requestId: params.requestId.slice(0, 128),
      agencyId: params.agencyId,
      agencyName,
      type: 'package_purchase',
      status: 'completed',
      senderUid: params.adminUid,
      senderName: 'إدارة المنصة',
      senderId: 'ADMIN',
      recipientUid: params.agencyId,
      recipientName: ownerName,
      recipientId,
      coinsAmount: pkg.totalCoins,
      usdAmount: pkg.priceUsd,
      packageLevel: pkg.level,
      baseCoins: pkg.baseCoins,
      bonusCoins: pkg.bonusCoinsAfterBoost,
      note: (params.note?.trim() || `شحن باقة Level ${pkg.level} (${pkg.totalCoins.toLocaleString('en-US')} كوينز)`).slice(0, 240),
      createdAt: serverTimestamp(),
    });

    if (immediateProfitUsd > 0) {
      tx.set(doc(db, 'rechargeAgencyLedger', profitLedgerId), {
        id: profitLedgerId,
        requestId: `${params.requestId}_p`.slice(0, 128),
        agencyId: params.agencyId,
        agencyName,
        type: 'profit_credit',
        status: 'completed',
        senderUid: params.adminUid,
        senderName: 'إدارة المنصة',
        senderId: 'ADMIN',
        recipientUid: params.agencyId,
        recipientName: ownerName,
        recipientId,
        coinsAmount: pkg.totalCoins,
        usdAmount: immediateProfitUsd,
        packageLevel: pkg.level,
        note: `ربح فوري (${settings.packageImmediateTargetPercent}%) لباقة Level ${pkg.level}`.slice(0, 240),
        createdAt: serverTimestamp(),
      });
    }
  });

  return {
    ok: true,
    message: `تم شحن باقة Level ${pkg.level} (+${pkg.totalCoins.toLocaleString('en-US')} كوينز) في رصيد الوكالة بنجاح.`,
  };
}

export async function adminAdjustAgencyBalanceInFirestore(params: {
  adminUid: string;
  agencyId: string;
  requestId: string;
  mode: 'add' | 'deduct';
  coinsAmount: number;
  note?: string;
}): Promise<{ ok: true; message: string }> {
  const safeCoins = Math.floor(Number(params.coinsAmount));
  if (!Number.isFinite(safeCoins) || safeCoins <= 0 || safeCoins > 10_000_000_000) {
    throw new Error('يرجى إدخال عدد كوينز صحيح وموجب.');
  }

  const agencyRef = doc(db, 'rechargeAgencies', params.agencyId);
  const ledgerId = newFsId('agadj');

  const userWalletRef = doc(db, 'users', params.agencyId);
  await runTransaction(db, async (tx) => {
    const [snap, walletSnap] = await Promise.all([
      tx.get(agencyRef),
      tx.get(userWalletRef),
    ]);
    if (!snap.exists()) throw new Error('الوكالة غير موجودة.');
    const d = snap.data() as Record<string, unknown>;
    const current = Math.floor(Number(d.coinBalance || 0));
    const next = params.mode === 'add' ? current + safeCoins : current - safeCoins;
    if (next < 0) {
      throw new Error(`لا يمكن الخصم أكثر من رصيد الوكالة المتاح (${current.toLocaleString('en-US')}).`);
    }

    const agencyName = String(d.agencyName || 'وكالة الشحن').slice(0, 80);
    const ownerName = String(d.ownerName || 'الوكيل').slice(0, 80);
    const recipientId = String(d.accountId || params.agencyId).slice(0, 128);

    tx.update(agencyRef, {
      coinBalance: next,
      updatedAt: serverTimestamp(),
    });
    if (walletSnap.exists()) {
      tx.update(userWalletRef, {
        coins: next,
        updatedAt: serverTimestamp(),
      });
    }

    tx.set(doc(db, 'rechargeAgencyLedger', ledgerId), {
      id: ledgerId,
      requestId: params.requestId.slice(0, 128),
      agencyId: params.agencyId,
      agencyName,
      type: params.mode === 'add' ? 'admin_add' : 'admin_deduct',
      status: 'completed',
      senderUid: params.adminUid,
      senderName: 'إدارة المنصة',
      senderId: 'ADMIN',
      recipientUid: params.agencyId,
      recipientName: ownerName,
      recipientId,
      coinsAmount: safeCoins,
      usdAmount: 0,
      note: (params.note?.trim() || (params.mode === 'add' ? 'إضافة رصيد إدارية' : 'خصم رصيد إداري')).slice(0, 240),
      createdAt: serverTimestamp(),
    });
  });

  return {
    ok: true,
    message:
      params.mode === 'add'
        ? `تمت إضافة ${safeCoins.toLocaleString('en-US')} كوينز لرصيد الوكالة.`
        : `تم خصم ${safeCoins.toLocaleString('en-US')} كوينز من رصيد الوكالة.`,
  };
}

export async function adminReviewPurchaseRequestInFirestore(params: {
  adminUid: string;
  reqId: string;
  action: 'approve' | 'reject';
  note?: string;
}): Promise<{ ok: true; message: string }> {
  const { settings, packages } = await loadAgencyConfigFromFirestore();
  const reqRef = doc(db, 'rechargeAgencyRequests', params.reqId);
  const pkgLedgerId = newFsId('agpkg');
  const profitLedgerId = newFsId('agprf');

  await runTransaction(db, async (tx) => {
    const reqSnap = await tx.get(reqRef);
    if (!reqSnap.exists()) throw new Error('الطلب غير موجود.');
    const r = reqSnap.data() as Record<string, unknown>;
    if (r.status !== 'pending') throw new Error('تمت معالجة هذا الطلب مسبقاً.');

    const targetUid = String(r.userId || '');
    const level = (Number(r.level) || 1) as RechargeAgencyLevel;
    const pkg = packages.find((p) => p.level === level) ?? createDefaultPackages()[0];
    const safeAgencyName = String(r.agencyName || 'وكالة شحن').slice(0, 80);
    const safeOwnerName = String(r.ownerName || 'وكيل شحن').slice(0, 80);
    const accountId = typeof r.accountId === 'string' && /^[0-9]{6,8}$/.test(r.accountId) ? r.accountId : '';

    if (params.action === 'reject') {
      tx.update(reqRef, {
        status: 'rejected',
        ...(params.note?.trim() ? { reviewNote: params.note.trim().slice(0, 240) } : {}),
        updatedAt: serverTimestamp(),
      });
      return;
    }

    const agencyRef = doc(db, 'rechargeAgencies', targetUid);
    const userWalletRef = doc(db, 'users', targetUid);
    const [agencySnap, walletSnap] = await Promise.all([
      tx.get(agencyRef),
      tx.get(userWalletRef),
    ]);
    const immediateProfitUsd = roundUsd(pkg.priceUsd * (settings.packageImmediateTargetPercent / 100));
    let nextAgencyBalance = pkg.totalCoins;

    if (agencySnap.exists()) {
      const d = agencySnap.data() as Record<string, unknown>;
      nextAgencyBalance = Math.floor(Number(d.coinBalance || 0)) + pkg.totalCoins;
      tx.update(agencyRef, {
        agencyName: safeAgencyName,
        ownerName: safeOwnerName,
        level: Math.max(Number(d.level || 1), pkg.level),
        status: 'active',
        coinBalance: nextAgencyBalance,
        totalProfitsUsd: roundUsd(Number(d.totalProfitsUsd || 0) + immediateProfitUsd),
        availableProfitsUsd: roundUsd(Number(d.availableProfitsUsd || 0) + immediateProfitUsd),
        totalPackagesPurchased: Math.floor(Number(d.totalPackagesPurchased || 0)) + 1,
        updatedAt: serverTimestamp(),
      });
    } else {
      const existingWalletCoins = walletSnap.exists()
        ? Math.max(0, Math.floor(Number(walletSnap.data()?.coins || 0)))
        : 0;
      nextAgencyBalance = existingWalletCoins + pkg.totalCoins;
      const newAgencyDoc: Record<string, unknown> = {
        id: targetUid,
        userId: targetUid,
        ownerName: safeOwnerName,
        agencyName: safeAgencyName,
        level: pkg.level,
        status: 'active',
        coinBalance: nextAgencyBalance,
        totalProfitsUsd: immediateProfitUsd,
        availableProfitsUsd: immediateProfitUsd,
        pendingWithdrawalsUsd: 0,
        withdrawnUsd: 0,
        totalPackagesPurchased: 1,
        totalCoinsSold: 0,
        totalTargetCoinsReceived: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      if (accountId) newAgencyDoc.accountId = accountId;
      tx.set(agencyRef, newAgencyDoc);
    }
    if (walletSnap.exists()) {
      tx.update(userWalletRef, {
        coins: nextAgencyBalance,
        updatedAt: serverTimestamp(),
      });
    }

    tx.update(reqRef, {
      status: 'approved',
      ...(params.note?.trim() ? { reviewNote: params.note.trim().slice(0, 240) } : {}),
      updatedAt: serverTimestamp(),
    });

    tx.set(doc(db, 'rechargeAgencyLedger', pkgLedgerId), {
      id: pkgLedgerId,
      requestId: String(r.requestId || params.reqId).slice(0, 128),
      agencyId: targetUid,
      agencyName: safeAgencyName,
      type: 'package_purchase',
      status: 'completed',
      senderUid: params.adminUid,
      senderName: 'إدارة المنصة',
      senderId: 'ADMIN',
      recipientUid: targetUid,
      recipientName: safeOwnerName,
      recipientId: (accountId || targetUid).slice(0, 128),
      coinsAmount: pkg.totalCoins,
      usdAmount: pkg.priceUsd,
      packageLevel: pkg.level,
      baseCoins: pkg.baseCoins,
      bonusCoins: pkg.bonusCoinsAfterBoost,
      note: `اعتماد طلب تفعيل وكالة وباقة Level ${pkg.level}`.slice(0, 240),
      createdAt: serverTimestamp(),
    });

    if (immediateProfitUsd > 0) {
      tx.set(doc(db, 'rechargeAgencyLedger', profitLedgerId), {
        id: profitLedgerId,
        requestId: `${String(r.requestId || params.reqId)}_p`.slice(0, 128),
        agencyId: targetUid,
        agencyName: safeAgencyName,
        type: 'profit_credit',
        status: 'completed',
        senderUid: params.adminUid,
        senderName: 'إدارة المنصة',
        senderId: 'ADMIN',
        recipientUid: targetUid,
        recipientName: safeOwnerName,
        recipientId: (accountId || targetUid).slice(0, 128),
        coinsAmount: pkg.totalCoins,
        usdAmount: immediateProfitUsd,
        packageLevel: pkg.level,
        note: `ربح فوري (${settings.packageImmediateTargetPercent}%) لاعتماد باقة Level ${pkg.level}`.slice(0, 240),
        createdAt: serverTimestamp(),
      });
    }
  });

  return {
    ok: true,
    message:
      params.action === 'approve'
        ? 'تمت الموافقة على الطلب وتفعيل الوكالة وشحن الباقة بنجاح!'
        : 'تم رفض طلب التفعيل.',
  };
}

export async function adminReviewWithdrawalInFirestore(params: {
  adminUid: string;
  wdId: string;
  action: 'approve' | 'reject';
  note?: string;
}): Promise<{ ok: true; message: string }> {
  const wdRef = doc(db, 'rechargeAgencyWithdrawals', params.wdId);
  const ledgerId = newFsId('agwdr');

  await runTransaction(db, async (tx) => {
    const wdSnap = await tx.get(wdRef);
    if (!wdSnap.exists()) throw new Error('طلب السحب غير موجود.');
    const w = wdSnap.data() as Record<string, unknown>;
    if (w.status !== 'pending') throw new Error('تمت مراجعة طلب السحب مسبقاً.');

    const agencyId = String(w.agencyId || '');
    const amountUsd = roundUsd(Number(w.amountUsd || 0));
    const agencyRef = doc(db, 'rechargeAgencies', agencyId);
    const agencySnap = await tx.get(agencyRef);
    if (!agencySnap.exists()) throw new Error('الوكالة المرتبطة غير موجودة.');
    const d = agencySnap.data() as Record<string, unknown>;

    const nextPending = roundUsd(Math.max(0, Number(d.pendingWithdrawalsUsd || 0) - amountUsd));
    if (params.action === 'approve') {
      tx.update(agencyRef, {
        pendingWithdrawalsUsd: nextPending,
        withdrawnUsd: roundUsd(Number(d.withdrawnUsd || 0) + amountUsd),
        updatedAt: serverTimestamp(),
      });
    } else {
      tx.update(agencyRef, {
        pendingWithdrawalsUsd: nextPending,
        availableProfitsUsd: roundUsd(Number(d.availableProfitsUsd || 0) + amountUsd),
        updatedAt: serverTimestamp(),
      });
    }

    tx.update(wdRef, {
      status: params.action === 'approve' ? 'approved' : 'rejected',
      ...(params.note?.trim() ? { reviewNote: params.note.trim().slice(0, 240) } : {}),
      updatedAt: serverTimestamp(),
    });

    tx.set(doc(db, 'rechargeAgencyLedger', ledgerId), {
      id: ledgerId,
      requestId: String(w.requestId || params.wdId).slice(0, 128),
      agencyId,
      agencyName: String(w.agencyName || 'وكالة الشحن').slice(0, 80),
      type: params.action === 'approve' ? 'withdrawal_approved' : 'withdrawal_rejected',
      status: params.action === 'approve' ? 'completed' : 'rejected',
      senderUid: params.adminUid,
      senderName: 'إدارة المنصة',
      senderId: 'ADMIN',
      recipientUid: agencyId,
      recipientName: String(d.ownerName || 'الوكيل').slice(0, 80),
      recipientId: String(w.destination || agencyId).slice(0, 128),
      coinsAmount: 0,
      usdAmount: amountUsd,
      note: (
        params.note?.trim() ||
        (params.action === 'approve' ? `اعتماد سحب $${amountUsd.toFixed(2)}` : `رفض سحب $${amountUsd.toFixed(2)} وإعادة الرصيد`)
      ).slice(0, 240),
      createdAt: serverTimestamp(),
    });
  });

  return {
    ok: true,
    message: params.action === 'approve' ? 'تم اعتماد السحب بنجاح.' : 'تم رفض السحب وإعادة المبلغ لأرباح الوكالة.',
  };
}

export async function adminSavePackageInFirestore(
  adminUid: string,
  level: RechargeAgencyLevel,
  payload: { priceUsd: number; baseCoins: number; bonusPercent: number },
): Promise<{ ok: true; message: string }> {
  const { settings, packages } = await loadAgencyConfigFromFirestore();
  const updatedPkg = computePackageBreakdown(level, payload.priceUsd, payload.baseCoins, payload.bonusPercent);
  const nextPackages = packages.map((p) => (p.level === level ? updatedPkg : p));

  await setDoc(doc(db, 'appConfig', 'rechargeAgency'), {
    timeZone: settings.timeZone,
    coinsPerUsd: settings.coinsPerUsd,
    targetProfitPercent: settings.targetProfitPercent,
    packageImmediateTargetPercent: settings.packageImmediateTargetPercent,
    packages: nextPackages,
    updatedByUid: adminUid,
    updatedAt: serverTimestamp(),
  });

  return { ok: true, message: `تم تحديث باقة Level ${level} بنجاح.` };
}

export async function adminSaveSettingsInFirestore(
  adminUid: string,
  patch: Partial<RechargeAgencySettings>,
): Promise<{ ok: true; message: string }> {
  const { settings, packages } = await loadAgencyConfigFromFirestore();
  const next: RechargeAgencySettings = {
    timeZone: patch.timeZone ?? settings.timeZone,
    coinsPerUsd: patch.coinsPerUsd ?? settings.coinsPerUsd,
    targetProfitPercent: patch.targetProfitPercent ?? settings.targetProfitPercent,
    packageImmediateTargetPercent:
      patch.packageImmediateTargetPercent ?? settings.packageImmediateTargetPercent,
  };

  await setDoc(doc(db, 'appConfig', 'rechargeAgency'), {
    timeZone: next.timeZone,
    coinsPerUsd: next.coinsPerUsd,
    targetProfitPercent: next.targetProfitPercent,
    packageImmediateTargetPercent: next.packageImmediateTargetPercent,
    packages,
    updatedByUid: adminUid,
    updatedAt: serverTimestamp(),
  });

  return { ok: true, message: 'تم حفظ إعدادات نظام وكالات الشحن بنجاح.' };
}
