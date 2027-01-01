import React, { useEffect, useState } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import {
  computeMonthEndBonusWindow,
  type MonthEndBonusConfig,
} from '../lib/pricingConfig';

interface MonthEndRechargePromoCardProps {
  config: MonthEndBonusConfig;
  earnedBonusCoins?: number;
  variant?: 'dark' | 'light';
  onAction?: () => void;
  actionLabel?: string;
  forcePreview?: boolean;
}

const GoldenCouponSVG: React.FC<{ className?: string }> = ({ className = 'w-14 h-12' }) => (
  <svg viewBox="0 0 88 72" className={className} fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="couponBack" x1="12" y1="8" x2="72" y2="54" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFEFA8" />
        <stop offset="100%" stopColor="#E6B647" />
      </linearGradient>
      <linearGradient id="couponFront" x1="8" y1="18" x2="80" y2="62" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFF6C9" />
        <stop offset="55%" stopColor="#F5D77A" />
        <stop offset="100%" stopColor="#E4B23D" />
      </linearGradient>
      <radialGradient id="couponCoin" cx="35%" cy="30%" r="70%">
        <stop offset="0%" stopColor="#FFF8C4" />
        <stop offset="55%" stopColor="#FFC72C" />
        <stop offset="100%" stopColor="#D68E00" />
      </radialGradient>
    </defs>
    {/* Back rotated coupon card */}
    <rect
      x="14"
      y="8"
      width="62"
      height="42"
      rx="9"
      transform="rotate(-8 14 8)"
      fill="url(#couponBack)"
      opacity="0.72"
    />
    {/* Front coupon card */}
    <rect
      x="10"
      y="20"
      width="68"
      height="42"
      rx="9"
      fill="url(#couponFront)"
      stroke="#FFFFFF"
      strokeWidth="1.5"
    />
    {/* Inner dashed border line */}
    <rect
      x="14"
      y="24"
      width="60"
      height="34"
      rx="6"
      stroke="#FFFDF0"
      strokeWidth="1.2"
      strokeDasharray="3 2.5"
      opacity="0.85"
    />
    {/* Gold coin with star */}
    <circle cx="31" cy="41" r="12" fill="url(#couponCoin)" stroke="#FFF3B0" strokeWidth="1.6" />
    <path
      d="M31 33.8 L33.2 38.2 L38 38.9 L34.5 42.3 L35.3 47 L31 44.8 L26.7 47 L27.5 42.3 L24 38.9 L28.8 38.2 Z"
      fill="#FFF9CE"
    />
    {/* Double up arrows */}
    <path
      d="M52 38 L58 32.5 L64 38"
      stroke="#B46E00"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M52 47.5 L58 42 L64 47.5"
      stroke="#B46E00"
      strokeWidth="3.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Soft white glints */}
    <circle cx="48" cy="28" r="1.6" fill="#FFFFFF" opacity="0.9" />
    <circle cx="67" cy="31" r="1.2" fill="#FFFFFF" opacity="0.85" />
  </svg>
);

const MiniGoldCoinSVG: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="10.5" fill="#FACC15" stroke="#FEF08A" strokeWidth="1.4" />
    <circle cx="12" cy="12" r="7.6" fill="#F59E0B" />
    <path
      d="M12 7.4 L13.4 10.2 L16.5 10.6 L14.2 12.8 L14.8 15.9 L12 14.4 L9.2 15.9 L9.8 12.8 L7.5 10.6 L10.6 10.2 Z"
      fill="#FEF9C3"
    />
  </svg>
);

export const MonthEndRechargePromoCard: React.FC<MonthEndRechargePromoCardProps> = ({
  config,
  earnedBonusCoins = 0,
  variant = 'dark',
  onAction,
  actionLabel = 'شحن الآن',
  forcePreview = false,
}) => {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [showRules, setShowRules] = useState(false);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const win = computeMonthEndBonusWindow(config, nowMs);
  if (!forcePreview && !win.isActiveNow) return null;
  const titleText =
    config.title?.trim() || `عرض ${config.bonusPercent}% عملات إضافية عند الشحن`;
  const headingClass = variant === 'light' ? 'text-[#0E2F26]' : 'text-white';
  const subHeadingClass = variant === 'light' ? 'text-[#5A6C64]' : 'text-white/65';

  return (
    <div className="w-full">
      {/* Header Row matching reference screenshot */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5 px-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className={`text-base sm:text-lg font-extrabold ${headingClass}`}>شحن العملات</h2>
          <span className={`text-xs font-medium ${subHeadingClass}`}>
            عرض آخر {win.durationDays} أيام من كل شهر
          </span>
        </div>
        {onAction && (
          <button
            type="button"
            onClick={onAction}
            className={`text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0 underline underline-offset-4 ${
              variant === 'light' ? 'text-[#C2410C]' : 'text-[#FDE68A]'
            }`}
          >
            {actionLabel}
          </button>
        )}
      </div>

      {/* Main Warm Ivory / Gold Card matching screenshot */}
      <div
        role={onAction ? 'button' : undefined}
        tabIndex={onAction ? 0 : undefined}
        onClick={onAction}
        onKeyDown={
          onAction
            ? (e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onAction();
                }
              }
            : undefined
        }
        className={`relative rounded-[22px] bg-gradient-to-b from-[#FFFDF4] via-[#FFF9E8] to-[#FFF4D6] border border-[#F5D076] shadow-[0_10px_28px_rgba(217,119,6,0.18)] overflow-hidden text-right transition-transform ${
          onAction ? 'cursor-pointer active:scale-[0.99]' : ''
        }`}
      >
        {/* Top Coral-Orange Status Ribbon */}
        <span
          className={`absolute top-0 left-6 rounded-b-[14px] px-4 py-1 text-[11px] font-extrabold text-white shadow-sm ${
            win.isActiveNow
              ? 'bg-gradient-to-r from-[#FF6B35] to-[#FF8A4C]'
              : 'bg-gradient-to-r from-[#B45309] to-[#D97706]'
          }`}
        >
          {win.isActiveNow ? 'قيد الاستخدام' : 'يبدأ قريباً'}
        </span>

        <div className="px-4 sm:px-5 pt-7 pb-4">
          {/* Icon + Title + Rules row */}
          <div className="flex items-center gap-3.5 mb-4">
            <GoldenCouponSVG className="w-16 h-13 shrink-0 drop-shadow-sm" />
            <div className="min-w-0 flex-1">
              <p className="text-base sm:text-lg font-extrabold text-[#1F1A14] leading-snug">
                {titleText}
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowRules(true);
                }}
                className="mt-1 inline-flex items-center gap-0.5 text-xs font-semibold text-[#8A7D6B] hover:text-[#1F1A14] cursor-pointer"
              >
                <span>القواعد</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Soft Gray Metrics Panel matching screenshot */}
          <div className="rounded-2xl bg-[#F4F5F7] px-4 py-3.5 space-y-2.5 text-sm">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[#6B7280]">الاسترداد الحالي للعملات:</span>
              <span className="text-base font-extrabold text-[#EA580C] tabular-nums">
                {win.bonusPercent}%
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[#6B7280]">الفوائد الإضافية:</span>
              <span className="inline-flex items-center gap-1.5 text-base font-extrabold text-[#EA580C] tabular-nums">
                <span>{Math.max(0, Math.floor(earnedBonusCoins)).toLocaleString('en-US')}</span>
                <MiniGoldCoinSVG className="w-5 h-5 shrink-0" />
              </span>
            </div>
          </div>

          {/* Dashed Separator + Live Countdown matching screenshot */}
          <div className="mt-4 pt-3.5 border-t border-dashed border-[#E8DEC3] flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-[#8A7D6B] tabular-nums">
              أيام العرض: {win.startDay}–{win.daysInMonth} من كل شهر
            </span>
            <div className="flex items-center gap-1.5 shrink-0" dir="ltr">
              <span className="inline-flex items-center justify-center min-w-[30px] h-7 px-1.5 rounded-lg bg-[#FFF1E6] text-[#EA580C] text-xs font-extrabold tabular-nums">
                {win.parts[0]}
              </span>
              <span className="text-[#EA580C] font-extrabold text-xs">:</span>
              <span className="inline-flex items-center justify-center min-w-[30px] h-7 px-1.5 rounded-lg bg-[#FFF1E6] text-[#EA580C] text-xs font-extrabold tabular-nums">
                {win.parts[1]}
              </span>
              <span className="text-[#EA580C] font-extrabold text-xs">:</span>
              <span className="inline-flex items-center justify-center min-w-[30px] h-7 px-1.5 rounded-lg bg-[#FFF1E6] text-[#EA580C] text-xs font-extrabold tabular-nums">
                {win.parts[2]}
              </span>
              <span className="text-xs font-bold text-[#EA580C] mr-1" dir="rtl">
                {win.labelCountdown}:
              </span>
            </div>
          </div>
          {win.unitMode === 'dhms' && (
            <p className="text-[10px] text-[#9B8F7C] text-left mt-1" dir="ltr">
              DD : HH : MM
            </p>
          )}
        </div>
      </div>

      {/* Rules Modal */}
      {showRules && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setShowRules(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#FFFDF7] text-[#1F1A14] border border-[#F5D076] p-6 shadow-2xl space-y-4 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-[#B45309]">قواعد عرض نهاية الشهر</h3>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#4B443B] leading-relaxed">{config.rulesText}</p>
            <div className="rounded-2xl bg-[#FFF4D6] px-4 py-3 text-xs font-bold text-[#9A3412] space-y-1 tabular-nums">
              <p>نسبة الاسترداد الإضافي: {config.bonusPercent}% كوينز</p>
              <p>
                الفترة الشهرية: آخر {win.durationDays} أيام (من يوم {win.startDay} إلى يوم {win.daysInMonth})
              </p>
              <p>
                مثال: شحن 1,000,000 كوينز يمنحك +{Math.floor(1_000_000 * (config.bonusPercent / 100)).toLocaleString('en-US')} كوينز مجاناً.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowRules(false);
                onAction?.();
              }}
              className="w-full h-11 rounded-full bg-gradient-to-r from-[#EA580C] to-[#F59E0B] text-white text-sm font-extrabold cursor-pointer"
            >
              {onAction ? 'الذهاب إلى صفحة الشحن' : 'فهمت'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
