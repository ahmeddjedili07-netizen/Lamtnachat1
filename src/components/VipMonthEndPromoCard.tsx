import React, { useEffect, useState } from 'react';
import { ChevronLeft, X } from 'lucide-react';
import {
  computeMonthEndBonusWindow,
  type VipMonthEndBonusConfig,
} from '../lib/pricingConfig';

interface VipMonthEndPromoCardProps {
  config: VipMonthEndBonusConfig;
  earnedBonusVipPoints?: number;
  variant?: 'dark' | 'light';
  onAction?: () => void;
  actionLabel?: string;
  forcePreview?: boolean;
}

const RoyalVipTicketSVG: React.FC<{ className?: string }> = ({ className = 'w-16 h-13' }) => (
  <svg viewBox="0 0 88 72" className={className} fill="none" aria-hidden="true">
    <defs>
      <linearGradient id="vipCardBack" x1="12" y1="8" x2="72" y2="54" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#DDD6FE" />
        <stop offset="100%" stopColor="#7C3AED" />
      </linearGradient>
      <linearGradient id="vipCardFront" x1="8" y1="18" x2="80" y2="62" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#4C1D95" />
        <stop offset="55%" stopColor="#6D28D9" />
        <stop offset="100%" stopColor="#3B0764" />
      </linearGradient>
      <linearGradient id="vipCrownGrad" x1="20" y1="28" x2="44" y2="50" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stopColor="#FFF7C2" />
        <stop offset="55%" stopColor="#FACC15" />
        <stop offset="100%" stopColor="#D97706" />
      </linearGradient>
    </defs>
    {/* Back rotated royal card */}
    <rect
      x="14"
      y="8"
      width="62"
      height="42"
      rx="9"
      transform="rotate(-8 14 8)"
      fill="url(#vipCardBack)"
      opacity="0.7"
    />
    {/* Front royal violet card */}
    <rect
      x="10"
      y="20"
      width="68"
      height="42"
      rx="9"
      fill="url(#vipCardFront)"
      stroke="#FDE68A"
      strokeWidth="1.6"
    />
    {/* Inner dashed gold border */}
    <rect
      x="14"
      y="24"
      width="60"
      height="34"
      rx="6"
      stroke="#FDE68A"
      strokeWidth="1.1"
      strokeDasharray="3 2.5"
      opacity="0.7"
    />
    {/* Golden Crown */}
    <path
      d="M21 46 L23.5 34.5 L29.5 40.5 L34 32 L38.5 40.5 L44.5 34.5 L47 46 Z"
      fill="url(#vipCrownGrad)"
      stroke="#FFF9C4"
      strokeWidth="1"
      strokeLinejoin="round"
    />
    <rect x="22" y="47.5" width="24" height="3" rx="1.5" fill="#FDE68A" />
    {/* VIP x2 / double chevron badge */}
    <path
      d="M54 37.5 L59.5 32 L65 37.5"
      stroke="#FDE047"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    <path
      d="M54 46.5 L59.5 41 L65 46.5"
      stroke="#FDE047"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
    {/* Soft sparkles */}
    <circle cx="49" cy="28" r="1.5" fill="#FEF9C3" opacity="0.95" />
    <circle cx="67" cy="30.5" r="1.2" fill="#FFFFFF" opacity="0.85" />
  </svg>
);

const MiniVipCrownSVG: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg viewBox="0 0 24 24" className={className} fill="none" aria-hidden="true">
    <circle cx="12" cy="12" r="10.5" fill="#6D28D9" stroke="#FDE047" strokeWidth="1.4" />
    <path
      d="M6.5 15.5 L8 9.2 L10.7 12.2 L12 8 L13.3 12.2 L16 9.2 L17.5 15.5 Z"
      fill="#FACC15"
      stroke="#FEF9C3"
      strokeWidth="0.6"
      strokeLinejoin="round"
    />
    <rect x="7" y="16.2" width="10" height="1.6" rx="0.8" fill="#FEF08A" />
  </svg>
);

export const VipMonthEndPromoCard: React.FC<VipMonthEndPromoCardProps> = ({
  config,
  earnedBonusVipPoints = 0,
  variant = 'dark',
  onAction,
  actionLabel = 'ترقية VIP الآن',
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
    config.title?.trim() || `عرض ${config.bonusPercent}% نقاط VIP إضافية عند الشحن`;
  const headingClass = variant === 'light' ? 'text-[#2E1065]' : 'text-white';
  const subHeadingClass = variant === 'light' ? 'text-[#6B21A8]' : 'text-purple-200/75';
  const multiplierLabel = config.bonusPercent === 100 ? 'ضعف النقاط (×2)' : `+${win.bonusPercent}%`;

  return (
    <div className="w-full">
      {/* Header Row */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2.5 px-1">
        <div className="flex flex-wrap items-baseline gap-2">
          <h2 className={`text-base sm:text-lg font-extrabold ${headingClass}`}>نقاط VIP</h2>
          <span className={`text-xs font-medium ${subHeadingClass}`}>
            عرض آخر {win.durationDays} أيام من كل شهر ({multiplierLabel})
          </span>
        </div>
        {onAction && (
          <button
            type="button"
            onClick={onAction}
            className={`text-xs font-extrabold cursor-pointer whitespace-nowrap shrink-0 underline underline-offset-4 ${
              variant === 'light' ? 'text-[#6D28D9]' : 'text-purple-200'
            }`}
          >
            {actionLabel}
          </button>
        )}
      </div>

      {/* Main Royal Lavender / Gold Card */}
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
        className={`relative rounded-[22px] bg-gradient-to-b from-[#FAF5FF] via-[#F3E8FF] to-[#EDE9FE] border border-[#C4B5FD] shadow-[0_10px_28px_rgba(109,40,217,0.22)] overflow-hidden text-right transition-transform ${
          onAction ? 'cursor-pointer active:scale-[0.99]' : ''
        }`}
      >
        {/* Top Royal Status Ribbon */}
        <span
          className={`absolute top-0 left-6 rounded-b-[14px] px-4 py-1 text-[11px] font-extrabold text-white shadow-sm ${
            win.isActiveNow
              ? 'bg-gradient-to-r from-[#7C3AED] to-[#A855F7]'
              : 'bg-gradient-to-r from-[#5B21B6] to-[#6D28D9]'
          }`}
        >
          {win.isActiveNow ? 'قيد الاستخدام' : 'يبدأ قريباً'}
        </span>

        <div className="px-4 sm:px-5 pt-7 pb-4">
          {/* Icon + Title + Rules row */}
          <div className="flex items-center gap-3.5 mb-4">
            <RoyalVipTicketSVG className="w-16 h-13 shrink-0 drop-shadow-sm" />
            <div className="min-w-0 flex-1">
              <p className="text-base sm:text-lg font-extrabold text-[#2E1065] leading-snug">
                {titleText}
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setShowRules(true);
                }}
                className="mt-1 inline-flex items-center gap-0.5 text-xs font-semibold text-[#6D28D9]/80 hover:text-[#2E1065] cursor-pointer"
              >
                <span>القواعد</span>
                <ChevronLeft className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Metrics Panel */}
          <div className="rounded-2xl bg-white/85 px-4 py-3.5 space-y-2.5 text-sm border border-[#DDD6FE]/70">
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[#5B21B6]/80">المكافأة الحالية لنقاط VIP:</span>
              <span className="text-base font-extrabold text-[#7C3AED] tabular-nums">
                +{win.bonusPercent}%
              </span>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-medium text-[#5B21B6]/80">نقاط VIP الإضافية المكتسبة:</span>
              <span className="inline-flex items-center gap-1.5 text-base font-extrabold text-[#7C3AED] tabular-nums">
                <span>{Math.max(0, Math.floor(earnedBonusVipPoints)).toLocaleString('en-US')}</span>
                <MiniVipCrownSVG className="w-5 h-5 shrink-0" />
              </span>
            </div>
          </div>

          {/* Dashed Separator + Live Countdown */}
          <div className="mt-4 pt-3.5 border-t border-dashed border-[#C4B5FD] flex items-center justify-between gap-3">
            <span className="text-[11px] font-semibold text-[#6D28D9]/85 tabular-nums">
              أيام العرض: {win.startDay}–{win.daysInMonth} من كل شهر
            </span>
            <div className="flex items-center gap-1.5 shrink-0" dir="ltr">
              <span className="inline-flex items-center justify-center min-w-[30px] h-7 px-1.5 rounded-lg bg-[#EDE9FE] text-[#6D28D9] text-xs font-extrabold tabular-nums">
                {win.parts[0]}
              </span>
              <span className="text-[#6D28D9] font-extrabold text-xs">:</span>
              <span className="inline-flex items-center justify-center min-w-[30px] h-7 px-1.5 rounded-lg bg-[#EDE9FE] text-[#6D28D9] text-xs font-extrabold tabular-nums">
                {win.parts[1]}
              </span>
              <span className="text-[#6D28D9] font-extrabold text-xs">:</span>
              <span className="inline-flex items-center justify-center min-w-[30px] h-7 px-1.5 rounded-lg bg-[#EDE9FE] text-[#6D28D9] text-xs font-extrabold tabular-nums">
                {win.parts[2]}
              </span>
              <span className="text-xs font-bold text-[#6D28D9] mr-1" dir="rtl">
                {win.labelCountdown}:
              </span>
            </div>
          </div>
          {win.unitMode === 'dhms' && (
            <p className="text-[10px] text-[#7C3AED]/75 text-left mt-1" dir="ltr">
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
            className="w-full max-w-sm rounded-3xl bg-[#FAF5FF] text-[#2E1065] border border-[#C4B5FD] p-6 shadow-2xl space-y-4 text-right"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="text-base font-extrabold text-[#6D28D9]">قواعد عرض نقاط VIP</h3>
              <button
                type="button"
                onClick={() => setShowRules(false)}
                aria-label="إغلاق"
                className="w-9 h-9 rounded-full bg-black/5 hover:bg-black/10 flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-sm text-[#4C1D95] leading-relaxed">{config.rulesText}</p>
            <div className="rounded-2xl bg-[#EDE9FE] px-4 py-3 text-xs font-bold text-[#5B21B6] space-y-1 tabular-nums">
              <p>نسبة نقاط VIP الإضافية: +{config.bonusPercent}% (منفصل عن عرض الكوينزات 20%)</p>
              <p>
                الفترة الشهرية: آخر {win.durationDays} أيام (من يوم {win.startDay} إلى يوم {win.daysInMonth})
              </p>
              <p>
                مثال: شحن 1,000,000 كوينز يمنحك 1,000 نقطة أساسية +{' '}
                {Math.floor(1_000 * (config.bonusPercent / 100)).toLocaleString('en-US')} نقطة إضافية ={' '}
                {(1_000 + Math.floor(1_000 * (config.bonusPercent / 100))).toLocaleString('en-US')} نقطة VIP.
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowRules(false);
                onAction?.();
              }}
              className="w-full h-11 rounded-full bg-gradient-to-r from-[#6D28D9] to-[#9333EA] text-white text-sm font-extrabold cursor-pointer"
            >
              {onAction ? 'الذهاب إلى صفحة الشحن' : 'فهمت'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
