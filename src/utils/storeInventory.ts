import { doc, getDoc, onSnapshot, serverTimestamp, setDoc, type Unsubscribe } from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { WessalAssetKind } from '../services/wessalStorage';

export type StoreCategoryId =
  | 'frames'
  | 'entries'
  | 'relationships'
  | 'waves'
  | 'noble'
  | 'bundles'
  | 'banners'
  | 'emojis';

export type EquipSlot = 'frame' | 'wave' | 'entry' | 'bubble' | 'banner' | 'profileCard';

export interface StorePricingRule {
  priceCoins: number;
  durationDays: number;
  durationLabelAr: string;
}

/**
 * Official pricing & expiration rules requested by the owner:
 * - Frames:      100,000 coins / 7 days
 * - Entries:     350,000 coins / 5 days
 * - Voice Waves: 200,000 coins / 10 days
 */
export const STORE_SECTION_PRICING: Record<StoreCategoryId, StorePricingRule> = {
  frames: { priceCoins: 100_000, durationDays: 7, durationLabelAr: '7 أيام' },
  entries: { priceCoins: 350_000, durationDays: 5, durationLabelAr: '5 أيام' },
  waves: { priceCoins: 200_000, durationDays: 10, durationLabelAr: '10 أيام' },
  relationships: { priceCoins: 150_000, durationDays: 7, durationLabelAr: '7 أيام' },
  noble: { priceCoins: 300_000, durationDays: 30, durationLabelAr: '30 يومًا' },
  bundles: { priceCoins: 250_000, durationDays: 14, durationLabelAr: '14 يومًا' },
  banners: { priceCoins: 120_000, durationDays: 7, durationLabelAr: '7 أيام' },
  emojis: { priceCoins: 50_000, durationDays: 7, durationLabelAr: '7 أيام' },
};

export interface OwnedStoreAsset {
  fullPath: string;
  name: string;
  url: string;
  kind: WessalAssetKind;
  sectionId: StoreCategoryId;
  sectionLabel: string;
  priceCoins: number;
  durationDays: number;
  purchasedAt: number; // ms timestamp
  expiresAt: number; // ms timestamp (0 if permanent)
  permanent?: boolean; // true for App Owner unlimited access
  source?: 'store' | 'vip' | 'owner';
  vipLevel?: number;
  bagSlot?: EquipSlot;
}

export interface EquippedStoreLoadout {
  frame: OwnedStoreAsset | null;
  entry: OwnedStoreAsset | null;
  wave: OwnedStoreAsset | null;
  bubble: OwnedStoreAsset | null;
  banner: OwnedStoreAsset | null;
  profileCard?: OwnedStoreAsset | null;
}

export interface UserStoreInventory {
  items: Record<string, OwnedStoreAsset>;
  equipped: {
    frame?: string | null;
    entry?: string | null;
    wave?: string | null;
    bubble?: string | null;
    banner?: string | null;
    profileCard?: string | null;
  };
}

const MS_PER_DAY = 86_400_000;
export const BAG_CACHE_TTL_MS = 7 * MS_PER_DAY;
const STORAGE_PREFIX = 'lamtna_store_inventory_v2_';
const CACHE_TS_PREFIX = 'lamtna_store_cache_ts_v2_';
const INVENTORY_SLOTS: EquipSlot[] = ['frame', 'entry', 'wave', 'bubble', 'banner', 'profileCard'];

function getStorageKey(uid: string): string {
  return `${STORAGE_PREFIX}${uid || 'guest'}`;
}

function getCacheTimestampKey(uid: string): string {
  return `${CACHE_TS_PREFIX}${uid || 'guest'}`;
}

export function isStoreInventoryCacheFresh(uid: string, now = Date.now()): boolean {
  try {
    const raw = window.localStorage.getItem(getCacheTimestampKey(uid));
    if (!raw) return false;
    const ts = Number(raw);
    return Number.isFinite(ts) && ts > 0 && now - ts < BAG_CACHE_TTL_MS;
  } catch {
    return false;
  }
}

function isRealUid(uid?: string): uid is string {
  return Boolean(uid && uid !== 'guest' && /^[a-zA-Z0-9_-]{4,128}$/.test(uid));
}

function makeSafeFirestoreKey(fullPath: string, idx: number): string {
  const cleaned = fullPath.replace(/[^a-zA-Z0-9_-]/g, '_');
  if (cleaned.length <= 120) return `k_${cleaned}`;
  // Deterministic compact hash fallback for very long paths
  let h = 2166136261;
  for (let i = 0; i < fullPath.length; i++) {
    h ^= fullPath.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return `k_${idx}_${(h >>> 0).toString(36)}_${cleaned.slice(-48)}`;
}

function sanitizeAssetForFirestore(asset: OwnedStoreAsset): Record<string, unknown> {
  const clean: Record<string, unknown> = {
    fullPath: String(asset.fullPath || ''),
    name: String(asset.name || ''),
    url: String(asset.url || ''),
    kind: asset.kind || 'image',
    sectionId: asset.sectionId || 'frames',
    sectionLabel: String(asset.sectionLabel || ''),
    priceCoins: Number.isFinite(asset.priceCoins) ? Math.max(0, Math.floor(asset.priceCoins)) : 0,
    durationDays: Number.isFinite(asset.durationDays) ? Math.max(0, Math.floor(asset.durationDays)) : 0,
    purchasedAt: Number.isFinite(asset.purchasedAt) ? Math.max(0, Math.floor(asset.purchasedAt)) : Date.now(),
    expiresAt: Number.isFinite(asset.expiresAt) ? Math.max(0, Math.floor(asset.expiresAt)) : 0,
  };
  if (asset.permanent === true) clean.permanent = true;
  if (asset.source) clean.source = asset.source;
  if (typeof asset.vipLevel === 'number' && Number.isFinite(asset.vipLevel)) {
    clean.vipLevel = Math.max(0, Math.floor(asset.vipLevel));
  }
  if (asset.bagSlot) clean.bagSlot = asset.bagSlot;
  return clean;
}

export function isOwnedAssetActive(
  asset: OwnedStoreAsset | undefined | null,
  now = Date.now(),
): asset is OwnedStoreAsset {
  if (!asset) return false;
  if (asset.permanent) return true;
  return Number.isFinite(asset.expiresAt) && asset.expiresAt > now;
}

export function sectionIdToEquipSlot(sectionId: StoreCategoryId): EquipSlot | null {
  if (sectionId === 'frames') return 'frame';
  if (sectionId === 'entries') return 'entry';
  if (sectionId === 'waves') return 'wave';
  if (sectionId === 'banners') return 'banner';
  return null;
}

export function mergeUserStoreInventories(
  localInv: UserStoreInventory,
  cloudInv: UserStoreInventory,
  now = Date.now(),
): UserStoreInventory {
  const mergedItems: Record<string, OwnedStoreAsset> = {};

  const insertIfBetter = (item: OwnedStoreAsset | undefined | null) => {
    if (!item || !item.fullPath || !isOwnedAssetActive(item, now)) return;
    const prev = mergedItems[item.fullPath];
    if (!prev) {
      mergedItems[item.fullPath] = item;
      return;
    }
    if (item.permanent && !prev.permanent) {
      mergedItems[item.fullPath] = item;
      return;
    }
    if (prev.permanent && !item.permanent) {
      return;
    }
    if ((item.expiresAt || 0) >= (prev.expiresAt || 0)) {
      mergedItems[item.fullPath] = item;
    }
  };

  Object.values(cloudInv.items || {}).forEach(insertIfBetter);
  Object.values(localInv.items || {}).forEach(insertIfBetter);

  const equipped: UserStoreInventory['equipped'] = {};
  for (const slot of INVENTORY_SLOTS) {
    // Prefer cloud equipped if explicitly set & active, otherwise keep local active choice
    const cloudKey = cloudInv.equipped?.[slot];
    const localKey = localInv.equipped?.[slot];
    if (cloudKey && mergedItems[cloudKey]) {
      equipped[slot] = cloudKey;
    } else if (cloudKey === null && !localKey) {
      equipped[slot] = null;
    } else if (localKey && mergedItems[localKey]) {
      equipped[slot] = localKey;
    } else {
      equipped[slot] = null;
    }
  }

  return { items: mergedItems, equipped };
}

function decodeCloudInventoryDoc(raw: Record<string, unknown> | undefined, now = Date.now()): UserStoreInventory {
  if (!raw) return { items: {}, equipped: {} };
  const itemsMap: Record<string, OwnedStoreAsset> = {};
  if (raw.items && typeof raw.items === 'object') {
    for (const val of Object.values(raw.items as Record<string, unknown>)) {
      if (!val || typeof val !== 'object') continue;
      const asset = val as OwnedStoreAsset;
      if (asset.fullPath && asset.url && isOwnedAssetActive(asset, now)) {
        itemsMap[asset.fullPath] = asset;
      }
    }
  }
  const eqRaw = raw.equipped && typeof raw.equipped === 'object' ? (raw.equipped as Record<string, unknown>) : {};
  const equipped: UserStoreInventory['equipped'] = {};
  for (const slot of INVENTORY_SLOTS) {
    const val = eqRaw[slot];
    if (typeof val === 'string' && itemsMap[val]) {
      equipped[slot] = val;
    } else if (val === null) {
      equipped[slot] = null;
    }
  }
  return { items: itemsMap, equipped };
}

export async function saveUserStoreInventoryToCloud(
  uid: string,
  inv: UserStoreInventory,
): Promise<void> {
  if (!isRealUid(uid)) return;
  try {
    const now = Date.now();
    const entries = Object.values(inv.items)
      .filter((item) => item && item.fullPath && item.url && isOwnedAssetActive(item, now))
      .slice(0, 300);
    const itemsObj: Record<string, Record<string, unknown>> = {};
    entries.forEach((item, idx) => {
      itemsObj[makeSafeFirestoreKey(item.fullPath, idx)] = sanitizeAssetForFirestore(item);
    });
    const equippedObj: Record<string, string | null> = {};
    for (const slot of INVENTORY_SLOTS) {
      const k = inv.equipped?.[slot];
      equippedObj[slot] = typeof k === 'string' && k.length > 0 && inv.items[k] ? k : null;
    }
    await setDoc(doc(db, 'users', uid, 'storeInventory', 'main'), {
      items: itemsObj,
      equipped: equippedObj,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    console.warn('saveUserStoreInventoryToCloud skipped:', err);
  }
}

export async function loadAndMergeUserStoreInventoryFromCloud(
  uid: string,
): Promise<UserStoreInventory> {
  const localInv = loadUserStoreInventory(uid);
  if (!isRealUid(uid)) return localInv;
  try {
    const snap = await getDoc(doc(db, 'users', uid, 'storeInventory', 'main'));
    if (!snap.exists()) {
      // Seed cloud doc once if local already had purchased items
      if (Object.keys(localInv.items).length > 0) {
        void saveUserStoreInventoryToCloud(uid, localInv);
      }
      return localInv;
    }
    const cloudInv = decodeCloudInventoryDoc(snap.data() as Record<string, unknown>);
    const merged = mergeUserStoreInventories(localInv, cloudInv);
    saveUserStoreInventory(uid, merged);
    return merged;
  } catch {
    return localInv;
  }
}

export function subscribeUserStoreInventoryCloud(
  uid: string,
  onInventory: (inv: UserStoreInventory) => void,
): Unsubscribe {
  if (!isRealUid(uid)) return () => {};
  return onSnapshot(
    doc(db, 'users', uid, 'storeInventory', 'main'),
    (snap) => {
      const localInv = loadUserStoreInventory(uid);
      if (!snap.exists()) {
        onInventory(localInv);
        if (Object.keys(localInv.items).length > 0) {
          void saveUserStoreInventoryToCloud(uid, localInv);
        }
        return;
      }
      const cloudInv = decodeCloudInventoryDoc(snap.data() as Record<string, unknown>);
      const merged = mergeUserStoreInventories(localInv, cloudInv);
      saveUserStoreInventory(uid, merged);
      onInventory(merged);
    },
    (err) => {
      console.warn('subscribeUserStoreInventoryCloud skipped:', err);
    },
  );
}

export function loadUserStoreInventory(uid: string): UserStoreInventory {
  try {
    const raw = window.localStorage.getItem(getStorageKey(uid));
    if (!raw) return { items: {}, equipped: {} };
    const parsed = JSON.parse(raw) as Partial<UserStoreInventory>;
    const now = Date.now();
    const activeItems: Record<string, OwnedStoreAsset> = {};
    let changed = false;

    if (parsed.items && typeof parsed.items === 'object') {
      for (const [k, item] of Object.entries(parsed.items)) {
        if (item && typeof item === 'object' && isOwnedAssetActive(item, now)) {
          activeItems[k] = item;
        } else {
          changed = true;
        }
      }
    }

    const eq = parsed.equipped && typeof parsed.equipped === 'object' ? { ...parsed.equipped } : {};
    for (const slot of INVENTORY_SLOTS) {
      const key = eq[slot];
      if (key && !activeItems[key]) {
        eq[slot] = null;
        changed = true;
      }
    }

    const cleaned: UserStoreInventory = { items: activeItems, equipped: eq };
    if (changed) {
      saveUserStoreInventory(uid, cleaned);
    }
    return cleaned;
  } catch {
    return { items: {}, equipped: {} };
  }
}

export function saveUserStoreInventory(uid: string, inv: UserStoreInventory): void {
  try {
    window.localStorage.setItem(getStorageKey(uid), JSON.stringify(inv));
    window.localStorage.setItem(getCacheTimestampKey(uid), String(Date.now()));
  } catch {
    // Ignore storage quota issues
  }
}

export function purchaseStoreAsset(params: {
  uid: string;
  sectionId: StoreCategoryId;
  sectionLabel: string;
  fullPath: string;
  name: string;
  url: string;
  kind: WessalAssetKind;
  overridePricing?: { priceCoins: number; durationDays: number };
  bagSlot?: EquipSlot;
}): { inventory: UserStoreInventory; asset: OwnedStoreAsset } {
  const basePricing = STORE_SECTION_PRICING[params.sectionId];
  const priceCoins = params.overridePricing?.priceCoins ?? basePricing.priceCoins;
  const durationDays = params.overridePricing?.durationDays ?? basePricing.durationDays;
  const now = Date.now();
  const inv = loadUserStoreInventory(params.uid);
  const existing = inv.items[params.fullPath];
  const startBase = isOwnedAssetActive(existing, now) && !existing.permanent ? existing.expiresAt : now;
  const slot = params.bagSlot ?? sectionIdToEquipSlot(params.sectionId) ?? undefined;
  const asset: OwnedStoreAsset = {
    fullPath: params.fullPath,
    name: params.name,
    url: params.url,
    kind: params.kind,
    sectionId: params.sectionId,
    sectionLabel: params.sectionLabel,
    priceCoins,
    durationDays,
    purchasedAt: existing && isOwnedAssetActive(existing, now) ? existing.purchasedAt : now,
    expiresAt: startBase + durationDays * MS_PER_DAY,
    source: 'store',
    ...(slot ? { bagSlot: slot } : {}),
  };

  const nextEquipped = { ...inv.equipped };
  if (slot) {
    nextEquipped[slot] = params.fullPath;
  }

  const next: UserStoreInventory = {
    items: { ...inv.items, [params.fullPath]: asset },
    equipped: nextEquipped,
  };
  saveUserStoreInventory(params.uid, next);
  void saveUserStoreInventoryToCloud(params.uid, next);
  return { inventory: next, asset };
}

export function equipStoreAsset(
  uid: string,
  sectionId: StoreCategoryId,
  fullPath: string,
): UserStoreInventory | null {
  const inv = loadUserStoreInventory(uid);
  if (!isOwnedAssetActive(inv.items[fullPath])) return null;
  const slot = inv.items[fullPath]?.bagSlot ?? sectionIdToEquipSlot(sectionId);
  if (!slot) return inv;
  const next: UserStoreInventory = {
    items: inv.items,
    equipped: {
      ...inv.equipped,
      [slot]: fullPath,
    },
  };
  saveUserStoreInventory(uid, next);
  void saveUserStoreInventoryToCloud(uid, next);
  return next;
}

/**
 * Equips any eligible asset (Store purchased, VIP unlocked, or Owner permanent) into its live slot.
 */
export function equipAssetInSlot(
  uid: string,
  slot: EquipSlot,
  asset: OwnedStoreAsset,
): UserStoreInventory {
  const inv = loadUserStoreInventory(uid);
  const stored: OwnedStoreAsset = {
    ...asset,
    bagSlot: slot,
  };
  const next: UserStoreInventory = {
    items: { ...inv.items, [stored.fullPath]: stored },
    equipped: {
      ...inv.equipped,
      [slot]: stored.fullPath,
    },
  };
  saveUserStoreInventory(uid, next);
  void saveUserStoreInventoryToCloud(uid, next);
  return next;
}

/**
 * Unequips (نزع) whatever item is currently worn in the given slot.
 */
export function unequipStoreSlot(uid: string, slot: EquipSlot): UserStoreInventory {
  const inv = loadUserStoreInventory(uid);
  const next: UserStoreInventory = {
    items: inv.items,
    equipped: {
      ...inv.equipped,
      [slot]: null,
    },
  };
  saveUserStoreInventory(uid, next);
  void saveUserStoreInventoryToCloud(uid, next);
  return next;
}

export function inventoryToLoadout(inv: UserStoreInventory, now = Date.now()): EquippedStoreLoadout {
  const pick = (slot: EquipSlot): OwnedStoreAsset | null => {
    const key = inv.equipped[slot];
    if (!key) return null;
    const item = inv.items[key];
    return isOwnedAssetActive(item, now) ? item : null;
  };
  return {
    frame: pick('frame'),
    entry: pick('entry'),
    wave: pick('wave'),
    bubble: pick('bubble'),
    banner: pick('banner'),
    profileCard: pick('profileCard'),
  };
}

export function getEquippedStoreLoadout(uid: string): EquippedStoreLoadout {
  const inv = loadUserStoreInventory(uid);
  return inventoryToLoadout(inv, Date.now());
}

export function formatRemainingCountdown(expiresAt: number, now = Date.now(), permanent = false): string {
  if (permanent) return 'دائم';
  const diff = expiresAt - now;
  if (diff <= 0) return 'منتهي';
  const totalSec = Math.floor(diff / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;
  if (days > 0) return `${days}ي ${String(hours).padStart(2, '0')}س ${String(mins).padStart(2, '0')}د`;
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export function formatRemainingDaysBadge(asset: OwnedStoreAsset, now = Date.now()): string {
  if (asset.permanent) return 'دائم';
  const diff = asset.expiresAt - now;
  if (diff <= 0) return 'منتهي';
  const days = Math.ceil(diff / MS_PER_DAY);
  if (days >= 1) {
    return days >= 3 && days <= 10 ? `${days} أيام` : `${days} يوم`;
  }
  const hours = Math.max(1, Math.ceil(diff / 3_600_000));
  return `${hours} ساعة`;
}
