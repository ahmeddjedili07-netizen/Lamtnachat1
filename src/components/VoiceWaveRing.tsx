import React from 'react';
import { SvgaPlayer } from './SvgaPlayer';
import type { WessalAssetKind } from '../services/wessalStorage';

interface VoiceWaveRingProps {
  url: string;
  kind?: WessalAssetKind;
  alt?: string;
  className?: string;
}

/**
 * Renders animated voice wave rings (supports both .svga animations and animated .webp/.png halos).
 * Never presents voice waves as static images.
 */
export const VoiceWaveRing: React.FC<VoiceWaveRingProps> = ({
  url,
  kind,
  alt = 'موجة صوتية متحركة',
  className = 'w-full h-full',
}) => {
  const isSvga = kind === 'svga' || url.toLowerCase().includes('.svga');

  if (isSvga) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <SvgaPlayer url={url} alt={alt} hideLoader className="w-full h-full" />
      </div>
    );
  }

  return (
    <div className={`relative flex items-center justify-center ${className}`}>
      <img
        src={url}
        alt={alt}
        referrerPolicy="no-referrer"
        className="w-full h-full object-contain animate-voice-wave-spin"
      />
    </div>
  );
};
