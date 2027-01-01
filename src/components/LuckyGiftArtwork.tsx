import React from 'react';
import { LUCKY_GIFT_BY_ID, type LuckyGiftId } from '../types/luckyGifts';

interface LuckyGiftArtworkProps {
  giftId: string;
  className?: string;
  alt?: string;
}

/**
 * Renders the 8 official user-uploaded transparent PNG Lucky Gift artworks directly.
 * Zero fake emojis, zero placeholder SVGs, zero boxy white backgrounds.
 */
export const LuckyGiftArtwork: React.FC<LuckyGiftArtworkProps> = ({
  giftId,
  className = 'w-12 h-12',
  alt,
}) => {
  const meta = LUCKY_GIFT_BY_ID[giftId as LuckyGiftId];
  if (!meta) return null;

  return (
    <img
      src={meta.imagePath}
      alt={alt || meta.nameAr}
      draggable={false}
      className={`${className} object-contain select-none drop-shadow-[0_4px_12px_rgba(255,215,0,0.3)]`}
    />
  );
};
