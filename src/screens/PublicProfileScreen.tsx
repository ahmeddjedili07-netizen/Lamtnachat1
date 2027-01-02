import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronRight,
  ChevronLeft,
  Copy,
  Edit3,
  Heart,
  Home,
  MessageCircle,
  MoreHorizontal,
  X,
  Zap,
  Lock,
  Sparkles,
  Car,
} from 'lucide-react';
import { APP_IMAGES } from '../data/assets';
import type { RoomSummary, ScreenRoute, SocialUser, UserProfile } from '../types/app';
import { AvatarCircle, RoyalImage } from '../components/AvatarWithFrame';
import { ClanLevelCard } from '../components/ClanLevelCard';
import { SvgaPlayer } from '../components/SvgaPlayer';
import { AlphaVideoPlayer } from '../components/AlphaVideoPlayer';
import {
  BoxingGlovesSVG,
  CharmMiniBadge,
  CountryFlag,
  GiftVectorIcon,
  HostGoldBadge,
  MedalCrestSVG,
  OwnerGoldBadge,
  PurpleGuitarSVG,
  VelvetRoseSVG,
  VipCrystalCrest,
  VipMiniBadge,
  WealthMiniBadge,
  WingedHeartSVG,
} from '../components/LuxuryAssets';
import {
  fetchUserReceivedGiftStats,
  fetchUserSocialGraph,
  recordProfileVisitInFirestore,
  submitUserReport,
  type ReceivedGiftSummary,
  type SocialGraphSnapshot,
  type TopSupporterSummary,
} from '../lib/appFirestore';
import { getEquippedStoreLoadout } from '../utils/storeInventory';
import { isOwnerAccountId } from '../lib/walletFirestore';

interface PublicProfileProps {
  profile: UserProfile;
  targetUser?: SocialUser;
  allUsers?: SocialUser[];
  isOwnerEmail?: boolean;
  rooms?: RoomSummary[];
  onToggleFollow?: (userId: string) => void;
  onBlockUser?: (user: SocialUser) => void;
  onEnterRoom?: (room: RoomSummary) => void;
  onOpenChat?: (user: SocialUser) => void;
  onNavigate: (route: ScreenRoute) => void;
  onCopyId: (id: string) => void;
  onToast: (msg: string) => void;
  onBack: () => void;
}

const OrnateSectionHeading: React.FC<{
  title: string;
  onMore?: () => void;
}> = ({ title, onMore }) => (
  <div className="relative flex items-center justify-center my-6">
    {onMore && (
      <button
        type="button"
        onClick={onMore}
        aria-label={`عرض المزيد من ${title}`}
        className="absolute left-0 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center text-white/75 cursor-pointer"
      >
        <ChevronLeft className="w-5 h-5" />
      </button>
    )}
    <div className="flex items-center gap-3">
      <svg viewBox="0 0 60 14" className="w-14 h-3.5 text-purple-200/75" fill="none">
        <path
          d="M58 7 H22 C16 7 12 2 6 4 C2 5 2 10 8 10 C13 10 15 6 19 7"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
      <h2 className="text-lg sm:text-xl font-bold text-white whitespace-nowrap">{title}</h2>
      <svg viewBox="0 0 60 14" className="w-14 h-3.5 text-purple-200/75 scale-x-[-1]" fill="none">
        <path
          d="M58 7 H22 C16 7 12 2 6 4 C2 5 2 10 8 10 C13 10 15 6 19 7"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
        />
      </svg>
    </div>
  </div>
);

const RealMediaThumb: React.FC<{
  url: string;
  kind?: 'svga' | 'video' | 'image';
  alt: string;
  className?: string;
}> = ({ url, kind, alt, className = 'w-14 h-14' }) => {
  const lower = url.toLowerCase();
  const resolved =
    kind ||
    (lower.includes('.svga')
      ? 'svga'
      : lower.includes('.mp4') || lower.includes('.webm') || lower.includes('.mov')
        ? 'video'
        : 'image');

  if (resolved === 'svga') {
    return (
      <div className={`relative flex items-center justify-center overflow-hidden ${className}`}>
        <SvgaPlayer url={url} className="w-full h-full" contentMode="AspectFit" alt={alt} />
      </div>
    );
  }
  if (resolved === 'video') {
    return (
      <div className={`relative flex items-center justify-center overflow-hidden ${className}`}>
        <AlphaVideoPlayer url={url} className="w-full h-full" loop muted maxWidth={200} alt={alt} />
      </div>
    );
  }
  return (
    <img
      src={url}
      alt={alt}
      referrerPolicy="no-referrer"
      className={`object-contain ${className}`}
    />
  );
};

export const PublicProfileScreen: React.FC<PublicProfileProps> = ({
  profile,
  targetUser,
  allUsers = [],
  isOwnerEmail = false,
  rooms = [],
  onToggleFollow,
  onBlockUser,
  onEnterRoom,
  onOpenChat,
  onNavigate,
  onCopyId,
  onToast,
  onBack,
}) => {
  const isOther = Boolean(targetUser);
  const subjectUid = targetUser ? targetUser.id : profile.id;

  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showCoverFull, setShowCoverFull] = useState(false);
  const [showPinModal, setShowPinModal] = useState(false);
  const [pinInput, setPinInput] = useState('');

  // Real Firestore social graph for another user's profile (zero fake numbers!)
  const [otherGraph, setOtherGraph] = useState<SocialGraphSnapshot | null>(null);
  // Real Firestore received gifts & top supporters (zero fake gifts!)
  const [receivedGifts, setReceivedGifts] = useState<ReceivedGiftSummary[]>([]);
  const [supporters, setSupporters] = useState<TopSupporterSummary[]>([]);

  const visitRecordedRef = useRef<string>('');

  // Fetch real social graph when viewing another user
  useEffect(() => {
    let cancelled = false;
    if (!targetUser?.id) {
      setOtherGraph(null);
      return;
    }
    fetchUserSocialGraph(targetUser.id).then((graph) => {
      if (!cancelled) setOtherGraph(graph);
    });
    return () => {
      cancelled = true;
    };
  }, [targetUser?.id, targetUser?.isFollowing]);

  // Record a fresh timestamped visit every time we open another user's profile
  useEffect(() => {
    if (!targetUser?.id || !profile.id || targetUser.id === profile.id) return;
    const visitKey = `${profile.id}->${targetUser.id}`;
    if (visitRecordedRef.current === visitKey) return;
    visitRecordedRef.current = visitKey;
    void recordProfileVisitInFirestore(targetUser.id, {
      uid: profile.id,
      name: profile.name,
      avatar: profile.avatar,
      accountId: profile.accountId,
      country: profile.country,
      vipTier: profile.vipTier,
      frameUrl: profile.frameUrl,
      frameKind: profile.frameKind,
    });
  }, [
    targetUser?.id,
    profile.id,
    profile.name,
    profile.avatar,
    profile.accountId,
    profile.country,
    profile.vipTier,
    profile.frameUrl,
    profile.frameKind,
  ]);

  // Fetch real received gifts & top supporters from /giftDiamondCredits
  useEffect(() => {
    let cancelled = false;
    if (!subjectUid) {
      setReceivedGifts([]);
      setSupporters([]);
      return;
    }
    fetchUserReceivedGiftStats(subjectUid).then((res) => {
      if (cancelled) return;
      setReceivedGifts(res.gifts);
      setSupporters(res.supporters);
    });
    return () => {
      cancelled = true;
    };
  }, [subjectUid]);

  const ownLoadout = useMemo(
    () => (!isOther && profile.id ? getEquippedStoreLoadout(profile.id) : null),
    [isOther, profile.id]
  );

  const displayName = targetUser ? targetUser.name : profile.name;
  const displayId = targetUser ? targetUser.accountId || '—' : profile.accountId || '—';
  const displayAge = targetUser ? targetUser.age : profile.age;
  const displayGender = targetUser ? targetUser.gender : profile.gender;
  const displayCountry = targetUser ? targetUser.country : profile.country;
  const displayAvatar = targetUser ? targetUser.avatarSrc || '' : profile.avatar || '';
  const displayCover = targetUser ? targetUser.coverSrc || '' : profile.cover || '';
  const displayBio = targetUser ? targetUser.bio : profile.bio;
  const displayVip = targetUser ? (targetUser.vipTier ?? 0) : profile.vipTier;
  const displayCharm = targetUser ? targetUser.charmLevel : profile.charmLevel;
  const displayWealth = targetUser ? targetUser.wealthLevel : profile.wealthLevel;

  // Real equipped frame & entry/vehicle ONLY (no fake placeholders!)
  const displayFrameUrl = targetUser ? targetUser.frameUrl : profile.frameUrl;
  const displayFrameKind = targetUser ? targetUser.frameKind : profile.frameKind;
  const displayFrameName = targetUser
    ? targetUser.frameName || 'إطار مفعّل'
    : ownLoadout?.frame?.name || 'إطار مفعّل';

  const rawOwnEntryKind = ownLoadout?.entry?.kind;
  const resolvedOwnEntryKind: 'svga' | 'video' | 'image' | undefined =
    rawOwnEntryKind === 'svga' || rawOwnEntryKind === 'video' || rawOwnEntryKind === 'image'
      ? rawOwnEntryKind
      : undefined;
  const displayEntryUrl = targetUser ? targetUser.entryUrl : ownLoadout?.entry?.url;
  const displayEntryKind = targetUser ? targetUser.entryKind : resolvedOwnEntryKind;
  const displayEntryName = !isOther ? ownLoadout?.entry?.name || 'دخولية مفعّلة' : 'دخولية مفعّلة';

  // Strictly real counts — zero fake defaults
  const displayFollowers = targetUser
    ? (otherGraph?.followerIds.length ?? 0)
    : profile.followersCount;
  const displayFollowing = targetUser
    ? (otherGraph?.followingIds.length ?? 0)
    : profile.followingCount;
  const displayFriends = targetUser
    ? (otherGraph?.friendIds.length ?? 0)
    : profile.friendsCount;

  const storeOwnedFrames = targetUser
    ? (targetUser.ownedFramesCount ?? 0)
    : (profile.ownedFramesCount ?? 0);
  const storeOwnedVehicles = targetUser
    ? (targetUser.ownedVehiclesCount ?? 0)
    : (profile.ownedVehiclesCount ?? 0);

  const realFramesCount =
    Math.max(storeOwnedFrames, displayFrameUrl ? 1 : 0) + (displayVip > 0 ? 1 : 0);
  const realVehiclesCount = Math.max(storeOwnedVehicles, displayEntryUrl ? 1 : 0);

  const displayAgencyName = targetUser ? targetUser.agencyName : profile.agencyName;
  const displayAgencyId = targetUser ? targetUser.agencyId : profile.agencyId;
  const isOfflineOverWeek = Boolean(targetUser && (targetUser.lastActiveDaysAgo ?? 0) > 7);

  const handleTrackUser = () => {
    if (!targetUser) return;
    if (isOfflineOverWeek) {
      onToast(
        `لا يمكن تتبع ${targetUser.name} — غير متصل منذ أكثر من أسبوع (${targetUser.lastActiveDaysAgo} يومًا)`
      );
      return;
    }
    const activeRoom = rooms.find((r) => r.id === targetUser.currentRoomId) ?? null;
    if (!activeRoom) {
      onToast(`${targetUser.name} غير موجود في أي غرفة حاليًا`);
      return;
    }
    onToast(`جارٍ التتبع إلى غرفة ${activeRoom.title}`);
    onEnterRoom?.(activeRoom);
  };

  const handleEnterOwnerRoom = () => {
    if (!targetUser) return;
    if (targetUser.roomLocked) {
      setPinInput('');
      setShowPinModal(true);
      return;
    }
    const ownRoom = rooms.find((r) => r.id === targetUser.ownedRoomId) ?? null;
    if (!ownRoom) {
      onToast(`${targetUser.name} لا يملك غرفة صوتية نشطة حاليًا`);
      return;
    }
    onEnterRoom?.(ownRoom);
  };

  const handleVerifyRoomPin = () => {
    if (!targetUser) return;
    const expected = targetUser.roomPin || '';
    if (expected && pinInput === expected) {
      setShowPinModal(false);
      const ownRoom = rooms.find((r) => r.id === targetUser.ownedRoomId) ?? null;
      if (ownRoom) {
        onToast('تم التحقق من كلمة المرور والدخول للغرفة');
        onEnterRoom?.(ownRoom);
      } else {
        onToast('الغرفة غير متاحة حاليًا');
      }
    } else {
      onToast('كلمة المرور غير صحيحة');
    }
  };

  const handleSubmitReport = async () => {
    if (!targetUser || !profile.id) return;
    setShowMoreMenu(false);
    try {
      await submitUserReport({
        reporterUid: profile.id,
        reporterName: profile.name,
        targetType: 'user',
        targetId: targetUser.id,
        targetName: targetUser.name,
        reason: 'بلاغ مراجعة حساب من الملف الشخصي',
      });
      onToast(`تم إرسال بلاغ مراجعة بخصوص ${targetUser.name} إلى إدارة المنصة`);
    } catch {
      onToast('تعذر إرسال البلاغ حاليًا — حاول مرة أخرى');
    }
  };

  return (
    <div
      className={`min-h-screen w-full bg-[#1C0733] overflow-x-hidden ${isOther ? 'pb-28' : 'pb-16'}`}
    >
      <div className="max-w-4xl mx-auto">
        {/* Cover Banner + Overlapping Avatar (Zero fake cover photo!) */}
        <div
          className={`relative h-60 sm:h-72 w-full overflow-hidden ${displayCover ? 'cursor-pointer' : ''}`}
          onClick={() => {
            if (displayCover) setShowCoverFull(true);
          }}
        >
          {displayCover ? (
            <RoyalImage
              src={displayCover}
              alt="غلاف الحساب"
              className="w-full h-full object-cover object-center"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#3B0A4E] via-[#22073D] to-[#0E041C]" />
          )}
          <div className="absolute inset-0 bg-gradient-to-b from-black/45 via-transparent to-[#1C0733]" />

          {/* Top Controls */}
          <div
            className="absolute top-4 right-4 left-4 flex items-center justify-between z-10"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={onBack}
              aria-label="رجوع"
              className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-sm hover:bg-black/65 flex items-center justify-center text-white cursor-pointer"
            >
              <ChevronRight className="w-6 h-6" />
            </button>

            {isOther ? (
              <button
                type="button"
                onClick={() => setShowMoreMenu(true)}
                aria-label="المزيد من الخيارات"
                className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-sm hover:bg-black/65 flex items-center justify-center text-white cursor-pointer"
              >
                <MoreHorizontal className="w-6 h-6" />
              </button>
            ) : (
              <button
                type="button"
                onClick={() => onNavigate({ name: 'editProfile' })}
                aria-label="تحرير"
                className="w-11 h-11 rounded-full bg-black/45 backdrop-blur-sm hover:bg-black/65 flex items-center justify-center text-white cursor-pointer"
              >
                <Edit3 className="w-5 h-5" />
              </button>
            )}
          </div>
        </div>

        {/* Identity Section */}
        <div className="relative -mt-10 px-4 sm:px-6 pt-6 pb-7 overflow-hidden">
          <div className="absolute inset-0 pointer-events-none">
            <RoyalImage
              src={APP_IMAGES.eaglePurpleBg}
              alt="خلفية الملف الشخصي"
              className="w-full h-full object-cover object-center opacity-55"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-[#1C0733]/40 via-[#1C0733]/65 to-[#1C0733]" />
          </div>

          <div className="relative">
            {/* Avatar overlapping on the Right */}
            <div className="flex items-end justify-between gap-4 -mt-16 mb-3">
              <div className="relative shrink-0">
                <AvatarCircle
                  src={displayAvatar}
                  alt={displayName}
                  initials={displayName[0]}
                  hue={targetUser?.hue}
                  sizeClass="w-24 h-24 sm:w-28 sm:h-28"
                  ringClass="border-2 border-white/40"
                  frameUrl={displayFrameUrl}
                  frameKind={displayFrameKind}
                  animateFrame
                />
                {isOther && (
                  <span
                    className={`absolute bottom-1 left-1 w-4 h-4 rounded-full border-2 border-[#1C0733] z-20 ${
                      isOfflineOverWeek
                        ? 'bg-slate-400'
                        : 'bg-emerald-400 shadow-[0_0_8px_#34D399]'
                    }`}
                    title={isOfflineOverWeek ? 'غير متصل منذ أكثر من أسبوع' : 'متصل الآن'}
                  />
                )}
              </div>

              <div className="flex-1 text-right pb-1 min-w-0">
                <div className="flex flex-wrap items-center gap-2 mb-2">
                  {displayAge > 0 && (
                    <span
                      className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-white text-xs font-bold tabular-nums shadow ${
                        displayGender === 'female' ? 'bg-pink-500' : 'bg-[#2563EB]'
                      }`}
                    >
                      <span>{displayGender === 'female' ? '♀' : '♂'}</span>
                      <span>{displayAge}</span>
                    </span>
                  )}
                  <CountryFlag code={displayCountry} className="w-5 h-3.5" />
                  <h1 className="text-xl sm:text-2xl font-extrabold purple-glow-text truncate">
                    {displayName}
                  </h1>
                  {((!isOther && isOwnerEmail) || isOwnerAccountId(displayId)) && (
                    <OwnerGoldBadge />
                  )}
                  <ClanLevelCard
                    level={Math.min(9, Math.max(1, Math.ceil((displayWealth || 1) / 10)))}
                    agencyName={displayAgencyName || 'وكالة لمتنا الرسمية'}
                    agencyId={displayAgencyId || 'LMT-001'}
                    compact
                  />
                </div>

                {/* Badges Row */}
                <div className="flex flex-wrap items-center gap-2 mb-2.5">
                  {displayVip > 0 && <VipMiniBadge tier={displayVip} />}
                  <CharmMiniBadge level={displayCharm} />
                  <WealthMiniBadge level={displayWealth} />
                  <button
                    type="button"
                    onClick={() => onCopyId(displayId)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-white/85 hover:text-[#FFD700] tabular-nums cursor-pointer"
                  >
                    <span dir="ltr">ID:{displayId}</span>
                    <Copy className="w-3.5 h-3.5" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {(!isOther || targetUser?.isHost) && <HostGoldBadge />}
                  {isOfflineOverWeek && (
                    <span className="px-2.5 py-0.5 rounded-full bg-slate-700/80 border border-white/20 text-[11px] font-bold text-white/80">
                      غير متصل منذ {targetUser?.lastActiveDaysAgo} يومًا
                    </span>
                  )}
                  {isOther && targetUser?.roomLocked && (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-amber-900/70 border border-[#FFD700]/45 text-[11px] font-bold text-[#FDE68A]">
                      <Lock className="w-3 h-3" />
                      غرفة مقفلة
                    </span>
                  )}
                </div>
              </div>
            </div>

            {/* Ornamental Bio Quote Box */}
            <div className="rounded-2xl bg-[#3B1361]/65 backdrop-blur-sm border border-purple-300/20 px-5 py-3.5 mb-5 flex items-center justify-between gap-3">
              <span className="text-2xl font-black text-fuchsia-400/90 leading-none select-none">
                &raquo;
              </span>
              <p className="text-sm sm:text-base font-medium text-white text-center flex-1">
                {displayBio || 'لا توجد سيرة ذاتية'}
              </p>
              <span className="text-2xl font-black text-fuchsia-400/90 leading-none select-none">
                &laquo;
              </span>
            </div>

            {/* 3-Column Real Stats Bar (Zero fake numbers!) */}
            <div className="rounded-2xl bg-[#2A0B4B]/80 border border-purple-400/20 grid grid-cols-3 py-4 mb-5">
              {[
                { label: 'المعجبين', val: displayFollowers, kind: 'followers' as const },
                { label: 'متابعة', val: displayFollowing, kind: 'following' as const },
                { label: 'الأصدقاء', val: displayFriends, kind: 'friends' as const },
              ].map((stat, i) => (
                <button
                  key={stat.kind}
                  type="button"
                  onClick={() =>
                    onNavigate({ name: 'userList', kind: stat.kind, userId: targetUser?.id })
                  }
                  className={`flex flex-col items-center gap-0.5 hover:bg-white/5 transition-colors cursor-pointer ${
                    i !== 2 ? 'border-l border-white/15' : ''
                  }`}
                >
                  <span className="text-xl sm:text-2xl font-extrabold text-white tabular-nums">
                    {stat.val}
                  </span>
                  <span className="text-xs sm:text-sm text-purple-100/80">{stat.label}</span>
                </button>
              ))}
            </div>

            {/* 50/50 Real Owned Collectibles: Frames & Entries/Vehicles (ZERO fake icons!) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={() => !isOther && onNavigate({ name: 'shop' })}
                className={`rounded-2xl bg-gradient-to-br from-[#2B0C52] to-[#1A0633] border border-purple-300/25 p-4 text-right transition-colors ${
                  !isOther ? 'hover:border-[#FFD700]/55 cursor-pointer' : 'cursor-default'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-base font-bold text-white flex items-center gap-1.5">
                    <Sparkles className="w-4 h-4 text-[#FFD700]" />
                    إطارات
                  </span>
                  <span className="text-xs font-semibold text-amber-200 inline-flex items-center gap-1 tabular-nums">
                    الإجمالي: {realFramesCount}
                    {!isOther && <ChevronLeft className="w-4 h-4" />}
                  </span>
                </div>
                <div className="flex items-center justify-center gap-4 min-h-[56px]">
                  {!displayFrameUrl && displayVip <= 0 ? (
                    <span className="text-xs text-white/45">لا توجد إطارات مملوكة حاليًا</span>
                  ) : (
                    <>
                      {displayFrameUrl && (
                        <div className="flex flex-col items-center gap-1">
                          <RealMediaThumb
                            url={displayFrameUrl}
                            kind={displayFrameKind}
                            alt={displayFrameName}
                            className="w-14 h-14"
                          />
                          <span className="text-[10px] text-amber-200/90 max-w-[84px] truncate">
                            {displayFrameName}
                          </span>
                        </div>
                      )}
                      {displayVip > 0 && (
                        <div className="flex flex-col items-center gap-1">
                          <VipCrystalCrest tier={displayVip} size="sm" />
                          <span className="text-[10px] font-bold text-[#FFE066]">
                            VIP {displayVip}
                          </span>
                        </div>
                      )}
                    </>
                  )}
                </div>
              </button>

              <button
                type="button"
                onClick={() => !isOther && onNavigate({ name: 'shop' })}
                className={`rounded-2xl bg-gradient-to-br from-[#3A0C1B] to-[#1F0712] border border-rose-300/25 p-4 text-right transition-colors ${
                  !isOther ? 'hover:border-[#FFD700]/55 cursor-pointer' : 'cursor-default'
                }`}
              >
                <div className="flex items-center justify-between mb-3">
                  <span className="text-base font-bold text-white flex items-center gap-1.5">
                    <Car className="w-4 h-4 text-rose-300" />
                    الدخوليات
                  </span>
                  <span className="text-xs font-semibold text-amber-200 inline-flex items-center gap-1 tabular-nums">
                    الإجمالي: {realVehiclesCount}
                    {!isOther && <ChevronLeft className="w-4 h-4" />}
                  </span>
                </div>
                <div className="flex items-center justify-center gap-4 min-h-[56px]">
                  {displayEntryUrl ? (
                    <div className="flex flex-col items-center gap-1">
                      <RealMediaThumb
                        url={displayEntryUrl}
                        kind={displayEntryKind}
                        alt={displayEntryName}
                        className="w-16 h-14"
                      />
                      <span className="text-[10px] text-rose-200/90 max-w-[110px] truncate">
                        {displayEntryName}
                      </span>
                    </div>
                  ) : (
                    <span className="text-xs text-white/45">لا توجد دخوليات مملوكة حاليًا</span>
                  )}
                </div>
              </button>
            </div>
          </div>
        </div>

        <div className="px-4 sm:px-6 space-y-6">
          {/* Real Top Supporters (مؤيد) */}
          <section>
            <OrnateSectionHeading title="مؤيد" />
            <div className="relative rounded-2xl bg-gradient-to-b from-[#341259] to-[#210A3B] border border-[#C084FC]/40 p-5 sm:p-6 shadow-xl">
              <div className="flex justify-center -mt-9 mb-3">
                <div className="w-16 h-6 flex items-center justify-center">
                  <svg viewBox="0 0 64 24" className="w-16 h-6 drop-shadow">
                    <path
                      d="M4 20 L16 6 L32 16 L48 6 L60 20 Z"
                      fill="#FFD700"
                      stroke="#78350F"
                      strokeWidth="1.2"
                    />
                    <polygon
                      points="32,2 38,10 32,18 26,10"
                      fill="#C084FC"
                      stroke="#FFFBEB"
                      strokeWidth="1"
                    />
                  </svg>
                </div>
              </div>
              {supporters.length === 0 ? (
                <div className="py-6 text-center text-xs sm:text-sm text-purple-200/65">
                  لا يوجد داعمون مسجلون بعد
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  {supporters.slice(0, 6).map((sup, idx) => {
                    const matchedUser = allUsers.find((u) => u.id === sup.senderUid);
                    const supName = matchedUser?.name || sup.senderName;
                    return (
                      <button
                        key={sup.senderUid}
                        type="button"
                        onClick={() =>
                          onNavigate({ name: 'publicProfile', userId: sup.senderUid })
                        }
                        className="rounded-xl bg-black/30 hover:bg-black/45 border border-white/10 p-3 flex items-center gap-3 text-right transition-colors cursor-pointer"
                      >
                        <span className="w-6 h-6 rounded-full bg-amber-400/20 border border-[#FFD700]/50 text-[#FFE066] text-xs font-extrabold flex items-center justify-center shrink-0 tabular-nums">
                          {idx + 1}
                        </span>
                        <AvatarCircle
                          src={matchedUser?.avatarSrc}
                          alt={supName}
                          initials={(supName[0] || 'د').toUpperCase()}
                          hue={matchedUser?.hue}
                          frameUrl={matchedUser?.frameUrl}
                          frameKind={matchedUser?.frameKind}
                          sizeClass="w-10 h-10"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-bold text-white truncate">
                            {supName}
                          </p>
                          <p className="text-[11px] font-bold text-cyan-300 tabular-nums">
                            💎 {sup.totalDiamonds.toLocaleString('en-US')}
                          </p>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </section>

          {/* Relationships (العلاقة) */}
          <section>
            <OrnateSectionHeading title="العلاقة" />
            <div className="rounded-2xl bg-gradient-to-b from-[#9F1239] via-[#BE123C] to-[#58081F] border-2 border-[#FDE047]/70 p-5 sm:p-7 shadow-[0_12px_36px_rgba(190,18,60,0.4)] mb-4">
              <div className="grid grid-cols-3 items-center gap-2 sm:gap-4">
                <div className="flex flex-col items-center">
                  <div className="relative p-1 rounded-full border-2 border-[#FFD700] bg-rose-950/60 shadow-lg">
                    <AvatarCircle
                      src={displayAvatar}
                      alt={displayName}
                      initials={displayName[0]}
                      frameUrl={displayFrameUrl}
                      frameKind={displayFrameKind}
                      sizeClass="w-16 h-16 sm:w-20 sm:h-20"
                      ringClass="border border-rose-200/70"
                    />
                  </div>
                </div>

                <div className="flex flex-col items-center gap-2.5">
                  <WingedHeartSVG className="w-24 sm:w-28 h-16 sm:h-20" />
                  <button
                    type="button"
                    onClick={() =>
                      onToast(
                        isOther
                          ? `تم إرسال طلب ارتباط إلى ${displayName}`
                          : 'تم فتح طلب ارتباط الشريك الملكي'
                      )
                    }
                    className="px-5 py-1.5 rounded-full bg-gradient-to-b from-[#FF5C8A] to-[#BE123C] border border-white/60 text-white text-xs sm:text-sm font-bold shadow-lg hover:brightness-110 transition-all cursor-pointer whitespace-nowrap"
                  >
                    {targetUser?.partnerName ? 'مرتبطان' : 'الانتظار'}
                  </button>
                </div>

                <div className="flex flex-col items-center">
                  {targetUser?.partnerAvatar ? (
                    <div className="p-1 rounded-full border-2 border-pink-300 bg-rose-950/60 shadow-lg">
                      <AvatarCircle
                        src={targetUser.partnerAvatar}
                        alt={targetUser.partnerName || ''}
                        sizeClass="w-16 h-16 sm:w-20 sm:h-20"
                        ringClass="border border-rose-200/70"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onToast('اختر صديقًا لإرسال دعوة ارتباط')}
                      className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-dashed border-[#FDE047]/70 bg-rose-950/50 flex items-center justify-center text-rose-100/70 text-xs font-bold hover:border-white cursor-pointer"
                    >
                      +
                    </button>
                  )}
                </div>
              </div>
            </div>

            {!isOther && (
              <div className="grid grid-cols-3 gap-3 sm:gap-4">
                {[
                  {
                    bg: 'from-[#BE185D] to-[#6B1037]',
                    border: 'border-[#F9A8D4]/60',
                    btn: 'from-[#F472B6] to-[#BE185D]',
                    icon: <VelvetRoseSVG className="w-12 h-12" />,
                    toast: 'في انتظار دعوة الوردة',
                  },
                  {
                    bg: 'from-[#1D4ED8] to-[#0F2464]',
                    border: 'border-[#93C5FD]/60',
                    btn: 'from-[#60A5FA] to-[#1D4ED8]',
                    icon: <BoxingGlovesSVG className="w-12 h-12" />,
                    toast: 'في انتظار دعوة التحدي والأخوة',
                  },
                  {
                    bg: 'from-[#7E22CE] to-[#3B0764]',
                    border: 'border-[#D8B4FE]/60',
                    btn: 'from-[#C084FC] to-[#7E22CE]',
                    icon: <PurpleGuitarSVG className="w-12 h-12" />,
                    toast: 'في انتظار دعوة رفقة الموسيقى',
                  },
                ].map((rel, i) => (
                  <div
                    key={i}
                    className={`rounded-2xl bg-gradient-to-b ${rel.bg} border ${rel.border} p-3 flex flex-col items-center gap-3`}
                  >
                    {rel.icon}
                    <button
                      type="button"
                      onClick={() => onToast(rel.toast)}
                      className={`w-full py-1.5 rounded-full bg-gradient-to-b ${rel.btn} border border-white/50 text-white text-xs font-bold cursor-pointer`}
                    >
                      الانتظار
                    </button>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Agency */}
          {displayAgencyName && (
            <section>
              <OrnateSectionHeading title="الوكالة" />
              <button
                type="button"
                onClick={() => onNavigate({ name: 'agency' })}
                className="w-full rounded-2xl bg-gradient-to-l from-[#073D31] via-[#062E25] to-[#04211B] border border-[#6EE7B7]/45 p-5 flex items-center justify-between gap-4 shadow-xl cursor-pointer text-right"
              >
                <div className="flex items-center gap-4 min-w-0">
                  <div className="w-14 h-14 rounded-2xl bg-gradient-to-br from-emerald-400 to-teal-900 border border-[#FFD700]/60 flex items-center justify-center text-2xl font-extrabold text-white shrink-0 font-luxury-serif">
                    {(displayAgencyName[0] || 'و').toUpperCase()}
                  </div>
                  <div className="min-w-0">
                    <p className="text-lg font-bold text-white truncate">{displayAgencyName}</p>
                    <p className="text-xs text-emerald-200/85 tabular-nums mt-0.5">
                      اي دي الوكالة {displayAgencyId}
                    </p>
                  </div>
                </div>
                <ChevronLeft className="w-5 h-5 text-emerald-200/80 shrink-0" />
              </button>
            </section>
          )}

          {/* VIP Identity (Only when user actually owns active VIP > 0) */}
          {displayVip > 0 && (
            <section>
              <OrnateSectionHeading title="هوية في اي بي" />
              <button
                type="button"
                onClick={() => onNavigate({ name: 'vipCenter', initialTier: displayVip })}
                className="w-full rounded-2xl bg-gradient-to-l from-[#5C3D18] via-[#452B0E] to-[#2B1A08] border border-[#FFD700]/50 p-5 flex items-center justify-between gap-4 shadow-xl cursor-pointer text-right"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <VipMiniBadge tier={displayVip} />
                    <span className="text-base font-extrabold purple-glow-text truncate">
                      {displayName}
                    </span>
                  </div>
                  <p className="text-sm font-bold text-[#FFF3B0] tabular-nums">
                    {isOther
                      ? `عضو نشط في مستوى VIP${displayVip}`
                      : profile.vipDaysLeft > 0
                        ? `استمتع بـ VIP${displayVip} لمدة ${profile.vipDaysLeft} يومًا`
                        : `مستوى VIP${displayVip} مفعّل`}
                  </p>
                </div>
                <VipCrystalCrest tier={displayVip} size="md" />
              </button>
            </section>
          )}

          {/* Medals */}
          <section>
            <OrnateSectionHeading title="ميدالية" onMore={() => onNavigate({ name: 'medals' })} />
            <div className="w-full rounded-2xl bg-gradient-to-b from-[#2B104E] to-[#1D0A38] border border-purple-300/30 p-5 flex items-center justify-around gap-4 shadow-xl">
              <MedalCrestSVG variant="violet" className="w-16 h-16" />
              <MedalCrestSVG variant="emerald" className="w-16 h-16" />
              <MedalCrestSVG variant="bronze" className="w-16 h-16" />
            </div>
          </section>

          {/* Real Received Gifts from Firestore (ZERO fake gifts!) */}
          <section>
            <OrnateSectionHeading title="الهدايا المستلمة" />
            {receivedGifts.length === 0 ? (
              <div className="rounded-2xl bg-[#240B42] border border-purple-300/20 py-10 px-4 text-center text-xs sm:text-sm text-purple-200/65">
                لا توجد هدايا مستلمة بعد
              </div>
            ) : (
              <div className="grid grid-cols-3 sm:grid-cols-4 gap-3">
                {receivedGifts.map((g) => (
                  <div
                    key={g.giftId}
                    className="rounded-2xl bg-[#240B42] border border-purple-300/20 p-3 flex flex-col items-center gap-1.5 text-center"
                  >
                    <GiftVectorIcon giftId={g.giftId} className="w-11 h-11" />
                    <p className="text-[11px] font-bold text-white truncate max-w-full">
                      {g.giftName}
                    </p>
                    <span className="text-[10px] font-extrabold text-[#FFE066] tabular-nums">
                      x{g.totalCount.toLocaleString('en-US')}
                    </span>
                    <span className="text-[10px] text-cyan-300/90 tabular-nums">
                      💎 {g.totalDiamonds.toLocaleString('en-US')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* Fixed 4-Button Bottom Action Bar for Visiting Another User */}
      {isOther && targetUser && (
        <div className="fixed bottom-0 inset-x-0 z-30 h-20 bg-gradient-to-t from-[#16052B] via-[#26094A]/95 to-[#1D0739]/90 backdrop-blur-xl border-t border-purple-300/25 shadow-[0_-10px_30px_rgba(0,0,0,0.55)]">
          <div className="h-full max-w-lg mx-auto grid grid-cols-4 items-center px-2">
            {/* 1. Follow */}
            <button
              type="button"
              onClick={() => onToggleFollow?.(targetUser.id)}
              className="flex flex-col items-center justify-center gap-1 cursor-pointer group"
            >
              <Heart
                className={`w-6 h-6 transition-transform group-active:scale-125 ${
                  targetUser.isFollowing ? 'text-rose-500 fill-rose-500' : 'text-white/90'
                }`}
              />
              <span className="text-[11px] font-bold text-white">
                {targetUser.isFollowing ? 'إلغاء المتابعة' : 'متابعة'}
              </span>
            </button>

            {/* 2. Chat */}
            <button
              type="button"
              onClick={() => onOpenChat?.(targetUser)}
              className="flex flex-col items-center justify-center gap-1 cursor-pointer group"
            >
              <MessageCircle className="w-6 h-6 text-white/90 group-hover:text-sky-300" />
              <span className="text-[11px] font-bold text-white">الدردشة</span>
            </button>

            {/* 3. Track */}
            <button
              type="button"
              onClick={handleTrackUser}
              className="flex flex-col items-center justify-center gap-1 cursor-pointer group"
            >
              <Zap
                className={`w-6 h-6 ${
                  isOfflineOverWeek
                    ? 'text-slate-400'
                    : 'text-[#FFD700] drop-shadow-[0_0_8px_#FFD700]'
                }`}
              />
              <span
                className={`text-[11px] font-bold ${
                  isOfflineOverWeek ? 'text-slate-400' : 'text-[#FFE066]'
                }`}
              >
                التتبع
              </span>
            </button>

            {/* 4. Enter User's Room */}
            <button
              type="button"
              onClick={handleEnterOwnerRoom}
              className="flex flex-col items-center justify-center gap-1 cursor-pointer group"
            >
              <div className="relative">
                <Home className="w-6 h-6 text-white/90 group-hover:text-purple-200" />
                {targetUser.roomLocked && (
                  <Lock className="w-3 h-3 text-[#FFD700] absolute -top-1 -left-1.5" />
                )}
              </div>
              <span className="text-[11px] font-bold text-white">الغرفة</span>
            </button>
          </div>
        </div>
      )}

      {/* Fullscreen Cover Preview */}
      {showCoverFull && displayCover && (
        <div
          className="fixed inset-0 z-50 bg-black/95 flex items-center justify-center p-4"
          onClick={() => setShowCoverFull(false)}
        >
          <button
            type="button"
            onClick={() => setShowCoverFull(false)}
            aria-label="إغلاق"
            className="absolute top-5 left-5 w-11 h-11 rounded-full bg-white/15 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-6 h-6" />
          </button>
          <RoyalImage
            src={displayCover}
            alt={displayName}
            className="max-w-full max-h-[85vh] rounded-2xl object-contain"
          />
        </div>
      )}

      {/* More Menu Bottom Sheet */}
      {showMoreMenu && targetUser && (
        <div
          className="fixed inset-0 z-50 bg-black/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowMoreMenu(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-white text-slate-900 overflow-hidden shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              onClick={() => {
                onBlockUser?.(targetUser);
                setShowMoreMenu(false);
              }}
              className="w-full py-4 text-base font-bold text-rose-600 border-b border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              إضافة إلى قائمة الحظر
            </button>
            <button
              type="button"
              onClick={handleSubmitReport}
              className="w-full py-4 text-base font-bold text-slate-800 border-b border-slate-200 hover:bg-slate-50 cursor-pointer"
            >
              تقرير
            </button>
            <button
              type="button"
              onClick={() => setShowMoreMenu(false)}
              className="w-full py-4 text-base font-bold text-slate-500 hover:bg-slate-50 cursor-pointer"
            >
              إلغاء
            </button>
          </div>
        </div>
      )}

      {/* Locked Room PIN Modal */}
      {showPinModal && targetUser && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowPinModal(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-gradient-to-b from-[#2A114B] to-[#17082C] border border-purple-300/35 p-6 text-center shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-12 h-12 mx-auto rounded-full bg-amber-500/20 border border-[#FFD700]/50 flex items-center justify-center mb-3">
              <Lock className="w-6 h-6 text-[#FFD700]" />
            </div>
            <h3 className="text-lg font-extrabold text-white mb-1">قفل الغرفة</h3>
            <p className="text-xs text-purple-200/80 mb-5">أدخل كلمة مرور الغرفة (4 أرقام)</p>

            <input
              type="password"
              inputMode="numeric"
              maxLength={4}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, ''))}
              placeholder="••••"
              className="w-full h-12 rounded-2xl bg-black/45 border border-purple-300/35 text-center text-2xl tracking-[0.6em] text-white focus:outline-none focus:border-[#FFD700] mb-5"
            />

            <div className="grid grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setShowPinModal(false)}
                className="h-11 rounded-full bg-white/10 hover:bg-white/20 text-sm font-bold text-white cursor-pointer"
              >
                إلغاء
              </button>
              <button
                type="button"
                onClick={handleVerifyRoomPin}
                className="h-11 rounded-full bg-gradient-to-l from-purple-500 to-indigo-600 hover:brightness-110 text-sm font-bold text-white cursor-pointer"
              >
                تحقق
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
