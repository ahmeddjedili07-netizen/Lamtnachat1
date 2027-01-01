import { doc, onSnapshot, serverTimestamp, setDoc, type Unsubscribe } from 'firebase/firestore';
import { GIFTS_CATALOG, SHOP_FRAMES, SHOP_VEHICLES } from '../data/assets';
import { LEGENDARY_GIFTS_ALLOWLIST, WESSAL_STORE_SECTIONS } from '../services/wessalStorage';
import { STORE_SECTION_PRICING, type StoreCategoryId } from '../utils/storeInventory';
import { db } from './firebase';

export interface StoreSectionPriceEntry {
  priceCoins: number;
  durationDays: number;
}

export type GiftCategoryDefaultKey =
  | 'countries'
  | 'girls'
  | 'love'
  | 'custom'
  | 'occasions'
  | 'normal';

export interface AnimatedAvatarPricingConfig {
  priceCoins: number;
  durationDays: number;
  freeMinVipTier: number;
}

export const DEFAULT_ANIMATED_AVATAR_PRICING: AnimatedAvatarPricingConfig = {
  priceCoins: 300_000,
  durationDays: 30,
  freeMinVipTier: 7,
};

export interface AppPricingConfig {
  defaultGifts: Record<string, number>;
  legendaryGifts: Record<string, number>;
  categoryDefaults: Record<GiftCategoryDefaultKey, number>;
  storeSections: Record<StoreCategoryId, StoreSectionPriceEntry>;
  localFrames: Record<string, number>;
  vehicles: Record<string, number>;
  animatedAvatar: AnimatedAvatarPricingConfig;
  updatedAt?: string;
  updatedByUid?: string;
}

export interface MonthEndBonusConfig {
  enabled: boolean;
  bonusPercent: number;
  durationDays: number;
  overrideActive: boolean;
  title: string;
  rulesText: string;
  updatedAt?: string;
  updatedByUid?: string;
}

export type VipMonthEndBonusConfig = MonthEndBonusConfig;

export const GIFT_CATEGORY_LABELS_AR: Record<GiftCategoryDefaultKey, string> = {
  countries: 'هدايا البلدان',
  girls: 'هدايا البنات',
  love: 'هدايا الحب',
  custom: 'الهدايا المخصصة',
  occasions: 'هدايا المناسبات',
  normal: 'الهدايا العادية',
};

export const STORE_SECTION_LABELS_AR: Record<StoreCategoryId, string> =
  WESSAL_STORE_SECTIONS.reduce(
    (acc, sec) => {
      acc[sec.id] = sec.label;
      return acc;
    },
    {} as Record<StoreCategoryId, string>,
  );

export function formatDaysLabelAr(days: number): string {
  const d = Math.max(1, Math.floor(Number(days) || 1));
  if (d === 1) return 'يوم واحد';
  if (d === 2) return 'يومان';
  if (d <= 10) return `${d} أيام`;
  return `${d} يومًا`;
}

export function createDefaultAppPricingConfig(): AppPricingConfig {
  const defaultGifts: Record<string, number> = {};
  for (const g of GIFTS_CATALOG) {
    defaultGifts[g.id] = g.price;
  }

  const legendaryGifts: Record<string, number> = {};
  for (const item of LEGENDARY_GIFTS_ALLOWLIST) {
    legendaryGifts[item.key] = item.defaultCoins;
  }

  const categoryDefaults: Record<GiftCategoryDefaultKey, number> = {
    countries: 1000,
    girls: 1500,
    love: 1500,
    custom: 500,
    occasions: 500,
    normal: 500,
  };

  const storeSections = {} as Record<StoreCategoryId, StoreSectionPriceEntry>;
  for (const sec of WESSAL_STORE_SECTIONS) {
    const base = STORE_SECTION_PRICING[sec.id];
    storeSections[sec.id] = {
      priceCoins: base.priceCoins,
      durationDays: base.durationDays,
    };
  }

  const localFrames: Record<string, number> = {};
  for (const fr of SHOP_FRAMES) {
    localFrames[fr.id] = fr.price;
  }

  const vehicles: Record<string, number> = {};
  for (const v of SHOP_VEHICLES) {
    vehicles[v.id] = v.price;
  }

  return {
    defaultGifts,
    legendaryGifts,
    categoryDefaults,
    storeSections,
    localFrames,
    vehicles,
    animatedAvatar: { ...DEFAULT_ANIMATED_AVATAR_PRICING },
  };
}

export function createDefaultMonthEndBonusConfig(): MonthEndBonusConfig {
  return {
    enabled: true,
    bonusPercent: 20,
    durationDays: 4,
    overrideActive: false,
    title: 'عرض 20% عملات إضافية عند الشحن',
    rulesText:
      'يُفعّل هذا العرض تلقائياً خلال آخر 4 أيام من كل شهر ميلادي. أي مستخدم يقوم بالشحن خلال هذه الفترة يحصل على 20% كوينز إضافية فوق قيمة الباقة تلقائياً بمجرد اعتماد الشحن.',
  };
}

export function createDefaultVipMonthEndBonusConfig(): VipMonthEndBonusConfig {
  return {
    enabled: true,
    bonusPercent: 100,
    durationDays: 3,
    overrideActive: false,
    title: 'عرض 100% نقاط VIP إضافية عند الشحن',
    rulesText:
      'يُفعّل هذا العرض تلقائياً خلال آخر 3 أيام من كل شهر ميلادي بشكل منفصل عن عرض الكوينزات. أي مستخدم يقوم بالشحن خلال هذه الفترة يحصل على ضعف نقاط VIP (+100% إضافية) تلقائياً بمجرد اعتماد الشحن لرفع مستواه بسرعة.',
  };
}

function clampCoinPrice(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(100_000_000, Math.round(num)));
}

function clampDays(val: unknown, fallback: number): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(1, Math.min(365, Math.round(num)));
}

export function sanitizeAppPricingConfig(raw: Partial<AppPricingConfig> | null | undefined): AppPricingConfig {
  const defaults = createDefaultAppPricingConfig();
  if (!raw || typeof raw !== 'object') return defaults;

  const defaultGifts: Record<string, number> = { ...defaults.defaultGifts };
  if (raw.defaultGifts && typeof raw.defaultGifts === 'object') {
    for (const [k, v] of Object.entries(raw.defaultGifts)) {
      if (k in defaultGifts) defaultGifts[k] = clampCoinPrice(v, defaultGifts[k]);
    }
  }

  const legendaryGifts: Record<string, number> = { ...defaults.legendaryGifts };
  if (raw.legendaryGifts && typeof raw.legendaryGifts === 'object') {
    for (const [k, v] of Object.entries(raw.legendaryGifts)) {
      if (k in legendaryGifts) legendaryGifts[k] = clampCoinPrice(v, legendaryGifts[k]);
    }
  }

  const categoryDefaults: Record<GiftCategoryDefaultKey, number> = { ...defaults.categoryDefaults };
  if (raw.categoryDefaults && typeof raw.categoryDefaults === 'object') {
    for (const k of Object.keys(categoryDefaults) as GiftCategoryDefaultKey[]) {
      if (k in raw.categoryDefaults) {
        categoryDefaults[k] = clampCoinPrice(raw.categoryDefaults[k], categoryDefaults[k]);
      }
    }
  }

  const storeSections = { ...defaults.storeSections };
  if (raw.storeSections && typeof raw.storeSections === 'object') {
    for (const k of Object.keys(storeSections) as StoreCategoryId[]) {
      const entry = raw.storeSections[k];
      if (entry && typeof entry === 'object') {
        storeSections[k] = {
          priceCoins: clampCoinPrice(entry.priceCoins, storeSections[k].priceCoins),
          durationDays: clampDays(entry.durationDays, storeSections[k].durationDays),
        };
      }
    }
  }

  const localFrames: Record<string, number> = { ...defaults.localFrames };
  if (raw.localFrames && typeof raw.localFrames === 'object') {
    for (const [k, v] of Object.entries(raw.localFrames)) {
      if (k in localFrames) localFrames[k] = clampCoinPrice(v, localFrames[k]);
    }
  }

  const vehicles: Record<string, number> = { ...defaults.vehicles };
  if (raw.vehicles && typeof raw.vehicles === 'object') {
    for (const [k, v] of Object.entries(raw.vehicles)) {
      if (k in vehicles) vehicles[k] = clampCoinPrice(v, vehicles[k]);
    }
  }

  const rawAnim = raw.animatedAvatar;
  const animatedAvatar: AnimatedAvatarPricingConfig = {
    priceCoins: clampCoinPrice(rawAnim?.priceCoins, DEFAULT_ANIMATED_AVATAR_PRICING.priceCoins),
    durationDays: clampDays(rawAnim?.durationDays, DEFAULT_ANIMATED_AVATAR_PRICING.durationDays),
    freeMinVipTier: Number.isFinite(Number(rawAnim?.freeMinVipTier))
      ? Math.max(1, Math.min(10, Math.round(Number(rawAnim?.freeMinVipTier))))
      : DEFAULT_ANIMATED_AVATAR_PRICING.freeMinVipTier,
  };

  return {
    defaultGifts,
    legendaryGifts,
    categoryDefaults,
    storeSections,
    localFrames,
    vehicles,
    animatedAvatar,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : undefined,
  };
}

export function sanitizeMonthEndBonusConfig(
  raw: Partial<MonthEndBonusConfig> | null | undefined,
): MonthEndBonusConfig {
  const defaults = createDefaultMonthEndBonusConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const bonusPercent = Number.isFinite(Number(raw.bonusPercent))
    ? Math.max(0, Math.min(60, Math.round(Number(raw.bonusPercent))))
    : defaults.bonusPercent;
  const durationDays = Number.isFinite(Number(raw.durationDays))
    ? Math.max(1, Math.min(15, Math.round(Number(raw.durationDays))))
    : defaults.durationDays;
  const title =
    typeof raw.title === 'string' && raw.title.trim().length > 0
      ? raw.title.trim().slice(0, 120)
      : `عرض ${bonusPercent}% عملات إضافية عند الشحن`;
  const rulesText =
    typeof raw.rulesText === 'string' && raw.rulesText.trim().length > 0
      ? raw.rulesText.trim().slice(0, 600)
      : defaults.rulesText;

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    bonusPercent,
    durationDays,
    overrideActive: typeof raw.overrideActive === 'boolean' ? raw.overrideActive : false,
    title,
    rulesText,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : undefined,
  };
}

export function sanitizeVipMonthEndBonusConfig(
  raw: Partial<VipMonthEndBonusConfig> | null | undefined,
): VipMonthEndBonusConfig {
  const defaults = createDefaultVipMonthEndBonusConfig();
  if (!raw || typeof raw !== 'object') return defaults;
  const bonusPercent = Number.isFinite(Number(raw.bonusPercent))
    ? Math.max(0, Math.min(200, Math.round(Number(raw.bonusPercent))))
    : defaults.bonusPercent;
  const durationDays = Number.isFinite(Number(raw.durationDays))
    ? Math.max(1, Math.min(15, Math.round(Number(raw.durationDays))))
    : defaults.durationDays;
  const title =
    typeof raw.title === 'string' && raw.title.trim().length > 0
      ? raw.title.trim().slice(0, 120)
      : `عرض ${bonusPercent}% نقاط VIP إضافية عند الشحن`;
  const rulesText =
    typeof raw.rulesText === 'string' && raw.rulesText.trim().length > 0
      ? raw.rulesText.trim().slice(0, 600)
      : defaults.rulesText;

  return {
    enabled: typeof raw.enabled === 'boolean' ? raw.enabled : defaults.enabled,
    bonusPercent,
    durationDays,
    overrideActive: typeof raw.overrideActive === 'boolean' ? raw.overrideActive : false,
    title,
    rulesText,
    updatedAt: typeof raw.updatedAt === 'string' ? raw.updatedAt : undefined,
    updatedByUid: typeof raw.updatedByUid === 'string' ? raw.updatedByUid : undefined,
  };
}

export interface MonthEndBonusWindowState {
  isActiveNow: boolean;
  isWithinCalendarWindow: boolean;
  bonusPercent: number;
  durationDays: number;
  startDay: number;
  daysInMonth: number;
  targetTimestampMs: number;
  remainingMs: number;
  labelCountdown: string;
  parts: [string, string, string];
  unitMode: 'dhms' | 'hms';
}

export function computeMonthEndBonusWindow(
  cfg: MonthEndBonusConfig,
  nowMs = Date.now(),
): MonthEndBonusWindowState {
  const now = new Date(nowMs);
  const year = now.getFullYear();
  const month = now.getMonth();
  const daysInMonth = new Date(year, month + 1, 0).getDate();
  const safeDuration = Math.max(1, Math.min(daysInMonth, Math.floor(cfg.durationDays || 4)));
  const startDay = Math.max(1, daysInMonth - safeDuration + 1);

  const windowStart = new Date(year, month, startDay, 0, 0, 0, 0).getTime();
  const windowEnd = new Date(year, month + 1, 1, 0, 0, 0, 0).getTime();

  const isWithinCalendarWindow = nowMs >= windowStart && nowMs < windowEnd;
  const isActiveNow = cfg.enabled && (cfg.overrideActive || isWithinCalendarWindow);

  const targetTimestampMs = isActiveNow
    ? windowEnd
    : nowMs < windowStart
      ? windowStart
      : new Date(
          year,
          month + 1,
          Math.max(1, new Date(year, month + 2, 0).getDate() - safeDuration + 1),
          0,
          0,
          0,
          0,
        ).getTime();

  const remainingMs = Math.max(0, targetTimestampMs - nowMs);
  const totalSec = Math.floor(remainingMs / 1000);
  const days = Math.floor(totalSec / 86400);
  const hours = Math.floor((totalSec % 86400) / 3600);
  const mins = Math.floor((totalSec % 3600) / 60);
  const secs = totalSec % 60;

  const pad = (n: number) => String(Math.max(0, n)).padStart(2, '0');
  const unitMode: 'dhms' | 'hms' = days > 0 ? 'dhms' : 'hms';
  const parts: [string, string, string] =
    days > 0 ? [pad(days), pad(hours), pad(mins)] : [pad(hours), pad(mins), pad(secs)];

  return {
    isActiveNow,
    isWithinCalendarWindow,
    bonusPercent: cfg.bonusPercent,
    durationDays: safeDuration,
    startDay,
    daysInMonth,
    targetTimestampMs,
    remainingMs,
    labelCountdown: isActiveNow ? 'ينتهي بعد' : 'يبدأ بعد',
    parts,
    unitMode,
  };
}

export function subscribeAppPricingConfig(
  onData: (cfg: AppPricingConfig) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'appConfig', 'pricing'),
    (snap) => {
      if (!snap.exists()) {
        onData(createDefaultAppPricingConfig());
        return;
      }
      onData(sanitizeAppPricingConfig(snap.data() as Partial<AppPricingConfig>));
    },
    () => {
      onData(createDefaultAppPricingConfig());
    },
  );
}

export async function saveAppPricingConfig(
  uid: string,
  config: AppPricingConfig,
): Promise<void> {
  const clean = sanitizeAppPricingConfig(config);
  await setDoc(doc(db, 'appConfig', 'pricing'), {
    defaultGifts: clean.defaultGifts,
    legendaryGifts: clean.legendaryGifts,
    categoryDefaults: clean.categoryDefaults,
    storeSections: clean.storeSections,
    localFrames: clean.localFrames,
    vehicles: clean.vehicles,
    animatedAvatar: clean.animatedAvatar,
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  });
}

export function subscribeMonthEndBonusConfig(
  onData: (cfg: MonthEndBonusConfig) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'appConfig', 'monthEndBonus'),
    (snap) => {
      if (!snap.exists()) {
        onData(createDefaultMonthEndBonusConfig());
        return;
      }
      onData(sanitizeMonthEndBonusConfig(snap.data() as Partial<MonthEndBonusConfig>));
    },
    () => {
      onData(createDefaultMonthEndBonusConfig());
    },
  );
}

export async function saveMonthEndBonusConfig(
  uid: string,
  config: MonthEndBonusConfig,
): Promise<void> {
  const clean = sanitizeMonthEndBonusConfig(config);
  await setDoc(doc(db, 'appConfig', 'monthEndBonus'), {
    enabled: clean.enabled,
    bonusPercent: clean.bonusPercent,
    durationDays: clean.durationDays,
    overrideActive: clean.overrideActive,
    title: clean.title,
    rulesText: clean.rulesText,
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  });
}

export function subscribeVipMonthEndBonusConfig(
  onData: (cfg: VipMonthEndBonusConfig) => void,
): Unsubscribe {
  return onSnapshot(
    doc(db, 'appConfig', 'vipMonthEndBonus'),
    (snap) => {
      if (!snap.exists()) {
        onData(createDefaultVipMonthEndBonusConfig());
        return;
      }
      onData(sanitizeVipMonthEndBonusConfig(snap.data() as Partial<VipMonthEndBonusConfig>));
    },
    () => {
      onData(createDefaultVipMonthEndBonusConfig());
    },
  );
}

export async function saveVipMonthEndBonusConfig(
  uid: string,
  config: VipMonthEndBonusConfig,
): Promise<void> {
  const clean = sanitizeVipMonthEndBonusConfig(config);
  await setDoc(doc(db, 'appConfig', 'vipMonthEndBonus'), {
    enabled: clean.enabled,
    bonusPercent: clean.bonusPercent,
    durationDays: clean.durationDays,
    overrideActive: clean.overrideActive,
    title: clean.title,
    rulesText: clean.rulesText,
    updatedByUid: uid,
    updatedAt: serverTimestamp(),
  });
}

export function resolveStoreSectionPrice(
  pricing: AppPricingConfig | null | undefined,
  sectionId: StoreCategoryId,
): { priceCoins: number; durationDays: number; durationLabelAr: string } {
  const fallback = STORE_SECTION_PRICING[sectionId];
  const entry = pricing?.storeSections?.[sectionId];
  const priceCoins = entry?.priceCoins ?? fallback.priceCoins;
  const durationDays = entry?.durationDays ?? fallback.durationDays;
  return {
    priceCoins,
    durationDays,
    durationLabelAr: formatDaysLabelAr(durationDays),
  };
}
