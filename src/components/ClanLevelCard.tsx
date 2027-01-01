import React from 'react';
import { Crown, Shield } from 'lucide-react';

export interface ClanLevelSpec {
  level: number;
  rangeLabel: string;
  minCoins: number;
  maxCoins: number;
  gradientFrom: string;
  gradientTo: string;
  borderColor: string;
  accent: string;
}

/** Exact Clan Level Cards 1 - 9 coin thresholds */
export const CLAN_LEVEL_SPECS: ClanLevelSpec[] = [
  { level: 1, rangeLabel: '0 – 50 مليون كوينز', minCoins: 0, maxCoins: 50_000_000, gradientFrom: '#23242C', gradientTo: '#15161C', borderColor: 'rgba(180,184,196,0.42)', accent: '#CBD5E1' },
  { level: 2, rangeLabel: '1 إلى 2: 50 مليون كوينز', minCoins: 50_000_000, maxCoins: 350_000_000, gradientFrom: '#2C241E', gradientTo: '#17120F', borderColor: 'rgba(205,158,110,0.48)', accent: '#E2B488' },
  { level: 3, rangeLabel: '2 إلى 3: 350 مليون كوينز', minCoins: 350_000_000, maxCoins: 500_000_000, gradientFrom: '#172830', gradientTo: '#0E181E', borderColor: 'rgba(110,178,204,0.52)', accent: '#7DD3FC' },
  { level: 4, rangeLabel: '3 إلى 4: 500 مليون كوينز', minCoins: 500_000_000, maxCoins: 700_000_000, gradientFrom: '#162B24', gradientTo: '#0D1915', borderColor: 'rgba(92,188,154,0.52)', accent: '#6EE7B7' },
  { level: 5, rangeLabel: '4 إلى 5: 700 مليون كوينز', minCoins: 700_000_000, maxCoins: 900_000_000, gradientFrom: '#2B1F3B', gradientTo: '#160E21', borderColor: 'rgba(192,132,252,0.58)', accent: '#D8B4FE' },
  { level: 6, rangeLabel: '5 إلى 6: 900 مليون كوينز', minCoins: 900_000_000, maxCoins: 1_200_000_000, gradientFrom: '#362618', gradientTo: '#1C120B', borderColor: 'rgba(245,178,92,0.62)', accent: '#FCD34D' },
  { level: 7, rangeLabel: '6 إلى 7: مليار و200 مليون كوينز', minCoins: 1_200_000_000, maxCoins: 1_500_000_000, gradientFrom: '#3A1D24', gradientTo: '#1C0C10', borderColor: 'rgba(244,114,132,0.65)', accent: '#FDA4AF' },
  { level: 8, rangeLabel: '7 إلى 8: مليار و500 مليون كوينز', minCoins: 1_500_000_000, maxCoins: 2_000_000_000, gradientFrom: '#3D2E10', gradientTo: '#1D1405', borderColor: 'rgba(255,215,0,0.75)', accent: '#FFE066' },
  { level: 9, rangeLabel: '8 إلى 9: مليار و500 مليون إلى مليارين كوينز', minCoins: 1_500_000_000, maxCoins: 2_000_000_000, gradientFrom: '#473308', gradientTo: '#140D02', borderColor: 'rgba(255,215,0,0.92)', accent: '#FFF3B0' },
];

interface ClanLevelCardProps {
  level?: number;
  agencyName?: string;
  agencyId?: string;
  compact?: boolean;
}

/**
 * Clan Level Card (1 - 9) rendered next to the username:
 * - Upper area: Agency Name
 * - Below it: Agency ID
 * - Empty side space: Agency Name continuously scrolling from the right with gradual fade and infinite loop
 */
export const ClanLevelCard: React.FC<ClanLevelCardProps> = ({
  level = 1,
  agencyName = 'وكالة لمتنا الرسمية',
  agencyId = 'LMT-001',
  compact = false,
}) => {
  const safeLevel = Math.min(9, Math.max(1, Math.round(level)));
  const spec = CLAN_LEVEL_SPECS[safeLevel - 1];
  const isRoyal = safeLevel >= 8;

  return (
    <div
      className={`relative inline-flex items-center overflow-hidden rounded-xl border shadow-md ${
        compact ? 'h-9 gap-1.5 px-2 max-w-[210px]' : 'h-12 gap-2.5 px-3 max-w-[300px]'
      }`}
      style={{
        background: `linear-gradient(135deg, ${spec.gradientFrom} 0%, ${spec.gradientTo} 100%)`,
        borderColor: spec.borderColor,
      }}
      dir="rtl"
      title={spec.rangeLabel}
    >
      <div
        className={`flex shrink-0 items-center justify-center rounded-lg border ${
          compact ? 'h-6 w-6' : 'h-8 w-8'
        }`}
        style={{
          borderColor: spec.borderColor,
          backgroundColor: 'rgba(255,215,0,0.08)',
        }}
      >
        {isRoyal ? (
          <Crown className={compact ? 'h-3 w-3' : 'h-4 w-4'} style={{ color: spec.accent }} />
        ) : (
          <Shield className={compact ? 'h-3 w-3' : 'h-4 w-4'} style={{ color: spec.accent }} />
        )}
      </div>

      <div className="flex min-w-0 shrink flex-col justify-center leading-tight overflow-hidden">
        <span
          className={`truncate font-bold text-white ${
            compact ? 'text-[10px] max-w-[92px]' : 'text-[11px] max-w-[115px]'
          }`}
        >
          {agencyName}
        </span>
        <span
          className={`font-mono tabular-nums text-white/70 truncate ${compact ? 'text-[9px]' : 'text-[10px]'}`}
          dir="ltr"
        >
          ID:{agencyId}
        </span>
      </div>

      <div className="agency-marquee-track flex h-full min-w-[36px] flex-1 items-center overflow-hidden border-r border-white/15 pr-1.5">
        <span
          className={`agency-marquee-text font-semibold whitespace-nowrap ${compact ? 'text-[9px]' : 'text-[10px]'}`}
          style={{ color: spec.accent }}
        >
          {agencyName}
        </span>
      </div>

      <span
        className={`shrink-0 font-mono font-bold tabular-nums pl-0.5 ${compact ? 'text-[9px]' : 'text-[10px]'}`}
        style={{ color: spec.accent }}
      >
        Lv.{safeLevel}
      </span>
    </div>
  );
};
