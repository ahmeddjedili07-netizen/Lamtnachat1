import React from 'react';
import { SvgaPlayer } from './SvgaPlayer';
import { AlphaVideoPlayer } from './AlphaVideoPlayer';
import type { WessalAssetKind } from '../services/wessalStorage';

interface VoiceWaveRingProps {
  url: string;
  kind?: WessalAssetKind;
  alt?: string;
  className?: string;
}

/**
 * Renders animated voice wave rings (supports .svga, .mp4/.webm alpha video, and animated .webp/.png halos).
 * Never presents voice waves as static or broken images.
 */
export const VoiceWaveRing: React.FC<VoiceWaveRingProps> = ({
  url,
  kind,
  alt = 'موجة صوتية متحركة',
  className = 'w-full h-full',
}) => {
  const lower = (url || '').toLowerCase().split('?')[0];
  const isSvga = kind === 'svga' || lower.endsWith('.svga');
  const isVideo =
    kind === 'video' ||
    lower.endsWith('.mp4') ||
    lower.endsWith('.m4v') ||
    lower.endsWith('.webm') ||
    lower.endsWith('.mov');

  if (isSvga) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <SvgaPlayer url={url} alt={alt} hideLoader className="w-full h-full" />
      </div>
    );
  }

  if (isVideo) {
    return (
      <div className={`relative flex items-center justify-center ${className}`}>
        <AlphaVideoPlayer url={url} alt={alt} loop muted hideLoader maxWidth={240} className="w-full h-full" />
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
