import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';
import { LuckyGiftArtwork } from './LuckyGiftArtwork';
import { LegendaryGiftIcon } from './LegendaryGiftIcon';

export const COMBO_BUTTON_IMAGE =
  '/assets/aistudio/C52BB0C7-C5D0-4F10-8FA6-75BA13FCC442_7e90bfd6.png';

export const COMBO_WINDOW_MS = 10_000;

interface ComboSendButtonProps {
  visible: boolean;
  count: number;
  tapTick: number;
  giftId: string;
  giftName: string;
  giftKind: 'vector' | 'video' | 'svga' | 'image' | 'lucky';
  giftPreviewUrl?: string;
  legendaryKey?: string;
  senderName: string;
  costPerTap: number;
  durationMs?: number;
  soundEnabled?: boolean;
  onTap: (origin: { x: number; y: number }) => void;
  onExpire: () => void;
}

let sharedAudioCtx: AudioContext | null = null;

function playTactileClick(isWin = false): void {
  try {
    const AudioCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtor) return;
    if (!sharedAudioCtx) {
      sharedAudioCtx = new AudioCtor();
    }
    const ctx = sharedAudioCtx;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = isWin ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(isWin ? 680 : 420, now);
    osc.frequency.exponentialRampToValueAtTime(isWin ? 1040 : 190, now + (isWin ? 0.14 : 0.045));
    gain.gain.setValueAtTime(isWin ? 0.12 : 0.09, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isWin ? 0.16 : 0.05));
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + (isWin ? 0.17 : 0.055));
  } catch {
    // Ignore audio context errors on restricted platforms
  }
}

/**
 * Triggers light hardware vibration (Android/supported browsers)
 * plus optional instant micro tactile click feedback (works on iOS Safari too!).
 */
export function triggerLightHaptic(
  pattern: number | number[] = 25,
  options?: { sound?: boolean; isWin?: boolean },
): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // Ignore on browsers without hardware Vibration API
  }
  if (options?.sound) {
    playTactileClick(Boolean(options.isWin));
  }
}

/**
 * Floating luxury winged COMBO rapid-tap button positioned on the RIGHT side:
 * - Zero-delay pointerDown firing (supports fast spam tapping)
 * - 10-second radial countdown ring resetting cleanly on every single tap
 * - Hardware vibration + subtle tactile click fallback + spring bounce & ripple
 * - Live ×N counter badge and floating combo banner above the button
 */
export const ComboSendButton: React.FC<ComboSendButtonProps> = ({
  visible,
  count,
  tapTick,
  giftId,
  giftName,
  giftKind,
  giftPreviewUrl,
  legendaryKey,
  senderName,
  costPerTap,
  durationMs = COMBO_WINDOW_MS,
  soundEnabled = true,
  onTap,
  onExpire,
}) => {
  const btnRef = useRef<HTMLButtonElement>(null);
  const timerRef = useRef<number | null>(null);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;

  // Auto-hide strictly after 10 seconds of inactivity; EVERY tap refreshes the 10s timer!
  useEffect(() => {
    if (!visible) return;
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      onExpireRef.current();
    }, durationMs);
    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [visible, tapTick, durationMs]);

  if (!visible) return null;

  const fireTap = (e: React.PointerEvent<HTMLButtonElement> | React.KeyboardEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.stopPropagation();
    triggerLightHaptic(25, { sound: soundEnabled });
    const rect = btnRef.current?.getBoundingClientRect();
    const x = rect ? rect.left + rect.width / 2 : window.innerWidth - 64;
    const y = rect ? rect.top + rect.height / 2 : window.innerHeight - 120;
    onTap({ x, y });
  };

  const ringRadius = 46;
  const ringCircumference = 2 * Math.PI * ringRadius;

  return (
    <>
      {/* Live Floating Combo Counter Banner (RIGHT side above COMBO button) */}
      <div
        key={`banner-${tapTick}`}
        className="fixed right-3 bottom-[198px] z-[82] pointer-events-none flex items-center gap-2"
        style={{ animation: 'comboBannerPop 260ms cubic-bezier(0.22, 1, 0.36, 1)' }}
      >
        <div className="flex items-center gap-2 px-3 py-1.5 rounded-full bg-gradient-to-l from-[#321254]/92 via-[#200B38]/92 to-[#120522]/92 border border-[#FFD700]/55 shadow-[0_0_20px_rgba(168,85,247,0.45)] backdrop-blur-sm">
          <span
            className="text-2xl font-black italic tabular-nums text-transparent bg-clip-text bg-gradient-to-b from-[#FFFBEB] via-[#FDE047] to-[#D97706] drop-shadow-[0_2px_8px_rgba(245,158,11,0.8)] pl-1"
            style={{ animation: 'comboCounterPunch 220ms cubic-bezier(0.2, 1.4, 0.35, 1)' }}
          >
            ×{count}
          </span>
          <div className="text-right leading-tight">
            <p className="text-[11px] font-extrabold text-[#FFE066] truncate max-w-[105px]">
              {senderName}
            </p>
            <p className="text-[10px] font-bold text-white/85 truncate max-w-[105px]">
              {giftName}
            </p>
          </div>
          {giftKind === 'lucky' ? (
            <LuckyGiftArtwork giftId={giftId} className="w-8 h-8 shrink-0" alt={giftName} />
          ) : legendaryKey ? (
            <LegendaryGiftIcon giftKey={legendaryKey} alt={giftName} className="w-8 h-8 rounded-lg shrink-0" />
          ) : giftPreviewUrl && !/\.(mp4|m4v|webm|mov|svga)(\?|$)/i.test(giftPreviewUrl) ? (
            <img
              src={giftPreviewUrl}
              alt={giftName}
              referrerPolicy="no-referrer"
              className="w-8 h-8 object-contain rounded-lg shrink-0"
            />
          ) : null}
        </div>
      </div>

      {/* Floating Winged COMBO Rapid-Tap Button (RIGHT side, exact uploaded transparent asset) */}
      <div className="fixed right-3 bottom-[88px] z-[82] flex flex-col items-center select-none">
        <button
          type="button"
          onPointerDown={(e) => {
            e.stopPropagation();
            onExpire();
          }}
          aria-label="إغلاق الكومبو"
          className="absolute -top-1 -left-1 z-20 w-5 h-5 rounded-full bg-black/75 border border-white/25 text-white/80 hover:text-white flex items-center justify-center cursor-pointer"
        >
          <X className="w-3 h-3" />
        </button>

        <button
          ref={btnRef}
          type="button"
          onPointerDown={fireTap}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') fireTap(e);
          }}
          aria-label={`كومبو إرسال ${giftName} ×${count}`}
          style={{
            touchAction: 'manipulation',
            WebkitTapHighlightColor: 'transparent',
          }}
          className="relative w-[108px] h-[100px] flex items-center justify-center cursor-pointer focus:outline-none select-none active:scale-88 transition-transform duration-75"
        >
          {/* 10-Second Radial Golden Countdown Ring (refills to 100% on every tap) */}
          <svg
            key={`ring-${tapTick}`}
            viewBox="0 0 104 104"
            className="absolute inset-0 w-full h-full -rotate-90 pointer-events-none"
          >
            <circle
              cx="52"
              cy="52"
              r={ringRadius}
              fill="none"
              stroke="rgba(255,215,0,0.22)"
              strokeWidth="4"
            />
            <circle
              cx="52"
              cy="52"
              r={ringRadius}
              fill="none"
              stroke="url(#comboRingGradRight)"
              strokeWidth="4.2"
              strokeLinecap="round"
              strokeDasharray={ringCircumference}
              strokeDashoffset="0"
              style={{
                animation: `comboCountdownShrink ${durationMs}ms linear forwards`,
                ['--ring-circ' as string]: `${ringCircumference}`,
              }}
            />
            <defs>
              <linearGradient id="comboRingGradRight" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor="#FEF08A" />
                <stop offset="55%" stopColor="#F59E0B" />
                <stop offset="100%" stopColor="#C084FC" />
              </linearGradient>
            </defs>
          </svg>

          {/* Expanding Gold Shockwave Flash on Every Tap */}
          <span
            key={`ripple-${tapTick}`}
            className="absolute inset-2 rounded-full border-2 border-[#FEF08A]/90 pointer-events-none"
            style={{ animation: 'comboTapRipple 320ms ease-out forwards' }}
          />

          {/* Exact Luxury Winged COMBO Artwork (No Boxy Backdrop!) */}
          <img
            key={`img-${tapTick}`}
            src={COMBO_BUTTON_IMAGE}
            alt="COMBO"
            draggable={false}
            className="relative z-10 w-[112px] h-[112px] object-contain pointer-events-none drop-shadow-[0_6px_18px_rgba(255,215,0,0.58)]"
            style={{ animation: 'comboTapBounce 220ms cubic-bezier(0.2, 1.5, 0.35, 1)' }}
          />

          {/* Cost-per-tap mini badge */}
          <span className="absolute -bottom-1 z-20 px-2.5 py-0.5 rounded-full bg-black/82 border border-[#FFD700]/65 text-[10px] font-black text-[#FFE066] tabular-nums shadow">
            {costPerTap.toLocaleString('en-US')}
          </span>
        </button>
      </div>

      <style>{`
        @keyframes comboCountdownShrink {
          from {
            stroke-dashoffset: 0;
          }
          to {
            stroke-dashoffset: var(--ring-circ);
          }
        }
        @keyframes comboTapBounce {
          0% {
            transform: scale(0.8);
          }
          48% {
            transform: scale(1.16);
          }
          100% {
            transform: scale(1);
          }
        }
        @keyframes comboTapRipple {
          0% {
            transform: scale(0.72);
            opacity: 0.95;
          }
          100% {
            transform: scale(1.42);
            opacity: 0;
          }
        }
        @keyframes comboBannerPop {
          0% {
            transform: translate3d(10px, 6px, 0) scale(0.92);
            opacity: 0.85;
          }
          100% {
            transform: translate3d(0, 0, 0) scale(1);
            opacity: 1;
          }
        }
        @keyframes comboCounterPunch {
          0% {
            transform: scale(0.72);
          }
          55% {
            transform: scale(1.3);
          }
          100% {
            transform: scale(1);
          }
        }
      `}</style>
    </>
  );
};
