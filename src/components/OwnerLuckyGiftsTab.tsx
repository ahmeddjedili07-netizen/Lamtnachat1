import React, { useCallback, useEffect, useState } from 'react';
import {
  Sparkles,
  Save,
  RefreshCw,
  Power,
  Trophy,
  TrendingUp,
  TrendingDown,
  Coins,
  Percent,
  CheckCircle2,
  XCircle,
  Loader2,
  ShieldAlert,
  ShieldCheck,
  RotateCcw,
  SlidersHorizontal,
  Scale,
} from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  DEFAULT_LUCKY_POLICY,
  LUCKY_GIFTS_CATALOG,
  LUCKY_MAX_APP_PROFIT,
  LUCKY_MAX_RTP,
  LUCKY_MAX_WIN_RATE,
  LUCKY_MIN_APP_PROFIT,
  LUCKY_MIN_RTP,
  LUCKY_MIN_WIN_RATE,
  LUCKY_SYSTEM_MODE_PRESETS,
  computeTheoreticalRtpPercent,
  createDefaultLuckyPrices,
  sanitizeLuckyPrices,
  type LuckyDrawRecord,
  type LuckyGiftConfig,
  type LuckyGiftId,
  type LuckyPolicyConfig,
  type LuckyPoolStats,
  type LuckySystemMode,
} from '../types/luckyGifts';
import {
  fetchLuckyAdminDraws,
  fetchLuckyConfig,
  resetLuckyPoolOnServer,
  updateLuckyConfigOnServer,
  type LuckyAdminDrawsResponse,
} from '../services/luckyGiftsApi';
import { saveLuckyGiftConfigFirestore } from '../lib/appFirestore';
import { LuckyGiftArtwork } from './LuckyGiftArtwork';

interface OwnerLuckyGiftsTabProps {
  firebaseUser: User | null;
  isVerifiedOwner: boolean;
  onToast: (msg: string) => void;
}

const EMPTY_STATS: LuckyAdminDrawsResponse['stats'] = {
  totalDraws: 0,
  totalWins: 0,
  actualWinRate: 0,
  totalWagered: 0,
  totalPaid: 0,
};

const EMPTY_POOL_STATS: LuckyPoolStats = {
  cycleStartedAt: '',
  poolWagered: 0,
  poolPaid: 0,
  poolNetAppProfit: 0,
  poolActualRtpPercent: 0,
  allowedBudgetTotal: 0,
  availablePoolCoins: 0,
  cappedWinsCount: 0,
};

export const OwnerLuckyGiftsTab: React.FC<OwnerLuckyGiftsTabProps> = ({
  firebaseUser,
  isVerifiedOwner,
  onToast,
}) => {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [resettingPool, setResettingPool] = useState(false);
  const [confirmResetPool, setConfirmResetPool] = useState(false);

  const [enabled, setEnabled] = useState(true);
  const [winRatePercent, setWinRatePercent] = useState<number>(25);
  const [policy, setPolicy] = useState<LuckyPolicyConfig>({ ...DEFAULT_LUCKY_POLICY });
  const [poolSeedDraft, setPoolSeedDraft] = useState<string>('0');
  const [poolStats, setPoolStats] = useState<LuckyPoolStats>(EMPTY_POOL_STATS);

  const [prices, setPrices] = useState<Record<LuckyGiftId, number>>(() => createDefaultLuckyPrices());
  const [priceDrafts, setPriceDrafts] = useState<Record<LuckyGiftId, string>>(() => {
    const defaults = createDefaultLuckyPrices();
    return Object.fromEntries(
      Object.entries(defaults).map(([k, v]) => [k, String(v)]),
    ) as Record<LuckyGiftId, string>;
  });
  const [stats, setStats] = useState<LuckyAdminDrawsResponse['stats']>(EMPTY_STATS);
  const [draws, setDraws] = useState<LuckyDrawRecord[]>([]);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<string>('');
  const [loadError, setLoadError] = useState<string>('');

  const applyConfig = useCallback((cfg: LuckyGiftConfig) => {
    setEnabled(Boolean(cfg.enabled));
    setWinRatePercent(Number.isFinite(cfg.winRatePercent) ? cfg.winRatePercent : 25);
    const mergedPrices = sanitizeLuckyPrices(cfg.prices);
    setPrices(mergedPrices);
    setPriceDrafts(
      Object.fromEntries(
        Object.entries(mergedPrices).map(([k, v]) => [k, String(v)]),
      ) as Record<LuckyGiftId, string>,
    );
    setLastUpdatedAt(cfg.updatedAt || '');
  }, []);

  const applyPolicy = useCallback((pol?: LuckyPolicyConfig, ps?: LuckyPoolStats) => {
    if (pol) {
      setPolicy(pol);
      setPoolSeedDraft(String(pol.poolSeedCoins ?? 0));
    }
    if (ps) {
      setPoolStats(ps);
    }
  }, []);

  const loadData = useCallback(async () => {
    if (!isVerifiedOwner) return;
    setLoading(true);
    setLoadError('');
    try {
      const adminRes = await fetchLuckyAdminDraws();
      applyConfig(adminRes.config);
      applyPolicy(adminRes.policy, adminRes.poolStats);
      setStats(adminRes.stats);
      setDraws(adminRes.draws);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'تعذر تحميل بيانات السحوبات.';
      setLoadError(message);
      try {
        const pubRes = await fetchLuckyConfig();
        applyConfig(pubRes.config);
        setDraws(pubRes.recentWinners);
      } catch {
        // Keep current defaults when server is restarting
      }
    } finally {
      setLoading(false);
    }
  }, [applyConfig, applyPolicy, isVerifiedOwner]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  if (!isVerifiedOwner) {
    return (
      <div className="rounded-3xl bg-[#160820] border border-rose-500/40 p-8 text-center space-y-3">
        <ShieldAlert className="w-10 h-10 text-rose-400 mx-auto" />
        <h2 className="text-base font-extrabold text-white">صلاحية المالك الرسمي فقط</h2>
        <p className="text-xs text-white/65 leading-relaxed">
          التحكم في عائد وربح هدايا الحظ ونسبة الفوز وأسعارها وسجل السحوبات الكامل متاح حصرياً لحساب المالك الرسمي الموثّق.
        </p>
      </div>
    );
  }

  const handleSelectMode = (nextMode: LuckySystemMode) => {
    if (nextMode === 'manual') {
      setPolicy((prev) => ({ ...prev, mode: 'manual' }));
      return;
    }
    const preset = LUCKY_SYSTEM_MODE_PRESETS[nextMode];
    setWinRatePercent(preset.winRatePercent);
    setPolicy((prev) => ({
      ...prev,
      mode: nextMode,
      targetRtpPercent: preset.targetRtpPercent,
      strictPoolGuard: preset.strictPoolGuard,
    }));
  };

  const handlePriceInputChange = (giftId: LuckyGiftId, raw: string) => {
    setPriceDrafts((prev) => ({ ...prev, [giftId]: raw }));
    const parsed = Math.floor(Number(raw));
    if (Number.isFinite(parsed) && parsed >= 1 && parsed <= 10_000_000) {
      setPrices((prev) => ({ ...prev, [giftId]: parsed }));
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firebaseUser || saving) return;

    const rawRate = Number(winRatePercent);
    const clampedRate = Math.max(
      LUCKY_MIN_WIN_RATE,
      Math.min(LUCKY_MAX_WIN_RATE, Number.isFinite(rawRate) ? rawRate : 0),
    );
    const rawRtp = Number(policy.targetRtpPercent);
    const clampedRtp = Math.max(
      LUCKY_MIN_RTP,
      Math.min(LUCKY_MAX_RTP, Number.isFinite(rawRtp) ? rawRtp : DEFAULT_LUCKY_POLICY.targetRtpPercent),
    );
    const parsedSeed = Math.floor(Number(poolSeedDraft));
    if (!Number.isFinite(parsedSeed) || parsedSeed < 0 || parsedSeed > 100_000_000) {
      onToast('رصيد بداية الخزينة غير صالح — يجب أن يكون بين 0 و 100,000,000 كونز.');
      return;
    }

    const validatedPrices = { ...prices };
    for (const item of LUCKY_GIFTS_CATALOG) {
      const parsed = Math.floor(Number(priceDrafts[item.id]));
      if (!Number.isFinite(parsed) || parsed < 1 || parsed > 10_000_000) {
        onToast(`سعر "${item.nameAr}" غير صالح — يجب أن يكون بين 1 و 10,000,000 كونز.`);
        return;
      }
      validatedPrices[item.id] = parsed;
    }

    const nextPolicy: LuckyPolicyConfig = {
      mode: policy.mode,
      targetRtpPercent: Math.round(clampedRtp * 100) / 100,
      strictPoolGuard: policy.strictPoolGuard,
      poolSeedCoins: parsedSeed,
    };

    setSaving(true);
    try {
      const [serverRes] = await Promise.all([
        updateLuckyConfigOnServer({
          enabled,
          winRatePercent: clampedRate,
          prices: validatedPrices,
          policy: nextPolicy,
        }),
        saveLuckyGiftConfigFirestore(firebaseUser.uid, {
          enabled,
          winRatePercent: clampedRate,
          prices: validatedPrices,
        }),
      ]);
      applyConfig(serverRes.config);
      applyPolicy(serverRes.policy ?? nextPolicy, serverRes.poolStats);
      onToast('تم حفظ سياسة الربح/الخسارة وإعدادات هدايا الحظ وتطبيقها فوراً.');
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'تعذر حفظ إعدادات هدايا الحظ.';
      onToast(msg);
    } finally {
      setSaving(false);
    }
  };

  const handleResetPoolCycle = async () => {
    if (resettingPool) return;
    const parsedSeed = Math.floor(Number(poolSeedDraft));
    const safeSeed = Number.isFinite(parsedSeed) && parsedSeed >= 0 ? parsedSeed : 0;
    setResettingPool(true);
    try {
      const res = await resetLuckyPoolOnServer(safeSeed);
      applyPolicy(res.policy, res.poolStats);
      setConfirmResetPool(false);
      onToast('تم تصفير عدّاد الدورة الحالية وبدء حساب جديد للخزينة.');
    } catch (err) {
      onToast(err instanceof Error ? err.message : 'تعذر تصفير عدّاد الخزينة.');
    } finally {
      setResettingPool(false);
    }
  };

  const expectedAppMargin = Math.round((100 - policy.targetRtpPercent) * 10) / 10;
  const theoreticalRtp = computeTheoreticalRtpPercent(winRatePercent);
  const netProfitIsPositive = poolStats.poolNetAppProfit >= 0;

  return (
    <div className="space-y-5">
      {/* Header & Refresh */}
      <div className="rounded-2xl bg-[#160820] border border-[#FFD700]/30 p-4 sm:p-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-[#FFD700]/25 to-[#D97706]/15 border border-[#FFD700]/45 flex items-center justify-center shrink-0">
            <Sparkles className="w-5 h-5 text-[#FFE066]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-extrabold text-[#FFE066]">
              إدارة نظام هدايا الحظ (خاص بالمالك فقط)
            </h2>
            <p className="text-xs text-white/65">
              تحكّم مباشر في سياسة عائد المحظوظ (ربح / خسارة التطبيق)، نسبة الفوز، والأسعار من الخادم الرسمي.
              {lastUpdatedAt && (
                <span className="block text-[11px] text-amber-200/60 mt-0.5 tabular-nums" dir="ltr">
                  Last updated: {new Date(lastUpdatedAt).toLocaleString('en-GB')}
                </span>
              )}
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void loadData()}
          disabled={loading}
          className="h-9 px-3.5 rounded-full bg-white/10 hover:bg-white/20 border border-white/15 text-xs font-bold text-white flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>تحديث السجل</span>
        </button>
      </div>

      {loadError && (
        <div className="rounded-2xl bg-amber-500/10 border border-amber-400/35 px-4 py-3 text-xs text-amber-200">
          {loadError}
        </div>
      )}

      {/* Cycle Profit / Loss Summary Cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="rounded-2xl bg-[#160820] border border-white/10 p-3.5 text-center space-y-1">
          <Sparkles className="w-4 h-4 mx-auto text-white/75" />
          <p className="text-lg font-extrabold tabular-nums text-white">
            {stats.totalDraws.toLocaleString('en-US')}
          </p>
          <p className="text-[11px] text-white/60">إجمالي السحوبات</p>
        </div>

        <div className="rounded-2xl bg-[#160820] border border-white/10 p-3.5 text-center space-y-1">
          <Trophy className="w-4 h-4 mx-auto text-emerald-300/80" />
          <p className="text-lg font-extrabold tabular-nums text-emerald-300">
            {stats.totalWins.toLocaleString('en-US')} ({stats.actualWinRate.toFixed(1)}%)
          </p>
          <p className="text-[11px] text-white/60">مرات الفوز الفعلي</p>
        </div>

        <div className="rounded-2xl bg-[#160820] border border-white/10 p-3.5 text-center space-y-1">
          <Coins className="w-4 h-4 mx-auto text-amber-300/80" />
          <p className="text-lg font-extrabold tabular-nums text-amber-300">
            {poolStats.poolWagered.toLocaleString('en-US')}
          </p>
          <p className="text-[11px] text-white/60">مراهنات الدورة</p>
        </div>

        <div className="rounded-2xl bg-[#160820] border border-white/10 p-3.5 text-center space-y-1">
          <TrendingUp className="w-4 h-4 mx-auto text-cyan-300/80" />
          <p className="text-lg font-extrabold tabular-nums text-cyan-300">
            {poolStats.poolPaid.toLocaleString('en-US')}
          </p>
          <p className="text-[11px] text-white/60">جوائز مدفوعة</p>
        </div>

        <div
          className={`rounded-2xl p-3.5 text-center space-y-1 border ${
            netProfitIsPositive
              ? 'bg-emerald-950/35 border-emerald-400/35'
              : 'bg-rose-950/35 border-rose-400/35'
          }`}
        >
          {netProfitIsPositive ? (
            <TrendingUp className="w-4 h-4 mx-auto text-emerald-300" />
          ) : (
            <TrendingDown className="w-4 h-4 mx-auto text-rose-300" />
          )}
          <p
            className={`text-lg font-extrabold tabular-nums ${
              netProfitIsPositive ? 'text-emerald-300' : 'text-rose-300'
            }`}
            dir="ltr"
          >
            {netProfitIsPositive ? '+' : ''}
            {poolStats.poolNetAppProfit.toLocaleString('en-US')}
          </p>
          <p className="text-[11px] text-white/75">
            {netProfitIsPositive ? 'صافي ربح التطبيق' : 'صافي خسارة التطبيق'}
          </p>
        </div>

        <div className="rounded-2xl bg-[#160820] border border-[#FFD700]/25 p-3.5 text-center space-y-1">
          <Percent className="w-4 h-4 mx-auto text-[#FFE066]" />
          <p className="text-lg font-extrabold tabular-nums text-[#FFE066]">
            {poolStats.poolActualRtpPercent.toFixed(1)}%
          </p>
          <p className="text-[11px] text-white/60">العائد الفعلي (RTP)</p>
        </div>
      </div>

      {/* Config Form: Return Policy Controller + Toggle + Win Rate + 8 Gift Prices */}
      <form
        onSubmit={handleSaveConfig}
        className="rounded-2xl bg-[#160820] border border-[#FFD700]/25 p-5 space-y-6"
      >
        {/* === OWNER-ONLY RETURN POLICY CONTROLLER (WIN / LOSE SYSTEM) === */}
        <div className="rounded-2xl bg-gradient-to-b from-[#240B38]/90 to-[#14051F]/90 border border-[#FFD700]/35 p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5">
              <div className="w-9 h-9 rounded-xl bg-[#FFD700]/15 border border-[#FFD700]/40 flex items-center justify-center">
                <Scale className="w-4 h-4 text-[#FFE066]" />
              </div>
              <div>
                <h3 className="text-sm font-extrabold text-[#FFE066]">
                  نظام التحكم في عائد المحظوظ (ربح / خسارة التطبيق)
                </h3>
                <p className="text-[11px] text-white/60">
                  سري ومحمي بالكامل على الخادم — لا يراه المستخدمون ولا يمكن تعديله إلا من حساب المالك
                </p>
              </div>
            </div>

            <span
              className={`px-3 py-1 rounded-full text-[11px] font-extrabold border tabular-nums ${
                expectedAppMargin > 0
                  ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                  : expectedAppMargin === 0
                    ? 'bg-amber-500/20 border-amber-400/45 text-amber-200'
                    : 'bg-rose-500/20 border-rose-400/45 text-rose-200'
              }`}
            >
              {expectedAppMargin > 0
                ? `ربح التطبيق المستهدف: +${expectedAppMargin}%`
                : expectedAppMargin === 0
                  ? 'تعادل نظري (0%)'
                  : `خسارة التطبيق / ترويج: ${expectedAppMargin}%`}
            </span>
          </div>

          {/* 4 Quick Modes (all strictly within 0% - 60% app profit) */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
            {(
              [
                {
                  id: 'player_win' as const,
                  title: 'ربح خفيف (10%)',
                  sub: 'عائد اللاعبين 90%',
                  activeCls: 'bg-cyan-600/25 border-cyan-400 text-cyan-100',
                },
                {
                  id: 'balanced' as const,
                  title: 'ربح متوازن (25%)',
                  sub: 'عائد اللاعبين 75%',
                  activeCls: 'bg-emerald-600/25 border-emerald-400 text-emerald-100',
                },
                {
                  id: 'house_profit' as const,
                  title: 'ربح مرتفع (45%)',
                  sub: 'عائد اللاعبين 55%',
                  activeCls: 'bg-amber-600/25 border-amber-400 text-amber-100',
                },
                {
                  id: 'manual' as const,
                  title: 'تحكّم يدوي',
                  sub: 'من 0% إلى 60% (يشمل 0 و 5)',
                  activeCls: 'bg-purple-600/25 border-purple-300 text-purple-100',
                },
              ]
            ).map((m) => {
              const active = policy.mode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => handleSelectMode(m.id)}
                  className={`rounded-xl p-3 text-right border transition-all cursor-pointer ${
                    active
                      ? m.activeCls
                      : 'bg-black/35 border-white/10 text-white/80 hover:border-white/25'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-extrabold">{m.title}</span>
                    {m.id === 'manual' ? (
                      <SlidersHorizontal className="w-3.5 h-3.5 opacity-80" />
                    ) : active ? (
                      <CheckCircle2 className="w-3.5 h-3.5" />
                    ) : null}
                  </div>
                  <p className="text-[10px] opacity-75 mt-1">{m.sub}</p>
                </button>
              );
            })}
          </div>

          {/* App Profit Margin (0%-60%) + Strict Pool Guard + Seed Reserve */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-3.5">
            <div className="rounded-xl bg-black/40 border border-white/10 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="lucky-profit-input" className="text-xs font-extrabold text-white">
                  نسبة ربح التطبيق (0% - 60%)
                </label>
                <div className="flex items-center gap-1">
                  <input
                    id="lucky-profit-input"
                    type="number"
                    min={LUCKY_MIN_APP_PROFIT}
                    max={LUCKY_MAX_APP_PROFIT}
                    step={1}
                    value={Math.round(100 - policy.targetRtpPercent)}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (Number.isFinite(val)) {
                        const clampedProfit = Math.max(
                          LUCKY_MIN_APP_PROFIT,
                          Math.min(LUCKY_MAX_APP_PROFIT, val),
                        );
                        setPolicy((prev) => ({
                          ...prev,
                          mode: 'manual',
                          targetRtpPercent: 100 - clampedProfit,
                        }));
                      }
                    }}
                    className="w-16 h-8 rounded-lg bg-[#0F0518] border border-[#FFD700]/45 px-2 text-center text-xs font-extrabold text-[#FFE066] tabular-nums focus:outline-none focus:border-[#FFD700]"
                  />
                  <span className="text-xs font-extrabold text-[#FFE066]">%</span>
                </div>
              </div>
              <input
                type="range"
                min={LUCKY_MIN_APP_PROFIT}
                max={LUCKY_MAX_APP_PROFIT}
                step={1}
                value={Math.max(
                  LUCKY_MIN_APP_PROFIT,
                  Math.min(LUCKY_MAX_APP_PROFIT, Math.round(100 - policy.targetRtpPercent)),
                )}
                onChange={(e) =>
                  setPolicy((prev) => ({
                    ...prev,
                    mode: 'manual',
                    targetRtpPercent: 100 - Number(e.target.value),
                  }))
                }
                className="w-full accent-[#FFD700] cursor-pointer"
              />
              <div className="flex items-center justify-between text-[10px] text-white/50 tabular-nums">
                <span>0% (عائد 100%)</span>
                <span>30%</span>
                <span>60% (عائد 40%)</span>
              </div>
            </div>

            <div className="rounded-xl bg-black/40 border border-white/10 p-3.5 flex flex-col justify-between gap-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-extrabold text-white flex items-center gap-1.5">
                    <ShieldCheck className="w-3.5 h-3.5 text-emerald-300" />
                    حماية الخزينة الصارمة
                  </p>
                  <p className="text-[10px] text-white/60 mt-1 leading-relaxed">
                    عند التفعيل، لن يُدفع أي مضاعف يتجاوز ميزانية العائد المحددة في الدورة الحالية (يُخفَّض أو يُمنع تلقائياً).
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    setPolicy((prev) => ({
                      ...prev,
                      mode: 'manual',
                      strictPoolGuard: !prev.strictPoolGuard,
                    }))
                  }
                  className={`h-8 px-3 rounded-full text-[11px] font-extrabold border cursor-pointer shrink-0 transition-colors ${
                    policy.strictPoolGuard
                      ? 'bg-emerald-600/25 border-emerald-400/50 text-emerald-200'
                      : 'bg-white/10 border-white/20 text-white/60'
                  }`}
                >
                  {policy.strictPoolGuard ? 'مفعّلة' : 'متوقفة'}
                </button>
              </div>
              <p className="text-[10px] text-amber-200/75 tabular-nums">
                مرات الحماية التلقائية هذه الدورة: {poolStats.cappedWinsCount.toLocaleString('en-US')}
              </p>
            </div>

            <div className="rounded-xl bg-black/40 border border-white/10 p-3.5 flex flex-col justify-between gap-2.5">
              <div className="space-y-1.5">
                <label htmlFor="lucky-seed-input" className="text-xs font-extrabold text-white block">
                  رصيد بداية الخزينة (اختياري)
                </label>
                <div className="relative">
                  <input
                    id="lucky-seed-input"
                    type="number"
                    min={0}
                    max={100000000}
                    value={poolSeedDraft}
                    onChange={(e) => {
                      setPoolSeedDraft(e.target.value);
                      const v = Math.floor(Number(e.target.value));
                      if (Number.isFinite(v) && v >= 0 && v <= 100_000_000) {
                        setPolicy((prev) => ({ ...prev, mode: 'manual', poolSeedCoins: v }));
                      }
                    }}
                    className="w-full h-9 rounded-lg bg-[#0F0518] border border-white/15 focus:border-[#FFD700] px-3 pl-12 text-xs font-bold text-[#FFE066] tabular-nums focus:outline-none"
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] text-white/50 pointer-events-none">
                    كونز
                  </span>
                </div>
              </div>
              <p className="text-[10px] text-white/55 tabular-nums">
                المتاح حالياً للجوائز:{' '}
                <span className="text-[#FFE066] font-bold">
                  {poolStats.availablePoolCoins.toLocaleString('en-US')} كونز
                </span>
              </p>
            </div>
          </div>

          {/* Cycle Reset Control (No window.confirm!) */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10 text-[11px] text-white/60">
            <span className="tabular-nums">
              العائد النظري من نسبة الفوز وحدها (بدون الحماية):{' '}
              <strong className="text-amber-200">{theoreticalRtp.toFixed(1)}%</strong>
              {' · '}
              الحد المعتمد حالياً:{' '}
              <strong className="text-[#FFE066]">{policy.targetRtpPercent}%</strong>
            </span>

            {!confirmResetPool ? (
              <button
                type="button"
                onClick={() => setConfirmResetPool(true)}
                className="h-8 px-3 rounded-full bg-white/10 hover:bg-white/15 border border-white/15 text-[11px] font-bold text-white/85 flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                <span>تصفير عدّاد الدورة</span>
              </button>
            ) : (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={resettingPool}
                  onClick={() => void handleResetPoolCycle()}
                  className="h-8 px-3 rounded-full bg-rose-600/35 hover:bg-rose-600/50 border border-rose-400/55 text-[11px] font-extrabold text-rose-100 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {resettingPool && <Loader2 className="w-3 h-3 animate-spin" />}
                  <span>تأكيد تصفير الخزينة</span>
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmResetPool(false)}
                  className="h-8 px-3 rounded-full bg-white/10 text-[11px] font-bold text-white/75 cursor-pointer"
                >
                  إلغاء
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Enable/Disable + Win Rate */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="rounded-2xl bg-black/35 border border-white/10 p-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-sm font-extrabold text-white">حالة نظام هدايا الحظ</p>
              <p className="text-xs text-white/60 mt-0.5">
                {enabled
                  ? 'مفعّل — يمكن للمستخدمين الإرسال داخل الغرف الصوتية'
                  : 'متوقف مؤقتاً — لن تُنفّذ أي سحوبات جديدة'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setEnabled((prev) => !prev)}
              className={`h-10 px-4 rounded-full text-xs font-extrabold flex items-center gap-1.5 border cursor-pointer shrink-0 transition-colors ${
                enabled
                  ? 'bg-emerald-600/25 border-emerald-400/50 text-emerald-200 hover:bg-emerald-600/35'
                  : 'bg-rose-600/25 border-rose-400/50 text-rose-200 hover:bg-rose-600/35'
              }`}
            >
              <Power className="w-3.5 h-3.5" />
              <span>{enabled ? 'مفعّل' : 'متوقف'}</span>
            </button>
          </div>

          <div className="rounded-2xl bg-black/35 border border-white/10 p-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <label
                htmlFor="lucky-win-rate-input"
                className="text-sm font-extrabold text-white"
              >
                نسبة تكرار الفوز (0% - 60%)
              </label>
              <div className="flex items-center gap-1.5">
                <input
                  id="lucky-win-rate-input"
                  type="number"
                  min={LUCKY_MIN_WIN_RATE}
                  max={LUCKY_MAX_WIN_RATE}
                  step={0.5}
                  value={winRatePercent}
                  onChange={(e) => {
                    const val = Number(e.target.value);
                    if (Number.isFinite(val)) {
                      setWinRatePercent(
                        Math.max(LUCKY_MIN_WIN_RATE, Math.min(LUCKY_MAX_WIN_RATE, val)),
                      );
                      setPolicy((prev) => ({ ...prev, mode: 'manual' }));
                    }
                  }}
                  className="w-20 h-9 rounded-xl bg-[#0F0518] border border-[#FFD700]/45 px-2.5 text-center text-sm font-extrabold text-[#FFE066] tabular-nums focus:outline-none focus:border-[#FFD700]"
                />
                <span className="text-sm font-extrabold text-[#FFE066]">%</span>
              </div>
            </div>
            <input
              type="range"
              min={LUCKY_MIN_WIN_RATE}
              max={LUCKY_MAX_WIN_RATE}
              step={1}
              value={Math.max(
                LUCKY_MIN_WIN_RATE,
                Math.min(LUCKY_MAX_WIN_RATE, Math.round(winRatePercent)),
              )}
              onChange={(e) => {
                setWinRatePercent(Number(e.target.value));
                setPolicy((prev) => ({ ...prev, mode: 'manual' }));
              }}
              className="w-full accent-[#FFD700] cursor-pointer"
            />
            <div className="flex items-center justify-between text-[10px] text-white/50 tabular-nums">
              <span>0% (لا فوز)</span>
              <span>30%</span>
              <span>60% (الأقصى)</span>
            </div>
          </div>
        </div>

        {/* 8 Editable Gift Prices */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-extrabold text-[#FFE066]">
              أسعار هدايا الحظ الـ 8 (بالكونز)
            </h3>
            <span className="text-[11px] text-white/55">
              يُطبَّق السعر المعتمد من الخادم تلقائياً عند كل سحب
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            {LUCKY_GIFTS_CATALOG.map((item) => (
              <div
                key={item.id}
                className="rounded-2xl bg-black/35 border border-white/10 hover:border-[#FFD700]/35 p-3.5 flex flex-col gap-3 transition-colors"
              >
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-[#1F0B30]/80 border border-white/10 flex items-center justify-center shrink-0">
                    <LuckyGiftArtwork
                      giftId={item.id}
                      className="w-10 h-10"
                      alt={item.nameAr}
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-extrabold text-white truncate">
                      {item.nameAr}
                    </p>
                    <p className="text-[10px] text-white/50 tabular-nums">
                      الافتراضي: {item.defaultPrice.toLocaleString('en-US')}
                    </p>
                  </div>
                </div>
                <div>
                  <label htmlFor={`lucky-price-${item.id}`} className="sr-only">
                    سعر {item.nameAr}
                  </label>
                  <div className="relative">
                    <input
                      id={`lucky-price-${item.id}`}
                      type="number"
                      min={1}
                      max={10000000}
                      value={priceDrafts[item.id] ?? String(prices[item.id])}
                      onChange={(e) => handlePriceInputChange(item.id, e.target.value)}
                      className="w-full h-9 rounded-xl bg-[#0F0518] border border-white/15 focus:border-[#FFD700] px-3 pl-12 text-sm font-bold text-[#FFE066] tabular-nums focus:outline-none"
                    />
                    <span className="absolute left-3 top-1/2 -translate-y-1/2 text-[10px] font-bold text-white/50 pointer-events-none">
                      كونز
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Save Button */}
        <div className="flex items-center justify-end gap-3 pt-1">
          <button
            type="submit"
            disabled={saving}
            className="h-11 px-6 rounded-full bg-gradient-to-l from-[#FFD700] to-[#D97706] text-[#1A0826] text-sm font-extrabold flex items-center gap-2 cursor-pointer disabled:opacity-60 hover:brightness-110 transition-all"
          >
            {saving ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Save className="w-4 h-4" />
            )}
            <span>{saving ? 'جارٍ الحفظ...' : 'حفظ السياسة والإعدادات وتطبيقها فوراً'}</span>
          </button>
        </div>
      </form>

      {/* Real Draws History Table */}
      <div className="rounded-2xl bg-[#160820] border border-white/10 p-5 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h3 className="text-sm font-extrabold text-white">
            سجل السحوبات الحقيقي ({draws.length})
          </h3>
          <span className="text-[11px] text-white/55">
            أحدث السحوبات الفعلية — بدون أي بيانات تجريبية
          </span>
        </div>

        {loading ? (
          <div className="py-12 flex items-center justify-center gap-2 text-xs text-white/60">
            <Loader2 className="w-4 h-4 animate-spin text-[#FFE066]" />
            <span>جارٍ تحميل السجل...</span>
          </div>
        ) : draws.length === 0 ? (
          <div className="rounded-2xl bg-black/25 border border-white/10 py-12 text-center text-xs text-white/55">
            لا توجد سحوبات مسجلة حتى الآن. سيظهر كل سحب حقيقي هنا فور تنفيذه.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs min-w-[640px]">
              <thead>
                <tr className="border-b border-white/10 text-white/55">
                  <th className="py-2.5 px-2 font-bold">المرسل</th>
                  <th className="py-2.5 px-2 font-bold">الهدية</th>
                  <th className="py-2.5 px-2 font-bold">المستلمون</th>
                  <th className="py-2.5 px-2 font-bold">التكلفة</th>
                  <th className="py-2.5 px-2 font-bold">النسبة</th>
                  <th className="py-2.5 px-2 font-bold">النتيجة</th>
                  <th className="py-2.5 px-2 font-bold">الجائزة</th>
                  <th className="py-2.5 px-2 font-bold">الوقت</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-white/5">
                {draws.map((d) => (
                  <tr key={d.drawId} className="hover:bg-white/[0.03]">
                    <td className="py-2.5 px-2 font-bold text-white whitespace-nowrap">
                      {d.senderName}
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <LuckyGiftArtwork
                          giftId={d.giftId}
                          className="w-5 h-5"
                          alt={d.giftName}
                        />
                        <span className="text-white/90">{d.giftName}</span>
                        {d.quantity > 1 && (
                          <span className="text-amber-300 font-bold tabular-nums">
                            ×{d.quantity}
                          </span>
                        )}
                      </div>
                    </td>
                    <td className="py-2.5 px-2 text-white/75 max-w-[160px] truncate">
                      {d.recipients.map((r) => `${r.name} (#${r.seatNum})`).join('، ')}
                    </td>
                    <td className="py-2.5 px-2 tabular-nums text-amber-200 font-bold whitespace-nowrap">
                      {d.totalCost.toLocaleString('en-US')}
                    </td>
                    <td className="py-2.5 px-2 tabular-nums text-white/65 whitespace-nowrap">
                      {d.winRateUsed}%
                    </td>
                    <td className="py-2.5 px-2 whitespace-nowrap">
                      {d.isWin ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 font-bold text-[10px] tabular-nums">
                          <CheckCircle2 className="w-3 h-3" />
                          فوز ×{d.multiplier}
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-white/10 text-white/60 font-bold text-[10px]">
                          <XCircle className="w-3 h-3" />
                          لا فوز
                        </span>
                      )}
                    </td>
                    <td
                      className={`py-2.5 px-2 tabular-nums font-extrabold whitespace-nowrap ${
                        d.isWin ? 'text-emerald-300' : 'text-white/40'
                      }`}
                    >
                      {d.isWin ? `+${d.prizeCoins.toLocaleString('en-US')}` : '0'}
                    </td>
                    <td
                      className="py-2.5 px-2 tabular-nums text-white/50 text-[11px] whitespace-nowrap"
                      dir="ltr"
                    >
                      {new Date(d.createdAt).toLocaleString('en-GB', {
                        hour12: false,
                        month: '2-digit',
                        day: '2-digit',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
