import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Backpack,
  ChevronRight,
  Crown,
  Flame,
  Infinity as InfinityIcon,
  MessageSquare,
  Play,
  RefreshCw,
  ShoppingBag,
  Sparkles,
  Waves,
  X,
  Check,
  Radio,
} from 'lucide-react';
import {
  fetchWessalVipAssets,
  probeWessalCandidates,
  WESSAL_STORE_SECTIONS,
  type WessalStorageItem,
} from '../services/wessalStorage';
import {
  equipAssetInSlot,
  formatRemainingDaysBadge,
  inventoryToLoadout,
  isOwnedAssetActive,
  loadUserStoreInventory,
  subscribeUserStoreInventoryCloud,
  unequipStoreSlot,
  type EquipSlot,
  type EquippedStoreLoadout,
  type OwnedStoreAsset,
  type StoreCategoryId,
  type UserStoreInventory,
} from '../utils/storeInventory';
import type { UserProfile } from '../types/app';
import { AvatarCircle } from '../components/AvatarWithFrame';
import { SvgaPlayer } from '../components/SvgaPlayer';
import { AlphaVideoPlayer } from '../components/AlphaVideoPlayer';
import { VoiceWaveRing } from '../components/VoiceWaveRing';

type BagCategoryKey = 'frames' | 'waves' | 'entries' | 'bubbles' | 'banners' | 'vip';

interface BagItemEntry {
  asset: OwnedStoreAsset;
  slot: EquipSlot | null;
  category: BagCategoryKey;
  vipBadge?: string;
  subtitle?: string;
}

interface MyBagScreenProps {
  uid: string;
  profile: UserProfile;
  isOwnerEmail?: boolean;
  onLoadoutChange: (loadout: EquippedStoreLoadout) => void;
  onOpenShop: () => void;
  onOpenVip: () => void;
  onToast: (msg: string) => void;
  onBack: () => void;
}

const MS_PER_DAY = 86_400_000;

function cleanName(raw: string): string {
  return raw
    .replace(/\.[^/.]+$/, '')
    .replace(/[_-]+/g, ' ')
    .trim();
}

function classifyVipStorageItem(
  item: WessalStorageItem,
  level: number,
): {
  bagCategory: BagCategoryKey;
  slot: EquipSlot | null;
  sectionId: StoreCategoryId;
  titleAr: string;
} | null {
  const lower = item.name.toLowerCase();
  if (lower.includes('contents') || lower.includes('half_screen') || item.kind === 'other') {
    return null;
  }
  if (lower.includes('frame') || lower.endsWith('.svga')) {
    return {
      bagCategory: 'frames',
      slot: 'frame',
      sectionId: 'frames',
      titleAr: `إطار VIP ${level}`,
    };
  }
  if (lower.includes('voice_wave') || lower.includes('wave')) {
    return {
      bagCategory: 'waves',
      slot: 'wave',
      sectionId: 'waves',
      titleAr: `موجة صوت VIP ${level}`,
    };
  }
  if (lower.includes('room_entrance') || lower.includes('entrance') || item.kind === 'video') {
    return {
      bagCategory: 'entries',
      slot: 'entry',
      sectionId: 'entries',
      titleAr: `دخولية VIP ${level}`,
    };
  }
  if (lower.includes('chat_bubble') || lower.includes('bubble')) {
    return {
      bagCategory: 'bubbles',
      slot: 'bubble',
      sectionId: 'noble',
      titleAr: `فقاعة دردشة VIP ${level}`,
    };
  }
  if (lower.includes('entry_effect') || lower.includes('gift_banner') || lower.includes('banner')) {
    return {
      bagCategory: 'banners',
      slot: 'banner',
      sectionId: 'banners',
      titleAr: lower.includes('gift_banner')
        ? `بانر هدايا VIP ${level}`
        : `بانر دخول VIP ${level}`,
    };
  }
  if (lower.includes('vip_card') || lower.includes('card')) {
    return {
      bagCategory: 'vip',
      slot: 'profileCard',
      sectionId: 'noble',
      titleAr: `بطاقة ملف VIP ${level}`,
    };
  }
  if (lower.includes('badge')) {
    return {
      bagCategory: 'vip',
      slot: null,
      sectionId: 'noble',
      titleAr: `شارة VIP ${level}`,
    };
  }
  return null;
}

const SIDEBAR_CATEGORIES: {
  key: BagCategoryKey;
  label: string;
  shortLabel: string;
  icon: React.ReactNode;
  accentFrom: string;
  accentTo: string;
}[] = [
  {
    key: 'frames',
    label: 'الإطارات',
    shortLabel: 'إطار',
    icon: <Sparkles className="w-5 h-5 text-[#FFE066]" />,
    accentFrom: 'from-purple-700',
    accentTo: 'to-indigo-950',
  },
  {
    key: 'waves',
    label: 'موجات الصوت',
    shortLabel: 'موجة',
    icon: <Waves className="w-5 h-5 text-cyan-300" />,
    accentFrom: 'from-cyan-700',
    accentTo: 'to-indigo-950',
  },
  {
    key: 'entries',
    label: 'الدخوليات',
    shortLabel: 'دخولية',
    icon: <Flame className="w-5 h-5 text-fuchsia-300" />,
    accentFrom: 'from-fuchsia-700',
    accentTo: 'to-purple-950',
  },
  {
    key: 'bubbles',
    label: 'فقاعات الدردشة',
    shortLabel: 'فقاعة',
    icon: <MessageSquare className="w-5 h-5 text-violet-200" />,
    accentFrom: 'from-violet-700',
    accentTo: 'to-purple-950',
  },
  {
    key: 'banners',
    label: 'بانر الدخول',
    shortLabel: 'تأثير دخول',
    icon: <Radio className="w-5 h-5 text-amber-300" />,
    accentFrom: 'from-amber-700',
    accentTo: 'to-purple-950',
  },
  {
    key: 'vip',
    label: 'محتوى VIP',
    shortLabel: 'VIP',
    icon: <Crown className="w-5 h-5 text-[#FFD700]" />,
    accentFrom: 'from-amber-600',
    accentTo: 'to-amber-950',
  },
];

export const MyBagScreen: React.FC<MyBagScreenProps> = ({
  uid,
  profile,
  isOwnerEmail = false,
  onLoadoutChange,
  onOpenShop,
  onOpenVip,
  onToast,
  onBack,
}) => {
  const [activeTab, setActiveTab] = useState<BagCategoryKey>('frames');
  const [inventory, setInventory] = useState<UserStoreInventory>(() => loadUserStoreInventory(uid));
  const [vipEntries, setVipEntries] = useState<BagItemEntry[]>([]);
  const [ownerStoreEntries, setOwnerStoreEntries] = useState<BagItemEntry[]>([]);
  const [loadingAssets, setLoadingAssets] = useState(false);
  const [previewEntry, setPreviewEntry] = useState<BagItemEntry | null>(null);
  const [vipTierFilter, setVipTierFilter] = useState<number>(0); // 0 = all unlocked tiers
  const [nowMs, setNowMs] = useState(() => Date.now());

  // Tick every 30s to keep remaining days/hours accurate
  useEffect(() => {
    const id = window.setInterval(() => {
      setNowMs(Date.now());
      setInventory(loadUserStoreInventory(uid));
    }, 30_000);
    return () => window.clearInterval(id);
  }, [uid]);

  useEffect(() => {
    setInventory(loadUserStoreInventory(uid));
    return subscribeUserStoreInventoryCloud(uid, (cloudMerged) => {
      setInventory(cloudMerged);
    });
  }, [uid]);

  const loadStorageEntitlements = useCallback(async () => {
    setLoadingAssets(true);
    try {
      const now = Date.now();
      const vipDays = Math.max(1, profile.vipDaysLeft || 30);
      const vipExpiry = now + vipDays * MS_PER_DAY;
      const maxTier = isOwnerEmail ? 10 : Math.min(10, Math.max(0, profile.vipTier || 0));

      // 1. Load VIP assets for all eligible levels (1..10 for Owner, 1..vipTier for VIP users)
      const vipPromise = (async () => {
        if (maxTier <= 0) return [] as BagItemEntry[];
        const tiers = Array.from({ length: maxTier }, (_, idx) => idx + 1);
        const results = await Promise.all(
          tiers.map(async (level) => {
            const listing = await fetchWessalVipAssets(level);
            const entries: BagItemEntry[] = [];
            for (const item of listing.items) {
              const meta = classifyVipStorageItem(item, level);
              if (!meta) continue;
              const asset: OwnedStoreAsset = {
                fullPath: item.fullPath,
                name: meta.titleAr,
                url: item.url,
                kind: item.kind,
                sectionId: meta.sectionId,
                sectionLabel: `VIP ${level}`,
                priceCoins: 0,
                durationDays: isOwnerEmail ? 0 : vipDays,
                purchasedAt: now,
                expiresAt: isOwnerEmail ? 0 : vipExpiry,
                permanent: isOwnerEmail,
                source: isOwnerEmail ? 'owner' : 'vip',
                vipLevel: level,
                ...(meta.slot ? { bagSlot: meta.slot } : {}),
              };
              entries.push({
                asset,
                slot: meta.slot,
                category: meta.bagCategory,
                vipBadge: `VIP ${level}`,
                subtitle: isOwnerEmail ? 'مملوك للمالك بدون انتهاء' : `امتياز VIP ${level}`,
              });
            }
            return entries;
          }),
        );
        return results.flat();
      })();

      // 2. For App Owner: unlock ALL Store sections permanently (frames, waves, entries, banners)
      const ownerStorePromise = (async () => {
        if (!isOwnerEmail) return [] as BagItemEntry[];
        const sectionTargets: {
          storeId: StoreCategoryId;
          bagCat: BagCategoryKey;
          slot: EquipSlot;
        }[] = [
          { storeId: 'frames', bagCat: 'frames', slot: 'frame' },
          { storeId: 'waves', bagCat: 'waves', slot: 'wave' },
          { storeId: 'entries', bagCat: 'entries', slot: 'entry' },
          { storeId: 'banners', bagCat: 'banners', slot: 'banner' },
        ];
        const results = await Promise.all(
          sectionTargets.map(async ({ storeId, bagCat, slot }) => {
            const cfg = WESSAL_STORE_SECTIONS.find((s) => s.id === storeId);
            if (!cfg) return [] as BagItemEntry[];
            const res = await probeWessalCandidates(cfg.candidates);
            return res.items.map((item): BagItemEntry => ({
              asset: {
                fullPath: item.fullPath,
                name: cleanName(item.name),
                url: item.url,
                kind: item.kind,
                sectionId: storeId,
                sectionLabel: cfg.label,
                priceCoins: 0,
                durationDays: 0,
                purchasedAt: now,
                expiresAt: 0,
                permanent: true,
                source: 'owner',
                bagSlot: slot,
              },
              slot,
              category: bagCat,
              subtitle: 'متجر ملكي · ملكية دائمة للمالك',
            }));
          }),
        );
        return results.flat();
      })();

      const [vipList, ownerList] = await Promise.all([vipPromise, ownerStorePromise]);
      setVipEntries(vipList);
      setOwnerStoreEntries(ownerList);
    } finally {
      setLoadingAssets(false);
    }
  }, [isOwnerEmail, profile.vipTier, profile.vipDaysLeft]);

  useEffect(() => {
    void loadStorageEntitlements();
  }, [loadStorageEntitlements]);

  // Merge purchased Store inventory + VIP assets + Owner permanent catalog (deduplicated by fullPath)
  const allBagItems = useMemo<BagItemEntry[]>(() => {
    const map = new Map<string, BagItemEntry>();

    // First: user's active purchased items from local store inventory
    for (const item of Object.values(inventory.items)) {
      if (!isOwnedAssetActive(item, nowMs)) continue;
      if (item.source === 'vip' || item.source === 'owner') {
        // VIP/Owner items are refreshed dynamically from Storage above, keep only if still entitled
        continue;
      }
      let cat: BagCategoryKey = 'frames';
      let slot: EquipSlot | null = item.bagSlot ?? null;
      if (item.sectionId === 'frames') {
        cat = 'frames';
        slot = 'frame';
      } else if (item.sectionId === 'waves') {
        cat = 'waves';
        slot = 'wave';
      } else if (item.sectionId === 'entries') {
        cat = 'entries';
        slot = 'entry';
      } else if (item.sectionId === 'banners') {
        cat = 'banners';
        slot = 'banner';
      } else if (item.bagSlot === 'bubble') {
        cat = 'bubbles';
        slot = 'bubble';
      } else {
        cat = 'vip';
      }
      map.set(item.fullPath, {
        asset: { ...item, name: cleanName(item.name) },
        slot,
        category: cat,
        subtitle: `من ${item.sectionLabel}`,
      });
    }

    // Second: VIP Storage entitlements (override/add)
    for (const entry of vipEntries) {
      map.set(entry.asset.fullPath, entry);
    }

    // Third: Owner permanent store entitlements (do not overwrite existing purchased/vip unless absent)
    for (const entry of ownerStoreEntries) {
      if (!map.has(entry.asset.fullPath)) {
        map.set(entry.asset.fullPath, entry);
      }
    }

    return Array.from(map.values());
  }, [inventory.items, vipEntries, ownerStoreEntries, nowMs]);

  const categoryCounts = useMemo(() => {
    const counts: Record<BagCategoryKey, number> = {
      frames: 0,
      waves: 0,
      entries: 0,
      bubbles: 0,
      banners: 0,
      vip: 0,
    };
    for (const entry of allBagItems) {
      if (entry.category !== 'vip') {
        counts[entry.category] += 1;
      }
      if (entry.asset.vipLevel && entry.asset.vipLevel > 0) {
        counts.vip += 1;
      }
    }
    return counts;
  }, [allBagItems]);

  const visibleItems = useMemo(() => {
    if (activeTab === 'vip') {
      const list = allBagItems.filter((e) => (e.asset.vipLevel ?? 0) > 0);
      if (vipTierFilter > 0) {
        return list.filter((e) => e.asset.vipLevel === vipTierFilter);
      }
      return list.sort((a, b) => (b.asset.vipLevel ?? 0) - (a.asset.vipLevel ?? 0));
    }
    return allBagItems
      .filter((e) => e.category === activeTab)
      .sort((a, b) => (b.asset.vipLevel ?? 0) - (a.asset.vipLevel ?? 0));
  }, [allBagItems, activeTab, vipTierFilter]);

  const isEntryEquipped = useCallback(
    (entry: BagItemEntry): boolean => {
      if (!entry.slot) return false;
      return inventory.equipped[entry.slot] === entry.asset.fullPath;
    },
    [inventory.equipped],
  );

  const handleToggleEquip = (entry: BagItemEntry) => {
    if (!entry.slot) {
      onToast('هذه الشارة مفعّلة تلقائياً على حسابك ضمن مستوى VIP');
      return;
    }
    if (isEntryEquipped(entry)) {
      const next = unequipStoreSlot(uid, entry.slot);
      setInventory(next);
      onLoadoutChange(inventoryToLoadout(next));
      onToast(`تم نزع ${entry.asset.name}`);
    } else {
      const next = equipAssetInSlot(uid, entry.slot, entry.asset);
      setInventory(next);
      onLoadoutChange(inventoryToLoadout(next));
      onToast(`تم ارتداء ${entry.asset.name} بنجاح`);
    }
  };

  const renderCardPreview = (entry: BagItemEntry, large = false) => {
    const { asset, category } = entry;

    if (category === 'frames') {
      return (
        <div
          className={`relative flex items-center justify-center ${
            large ? 'w-44 h-44 sm:w-52 sm:h-52' : 'w-24 h-24 sm:w-28 sm:h-28'
          }`}
        >
          <AvatarCircle
            src={profile.avatar}
            alt={profile.name}
            initials={profile.name[0]}
            sizeClass="w-[66%] h-[66%]"
            ringClass="border border-white/60"
          />
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            {asset.kind === 'svga' ? (
              <SvgaPlayer url={asset.url} alt={asset.name} className="w-full h-full" />
            ) : asset.kind === 'video' ? (
              <AlphaVideoPlayer url={asset.url} alt={asset.name} maxWidth={large ? 360 : 200} className="w-full h-full" />
            ) : (
              <img
                src={asset.url}
                alt={asset.name}
                referrerPolicy="no-referrer"
                className="w-full h-full object-contain"
              />
            )}
          </div>
        </div>
      );
    }

    if (category === 'waves') {
      return (
        <div
          className={`relative flex items-center justify-center ${
            large ? 'w-44 h-44 sm:w-52 sm:h-52' : 'w-24 h-24 sm:w-28 sm:h-28'
          }`}
        >
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
            <VoiceWaveRing url={asset.url} kind={asset.kind} alt={asset.name} className="w-full h-full" />
          </div>
          <AvatarCircle
            src={profile.avatar}
            alt={profile.name}
            initials={profile.name[0]}
            sizeClass="w-[56%] h-[56%] relative z-10"
            ringClass="border border-white/25"
          />
        </div>
      );
    }

    if (category === 'bubbles') {
      return (
        <div className={`relative flex items-center justify-center w-full ${large ? 'px-4 py-6' : 'px-2 py-2'}`}>
          <div className="relative inline-flex items-center justify-center max-w-full min-w-[110px] min-h-[42px] px-5 py-2.5">
            <img
              src={asset.url}
              alt={asset.name}
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 w-full h-full object-fill select-none"
            />
            <span
              className={`relative z-10 font-extrabold text-white drop-shadow-[0_1px_3px_rgba(0,0,0,0.95)] text-center leading-snug ${
                large ? 'text-sm max-w-[240px]' : 'text-[11px] truncate max-w-[125px]'
              }`}
            >
              {large ? 'أهلاً بكم في غرفة لمتنا الملكية — الفقاعة تتمدد مع طول النص!' : 'أهلاً بالجميع'}
            </span>
          </div>
        </div>
      );
    }

    if (category === 'banners') {
      return (
        <div
          className={`relative w-full flex items-center justify-center ${
            large ? 'h-24 sm:h-28 max-w-md mx-auto' : 'h-16 sm:h-20'
          }`}
        >
          <div className="relative w-full h-full flex items-center">
            <img
              src={asset.url}
              alt={asset.name}
              referrerPolicy="no-referrer"
              className="pointer-events-none absolute inset-0 w-full h-full object-contain select-none"
            />
            {/* Circular Profile Photo anchored inside the banner's circular avatar zone */}
            <div
              className={`relative z-10 flex items-center justify-between w-full ${
                large ? 'px-6 gap-3' : 'px-4 gap-2'
              }`}
            >
              <div className="flex-1 min-w-0 text-right pr-2">
                <p
                  className={`font-extrabold text-[#FFF7CC] truncate drop-shadow-[0_1px_4px_rgba(0,0,0,0.95)] ${
                    large ? 'text-sm sm:text-base' : 'text-[11px]'
                  }`}
                >
                  {profile.name}
                </p>
                <p
                  className={`font-semibold text-white/85 truncate drop-shadow-[0_1px_3px_rgba(0,0,0,0.9)] ${
                    large ? 'text-[11px]' : 'text-[9px]'
                  }`}
                >
                  دخل إلى الغرفة
                </p>
              </div>
              <AvatarCircle
                src={profile.avatar}
                alt={profile.name}
                initials={profile.name[0]}
                sizeClass={large ? 'w-12 h-12 shrink-0' : 'w-9 h-9 shrink-0'}
                ringClass="border-2 border-[#FFD700]/85 shadow-[0_0_10px_rgba(255,215,0,0.55)]"
              />
            </div>
          </div>
        </div>
      );
    }

    // Entries & VIP misc
    return (
      <div
        className={`relative flex items-center justify-center ${
          large ? 'w-56 h-56 sm:w-64 sm:h-64' : 'w-24 h-24 sm:w-28 sm:h-28'
        }`}
      >
        {asset.kind === 'video' ? (
          <AlphaVideoPlayer
            url={asset.url}
            alt={asset.name}
            maxWidth={large ? 420 : 200}
            className="w-full h-full"
          />
        ) : asset.kind === 'svga' ? (
          <SvgaPlayer url={asset.url} alt={asset.name} className="w-full h-full" />
        ) : (
          <img
            src={asset.url}
            alt={asset.name}
            referrerPolicy="no-referrer"
            className="max-w-full max-h-full object-contain drop-shadow-[0_4px_14px_rgba(0,0,0,0.55)]"
          />
        )}
      </div>
    );
  };

  const activeCategoryMeta =
    SIDEBAR_CATEGORIES.find((c) => c.key === activeTab) || SIDEBAR_CATEGORIES[0];

  const isBannerLayout = activeTab === 'banners';

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#120424] text-white flex flex-col">
      {/* Ornate Royal Purple Backdrop matching reference screenshots */}
      <div className="fixed inset-0 -z-10 pointer-events-none">
        <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(147,51,234,0.42)_0%,rgba(43,11,78,0.92)_42%,rgba(14,3,26,1)_100%)]" />
        <div className="absolute -top-24 left-1/2 -translate-x-1/2 w-[520px] h-[260px] rounded-full bg-fuchsia-500/20 blur-3xl" />
      </div>

      {/* Top Header Bar */}
      <header className="sticky top-0 z-30 bg-[#1A0633]/85 backdrop-blur-xl border-b border-purple-300/15">
        <div className="max-w-5xl mx-auto px-3 sm:px-6 h-15 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            aria-label="رجوع"
            className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <ChevronRight className="w-6 h-6" />
          </button>

          <div className="flex items-center gap-2 min-w-0">
            <Backpack className="w-5 h-5 text-[#FFD700] shrink-0" />
            <h1 className="text-lg sm:text-xl font-extrabold text-white tracking-wide truncate">
              حقيبتي
            </h1>
            {isOwnerEmail && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gradient-to-l from-amber-500/30 to-yellow-500/20 border border-[#FFD700]/55 text-[10px] font-extrabold text-[#FFE066] shrink-0">
                <InfinityIcon className="w-3 h-3" />
                <span>وصول دائم</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onOpenShop}
              aria-label="الذهاب إلى المتجر"
              className="h-9 px-3 rounded-full bg-gradient-to-l from-[#D97706] to-[#B45309] hover:brightness-110 border border-[#FEF08A]/50 text-[11px] font-extrabold text-white inline-flex items-center gap-1 cursor-pointer"
            >
              <ShoppingBag className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">المتجر</span>
            </button>
            <button
              type="button"
              onClick={() => void loadStorageEntitlements()}
              aria-label="تحديث الحقيبة"
              className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/15 flex items-center justify-center text-white cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 ${loadingAssets ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>
      </header>

      {/* Main Split Body: Right Vertical Category Rail (RTL) + Left Content Grid */}
      <div className="flex-1 max-w-5xl w-full mx-auto flex items-stretch">
        {/* Right Vertical Category Rail (matches IMG_2206 & IMG_2207) */}
        <aside
          aria-label="أقسام الحقيبة"
          className="w-[82px] sm:w-[98px] shrink-0 bg-[#1B0734]/88 border-l border-purple-300/15 py-3 px-1.5 flex flex-col gap-2.5 sticky top-15 self-start min-h-[calc(100vh-3.75rem)]"
        >
          {SIDEBAR_CATEGORIES.map((cat) => {
            const active = activeTab === cat.key;
            const count = categoryCounts[cat.key];
            return (
              <button
                key={cat.key}
                type="button"
                onClick={() => setActiveTab(cat.key)}
                className={`relative w-full rounded-2xl py-2.5 px-1 flex flex-col items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  active
                    ? 'bg-gradient-to-b from-[#6D28D9]/85 via-[#4C1D95]/90 to-[#2E1065]/95 border border-purple-300/45 shadow-[0_0_18px_rgba(168,85,247,0.45)]'
                    : 'hover:bg-white/[0.06] border border-transparent'
                }`}
              >
                <div
                  className={`relative w-11 h-11 sm:w-12 sm:h-12 rounded-full bg-gradient-to-b ${cat.accentFrom} ${cat.accentTo} flex items-center justify-center border-2 ${
                    active
                      ? 'border-[#FFD700] shadow-[0_0_14px_rgba(255,215,0,0.55)]'
                      : 'border-[#FFD700]/45'
                  }`}
                >
                  {cat.icon}
                  {count > 0 && (
                    <span className="absolute -top-1 -left-1 min-w-[18px] h-[18px] px-1 rounded-full bg-[#FFD700] text-[#1C0733] text-[9px] font-black flex items-center justify-center tabular-nums shadow">
                      {count > 99 ? '99+' : count}
                    </span>
                  )}
                </div>
                <span
                  className={`text-[11px] font-extrabold text-center leading-tight line-clamp-1 ${
                    active ? 'text-[#FFF7CC]' : 'text-purple-100/75'
                  }`}
                >
                  {cat.shortLabel}
                </span>
              </button>
            );
          })}
        </aside>

        {/* Left Content Area */}
        <section className="flex-1 min-w-0 p-3 sm:p-5 pb-20">
          {/* Active Category Title & VIP Tier Filter */}
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base sm:text-lg font-extrabold text-[#FFF3B0]">
                {activeCategoryMeta.label}
              </h2>
              <p className="text-[11px] text-purple-200/70">
                {activeTab === 'frames' && 'اضغط ارتداء ليظهر الإطار حول صورتك وفوق المايك في الغرفة'}
                {activeTab === 'waves' && 'اضغط ارتداء لتظهر موجة الصوت المتحركة حول حافة المايك'}
                {activeTab === 'entries' && 'اضغط ارتداء لتعمل الدخولية مرة واحدة عند دخولك للغرفة'}
                {activeTab === 'bubbles' && 'اضغط ارتداء لتتمدد فقاعة الدردشة تلقائياً حسب طول رسالتك'}
                {activeTab === 'banners' && 'اضغط ارتداء ليظهر بانر الدخول بصورتك داخل الدائرة واسمك فوق البانر'}
                {activeTab === 'vip' &&
                  (isOwnerEmail
                    ? 'جميع امتيازات VIP 1 إلى VIP 10 مملوكة لك بشكل دائم مع تحكم كامل بالارتداء والنزع'
                    : `امتيازات مستويات VIP المفعّلة على حسابك (VIP ${profile.vipTier})`)}
              </p>
            </div>
            <span className="px-3 py-1 rounded-full bg-white/8 border border-white/12 text-xs font-bold text-purple-100 tabular-nums">
              {visibleItems.length} عنصر
            </span>
          </div>

          {/* VIP Level Filter Chips when inside VIP Tab */}
          {activeTab === 'vip' && (isOwnerEmail || profile.vipTier > 0) && (
            <div className="flex items-center gap-1.5 overflow-x-auto hide-scrollbar pb-3 mb-2">
              <button
                type="button"
                onClick={() => setVipTierFilter(0)}
                className={`px-3 py-1.5 rounded-full text-xs font-extrabold shrink-0 cursor-pointer border ${
                  vipTierFilter === 0
                    ? 'bg-gradient-to-l from-[#F59E0B] to-[#D97706] border-[#FEF08A] text-[#1D0834]'
                    : 'bg-white/6 border-white/12 text-purple-100/80 hover:bg-white/10'
                }`}
              >
                الكل
              </button>
              {Array.from({ length: isOwnerEmail ? 10 : Math.min(10, profile.vipTier) }, (_, i) => i + 1).map(
                (lvl) => (
                  <button
                    key={lvl}
                    type="button"
                    onClick={() => setVipTierFilter(lvl)}
                    className={`px-3 py-1.5 rounded-full text-xs font-extrabold shrink-0 cursor-pointer border tabular-nums ${
                      vipTierFilter === lvl
                        ? 'bg-gradient-to-l from-[#A855F7] to-[#7C3AED] border-purple-200 text-white'
                        : 'bg-white/6 border-white/12 text-purple-100/80 hover:bg-white/10'
                    }`}
                  >
                    VIP {lvl}
                  </button>
                ),
              )}
            </div>
          )}

          {/* Loading Skeletons */}
          {loadingAssets && visibleItems.length === 0 ? (
            <div className={isBannerLayout ? 'space-y-3' : 'grid grid-cols-2 sm:grid-cols-3 gap-3'}>
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className={`${
                    isBannerLayout ? 'h-32' : 'h-56'
                  } rounded-2xl bg-purple-900/30 border border-purple-300/15 animate-pulse`}
                />
              ))}
            </div>
          ) : visibleItems.length === 0 ? (
            /* Empty State */
            <div className="rounded-3xl bg-[#1D0838]/75 border border-purple-300/20 p-8 text-center space-y-4">
              <div className="w-16 h-16 rounded-full bg-purple-500/20 border border-purple-300/30 flex items-center justify-center mx-auto">
                <Backpack className="w-8 h-8 text-purple-200/80" />
              </div>
              <div className="space-y-1">
                <p className="text-base font-extrabold text-white">
                  لا توجد عناصر في قسم {activeCategoryMeta.label} حالياً
                </p>
                <p className="text-xs text-purple-200/70 max-w-sm mx-auto leading-relaxed">
                  أي عنصر تشتريه من المتجر الملكي أو تحصل عليه من مستويات VIP سيظهر هنا تلقائياً مع عدد الأيام المتبقية وزر الارتداء والنزع.
                </p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={onOpenShop}
                  className="h-10 px-5 rounded-full bg-gradient-to-l from-[#FDE68A] via-[#F59E0B] to-[#D97706] text-[#240B02] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <ShoppingBag className="w-4 h-4" />
                  <span>تصفح المتجر</span>
                </button>
                <button
                  type="button"
                  onClick={onOpenVip}
                  className="h-10 px-5 rounded-full bg-purple-600/80 hover:bg-purple-500 border border-purple-300/40 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Crown className="w-4 h-4 text-[#FFD700]" />
                  <span>ترقية VIP</span>
                </button>
              </div>
            </div>
          ) : (
            /* Owned Items Grid (2 cols on mobile, 3 cols on desktop; 1-2 wide cards for banners) */
            <div
              className={
                isBannerLayout
                  ? 'grid grid-cols-1 md:grid-cols-2 gap-3.5'
                  : 'grid grid-cols-2 sm:grid-cols-3 gap-3'
              }
            >
              {visibleItems.map((entry) => {
                const equipped = isEntryEquipped(entry);
                const daysLabel = formatRemainingDaysBadge(entry.asset, nowMs);
                return (
                  <div
                    key={entry.asset.fullPath}
                    className={`relative rounded-2xl overflow-hidden flex flex-col justify-between transition-all border ${
                      equipped
                        ? 'bg-gradient-to-b from-[#4C1D95]/90 via-[#2E1065]/92 to-[#1B0734]/95 border-[#D8B4FE] shadow-[0_0_22px_rgba(168,85,247,0.45)]'
                        : 'bg-gradient-to-b from-[#3B1768]/75 via-[#230B44]/85 to-[#16062B]/92 border-purple-300/20 hover:border-purple-300/45'
                    }`}
                  >
                    {/* Top-Right Remaining Days Pill (matching IMG_2206 "38 أيام") */}
                    <span
                      className={`absolute top-0 right-0 z-10 px-2.5 py-1 rounded-bl-xl text-[10px] font-extrabold tabular-nums ${
                        entry.asset.permanent
                          ? 'bg-gradient-to-l from-[#FFD700] to-[#D97706] text-[#1E0835]'
                          : 'bg-black/45 text-purple-100 border-b border-l border-purple-300/20'
                      }`}
                    >
                      {daysLabel}
                    </span>

                    {/* Top-Left Play/Preview Trigger (matching IMG_2206 play icon) */}
                    <button
                      type="button"
                      onClick={() => setPreviewEntry(entry)}
                      aria-label={`معاينة ${entry.asset.name}`}
                      className="absolute top-2 left-2 z-10 w-7 h-7 rounded-full bg-white/15 hover:bg-white/25 backdrop-blur-sm flex items-center justify-center text-white cursor-pointer"
                    >
                      <Play className="w-3.5 h-3.5 fill-current" />
                    </button>

                    {/* Preview Stage */}
                    <button
                      type="button"
                      onClick={() => setPreviewEntry(entry)}
                      className={`w-full flex items-center justify-center cursor-pointer ${
                        isBannerLayout ? 'pt-9 pb-2 px-3 min-h-[104px]' : 'pt-8 pb-2 px-2 min-h-[132px]'
                      }`}
                    >
                      {renderCardPreview(entry, false)}
                    </button>

                    {/* Title + Equip / Unequip Controls */}
                    <div className="px-2.5 pb-3 pt-1 text-center space-y-2">
                      <div>
                        <p className="text-xs sm:text-sm font-extrabold text-white truncate">
                          {entry.asset.name}
                        </p>
                        {entry.vipBadge && activeTab !== 'vip' && (
                          <span className="inline-block mt-0.5 text-[10px] font-bold text-[#FFE066]/90">
                            {entry.vipBadge}
                          </span>
                        )}
                      </div>

                      {entry.slot ? (
                        <button
                          type="button"
                          onClick={() => handleToggleEquip(entry)}
                          className={`w-full h-9 rounded-full text-xs font-extrabold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                            equipped
                              ? 'bg-gradient-to-l from-rose-600/90 to-rose-700/95 hover:brightness-110 border border-rose-300/60 text-white shadow-[0_0_14px_rgba(244,63,94,0.4)]'
                              : 'bg-gradient-to-l from-[#9333EA] via-[#7C3AED] to-[#6D28D9] hover:brightness-110 border border-purple-200/75 text-white shadow-[0_0_14px_rgba(147,51,234,0.45)]'
                          }`}
                        >
                          {equipped ? (
                            <>
                              <X className="w-3.5 h-3.5" />
                              <span>نزع</span>
                            </>
                          ) : (
                            <>
                              <Check className="w-3.5 h-3.5" />
                              <span>ارتداء</span>
                            </>
                          )}
                        </button>
                      ) : (
                        <div className="w-full h-9 rounded-full bg-white/10 border border-white/15 text-[11px] font-bold text-amber-200 flex items-center justify-center gap-1">
                          <Crown className="w-3.5 h-3.5 text-[#FFD700]" />
                          <span>مفعّل تلقائياً</span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Inline Full Live Preview Modal */}
      {previewEntry && (
        <div
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          onClick={() => setPreviewEntry(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-3xl bg-gradient-to-b from-[#2E0E56] via-[#1C0736] to-[#110322] border border-[#FFD700]/45 p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <h3 className="text-base font-extrabold text-[#FFE066] truncate">
                  {previewEntry.asset.name}
                </h3>
                <p className="text-[11px] text-purple-200/75">
                  الصلاحية: {formatRemainingDaysBadge(previewEntry.asset, nowMs)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewEntry(null)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="relative min-h-[240px] w-full rounded-2xl bg-[radial-gradient(circle_at_center,rgba(147,51,234,0.32),rgba(10,3,22,0.92))] border border-white/12 flex items-center justify-center p-4 overflow-hidden">
              {renderCardPreview(previewEntry, true)}
            </div>

            <div className="flex items-center gap-2.5">
              {previewEntry.slot && (
                <button
                  type="button"
                  onClick={() => {
                    handleToggleEquip(previewEntry);
                  }}
                  className={`flex-1 h-11 rounded-full text-sm font-extrabold flex items-center justify-center gap-1.5 cursor-pointer ${
                    isEntryEquipped(previewEntry)
                      ? 'bg-rose-600 hover:bg-rose-500 text-white'
                      : 'bg-gradient-to-l from-[#FFD700] via-[#F59E0B] to-[#D97706] text-[#1D0834]'
                  }`}
                >
                  {isEntryEquipped(previewEntry) ? (
                    <>
                      <X className="w-4 h-4" />
                      <span>نزع</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-4 h-4" />
                      <span>ارتداء الآن</span>
                    </>
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={() => setPreviewEntry(null)}
                className="h-11 px-5 rounded-full bg-white/10 hover:bg-white/15 text-xs font-bold text-white cursor-pointer"
              >
                إغلاق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
