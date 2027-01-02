import React, { useEffect, useMemo, useState } from 'react';
import { Crown, Flame, Heart, Sparkles, Trophy, UserRound, Users } from 'lucide-react';
import royalLionsStageBg from '../assets/images/royal_leaderboard_lions_stage_1798674201336.jpg';
import {
  fetchPublicProfilesByIds,
  formatCompactScore,
  getSaudiPeriodResetCountdown,
  isTimestampInRankingPeriod,
  resolveEffectivePublicPhotoUrl,
  subscribeGlobalGiftCredits,
  type GiftCreditLeaderboardRow,
  type PublicProfileDoc,
  type RankingTimePeriod,
} from '../lib/appFirestore';
import type { CountryCode, RoomSummary, UserProfile } from '../types/app';
import { AvatarCircle } from '../components/AvatarWithFrame';
import {
  CharmMiniBadge,
  CountryFlag,
  GoldCoin3D,
  VipMiniBadge,
  WealthMiniBadge,
} from '../components/LuxuryAssets';

export type LeaderboardCategory = 'wealth' | 'charm' | 'rooms' | 'cp';

interface LeaderboardScreenProps {
  profiles: PublicProfileDoc[];
  rooms: RoomSummary[];
  customRoomCovers: Record<string, string>;
  currentProfile: UserProfile;
  onEnterRoom: (room: RoomSummary) => void;
  onOpenUserProfile?: (uid: string) => void;
}

interface RankedSingleEntry {
  id: string;
  rank: number;
  name: string;
  accountId?: string;
  avatar?: string;
  frameUrl?: string;
  frameKind?: 'svga' | 'video' | 'image';
  country: CountryCode;
  vipTier: number;
  wealthLevel: number;
  charmLevel: number;
  score: number;
  room?: RoomSummary;
  uid?: string;
}

interface RankedCpEntry {
  pairKey: string;
  rank: number;
  uidA: string;
  nameA: string;
  avatarA?: string;
  frameUrlA?: string;
  frameKindA?: 'svga' | 'video' | 'image';
  uidB: string;
  nameB: string;
  avatarB?: string;
  frameUrlB?: string;
  frameKindB?: 'svga' | 'video' | 'image';
  score: number;
}


export const LeaderboardScreen: React.FC<LeaderboardScreenProps> = ({
  profiles,
  rooms,
  customRoomCovers,
  currentProfile,
  onEnterRoom,
  onOpenUserProfile,
}) => {
  const [category, setCategory] = useState<LeaderboardCategory>('wealth');
  const [period, setPeriod] = useState<RankingTimePeriod>('weekly');
  const [giftCredits, setGiftCredits] = useState<GiftCreditLeaderboardRow[]>([]);
  const [extraProfiles, setExtraProfiles] = useState<PublicProfileDoc[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  // Subscribe to real Firestore gift receipts so leaderboards update in real time!
  useEffect(() => {
    return subscribeGlobalGiftCredits(setGiftCredits);
  }, []);

  // Tick countdown clock for CP banner
  useEffect(() => {
    const timer = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const profileMap = useMemo(() => {
    const map = new Map<string, PublicProfileDoc>();
    profiles.forEach((p) => map.set(p.uid, p));
    extraProfiles.forEach((p) => {
      if (!map.has(p.uid)) map.set(p.uid, p);
    });
    return map;
  }, [profiles, extraProfiles]);

  // Hydrate missing public profiles for senders, recipients & room hosts present in gift receipts
  useEffect(() => {
    if (giftCredits.length === 0) return;
    const known = new Set<string>(profiles.map((p) => p.uid));
    extraProfiles.forEach((p) => known.add(p.uid));
    if (currentProfile.id) known.add(currentProfile.id);
    const missing = Array.from(
      new Set(
        giftCredits.flatMap((row) => [
          row.senderUid,
          row.recipientUid,
          row.roomId && row.roomId !== 'wallet' && row.roomId !== '__default__' ? row.roomId : '',
        ]),
      ),
    ).filter((uid) => uid && !known.has(uid));
    if (missing.length === 0) return;
    let cancelled = false;
    void fetchPublicProfilesByIds(missing).then((fetched) => {
      if (cancelled || fetched.length === 0) return;
      setExtraProfiles((prev) => {
        const seen = new Set(prev.map((p) => p.uid));
        const additions = fetched.filter((p) => !seen.has(p.uid));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [giftCredits, profiles, extraProfiles, currentProfile.id]);

  const roomMap = useMemo(() => {
    const map = new Map<string, RoomSummary>();
    rooms.forEach((r) => map.set(r.id, r));
    return map;
  }, [rooms]);

  const filteredCredits = useMemo(
    () => giftCredits.filter((row) => row.diamondsAwarded > 0 && isTimestampInRankingPeriod(row.createdAtMs, period, nowMs)),
    [giftCredits, period, nowMs],
  );

  // Compute Top 50 Wealth / Charm / Rooms from real gift transactions
  const singleRankedAll = useMemo<RankedSingleEntry[]>(() => {
    if (category === 'cp') return [];

    if (category === 'rooms') {
      const roomScores = new Map<string, number>();
      for (const row of filteredCredits) {
        if (!row.roomId || row.roomId === 'wallet' || row.roomId === '__default__') continue;
        roomScores.set(row.roomId, (roomScores.get(row.roomId) || 0) + row.diamondsAwarded);
      }

      const entries: RankedSingleEntry[] = [];
      for (const [roomId, score] of roomScores.entries()) {
        const room = roomMap.get(roomId);
        const hostProfile = profileMap.get(room?.hostId || roomId) ?? profileMap.get(roomId);
        entries.push({
          id: roomId,
          rank: 0,
          name: room?.title || (hostProfile ? `غرفة ${hostProfile.displayName}` : 'غرفة لمتنا'),
          accountId: hostProfile?.accountId,
          avatar: customRoomCovers[roomId] || room?.coverSrc || resolveEffectivePublicPhotoUrl(hostProfile, nowMs),
          country: (room?.country || hostProfile?.country || 'DZ') as CountryCode,
          vipTier: hostProfile?.vipTier || 0,
          wealthLevel: hostProfile?.wealthLevel || 1,
          charmLevel: hostProfile?.charmLevel || 1,
          score,
          room,
        });
      }

      entries.sort((a, b) => b.score - a.score);
      return entries.map((e, i) => ({ ...e, rank: i + 1 }));
    }

    const userScores = new Map<string, { score: number; fallbackName?: string }>();
    for (const row of filteredCredits) {
      const uid = category === 'wealth' ? row.senderUid : row.recipientUid;
      const fallbackCandidate = category === 'wealth' ? row.senderName : row.recipientName;
      if (!uid) continue;
      const prev = userScores.get(uid);
      if (prev) {
        prev.score += row.diamondsAwarded;
        if (!prev.fallbackName && fallbackCandidate) {
          prev.fallbackName = fallbackCandidate;
        }
      } else {
        userScores.set(uid, {
          score: row.diamondsAwarded,
          fallbackName: fallbackCandidate,
        });
      }
    }

    return Array.from(userScores.entries())
      .sort((a, b) => b[1].score - a[1].score)
      .map(([uid, info], idx) => {
        const p = profileMap.get(uid);
        const isMe = uid === currentProfile.id;
        const frameExpired =
          typeof p?.equippedFrameExpiresAt === 'number' &&
          p.equippedFrameExpiresAt > 0 &&
          p.equippedFrameExpiresAt <= nowMs;
        const activeFrameUrl = !frameExpired && p?.equippedFrameUrl ? p.equippedFrameUrl : undefined;
        return {
          id: uid,
          uid,
          rank: idx + 1,
          name: p?.displayName || (isMe ? currentProfile.name : info.fallbackName || 'مستخدم'),
          accountId: p?.accountId || (isMe ? currentProfile.accountId : undefined),
          avatar: resolveEffectivePublicPhotoUrl(p, nowMs) || (isMe ? currentProfile.avatar : undefined),
          frameUrl: activeFrameUrl || (isMe ? currentProfile.frameUrl : undefined),
          frameKind: activeFrameUrl ? p?.equippedFrameKind : (isMe ? currentProfile.frameKind : undefined),
          country: (p?.country || (isMe ? currentProfile.country : 'DZ')) as CountryCode,
          vipTier: p?.vipTier ?? (isMe ? currentProfile.vipTier : 0),
          wealthLevel: p?.wealthLevel ?? (isMe ? currentProfile.wealthLevel : 1),
          charmLevel: p?.charmLevel ?? (isMe ? currentProfile.charmLevel : 1),
          score: info.score,
          room: p ? rooms.find((r) => r.id === p.currentRoomId || r.id === p.ownedRoomId) : undefined,
        };
      });
  }, [category, filteredCredits, profileMap, roomMap, customRoomCovers, currentProfile, rooms, nowMs]);

  // Compute Top 50 CP (Couples) from real gift pairs between two distinct users
  const cpRankedAll = useMemo<RankedCpEntry[]>(() => {
    if (category !== 'cp') return [];
    const pairMap = new Map<
      string,
      { uidA: string; uidB: string; score: number; nameHints: Record<string, string> }
    >();

    for (const row of filteredCredits) {
      if (!row.senderUid || !row.recipientUid || row.senderUid === row.recipientUid) continue;
      const [uidA, uidB] =
        row.senderUid < row.recipientUid
          ? [row.senderUid, row.recipientUid]
          : [row.recipientUid, row.senderUid];
      const pairKey = `${uidA}_${uidB}`;
      const prev = pairMap.get(pairKey);
      if (prev) {
        prev.score += row.diamondsAwarded;
        if (row.senderName && !prev.nameHints[row.senderUid]) {
          prev.nameHints[row.senderUid] = row.senderName;
        }
        if (row.recipientName && !prev.nameHints[row.recipientUid]) {
          prev.nameHints[row.recipientUid] = row.recipientName;
        }
      } else {
        const hints: Record<string, string> = {};
        if (row.senderName) hints[row.senderUid] = row.senderName;
        if (row.recipientName) hints[row.recipientUid] = row.recipientName;
        pairMap.set(pairKey, { uidA, uidB, score: row.diamondsAwarded, nameHints: hints });
      }
    }

    return Array.from(pairMap.entries())
      .sort((a, b) => b[1].score - a[1].score)
      .map(([pairKey, info], idx) => {
        const pA = profileMap.get(info.uidA);
        const pB = profileMap.get(info.uidB);
        const meA = info.uidA === currentProfile.id;
        const meB = info.uidB === currentProfile.id;
        return {
          pairKey,
          rank: idx + 1,
          uidA: info.uidA,
          nameA: pA?.displayName || (meA ? currentProfile.name : info.nameHints[info.uidA] || 'مستخدم'),
          avatarA: resolveEffectivePublicPhotoUrl(pA, nowMs) || (meA ? currentProfile.avatar : undefined),
          frameUrlA: pA?.equippedFrameUrl || (meA ? currentProfile.frameUrl : undefined),
          frameKindA: pA?.equippedFrameKind || (meA ? currentProfile.frameKind : undefined),
          uidB: info.uidB,
          nameB: pB?.displayName || (meB ? currentProfile.name : info.nameHints[info.uidB] || 'مستخدم'),
          avatarB: resolveEffectivePublicPhotoUrl(pB, nowMs) || (meB ? currentProfile.avatar : undefined),
          frameUrlB: pB?.equippedFrameUrl || (meB ? currentProfile.frameUrl : undefined),
          frameKindB: pB?.equippedFrameKind || (meB ? currentProfile.frameKind : undefined),
          score: info.score,
        };
      });
  }, [category, filteredCredits, profileMap, currentProfile, nowMs]);

  const top50Single = useMemo(() => singleRankedAll.slice(0, 50), [singleRankedAll]);
  const top50Cp = useMemo(() => cpRankedAll.slice(0, 50), [cpRankedAll]);

  // Current user's real rank & score for sticky footer
  const mySingleRankEntry = useMemo(
    () => singleRankedAll.find((e) => e.uid === currentProfile.id || e.id === currentProfile.id) ?? null,
    [singleRankedAll, currentProfile.id],
  );

  const myTopCpEntry = useMemo(
    () =>
      cpRankedAll.find(
        (e) => e.uidA === currentProfile.id || e.uidB === currentProfile.id,
      ) ?? null,
    [cpRankedAll, currentProfile.id],
  );

  const handleOpenEntry = (entry: RankedSingleEntry | null) => {
    if (!entry) return;
    if (category === 'rooms') {
      if (entry.room) onEnterRoom(entry.room);
      return;
    }
    if (entry.uid && onOpenUserProfile) {
      onOpenUserProfile(entry.uid);
    }
  };

  const isCpView = category === 'cp';

  return (
    <div
      dir="rtl"
      className={`relative min-h-screen w-full pb-36 overflow-x-hidden ${
        isCpView
          ? 'bg-gradient-to-b from-[#B51BE0] via-[#8914C7] to-[#4E0785]'
          : 'bg-[#090605]'
      }`}
    >
      {/* Background Layer */}
      {!isCpView ? (
        <div className="fixed inset-0 -z-10 pointer-events-none">
          <img
            src={royalLionsStageBg}
            alt="منصة المتصدرين الملكية"
            referrerPolicy="no-referrer"
            className="w-full h-[540px] object-cover object-top opacity-85"
          />
          <div className="absolute inset-0 bg-gradient-to-b from-black/40 via-[#0E0905]/55 to-[#090605]" />
          <div className="absolute inset-x-0 top-[440px] bottom-0 bg-[#090605]" />
        </div>
      ) : (
        <div className="fixed inset-0 -z-10 pointer-events-none">
          <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top,rgba(255,140,245,0.42),transparent_60%)]" />
          <div className="absolute inset-0 bg-[radial-gradient(circle_at_20%_30%,rgba(255,255,255,0.16),transparent_35%),radial-gradient(circle_at_80%_25%,rgba(253,164,175,0.22),transparent_35%)]" />
        </div>
      )}

      {/* Top Sticky Category Header */}
      <div className="max-w-2xl mx-auto px-3 sm:px-5 pt-4">
        <div className="flex items-center justify-around border-b border-white/15 pb-2.5 mb-3">
          {(
            [
              { id: 'wealth', label: 'ثروة' },
              { id: 'charm', label: 'سحر' },
              { id: 'rooms', label: 'غرفة' },
              { id: 'cp', label: 'سي بي' },
            ] as const
          ).map((t) => {
            const active = category === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setCategory(t.id)}
                className={`relative px-3 py-1.5 text-sm sm:text-base font-extrabold transition-all cursor-pointer ${
                  active
                    ? isCpView
                      ? 'text-white drop-shadow-[0_0_10px_rgba(255,255,255,0.7)]'
                      : 'text-[#FFF3B0] drop-shadow-[0_0_12px_rgba(255,215,0,0.65)]'
                    : isCpView
                      ? 'text-white/65 hover:text-white'
                      : 'text-[#D6B88D]/65 hover:text-[#FFF3B0]'
                }`}
              >
                <span>{t.label}</span>
                {active && (
                  <span
                    className={`absolute -bottom-2.5 inset-x-2 h-[3px] rounded-full ${
                      isCpView
                        ? 'bg-gradient-to-l from-pink-200 via-white to-pink-200 shadow-[0_0_10px_#fff]'
                        : 'bg-gradient-to-l from-amber-500 via-[#FFE066] to-amber-500 shadow-[0_0_10px_#FFD700]'
                    }`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* 4-Period Ornate Capsule Selector (يوم | أسبوع | شهر | الشهر الماضي) */}
        <div
          className={`mx-auto max-w-md p-1 rounded-full border grid grid-cols-4 gap-1 mb-5 ${
            isCpView
              ? 'bg-[#6A0EA4]/65 border-pink-200/45 shadow-[0_0_24px_rgba(236,72,153,0.3)]'
              : 'bg-[#1F1308]/85 border-[#D4A154]/55 shadow-[0_0_24px_rgba(212,161,84,0.2)]'
          }`}
        >
          {(
            [
              { id: 'daily', label: 'يوم' },
              { id: 'weekly', label: 'أسبوع' },
              { id: 'monthly', label: 'شهر' },
              { id: 'lastMonth', label: 'الشهر الماضي' },
            ] as const
          ).map((p) => {
            const active = period === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`py-1.5 px-1 rounded-full text-[11px] sm:text-xs font-extrabold transition-all cursor-pointer truncate ${
                  active
                    ? isCpView
                      ? 'bg-gradient-to-l from-[#FF8CEB] via-[#F472B6] to-[#EC4899] text-white shadow-[0_0_12px_rgba(244,114,182,0.75)]'
                      : 'bg-gradient-to-b from-[#FFF3C4] via-[#F3C669] to-[#C88E34] text-[#281405] shadow-[0_0_12px_rgba(255,215,0,0.5)]'
                    : isCpView
                      ? 'text-pink-100/80 hover:text-white'
                      : 'text-[#DFC191]/80 hover:text-[#FFF3C4]'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Saudi Arabia Time Reset Info Strip */}
        <p
          className={`text-center text-[11px] font-bold mb-3 tabular-nums ${
            isCpView ? 'text-pink-100/85' : 'text-[#E7C68E]/75'
          }`}
        >
          {period === 'lastMonth'
            ? 'أرشيف الشهر الماضي · بتوقيت السعودية (UTC+3)'
            : `يتجدد الترتيب بتوقيت السعودية (UTC+3) خلال: ${getSaudiPeriodResetCountdown(period, nowMs)}`}
        </p>

        {/* ============================================================ */}
        {/* VIEW A: CP COUPLES LEADERBOARD (Video 3 Romantic Magenta)    */}
        {/* ============================================================ */}
        {isCpView ? (
          <div className="space-y-4">
            {/* Romantic CP Header Banner + Live Countdown */}
            <div className="text-center space-y-2">
              <div className="inline-flex items-center gap-2 px-6 py-2 rounded-full bg-gradient-to-l from-pink-500/80 via-fuchsia-400/90 to-pink-500/80 border-2 border-pink-100/80 shadow-[0_0_24px_rgba(255,130,220,0.55)]">
                <Heart className="w-4 h-4 text-rose-100 fill-rose-200 animate-pulse" />
                <span className="text-sm sm:text-base font-black text-white tracking-wide">
                  {period === 'daily'
                    ? 'ترتيب سي بي اليوم (أفضل 50 علاقة)'
                    : period === 'weekly'
                      ? 'ترتيب هذا الأسبوع (أفضل 50 علاقة)'
                      : period === 'monthly'
                        ? 'ترتيب هذا الشهر (أفضل 50 علاقة)'
                        : 'ترتيب الشهر الماضي (أفضل 50 علاقة)'}
                </span>
                <Heart className="w-4 h-4 text-rose-100 fill-rose-200 animate-pulse" />
              </div>
              <p className="text-xs font-extrabold text-pink-100/90 tabular-nums tracking-wider">
                {getSaudiPeriodResetCountdown(period, nowMs)}
              </p>
            </div>

            {/* CP Top 3 Podium (TOP 1 big center, TOP 2 right, TOP 3 left) */}
            <div className="grid grid-cols-3 gap-2 sm:gap-3 items-end pt-3 pb-2">
              <CpPodiumCard
                rank={2}
                entry={top50Cp[1] ?? null}
                onOpenUser={onOpenUserProfile}
              />
              <CpPodiumCard
                rank={1}
                entry={top50Cp[0] ?? null}
                onOpenUser={onOpenUserProfile}
              />
              <CpPodiumCard
                rank={3}
                entry={top50Cp[2] ?? null}
                onOpenUser={onOpenUserProfile}
              />
            </div>

            {/* CP List (Rows 4 to 50) — Video 3 Sleek Translucent Pink-Violet Pills */}
            <div className="rounded-[28px] border-2 border-pink-200/55 bg-gradient-to-b from-[#A020E8]/65 to-[#6E0BB2]/80 p-3 space-y-2.5 shadow-[0_12px_40px_rgba(78,7,133,0.55)]">
              {top50Cp.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <Heart className="w-10 h-10 text-pink-200/80 mx-auto" />
                  <p className="text-sm font-extrabold text-white">
                    لا توجد علاقات سي بي مسجلة في هذه الفترة بعد
                  </p>
                  <p className="text-xs text-pink-100/75">
                    كل هدية حقيقية يتم إرسالها بين شخصين تسجّل وتحدّث ترتيب الـ CP فوراً.
                  </p>
                </div>
              ) : top50Cp.slice(3).length === 0 ? (
                <p className="text-center text-xs font-bold text-pink-100/80 py-4">
                  المتصدرون الأوائل معروضون في المنصة بالأعلى — القائمة تدعم حتى أفضل 50 علاقة.
                </p>
              ) : (
                top50Cp.slice(3).map((item) => (
                  <div
                    key={item.pairKey}
                    className="rounded-2xl border border-white/45 bg-gradient-to-l from-[#9D2CE6]/85 via-[#8B1FD9]/85 to-[#7C17CC]/85 px-3 py-2.5 flex items-center justify-between gap-2 shadow-[0_4px_14px_rgba(0,0,0,0.2)]"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-7 text-center text-sm font-black text-white/95 tabular-nums shrink-0">
                        {item.rank}
                      </span>

                      {/* Dual Avatars linked with glowing heart */}
                      <div className="relative flex items-center shrink-0">
                        <button
                          type="button"
                          onClick={() => onOpenUserProfile?.(item.uidA)}
                          className="cursor-pointer"
                        >
                          <AvatarCircle
                            src={item.avatarA}
                            alt={item.nameA}
                            initials={(item.nameA[0] || 'م').toUpperCase()}
                            sizeClass="w-11 h-11"
                            ringClass="border-2 border-pink-200/90"
                            frameUrl={item.frameUrlA}
                            frameKind={item.frameKindA}
                          />
                        </button>
                        <div className="relative z-10 -mx-2.5 w-6 h-6 rounded-full bg-gradient-to-b from-rose-400 to-pink-600 border border-white flex items-center justify-center shadow-[0_0_12px_rgba(244,63,94,0.9)]">
                          <Heart className="w-3.5 h-3.5 text-white fill-white" />
                        </div>
                        <button
                          type="button"
                          onClick={() => onOpenUserProfile?.(item.uidB)}
                          className="cursor-pointer"
                        >
                          <AvatarCircle
                            src={item.avatarB}
                            alt={item.nameB}
                            initials={(item.nameB[0] || 'م').toUpperCase()}
                            sizeClass="w-11 h-11"
                            ringClass="border-2 border-pink-200/90"
                            frameUrl={item.frameUrlB}
                            frameKind={item.frameKindB}
                          />
                        </button>
                      </div>

                      {/* Both Names stacked cleanly */}
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => onOpenUserProfile?.(item.uidA)}
                          className="block text-xs sm:text-sm font-extrabold text-white truncate max-w-[130px] sm:max-w-[180px] text-right hover:underline cursor-pointer"
                        >
                          {item.nameA}
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenUserProfile?.(item.uidB)}
                          className="block text-xs sm:text-sm font-extrabold text-pink-100/95 truncate max-w-[130px] sm:max-w-[180px] text-right hover:underline cursor-pointer"
                        >
                          {item.nameB}
                        </button>
                      </div>
                    </div>

                    <div className="shrink-0 text-left">
                      <span className="text-xs sm:text-sm font-black text-white tabular-nums drop-shadow">
                        {formatCompactScore(item.score)}
                      </span>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        ) : (
          /* ============================================================ */
          /* VIEW B: WEALTH / CHARM / ROOMS (Video 2 Royal Gold-Lions)    */
          /* ============================================================ */
          <div className="space-y-4">
            {/* TOP 1 Center Big + TOP 2 Crimson Right + TOP 3 Emerald Left */}
            <div className="relative pt-2 pb-4">
              {/* TOP 1 Center Hero Crest */}
              <div className="flex flex-col items-center mb-4">
                <RoyalTop1Card
                  entry={top50Single[0] ?? null}
                  category={category}
                  onSelect={() => handleOpenEntry(top50Single[0] ?? null)}
                />
              </div>

              {/* TOP 2 (Right in RTL - Crimson Royal Banner) & TOP 3 (Left in RTL - Emerald Royal Banner) */}
              <div className="grid grid-cols-2 gap-3 max-w-md mx-auto">
                <RoyalBannerCard
                  rank={2}
                  entry={top50Single[1] ?? null}
                  category={category}
                  onSelect={() => handleOpenEntry(top50Single[1] ?? null)}
                />
                <RoyalBannerCard
                  rank={3}
                  entry={top50Single[2] ?? null}
                  category={category}
                  onSelect={() => handleOpenEntry(top50Single[2] ?? null)}
                />
              </div>
            </div>

            {/* Ornate Gold Divider Arch & Ranks 4..50 Obsidian List */}
            <div className="rounded-t-[28px] rounded-b-3xl border border-[#D4A154]/40 bg-gradient-to-b from-[#16100A]/95 via-[#0E0B08]/98 to-[#090705] shadow-[0_-8px_35px_rgba(212,161,84,0.16)] overflow-hidden">
              <div className="px-4 py-2.5 border-b border-[#D4A154]/20 flex items-center justify-between text-[11px] font-extrabold text-[#DFC191]/80">
                <span>
                  {category === 'wealth'
                    ? 'أفضل 50 داعم (الثروة)'
                    : category === 'charm'
                      ? 'أفضل 50 نجم جاذبية (السحر)'
                      : 'أفضل 50 غرفة مدعومة'}
                </span>
                <span className="tabular-nums text-[#FFE066]">
                  {top50Single.length} / 50
                </span>
              </div>

              {top50Single.length === 0 ? (
                <div className="py-12 px-5 text-center space-y-2">
                  <Trophy className="w-10 h-10 text-[#FFD700]/65 mx-auto" />
                  <p className="text-sm font-extrabold text-[#FFF3C4]">
                    لا توجد هدايا مسجلة في هذه الفترة بعد
                  </p>
                  <p className="text-xs text-[#DFC191]/70">
                    فور إرسال أي هدية في أي غرفة، يتم تحديث الكوينزات وترتيب الـ 50 متصدر هنا مباشرة.
                  </p>
                </div>
              ) : top50Single.slice(3).length === 0 ? (
                <p className="text-center text-xs font-bold text-[#DFC191]/70 py-6">
                  المتصدرون الأوائل يظهرون في المنصة الملكية بالأعلى (القائمة تعرض المراكز من 4 إلى 50).
                </p>
              ) : (
                <div className="divide-y divide-[#D4A154]/15">
                  {top50Single.slice(3).map((item) => (
                    <button
                      key={`${category}-${period}-${item.id}`}
                      type="button"
                      onClick={() => handleOpenEntry(item)}
                      className="w-full px-3.5 sm:px-5 py-3 flex items-center justify-between gap-3 text-right hover:bg-[#FFD700]/[0.05] transition-colors cursor-pointer"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        {/* Gold Rank Shield Badge */}
                        <div className="w-8 h-8 rounded-lg bg-gradient-to-b from-[#6B4E23] via-[#412D13] to-[#23170A] border border-[#E5B869]/60 flex items-center justify-center text-xs font-black text-[#FFF1B8] tabular-nums shrink-0 shadow">
                          {item.rank}
                        </div>

                        <AvatarCircle
                          src={item.avatar}
                          alt={item.name}
                          initials={(item.name[0] || 'م').toUpperCase()}
                          sizeClass="w-11 h-11"
                          ringClass="border border-[#D4A154]/70"
                          frameUrl={item.frameUrl}
                          frameKind={item.frameKind}
                        />

                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs sm:text-sm font-extrabold text-[#FFF7DF] truncate">
                              {item.name}
                            </span>
                            <CountryFlag code={item.country} className="w-4 h-2.5 shrink-0" />
                          </div>
                          <div className="flex items-center gap-1.5 mt-0.5 flex-wrap">
                            {item.accountId && (
                              <span className="px-1.5 py-0.5 rounded bg-[#2B1D0F] border border-[#D4A154]/30 text-[10px] font-bold text-[#F3D18E] tabular-nums">
                                {item.accountId}
                              </span>
                            )}
                            {item.vipTier > 0 && (
                              <VipMiniBadge tier={item.vipTier} className="scale-75 origin-right" />
                            )}
                            {category === 'wealth' && (
                              <WealthMiniBadge level={item.wealthLevel} className="scale-75 origin-right" />
                            )}
                            {category === 'charm' && (
                              <CharmMiniBadge level={item.charmLevel} className="scale-75 origin-right" />
                            )}
                            {category === 'rooms' && item.room && (
                              <span className="inline-flex items-center gap-0.5 text-[10px] text-amber-200/75">
                                <Users className="w-3 h-3" />
                                {item.room.listeners}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="shrink-0 flex items-center gap-1.5">
                        {category === 'wealth' ? (
                          <GoldCoin3D className="w-4 h-4" />
                        ) : category === 'charm' ? (
                          <Sparkles className="w-3.5 h-3.5 text-pink-300" />
                        ) : (
                          <Flame className="w-3.5 h-3.5 text-amber-400" />
                        )}
                        <span className="text-xs sm:text-sm font-black text-[#FFE066] tabular-nums">
                          {formatCompactScore(item.score)}
                        </span>
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Sticky Bottom "My Rank / ارتباطي CP" Bar */}
      <div className="fixed bottom-20 inset-x-0 z-30 px-3 py-2 pointer-events-none">
        <div
          className={`max-w-2xl mx-auto pointer-events-auto rounded-2xl px-4 py-2.5 flex items-center justify-between gap-3 shadow-2xl backdrop-blur-xl ${
            isCpView
              ? 'bg-gradient-to-l from-[#7E12C4]/95 via-[#680BA8]/95 to-[#52078A]/95 border border-pink-200/55'
              : 'bg-gradient-to-l from-[#1C140C]/95 via-[#140E08]/95 to-[#1A120A]/95 border border-[#D4A154]/50'
          }`}
        >
          {isCpView ? (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="px-2.5 py-1 rounded-full bg-pink-500/30 border border-pink-200/50 text-[11px] font-black text-white shrink-0">
                  ارتباطي CP
                </span>
                {myTopCpEntry ? (
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white truncate">
                      {myTopCpEntry.nameA} ♥ {myTopCpEntry.nameB}
                    </p>
                    <p className="text-[10px] text-pink-100/80 tabular-nums">
                      المركز #{myTopCpEntry.rank}
                    </p>
                  </div>
                ) : (
                  <p className="text-xs font-bold text-pink-100/85 truncate">
                    أرسل هدية لأقرب شخص لك ليظهر ارتباطك هنا
                  </p>
                )}
              </div>
              <span className="text-xs sm:text-sm font-black text-white tabular-nums shrink-0">
                {myTopCpEntry ? formatCompactScore(myTopCpEntry.score) : '0'}
              </span>
            </>
          ) : (
            <>
              <div className="flex items-center gap-2.5 min-w-0">
                <span className="w-9 text-center text-xs font-black text-[#FFE066] tabular-nums shrink-0">
                  {mySingleRankEntry && mySingleRankEntry.rank <= 50
                    ? `#${mySingleRankEntry.rank}`
                    : '+50'}
                </span>
                <AvatarCircle
                  src={currentProfile.avatar}
                  alt={currentProfile.name}
                  initials={(currentProfile.name[0] || 'م').toUpperCase()}
                  sizeClass="w-10 h-10"
                  ringClass="border border-[#FFD700]/75"
                  frameUrl={currentProfile.frameUrl}
                  frameKind={currentProfile.frameKind}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-extrabold text-[#FFF7DF] truncate">
                      {currentProfile.name}
                    </span>
                    <CountryFlag code={currentProfile.country} className="w-4 h-2.5 shrink-0" />
                  </div>
                  <span className="text-[10px] text-[#DFC191]/80 tabular-nums">
                    ID: {currentProfile.accountId || '—'}
                  </span>
                </div>
              </div>

              <div className="shrink-0 flex items-center gap-1">
                <GoldCoin3D className="w-4 h-4" />
                <span className="text-xs sm:text-sm font-black text-[#FFE066] tabular-nums">
                  {formatCompactScore(mySingleRankEntry?.score ?? 0)}
                </span>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};

/* ============================================================================
 * SUB-COMPONENTS FOR ROYAL PODIUM (VIDEO 2) & CP PODIUM (VIDEO 3)
 * ============================================================================ */

const RoyalTop1Card: React.FC<{
  entry: RankedSingleEntry | null;
  category: Exclude<LeaderboardCategory, 'cp'>;
  onSelect: () => void;
}> = ({ entry, category, onSelect }) => {
  return (
    <button
      type="button"
      onClick={onSelect}
      className={`relative flex flex-col items-center text-center px-4 pt-3 pb-2 transition-transform ${
        entry ? 'hover:scale-[1.02] cursor-pointer' : 'cursor-default'
      }`}
    >
      {/* Golden Winged Crest behind TOP 1 Avatar */}
      <div className="relative flex items-center justify-center mb-2">
        <div className="absolute -inset-4 rounded-full bg-[radial-gradient(circle,rgba(255,215,0,0.42),transparent_68%)] blur-md pointer-events-none" />
        {/* Ornate Crown on top */}
        <div className="absolute -top-5 z-20 w-9 h-9 rounded-full bg-gradient-to-b from-[#FFF3B0] via-[#F59E0B] to-[#92400E] border-2 border-[#FEF9C3] flex items-center justify-center shadow-[0_0_18px_rgba(255,215,0,0.8)]">
          <Crown className="w-5 h-5 text-[#2C1302]" />
        </div>
        <div className="relative z-10 p-1.5 rounded-full bg-gradient-to-b from-[#FFF0A6] via-[#D99B26] to-[#784808] shadow-[0_0_32px_rgba(255,215,0,0.55)]">
          {entry ? (
            <AvatarCircle
              src={entry.avatar}
              alt={entry.name}
              initials={(entry.name[0] || 'م').toUpperCase()}
              sizeClass="w-20 h-20 sm:w-22 sm:h-22"
              ringClass="border-2 border-[#FFF3C4]"
              frameUrl={entry.frameUrl}
              frameKind={entry.frameKind}
            />
          ) : (
            <div className="w-20 h-20 rounded-full bg-[#1C1208] border-2 border-[#D4A154]/60 flex items-center justify-center">
              <UserRound className="w-9 h-9 text-[#D4A154]/55" />
            </div>
          )}
        </div>
        <span className="absolute -bottom-2.5 z-20 px-4 py-0.5 rounded-full bg-gradient-to-l from-[#B45309] via-[#FACC15] to-[#B45309] border border-[#FEF9C3] text-[11px] font-black text-[#261103] shadow-lg tracking-wider">
          TOP 1
        </span>
      </div>

      {entry ? (
        <div className="mt-2 flex flex-col items-center">
          <div className="flex items-center gap-1.5">
            <span className="text-sm sm:text-base font-black text-[#FFF7DF] drop-shadow max-w-[180px] truncate">
              {entry.name}
            </span>
            <CountryFlag code={entry.country} className="w-4 h-3 shrink-0" />
          </div>
          {entry.accountId && (
            <span className="mt-1 px-2.5 py-0.5 rounded-full bg-[#5A1119]/85 border border-[#FFD700]/55 text-[10px] font-extrabold text-[#FFE066] tabular-nums">
              {entry.accountId}
            </span>
          )}
          <div className="mt-1.5 inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-black/55 border border-[#FFD700]/50 shadow-[0_0_14px_rgba(255,215,0,0.3)]">
            {category === 'wealth' ? (
              <GoldCoin3D className="w-4 h-4" />
            ) : category === 'charm' ? (
              <Sparkles className="w-3.5 h-3.5 text-pink-300" />
            ) : (
              <Flame className="w-3.5 h-3.5 text-amber-400" />
            )}
            <span className="text-xs sm:text-sm font-black text-[#FFE066] tabular-nums">
              {formatCompactScore(entry.score)}
            </span>
          </div>
        </div>
      ) : (
        <p className="mt-2 text-xs font-bold text-[#DFC191]/65">بانتظار المتصدر الأول</p>
      )}
    </button>
  );
};

const RoyalBannerCard: React.FC<{
  rank: 2 | 3;
  entry: RankedSingleEntry | null;
  category: Exclude<LeaderboardCategory, 'cp'>;
  onSelect: () => void;
}> = ({ rank, entry, category, onSelect }) => {
  const isSecond = rank === 2;
  // Exact Video 2 palette: TOP 2 = Royal Crimson & Gold shield; TOP 3 = Royal Emerald-Teal & Gold shield!
  const bannerBg = isSecond
    ? 'from-[#7A0E1C]/95 via-[#4E0711]/95 to-[#2A040A]/95 border-[#E5B869]/80 shadow-[0_8px_24px_rgba(122,14,28,0.5)]'
    : 'from-[#0D5B54]/95 via-[#073B37]/95 to-[#04211F]/95 border-[#E5B869]/75 shadow-[0_8px_24px_rgba(13,91,84,0.45)]';

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`relative rounded-t-2xl rounded-b-[28px] border-2 bg-gradient-to-b ${bannerBg} px-2.5 pt-7 pb-3.5 flex flex-col items-center text-center transition-transform ${
        entry ? 'hover:-translate-y-0.5 cursor-pointer' : 'cursor-default'
      }`}
    >
      {/* Ornate Avatar sitting across top of banner */}
      <div className="relative -mt-12 mb-2 flex flex-col items-center">
        <div className="p-1 rounded-full bg-gradient-to-b from-[#FFF1B8] via-[#D4A154] to-[#7A5218] shadow-lg">
          {entry ? (
            <AvatarCircle
              src={entry.avatar}
              alt={entry.name}
              initials={(entry.name[0] || 'م').toUpperCase()}
              sizeClass="w-15 h-15"
              ringClass="border border-[#FEF3C7]"
              frameUrl={entry.frameUrl}
              frameKind={entry.frameKind}
            />
          ) : (
            <div className="w-15 h-15 rounded-full bg-black/50 border border-[#D4A154]/50 flex items-center justify-center">
              <UserRound className="w-7 h-7 text-[#D4A154]/50" />
            </div>
          )}
        </div>
        <span
          className={`-mt-2.5 px-3 py-0.5 rounded-full border border-[#FEF3C7] text-[10px] font-black shadow ${
            isSecond
              ? 'bg-gradient-to-l from-[#991B1B] via-[#DC2626] to-[#991B1B] text-[#FFF3C4]'
              : 'bg-gradient-to-l from-[#0F766E] via-[#14B8A6] to-[#0F766E] text-[#FFF3C4]'
          }`}
        >
          TOP {rank}
        </span>
      </div>

      {entry ? (
        <>
          <div className="flex items-center justify-center gap-1 w-full">
            <span className="text-xs font-extrabold text-[#FFF7DF] truncate max-w-[115px]">
              {entry.name}
            </span>
            <CountryFlag code={entry.country} className="w-3.5 h-2.5 shrink-0" />
          </div>
          {entry.accountId && (
            <span className="mt-1 px-2 py-0.5 rounded-full bg-black/40 border border-[#E5B869]/40 text-[9px] font-bold text-[#FDE68A] tabular-nums">
              {entry.accountId}
            </span>
          )}
          <div className="mt-1.5 inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-black/45 border border-[#E5B869]/45">
            {category === 'wealth' ? (
              <GoldCoin3D className="w-3.5 h-3.5" />
            ) : category === 'charm' ? (
              <Sparkles className="w-3 h-3 text-pink-300" />
            ) : (
              <Flame className="w-3 h-3 text-amber-400" />
            )}
            <span className="text-[11px] font-black text-[#FFE066] tabular-nums">
              {formatCompactScore(entry.score)}
            </span>
          </div>
        </>
      ) : (
        <p className="text-[11px] font-bold text-white/55 mt-1">شاغر</p>
      )}
    </button>
  );
};

const CpPodiumCard: React.FC<{
  rank: 1 | 2 | 3;
  entry: RankedCpEntry | null;
  onOpenUser?: (uid: string) => void;
}> = ({ rank, entry, onOpenUser }) => {
  const isFirst = rank === 1;
  return (
    <div
      className={`relative rounded-3xl px-2 flex flex-col items-center text-center border-2 transition-transform ${
        isFirst
          ? 'pt-5 pb-3.5 bg-gradient-to-b from-[#FF54C9]/85 via-[#C026D3]/85 to-[#7E22CE]/90 border-[#FDE047] shadow-[0_0_28px_rgba(253,224,71,0.38)] -translate-y-2'
          : 'pt-4 pb-2.5 bg-gradient-to-b from-[#C026D3]/75 via-[#9333EA]/80 to-[#6B21A8]/90 border-pink-200/70 shadow-lg'
      }`}
    >
      <div
        className={`absolute -top-3 px-2.5 py-0.5 rounded-full text-[10px] font-black shadow flex items-center gap-1 ${
          isFirst
            ? 'bg-gradient-to-l from-[#FDE047] to-[#F59E0B] text-[#3B0764]'
            : 'bg-pink-100 text-[#6B21A8]'
        }`}
      >
        {isFirst && <Crown className="w-3 h-3" />}
        <span>TOP {rank}</span>
      </div>

      {entry ? (
        <>
          {/* Dual avatars linked by glowing heart */}
          <div className="relative flex items-center justify-center mt-1 mb-2">
            <button
              type="button"
              onClick={() => onOpenUser?.(entry.uidA)}
              className="cursor-pointer"
            >
              <AvatarCircle
                src={entry.avatarA}
                alt={entry.nameA}
                initials={(entry.nameA[0] || 'م').toUpperCase()}
                sizeClass={isFirst ? 'w-11 h-11 sm:w-12 sm:h-12' : 'w-9 h-9 sm:w-10 sm:h-10'}
                ringClass="border-2 border-white"
              />
            </button>
            <div className="relative z-10 -mx-2 w-5 h-5 rounded-full bg-gradient-to-b from-rose-400 to-pink-600 border border-white flex items-center justify-center shadow-[0_0_10px_rgba(244,63,94,0.95)]">
              <Heart className="w-3 h-3 text-white fill-white" />
            </div>
            <button
              type="button"
              onClick={() => onOpenUser?.(entry.uidB)}
              className="cursor-pointer"
            >
              <AvatarCircle
                src={entry.avatarB}
                alt={entry.nameB}
                initials={(entry.nameB[0] || 'م').toUpperCase()}
                sizeClass={isFirst ? 'w-11 h-11 sm:w-12 sm:h-12' : 'w-9 h-9 sm:w-10 sm:h-10'}
                ringClass="border-2 border-white"
              />
            </button>
          </div>

          <p className="text-[10px] sm:text-[11px] font-extrabold text-white truncate w-full">
            {entry.nameA}
          </p>
          <p className="text-[10px] sm:text-[11px] font-extrabold text-pink-100/95 truncate w-full">
            {entry.nameB}
          </p>
          <span className="mt-1.5 px-2.5 py-0.5 rounded-full bg-black/35 border border-white/35 text-[10px] sm:text-[11px] font-black text-[#FFE066] tabular-nums">
            {formatCompactScore(entry.score)}
          </span>
        </>
      ) : (
        <div className="py-4 flex flex-col items-center">
          <div className="flex items-center justify-center">
            <div className="w-9 h-9 rounded-full bg-white/15 border border-white/30 flex items-center justify-center">
              <UserRound className="w-4 h-4 text-white/60" />
            </div>
            <Heart className="w-4 h-4 -mx-1.5 text-pink-200 fill-pink-300 z-10" />
            <div className="w-9 h-9 rounded-full bg-white/15 border border-white/30 flex items-center justify-center">
              <UserRound className="w-4 h-4 text-white/60" />
            </div>
          </div>
          <p className="text-[10px] font-bold text-pink-100/70 mt-2">شاغر</p>
        </div>
      )}
    </div>
  );
};
