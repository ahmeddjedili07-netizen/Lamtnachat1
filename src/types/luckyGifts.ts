export type LuckyGiftId =
  | 'lucky_ball'
  | 'lucky_bag'
  | 'lucky_champagne'
  | 'lucky_crown'
  | 'lucky_plane'
  | 'lucky_cup'
  | 'lucky_gold_ring'
  | 'lucky_diamond_ring';

export interface LuckyGiftCatalogItem {
  id: LuckyGiftId;
  nameAr: string;
  defaultPrice: number;
  iconType: 'image';
  imagePath: string;
  rarity: 'common' | 'rare' | 'epic' | 'legendary';
  accentColor: string;
}

export const LUCKY_GIFTS_CATALOG: LuckyGiftCatalogItem[] = [
  {
    id: 'lucky_ball',
    nameAr: 'الكرة',
    defaultPrice: 20,
    iconType: 'image',
    imagePath: '/assets/aistudio/FF777B5F-58A7-473D-940F-DED2B647448A_9b446e43.png',
    rarity: 'common',
    accentColor: '#FDE68A',
  },
  {
    id: 'lucky_bag',
    nameAr: 'الحقيبة',
    defaultPrice: 50,
    iconType: 'image',
    imagePath: '/assets/aistudio/D00A18BD-D9A1-45DF-97D8-4CE47C3B0E0B_b34e0ccc.png',
    rarity: 'common',
    accentColor: '#C084FC',
  },
  {
    id: 'lucky_champagne',
    nameAr: 'شمبانيا',
    defaultPrice: 100,
    iconType: 'image',
    imagePath: '/assets/aistudio/8C5BCE60-9437-4BBD-AB83-F5E7DD157F39_86009bd7.png',
    rarity: 'rare',
    accentColor: '#F59E0B',
  },
  {
    id: 'lucky_crown',
    nameAr: 'التاج',
    defaultPrice: 150,
    iconType: 'image',
    imagePath: '/assets/aistudio/FB447C6E-BB86-4F55-A65E-D3039E6308C0_5845619a.png',
    rarity: 'rare',
    accentColor: '#FACC15',
  },
  {
    id: 'lucky_plane',
    nameAr: 'الطيارة',
    defaultPrice: 200,
    iconType: 'image',
    imagePath: '/assets/aistudio/B82D4A92-CD8F-47F5-B6BE-B8D08A82C45A_5f502b68.png',
    rarity: 'epic',
    accentColor: '#FCD34D',
  },
  {
    id: 'lucky_cup',
    nameAr: 'الكأس',
    defaultPrice: 300,
    iconType: 'image',
    imagePath: '/assets/aistudio/C8846C0D-0FCC-4C29-99DF-2F567F47F70F_22be778d.png',
    rarity: 'epic',
    accentColor: '#38BDF8',
  },
  {
    id: 'lucky_gold_ring',
    nameAr: 'الخاتم الذهبي',
    defaultPrice: 500,
    iconType: 'image',
    imagePath: '/assets/aistudio/FD6E7EA9-B701-4ABB-B817-E452401F53B1_1d76f440.png',
    rarity: 'legendary',
    accentColor: '#F59E0B',
  },
  {
    id: 'lucky_diamond_ring',
    nameAr: 'خاتم الألماس',
    defaultPrice: 1000,
    iconType: 'image',
    imagePath: '/assets/aistudio/C73030E4-8FBC-49F2-8368-2CAAF13D4957_50d55600.png',
    rarity: 'legendary',
    accentColor: '#60A5FA',
  },
];

export const LUCKY_GIFT_BY_ID: Record<LuckyGiftId, LuckyGiftCatalogItem> = LUCKY_GIFTS_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<LuckyGiftId, LuckyGiftCatalogItem>,
);

export function createDefaultLuckyPrices(): Record<LuckyGiftId, number> {
  return LUCKY_GIFTS_CATALOG.reduce(
    (acc, item) => {
      acc[item.id] = item.defaultPrice;
      return acc;
    },
    {} as Record<LuckyGiftId, number>,
  );
}

export function sanitizeLuckyPrices(
  raw?: Partial<Record<string, number>> | null,
): Record<LuckyGiftId, number> {
  const clean = createDefaultLuckyPrices();
  if (!raw || typeof raw !== 'object') return clean;
  for (const item of LUCKY_GIFTS_CATALOG) {
    const val = Number(raw[item.id]);
    if (Number.isFinite(val) && val >= 1 && val <= 10_000_000) {
      clean[item.id] = Math.floor(val);
    }
  }
  return clean;
}

export interface LuckyGiftConfig {
  enabled: boolean;
  winRatePercent: number; // 0..100
  prices: Record<LuckyGiftId, number>;
  updatedAt: string;
  updatedByUid?: string;
}

export interface LuckyRecipientSnapshot {
  uid: string;
  accountId?: string;
  name: string;
  avatar?: string;
  seatNum: number;
}

export interface LuckyDrawRecord {
  drawId: string;
  requestId: string;
  roomId: string;
  senderUid: string;
  senderName: string;
  senderAvatar?: string;
  recipients: LuckyRecipientSnapshot[];
  giftId: LuckyGiftId;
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
  createdAt: string;
}

export interface LuckyDrawApiResponse {
  ok: boolean;
  duplicate?: boolean;
  draw?: LuckyDrawRecord;
  error?: string;
}

export interface LuckyConfigApiResponse {
  ok: boolean;
  config: LuckyGiftConfig;
  recentWinners: LuckyDrawRecord[];
  error?: string;
}

export const DEFAULT_LUCKY_MULTIPLIERS: { multiplier: number; weight: number }[] = [
  { multiplier: 2, weight: 52 },
  { multiplier: 5, weight: 28 },
  { multiplier: 10, weight: 13 },
  { multiplier: 20, weight: 5 },
  { multiplier: 50, weight: 1.6 },
  { multiplier: 100, weight: 0.4 },
];

export type LuckySystemMode = 'house_profit' | 'balanced' | 'player_win' | 'manual';

export interface LuckyPolicyConfig {
  mode: LuckySystemMode;
  targetRtpPercent: number; // 0..300 (e.g. 75 = app keeps 25% profit; 125 = players profit 25% avg)
  strictPoolGuard: boolean; // Enforce hard cycle budget so payouts never exceed allowed RTP pool
  poolSeedCoins: number;    // Optional starting reserve coins for early wins inside the guarded pool
}

export interface LuckyPoolStats {
  cycleStartedAt: string;
  poolWagered: number;
  poolPaid: number;
  poolNetAppProfit: number;     // poolWagered - poolPaid (+ profit for app, - loss)
  poolActualRtpPercent: number; // poolPaid / poolWagered * 100
  allowedBudgetTotal: number;   // Math.floor(poolWagered * targetRtp/100) + poolSeedCoins
  availablePoolCoins: number;   // Math.max(0, allowedBudgetTotal - poolPaid)
  cappedWinsCount: number;      // Times the strict guard stepped down or blocked a payout
}

export const LUCKY_MIN_WIN_RATE = 0;
export const LUCKY_MAX_WIN_RATE = 60;
export const LUCKY_MIN_APP_PROFIT = 0;
export const LUCKY_MAX_APP_PROFIT = 60;
export const LUCKY_MIN_RTP = 100 - LUCKY_MAX_APP_PROFIT; // 40%
export const LUCKY_MAX_RTP = 100 - LUCKY_MIN_APP_PROFIT; // 100%

export const DEFAULT_LUCKY_POLICY: LuckyPolicyConfig = {
  mode: 'balanced',
  targetRtpPercent: 75, // 25% app profit (inside 10%..60%)
  strictPoolGuard: true,
  poolSeedCoins: 0,
};

export const LUCKY_SYSTEM_MODE_PRESETS: Record<
  Exclude<LuckySystemMode, 'manual'>,
  {
    labelAr: string;
    descAr: string;
    winRatePercent: number;
    targetRtpPercent: number;
    strictPoolGuard: boolean;
  }
> = {
  player_win: {
    labelAr: 'ربح خفيف (10%)',
    descAr: 'أعلى عائد للاعبين (90% للاعبين / 10% للتطبيق)',
    winRatePercent: 28,
    targetRtpPercent: 90,
    strictPoolGuard: true,
  },
  balanced: {
    labelAr: 'ربح متوازن (25%)',
    descAr: 'متوازن وآمن (75% للاعبين / 25% للتطبيق)',
    winRatePercent: 20,
    targetRtpPercent: 75,
    strictPoolGuard: true,
  },
  house_profit: {
    labelAr: 'ربح مرتفع (45%)',
    descAr: 'هامش ربح أعلى للتطبيق (55% للاعبين / 45% للتطبيق)',
    winRatePercent: 14,
    targetRtpPercent: 55,
    strictPoolGuard: true,
  },
};

export function computeAverageLuckyMultiplier(): number {
  const totalWeight = DEFAULT_LUCKY_MULTIPLIERS.reduce((sum, m) => sum + m.weight, 0);
  if (totalWeight <= 0) return 0;
  return (
    DEFAULT_LUCKY_MULTIPLIERS.reduce((sum, m) => sum + m.multiplier * m.weight, 0) / totalWeight
  );
}

export function computeTheoreticalRtpPercent(winRatePercent: number): number {
  const avgMult = computeAverageLuckyMultiplier();
  return Math.round(Math.max(0, Math.min(100, winRatePercent)) * avgMult * 10) / 10;
}

