import { ref, listAll, getDownloadURL, type StorageReference } from 'firebase/storage';
import { resolveStorageProxyOrDirect } from '../lib/apiConfig';
import { storage } from '../lib/firebase';
import {
  enqueueEncryptedMediaPrefetch,
  getHotCatalogSync,
  loadEncryptedCatalog,
  saveEncryptedCatalog,
} from './secureMediaCache';

export type WessalAssetKind = 'image' | 'video' | 'svga' | 'audio' | 'other';

export interface LegendaryGiftSpec {
  key: string;
  displayName: string;
  arabicLabel: string;
  defaultCoins: number;
}

/**
 * Full catalog of known legendary gifts inside Gift / Légendaire (ordered with user's top picks first).
 * ALL real folders found in Firebase Storage inside Légendaire are loaded — nothing is excluded.
 */
export const LEGENDARY_GIFTS_ALLOWLIST: LegendaryGiftSpec[] = [
  { key: 'billionaire_car', displayName: 'billionaire_car', arabicLabel: 'سيارة الملياردير', defaultCoins: 50000 },
  { key: 'rocket_super', displayName: 'rocket_super', arabicLabel: 'الصاروخ الخارق', defaultCoins: 45000 },
  { key: 'iron_man', displayName: 'iron_man', arabicLabel: 'آيرون مان', defaultCoins: 60000 },
  { key: 'simba', displayName: 'simba', arabicLabel: 'سيمبا الأسد', defaultCoins: 55000 },
  { key: 'legendary_ice_lion', displayName: 'legendary_ice_lion', arabicLabel: 'الأسد الأسطوري', defaultCoins: 85000 },
  { key: 'space_ship', displayName: 'space_ship', arabicLabel: 'المركبة الفضائية', defaultCoins: 100000 },
  { key: 'super_ship', displayName: 'super_ship', arabicLabel: 'السفينة الخارقة', defaultCoins: 90000 },
  { key: 'millionaire_man', displayName: 'millionaire_man', arabicLabel: 'رجل المليونير', defaultCoins: 70000 },
  { key: 'legendary_dragon', displayName: 'legendary_dragon', arabicLabel: 'التنين الأسطوري', defaultCoins: 90000 },
  { key: 'red_dragon', displayName: 'red_dragon', arabicLabel: 'التنين الأحمر', defaultCoins: 75000 },
  { key: 'cobra', displayName: 'cobra', arabicLabel: 'الكوبرا الذهبية', defaultCoins: 35000 },
  { key: 'dinosaur', displayName: 'dinosaur', arabicLabel: 'الديناصور الملكي', defaultCoins: 40000 },
  { key: 'rolls_royce', displayName: 'rolls_royce', arabicLabel: 'رولز رويس', defaultCoins: 80000 },
  { key: 'golden_lion', displayName: 'golden_lion', arabicLabel: 'الأسد الذهبي', defaultCoins: 65000 },
  { key: 'fire_tiger', displayName: 'fire_tiger', arabicLabel: 'نمر النار', defaultCoins: 55000 },
  { key: 'king_throne_gift', displayName: 'king_throne_gift', arabicLabel: 'عرش الملك', defaultCoins: 95000 },
  { key: 'legendary_thunder_jet', displayName: 'legendary_thunder_jet', arabicLabel: 'طائرة الرعد', defaultCoins: 80000 },
  { key: 'man_and_eagle', displayName: 'man_and_eagle', arabicLabel: 'الفارس والنسر', defaultCoins: 60000 },
  { key: 'business_queen', displayName: 'business_queen', arabicLabel: 'ملكة الأعمال', defaultCoins: 45000 },
  { key: 'car_race', displayName: 'car_race', arabicLabel: 'سباق السيارات', defaultCoins: 40000 },
  { key: 'queen', displayName: 'queen', arabicLabel: 'الملكة', defaultCoins: 65000 },
  { key: 'wealthy_man', displayName: 'wealthy_man', arabicLabel: 'الرجل الثري', defaultCoins: 65000 },
];

export interface WessalStorageItem {
  name: string;
  fullPath: string;
  url: string;
  kind: WessalAssetKind;
  /** Cleaned Arabic or friendly label derived from the gift's subfolder or country name. */
  displayNameAr?: string;
  /** Immediate parent subfolder name when stored inside a gift folder (e.g., Algeria, ROCKET, Princess). */
  folderName?: string;
  /** Optional thumbnail preview URL if the gift folder contains both a preview image and a video. */
  previewUrl?: string;
  previewKind?: WessalAssetKind;
  /** Optional synced audio track (e.g. audio.mp3) stored inside the same gift folder. */
  audioUrl?: string;
  legendarySpec?: LegendaryGiftSpec | null;
}

export interface LegendaryScanReport {
  rootStatus: string;
  rootFolders: string[];
  legendaryRootsFound: string[];
  subfoldersInLegendary: string[];
  rawLegendaryCount: number;
  sampledPaths: string[];
  skippedFiles: string[];
  downloadErrors: string[];
  folderIssues: string[];
  blockedPaths: string[];
}

export interface WessalFolderListing {
  path: string;
  folders: { name: string; fullPath: string }[];
  items: WessalStorageItem[];
  status: 'ok' | 'empty' | 'unauthorized' | 'error';
  errorMessage?: string;
  downloadErrors?: string[];
}

export interface StoreSectionConfig {
  id: 'frames' | 'entries' | 'relationships' | 'waves' | 'noble' | 'bundles' | 'banners' | 'emojis';
  label: string;
  subtitle: string;
  candidates: string[];
}

export const WESSAL_STORE_SECTIONS: StoreSectionConfig[] = [
  {
    id: 'frames',
    label: 'الإطارات',
    subtitle: 'store/frames',
    candidates: ['store/frames', 'Store/Frames', 'Frames', 'frames', 'Frame', 'frame'],
  },
  {
    id: 'entries',
    label: 'الدخوليات',
    subtitle: 'store/entries · vip_entries',
    candidates: ['store/entries', 'vip_entries', 'Store/Entries', 'Entries', 'entries', 'entry_effects'],
  },
  {
    id: 'relationships',
    label: 'العلاقات',
    subtitle: 'store/relationships',
    candidates: ['store/relationships', 'Store/Relationships', 'Relationships', 'relationships', 'relations'],
  },
  {
    id: 'waves',
    label: 'موجات الصوت',
    subtitle: 'store/voice_waves (بصري فقط)',
    candidates: ['store/voice_waves', 'Store/Voice Waves', 'Voice Waves', 'voice_waves', 'mic_waves'],
  },
  {
    id: 'noble',
    label: 'النوبل',
    subtitle: 'nobel (قراءة عامة)',
    candidates: ['nobel', 'NOBEL', 'Noble', 'noble', 'Nobles', 'nobles'],
  },
  {
    id: 'bundles',
    label: 'الباقات',
    subtitle: 'bundles',
    candidates: ['bundles', 'Bundles'],
  },
  {
    id: 'banners',
    label: 'البانرات',
    subtitle: 'ranking_banners · legendary_banners',
    candidates: ['ranking_banners', 'legendary_banners', 'banners'],
  },
  {
    id: 'emojis',
    label: 'الرموز التعبيرية',
    subtitle: 'Emojis',
    candidates: ['Emojis', 'emojis', 'Emoji', 'emoji', 'reactions'],
  },
];

export type GiftCategoryId =
  | 'legendary'
  | 'countries'
  | 'custom'
  | 'girls'
  | 'love'
  | 'lucky'
  | 'occasions'
  | 'normal';

export interface GiftCategoryConfig {
  id: GiftCategoryId;
  label: string;
  candidates: string[];
}

export const WESSAL_GIFT_CATEGORIES: GiftCategoryConfig[] = [
  {
    id: 'legendary',
    label: 'الأسطورية',
    candidates: [
      'gifts/legenadry',
      'gifts/legendary',
      'gifts/Légendaire',
      'Gift/Légendaire',
      'Gifts/Légendaire',
      'gifts/Legendaire',
      'Gift/Legendaire',
      'Gift/legendary',
      'Légendaire',
      'Legendaire',
      'legendary',
      'Legendary',
    ],
  },
  {
    id: 'girls',
    label: 'البنات',
    candidates: [
      'gifts/girl',
      'gifts/girls',
      'Gift/girl',
      'Gift/girls',
      'Gifts/girl',
      'Gifts/girls',
      'girl',
      'Girl',
      'girls',
      'Girls',
    ],
  },
  {
    id: 'love',
    label: 'الحب',
    candidates: ['gifts/love', 'Gift/love', 'Gifts/love', 'love', 'Love'],
  },
  {
    id: 'countries',
    label: 'البلدان',
    candidates: [
      'gifts/country',
      'gifts/countries',
      'Gift/country',
      'Gift/countries',
      'Gifts/country',
      'Gifts/countries',
      'country',
      'Country',
      'countries',
      'Countries',
    ],
  },
  {
    id: 'custom',
    label: 'المخصصة',
    candidates: ['gifts/custom', 'Gift/custom', 'Gifts/custom', 'custom', 'Custom'],
  },
  {
    id: 'lucky',
    label: 'الحظ',
    candidates: ['gifts/lucky', 'Gift/lucky', 'Gifts/lucky', 'lucky', 'Lucky'],
  },
  {
    id: 'occasions',
    label: 'المناسبات',
    candidates: ['gifts/occasions', 'Gift/occasions', 'Gifts/occasions', 'occasions', 'Occasions'],
  },
  {
    id: 'normal',
    label: 'عادية',
    candidates: ['gifts/normal', 'Gift/normal', 'gifts', 'Gift', 'Gifts', 'gift', 'normal'],
  },
];

const COUNTRY_AR_DICTIONARY: Array<{ match: string[]; ar: string }> = [
  { match: ['algeria', 'algerie', 'alg', 'dz', 'الجزائر', 'جزائر', 'التيريا'], ar: 'الجزائر' },
  { match: ['egypt', 'egypte', 'misr', 'eg', 'مصر'], ar: 'مصر' },
  { match: ['morocco', 'maroc', 'ma', 'المغرب', 'مغرب'], ar: 'المغرب' },
  { match: ['tunisia', 'tunisie', 'tn', 'تونس'], ar: 'تونس' },
  { match: ['saudi', 'ksa', 'arabie', 'saoudite', 'sa', 'السعودية', 'سعودية'], ar: 'السعودية' },
  { match: ['uae', 'emirates', 'emirats', 'dubai', 'ae', 'الإمارات', 'الامارات'], ar: 'الإمارات' },
  { match: ['iraq', 'irak', 'iq', 'العراق', 'عراق'], ar: 'العراق' },
  { match: ['jordan', 'jordanie', 'jo', 'الأردن', 'الاردن'], ar: 'الأردن' },
  { match: ['lebanon', 'liban', 'lb', 'لبنان'], ar: 'لبنان' },
  { match: ['syria', 'syrie', 'sy', 'سوريا'], ar: 'سوريا' },
  { match: ['palestine', 'ps', 'فلسطين'], ar: 'فلسطين' },
  { match: ['yemen', 'ye', 'اليمن', 'يمن'], ar: 'اليمن' },
  { match: ['libya', 'libye', 'ly', 'ليبيا'], ar: 'ليبيا' },
  { match: ['sudan', 'soudan', 'sd', 'السودان', 'سودان'], ar: 'السودان' },
  { match: ['kuwait', 'koweit', 'kw', 'الكويت', 'كويت'], ar: 'الكويت' },
  { match: ['qatar', 'qa', 'قطر'], ar: 'قطر' },
  { match: ['bahrain', 'bahrein', 'bh', 'البحرين', 'بحرين'], ar: 'البحرين' },
  { match: ['oman', 'om', 'عمان', 'عُمان'], ar: 'عُمان' },
  { match: ['mauritania', 'mauritanie', 'mr', 'موريتانيا'], ar: 'موريتانيا' },
  { match: ['somalia', 'somalie', 'so', 'الصومال'], ar: 'الصومال' },
  { match: ['djibouti', 'dj', 'جيبوتي'], ar: 'جيبوتي' },
  { match: ['comoros', 'comores', 'km', 'جزر القمر'], ar: 'جزر القمر' },
  { match: ['turkey', 'turquie', 'turkiye', 'tr', 'تركيا'], ar: 'تركيا' },
  { match: ['france', 'fr', 'فرنسا'], ar: 'فرنسا' },
  { match: ['usa', 'america', 'unitedstates', 'etatsunis', 'أمريكا', 'امريكا'], ar: 'أمريكا' },
  { match: ['uk', 'england', 'britain', 'بريطانيا'], ar: 'بريطانيا' },
  { match: ['germany', 'allemagne', 'de', 'ألمانيا', 'المانيا'], ar: 'ألمانيا' },
  { match: ['spain', 'espagne', 'es', 'إسبانيا', 'اسبانيا'], ar: 'إسبانيا' },
  { match: ['italy', 'italie', 'it', 'إيطاليا', 'ايطاليا'], ar: 'إيطاليا' },
  { match: ['brazil', 'bresil', 'br', 'البرازيل'], ar: 'البرازيل' },
  { match: ['canada', 'ca', 'كندا'], ar: 'كندا' },
];

export function translateCountryFolderToArabic(raw: string): string | null {
  const norm = raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\.[^/.]+$/, '')
    .replace(/[^a-z0-9\u0600-\u06ff]+/g, '');
  if (!norm) return null;
  for (const entry of COUNTRY_AR_DICTIONARY) {
    if (entry.match.some((m) => norm === m || (m.length >= 4 && norm.includes(m)))) {
      return entry.ar;
    }
  }
  return null;
}

const GENERIC_MEDIA_BASENAMES = new Set([
  'video',
  'animation',
  'anim',
  'gift',
  'effect',
  'media',
  'preview',
  'thumb',
  'thumbnail',
  'icon',
  'cover',
  'image',
  'img',
  'main',
  'file',
  'output',
  'final',
  'mp4',
  'svga',
]);

const CATEGORY_FOLDER_NAMES = new Set([
  'gift',
  'gifts',
  'assets',
  'legendaire',
  'legendary',
  'legenadry',
  'legandary',
  'legendery',
  'legend',
  'girl',
  'girls',
  'love',
  'country',
  'countries',
  'custom',
  'lucky',
  'occasion',
  'occasions',
  'normal',
]);

/**
 * Returns the gift root folder immediately below the category folder
 * (e.g. gifts/country/Algeria/video/algeria.mp4 -> { folderName: "Algeria", groupKey: "gifts/country/Algeria" }).
 * This guarantees images and videos inside nested subfolders of the same gift ALWAYS merge into 1 video gift.
 */
function extractGiftFolderInfo(fullPath: string): { folderName: string; groupKey: string } | null {
  const parts = fullPath.split('/').filter(Boolean);
  if (parts.length < 2) return null;
  const dirs = parts.slice(0, -1);

  const normalizeSeg = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim();

  // Walk from root to find the last category segment, then pick the segment immediately after it
  let lastCatIdx = -1;
  for (let i = 0; i < dirs.length; i++) {
    if (CATEGORY_FOLDER_NAMES.has(normalizeSeg(dirs[i]))) {
      lastCatIdx = i;
    }
  }

  if (lastCatIdx >= 0 && lastCatIdx + 1 < dirs.length) {
    const giftDirIdx = lastCatIdx + 1;
    const folderName = dirs[giftDirIdx];
    const groupKey = dirs.slice(0, giftDirIdx + 1).join('/');
    return { folderName, groupKey };
  }

  // Fallback: immediate parent if not itself a category folder
  const parent = dirs[dirs.length - 1];
  if (CATEGORY_FOLDER_NAMES.has(normalizeSeg(parent))) return null;
  return { folderName: parent, groupKey: dirs.join('/') };
}

function cleanGiftLabel(raw: string): string {
  return raw.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim();
}

export function normalizeGiftKey(name: string): string {
  const withoutExt = name.replace(/\.[^/.]+$/, '');
  return withoutExt.toLowerCase().replace(/[^a-z0-9]/g, '');
}

export function matchLegendaryGift(fileNameOrPath: string): LegendaryGiftSpec | null {
  if (!fileNameOrPath) return null;
  const segments = fileNameOrPath
    .split('/')
    .map((s) => normalizeGiftKey(s))
    .filter(Boolean);
  if (segments.length === 0) return null;

  const exactAliasGroups: Record<string, string[]> = {
    billionaire_car: ['billionairecar'],
    rocket_super: ['rocketsuper', 'rocket'],
    iron_man: ['ironman'],
    simba: ['simba'],
    legendary_ice_lion: ['legendaryicelion', 'icelion'],
    space_ship: ['spaceship', 'spacechip'],
    super_ship: ['supership'],
    millionaire_man: ['millionaireman', 'millionaire'],
    legendary_dragon: ['legendarydragon'],
    red_dragon: ['reddragon'],
    cobra: ['cobra'],
    dinosaur: ['dinosaur', 'dinasour'],
    rolls_royce: ['rollsroyce'],
    golden_lion: ['goldenlion'],
    fire_tiger: ['firetiger'],
    king_throne_gift: ['kingthronegift', 'kingthrone'],
    legendary_thunder_jet: ['legendarythunderjet', 'thunderjet'],
    man_and_eagle: ['manandeagle'],
    business_queen: ['businessqueen'],
    car_race: ['carrace'],
    queen: ['queen'],
    wealthy_man: ['wealthyman'],
  };

  for (const seg of segments) {
    const exactMatch = LEGENDARY_GIFTS_ALLOWLIST.find((spec) => {
      const target = normalizeGiftKey(spec.key);
      if (seg === target) return true;
      const aliases = exactAliasGroups[spec.key] || [];
      return aliases.includes(seg);
    });
    if (exactMatch) return exactMatch;
  }

  return null;
}

export function detectWessalAssetKind(fileName: string): WessalAssetKind {
  const lower = fileName.toLowerCase().split('?')[0];
  if (
    lower.endsWith('.mp4') ||
    lower.endsWith('.m4v') ||
    lower.endsWith('.webm') ||
    lower.endsWith('.mov') ||
    lower.endsWith('.ogv') ||
    lower.endsWith('.3gp') ||
    lower.endsWith('.mkv')
  ) {
    return 'video';
  }
  if (lower.endsWith('.svga')) return 'svga';
  if (
    lower.endsWith('.png') ||
    lower.endsWith('.jpg') ||
    lower.endsWith('.jpeg') ||
    lower.endsWith('.webp') ||
    lower.endsWith('.gif') ||
    lower.endsWith('.svg')
  ) {
    return 'image';
  }
  if (
    lower.endsWith('.mp3') ||
    lower.endsWith('.wav') ||
    lower.endsWith('.m4a') ||
    lower.endsWith('.aac') ||
    lower.endsWith('.ogg')
  ) {
    return 'audio';
  }
  return 'other';
}

function classifyError(err: unknown): { status: 'unauthorized' | 'error'; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  const code = (err as { code?: string })?.code || '';
  if (
    code === 'storage/unauthorized' ||
    code === 'storage/unauthenticated' ||
    raw.includes('unauthorized') ||
    raw.includes('403') ||
    raw.includes('Permission denied')
  ) {
    return {
      status: 'unauthorized',
      message:
        'تتطلب قراءة ملفات Storage من wisallive-ee1d3 تسجيل الدخول بحساب مصرح له أو صلاحية القراءة في قواعد Storage.',
    };
  }
  return { status: 'error', message: raw || 'تعذّر قراءة المجلد من Storage.' };
}

async function resolveStorageItems(
  refs: StorageReference[],
  limitCount = 80,
): Promise<{ items: WessalStorageItem[]; errors: string[] }> {
  const settled = await Promise.allSettled(
    refs.slice(0, limitCount).map(async (itemRef): Promise<WessalStorageItem> => {
      const url = await getDownloadURL(itemRef);
      return {
        name: itemRef.name,
        fullPath: itemRef.fullPath,
        url,
        kind: detectWessalAssetKind(itemRef.name),
      };
    }),
  );
  const out: WessalStorageItem[] = [];
  const errors: string[] = [];
  refs.slice(0, limitCount).forEach((itemRef, idx) => {
    const r = settled[idx];
    if (r.status === 'fulfilled') {
      out.push(r.value);
    } else {
      const code = (r.reason as { code?: string })?.code || String(r.reason || 'err');
      errors.push(`${itemRef.name}: ${code}`);
    }
  });
  return { items: out, errors };
}

/** Strictly READ-ONLY listing of any folder path inside wisallive-ee1d3.firebasestorage.app. */
export async function listWessalFolder(path: string, retries = 1): Promise<WessalFolderListing> {
  const clean = path.replace(/^\/+|\/+$/g, '');
  let lastErr: { status: 'unauthorized' | 'error'; message: string } | null = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    try {
      const res = await listAll(ref(storage, clean));
      const folders = res.prefixes.map((p) => ({ name: p.name, fullPath: p.fullPath }));
      const resolved = await resolveStorageItems(res.items, 100);
      return {
        path: clean,
        folders,
        items: resolved.items,
        downloadErrors: resolved.errors,
        status: folders.length > 0 || resolved.items.length > 0 ? 'ok' : 'empty',
      };
    } catch (err) {
      lastErr = classifyError(err);
      if (lastErr.status === 'unauthorized') break;
      if (attempt < retries) {
        await new Promise((r) => setTimeout(r, 300));
      }
    }
  }
  return {
    path: clean,
    folders: [],
    items: [],
    status: lastErr?.status || 'error',
    errorMessage: lastErr?.message,
  };
}

async function runWithConcurrency<T>(tasks: Array<() => Promise<T>>, limit = 6): Promise<void> {
  let idx = 0;
  const worker = async () => {
    while (idx < tasks.length) {
      const current = idx++;
      try {
        await tasks[current]();
      } catch {
        // continue with remaining tasks
      }
    }
  };
  const workers = Array.from({ length: Math.min(limit, tasks.length) }, () => worker());
  await Promise.all(workers);
}

export async function probeWessalCandidates(candidates: string[]): Promise<WessalFolderListing> {
  let last: WessalFolderListing = {
    path: candidates[0] || '',
    folders: [],
    items: [],
    status: 'empty',
  };
  for (const candidate of candidates) {
    const res = await listWessalFolder(candidate);
    if (res.status === 'unauthorized') return res;
    if (res.status === 'ok') return res;
    last = res;
  }
  return last;
}

const storeSectionMemoryCache = new Map<string, WessalFolderListing>();
const storeSectionInflight = new Map<string, Promise<WessalFolderListing>>();

export function getCachedStoreSectionSync(sectionId: string): WessalFolderListing | null {
  return (
    storeSectionMemoryCache.get(sectionId) ??
    getHotCatalogSync<WessalFolderListing>(`store_sec_v2_${sectionId}`)
  );
}

export async function loadCachedStoreSection(sectionId: string): Promise<WessalFolderListing | null> {
  const mem = storeSectionMemoryCache.get(sectionId);
  if (mem) return mem;
  const cached = await loadEncryptedCatalog<WessalFolderListing>(`store_sec_v2_${sectionId}`);
  if (cached && cached.items.length > 0) {
    storeSectionMemoryCache.set(sectionId, cached);
    return cached;
  }
  return null;
}

/**
 * Automatically probes store section candidates AND recursively flattens ALL nested subfolders
 * (such as `v1/`, `v2/`, etc.) so the Store displays real items directly without ever showing
 * intermediate folder cards like "v1".
 */
export async function fetchWessalStoreSectionFlattened(
  sectionId: string,
  candidates: string[],
  forceRefresh = false,
): Promise<WessalFolderListing> {
  if (!forceRefresh) {
    const inflight = storeSectionInflight.get(sectionId);
    if (inflight) return inflight;
  }

  const job = (async (): Promise<WessalFolderListing> => {
    const rootRes = await probeWessalCandidates(candidates);
    if (rootRes.status !== 'ok') {
      return { ...rootRes, folders: [] };
    }

    const collectedItems: WessalStorageItem[] = [];
    const seenPaths = new Set<string>();
    const visitedFolders = new Set<string>();

    const addItems = (items: WessalStorageItem[]) => {
      for (const item of items) {
        if (item.kind === 'other' || item.kind === 'audio') continue;
        if (seenPaths.has(item.fullPath)) continue;
        seenPaths.add(item.fullPath);
        collectedItems.push(item);
      }
    };

    const traverse = async (listing: WessalFolderListing, depth: number): Promise<void> => {
      addItems(listing.items);
      if (depth >= 4 || listing.folders.length === 0) return;

      const nextFolders = listing.folders.filter((f) => {
        const clean = f.fullPath.replace(/^\/+|\/+$/g, '');
        if (visitedFolders.has(clean)) return false;
        visitedFolders.add(clean);
        return true;
      });

      await runWithConcurrency(
        nextFolders.map((folder) => async () => {
          const sub = await listWessalFolder(folder.fullPath);
          if (sub.status === 'ok') {
            await traverse(sub, depth + 1);
          }
        }),
        5,
      );
    };

    visitedFolders.add(rootRes.path.replace(/^\/+|\/+$/g, ''));
    await traverse(rootRes, 0);

    const flattened: WessalFolderListing = {
      path: rootRes.path,
      folders: [], // Always flattened: never expose v1 or raw subfolders in Store UI
      items: collectedItems,
      status: collectedItems.length > 0 ? 'ok' : 'empty',
    };

    if (flattened.items.length > 0) {
      storeSectionMemoryCache.set(sectionId, flattened);
      void saveEncryptedCatalog(`store_sec_v2_${sectionId}`, flattened);
    }
    return flattened;
  })();

  storeSectionInflight.set(sectionId, job);
  try {
    return await job;
  } finally {
    storeSectionInflight.delete(sectionId);
  }
}

export async function fetchWessalRoomBackgrounds(): Promise<WessalFolderListing> {
  const cached = await loadEncryptedCatalog<WessalFolderListing>('room_bgs_v1');
  if (cached && cached.items.length > 0) {
    // Silent background refresh
    void probeWessalCandidates([
      'assets/room_backgrounds',
      'package_backgrounds',
      'Package_Backgrounds',
      'backgrounds',
    ]).then((fresh) => {
      if (fresh.status === 'ok' && fresh.items.length > 0) {
        void saveEncryptedCatalog('room_bgs_v1', fresh);
      }
    });
    return cached;
  }
  const fresh = await probeWessalCandidates([
    'assets/room_backgrounds',
    'package_backgrounds',
    'Package_Backgrounds',
    'backgrounds',
  ]);
  if (fresh.status === 'ok' && fresh.items.length > 0) {
    void saveEncryptedCatalog('room_bgs_v1', fresh);
  }
  return fresh;
}

function classifyGiftCategory(folderName: string): GiftCategoryId {
  const norm = folderName
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
  if (
    norm.includes('legendaire') ||
    norm.includes('legendary') ||
    norm.includes('legenad') ||
    norm.includes('legand') ||
    norm.includes('legend') ||
    norm.includes('اسطور') ||
    norm.includes('أسطور')
  ) {
    return 'legendary';
  }
  if (
    norm.includes('countr') ||
    norm.includes('nation') ||
    norm.includes('flag') ||
    norm.includes('pays') ||
    norm.includes('وطن') ||
    norm.includes('بلد') ||
    norm.includes('دول')
  ) {
    return 'countries';
  }
  if (
    norm.includes('custom') ||
    norm.includes('personnalis') ||
    norm.includes('special') ||
    norm.includes('مخصص') ||
    norm.includes('خاص')
  ) {
    return 'custom';
  }
  if (
    norm.includes('girl') ||
    norm.includes('fille') ||
    norm.includes('femme') ||
    norm.includes('بنات') ||
    norm.includes('بنت')
  ) {
    return 'girls';
  }
  if (
    norm.includes('love') ||
    norm.includes('roman') ||
    norm.includes('amour') ||
    norm.includes('heart') ||
    norm.includes('حب')
  ) {
    return 'love';
  }
  if (
    norm.includes('luck') ||
    norm.includes('chance') ||
    norm.includes('mahzouz') ||
    norm.includes('حظ') ||
    norm.includes('محظوظ')
  ) {
    return 'lucky';
  }
  if (
    norm.includes('occasion') ||
    norm.includes('event') ||
    norm.includes('eid') ||
    norm.includes('fete') ||
    norm.includes('مناسب')
  ) {
    return 'occasions';
  }
  return 'normal';
}

/** Groups media inside the same gift subfolder into 1 gift entry (preferring video/svga for playback and image for thumbnail). */
function groupGiftItemsBySubfolder(
  cat: GiftCategoryId,
  rawItems: WessalStorageItem[],
): WessalStorageItem[] {
  const buckets = new Map<string, WessalStorageItem[]>();
  const directItems: WessalStorageItem[] = [];

  for (const item of rawItems) {
    const info = extractGiftFolderInfo(item.fullPath);
    if (!info) {
      directItems.push(item);
      continue;
    }
    const list = buckets.get(info.groupKey) || [];
    list.push({ ...item, folderName: info.folderName });
    buckets.set(info.groupKey, list);
  }

  const resolveDisplayLabel = (item: WessalStorageItem, folderName?: string | null): string => {
    if (cat === 'legendary') {
      const spec = item.legendarySpec || matchLegendaryGift(folderName || '') || matchLegendaryGift(item.name);
      if (spec) return spec.arabicLabel;
    }
    if (cat === 'countries') {
      const trFolder = folderName ? translateCountryFolderToArabic(folderName) : null;
      if (trFolder) return trFolder;
      const trFile = translateCountryFolderToArabic(item.name);
      if (trFile) return trFile;
      const pathParts = item.fullPath.split('/');
      for (let i = pathParts.length - 2; i >= 0; i--) {
        const tr = translateCountryFolderToArabic(pathParts[i]);
        if (tr) return tr;
      }
    }
    const baseName = cleanGiftLabel(item.name).toLowerCase();
    if (folderName && (GENERIC_MEDIA_BASENAMES.has(baseName) || cat === 'girls' || cat === 'love' || cat === 'countries' || cat === 'legendary')) {
      return cleanGiftLabel(folderName);
    }
    return cleanGiftLabel(item.name);
  };

  const out: WessalStorageItem[] = [];

  for (const [parentPath, files] of buckets.entries()) {
    const videos = files.filter((f) => f.kind === 'video');
    const svgas = files.filter((f) => f.kind === 'svga');
    const images = files.filter((f) => f.kind === 'image');
    const audios = files.filter((f) => f.kind === 'audio');
    const folderName = files[0]?.folderName || parentPath.split('/').pop() || '';
    const bestThumb =
      images.find((i) => /icon|thumb|cover|preview/i.test(i.name)) ||
      images[0] ||
      null;
    const bestAudio =
      audios.find((a) => /audio|sound|sfx|music/i.test(a.name)) ||
      audios[0] ||
      null;

    if (videos.length === 0 && svgas.length === 0) {
      for (const img of images) {
        const spec = matchLegendaryGift(folderName) || matchLegendaryGift(img.name);
        out.push({
          ...img,
          legendarySpec: spec || img.legendarySpec || null,
          folderName,
          audioUrl: bestAudio?.url,
          displayNameAr: resolveDisplayLabel(img, folderName),
        });
      }
      continue;
    }

    // If a gift subfolder has 1+ videos/svgas, prefer 1 best video per legendary folder, else show each playable item
    const playable = [...videos, ...svgas];
    if (playable.length === 1 || cat === 'legendary') {
      const folderNorm = normalizeGiftKey(folderName);
      const folderSpec = matchLegendaryGift(folderName);
      const specNorm = folderSpec ? normalizeGiftKey(folderSpec.key) : '';
      const pickBestVideo = (list: WessalStorageItem[]): WessalStorageItem | undefined => {
        if (list.length === 0) return undefined;
        // 1. Exact/strong match to this folder name or legendary spec key
        const exact = list.find((v) => {
          const vn = normalizeGiftKey(v.name);
          const vSpec = matchLegendaryGift(v.name);
          if (folderSpec && vSpec?.key === folderSpec.key) return true;
          return (specNorm && vn.includes(specNorm)) || (folderNorm && vn.includes(folderNorm));
        });
        if (exact) return exact;
        // 2. Avoid any video whose filename clearly belongs to a DIFFERENT legendary gift (e.g. dragon inside iron_man)
        const nonMismatched = list.find((v) => {
          const vSpec = matchLegendaryGift(v.name);
          if (folderSpec && vSpec && vSpec.key !== folderSpec.key) return false;
          return v.name.toLowerCase().endsWith('.mp4');
        }) || list.find((v) => {
          const vSpec = matchLegendaryGift(v.name);
          return !(folderSpec && vSpec && vSpec.key !== folderSpec.key);
        });
        return nonMismatched || list.find((v) => v.name.toLowerCase().endsWith('.mp4')) || list[0];
      };
      const preferred =
        pickBestVideo(videos) ||
        svgas[0] ||
        playable[0];
      const spec = matchLegendaryGift(folderName) || matchLegendaryGift(preferred.name) || matchLegendaryGift(preferred.fullPath);
      out.push({
        ...preferred,
        legendarySpec: spec || preferred.legendarySpec || null,
        folderName,
        previewUrl: bestThumb?.url,
        previewKind: bestThumb?.kind,
        audioUrl: bestAudio?.url,
        displayNameAr: resolveDisplayLabel(preferred, folderName),
      });
    } else {
      for (const p of playable) {
        const spec = matchLegendaryGift(p.name) || matchLegendaryGift(folderName);
        const fileBase = cleanGiftLabel(p.name);
        const label = GENERIC_MEDIA_BASENAMES.has(fileBase.toLowerCase())
          ? resolveDisplayLabel(p, folderName)
          : cat === 'countries'
            ? translateCountryFolderToArabic(p.name) || translateCountryFolderToArabic(folderName) || fileBase
            : `${cleanGiftLabel(folderName)} · ${fileBase}`;
        out.push({
          ...p,
          legendarySpec: spec || p.legendarySpec || null,
          folderName,
          previewUrl: bestThumb?.url,
          previewKind: bestThumb?.kind,
          audioUrl: bestAudio?.url,
          displayNameAr: label,
        });
      }
    }
  }

  for (const item of directItems) {
    if (item.kind === 'audio') continue;
    out.push({
      ...item,
      displayNameAr: resolveDisplayLabel(item, null),
    });
  }

  return out;
}

export interface WessalGiftsResult {
  status: 'ok' | 'empty' | 'unauthorized' | 'error';
  legendaryItems: WessalStorageItem[];
  standardItems: WessalStorageItem[];
  categories: Record<GiftCategoryId, WessalStorageItem[]>;
  discoveredFolders: string[];
  blockedPaths: string[];
  legendaryScanReport: LegendaryScanReport;
  errorMessage?: string;
}

const GIFTS_CATALOG_CACHE_KEY = 'wessal_gifts_v3';
let memoryGiftsCache: WessalGiftsResult | null = null;
let inflightGiftsFetch: Promise<WessalGiftsResult> | null = null;

export function getCachedWessalGiftsSync(): WessalGiftsResult | null {
  return memoryGiftsCache ?? getHotCatalogSync<WessalGiftsResult>(GIFTS_CATALOG_CACHE_KEY);
}

export async function loadCachedWessalGifts(): Promise<WessalGiftsResult | null> {
  if (memoryGiftsCache) return memoryGiftsCache;
  const cached = await loadEncryptedCatalog<WessalGiftsResult>(GIFTS_CATALOG_CACHE_KEY);
  if (cached && cached.status === 'ok') {
    memoryGiftsCache = cached;
    return cached;
  }
  return null;
}

export async function fetchWessalGifts(forceRefresh = false): Promise<WessalGiftsResult> {
  if (!forceRefresh && inflightGiftsFetch) {
    return inflightGiftsFetch;
  }
  const run = fetchWessalGiftsInternal();
  inflightGiftsFetch = run;
  try {
    const res = await run;
    if (res.status === 'ok' && (res.legendaryItems.length > 0 || res.standardItems.length > 0)) {
      memoryGiftsCache = res;
      void saveEncryptedCatalog(GIFTS_CATALOG_CACHE_KEY, res);
    }
    return res;
  } finally {
    inflightGiftsFetch = null;
  }
}

async function fetchWessalGiftsInternal(): Promise<WessalGiftsResult> {
  const rawCategories: Record<GiftCategoryId, WessalStorageItem[]> = {
    legendary: [],
    countries: [],
    custom: [],
    girls: [],
    love: [],
    lucky: [],
    occasions: [],
    normal: [],
  };
  const seenPaths = new Set<string>();
  const discoveredFolderSet = new Set<string>();
  const blockedPathSet = new Set<string>();
  const visitedFolders = new Set<string>();
  const legendaryRootsFound = new Set<string>();
  const subfoldersInLegendary = new Set<string>();
  const skippedFiles: string[] = [];
  const downloadErrors: string[] = [];
  const folderIssues: string[] = [];

  const pushToCategory = (cat: GiftCategoryId, item: WessalStorageItem) => {
    if (seenPaths.has(item.fullPath)) return;
    seenPaths.add(item.fullPath);

    // Auto-classify by path segments in case a file was found inside a deeper folder
    let finalCat: GiftCategoryId = cat;
    if (finalCat === 'normal') {
      const segments = item.fullPath.split('/').slice(0, -1);
      for (const seg of segments) {
        const classified = classifyGiftCategory(seg);
        if (classified !== 'normal') {
          finalCat = classified;
          break;
        }
      }
    }

    if (finalCat === 'legendary') {
      const spec =
        item.legendarySpec ||
        matchLegendaryGift(item.folderName || '') ||
        matchLegendaryGift(item.name) ||
        matchLegendaryGift(item.fullPath);
      rawCategories.legendary.push({ ...item, legendarySpec: spec || null });
    } else {
      const maybeLegendary = matchLegendaryGift(item.fullPath);
      if (maybeLegendary && finalCat === 'normal') {
        rawCategories.legendary.push({ ...item, legendarySpec: maybeLegendary });
      }
      rawCategories[finalCat].push(item);
    }
  };

  let sawUnauthorized = false;
  let lastError: string | undefined;

  const collectFolderRecursive = async (
    folderPath: string,
    defaultCat: GiftCategoryId,
    depth = 0,
  ): Promise<void> => {
    const clean = folderPath.replace(/^\/+|\/+$/g, '');
    if (visitedFolders.has(clean)) return;
    visitedFolders.add(clean);

    const res = await listWessalFolder(clean);
    if (res.downloadErrors && res.downloadErrors.length > 0 && defaultCat === 'legendary') {
      downloadErrors.push(...res.downloadErrors.slice(0, 20));
    }
    if (res.status === 'unauthorized') {
      sawUnauthorized = true;
      blockedPathSet.add(clean || '/');
      if (defaultCat === 'legendary') folderIssues.push(`${clean}: 403`);
      lastError = res.errorMessage;
      return;
    }
    if (res.status !== 'ok') {
      if (defaultCat === 'legendary' && res.status === 'error') {
        folderIssues.push(`${clean}: ${res.errorMessage || 'error'}`);
      } else if (defaultCat === 'legendary' && depth > 0 && res.status === 'empty') {
        folderIssues.push(`${clean}: empty`);
      }
      return;
    }

    if (clean) discoveredFolderSet.add(clean);
    if (defaultCat === 'legendary' && depth === 0) {
      legendaryRootsFound.add(clean);
    }

    for (const item of res.items) {
      if (item.kind === 'other') {
        if (defaultCat === 'legendary' || /legenda/i.test(item.fullPath)) {
          skippedFiles.push(item.fullPath);
        }
        continue;
      }
      pushToCategory(defaultCat, item);
    }

    if (depth >= 7) return;
    const subFolders = res.folders.slice(0, 100);
    if (defaultCat === 'legendary') {
      for (const s of subFolders) subfoldersInLegendary.add(s.name);
    }

    await runWithConcurrency(
      subFolders.map((sub) => async () => {
        discoveredFolderSet.add(sub.fullPath);
        const subCat = defaultCat === 'normal' ? classifyGiftCategory(sub.name) : defaultCat;
        await collectFolderRecursive(sub.fullPath, subCat, depth + 1);
      }),
      6,
    );
  };

  // First try discovering real top-level folder names directly from bucket root (if rules allow)
  const rootListing = await listWessalFolder('', 0);
  const scanJobs: Array<{ path: string; cat: GiftCategoryId }> = [];

  if (rootListing.status === 'ok' && rootListing.folders.length > 0) {
    for (const f of rootListing.folders) {
      const norm = f.name
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '');
      if (norm === 'gift' || norm === 'gifts' || norm === 'assets') {
        scanJobs.push({ path: f.fullPath, cat: 'normal' });
      } else {
        const cat = classifyGiftCategory(f.name);
        if (cat !== 'normal') scanJobs.push({ path: f.fullPath, cat });
      }
    }
  }

  // Always also probe known explicit paths (handles rules that disallow root listing)
  const fallbackJobs: Array<{ path: string; cat: GiftCategoryId }> = [
    { path: 'gifts/legenadry', cat: 'legendary' },
    { path: 'gifts/icons', cat: 'normal' },
    { path: 'gifts/images', cat: 'normal' },
    { path: 'gifts/thumbs', cat: 'normal' },
    { path: 'gift_icons', cat: 'normal' },
    { path: 'gifts', cat: 'normal' },
    { path: 'Gift', cat: 'normal' },
    { path: 'Gifts', cat: 'normal' },
    { path: 'gift', cat: 'normal' },
    { path: 'assets/gifts', cat: 'normal' },
    { path: 'gifts/Légendaire', cat: 'legendary' },
    { path: 'gifts/legendary', cat: 'legendary' },
    { path: 'gifts/girl', cat: 'girls' },
    { path: 'gifts/girls', cat: 'girls' },
    { path: 'gifts/love', cat: 'love' },
    { path: 'gifts/country', cat: 'countries' },
    { path: 'gifts/countries', cat: 'countries' },
    { path: 'gifts/custom', cat: 'custom' },
    { path: 'gifts/lucky', cat: 'lucky' },
    { path: 'gifts/occasions', cat: 'occasions' },
    { path: 'normal', cat: 'normal' },
  ];

  // Run root/category scans with bounded concurrency so mobile Safari never drops requests
  const allJobs = [...scanJobs, ...fallbackJobs];
  await runWithConcurrency(
    allJobs.map((job) => () => collectFolderRecursive(job.path, job.cat, 0)),
    6,
  );

  // Extra guarantee: explicitly probe any missing legendary gift folders across discovered legendary roots
  const foundLegendaryKeys = new Set(
    rawCategories.legendary
      .map((i) => i.legendarySpec?.key || matchLegendaryGift(i.fullPath)?.key)
      .filter((k): k is string => Boolean(k)),
  );
  const missingSpecs = LEGENDARY_GIFTS_ALLOWLIST.filter((spec) => !foundLegendaryKeys.has(spec.key));
  if (missingSpecs.length > 0) {
    const legendaryRoots = new Set<string>([
      'gifts/legenadry',
      'gifts/legendary',
      'gifts/Légendaire',
    ]);
    for (const f of discoveredFolderSet) {
      const segs = f.split('/');
      const last = (segs[segs.length - 1] || '')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .trim();
      if (last === 'legendaire' || last === 'legendary' || last === 'legenadry' || last === 'legandary' || last === 'legend') {
        legendaryRoots.add(f);
      }
    }
    const directTasks: Array<() => Promise<void>> = [];
    for (const root of legendaryRoots) {
      for (const spec of missingSpecs) {
        directTasks.push(() => collectFolderRecursive(`${root}/${spec.key}`, 'legendary', 1));
      }
    }
    await runWithConcurrency(directTasks, 6);
  }

  // Build a cross-folder image icon index so standalone .png/.webp/.jpg icons anywhere in gifts/
  // automatically attach as previewUrl to legendary & standard video gifts (instant image icons!)
  const iconLookupByKey = new Map<string, string>();
  const allRawItems = [
    ...rawCategories.legendary,
    ...rawCategories.normal,
    ...rawCategories.countries,
    ...rawCategories.custom,
    ...rawCategories.girls,
    ...rawCategories.love,
    ...rawCategories.lucky,
    ...rawCategories.occasions,
  ];
  for (const item of allRawItems) {
    if (item.kind !== 'image') continue;
    const spec =
      item.legendarySpec ||
      matchLegendaryGift(item.name) ||
      matchLegendaryGift(item.folderName || '') ||
      matchLegendaryGift(item.fullPath);
    if (spec && !iconLookupByKey.has(`spec:${spec.key}`)) {
      iconLookupByKey.set(`spec:${spec.key}`, item.url);
    }
    const baseKey = normalizeGiftKey(item.name.replace(/\.[^/.]+$/, ''));
    if (baseKey && !iconLookupByKey.has(`name:${baseKey}`)) {
      iconLookupByKey.set(`name:${baseKey}`, item.url);
    }
    if (item.folderName) {
      const fKey = normalizeGiftKey(item.folderName);
      if (fKey && !iconLookupByKey.has(`name:${fKey}`)) {
        iconLookupByKey.set(`name:${fKey}`, item.url);
      }
    }
  }

  const attachMatchedPreview = (item: WessalStorageItem): WessalStorageItem => {
    if (item.previewUrl || item.kind === 'image') return item;
    const spec = item.legendarySpec || matchLegendaryGift(item.folderName || '') || matchLegendaryGift(item.name);
    const bySpec = spec ? iconLookupByKey.get(`spec:${spec.key}`) : undefined;
    const byFolder = item.folderName ? iconLookupByKey.get(`name:${normalizeGiftKey(item.folderName)}`) : undefined;
    const itemNameKey = normalizeGiftKey(item.name.replace(/\.[^/.]+$/, ''));
    const byName = itemNameKey && !GENERIC_MEDIA_BASENAMES.has(itemNameKey)
      ? iconLookupByKey.get(`name:${itemNameKey}`)
      : undefined;
    const matched = bySpec || byFolder || byName;
    if (!matched) return item;
    return { ...item, previewUrl: matched, previewKind: 'image' };
  };

  // Group every category cleanly by subfolder so e.g. country/Algeria/video.mp4 => 1 gift labeled "الجزائر"
  const rawGroupedLegendary = groupGiftItemsBySubfolder('legendary', rawCategories.legendary).map(attachMatchedPreview);
  const rankKind = (k: WessalAssetKind) => (k === 'video' ? 3 : k === 'svga' ? 2 : k === 'image' ? 1 : 0);
  const legendaryByKey = new Map<string, WessalStorageItem>();
  for (const item of rawGroupedLegendary) {
    const spec =
      item.legendarySpec ||
      matchLegendaryGift(item.folderName || '') ||
      matchLegendaryGift(item.name) ||
      matchLegendaryGift(item.fullPath);
    const dedupeKey = spec
      ? `spec:${spec.key}`
      : `folder:${normalizeGiftKey(item.folderName || item.name)}`;
    const prev = legendaryByKey.get(dedupeKey);
    const enriched: WessalStorageItem = {
      ...item,
      legendarySpec: spec || null,
      displayNameAr: spec?.arabicLabel || item.displayNameAr || cleanGiftLabel(item.folderName || item.name),
    };
    if (
      !prev ||
      rankKind(enriched.kind) > rankKind(prev.kind) ||
      (rankKind(enriched.kind) === rankKind(prev.kind) && enriched.previewUrl && !prev.previewUrl)
    ) {
      legendaryByKey.set(dedupeKey, enriched);
    }
  }
  const priorityOrder = new Map(LEGENDARY_GIFTS_ALLOWLIST.map((s, idx) => [s.key, idx]));
  const allLegendaryOrdered = Array.from(legendaryByKey.values()).sort((a, b) => {
    const pa = a.legendarySpec ? priorityOrder.get(a.legendarySpec.key) ?? 999 : 999;
    const pb = b.legendarySpec ? priorityOrder.get(b.legendarySpec.key) ?? 999 : 999;
    if (pa !== pb) return pa - pb;
    return (a.displayNameAr || a.name).localeCompare(b.displayNameAr || b.name, 'ar');
  });

  const categories: Record<GiftCategoryId, WessalStorageItem[]> = {
    legendary: allLegendaryOrdered,
    countries: groupGiftItemsBySubfolder('countries', rawCategories.countries),
    custom: groupGiftItemsBySubfolder('custom', rawCategories.custom),
    girls: groupGiftItemsBySubfolder('girls', rawCategories.girls),
    love: groupGiftItemsBySubfolder('love', rawCategories.love),
    lucky: groupGiftItemsBySubfolder('lucky', rawCategories.lucky),
    occasions: groupGiftItemsBySubfolder('occasions', rawCategories.occasions),
    normal: groupGiftItemsBySubfolder('normal', rawCategories.normal),
  };

  const discoveredFolders = Array.from(discoveredFolderSet).sort();
  const blockedPaths = Array.from(blockedPathSet).sort();
  const legendaryItems = categories.legendary;
  const standardItems = [
    ...categories.countries,
    ...categories.custom,
    ...categories.girls,
    ...categories.love,
    ...categories.lucky,
    ...categories.occasions,
    ...categories.normal,
  ];

  const legendaryScanReport: LegendaryScanReport = {
    rootStatus: rootListing.status,
    rootFolders: rootListing.folders.map((f) => f.name).slice(0, 20),
    legendaryRootsFound: Array.from(legendaryRootsFound),
    subfoldersInLegendary: Array.from(subfoldersInLegendary).sort().slice(0, 40),
    rawLegendaryCount: rawCategories.legendary.length,
    sampledPaths: rawCategories.legendary.slice(0, 5).map((i) => i.fullPath),
    skippedFiles: skippedFiles.slice(0, 20),
    downloadErrors: downloadErrors.slice(0, 20),
    folderIssues: folderIssues.slice(0, 25),
    blockedPaths: blockedPaths.slice(0, 20),
  };

  if (legendaryItems.length > 0 || standardItems.length > 0) {
    return { status: 'ok', legendaryItems, standardItems, categories, discoveredFolders, blockedPaths, legendaryScanReport };
  }
  if (sawUnauthorized) {
    return {
      status: 'unauthorized',
      legendaryItems: [],
      standardItems: [],
      categories,
      discoveredFolders,
      blockedPaths,
      legendaryScanReport,
      errorMessage: lastError,
    };
  }
  return { status: 'empty', legendaryItems: [], standardItems: [], categories, discoveredFolders, blockedPaths, legendaryScanReport };
}

export async function fetchWessalVipAssets(level: number): Promise<WessalFolderListing> {
  return probeWessalCandidates([
    `vip/Vip${level}`,
    `VIP/Vip${level}`,
    `vip/vip${level}`,
    `VIP/${level}`,
    `vip/${level}`,
    `vip/vip_${level}`,
    `VIP/VIP ${level}`,
  ]);
}

const WESSAL_MEDIA_PREFIX =
  'https://firebasestorage.googleapis.com/v0/b/wisallive-ee1d3.firebasestorage.app/o/';

function toProxyMediaUrl(rawUrl: string): string {
  if (rawUrl.startsWith(WESSAL_MEDIA_PREFIX)) {
    return resolveStorageProxyOrDirect(
      `/api/storage-media?url=${encodeURIComponent(rawUrl)}`,
      rawUrl,
    );
  }
  return rawUrl;
}

function toProxySvgaUrl(rawUrl: string): string {
  if (rawUrl.startsWith(WESSAL_MEDIA_PREFIX)) {
    return resolveStorageProxyOrDirect(
      `/api/storage-svga?url=${encodeURIComponent(rawUrl)}`,
      rawUrl,
    );
  }
  return rawUrl;
}

let globalSyncStarted = false;

/**
 * Silent global app pre-sync run once on boot:
 * - Hydrates Gifts & all Store sections immediately from encrypted IndexedDB cache.
 * - Refreshes fresh listings in the background so opening Gifts or Store NEVER shows "جاري التحميل".
 * - Background-caches top legendary gift media & audio encrypted on-device for 0ms instant send.
 */
export function startGlobalAppPreSync(): void {
  if (globalSyncStarted || typeof window === 'undefined') return;
  globalSyncStarted = true;

  void (async () => {
    // 1. Hydrate gifts from encrypted cache first (takes <5ms)
    await loadCachedWessalGifts();

    // 2. Hydrate primary Store sections from encrypted cache first
    await Promise.all(
      WESSAL_STORE_SECTIONS.slice(0, 4).map((sec) => loadCachedStoreSection(sec.id)),
    );

    // 3. Refresh gifts catalog from Firebase Storage & encrypt top legendary gifts locally
    const giftsRes = await fetchWessalGifts();
    if (giftsRes.status === 'ok' && giftsRes.legendaryItems.length > 0) {
      // Prefetch the top 8 primary legendary gifts (Iron Man, Rocket, Billionaire Car, Simba, Lion, Space Ship, Super Ship, Cobra)
      const topGifts = giftsRes.legendaryItems.slice(0, 8);
      for (const g of topGifts) {
        if (g.previewUrl) {
          enqueueEncryptedMediaPrefetch(g.previewUrl, toProxyMediaUrl(g.previewUrl), 'image/png', false);
        }
        if (g.audioUrl) {
          enqueueEncryptedMediaPrefetch(g.audioUrl, toProxyMediaUrl(g.audioUrl), 'audio/mpeg', false);
        }
        if (g.kind === 'video') {
          enqueueEncryptedMediaPrefetch(g.url, toProxyMediaUrl(g.url), 'video/mp4', false);
        } else if (g.kind === 'svga') {
          enqueueEncryptedMediaPrefetch(g.url, toProxySvgaUrl(g.url), 'application/octet-stream', false);
        }
      }
    }

    // 4. Silently pre-sync & flatten all Store sections (frames, entries, relationships, waves, etc.)
    await runWithConcurrency(
      WESSAL_STORE_SECTIONS.map((sec) => async () => {
        const listing = await fetchWessalStoreSectionFlattened(sec.id, sec.candidates);
        // Encrypt first few frames & waves locally for instant preview
        for (const item of listing.items.slice(0, 6)) {
          if (item.kind === 'svga') {
            enqueueEncryptedMediaPrefetch(item.url, toProxySvgaUrl(item.url), 'application/octet-stream', false);
          } else if (item.kind === 'image') {
            enqueueEncryptedMediaPrefetch(item.url, toProxyMediaUrl(item.url), undefined, false);
          }
        }
      }),
      2,
    );

    // 5. Warm room backgrounds catalog
    await fetchWessalRoomBackgrounds();
  })();
}
