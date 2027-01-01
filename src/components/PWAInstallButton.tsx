import React, { useState } from 'react';
import { CheckCircle2, Download, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'compact' | 'banner';
  onToast?: (msg: string) => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'compact',
  onToast,
}) => {
  const { canInstall, isInstalled, isIOS, isAndroid, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return variant === 'banner' ? (
      <div className="rounded-2xl bg-emerald-500/15 border border-emerald-400/35 px-4 py-3 flex items-center gap-2.5 text-xs font-bold text-emerald-200">
        <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
        <span>تطبيق لمتنا مثبّت بالفعل على جهازك</span>
      </div>
    ) : null;
  }

  const handleClick = async () => {
    if (canInstall) {
      const outcome = await install();
      if (outcome === 'accepted') {
        onToast?.('تم بدء تثبيت تطبيق لمتنا على هاتفك بنجاح');
        return;
      }
    }
    setShowGuide(true);
  };

  return (
    <>
      {variant === 'banner' ? (
        <button
          type="button"
          onClick={handleClick}
          className="w-full rounded-2xl bg-gradient-to-l from-[#FFD700]/20 via-[#F59E0B]/15 to-[#9333EA]/20 border border-[#FFD700]/40 px-4 py-3.5 flex items-center justify-between gap-3 hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
        >
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#FFE066] to-[#B45309] flex items-center justify-center text-[#1A0826] shrink-0 shadow-md">
              <Download className="w-5 h-5" />
            </div>
            <div className="text-right min-w-0">
              <p className="text-sm font-black text-[#FFF3B0] truncate">
                {canInstall ? 'تثبيت تطبيق لمتنا على أندرويد' : 'تحميل تطبيق لمتنا للجوال'}
              </p>
              <p className="text-[11px] text-white/70 truncate">
                {isIOS
                  ? 'أضفه إلى الشاشة الرئيسية عبر Safari'
                  : 'يعمل مباشرة كتطبيق جوال كامل وسريع'}
              </p>
            </div>
          </div>
          <span className="px-3 py-1.5 rounded-xl bg-[#FFD700] text-[#1A0826] text-xs font-black shrink-0">
            تثبيت
          </span>
        </button>
      ) : (
        <button
          type="button"
          onClick={handleClick}
          className="w-full h-11 rounded-2xl bg-[#FFD700]/15 hover:bg-[#FFD700]/25 border border-[#FFD700]/40 text-[#FFE066] text-xs font-extrabold flex items-center justify-center gap-2 transition-all cursor-pointer"
        >
          <Smartphone className="w-4 h-4" />
          <span>{canInstall ? 'تثبيت تطبيق لمتنا مباشرة للأندرويد' : 'تحميل تطبيق لمتنا للجوال'}</span>
        </button>
      )}

      {showGuide && (
        <div
          className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-end sm:items-center justify-center p-4"
          onClick={() => setShowGuide(false)}
        >
          <div
            className="w-full max-w-sm rounded-3xl bg-[#19092C] border border-[#FFD700]/35 p-5 text-right space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-black text-[#FFE066]">تثبيت تطبيق لمتنا على الهاتف</h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                aria-label="إغلاق"
                className="w-8 h-8 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {isIOS ? (
              <ol className="space-y-2.5 text-xs text-white/85 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FFD700]/20 text-[#FFE066] font-black flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    افتح الرابط في متصفح <strong>Safari</strong> ثم اضغط على زر المشاركة{' '}
                    <Share className="w-3.5 h-3.5 inline text-sky-300" /> أسفل الشاشة.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FFD700]/20 text-[#FFE066] font-black flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    اختر <strong>«إضافة إلى الشاشة الرئيسية»</strong> (Add to Home Screen).
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FFD700]/20 text-[#FFE066] font-black flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>اضغط «إضافة» وسيظهر تطبيق لمتنا بأيقونته الكاملة على هاتفك.</span>
                </li>
              </ol>
            ) : (
              <ol className="space-y-2.5 text-xs text-white/85 leading-relaxed">
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FFD700]/20 text-[#FFE066] font-black flex items-center justify-center shrink-0">
                    1
                  </span>
                  <span>
                    {isAndroid
                      ? 'افتح القائمة (⋮) أعلى يمين متصفح Chrome على هاتفك الأندرويد.'
                      : 'افتح رابط لمتنا في متصفح Chrome على هاتفك الأندرويد.'}
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FFD700]/20 text-[#FFE066] font-black flex items-center justify-center shrink-0">
                    2
                  </span>
                  <span>
                    اختر <strong>«تثبيت التطبيق»</strong> (Install App) أو{' '}
                    <strong>«الإضافة إلى الشاشة الرئيسية»</strong>.
                  </span>
                </li>
                <li className="flex items-start gap-2.5">
                  <span className="w-5 h-5 rounded-full bg-[#FFD700]/20 text-[#FFE066] font-black flex items-center justify-center shrink-0">
                    3
                  </span>
                  <span>اضغط «تثبيت» ليُحمّل تطبيق لمتنا مباشرة على جهازك الأندرويد بملء الشاشة.</span>
                </li>
              </ol>
            )}

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full h-11 rounded-2xl bg-gradient-to-l from-[#FFD700] to-[#D97706] text-[#1A0826] text-xs font-black cursor-pointer"
            >
              فهمت
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed top-2 inset-x-3 z-[70] rounded-xl bg-amber-950/95 border border-amber-400/50 px-3.5 py-2 flex items-center justify-center gap-2 text-xs font-bold text-amber-100 shadow-lg backdrop-blur-md"
    >
      <WifiOff className="w-4 h-4 text-amber-300 shrink-0" />
      <span>لا يوجد اتصال بالإنترنت — سيعود التزامن فور عودة الشبكة</span>
    </div>
  );
};
