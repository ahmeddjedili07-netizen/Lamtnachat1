import React, { useEffect, useState } from 'react';
import { SvgaPlayer } from './SvgaPlayer';
import { AlphaVideoPlayer } from './AlphaVideoPlayer';
import { useResolvedMediaUrl } from '../services/firestoreMediaStore';

interface AvatarProps {
  src?: string;
  alt: string;
  initials?: string;
  hue?: string;
  sizeClass?: string;
  ringClass?: string;
  className?: string;
  frameUrl?: string;
  frameKind?: 'svga' | 'video' | 'image';
  animateFrame?: boolean;
}

function inferFrameKind(url: string, explicit?: 'svga' | 'video' | 'image'): 'svga' | 'video' | 'image' {
  if (explicit) return explicit;
  const lower = url.toLowerCase();
  if (lower.includes('.svga')) return 'svga';
  if (lower.includes('.mp4') || lower.includes('.webm') || lower.includes('.mov')) return 'video';
  return 'image';
}

export const AvatarCircle: React.FC<AvatarProps> = ({
  src,
  alt,
  initials = 'م',
  hue = 'from-purple-600 to-indigo-950',
  sizeClass = 'w-12 h-12',
  ringClass = 'border border-white/40',
  className = '',
  frameUrl,
  frameKind,
  animateFrame = false,
}) => {
  const resolvedSrc = useResolvedMediaUrl(src);
  const [failed, setFailed] = useState(false);
  const [retryCount, setRetryCount] = useState(0);

  useEffect(() => {
    setFailed(false);
    setRetryCount(0);
  }, [resolvedSrc]);

  const innerAvatar = (
    <div
      className={`relative rounded-full overflow-hidden shrink-0 flex items-center justify-center bg-gradient-to-br ${hue} ${
        frameUrl ? 'w-full h-full' : sizeClass
      } ${frameUrl ? '' : ringClass} ${frameUrl ? '' : className}`}
    >
      {resolvedSrc && !failed ? (
        <img
          key={`${resolvedSrc}_${retryCount}`}
          src={resolvedSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => {
            if (retryCount < 1 && !resolvedSrc.startsWith('blob:')) {
              window.setTimeout(() => setRetryCount((c) => c + 1), 600);
            } else {
              setFailed(true);
            }
          }}
          className="w-full h-full object-cover object-top"
        />
      ) : (
        <span className="font-bold text-white select-none text-sm sm:text-base">{initials}</span>
      )}
    </div>
  );

  if (!frameUrl) {
    return innerAvatar;
  }

  const resolvedKind = inferFrameKind(frameUrl, frameKind);

  return (
    <div className={`relative inline-flex items-center justify-center shrink-0 ${sizeClass} ${className}`}>
      {innerAvatar}
      <div className="pointer-events-none absolute -inset-[24%] z-20 flex items-center justify-center">
        {resolvedKind === 'svga' && animateFrame ? (
          <SvgaPlayer
            url={frameUrl}
            className="w-full h-full"
            contentMode="AspectFit"
            hideLoader
            alt="إطار"
          />
        ) : resolvedKind === 'video' && animateFrame ? (
          <AlphaVideoPlayer
            url={frameUrl}
            className="w-full h-full"
            loop
            muted
            maxWidth={256}
            hideLoader
            alt="إطار"
          />
        ) : resolvedKind === 'image' ? (
          <img
            src={frameUrl}
            alt="إطار"
            referrerPolicy="no-referrer"
            className="w-full h-full object-contain"
          />
        ) : (
          <div className="w-[82%] h-[82%] rounded-full border-2 border-[#FFD700]/85 shadow-[0_0_12px_rgba(255,215,0,0.55)]" />
        )}
      </div>
    </div>
  );
};

export const RoyalImage: React.FC<{
  src?: string;
  alt: string;
  className?: string;
  fallbackClassName?: string;
}> = ({
  src,
  alt,
  className = '',
  fallbackClassName = 'bg-gradient-to-br from-[#3B0A10] via-[#1A0826] to-[#0B0614]',
}) => {
  const resolvedSrc = useResolvedMediaUrl(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setFailed(false);
  }, [resolvedSrc]);

  if (!resolvedSrc || failed) {
    return <div className={`${className} ${fallbackClassName}`} aria-label={alt} />;
  }
  return (
    <img
      src={resolvedSrc}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
};
