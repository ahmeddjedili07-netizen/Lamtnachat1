import React, { useEffect, useRef, useState } from 'react';
import { FileCode2, Loader2, RotateCw } from 'lucide-react';
import SVGA from 'svgaplayerweb';
import { resolveStorageProxyOrDirect } from '../lib/apiConfig';
import {
  getHotMediaUrl,
  resolveEncryptedOrStreamUrl,
} from '../services/secureMediaCache';

interface SvgaPlayerProps {
  url: string;
  className?: string;
  loops?: number;
  contentMode?: 'Fill' | 'AspectFill' | 'AspectFit';
  alt?: string;
  hideLoader?: boolean;
  fullResolution?: boolean;
  onReady?: () => void;
  onFinished?: () => void;
}

const WESSAL_STORAGE_PREFIX =
  'https://firebasestorage.googleapis.com/v0/b/wisallive-ee1d3.firebasestorage.app/o/';

function resolvePlayableSvgaUrl(rawUrl: string): string {
  if (rawUrl.startsWith(WESSAL_STORAGE_PREFIX)) {
    return resolveStorageProxyOrDirect(
      `/api/storage-svga?url=${encodeURIComponent(rawUrl)}`,
      rawUrl,
    );
  }
  return rawUrl;
}

function getSvgaRuntime(): typeof SVGA {
  const mod = SVGA as unknown as { default?: typeof SVGA; Player?: typeof SVGA.Player; Parser?: typeof SVGA.Parser };
  if (mod && typeof mod.Player === 'function' && typeof mod.Parser === 'function') {
    return SVGA;
  }
  if (mod?.default && typeof mod.default.Player === 'function') {
    return mod.default;
  }
  if (typeof window !== 'undefined' && (window as unknown as { SVGA?: typeof SVGA }).SVGA) {
    return (window as unknown as { SVGA: typeof SVGA }).SVGA;
  }
  return SVGA;
}

/**
 * Renders animated .svga assets inline on a canvas using svgaplayerweb.
 * Uses encrypted local device cache (IndexedDB + AES-GCM) for 0ms repeat loads.
 */
export const SvgaPlayer: React.FC<SvgaPlayerProps> = ({
  url,
  className = 'w-full h-full',
  loops = 0,
  contentMode = 'AspectFit',
  alt = 'SVGA',
  hideLoader = false,
  fullResolution = false,
  onReady,
  onFinished,
}) => {
  const stageRef = useRef<HTMLDivElement | null>(null);
  const onReadyRef = useRef(onReady);
  const onFinishedRef = useRef(onFinished);
  onReadyRef.current = onReady;
  onFinishedRef.current = onFinished;
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retryKey, setRetryKey] = useState(0);

  useEffect(() => {
    const stageEl = stageRef.current;
    if (!stageEl || !url) return;

    let cancelled = false;
    setStatus('loading');
    stageEl.innerHTML = '';

    const svga = getSvgaRuntime();
    const player = new svga.Player(stageEl as unknown as string);
    const parser = new svga.Parser();
    player.loops = loops;
    player.clearsAfterStop = false;
    player.setContentMode(contentMode);
    player.setClipsToBounds(false);
    player.onFinished(() => {
      if (!cancelled) onFinishedRef.current?.();
    });

    const triggerResize = () => {
      try {
        const internal = player as unknown as { _resize?: () => void };
        internal._resize?.();
      } catch {
        // Ignore resize errors
      }
    };

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => {
        if (!cancelled) triggerResize();
      });
      resizeObserver.observe(stageEl);
    }

    const proxiedUrl = resolvePlayableSvgaUrl(url);
    const hasDistinctFallback = proxiedUrl !== url;

    const loadUrl = (targetUrl: string, fallbackUrl: string | null) => {
      parser.load(
        targetUrl,
        (videoItem) => {
          if (cancelled) return;
          try {
            player.setVideoItem(videoItem);
            player.setContentMode(contentMode);
            triggerResize();
            player.startAnimation();
            requestAnimationFrame(() => {
              if (!cancelled) triggerResize();
            });
            setStatus('ready');
            onReadyRef.current?.();
          } catch {
            if (fallbackUrl) {
              loadUrl(fallbackUrl, fallbackUrl !== url ? url : null);
            } else {
              setStatus('error');
              onReadyRef.current?.();
            }
          }
        },
        () => {
          if (cancelled) return;
          if (fallbackUrl) {
            loadUrl(fallbackUrl, fallbackUrl !== url ? url : null);
          } else {
            setStatus('error');
            onReadyRef.current?.();
          }
        },
      );
    };

    const hot = getHotMediaUrl(url);
    if (hot) {
      loadUrl(hot, proxiedUrl);
    } else {
      void resolveEncryptedOrStreamUrl(url, proxiedUrl, 'application/octet-stream', true).then(
        (resolved) => {
          if (cancelled) return;
          const nextFallback = resolved.fromCache
            ? proxiedUrl
            : hasDistinctFallback
              ? url
              : null;
          loadUrl(resolved.url, nextFallback);
        },
      );
    }

    return () => {
      cancelled = true;
      resizeObserver?.disconnect();
      try {
        player.stopAnimation(true);
        player.clear();
      } catch {
        // Ignore teardown errors on unmounted container
      }
      stageEl.innerHTML = '';
    };
  }, [url, loops, contentMode, fullResolution, retryKey]);

  return (
    <div
      className={`relative overflow-hidden ${className}`}
      aria-label={alt}
    >
      <div
        ref={stageRef}
        dir="ltr"
        className={`relative w-full h-full [&_canvas]:!max-w-none [&_canvas]:!max-h-none [&_canvas]:!w-auto [&_canvas]:!h-auto [&_canvas]:absolute [&_canvas]:top-0 [&_canvas]:left-0 ${
          status === 'ready' ? 'opacity-100' : 'opacity-0'
        } transition-opacity duration-200`}
      />
      {status === 'loading' && !hideLoader && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-amber-200/80">
          <Loader2 className="w-5 h-5 animate-spin" />
          <span className="text-[10px] font-mono">SVGA</span>
        </div>
      )}
      {status === 'error' && !hideLoader && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setRetryKey((k) => k + 1);
          }}
          className="absolute inset-0 flex flex-col items-center justify-center gap-1 text-center text-amber-200/85 hover:text-amber-100 p-1 cursor-pointer"
        >
          <FileCode2 className="w-6 h-6 text-amber-300" />
          <span className="inline-flex items-center gap-1 text-[10px] font-semibold">
            <RotateCw className="w-3 h-3" />
            إعادة
          </span>
        </button>
      )}
    </div>
  );
};
