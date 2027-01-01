import React from 'react';
import billionaireCarImg from '../assets/images/gift_billionaire_car_1798672387009.jpg';
import rocketSuperImg from '../assets/images/gift_rocket_super_1798672388303.jpg';
import simbaLionImg from '../assets/images/gift_simba_lion_1798672387296.jpg';
import spaceShipImg from '../assets/images/gift_space_ship_1798672390830.jpg';
import superShipImg from '../assets/images/gift_super_ship_1798672390393.jpg';
import goldenLionImg from '../assets/images/svip_warrior_lion_1798446688408.jpg';
import eaglePurpleImg from '../assets/images/eagle_purple_bg_1798445550003.jpg';

const LEGENDARY_IMAGE_ICONS: Record<string, string> = {
  billionaire_car: billionaireCarImg,
  rocket_super: rocketSuperImg,
  simba: simbaLionImg,
  space_ship: spaceShipImg,
  super_ship: superShipImg,
  golden_lion: goldenLionImg,
  man_and_eagle: eaglePurpleImg,
};

/**
 * Keys whose Storage folders only contain MP4 videos with identical sunset intros
 * and therefore MUST always display our dedicated luxury icons instead of video frames.
 */
export const ALWAYS_CUSTOM_LEGENDARY_KEYS = new Set<string>([
  'billionaire_car',
  'rocket_super',
  'iron_man',
  'simba',
  'space_ship',
  'super_ship',
]);

export function getLegendaryGiftImageUrl(giftKey?: string | null): string | undefined {
  if (!giftKey) return undefined;
  return LEGENDARY_IMAGE_ICONS[giftKey];
}

interface LegendaryGiftIconProps {
  giftKey?: string | null;
  alt: string;
  className?: string;
}

export const LegendaryGiftIcon: React.FC<LegendaryGiftIconProps> = ({
  giftKey,
  alt,
  className = 'w-14 h-14 rounded-xl',
}) => {
  const key = giftKey || '';
  const staticImg = LEGENDARY_IMAGE_ICONS[key];

  if (staticImg) {
    return (
      <img
        src={staticImg}
        alt={alt}
        referrerPolicy="no-referrer"
        loading="eager"
        decoding="async"
        className={`${className} object-cover border border-[#FFD700]/35 shadow-[0_4px_14px_rgba(0,0,0,0.45)]`}
      />
    );
  }

  return (
    <div
      className={`${className} overflow-hidden border border-[#FFD700]/35 shadow-[0_4px_14px_rgba(0,0,0,0.45)] shrink-0`}
      role="img"
      aria-label={alt}
    >
      {renderLegendarySvg(key)}
    </div>
  );
};

function renderLegendarySvg(key: string): React.ReactNode {
  switch (key) {
    case 'iron_man':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id="im-bg" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#3B0D47" />
              <stop offset="65%" stopColor="#16082E" />
              <stop offset="100%" stopColor="#090418" />
            </radialGradient>
            <linearGradient id="im-red" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FF3B4E" />
              <stop offset="50%" stopColor="#C8102E" />
              <stop offset="100%" stopColor="#6E0718" />
            </linearGradient>
            <linearGradient id="im-gold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FFF0A8" />
              <stop offset="45%" stopColor="#F5B82E" />
              <stop offset="100%" stopColor="#B86B0A" />
            </linearGradient>
            <radialGradient id="im-arc" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stopColor="#FFFFFF" />
              <stop offset="45%" stopColor="#5CEEFF" />
              <stop offset="100%" stopColor="#0095D9" stopOpacity="0" />
            </radialGradient>
          </defs>
          <rect width="120" height="120" fill="url(#im-bg)" />
          {/* Energy aura */}
          <circle cx="60" cy="58" r="46" fill="none" stroke="#38BDF8" strokeOpacity="0.28" strokeWidth="1.5" />
          <circle cx="60" cy="98" r="18" fill="url(#im-arc)" />
          {/* Helmet outer crimson shell */}
          <path
            d="M34 38 C34 18, 86 18, 86 38 L90 58 L83 78 L69 89 L51 89 L37 78 L30 58 Z"
            fill="url(#im-red)"
            stroke="#FF9E7D"
            strokeWidth="1.4"
          />
          {/* Ear armor pods */}
          <rect x="25" y="47" width="8" height="20" rx="3.5" fill="url(#im-gold)" />
          <rect x="87" y="47" width="8" height="20" rx="3.5" fill="url(#im-gold)" />
          {/* Gold faceplate */}
          <path
            d="M42 33 L49 33 L52 40 L68 40 L71 33 L78 33 L82 54 L76 74 L67 82 L53 82 L44 74 L38 54 Z"
            fill="url(#im-gold)"
            stroke="#FFF4BD"
            strokeWidth="1"
          />
          {/* Forehead crimson crest */}
          <path d="M51 22 L69 22 L66 39 L54 39 Z" fill="url(#im-red)" />
          {/* Glowing cyan visor eyes */}
          <path d="M41 53 L55 55 L53 60 L42 58 Z" fill="#E0FCFF" stroke="#38BDF8" strokeWidth="1.2" />
          <path d="M79 53 L65 55 L67 60 L78 58 Z" fill="#E0FCFF" stroke="#38BDF8" strokeWidth="1.2" />
          {/* Chin plate & mouth slit */}
          <path d="M47 72 L73 72 L69 76 L51 76 Z" fill="#5A0B18" />
          <path d="M53 82 L67 82 L64 88 L56 88 Z" fill="url(#im-red)" />
          {/* Glowing Arc Reactor emblem at bottom */}
          <polygon points="60,92 69,97 65,107 55,107 51,97" fill="#E6FDFF" stroke="#38BDF8" strokeWidth="2" />
          <circle cx="60" cy="100" r="3.5" fill="#FFFFFF" />
          {/* Sparkles */}
          <circle cx="22" cy="26" r="2" fill="#FDE047" />
          <circle cx="98" cy="30" r="2.2" fill="#67E8F9" />
          <circle cx="96" cy="86" r="1.6" fill="#FDE047" />
        </svg>
      );

    case 'legendary_ice_lion':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id="il-bg" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#164E63" />
              <stop offset="70%" stopColor="#0C1F3C" />
              <stop offset="100%" stopColor="#060B1A" />
            </radialGradient>
            <linearGradient id="il-mane" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F0FDFF" />
              <stop offset="50%" stopColor="#7DD3FC" />
              <stop offset="100%" stopColor="#0284C7" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill="url(#il-bg)" />
          <polygon points="60,12 73,26 92,22 86,42 102,56 86,70 90,90 70,86 60,104 50,86 30,90 34,70 18,56 34,42 28,22 47,26" fill="url(#il-mane)" opacity="0.92" />
          <path d="M40 44 L60 34 L80 44 L76 74 L60 86 L44 74 Z" fill="#F8FAFC" stroke="#BAE6FD" strokeWidth="1.5" />
          <polygon points="46,54 55,56 50,60" fill="#0EA5E9" />
          <polygon points="74,54 65,56 70,60" fill="#0EA5E9" />
          <polygon points="56,67 64,67 60,72" fill="#0369A1" />
          <path d="M49 26 L55 18 L60 25 L65 18 L71 26 Z" fill="#FDE047" stroke="#FEF9C3" strokeWidth="1" />
        </svg>
      );

    case 'millionaire_man':
    case 'wealthy_man':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id="mm-bg" cx="50%" cy="40%" r="65%">
              <stop offset="0%" stopColor="#422006" />
              <stop offset="65%" stopColor="#1E102E" />
              <stop offset="100%" stopColor="#0B0618" />
            </radialGradient>
            <linearGradient id="mm-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="50%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill="url(#mm-bg)" />
          {/* Top Hat / Crown aura */}
          <rect x="38" y="20" width="44" height="26" rx="4" fill="#18181B" stroke="url(#mm-gold)" strokeWidth="2" />
          <rect x="38" y="38" width="44" height="6" fill="url(#mm-gold)" />
          <rect x="26" y="44" width="68" height="6" rx="3" fill="#27272A" stroke="url(#mm-gold)" strokeWidth="1.5" />
          {/* Suit & Diamond Bowtie */}
          <path d="M26 106 L34 64 L60 76 L86 64 L94 106 Z" fill="#18181B" stroke="url(#mm-gold)" strokeWidth="2" />
          <polygon points="60,76 47,64 60,58 73,64" fill="#FFFFFF" />
          <polygon points="48,66 60,71 48,76" fill="url(#mm-gold)" />
          <polygon points="72,66 60,71 72,76" fill="url(#mm-gold)" />
          <circle cx="60" cy="71" r="4" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.2" />
          {/* Gold Coins */}
          <circle cx="26" cy="84" r="9" fill="url(#mm-gold)" stroke="#FEF9C3" strokeWidth="1.5" />
          <circle cx="94" cy="84" r="9" fill="url(#mm-gold)" stroke="#FEF9C3" strokeWidth="1.5" />
          <text x="26" y="88" textAnchor="middle" fill="#78350F" fontSize="11" fontWeight="900">$</text>
          <text x="94" y="88" textAnchor="middle" fill="#78350F" fontSize="11" fontWeight="900">$</text>
        </svg>
      );

    case 'legendary_dragon':
    case 'red_dragon': {
      const isRed = key === 'red_dragon';
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id={`dr-bg-${key}`} cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor={isRed ? '#7F1D1D' : '#4C1D95'} />
              <stop offset="65%" stopColor="#1E0B2C" />
              <stop offset="100%" stopColor="#090414" />
            </radialGradient>
            <linearGradient id={`dr-body-${key}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor={isRed ? '#FCA5A5' : '#FDE047'} />
              <stop offset="50%" stopColor={isRed ? '#DC2626' : '#F59E0B'} />
              <stop offset="100%" stopColor={isRed ? '#7F1D1D' : '#9333EA'} />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill={`url(#dr-bg-${key})`} />
          {/* Dragon wings */}
          <path d="M58 58 C34 38, 16 40, 14 60 C24 58, 30 68, 36 74 L56 68 Z" fill={`url(#dr-body-${key})`} opacity="0.88" />
          <path d="M62 58 C86 38, 104 40, 106 60 C96 58, 90 68, 84 74 L64 68 Z" fill={`url(#dr-body-${key})`} opacity="0.88" />
          {/* Dragon head & horns */}
          <path d="M44 24 L53 40 L60 32 L67 40 L76 24 L74 48 L80 62 L60 88 L40 62 L46 48 Z" fill={`url(#dr-body-${key})`} stroke="#FEF08A" strokeWidth="1.5" />
          {/* Fierce eyes */}
          <polygon points="48,54 57,58 51,61" fill="#FEF08A" />
          <polygon points="72,54 63,58 69,61" fill="#FEF08A" />
          {/* Flame breath */}
          <path d="M52 88 Q60 108 68 88 Q60 96 52 88 Z" fill="#FDE047" />
        </svg>
      );
    }

    case 'cobra':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id="cb-bg" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#064E3B" />
              <stop offset="70%" stopColor="#12102B" />
              <stop offset="100%" stopColor="#070515" />
            </radialGradient>
            <linearGradient id="cb-gold" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="55%" stopColor="#EAB308" />
              <stop offset="100%" stopColor="#854D0E" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill="url(#cb-bg)" />
          {/* Cobra hood */}
          <path d="M60 22 C86 22, 92 50, 74 72 C68 80, 76 92, 60 100 C44 92, 52 80, 46 72 C28 50, 34 22, 60 22 Z" fill="url(#cb-gold)" stroke="#FEF9C3" strokeWidth="1.5" />
          {/* Inner hood ribs */}
          <path d="M60 32 C74 32, 76 52, 66 68 L60 88 L54 68 C44 52, 46 32, 60 32 Z" fill="#713F12" />
          {/* Eyes & forked tongue */}
          <circle cx="52" cy="44" r="3.5" fill="#10B981" stroke="#ECFDF5" strokeWidth="1" />
          <circle cx="68" cy="44" r="3.5" fill="#10B981" stroke="#ECFDF5" strokeWidth="1" />
          <path d="M60 56 L60 66 L56 71 M60 66 L64 71" stroke="#F43F5E" strokeWidth="2.2" fill="none" strokeLinecap="round" />
        </svg>
      );

    case 'dinosaur':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id="dn-bg" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#14532D" />
              <stop offset="70%" stopColor="#140D2C" />
              <stop offset="100%" stopColor="#080514" />
            </radialGradient>
            <linearGradient id="dn-skin" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#4ADE80" />
              <stop offset="55%" stopColor="#16A34A" />
              <stop offset="100%" stopColor="#14532D" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill="url(#dn-bg)" />
          <path d="M36 96 L42 62 C40 42, 52 28, 72 28 L92 34 L88 48 L68 48 L86 58 L80 66 L62 62 L66 96 Z" fill="url(#dn-skin)" stroke="#BBF7D0" strokeWidth="1.5" />
          {/* Crown */}
          <path d="M52 28 L55 17 L62 24 L69 17 L72 28 Z" fill="#FACC15" stroke="#FEF9C3" strokeWidth="1" />
          <circle cx="67" cy="37" r="3.2" fill="#FEF08A" />
          {/* Teeth */}
          <path d="M72 48 L75 53 L78 48 L81 53 L84 48" fill="#FFFFFF" />
        </svg>
      );

    case 'rolls_royce':
    case 'car_race': {
      const isRace = key === 'car_race';
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id={`rr-bg-${key}`} cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor={isRace ? '#7C2D12' : '#1E293B'} />
              <stop offset="70%" stopColor="#130A26" />
              <stop offset="100%" stopColor="#070412" />
            </radialGradient>
            <linearGradient id={`rr-metal-${key}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="50%" stopColor={isRace ? '#EF4444' : '#94A3B8'} />
              <stop offset="100%" stopColor={isRace ? '#991B1B' : '#334155'} />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill={`url(#rr-bg-${key})`} />
          {/* Car silhouette */}
          <path d="M18 76 L26 52 L44 38 L76 38 L94 52 L102 76 L98 86 L22 86 Z" fill={`url(#rr-metal-${key})`} stroke="#FDE047" strokeWidth="1.6" />
          {/* Windshield */}
          <path d="M46 42 L74 42 L84 54 L36 54 Z" fill="#0F172A" stroke="#38BDF8" strokeWidth="1" />
          {/* Front Grille */}
          <rect x="48" y="58" width="24" height="22" rx="3" fill="#E2E8F0" stroke="#F59E0B" strokeWidth="1.5" />
          <line x1="54" y1="58" x2="54" y2="80" stroke="#475569" strokeWidth="1.5" />
          <line x1="60" y1="58" x2="60" y2="80" stroke="#475569" strokeWidth="1.5" />
          <line x1="66" y1="58" x2="66" y2="80" stroke="#475569" strokeWidth="1.5" />
          {/* Glowing headlights */}
          <rect x="24" y="62" width="18" height="8" rx="4" fill="#FEF08A" />
          <rect x="78" y="62" width="18" height="8" rx="4" fill="#FEF08A" />
          {/* Hood ornament */}
          <path d="M55 34 L60 22 L65 34 Z" fill="#FDE047" />
        </svg>
      );
    }

    case 'fire_tiger':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id="ft-bg" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#9A3412" />
              <stop offset="68%" stopColor="#260A1E" />
              <stop offset="100%" stopColor="#0C0412" />
            </radialGradient>
            <linearGradient id="ft-fur" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FDE047" />
              <stop offset="50%" stopColor="#F97316" />
              <stop offset="100%" stopColor="#B91C1C" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill="url(#ft-bg)" />
          <path d="M28 42 L38 22 L52 34 L68 34 L82 22 L92 42 L94 68 L76 92 L60 98 L44 92 L26 68 Z" fill="url(#ft-fur)" stroke="#FEF08A" strokeWidth="1.6" />
          {/* Tiger stripes */}
          <path d="M54 34 L60 48 L66 34" fill="#450A0A" />
          <path d="M28 56 L42 60 L30 66" fill="#450A0A" />
          <path d="M92 56 L78 60 L90 66" fill="#450A0A" />
          {/* Blazing eyes */}
          <polygon points="40,56 54,60 44,64" fill="#FEF9C3" />
          <polygon points="80,56 66,60 76,64" fill="#FEF9C3" />
          <polygon points="54,74 66,74 60,81" fill="#450A0A" />
        </svg>
      );

    case 'king_throne_gift':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id="kt-bg" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#581C87" />
              <stop offset="70%" stopColor="#1B082E" />
              <stop offset="100%" stopColor="#090314" />
            </radialGradient>
            <linearGradient id="kt-gold" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="50%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#92400E" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill="url(#kt-bg)" />
          {/* Throne backrest */}
          <path d="M36 28 C36 16, 84 16, 84 28 L82 76 L38 76 Z" fill="#991B1B" stroke="url(#kt-gold)" strokeWidth="4" />
          {/* Crown crest */}
          <path d="M46 28 L52 16 L60 25 L68 16 L74 28 Z" fill="url(#kt-gold)" />
          {/* Seat & armrests */}
          <rect x="26" y="64" width="14" height="32" rx="4" fill="url(#kt-gold)" />
          <rect x="80" y="64" width="14" height="32" rx="4" fill="url(#kt-gold)" />
          <rect x="36" y="72" width="48" height="14" rx="3" fill="#DC2626" stroke="url(#kt-gold)" strokeWidth="2" />
          <rect x="32" y="86" width="56" height="14" rx="4" fill="url(#kt-gold)" />
          {/* Center gem */}
          <polygon points="60,42 68,52 60,62 52,52" fill="#38BDF8" stroke="#FEF9C3" strokeWidth="1.5" />
        </svg>
      );

    case 'legendary_thunder_jet':
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id="tj-bg" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#1E3A8A" />
              <stop offset="70%" stopColor="#0F1035" />
              <stop offset="100%" stopColor="#060718" />
            </radialGradient>
            <linearGradient id="tj-body" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#F8FAFC" />
              <stop offset="50%" stopColor="#60A5FA" />
              <stop offset="100%" stopColor="#1D4ED8" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill="url(#tj-bg)" />
          {/* Lightning bolts */}
          <path d="M22 28 L38 42 L30 46 L44 62" stroke="#FDE047" strokeWidth="3" fill="none" strokeLinecap="round" />
          <path d="M98 28 L82 42 L90 46 L76 62" stroke="#38BDF8" strokeWidth="3" fill="none" strokeLinecap="round" />
          {/* Fighter Jet */}
          <path d="M60 16 L70 46 L102 72 L96 80 L68 72 L66 92 L78 100 L60 96 L42 100 L54 92 L52 72 L24 80 L18 72 L50 46 Z" fill="url(#tj-body)" stroke="#E0F2FE" strokeWidth="1.4" />
          <ellipse cx="60" cy="46" rx="5" ry="12" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1" />
        </svg>
      );

    case 'queen':
    case 'business_queen': {
      const isBiz = key === 'business_queen';
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id={`qn-bg-${key}`} cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor={isBiz ? '#831843' : '#701A75'} />
              <stop offset="70%" stopColor="#1F082E" />
              <stop offset="100%" stopColor="#090315" />
            </radialGradient>
            <linearGradient id={`qn-gold-${key}`} x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="50%" stopColor="#F472B6" />
              <stop offset="100%" stopColor="#D97706" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill={`url(#qn-bg-${key})`} />
          <path d="M22 76 L32 38 L50 56 L60 26 L70 56 L88 38 L98 76 Z" fill={`url(#qn-gold-${key})`} stroke="#FEF9C3" strokeWidth="1.8" />
          <rect x="24" y="76" width="72" height="14" rx="5" fill="#F59E0B" stroke="#FEF08A" strokeWidth="1.5" />
          <circle cx="60" cy="24" r="5" fill="#F43F5E" stroke="#FFFFFF" strokeWidth="1.5" />
          <circle cx="32" cy="36" r="4" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.2" />
          <circle cx="88" cy="36" r="4" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.2" />
          <polygon points="60,54 68,64 60,74 52,64" fill={isBiz ? '#38BDF8' : '#FB7185'} stroke="#FFFFFF" strokeWidth="1.4" />
        </svg>
      );
    }

    default:
      return (
        <svg viewBox="0 0 120 120" className="w-full h-full">
          <defs>
            <radialGradient id="lg-def-bg" cx="50%" cy="45%" r="60%">
              <stop offset="0%" stopColor="#581C87" />
              <stop offset="70%" stopColor="#1E0B36" />
              <stop offset="100%" stopColor="#090415" />
            </radialGradient>
            <linearGradient id="lg-def-g" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0%" stopColor="#FEF08A" />
              <stop offset="50%" stopColor="#F59E0B" />
              <stop offset="100%" stopColor="#B45309" />
            </linearGradient>
          </defs>
          <rect width="120" height="120" fill="url(#lg-def-bg)" />
          <polygon points="60,18 72,44 100,48 79,67 84,96 60,82 36,96 41,67 20,48 48,44" fill="url(#lg-def-g)" stroke="#FEF9C3" strokeWidth="1.8" />
          <polygon points="60,40 69,56 60,72 51,56" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="1.2" />
        </svg>
      );
  }
}
