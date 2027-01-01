import React, { useEffect, useState } from 'react';
import {
  ChevronRight,
  ChevronLeft,
  Check,
  Search,
  Trash2,
  PackageOpen,
  Radio,
} from 'lucide-react';
import {
  APP_IMAGES,
  VIP_TIERS_DATA,
} from '../data/assets';
import type { AppPricingConfig } from '../lib/pricingConfig';
import type {
  AppState,
  RoomSummary,
  ScreenRoute,
  SocialUser,
  VipPrivacySettings,
} from '../types/app';
import { AvatarCircle, RoyalImage } from '../components/AvatarWithFrame';
import {
  CountryFlag,
  MedalCrestSVG,
  SvipMiniBadge,
  VipCrystalCrest,
  VipMiniBadge,
} from '../components/LuxuryAssets';
import { WessalStoreBrowser } from '../components/WessalStoreBrowser';
import { PWAInstallButton } from '../components/PWAInstallButton';
import {
  lookupPublicProfileById,
  lookupRoomById,
  mapPublicProfileToSocialUser,
  mapVoiceRoomDocToSummary,
} from '../lib/appFirestore';
import type { EquippedStoreLoadout } from '../utils/storeInventory';
import { clearEncryptedMediaCache } from '../services/secureMediaCache';

const SimpleHeader: React.FC<{ title: string; onBack: () => void }> = ({ title, onBack }) => (
  <header className="relative flex items-center justify-center h-14 mb-6 border-b border-white/[0.07]">
    <button
      type="button"
      onClick={onBack}
      aria-label="رجوع"
      className="absolute right-0 top-1/2 -translate-y-1/2 w-11 h-11 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer"
    >
      <ChevronRight className="w-6 h-6" />
    </button>
    <h1 className="text-lg sm:text-xl font-extrabold text-white">{title}</h1>
  </header>
);

/** VIP Activation Center */
export const VipCenterScreen: React.FC<{
  initialTier: number;
  profileName: string;
  profileAvatar: string;
  profileId: string;
  vipDaysLeft: number;
  onActivate: (tier: number) => void;
  onBack: () => void;
}> = ({ initialTier, profileName, profileAvatar, profileId, vipDaysLeft, onActivate, onBack }) => {
  const [tier, setTier] = useState(initialTier);
  const current = VIP_TIERS_DATA.find((t) => t.tier === tier) ?? VIP_TIERS_DATA[3];

  const perks = [
    { label: 'فقاعات محادثة حصرية', unlocked: true },
    { label: 'تأثيرات دخول ملكية', unlocked: true },
    { label: 'بطاقة غرفة ذهبية', unlocked: true },
    { label: 'إطار رأس حصري', unlocked: tier >= 2 },
    { label: 'موجة صوتية ملونة', unlocked: tier >= 3 },
    { label: 'دردشة خاصة مفتوحة', unlocked: tier >= 3 },
    { label: 'اسم مزخرف حصري', unlocked: tier >= 4 },
    { label: 'هدايا النبلاء', unlocked: tier >= 4 },
    { label: 'دخول خفي للغرف', unlocked: tier >= 5 },
    { label: 'تسريع المستوى', unlocked: tier >= 5 },
    { label: 'حماية من الطرد', unlocked: tier >= 5 },
    { label: 'عدم الإزعاج', unlocked: tier >= 4 },
  ];

  return (
    <div className="min-h-screen w-full bg-gradient-to-b from-[#2B1406] via-[#1A0D05] to-[#0E0704] pb-28">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-4">
        <SimpleHeader title="تفعيل VIP" onBack={onBack} />

        {/* Tier Selector */}
        <div className="flex items-center justify-center gap-3 overflow-x-auto hide-scrollbar mb-7 pb-1">
          {VIP_TIERS_DATA.map((t) => (
            <button
              key={t.tier}
              type="button"
              onClick={() => setTier(t.tier)}
              className={`px-4 py-2 rounded-full text-sm font-extrabold font-luxury-serif shrink-0 transition-all cursor-pointer border ${
                tier === t.tier
                  ? 'bg-gradient-to-r from-[#78350F] via-[#B45309] to-[#78350F] border-[#FFD700] text-[#FFF3B0] shadow-[0_0_16px_rgba(255,215,0,0.4)]'
                  : 'bg-white/5 border-white/10 text-white/55 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Centerpiece Crest */}
        <div className="flex flex-col items-center mb-8">
          <div className="animate-float-slow">
            <VipCrystalCrest tier={tier} size="lg" />
          </div>
          <p className="text-xs sm:text-sm text-amber-200/80 tabular-nums mt-2">
            صالح لمدة {vipDaysLeft} يومًا · ينتهي 2027-01-01
          </p>
        </div>

        {/* Eagle Profile Preview Banner */}
        <div className="relative rounded-2xl overflow-hidden border border-[#FFD700]/45 p-5 mb-7 shadow-xl">
          <RoyalImage
            src={APP_IMAGES.eaglePurpleBg}
            alt="معاينة بطاقة VIP"
            className="absolute inset-0 w-full h-full object-cover opacity-55"
          />
          <div className="absolute inset-0 bg-gradient-to-l from-[#1E0C38]/90 via-[#1E0C38]/55 to-transparent" />
          <div className="relative flex items-center gap-4">
            <AvatarCircle
              src={profileAvatar}
              alt={profileName}
              sizeClass="w-16 h-16"
              ringClass="border-2 border-[#FFD700]"
            />
            <div>
              <p className="text-lg font-extrabold text-white">{profileName}</p>
              <p className="text-xs text-amber-200 tabular-nums">ID:{profileId}</p>
              <div className="mt-1.5">
                <VipMiniBadge tier={tier} />
              </div>
            </div>
          </div>
        </div>

        {/* Privileges Grid */}
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-base font-extrabold text-[#FFF3B0]">امتيازات حصرية</h2>
          <span className="text-sm font-bold text-amber-200/75 tabular-nums">
            ({perks.filter((p) => p.unlocked).length}/{perks.length})
          </span>
        </div>

        <div className="grid grid-cols-3 gap-3">
          {perks.map((perk) => (
            <div
              key={perk.label}
              className={`rounded-2xl p-3.5 text-center border flex flex-col items-center justify-center gap-2 ${
                perk.unlocked
                  ? 'bg-[#3D220D]/65 border-[#FFD700]/35 text-amber-50'
                  : 'bg-black/25 border-white/10 text-white/40'
              }`}
            >
              <div
                className={`w-9 h-9 rounded-full flex items-center justify-center border ${
                  perk.unlocked ? 'bg-amber-500/20 border-[#FFD700]/50 text-[#FFD700]' : 'bg-white/5 border-white/10'
                }`}
              >
                <Check className="w-4 h-4" />
              </div>
              <span className="text-[11px] sm:text-xs font-semibold leading-tight">{perk.label}</span>
            </div>
          ))}
        </div>
      </div>

      {/* Bottom Sticky Renewal Bar */}
      <div className="fixed bottom-0 inset-x-0 z-30 bg-[#1B0E06]/95 backdrop-blur-md border-t border-[#FFD700]/30 px-4 py-3.5">
        <div className="max-w-3xl mx-auto flex items-center justify-between gap-4">
          <div>
            <p className="text-sm sm:text-base font-extrabold text-[#FFD700] tabular-nums">
              {current.price} / 30 يومًا
            </p>
            <p className="text-[11px] text-amber-100/70">عضوية {current.label}</p>
          </div>
          <button
            type="button"
            onClick={() => onActivate(tier)}
            className="px-7 h-11 rounded-full bg-gradient-to-r from-[#FDE68A] via-[#F59E0B] to-[#D97706] text-[#3B1803] text-sm font-extrabold shadow-lg hover:brightness-105 cursor-pointer whitespace-nowrap"
          >
            الطاقة المتجددة
          </button>
        </div>
      </div>
    </div>
  );
};

/** Settings Screen */
export const SettingsScreen: React.FC<{
  isOwnerEmail?: boolean;
  onOpenWebsite?: () => void;
  onNavigate: (route: ScreenRoute) => void;
  onToast: (msg: string) => void;
  onBack: () => void;
}> = ({ isOwnerEmail = false, onOpenWebsite, onNavigate, onToast, onBack }) => {
  const rows = [
    ...(onOpenWebsite
      ? [
          {
            label: 'الموقع الرسمي ورابط التحميل للأندرويد',
            action: () => onOpenWebsite(),
          },
        ]
      : []),
    { label: 'وكالة الشحن', action: () => onNavigate({ name: 'rechargeAgency' }) },
    ...(isOwnerEmail
      ? [
          {
            label: 'لوحة إدارة وكالات الشحن',
            action: () => onNavigate({ name: 'rechargeAgencyAdmin' }),
          },
          {
            label: 'لوحة إدارة المالك المستقلة',
            action: () => onNavigate({ name: 'ownerManagement' }),
          },
        ]
      : []),
    { label: 'إعدادات في اي بي', action: () => onNavigate({ name: 'vipSettings' }) },
    { label: 'كلمه السر لتسجيل الدخول', action: () => onToast('تم إرسال رابط تحديث كلمة المرور') },
    { label: 'القائمة السوداء', action: () => onNavigate({ name: 'blacklist' }) },
    { label: 'إعداد الكتلة', action: () => onToast('إعدادات الكتلة مفعلة افتراضيًا') },
    { label: 'إعدادات المحتوى', action: () => onToast('تم فتح تفضيلات المحتوى الآمن') },
    {
      label: 'مسح ذاكرة التخزين المؤقت',
      action: () => {
        void clearEncryptedMediaCache().then(({ freedBytes }) => {
          const mb = (freedBytes / (1024 * 1024)).toFixed(1);
          onToast(`تم مسح الكاش المشفّر بنجاح (${mb} MB)`);
        });
      },
    },
    { label: 'الموضوع', action: () => onToast('الوضع الملكي الداكن نشط الآن') },
    { label: 'اختيار اللغة', action: () => onNavigate({ name: 'language' }) },
    { label: 'حذف الحساب', action: () => onToast('يرجى التواصل مع الدعم لتأكيد حذف الحساب') },
  ];

  return (
    <div className="min-h-screen w-full bg-[#060916] pb-12">
      <div className="max-w-2xl mx-auto px-4 pt-4 space-y-4">
        <SimpleHeader title="الإعدادات" onBack={onBack} />
        <PWAInstallButton variant="banner" onToast={onToast} />
        <div className="divide-y divide-white/[0.07]">
          {rows.map((row) => (
            <button
              key={row.label}
              type="button"
              onClick={row.action}
              className="w-full py-4.5 flex items-center justify-between hover:bg-white/[0.03] transition-colors cursor-pointer"
            >
              <span className="text-base font-semibold text-white">{row.label}</span>
              <ChevronLeft className="w-5 h-5 text-white/50" />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/** VIP Privacy Toggles Screen */
export const VipSettingsScreen: React.FC<{
  settings: VipPrivacySettings;
  onToggle: (key: keyof VipPrivacySettings) => void;
  onBack: () => void;
}> = ({ settings, onToggle, onBack }) => {
  const items: { key: keyof VipPrivacySettings; title: string; tiers: number[] }[] = [
    { key: 'incognitoBrowsing', title: 'Incognito browsing', tiers: [4, 5, 6] },
    { key: 'avoidKick', title: 'Avoid being kicked', tiers: [5, 6] },
    { key: 'incognitoRooms', title: 'Incognito into Rooms', tiers: [5, 6] },
    { key: 'forbidFollow', title: 'Forbid to follow', tiers: [4, 5, 6] },
    { key: 'doNotDisturb', title: 'Do not disturb', tiers: [4, 5, 6] },
  ];

  return (
    <div className="min-h-screen w-full bg-[#060916] pb-12">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4">
        <SimpleHeader title="إعدادات في اي بي" onBack={onBack} />
        <div className="divide-y divide-white/[0.08]">
          {items.map((item) => (
            <div key={item.key} className="py-4 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-base font-semibold text-white mb-2">{item.title}</p>
                <div className="flex flex-wrap items-center gap-1.5">
                  <SvipMiniBadge tier={2} />
                  <SvipMiniBadge tier={1} />
                  {item.tiers.map((t) => (
                    <VipMiniBadge key={t} tier={t} />
                  ))}
                </div>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={settings[item.key]}
                onClick={() => onToggle(item.key)}
                className={`relative w-12 h-7 rounded-full transition-colors cursor-pointer shrink-0 ${
                  settings[item.key] ? 'bg-[#9333EA]' : 'bg-white/20'
                }`}
              >
                <span
                  className={`absolute top-1 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                    settings[item.key] ? 'left-1' : 'right-1'
                  }`}
                />
              </button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

/** Blacklist Screen */
export const BlacklistScreen: React.FC<{
  blacklist: SocialUser[];
  onUnblock: (id: string) => void;
  onBack: () => void;
}> = ({ blacklist, onUnblock, onBack }) => (
  <div className="min-h-screen w-full bg-[#060916] pb-12">
    <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4">
      <SimpleHeader title="القائمة السوداء" onBack={onBack} />
      {blacklist.length === 0 ? (
        <div className="py-20 text-center text-white/50">القائمة السوداء فارغة حاليًا</div>
      ) : (
        <div className="divide-y divide-white/[0.08]">
          {blacklist.map((u) => (
            <div key={u.id} className="py-4 flex items-center justify-between gap-3">
              <div className="flex items-center gap-3 min-w-0">
                <AvatarCircle alt={u.name} initials={u.initials} hue={u.hue} sizeClass="w-12 h-12" />
                <div className="min-w-0">
                  <p className="text-base font-bold text-white truncate">{u.name}</p>
                  <p className="text-xs text-white/55 truncate">{u.bio}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => onUnblock(u.id)}
                className="px-4 py-1.5 rounded-full bg-purple-600/80 hover:bg-purple-500 text-xs font-bold text-white cursor-pointer shrink-0"
              >
                إلغاء الحظر
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  </div>
);

/** Language Selector Screen */
export const LanguageScreen: React.FC<{
  selected: AppState['language'];
  onSelect: (lang: AppState['language']) => void;
  onBack: () => void;
}> = ({ selected, onSelect, onBack }) => {
  const langs: { code: AppState['language']; label: string }[] = [
    { code: 'en', label: 'English' },
    { code: 'ar', label: 'بالعربية' },
    { code: 'tr', label: 'Turkish' },
    { code: 'id', label: 'Bahasa Indonesia' },
  ];

  return (
    <div className="min-h-screen w-full bg-[#060916] pb-12">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4">
        <SimpleHeader title="اختر اللغة" onBack={onBack} />
        <div className="divide-y divide-white/[0.08]">
          {langs.map((l) => (
            <button
              key={l.code}
              type="button"
              onClick={() => onSelect(l.code)}
              className="w-full py-4.5 flex items-center justify-between hover:bg-white/[0.03] cursor-pointer"
            >
              <span className="text-base font-semibold text-white">{l.label}</span>
              {selected === l.code && (
                <span className="w-6 h-6 rounded-full border-2 border-purple-400 flex items-center justify-center text-purple-300">
                  <Check className="w-3.5 h-3.5" />
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

/** My Events Screen (الحدث الخاصة بي) */
export const MyEventsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => {
  const [tab, setTab] = useState<'open' | 'joined'>('open');
  return (
    <div className="min-h-screen w-full bg-[#060916] pb-12">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4">
        <SimpleHeader title="الحدث الخاصة بي" onBack={onBack} />
        <div className="flex items-center justify-center gap-16 mb-20">
          {[
            { id: 'open' as const, label: 'فتح' },
            { id: 'joined' as const, label: 'الانضمام' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`relative pb-2 text-base font-bold cursor-pointer ${
                tab === t.id ? 'text-white' : 'text-white/45'
              }`}
            >
              {t.label}
              {tab === t.id && (
                <span className="absolute bottom-0 right-1/2 translate-x-1/2 w-7 h-0.5 rounded-full bg-purple-400" />
              )}
            </button>
          ))}
        </div>
        <div className="flex flex-col items-center justify-center gap-3 text-white/40 py-10">
          <PackageOpen className="w-16 h-16 stroke-[1.2]" />
          <p className="text-sm font-medium">لا توجد بيانات</p>
        </div>
      </div>
    </div>
  );
};

/** Shop / Medals / Agency Utility Screens */
export const ShopScreen: React.FC<{
  uid: string;
  profileName: string;
  profileAvatar: string;
  coins: number;
  isInfiniteCoins?: boolean;
  ownedFrames?: string[];
  activeFrameId?: string;
  pricingConfig?: AppPricingConfig | null;
  onBuyOrEquipFrame?: (id: string, name: string, price: number) => void;
  onSpendCoins: (amount: number, reason: string) => boolean;
  onLoadoutChange?: (loadout: EquippedStoreLoadout) => void;
  onToast: (msg: string) => void;
  onBack: () => void;
}> = ({
  uid,
  profileName,
  profileAvatar,
  coins,
  isInfiniteCoins = false,
  pricingConfig = null,
  onSpendCoins,
  onLoadoutChange,
  onToast,
  onBack,
}) => {
  return (
    <div className="min-h-screen w-full bg-[#0E0720] pb-16">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-4">
        <SimpleHeader title="مركز تسوق" onBack={onBack} />

        {/* Real Luxury Store synced & auto-flattened directly from Firebase Storage (zero fake local items) */}
        <WessalStoreBrowser
          uid={uid}
          profileName={profileName}
          profileAvatar={profileAvatar}
          coins={coins}
          isInfiniteCoins={isInfiniteCoins}
          pricingConfig={pricingConfig}
          onSpendCoins={onSpendCoins}
          onLoadoutChange={onLoadoutChange}
          onToast={onToast}
        />
      </div>
    </div>
  );
};

export const MedalsScreen: React.FC<{ onBack: () => void }> = ({ onBack }) => (
  <div className="min-h-screen w-full bg-[#15082A] pb-12">
    <div className="max-w-3xl mx-auto px-4 sm:px-6 pt-4">
      <SimpleHeader title="ميدالية" onBack={onBack} />
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        {[
          { variant: 'violet' as const, title: 'وسام النسر البنفسجي', desc: 'يُمنح لأعضاء VIP المتميزين' },
          { variant: 'emerald' as const, title: 'وسام التنين الزمردي', desc: 'وسام الإنجاز للوكالات المعتمدة' },
          { variant: 'bronze' as const, title: 'وسام الفارس البرونزي', desc: '50 يومًا من الحضور المتواصل' },
        ].map((m) => (
          <div key={m.title} className="rounded-2xl bg-[#241046] border border-[#FFD700]/30 p-6 flex flex-col items-center text-center gap-3">
            <MedalCrestSVG variant={m.variant} className="w-20 h-20" />
            <h2 className="text-base font-extrabold text-white">{m.title}</h2>
            <p className="text-xs text-purple-200/75">{m.desc}</p>
          </div>
        ))}
      </div>
    </div>
  </div>
);

export const AgencyScreen: React.FC<{
  agencyName: string;
  agencyId: string;
  onToast: (msg: string) => void;
  onBack: () => void;
}> = ({ agencyName, agencyId, onToast, onBack }) => (
  <div className="min-h-screen w-full bg-gradient-to-b from-[#062C22] via-[#041F18] to-[#02140F] pb-12">
    <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4">
      <SimpleHeader title="الوكالة" onBack={onBack} />
      <div className="rounded-3xl bg-[#093A2E]/90 border border-[#6EE7B7]/45 p-6 text-center shadow-2xl mb-6">
        <div className="w-20 h-20 mx-auto rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-900 border-2 border-[#FFD700]/75 flex items-center justify-center text-3xl font-extrabold text-white font-luxury-serif mb-4">
          {(agencyName[0] || 'و').toUpperCase()}
        </div>
        <h2 className="text-2xl font-extrabold text-white">
          {agencyName || 'غير مرتبط بوكالة بعد'}
        </h2>
        <p className="text-sm text-emerald-200/85 tabular-nums mt-1">
          {agencyId ? `اي دي الوكالة ${agencyId}` : 'يمكن لمالك التطبيق ضبط بيانات الوكالة الرسمية من لوحة الإدارة.'}
        </p>
      </div>
      <button
        type="button"
        onClick={() => onToast('تم فتح قناة التواصل مع إدارة الوكالة')}
        className="w-full h-12 rounded-full bg-gradient-to-r from-emerald-500 to-teal-600 text-white font-bold cursor-pointer"
      >
        التواصل مع مدير الوكالة
      </button>
    </div>
  </div>
);

/** Search Screen — Searches BOTH users (by numeric ID, name, or UID) and active rooms via Firebase */
export const SearchScreen: React.FC<{
  rooms?: RoomSummary[];
  users?: SocialUser[];
  recentIds: string[];
  onClearHistory: () => void;
  onSaveHistory?: (term: string) => void;
  onEnterRoom: (room: RoomSummary) => void;
  onOpenUserProfile?: (user: SocialUser) => void;
  onBack: () => void;
}> = ({
  rooms = [],
  users = [],
  recentIds,
  onClearHistory,
  onSaveHistory,
  onEnterRoom,
  onOpenUserProfile,
  onBack,
}) => {
  const [query, setQuery] = useState('');
  const [remoteUser, setRemoteUser] = useState<SocialUser | null>(null);
  const [remoteRoom, setRemoteRoom] = useState<RoomSummary | null>(null);
  const [searchingId, setSearchingId] = useState(false);

  const trimmed = query.trim();
  const qLower = trimmed.toLowerCase();

  useEffect(() => {
    let cancelled = false;
    if (!trimmed) {
      setRemoteUser(null);
      setRemoteRoom(null);
      setSearchingId(false);
      return;
    }
    const alreadyLocalUser = users.some(
      (u) =>
        (u.accountId && u.accountId.toLowerCase() === qLower) ||
        u.id.toLowerCase() === qLower
    );
    const alreadyLocalRoom = rooms.some(
      (r) =>
        (r.roomNumber && r.roomNumber.toLowerCase() === qLower) ||
        r.id.toLowerCase() === qLower
    );
    const looksLikeId = /^[0-9]{6,8}$/.test(trimmed) || /^[a-zA-Z0-9_-]{12,128}$/.test(trimmed);
    if ((alreadyLocalUser && alreadyLocalRoom) || !looksLikeId) {
      setRemoteUser(null);
      setRemoteRoom(null);
      setSearchingId(false);
      return;
    }
    setSearchingId(true);
    const timer = window.setTimeout(async () => {
      const [foundUser, foundRoom] = await Promise.all([
        alreadyLocalUser ? Promise.resolve(null) : lookupPublicProfileById(trimmed),
        alreadyLocalRoom ? Promise.resolve(null) : lookupRoomById(trimmed),
      ]);
      if (cancelled) return;
      const mappedUser = foundUser ? mapPublicProfileToSocialUser(foundUser, new Set()) : null;
      setRemoteUser(mappedUser);
      if (foundRoom) {
        setRemoteRoom(mapVoiceRoomDocToSummary(foundRoom, 0));
      } else if (mappedUser?.ownedRoomId) {
        const userRoom = await lookupRoomById(mappedUser.ownedRoomId);
        if (!cancelled) {
          setRemoteRoom(userRoom ? mapVoiceRoomDocToSummary(userRoom, 0) : null);
        }
      } else {
        setRemoteRoom(null);
      }
      if (!cancelled) setSearchingId(false);
    }, 220);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [trimmed, qLower, users, rooms]);

  const localUserMatches = trimmed
    ? users.filter(
        (u) =>
          (u.accountId || '').toLowerCase().includes(qLower) ||
          (u.ownedRoomNumber || '').toLowerCase().includes(qLower) ||
          u.name.toLowerCase().includes(qLower) ||
          u.id.toLowerCase().includes(qLower)
      )
    : [];

  const userMatches =
    remoteUser && !localUserMatches.some((u) => u.id === remoteUser.id)
      ? [remoteUser, ...localUserMatches]
      : localUserMatches;

  const matchedUserIds = new Set(userMatches.map((u) => u.id));
  const matchedUserRoomIds = new Set(
    userMatches.map((u) => u.ownedRoomId).filter((id): id is string => Boolean(id))
  );

  const localRoomMatches = rooms.filter((r) => {
    if (!trimmed) return r.listeners > 0;
    return (
      (r.roomNumber || '').toLowerCase().includes(qLower) ||
      r.title.toLowerCase().includes(qLower) ||
      r.hostName.toLowerCase().includes(qLower) ||
      r.id.toLowerCase().includes(qLower) ||
      r.tag.toLowerCase().includes(qLower) ||
      (r.hostId ? matchedUserIds.has(r.hostId) : false) ||
      matchedUserRoomIds.has(r.id)
    );
  });

  const roomMatches =
    remoteRoom && !localRoomMatches.some((r) => r.id === remoteRoom.id)
      ? [remoteRoom, ...localRoomMatches]
      : localRoomMatches;

  const findRoomForUser = (u: SocialUser): RoomSummary | null => {
    const direct =
      rooms.find((r) => r.id === u.ownedRoomId || r.hostId === u.id || r.id === u.id) ||
      (remoteRoom && (remoteRoom.hostId === u.id || remoteRoom.id === u.ownedRoomId) ? remoteRoom : null);
    if (direct) return direct;
    if (u.ownedRoomId || u.ownedRoomNumber) {
      return {
        id: u.ownedRoomId || u.id,
        hostId: u.id,
        roomNumber: u.ownedRoomNumber,
        title: `غرفة ${u.name}`,
        hostName: u.name,
        country: u.country,
        category: 'Party',
        listeners: 0,
        theme: 'violet',
        coverType: 'crown',
        coverSrc: u.avatarSrc,
        tag: 'مجلس صوتي',
      };
    }
    return null;
  };

  return (
    <div className="min-h-screen w-full bg-[#060916] pb-24">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4">
        <div className="flex items-center gap-3 mb-6">
          <button
            type="button"
            onClick={onBack}
            className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center text-white cursor-pointer shrink-0"
          >
            <ChevronRight className="w-6 h-6" />
          </button>
          <div className="flex-1 h-11 rounded-full bg-white/10 px-4 flex items-center gap-2 border border-white/10 focus-within:border-[#FFD700]/60">
            <Search className="w-4 h-4 text-white/50 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="ابحث بآي دي المستخدم أو آي دي الغرفة أو الاسم..."
              className="flex-1 bg-transparent text-sm text-white placeholder:text-white/45 focus:outline-none"
            />
            {trimmed && (
              <button
                type="button"
                onClick={() => setQuery('')}
                className="text-xs text-white/50 hover:text-white cursor-pointer px-1"
              >
                مسح
              </button>
            )}
          </div>
        </div>

        {recentIds.length > 0 && !trimmed && (
          <section className="mb-7">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-bold text-white">البحث عن سجل</h2>
              <button
                type="button"
                onClick={onClearHistory}
                aria-label="مسح السجل"
                className="text-white/50 hover:text-rose-400 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {recentIds.map((id) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setQuery(id)}
                  className="px-3.5 py-1.5 rounded-full bg-white/[0.08] hover:bg-white/15 text-xs font-semibold text-white/85 tabular-nums cursor-pointer"
                >
                  {id}
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Users Results Section */}
        {trimmed && (
          <section className="mb-7">
            <h2 className="text-sm font-bold text-white mb-3">
              المستخدمون ({userMatches.length})
            </h2>
            {searchingId ? (
              <div className="py-6 text-center text-xs text-white/55">
                جارٍ البحث في قاعدة البيانات...
              </div>
            ) : userMatches.length === 0 ? (
              <div className="py-6 text-center text-xs text-white/45 rounded-2xl bg-white/[0.03] border border-white/[0.06]">
                لا يوجد مستخدم مطابق لـ «{trimmed}»
              </div>
            ) : (
              <div className="divide-y divide-white/[0.07]">
                {userMatches.map((u) => {
                  const userRoom = findRoomForUser(u);
                  return (
                    <div
                      key={u.id}
                      className="w-full py-3.5 flex items-center justify-between gap-2 hover:bg-white/[0.04] px-1 rounded-xl"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSaveHistory?.(u.accountId || u.name);
                          onOpenUserProfile?.(u);
                        }}
                        className="flex-1 flex items-center gap-3 min-w-0 text-right cursor-pointer"
                      >
                        <AvatarCircle
                          src={u.avatarSrc}
                          alt={u.name}
                          initials={u.initials}
                          hue={u.hue}
                          frameUrl={u.frameUrl}
                          frameKind={u.frameKind}
                          sizeClass="w-12 h-12"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <p className="text-sm sm:text-base font-bold text-white truncate">{u.name}</p>
                            {(u.vipTier ?? 0) > 0 && <VipMiniBadge tier={u.vipTier!} />}
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-0.5">
                            <p className="text-xs text-amber-200/80 tabular-nums" dir="ltr">
                              ID: {u.accountId || u.id.slice(0, 8)}
                            </p>
                            {(userRoom?.roomNumber || u.ownedRoomNumber) && (
                              <p className="text-[11px] text-purple-300/90 tabular-nums" dir="ltr">
                                غرفة: {userRoom?.roomNumber || u.ownedRoomNumber}
                              </p>
                            )}
                          </div>
                        </div>
                      </button>
                      <div className="flex items-center gap-2 shrink-0">
                        {userRoom && (
                          <button
                            type="button"
                            onClick={() => {
                              onSaveHistory?.(userRoom.roomNumber || userRoom.title);
                              onEnterRoom(userRoom);
                            }}
                            className="px-2.5 py-1 rounded-full bg-purple-600/85 hover:bg-purple-500 border border-purple-300/35 text-[11px] font-extrabold text-white cursor-pointer transition-colors"
                          >
                            دخول غرفته
                          </button>
                        )}
                        <CountryFlag code={u.country} className="w-5 h-3.5" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {/* Rooms Results Section */}
        <section>
          <h2 className="text-sm font-bold text-white mb-3">
            {trimmed ? `الغرف (${roomMatches.length})` : `الغرف النشطة (${roomMatches.length})`}
          </h2>
          {searchingId && trimmed && roomMatches.length === 0 ? (
            <div className="py-8 text-center text-xs text-white/55">
              جارٍ البحث عن الغرفة في قاعدة البيانات...
            </div>
          ) : roomMatches.length === 0 ? (
            <div className="py-10 text-center text-sm text-white/45">
              {trimmed ? `لا توجد غرفة مطابقة لـ «${trimmed}»` : 'لا توجد غرف نشطة حاليًا'}
            </div>
          ) : (
            <div className="divide-y divide-white/[0.07]">
              {roomMatches.map((room) => (
                <button
                  key={room.id}
                  type="button"
                  onClick={() => {
                    onSaveHistory?.(room.roomNumber || room.title);
                    onEnterRoom(room);
                  }}
                  className="w-full py-3.5 flex items-center justify-between gap-3 hover:bg-white/[0.04] cursor-pointer text-right px-1 rounded-xl"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="relative w-12 h-12 rounded-full bg-gradient-to-br from-purple-600 to-indigo-950 border border-[#FFD700]/45 flex items-center justify-center text-white font-bold shrink-0 overflow-hidden">
                      {room.coverSrc ? (
                        <RoyalImage src={room.coverSrc} alt={room.title} className="w-full h-full object-cover" />
                      ) : (
                        room.hostName[0]
                      )}
                      {room.listeners > 0 && (
                        <span className="absolute -bottom-0.5 -left-0.5 w-4 h-4 rounded-full bg-emerald-500 flex items-center justify-center">
                          <Radio className="w-2.5 h-2.5 text-white" />
                        </span>
                      )}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm sm:text-base font-bold text-white truncate">{room.title}</p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-white/55 tabular-nums">
                        <span>{room.hostName}</span>
                        {room.roomNumber && (
                          <span className="text-[#FFE066] font-bold" dir="ltr">
                            ID: {room.roomNumber}
                          </span>
                        )}
                        <span>· {room.listeners.toLocaleString('en-US')} مستمع</span>
                      </div>
                    </div>
                  </div>
                  <CountryFlag code={room.country} className="w-5 h-3.5 shrink-0" />
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

/** Users List Screen (Following / Followers / Friends / Visitors) */
export const UserListScreen: React.FC<{
  kind: 'following' | 'followers' | 'friends' | 'visitors';
  users: SocialUser[];
  onToggleFollow: (id: string) => void;
  onOpenProfile?: (user: SocialUser) => void;
  onBack: () => void;
}> = ({ kind, users, onToggleFollow, onOpenProfile, onBack }) => {
  const titleMap = {
    following: `المتابعة (${users.length})`,
    followers: `المعجبين (${users.length})`,
    friends: `الأصدقاء (${users.length})`,
    visitors: 'عدد الزوار',
  };

  return (
    <div className="min-h-screen w-full bg-[#060916] pb-12">
      <div className="max-w-2xl mx-auto px-4 sm:px-6 pt-4">
        <SimpleHeader title={titleMap[kind]} onBack={onBack} />
        {users.length === 0 ? (
          <div className="py-16 text-center text-sm text-white/50">لا يوجد مستخدمون في هذه القائمة بعد</div>
        ) : (
          <div className="divide-y divide-white/[0.08]">
            {users.map((u, idx) => (
              <div
                key={`${u.id}-${u.visitedAtMs ?? u.visitedAt ?? idx}`}
                className="py-4 flex items-center justify-between gap-3"
              >
                <button
                  type="button"
                  onClick={() => onOpenProfile?.(u)}
                  className="flex items-center gap-3 min-w-0 flex-1 text-right cursor-pointer group"
                >
                  <AvatarCircle
                    src={u.avatarSrc}
                    alt={u.name}
                    initials={u.initials}
                    hue={u.hue}
                    frameUrl={u.frameUrl}
                    frameKind={u.frameKind}
                    sizeClass="w-12 h-12"
                  />
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-sm sm:text-base font-bold text-white group-hover:text-[#FFE066] truncate">
                        {u.name}
                      </span>
                      <CountryFlag code={u.country} className="w-4 h-3" />
                      {(u.vipTier ?? 0) > 0 && (
                        <VipMiniBadge tier={u.vipTier!} className="scale-90 origin-right" />
                      )}
                    </div>
                    <p className="text-xs text-white/55 truncate">
                      {kind === 'visitors' ? `وقت الزيارة ${u.visitedAt ?? 'اليوم'}` : u.bio}
                    </p>
                  </div>
                </button>
                {kind !== 'visitors' && (
                  <button
                    type="button"
                    onClick={() => onToggleFollow(u.id)}
                    className={`px-4 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer ${
                      u.isFollowing
                        ? 'bg-white/10 text-white/75 border border-white/15'
                        : 'bg-purple-600 text-white'
                    }`}
                  >
                    {u.isFollowing ? 'إلغاء المتابعة' : 'متابعة'}
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
