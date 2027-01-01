import React, { useEffect, useState } from 'react';
import { CalendarClock, Crown, Eye, EyeOff, Power, Save } from 'lucide-react';
import type { User } from 'firebase/auth';
import {
  computeMonthEndBonusWindow,
  createDefaultMonthEndBonusConfig,
  createDefaultVipMonthEndBonusConfig,
  saveMonthEndBonusConfig,
  saveVipMonthEndBonusConfig,
  subscribeMonthEndBonusConfig,
  subscribeVipMonthEndBonusConfig,
  type MonthEndBonusConfig,
  type VipMonthEndBonusConfig,
} from '../lib/pricingConfig';
import { MonthEndRechargePromoCard } from './MonthEndRechargePromoCard';
import { VipMonthEndPromoCard } from './VipMonthEndPromoCard';

interface OwnerBonusControlTabProps {
  firebaseUser: User | null;
  isVerifiedOwner: boolean;
  onToast: (msg: string) => void;
}

type BonusSelection = 'recharge' | 'vip';

export const OwnerBonusControlTab: React.FC<OwnerBonusControlTabProps> = ({
  firebaseUser,
  isVerifiedOwner,
  onToast,
}) => {
  const [selected, setSelected] = useState<BonusSelection>('recharge');
  const [rechargeCfg, setRechargeCfg] = useState<MonthEndBonusConfig>(() =>
    createDefaultMonthEndBonusConfig(),
  );
  const [vipCfg, setVipCfg] = useState<VipMonthEndBonusConfig>(() =>
    createDefaultVipMonthEndBonusConfig(),
  );
  const [busyKey, setBusyKey] = useState<string | null>(null);

  useEffect(() => {
    const unsubC = subscribeMonthEndBonusConfig(setRechargeCfg);
    const unsubV = subscribeVipMonthEndBonusConfig(setVipCfg);
    return () => {
      unsubC();
      unsubV();
    };
  }, []);

  if (!isVerifiedOwner) {
    return (
      <div className="rounded-3xl bg-[#160820] border border-rose-400/35 p-8 text-center text-sm text-rose-200">
        وحدة تحكم البونص متاحة حصرياً لحساب المالك الرسمي.
      </div>
    );
  }

  const rechargeWin = computeMonthEndBonusWindow(rechargeCfg);
  const vipWin = computeMonthEndBonusWindow(vipCfg);

  const handleInstantToggleRecharge = async () => {
    if (!firebaseUser || busyKey) return;
    const nextOverride = !rechargeCfg.overrideActive;
    const nextCfg: MonthEndBonusConfig = {
      ...rechargeCfg,
      enabled: nextOverride ? true : rechargeCfg.enabled,
      overrideActive: nextOverride,
    };
    setBusyKey('toggle-recharge');
    try {
      await saveMonthEndBonusConfig(firebaseUser.uid, nextCfg);
      setRechargeCfg(nextCfg);
      onToast(
        nextOverride
          ? `تم تفعيل بونص الشحن (${nextCfg.bonusPercent}%) الآن — ظاهر للجميع فوراً.`
          : 'تم إيقاف التفعيل الفوري لبونص الشحن — سيظهر تلقائياً في آخر أيام الشهر فقط.',
      );
    } catch (err) {
      console.error('instant toggle recharge bonus error:', err);
      onToast('تعذر تحديث حالة بونص الشحن — تحقق من صلاحية المالك.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleInstantToggleVip = async () => {
    if (!firebaseUser || busyKey) return;
    const nextOverride = !vipCfg.overrideActive;
    const nextCfg: VipMonthEndBonusConfig = {
      ...vipCfg,
      enabled: nextOverride ? true : vipCfg.enabled,
      overrideActive: nextOverride,
    };
    setBusyKey('toggle-vip');
    try {
      await saveVipMonthEndBonusConfig(firebaseUser.uid, nextCfg);
      setVipCfg(nextCfg);
      onToast(
        nextOverride
          ? `تم تفعيل بونص VIP (${nextCfg.bonusPercent}%) الآن — ظاهر للجميع فوراً.`
          : 'تم إيقاف التفعيل الفوري لبونص VIP — سيظهر تلقائياً في آخر أيام الشهر فقط.',
      );
    } catch (err) {
      console.error('instant toggle vip bonus error:', err);
      onToast('تعذر تحديث حالة بونص VIP — تحقق من صلاحية المالك.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveRecharge = async () => {
    if (!firebaseUser || busyKey) return;
    setBusyKey('save-recharge');
    try {
      await saveMonthEndBonusConfig(firebaseUser.uid, rechargeCfg);
      onToast('تم حفظ إعدادات بونص الشحن وتحديثها للجميع في Firebase.');
    } catch (err) {
      console.error('saveMonthEndBonusConfig error:', err);
      onToast('تعذر حفظ إعدادات بونص الشحن.');
    } finally {
      setBusyKey(null);
    }
  };

  const handleSaveVip = async () => {
    if (!firebaseUser || busyKey) return;
    setBusyKey('save-vip');
    try {
      await saveVipMonthEndBonusConfig(firebaseUser.uid, vipCfg);
      onToast('تم حفظ إعدادات بونص VIP وتحديثها للجميع في Firebase.');
    } catch (err) {
      console.error('saveVipMonthEndBonusConfig error:', err);
      onToast('تعذر حفظ إعدادات بونص VIP.');
    } finally {
      setBusyKey(null);
    }
  };

  const statusText = (cfg: MonthEndBonusConfig, win: ReturnType<typeof computeMonthEndBonusWindow>) => {
    if (!cfg.enabled) return { label: 'معطّل بالكامل', tone: 'text-rose-300 bg-rose-500/15 border-rose-400/30', icon: EyeOff };
    if (cfg.overrideActive) return { label: 'ظاهر ومفعّل الآن للجميع (تفعيل يدوي)', tone: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/35', icon: Eye };
    if (win.isWithinCalendarWindow) return { label: 'ظاهر ومفعّل الآن للجميع (فترة آخر الشهر)', tone: 'text-emerald-300 bg-emerald-500/15 border-emerald-400/35', icon: Eye };
    return {
      label: `مخفي عن المستخدمين (يظهر تلقائياً أيام ${win.startDay}–${win.daysInMonth})`,
      tone: 'text-amber-200 bg-amber-500/15 border-amber-400/30',
      icon: EyeOff,
    };
  };

  const rStatus = statusText(rechargeCfg, rechargeWin);
  const vStatus = statusText(vipCfg, vipWin);
  const RIcon = rStatus.icon;
  const VIcon = vStatus.icon;

  return (
    <div className="space-y-5">
      {/* Unit Header */}
      <div className="rounded-2xl bg-[#160820] border border-[#FFD700]/25 px-4 py-3.5 text-right">
        <h2 className="text-sm sm:text-base font-extrabold text-[#FFE066]">
          وحدة تحكم البونص (إظهار وتفعيل فوري للجميع)
        </h2>
        <p className="text-xs text-white/65 mt-1 leading-relaxed">
          لا تظهر البطاقات للمستخدمين خارج فترة آخر الشهر المحددة، إلا إذا قمت بتفعيلها يدوياً من هنا — وبمجرد التفعيل تظهر وتُطبّق فوراً عند الجميع.
        </p>
      </div>

      {/* Live Quick-Control Cards Side by Side */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        {/* Coin Recharge Bonus Quick Card */}
        <div
          className={`rounded-2xl p-4 border transition-colors space-y-3 ${
            selected === 'recharge'
              ? 'bg-[#211208] border-[#F59E0B]/70'
              : 'bg-[#160820] border-white/10'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <CalendarClock className="w-5 h-5 text-[#FBBF24] shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-white truncate">بونص الشحن ({rechargeCfg.bonusPercent}%)</p>
                <p className="text-[11px] text-white/55 tabular-nums">
                  تلقائي آخر {rechargeWin.durationDays} أيام ({rechargeWin.startDay}–{rechargeWin.daysInMonth})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelected('recharge')}
              className={`px-2.5 h-7 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                selected === 'recharge'
                  ? 'bg-[#F59E0B] text-[#1A0826]'
                  : 'bg-white/10 text-white/75 hover:text-white'
              }`}
            >
              تعديل
            </button>
          </div>

          <div className={`rounded-xl border px-3 py-2 text-[11px] font-bold flex items-center gap-1.5 ${rStatus.tone}`}>
            <RIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{rStatus.label}</span>
          </div>

          <button
            type="button"
            disabled={busyKey === 'toggle-recharge'}
            onClick={handleInstantToggleRecharge}
            className={`w-full h-11 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 ${
              rechargeCfg.overrideActive
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-gradient-to-l from-[#FFD700] to-[#EA580C] text-[#1A0826] hover:brightness-105'
            }`}
          >
            <Power className="w-4 h-4" />
            <span>
              {busyKey === 'toggle-recharge'
                ? 'جارٍ التحديث...'
                : rechargeCfg.overrideActive
                  ? 'مفعّل الآن للجميع — إيقاف التفعيل الفوري'
                  : 'تفعيل وإظهار بونص الشحن الآن للجميع'}
            </span>
          </button>
        </div>

        {/* VIP Points Bonus Quick Card */}
        <div
          className={`rounded-2xl p-4 border transition-colors space-y-3 ${
            selected === 'vip'
              ? 'bg-[#1D0F33] border-purple-400/75'
              : 'bg-[#160820] border-white/10'
          }`}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <Crown className="w-5 h-5 text-purple-300 shrink-0" />
              <div className="min-w-0">
                <p className="text-sm font-extrabold text-white truncate">بونص الفيبي VIP ({vipCfg.bonusPercent}%)</p>
                <p className="text-[11px] text-white/55 tabular-nums">
                  تلقائي آخر {vipWin.durationDays} أيام ({vipWin.startDay}–{vipWin.daysInMonth})
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setSelected('vip')}
              className={`px-2.5 h-7 rounded-lg text-[10px] font-bold cursor-pointer shrink-0 ${
                selected === 'vip'
                  ? 'bg-purple-500 text-white'
                  : 'bg-white/10 text-white/75 hover:text-white'
              }`}
            >
              تعديل
            </button>
          </div>

          <div className={`rounded-xl border px-3 py-2 text-[11px] font-bold flex items-center gap-1.5 ${vStatus.tone}`}>
            <VIcon className="w-3.5 h-3.5 shrink-0" />
            <span className="truncate">{vStatus.label}</span>
          </div>

          <button
            type="button"
            disabled={busyKey === 'toggle-vip'}
            onClick={handleInstantToggleVip}
            className={`w-full h-11 rounded-xl text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer transition-all disabled:opacity-50 ${
              vipCfg.overrideActive
                ? 'bg-emerald-600 hover:bg-emerald-500 text-white'
                : 'bg-gradient-to-l from-[#7C3AED] to-[#A855F7] text-white hover:brightness-105'
            }`}
          >
            <Power className="w-4 h-4" />
            <span>
              {busyKey === 'toggle-vip'
                ? 'جارٍ التحديث...'
                : vipCfg.overrideActive
                  ? 'مفعّل الآن للجميع — إيقاف التفعيل الفوري'
                  : 'تفعيل وإظهار بونص VIP الآن للجميع'}
            </span>
          </button>
        </div>
      </div>

      {/* Selector Switch */}
      <div className="grid grid-cols-2 gap-2 p-1 rounded-2xl bg-[#160820] border border-white/10">
        <button
          type="button"
          onClick={() => setSelected('recharge')}
          className={`h-11 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            selected === 'recharge'
              ? 'bg-gradient-to-l from-[#FFD700] to-[#D97706] text-[#1A0826]'
              : 'text-white/75 hover:text-white'
          }`}
        >
          <CalendarClock className="w-4 h-4" />
          <span>إعدادات بونص الشحن</span>
        </button>
        <button
          type="button"
          onClick={() => setSelected('vip')}
          className={`h-11 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
            selected === 'vip'
              ? 'bg-gradient-to-l from-[#7C3AED] to-[#A855F7] text-white'
              : 'text-white/75 hover:text-white'
          }`}
        >
          <Crown className="w-4 h-4" />
          <span>إعدادات بونص الفيبي (VIP)</span>
        </button>
      </div>

      {/* Selected Bonus Detailed Settings + Live Preview */}
      {selected === 'recharge' ? (
        <div className="space-y-5">
          <section className="rounded-2xl bg-[#160820] border border-amber-400/25 p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-[#FFE066]">
              تفاصيل بونص الشحن (الكوينز)
            </h3>

            <label className="flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/10 px-4 py-3 cursor-pointer">
              <span className="text-xs font-bold text-white">السماح بالظهور التلقائي في آخر أيام الشهر</span>
              <input
                type="checkbox"
                checked={rechargeCfg.enabled}
                onChange={(e) =>
                  setRechargeCfg((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="w-5 h-5 accent-[#FFD700]"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="block text-xs font-bold text-white/75">نسبة البونص الإضافي (%)</span>
                <input
                  type="number"
                  min={0}
                  max={60}
                  value={rechargeCfg.bonusPercent}
                  onChange={(e) => {
                    const pct = Math.max(0, Math.min(60, Math.round(Number(e.target.value) || 0)));
                    setRechargeCfg((prev) => ({
                      ...prev,
                      bonusPercent: pct,
                      title: `عرض ${pct}% عملات إضافية عند الشحن`,
                    }));
                  }}
                  className="w-full h-11 rounded-xl bg-black/45 border border-white/15 px-3 text-sm font-extrabold text-[#FFE066] tabular-nums focus:outline-none focus:border-[#FFD700]"
                  dir="ltr"
                />
              </label>

              <label className="space-y-1.5">
                <span className="block text-xs font-bold text-white/75">عدد الأيام في نهاية الشهر</span>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={rechargeCfg.durationDays}
                  onChange={(e) =>
                    setRechargeCfg((prev) => ({
                      ...prev,
                      durationDays: Math.max(1, Math.min(15, Math.round(Number(e.target.value) || 4))),
                    }))
                  }
                  className="w-full h-11 rounded-xl bg-black/45 border border-white/15 px-3 text-sm font-extrabold text-cyan-300 tabular-nums focus:outline-none focus:border-[#FFD700]"
                  dir="ltr"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="block text-xs font-bold text-white/75">عنوان البطاقة</span>
              <input
                type="text"
                maxLength={120}
                value={rechargeCfg.title}
                onChange={(e) => setRechargeCfg((prev) => ({ ...prev, title: e.target.value }))}
                className="w-full h-11 rounded-xl bg-black/45 border border-white/15 px-3 text-sm text-white focus:outline-none focus:border-[#FFD700]"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="block text-xs font-bold text-white/75">نص القواعد</span>
              <textarea
                rows={3}
                maxLength={600}
                value={rechargeCfg.rulesText}
                onChange={(e) => setRechargeCfg((prev) => ({ ...prev, rulesText: e.target.value }))}
                className="w-full rounded-xl bg-black/45 border border-white/15 p-3 text-xs text-white leading-relaxed focus:outline-none focus:border-[#FFD700]"
              />
            </label>

            <button
              type="button"
              disabled={busyKey === 'save-recharge'}
              onClick={handleSaveRecharge}
              className="w-full h-12 rounded-2xl bg-gradient-to-l from-[#FFD700] to-[#D97706] text-[#1A0826] text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{busyKey === 'save-recharge' ? 'جارٍ الحفظ...' : 'حفظ إعدادات بونص الشحن'}</span>
            </button>
          </section>

          <div className="space-y-2">
            <p className="text-xs font-bold text-white/60">معاينة بطاقة بونص الشحن:</p>
            <MonthEndRechargePromoCard
              config={rechargeCfg}
              earnedBonusCoins={0}
              variant="dark"
              forcePreview
            />
          </div>
        </div>
      ) : (
        <div className="space-y-5">
          <section className="rounded-2xl bg-[#160820] border border-purple-400/25 p-4 sm:p-5 space-y-4">
            <h3 className="text-sm font-extrabold text-purple-200">
              تفاصيل بونص الفيبي (VIP)
            </h3>

            <label className="flex items-center justify-between gap-3 rounded-xl bg-black/35 border border-white/10 px-4 py-3 cursor-pointer">
              <span className="text-xs font-bold text-white">السماح بالظهور التلقائي في آخر أيام الشهر</span>
              <input
                type="checkbox"
                checked={vipCfg.enabled}
                onChange={(e) =>
                  setVipCfg((prev) => ({ ...prev, enabled: e.target.checked }))
                }
                className="w-5 h-5 accent-purple-500"
              />
            </label>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="space-y-1.5">
                <span className="block text-xs font-bold text-white/75">نسبة نقاط VIP الإضافية (%)</span>
                <input
                  type="number"
                  min={0}
                  max={200}
                  value={vipCfg.bonusPercent}
                  onChange={(e) => {
                    const pct = Math.max(0, Math.min(200, Math.round(Number(e.target.value) || 0)));
                    setVipCfg((prev) => ({
                      ...prev,
                      bonusPercent: pct,
                      title: `عرض ${pct}% نقاط VIP إضافية عند الشحن`,
                    }));
                  }}
                  className="w-full h-11 rounded-xl bg-black/45 border border-white/15 px-3 text-sm font-extrabold text-purple-200 tabular-nums focus:outline-none focus:border-purple-400"
                  dir="ltr"
                />
              </label>

              <label className="space-y-1.5">
                <span className="block text-xs font-bold text-white/75">عدد الأيام في نهاية الشهر</span>
                <input
                  type="number"
                  min={1}
                  max={15}
                  value={vipCfg.durationDays}
                  onChange={(e) =>
                    setVipCfg((prev) => ({
                      ...prev,
                      durationDays: Math.max(1, Math.min(15, Math.round(Number(e.target.value) || 3))),
                    }))
                  }
                  className="w-full h-11 rounded-xl bg-black/45 border border-white/15 px-3 text-sm font-extrabold text-cyan-300 tabular-nums focus:outline-none focus:border-purple-400"
                  dir="ltr"
                />
              </label>
            </div>

            <label className="block space-y-1.5">
              <span className="block text-xs font-bold text-white/75">عنوان بطاقة VIP</span>
              <input
                type="text"
                maxLength={120}
                value={vipCfg.title}
                onChange={(e) => setVipCfg((prev) => ({ ...prev, title: e.target.value }))}
                className="w-full h-11 rounded-xl bg-black/45 border border-white/15 px-3 text-sm text-white focus:outline-none focus:border-purple-400"
              />
            </label>

            <label className="block space-y-1.5">
              <span className="block text-xs font-bold text-white/75">نص قواعد بونص VIP</span>
              <textarea
                rows={3}
                maxLength={600}
                value={vipCfg.rulesText}
                onChange={(e) => setVipCfg((prev) => ({ ...prev, rulesText: e.target.value }))}
                className="w-full rounded-xl bg-black/45 border border-white/15 p-3 text-xs text-white leading-relaxed focus:outline-none focus:border-purple-400"
              />
            </label>

            <button
              type="button"
              disabled={busyKey === 'save-vip'}
              onClick={handleSaveVip}
              className="w-full h-12 rounded-2xl bg-gradient-to-l from-[#7C3AED] to-[#A855F7] text-white text-sm font-extrabold flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Save className="w-4 h-4" />
              <span>{busyKey === 'save-vip' ? 'جارٍ الحفظ...' : 'حفظ إعدادات بونص VIP'}</span>
            </button>
          </section>

          <div className="space-y-2">
            <p className="text-xs font-bold text-white/60">معاينة بطاقة بونص VIP:</p>
            <VipMonthEndPromoCard
              config={vipCfg}
              earnedBonusVipPoints={0}
              variant="dark"
              forcePreview
            />
          </div>
        </div>
      )}
    </div>
  );
};
