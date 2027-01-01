import React, { useEffect, useState } from 'react';
import { Sparkles, Trophy } from 'lucide-react';
import { LuckyGiftArtwork } from './LuckyGiftArtwork';

export interface LuckyFlightEvent {
  key: string;
  giftId: string;
  giftName: string;
  senderName: string;
  quantity: number;
  targetSeats: number[];
  isWin: boolean;
  multiplier: number;
  prizeCoins: number;
  mode?: 'cinematic' | 'fast_combo';
  startX?: number;
  startY?: number;
  hideWinBanner?: boolean;
}

export interface LuckyWinBannerEvent {
  key: string;
  senderName: string;
  giftName: string;
  multiplier: number;
  prizeCoins: number;
}

interface SeatCoords {
  seatNum: number;
  x: number;
  y: number;
}

interface SingleFlightProps {
  event: LuckyFlightEvent;
  onComplete: (key: string) => void;
}

function measureTargetCoords(targetSeats: number[]): SeatCoords[] {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const uniqueSeats = Array.from(new Set(targetSeats.filter((n) => Number.isFinite(n) && n >= 1)));
  if (uniqueSeats.length === 0) return [];
  return uniqueSeats.map((seatNum, idx) => {
    const el = document.querySelector(`[data-mic-seat="${seatNum}"]`) as HTMLElement | null;
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        return {
          seatNum,
          x: rect.left + rect.width / 2,
          y: rect.top + rect.height / 2,
        };
      }
    }
    const spread = Math.min(vw * 0.72, uniqueSeats.length * 64);
    const offset =
      uniqueSeats.length === 1
        ? 0
        : (idx / Math.max(1, uniqueSeats.length - 1) - 0.5) * spread;
    return { seatNum, x: vw / 2 + offset, y: vh * 0.25 };
  });
}

/**
 * Every Lucky Gift burst (both single sends and rapid COMBO taps):
 * 1. Phase 'center': Bold larger icon pops cleanly RIGHT IN THE CENTER of the screen (50vw, 48vh)
 * 2. Phase 'split': Splits into N identical glowing icons flying simultaneously outward
 *    from screen center directly onto EVERY selected REAL occupied mic seat (zero empty seats!)
 * 3. Phase 'burst': Golden hit-burst ring + "+qty" badge on each recipient mic avatar
 */
const SingleFlightItem: React.FC<SingleFlightProps> = ({ event, onComplete }) => {
  const isFast = event.mode === 'fast_combo';
  const [phase, setPhase] = useState<'center' | 'split' | 'burst'>('center');
  const [seatCoords, setSeatCoords] = useState<SeatCoords[]>(() =>
    measureTargetCoords(event.targetSeats),
  );

  useEffect(() => {
    setPhase('center');
    setSeatCoords(measureTargetCoords(event.targetSeats));

    const centerDuration = isFast ? 340 : 480;
    const flyDuration = isFast ? 520 : 600;
    const burstDuration = isFast ? 340 : 480;

    const tSplit = window.setTimeout(() => {
      setSeatCoords(measureTargetCoords(event.targetSeats));
      setPhase('split');
    }, centerDuration);

    const tBurst = window.setTimeout(() => {
      setPhase('burst');
    }, centerDuration + flyDuration);

    const tDone = window.setTimeout(
      () => onComplete(event.key),
      centerDuration + flyDuration + burstDuration,
    );

    return () => {
      window.clearTimeout(tSplit);
      window.clearTimeout(tBurst);
      window.clearTimeout(tDone);
    };
  }, [event.key, event.targetSeats, isFast, onComplete]);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const centerX = vw / 2;
  const centerY = vh * 0.50;

  return (
    <>
      {/* Stage 1: Bold Large Center Pop (always originates in the middle of the screen!) */}
      {phase === 'center' && (
        <div
          className="fixed left-0 top-0 will-change-transform flex flex-col items-center pointer-events-none"
          style={{
            transform: `translate3d(${centerX}px, ${centerY}px, 0) translate(-50%, -50%)`,
          }}
        >
          <div
            className="relative flex flex-col items-center"
            style={{
              animation: `luckyCenterPop ${isFast ? 340 : 480}ms cubic-bezier(0.2, 1.35, 0.35, 1) forwards`,
            }}
          >
            <div className="relative flex items-center justify-center">
              <div className="absolute w-36 h-36 rounded-full bg-[#FFD700]/30 blur-2xl" />
              <LuckyGiftArtwork
                giftId={event.giftId}
                className={isFast ? 'w-24 h-24 sm:w-28 sm:h-28 relative z-10' : 'w-28 h-28 sm:w-32 sm:h-32 relative z-10'}
                alt={event.giftName}
              />
            </div>
            {!isFast && (
              <div className="mt-2 px-3 py-1 rounded-full bg-black/75 border border-[#FFD700]/75 text-xs font-extrabold text-[#FFE066] shadow-[0_0_20px_rgba(255,215,0,0.45)] flex items-center gap-1.5 whitespace-nowrap">
                <Sparkles className="w-3.5 h-3.5 text-amber-300" />
                <span>{event.giftName}</span>
                {event.quantity > 1 && <span className="text-white tabular-nums">×{event.quantity}</span>}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Stage 2: Split & Fan Out from Center to EVERY Real Selected Mic Seat */}
      {phase === 'split' &&
        seatCoords.map((target, idx) => {
          const total = seatCoords.length;
          const fanOffset = total === 1 ? 0 : (idx / (total - 1) - 0.5) * 60;
          const arcX = (centerX + target.x) / 2 + fanOffset;
          const arcY = Math.min(centerY, target.y) + (centerY - target.y) * 0.25 - 32;
          return (
            <div
              key={`${event.key}-fly-${target.seatNum}`}
              className="fixed left-0 top-0 will-change-transform pointer-events-none"
              style={{
                animation: `luckyCenterSplitFly ${isFast ? 500 : 580}ms cubic-bezier(0.22, 0.85, 0.28, 1) ${Math.min(idx * 25, 180)}ms forwards`,
                ['--start-x' as string]: `${centerX}px`,
                ['--start-y' as string]: `${centerY}px`,
                ['--mid-x' as string]: `${arcX}px`,
                ['--mid-y' as string]: `${arcY}px`,
                ['--end-x' as string]: `${target.x}px`,
                ['--end-y' as string]: `${target.y}px`,
              }}
            >
              <div className="relative -translate-x-1/2 -translate-y-1/2">
                <div className="absolute -inset-2 rounded-full bg-[#FFD700]/40 blur-md" />
                <LuckyGiftArtwork
                  giftId={event.giftId}
                  className="w-12 h-12 sm:w-14 sm:h-14 relative z-10"
                  alt={event.giftName}
                />
              </div>
            </div>
          );
        })}

      {/* Stage 3: Impact Hit-Burst Ring on Each Real Recipient Mic Seat */}
      {phase === 'burst' &&
        seatCoords.map((target) => (
          <div
            key={`${event.key}-burst-${target.seatNum}`}
            className="fixed -translate-x-1/2 -translate-y-1/2 flex items-center justify-center pointer-events-none"
            style={{ left: target.x, top: target.y }}
          >
            <span className="w-14 h-14 rounded-full border-2 border-[#FFD700] bg-[#FFD700]/22 animate-ping" />
            <span className="absolute -top-6 px-1.5 py-0.5 rounded-full bg-black/85 border border-[#FFD700]/80 text-[10px] font-black text-[#FFE066] tabular-nums whitespace-nowrap shadow">
              +{event.quantity}
            </span>
          </div>
        ))}

      {/* Remote cinematic win banner */}
      {!isFast && !event.hideWinBanner && (phase === 'split' || phase === 'burst') && event.isWin && (
        <div className="fixed inset-x-0 top-[36%] flex justify-center px-4">
          <div className="px-5 py-2.5 rounded-3xl bg-gradient-to-l from-amber-600/95 via-yellow-500/95 to-amber-700/95 border-2 border-[#FEF9C3] shadow-[0_0_48px_rgba(255,215,0,0.75)] flex items-center gap-3 animate-bounce">
            <Trophy className="w-6 h-6 text-[#2A1000] shrink-0" />
            <div className="text-right">
              <p className="text-xs font-black text-[#3B1700]">
                {event.senderName} فاز بمضاعف ×{event.multiplier}!
              </p>
              <p className="text-base font-black text-white drop-shadow tabular-nums leading-tight">
                +{event.prizeCoins.toLocaleString('en-US')} كوينز
              </p>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

interface LuckyGiftFlightOverlayProps {
  events: LuckyFlightEvent[];
  onRemove: (key: string) => void;
  winBanner?: LuckyWinBannerEvent | null;
}

/**
 * Multi-flight overlapping Lucky Gift animation overlay:
 * Pops large in screen center then splits straight out to EVERY selected real mic seat.
 */
export const LuckyGiftFlightOverlay: React.FC<LuckyGiftFlightOverlayProps> = ({
  events,
  onRemove,
  winBanner = null,
}) => {
  if (events.length === 0 && !winBanner) return null;

  return (
    <div
      className="fixed inset-0 z-[75] pointer-events-none overflow-hidden"
      aria-live="polite"
    >
      {events.map((ev) => (
        <SingleFlightItem key={ev.key} event={ev} onComplete={onRemove} />
      ))}

      {winBanner && (
        <div
          key={winBanner.key}
          className="fixed inset-x-0 top-[14%] flex justify-center px-4"
          style={{ animation: 'luckyWinPop 2100ms cubic-bezier(0.22, 1, 0.36, 1) forwards' }}
        >
          <div className="px-4 py-2 rounded-full bg-gradient-to-l from-amber-600/95 via-yellow-500/95 to-amber-700/95 border-2 border-[#FEF9C3] shadow-[0_0_40px_rgba(255,215,0,0.8)] flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-[#2A1000] shrink-0" />
            <span className="text-xs font-black text-[#3B1700] whitespace-nowrap">
              {winBanner.senderName} فاز ×{winBanner.multiplier}
            </span>
            <span className="text-sm font-black text-white drop-shadow tabular-nums whitespace-nowrap">
              +{winBanner.prizeCoins.toLocaleString('en-US')}
            </span>
          </div>
        </div>
      )}

      <style>{`
        @keyframes luckyCenterPop {
          0% {
            transform: scale(0.24);
            opacity: 0;
          }
          55% {
            transform: scale(1.22);
            opacity: 1;
          }
          100% {
            transform: scale(1);
            opacity: 1;
          }
        }
        @keyframes luckyCenterSplitFly {
          0% {
            transform: translate3d(var(--start-x), var(--start-y), 0) scale(1.42);
            opacity: 1;
          }
          48% {
            transform: translate3d(var(--mid-x), var(--mid-y), 0) scale(1.06);
            opacity: 1;
          }
          88% {
            transform: translate3d(var(--end-x), var(--end-y), 0) scale(0.76);
            opacity: 1;
          }
          100% {
            transform: translate3d(var(--end-x), var(--end-y), 0) scale(0.45);
            opacity: 0;
          }
        }
        @keyframes luckyWinPop {
          0% {
            transform: translate3d(0, 14px, 0) scale(0.8);
            opacity: 0;
          }
          14% {
            transform: translate3d(0, 0, 0) scale(1.06);
            opacity: 1;
          }
          26% {
            transform: translate3d(0, 0, 0) scale(1);
            opacity: 1;
          }
          82% {
            transform: translate3d(0, -4px, 0) scale(1);
            opacity: 1;
          }
          100% {
            transform: translate3d(0, -24px, 0) scale(0.92);
            opacity: 0;
          }
        }
      `}</style>
    </div>
  );
};
