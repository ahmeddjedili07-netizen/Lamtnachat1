import React, { useEffect, useMemo, useState } from 'react';
import { Crown, Eye, Flame, Mic, Sparkles, Trophy, UserRound, X } from 'lucide-react';
import {
  fetchPublicProfilesByIds,
  formatCompactScore,
  isRoomMemberActive,
  isTimestampInRankingPeriod,
  mapPublicProfileToSocialUser,
  type GiftCreditLeaderboardRow,
  type RankingTimePeriod,
  type RoomMemberDoc,
} from '../lib/appFirestore';
import type { CountryCode, SocialUser, UserProfile } from '../types/app';
import { AvatarCircle } from './AvatarWithFrame';
import { CountryFlag, VipMiniBadge } from './LuxuryAssets';

export interface RoomViewerEntry {
  uid: string;
  name: string;
  avatar?: string;
  accountId?: string;
  country?: CountryCode;
  vipTier?: number;
  frameUrl?: string;
  frameKind?: 'svga' | 'video' | 'image';
  seatNum?: number;
  isCurrentUser?: boolean;
  socialUser?: SocialUser;
}

interface RoomTrophyRankingModalProps {
  open: boolean;
  onClose: () => void;
  roomCredits: GiftCreditLeaderboardRow[];
  users: SocialUser[];
  currentProfile: UserProfile;
  onSelectUser?: (user: SocialUser) => void;
}

interface RoomRankEntry {
  uid: string;
  rank: number;
  name: string;
  avatar?: string;
  frameUrl?: string;
  frameKind?: 'svga' | 'video' | 'image';
  country?: CountryCode;
  vipTier?: number;
  score: number;
  socialUser?: SocialUser;
}

export const RoomTrophyRankingModal: React.FC<RoomTrophyRankingModalProps> = ({
  open,
  onClose,
  roomCredits,
  users,
  currentProfile,
  onSelectUser,
}) => {
  const [tab, setTab] = useState<'wealth' | 'charm'>('wealth');
  const [period, setPeriod] = useState<RankingTimePeriod | 'all'>('weekly');
  const [extraUsers, setExtraUsers] = useState<SocialUser[]>([]);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  useEffect(() => {
    if (open) {
      setNowMs(Date.now());
    }
  }, [open, roomCredits.length]);

  const userById = useMemo(() => {
    const map = new Map<string, SocialUser>();
    users.forEach((u) => map.set(u.id, u));
    extraUsers.forEach((u) => {
      if (!map.has(u.id)) map.set(u.id, u);
    });
    return map;
  }, [users, extraUsers]);

  // Hydrate missing supporter/recipient profiles not yet in the room user list
  useEffect(() => {
    if (!open || roomCredits.length === 0) return;
    const known = new Set<string>(users.map((u) => u.id));
    extraUsers.forEach((u) => known.add(u.id));
    if (currentProfile.id) known.add(currentProfile.id);
    const missing = Array.from(
      new Set(
        roomCredits.flatMap((row) => [row.senderUid, row.recipientUid]),
      ),
    ).filter((uid) => uid && !known.has(uid));
    if (missing.length === 0) return;
    let cancelled = false;
    void fetchPublicProfilesByIds(missing).then((fetched) => {
      if (cancelled || fetched.length === 0) return;
      const mapped = fetched.map((p) => mapPublicProfileToSocialUser(p, new Set()));
      setExtraUsers((prev) => {
        const seen = new Set(prev.map((u) => u.id));
        const additions = mapped.filter((u) => !seen.has(u.id));
        return additions.length > 0 ? [...prev, ...additions] : prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [open, roomCredits, users, extraUsers, currentProfile.id]);

  const rankedTop20 = useMemo<RoomRankEntry[]>(() => {
    const totals = new Map<string, { score: number; fallbackName?: string }>();

    for (const row of roomCredits) {
      if (row.diamondsAwarded <= 0) continue;
      if (period !== 'all' && !isTimestampInRankingPeriod(row.createdAtMs, period, nowMs)) continue;
      const uid = tab === 'wealth' ? row.senderUid : row.recipientUid;
      const fallbackCandidate = tab === 'wealth' ? row.senderName : row.recipientName;
      if (!uid) continue;
      const prev = totals.get(uid);
      if (prev) {
        prev.score += row.diamondsAwarded;
        if (!prev.fallbackName && fallbackCandidate) {
          prev.fallbackName = fallbackCandidate;
        }
      } else {
        totals.set(uid, {
          score: row.diamondsAwarded,
          fallbackName: fallbackCandidate,
        });
      }
    }

    return Array.from(totals.entries())
      .sort((a, b) => b[1].score - a[1].score)
      .slice(0, 20)
      .map(([uid, info], idx) => {
        const isMe = uid === currentProfile.id;
        const matched = userById.get(uid);
        return {
          uid,
          rank: idx + 1,
          name: isMe
            ? currentProfile.name
            : matched?.name || info.fallbackName || 'مستخدم',
          avatar: isMe ? currentProfile.avatar : matched?.avatarSrc,
          frameUrl: isMe ? currentProfile.frameUrl : matched?.frameUrl,
          frameKind: isMe ? currentProfile.frameKind : matched?.frameKind,
          country: isMe ? currentProfile.country : matched?.country,
          vipTier: isMe ? currentProfile.vipTier : matched?.vipTier,
          score: info.score,
          socialUser: matched,
        };
      });
  }, [roomCredits, tab, period, userById, currentProfile, nowMs]);

  if (!open) return null;

  const top1 = rankedTop20[0] ?? null;
  const top2 = rankedTop20[1] ?? null;
  const top3 = rankedTop20[2] ?? null;
  const restList = rankedTop20.slice(3, 20);

  const handleOpenProfile = (entry: RoomRankEntry | null) => {
    if (!entry || !entry.socialUser || !onSelectUser) return;
    onClose();
    onSelectUser(entry.socialUser);
  };

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3 sm:p-4"
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-md max-h-[82vh] flex flex-col rounded-[28px] overflow-hidden border-2 border-fuchsia-400/50 bg-gradient-to-b from-[#2A0A5E] via-[#170638] to-[#0B031D] shadow-[0_20px_60px_rgba(124,58,237,0.55)]"
      >
        {/* Ambient Purple Spotlight Beams */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-72 bg-[radial-gradient(ellipse_at_50%_0%,rgba(192,132,252,0.34),transparent_68%)]" />
        <div className="pointer-events-none absolute left-1/2 -translate-x-1/2 top-16 w-44 h-64 bg-gradient-to-b from-fuchsia-400/20 via-purple-500/10 to-transparent blur-2xl" />

        {/* Header: Segmented Primary Tabs (رتبة الثروة | مستوى الجاذبية) */}
        <div className="relative z-10 px-4 pt-4 pb-2 flex items-center justify-between gap-2">
          <div className="w-8" />
          <div className="inline-flex items-center p-1 rounded-full bg-black/45 border border-fuchsia-400/40 shadow-[0_0_20px_rgba(168,85,247,0.28)]">
            <button
              type="button"
              onClick={() => setTab('wealth')}
              className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                tab === 'wealth'
                  ? 'bg-gradient-to-l from-[#7C3AED] via-[#A855F7] to-[#6366F1] text-white shadow-[0_0_16px_rgba(168,85,247,0.65)]'
                  : 'text-purple-200/75 hover:text-white'
              }`}
            >
              رتبة الثروة
            </button>
            <button
              type="button"
              onClick={() => setTab('charm')}
              className={`px-4 py-1.5 rounded-full text-xs sm:text-sm font-extrabold transition-all cursor-pointer ${
                tab === 'charm'
                  ? 'bg-gradient-to-l from-[#EC4899] via-[#A855F7] to-[#7C3AED] text-white shadow-[0_0_16px_rgba(236,72,153,0.6)]'
                  : 'text-purple-200/75 hover:text-white'
              }`}
            >
              مستوى الجاذبية
            </button>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق ترتيب الروم"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white/85 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Period Sub-Tabs (الرتبة اليومية | الترتيب الأسبوعي | الترتيب الشهري | الشهر الماضي) */}
        <div className="relative z-10 px-3 pt-1 pb-3 flex items-center justify-center flex-wrap gap-1.5">
          {(
            [
              { id: 'daily', label: 'اليومي' },
              { id: 'weekly', label: 'الأسبوعي' },
              { id: 'monthly', label: 'الشهري' },
              { id: 'lastMonth', label: 'الشهر الماضي' },
              { id: 'all', label: 'الكل' },
            ] as const
          ).map((p) => {
            const active = period === p.id;
            return (
              <button
                key={p.id}
                type="button"
                onClick={() => setPeriod(p.id)}
                className={`px-3 py-1.5 rounded-full text-[11px] font-extrabold transition-all cursor-pointer border whitespace-nowrap ${
                  active
                    ? 'bg-gradient-to-l from-[#8B5CF6] to-[#6366F1] border-fuchsia-300/80 text-white shadow-[0_0_14px_rgba(139,92,246,0.65)]'
                    : 'bg-black/30 border-white/15 text-purple-200/70 hover:text-white'
                }`}
              >
                {p.label}
              </button>
            );
          })}
        </div>

        {/* Scrollable Content: Neon Stage Podium (TOP 1 / 2 / 3) + Rows 4..20 */}
        <div className="relative z-10 flex-1 overflow-y-auto px-3.5 pb-6 space-y-3">
          {/* TOP 1 / TOP 2 / TOP 3 Glowing Stage */}
          <div className="relative pt-4 pb-3 px-1">
            {/* Golden Floor Glow */}
            <div className="pointer-events-none absolute inset-x-4 bottom-0 h-8 rounded-full bg-gradient-to-r from-purple-600/20 via-amber-400/35 to-purple-600/20 blur-md" />
            <div className="grid grid-cols-3 gap-2 items-end">
              {/* Right slot in RTL = TOP 2 */}
              <RoomPodiumCard
                rank={2}
                entry={top2}
                onSelect={() => handleOpenProfile(top2)}
              />
              {/* Center slot = TOP 1 (Tallest & Biggest) */}
              <RoomPodiumCard
                rank={1}
                entry={top1}
                onSelect={() => handleOpenProfile(top1)}
              />
              {/* Left slot in RTL = TOP 3 */}
              <RoomPodiumCard
                rank={3}
                entry={top3}
                onSelect={() => handleOpenProfile(top3)}
              />
            </div>
          </div>

          {/* Ranks 4 to 20 List */}
          {restList.length > 0 ? (
            <div className="space-y-2 pt-1">
              {restList.map((entry) => (
                <button
                  key={`${tab}-${period}-${entry.uid}`}
                  type="button"
                  onClick={() => handleOpenProfile(entry)}
                  className={`w-full px-3.5 py-2.5 rounded-2xl border border-fuchsia-400/45 bg-gradient-to-l from-[#240B52]/95 via-[#18073A]/95 to-[#12052B]/95 shadow-[0_0_16px_rgba(147,51,234,0.22)] flex items-center justify-between gap-2.5 text-right transition-transform ${
                    entry.socialUser ? 'hover:border-fuchsia-300/80 cursor-pointer' : 'cursor-default'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-8 h-8 rounded-xl bg-gradient-to-b from-fuchsia-500/80 to-indigo-700/90 border border-fuchsia-200/50 flex items-center justify-center text-xs font-black text-white shadow shrink-0 tabular-nums">
                      {entry.rank}
                    </div>
                    <AvatarCircle
                      src={entry.avatar}
                      alt={entry.name}
                      initials={(entry.name[0] || 'م').toUpperCase()}
                      sizeClass="w-10 h-10"
                      ringClass="border-2 border-fuchsia-300/65"
                      frameUrl={entry.frameUrl}
                      frameKind={entry.frameKind}
                    />
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                          {entry.name}
                        </span>
                        {entry.country && (
                          <CountryFlag code={entry.country} className="w-4 h-2.5 shrink-0" />
                        )}
                      </div>
                      {entry.vipTier && entry.vipTier > 0 ? (
                        <VipMiniBadge tier={entry.vipTier} className="scale-75 origin-right mt-0.5" />
                      ) : null}
                    </div>
                  </div>

                  <div className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-black/35 border border-fuchsia-300/25">
                    {tab === 'wealth' ? (
                      <Trophy className="w-3.5 h-3.5 text-amber-300" />
                    ) : (
                      <Sparkles className="w-3.5 h-3.5 text-pink-300" />
                    )}
                    <span className="text-xs sm:text-sm font-extrabold text-white tabular-nums">
                      {formatCompactScore(entry.score)}
                    </span>
                  </div>
                </button>
              ))}
            </div>
          ) : rankedTop20.length === 0 ? (
            <div className="rounded-2xl bg-black/30 border border-fuchsia-400/20 py-7 px-4 text-center">
              <Flame className="w-7 h-7 text-amber-300/75 mx-auto mb-2" />
              <p className="text-xs font-extrabold text-white/90">
                لا يوجد دعم مسجل في هذه الفترة داخل الغرفة بعد
              </p>
              <p className="text-[11px] text-purple-200/65 mt-1">
                فور إرسال أي هدية في الغرفة سيظهر الترتيب الحقيقي هنا تلقائياً (أعلى 20).
              </p>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
};

const RoomPodiumCard: React.FC<{
  rank: 1 | 2 | 3;
  entry: RoomRankEntry | null;
  onSelect: () => void;
}> = ({ rank, entry, onSelect }) => {
  const isFirst = rank === 1;
  const isSecond = rank === 2;

  const badgeGradient = isFirst
    ? 'from-[#FDE047] via-[#F59E0B] to-[#D97706] text-[#1A0826]'
    : isSecond
      ? 'from-[#93C5FD] via-[#60A5FA] to-[#3B82F6] text-slate-950'
      : 'from-[#FDBA74] via-[#FB923C] to-[#EA580C] text-slate-950';

  const cardStyle = isFirst
    ? 'min-h-[178px] pt-5 pb-3 border-2 border-[#FFD700]/80 bg-gradient-to-b from-[#6D28D9]/90 via-[#3B0F82]/95 to-[#1E074A]/95 shadow-[0_0_30px_rgba(255,215,0,0.28)] -translate-y-2'
    : isSecond
      ? 'min-h-[154px] pt-4 pb-2.5 border border-sky-300/65 bg-gradient-to-b from-[#4338CA]/85 via-[#271066]/95 to-[#16073B]/95 shadow-[0_0_20px_rgba(96,165,250,0.25)]'
      : 'min-h-[150px] pt-4 pb-2.5 border border-fuchsia-400/60 bg-gradient-to-b from-[#5B21B6]/85 via-[#2E0F66]/95 to-[#17063A]/95 shadow-[0_0_20px_rgba(192,132,252,0.25)]';

  return (
    <button
      type="button"
      onClick={onSelect}
      className={`relative rounded-2xl px-2 flex flex-col items-center justify-between text-center transition-transform ${cardStyle} ${
        entry?.socialUser ? 'hover:scale-[1.02] cursor-pointer' : 'cursor-default'
      }`}
    >
      {/* Top Crown Banner */}
      <div
        className={`absolute -top-3 px-2.5 py-0.5 rounded-full bg-gradient-to-l ${badgeGradient} text-[10px] font-black tracking-wide shadow-md flex items-center gap-1`}
      >
        {isFirst && <Crown className="w-3 h-3" />}
        <span>TOP {rank}</span>
      </div>

      <div className="mt-2 flex flex-col items-center w-full">
        {entry ? (
          <>
            <AvatarCircle
              src={entry.avatar}
              alt={entry.name}
              initials={(entry.name[0] || 'م').toUpperCase()}
              sizeClass={isFirst ? 'w-15 h-15' : 'w-12 h-12'}
              ringClass={
                isFirst
                  ? 'border-2 border-[#FFD700] shadow-[0_0_16px_rgba(255,215,0,0.55)]'
                  : isSecond
                    ? 'border-2 border-sky-300'
                    : 'border-2 border-amber-300/80'
              }
              frameUrl={entry.frameUrl}
              frameKind={entry.frameKind}
            />
            <p className="mt-2 text-[11px] font-extrabold text-white truncate w-full">
              {entry.name}
            </p>
            <div className="mt-1.5 px-2.5 py-0.5 rounded-full bg-black/45 border border-amber-300/35 text-[11px] font-black text-[#FFE066] tabular-nums">
              {formatCompactScore(entry.score)}
            </div>
          </>
        ) : (
          <>
            <div
              className={`rounded-full bg-white/10 border border-white/20 flex items-center justify-center ${
                isFirst ? 'w-14 h-14' : 'w-11 h-11'
              }`}
            >
              <UserRound className="w-6 h-6 text-purple-200/45" />
            </div>
            <p className="mt-2 text-[10px] font-bold text-purple-200/55">شاغر</p>
            <span className="mt-1 text-[10px] font-bold text-purple-200/40 tabular-nums">0</span>
          </>
        )}
      </div>

      {/* Golden Stage Pedestal Foot */}
      <div className="w-full h-1.5 mt-2 rounded-full bg-gradient-to-r from-amber-500/30 via-[#FFD700]/80 to-amber-500/30" />
    </button>
  );
};

interface RoomViewersListModalProps {
  open: boolean;
  onClose: () => void;
  viewers: RoomViewerEntry[];
  onSelectUser?: (user: SocialUser) => void;
}

export const RoomViewersListModal: React.FC<RoomViewersListModalProps> = ({
  open,
  onClose,
  viewers,
  onSelectUser,
}) => {
  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[75] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        dir="rtl"
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-md max-h-[75vh] flex flex-col rounded-3xl bg-gradient-to-b from-[#210B42] to-[#0E051E] border border-[#FFD700]/35 overflow-hidden shadow-2xl"
      >
        <div className="px-4 py-3.5 border-b border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <span className="w-8 h-8 rounded-full bg-purple-500/20 border border-purple-300/40 flex items-center justify-center">
              <Eye className="w-4 h-4 text-[#FFE066]" />
            </span>
            <div>
              <h3 className="text-sm font-extrabold text-white">المتواجدون في الغرفة</h3>
              <p className="text-[11px] text-purple-200/75 tabular-nums">
                {viewers.length.toLocaleString('en-US')} متواجد حالياً
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="إغلاق قائمة المشاهدين"
            className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {viewers.map((v) => (
            <button
              key={v.uid}
              type="button"
              onClick={() => {
                if (v.socialUser && onSelectUser) {
                  onClose();
                  onSelectUser(v.socialUser);
                }
              }}
              className={`w-full px-3 py-2.5 rounded-2xl bg-white/[0.05] border border-white/10 flex items-center justify-between gap-2.5 text-right transition-colors ${
                v.socialUser ? 'hover:bg-white/[0.1] cursor-pointer' : 'cursor-default'
              }`}
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <AvatarCircle
                  src={v.avatar}
                  alt={v.name}
                  initials={(v.name[0] || 'م').toUpperCase()}
                  sizeClass="w-11 h-11"
                  ringClass="border border-[#FFD700]/60"
                  frameUrl={v.frameUrl}
                  frameKind={v.frameKind}
                />
                <div className="min-w-0">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs sm:text-sm font-extrabold text-white truncate">
                      {v.name}
                    </span>
                    {v.isCurrentUser && (
                      <span className="px-1.5 py-0.5 rounded-full bg-[#FFD700]/20 text-[#FFE066] text-[9px] font-extrabold">
                        أنت
                      </span>
                    )}
                    {v.country && <CountryFlag code={v.country} className="w-4 h-2.5 shrink-0" />}
                  </div>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {v.accountId && (
                      <span className="text-[10px] text-white/55 tabular-nums">
                        ID: {v.accountId}
                      </span>
                    )}
                    {v.vipTier && v.vipTier > 0 ? (
                      <VipMiniBadge tier={v.vipTier} className="scale-75 origin-right" />
                    ) : null}
                  </div>
                </div>
              </div>

              {v.seatNum ? (
                <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-500/20 border border-emerald-400/45 text-[10px] font-extrabold text-emerald-200">
                  <Mic className="w-3 h-3" />
                  مايك #{v.seatNum}
                </span>
              ) : (
                <span className="shrink-0 inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-purple-500/20 border border-purple-300/35 text-[10px] font-bold text-purple-200">
                  <Eye className="w-3 h-3" />
                  مشاهد
                </span>
              )}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

export function mergeRealRoomViewers(params: {
  members: RoomMemberDoc[];
  seats: Record<number, { uid?: string; name: string; avatar?: string; accountId?: string; frameUrl?: string; frameKind?: 'svga' | 'video' | 'image' }>;
  users: SocialUser[];
  currentProfile: UserProfile;
  nowMs?: number;
}): RoomViewerEntry[] {
  const { members, seats, users, currentProfile, nowMs = Date.now() } = params;
  const userMap = new Map<string, SocialUser>();
  users.forEach((u) => userMap.set(u.id, u));

  const seatByUid = new Map<string, number>();
  Object.entries(seats).forEach(([seatStr, occ]) => {
    if (occ?.uid) seatByUid.set(occ.uid, Number(seatStr));
  });

  const viewerMap = new Map<string, RoomViewerEntry>();
  const staleUids = new Set<string>();

  // 1. Add strictly active real Firestore /rooms/{roomId}/members (evict stale/disconnected accounts)
  for (const m of members) {
    const isMe = m.uid === currentProfile.id;
    if (!isMe && !isRoomMemberActive(m, nowMs)) {
      staleUids.add(m.uid);
      continue;
    }
    const matched = userMap.get(m.uid);
    viewerMap.set(m.uid, {
      uid: m.uid,
      name: isMe ? currentProfile.name : matched?.name || m.displayName || 'مستخدم',
      avatar: isMe ? currentProfile.avatar : matched?.avatarSrc || m.photoURL,
      accountId: isMe ? currentProfile.accountId : matched?.accountId || m.accountId,
      country: isMe ? currentProfile.country : matched?.country,
      vipTier: isMe ? currentProfile.vipTier : matched?.vipTier,
      frameUrl: isMe ? currentProfile.frameUrl : matched?.frameUrl,
      frameKind: isMe ? currentProfile.frameKind : matched?.frameKind,
      seatNum: seatByUid.get(m.uid),
      isCurrentUser: isMe,
      socialUser: matched,
    });
  }

  // 2. Include any seated users not yet in members snapshot (skipping known stale/disconnected users)
  Object.entries(seats).forEach(([seatStr, occ]) => {
    const uid = occ?.uid;
    if (!uid || staleUids.has(uid)) return;
    if (viewerMap.has(uid)) {
      const existing = viewerMap.get(uid)!;
      if (!existing.seatNum) existing.seatNum = Number(seatStr);
      return;
    }
    const isMe = uid === currentProfile.id;
    const matched = userMap.get(uid);
    viewerMap.set(uid, {
      uid,
      name: isMe ? currentProfile.name : matched?.name || occ.name || 'مستخدم',
      avatar: isMe ? currentProfile.avatar : matched?.avatarSrc || occ.avatar,
      accountId: isMe ? currentProfile.accountId : matched?.accountId || occ.accountId,
      country: isMe ? currentProfile.country : matched?.country,
      vipTier: isMe ? currentProfile.vipTier : matched?.vipTier,
      frameUrl: isMe ? currentProfile.frameUrl : matched?.frameUrl || occ.frameUrl,
      frameKind: isMe ? currentProfile.frameKind : matched?.frameKind || occ.frameKind,
      seatNum: Number(seatStr),
      isCurrentUser: isMe,
      socialUser: matched,
    });
  });

  // 3. Ensure current authenticated user who is actively inside the room is always counted
  if (currentProfile.id && !viewerMap.has(currentProfile.id)) {
    viewerMap.set(currentProfile.id, {
      uid: currentProfile.id,
      name: currentProfile.name,
      avatar: currentProfile.avatar,
      accountId: currentProfile.accountId,
      country: currentProfile.country,
      vipTier: currentProfile.vipTier,
      frameUrl: currentProfile.frameUrl,
      frameKind: currentProfile.frameKind,
      seatNum: seatByUid.get(currentProfile.id),
      isCurrentUser: true,
    });
  }

  return Array.from(viewerMap.values()).sort((a, b) => {
    if (a.seatNum && !b.seatNum) return -1;
    if (!a.seatNum && b.seatNum) return 1;
    if (a.seatNum && b.seatNum) return a.seatNum - b.seatNum;
    if (a.isCurrentUser) return -1;
    if (b.isCurrentUser) return 1;
    return (b.vipTier || 0) - (a.vipTier || 0);
  });
}
