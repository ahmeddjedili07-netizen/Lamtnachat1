import type { AppState, CountryCode } from '../types/app';
import { ARAB_AND_TURKEY_COUNTRIES } from './countries';

export const LEGACY_PLAIN_ROOM_BG = '/src/assets/images/voice_room_stage_1798445550034.jpg';

export const APP_IMAGES = {
  royalStage: '/src/assets/images/royal_profile_stage_1798445548381.jpg',
  lionRoomBg: '/src/assets/images/royal_leaderboard_lions_stage_1798674201336.jpg',
  voiceRoomStage: '/src/assets/images/royal_leaderboard_lions_stage_1798674201336.jpg',
  eaglePurpleBg: '/src/assets/images/eagle_purple_bg_1798445550003.jpg',
  loginCollageBg: '/src/assets/images/login_collage_clean_1798460419659.jpg',
  svipWarriorLion: '/src/assets/images/svip_warrior_lion_1798446688408.jpg',
  svipKnightWolf: '/src/assets/images/svip_knight_wolf_1798445548891.jpg',
  turkiAvatar: '/src/assets/images/turki_avatar_1798445547949.jpg',
  turkiCover: '/src/assets/images/turki_cover_banner_1798445549043.jpg',
  roomFriends: '/src/assets/images/room_cover_friends_1798447278151.jpg',
  roomCouple: '/src/assets/images/room_cover_couple_1798447278761.jpg',
  roomMusic: '/src/assets/images/room_cover_music_1798447278891.jpg',
  roomWoman: '/src/assets/images/room_cover_woman_1798447279859.jpg',
  roomPoetry: '/src/assets/images/room_cover_poetry_1798447294357.jpg',
  roomLounge: '/src/assets/images/room_cover_lounge_1798447294912.jpg',
} as const;

export const COUNTRY_META = ARAB_AND_TURKEY_COUNTRIES.reduce(
  (acc, item) => {
    acc[item.code] = { nameAr: item.nameAr, nameEn: item.nameEn, dialCode: item.dialCode };
    return acc;
  },
  {} as Record<CountryCode, { nameAr: string; nameEn: string; dialCode: string }>
);

export interface OfficialCoinPackage {
  id: string;
  order: number;
  coins: number;
  vipPoints: number;
  priceUsd: number;
  price: string;
}

/** 8 Official Coin & VIP Recharge Packages (exact 1,000 Coins = 1 VIP Point) */
export const RECHARGE_PACKAGES: OfficialCoinPackage[] = [
  { id: 'pkg-250k', order: 1, coins: 250_000, vipPoints: 250, priceUsd: 5, price: '$5' },
  { id: 'pkg-500k', order: 2, coins: 500_000, vipPoints: 500, priceUsd: 10, price: '$10' },
  { id: 'pkg-1m', order: 3, coins: 1_000_000, vipPoints: 1_000, priceUsd: 20, price: '$20' },
  { id: 'pkg-2m', order: 4, coins: 2_000_000, vipPoints: 2_000, priceUsd: 40, price: '$40' },
  { id: 'pkg-5m', order: 5, coins: 5_000_000, vipPoints: 5_000, priceUsd: 100, price: '$100' },
  { id: 'pkg-10m', order: 6, coins: 10_000_000, vipPoints: 10_000, priceUsd: 200, price: '$200' },
  { id: 'pkg-20m', order: 7, coins: 20_000_000, vipPoints: 20_000, priceUsd: 400, price: '$400' },
  { id: 'pkg-50m', order: 8, coins: 50_000_000, vipPoints: 50_000, priceUsd: 1000, price: '$1,000' },
];

export interface LevelTierSpec {
  level: number;
  range: string;
  primary: string;
  secondary: string;
  accent: string;
  shape: string;
}

export const CHARM_TIERS: LevelTierSpec[] = [
  { level: 1, range: 'Lv.1–9', primary: '#9333EA', secondary: '#4C1D95', accent: '#E9D5FF', shape: 'diamond' },
  { level: 10, range: 'Lv.10–19', primary: '#C026D3', secondary: '#701A75', accent: '#F5D0FE', shape: 'crest' },
  { level: 20, range: 'Lv.20–29', primary: '#E11D48', secondary: '#881337', accent: '#FECDD3', shape: 'wing' },
  { level: 30, range: 'Lv.30–39', primary: '#D97706', secondary: '#78350F', accent: '#FDE68A', shape: 'crown' },
  { level: 40, range: 'Lv.40–49', primary: '#7C3AED', secondary: '#3B0764', accent: '#FFD700', shape: 'shield' },
  { level: 50, range: 'Lv.50–59', primary: '#DB2777', secondary: '#500724', accent: '#FDE047', shape: 'star' },
  { level: 60, range: 'Lv.60–79', primary: '#0891B2', secondary: '#164E63', accent: '#CFFAFE', shape: 'royal' },
  { level: 80, range: 'Lv.80+', primary: '#B45309', secondary: '#451A03', accent: '#FFF3B0', shape: 'phoenix' },
];

export const WEALTH_TIERS: LevelTierSpec[] = [
  { level: 1, range: 'Lv.1–9', primary: '#059669', secondary: '#064E3B', accent: '#A7F3D0', shape: 'diamond' },
  { level: 10, range: 'Lv.10–19', primary: '#0D9488', secondary: '#134E4A', accent: '#99F6E4', shape: 'crest' },
  { level: 20, range: 'Lv.20–29', primary: '#2563EB', secondary: '#1E3A8A', accent: '#BFDBFE', shape: 'wing' },
  { level: 30, range: 'Lv.30–39', primary: '#4F46E5', secondary: '#312E81', accent: '#C7D2FE', shape: 'crown' },
  { level: 40, range: 'Lv.40–49', primary: '#D97706', secondary: '#78350F', accent: '#FDE68A', shape: 'shield' },
  { level: 50, range: 'Lv.50–59', primary: '#B91C1C', secondary: '#450A0A', accent: '#FCA5A5', shape: 'star' },
  { level: 60, range: 'Lv.60–79', primary: '#7C3AED', secondary: '#2E1065', accent: '#FFD700', shape: 'royal' },
  { level: 80, range: 'Lv.80+', primary: '#B45309', secondary: '#451A03', accent: '#FFF3B0', shape: 'phoenix' },
];

export const VIP_TIERS_DATA = [
  { tier: 1, label: 'VIP 1', price: '500 نقطة' },
  { tier: 2, label: 'VIP 2', price: '2,000 نقطة' },
  { tier: 3, label: 'VIP 3', price: '4,000 نقطة' },
  { tier: 4, label: 'VIP 4', price: '10,000 نقطة' },
  { tier: 5, label: 'VIP 5', price: '20,000 نقطة' },
  { tier: 6, label: 'VIP 6', price: '30,000 نقطة' },
  { tier: 7, label: 'VIP 7', price: '80,000 نقطة' },
  { tier: 8, label: 'VIP 8', price: '100,000 نقطة' },
  { tier: 9, label: 'VIP 9', price: '300,000 نقطة' },
  { tier: 10, label: 'VIP 10', price: '500,000 نقطة' },
];

export const SHOP_FRAMES = [
  { id: 'frame-violet', name: 'إطار البنفسج الملكي', price: 100_000, duration: '7 أيام' },
  { id: 'frame-gold', name: 'إطار التاج الذهبي', price: 100_000, duration: '7 أيام' },
  { id: 'frame-sapphire', name: 'إطار الياقوت الأزرق', price: 100_000, duration: '7 أيام' },
  { id: 'frame-emerald', name: 'إطار الزمرد الفاخر', price: 100_000, duration: '7 أيام' },
];

export const SHOP_VEHICLES = [
  { id: 'veh-supercar', name: 'سيارة السوبر كار السوداء', price: 350_000, duration: '5 أيام' },
  { id: 'veh-moto', name: 'الدراجة الزرقاء النفاثة', price: 350_000, duration: '5 أيام' },
];

export const GIFTS_CATALOG = [
  { id: 'rose', name: 'وردة', price: 10 },
  { id: 'ring', name: 'خاتم', price: 100 },
  { id: 'crown', name: 'تاج', price: 500 },
  { id: 'car', name: 'سيارة', price: 1500 },
  { id: 'lamp', name: 'فانوس', price: 200 },
  { id: 'bouquet', name: 'باقة ورد', price: 300 },
  { id: 'firework', name: 'ألعاب نارية', price: 1000 },
];

export const SYSTEM_MESSAGES: {
  id: string;
  time: string;
  text: string;
  isLevelCard?: boolean;
}[] = [];

export const INITIAL_STATE: AppState = {
  profile: {
    name: 'مستخدم لمتنا',
    id: '',
    accountId: '',
    age: 24,
    gender: 'male',
    country: 'DZ',
    countryName: 'Algeria',
    birthDate: '2000-01-01',
    bio: '',
    avatar: '',
    cover: '',
    charmLevel: 1,
    charmNeededXp: 1000,
    wealthLevel: 1,
    wealthNeededXp: 1000,
    vipTier: 0,
    vipDaysLeft: 0,
    vipTotalDays: 30,
    followingCount: 0,
    followersCount: 0,
    friendsCount: 0,
    visitorsCount: 0,
    showDualRelationAvatars: true,
    showRelationAnimations: true,
    album: [],
    agencyName: 'وكالة لمتنا الرسمية',
    agencyId: 'LMT-001',
  },
  coins: 0,
  diamonds: 0,
  invoices: [],
  vipSettings: {
    incognitoBrowsing: false,
    avoidKick: false,
    incognitoRooms: false,
    forbidFollow: false,
    doNotDisturb: false,
  },
  vipSystem: {
    currentTier: 0,
    vipPoints: 0,
    tierExpirations: {},
    processedRequestIds: [],
    auditLogs: [],
  },
  language: 'ar',
  blacklist: [],
  following: [],
  followers: [],
  friends: [],
  visitors: [],
  threads: [],
  recentSearchIds: [],
  roomState: {
    roomName: 'غرفة لمتنا الملكية',
    roomCover: '',
    roomBackground: APP_IMAGES.lionRoomBg,
    roomTopic: 'ترحيب ودردشة',
    roomTopicDesc: 'أهلاً وسهلاً بكم في غرفتنا الصوتية',
    roomTag: 'Party',
    micLayout: 9,
    micAppearance: 'mic',
    isLocked: false,
    lockPin: '',
    giftEffects: true,
    publicScreenFloating: true,
    giftSounds: true,
    textChatEnabled: true,
    pkMode: null,
    seatOccupants: {},
    lockedSeats: [],
    admins: [],
    bannedUsers: [],
    logs: [],
  },
  customRoomCovers: {},
  ownedFrames: [],
  activeFrameId: '',
  ownedVehicles: [],
};
