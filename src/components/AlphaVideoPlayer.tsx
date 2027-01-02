import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { resolveStorageProxyOrDirect } from '../lib/apiConfig';
import {
  enqueueEncryptedMediaPrefetch,
  getHotMediaUrl,
  resolveEncryptedOrStreamUrl,
  setGiftPlaybackBusy,
} from '../services/secureMediaCache';

interface AlphaVideoPlayerProps {
  url: string;
  /** Optional separate audio.mp3 track that stays frame-locked with the video clock. */
  companionAudioUrl?: string;
  className?: string;
  alt?: string;
  loop?: boolean;
  muted?: boolean;
  maxWidth?: number;
  fullScreen?: boolean;
  hideLoader?: boolean;
  /** Optional static preview image shown while loading or if video decode fails on restricted devices. */
  fallbackImageUrl?: string;
  onEnded?: () => void;
  onReady?: () => void;
  onLayoutDetected?: (isPackedAlpha: boolean) => void;
}

const WESSAL_STORAGE_PREFIX =
  'https://firebasestorage.googleapis.com/v0/b/wisallive-ee1d3.firebasestorage.app/o/';

export function resolveProxiedMediaUrl(rawUrl: string): string {
  // Firebase Storage serves Access-Control-Allow-Origin: * with native Range streaming.
  // Streaming directly avoids AI Studio preview proxy 302 redirects/stalls on large alpha MP4s.
  return rawUrl;
}

function buildProxyFallbackUrl(rawUrl: string): string {
  if (rawUrl.startsWith(WESSAL_STORAGE_PREFIX)) {
    return resolveStorageProxyOrDirect(
      `/api/storage-media?url=${encodeURIComponent(rawUrl)}`,
      rawUrl,
    );
  }
  return rawUrl;
}

export interface AlphaLayout {
  rgbX: number;
  rgbY: number;
  rgbW: number;
  rgbH: number;
  alphaX: number;
  alphaY: number;
  alphaW: number;
  alphaH: number;
  /** True when the grayscale alpha matte is on the left or top instead of right/bottom. */
  alphaFirst: boolean;
}

export interface NormalizedAlphaLayout {
  rgbX: number;
  rgbY: number;
  rgbW: number;
  rgbH: number;
  alphaX: number;
  alphaY: number;
  alphaW: number;
  alphaH: number;
  alphaFirst: boolean;
}

const normalizedAlphaLayoutCache = new Map<string, NormalizedAlphaLayout | 'non-alpha'>();

export function setCachedAlphaLayout(
  url: string,
  layout: AlphaLayout,
  frameW: number,
  frameH: number,
): void {
  if (!url || frameW <= 0 || frameH <= 0) return;
  normalizedAlphaLayoutCache.set(url, {
    rgbX: layout.rgbX / frameW,
    rgbY: layout.rgbY / frameH,
    rgbW: layout.rgbW / frameW,
    rgbH: layout.rgbH / frameH,
    alphaX: layout.alphaX / frameW,
    alphaY: layout.alphaY / frameH,
    alphaW: layout.alphaW / frameW,
    alphaH: layout.alphaH / frameH,
    alphaFirst: layout.alphaFirst,
  });
}

export function setCachedNonAlpha(url: string): void {
  if (!url) return;
  normalizedAlphaLayoutCache.set(url, 'non-alpha');
}

export function getCachedAlphaLayoutNormalized(url: string): NormalizedAlphaLayout | null {
  const entry = normalizedAlphaLayoutCache.get(url);
  if (!entry || entry === 'non-alpha') return null;
  return entry;
}

export function getCachedAlphaLayout(
  url: string,
  videoW: number,
  videoH: number,
): AlphaLayout | null {
  const n = getCachedAlphaLayoutNormalized(url);
  if (!n || videoW <= 0 || videoH <= 0) return null;
  return {
    rgbX: Math.round(n.rgbX * videoW),
    rgbY: Math.round(n.rgbY * videoH),
    rgbW: Math.max(1, Math.round(n.rgbW * videoW)),
    rgbH: Math.max(1, Math.round(n.rgbH * videoH)),
    alphaX: Math.round(n.alphaX * videoW),
    alphaY: Math.round(n.alphaY * videoH),
    alphaW: Math.max(1, Math.round(n.alphaW * videoW)),
    alphaH: Math.max(1, Math.round(n.alphaH * videoH)),
    alphaFirst: n.alphaFirst,
  };
}

export function isCachedNonAlpha(url: string): boolean {
  return normalizedAlphaLayoutCache.get(url) === 'non-alpha';
}

// ============================================================================
// Shared Gesture-Unlocked Companion Audio & Zero-Wait Gift Media Preloader
// ============================================================================
let sharedCompanionAudioEl: HTMLAudioElement | null = null;
const preloadedMediaUrls = new Set<string>();
let activePreloadVideo: HTMLVideoElement | null = null;
let activePreloadAudio: HTMLAudioElement | null = null;

function getSharedCompanionAudio(): HTMLAudioElement | null {
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null;
  if (!sharedCompanionAudioEl) {
    const a = new Audio();
    a.crossOrigin = 'anonymous';
    a.preload = 'auto';
    sharedCompanionAudioEl = a;
  }
  return sharedCompanionAudioEl;
}

/**
 * Call synchronously inside the user's "إرسال" / Preview click handler so iOS Safari
 * unlocks the companion audio element under the user activation gesture.
 */
export function unlockGiftAudioGesture(audioUrl?: string): void {
  if (typeof window === 'undefined') return;
  try {
    const AudioCtx =
      window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (AudioCtx) {
      const ctx = new AudioCtx();
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }
      window.setTimeout(() => {
        void ctx.close().catch(() => {});
      }, 150);
    }
  } catch {
    // ignore
  }

  const audio = getSharedCompanionAudio();
  if (!audio) return;
  try {
    audio.pause();
    audio.currentTime = 0;
    if (audioUrl) {
      const targetSrc = getHotMediaUrl(audioUrl) || resolveProxiedMediaUrl(audioUrl);
      if (audio.src !== targetSrc && !audio.src.endsWith(targetSrc)) {
        audio.src = targetSrc;
      }
      audio.muted = true;
      audio.volume = 1;
      const p = audio.play();
      if (p && typeof p.then === 'function') {
        p.then(() => {
          audio.pause();
          audio.currentTime = 0;
          audio.muted = false;
        }).catch(() => {
          audio.muted = false;
        });
      }
    }
  } catch {
    // ignore
  }
}

/**
 * Downloads & encrypts a selected gift's MP4 & optional audio.mp3 into the local device vault
 * while the user is browsing the gift tray, so pressing "إرسال" starts playback in 0ms!
 */
export function preloadGiftMedia(videoUrl?: string, audioUrl?: string): void {
  if (typeof document === 'undefined') return;

  if (audioUrl) {
    const proxiedAudio = resolveProxiedMediaUrl(audioUrl);
    enqueueEncryptedMediaPrefetch(audioUrl, proxiedAudio, 'audio/mpeg', true);
    if (!preloadedMediaUrls.has(proxiedAudio)) {
      preloadedMediaUrls.add(proxiedAudio);
      try {
        if (!activePreloadAudio) {
          activePreloadAudio = document.createElement('audio');
          activePreloadAudio.crossOrigin = 'anonymous';
          activePreloadAudio.preload = 'auto';
        }
        activePreloadAudio.src = getHotMediaUrl(audioUrl) || proxiedAudio;
        activePreloadAudio.load();
      } catch {
        // ignore
      }
    }
  }

  if (videoUrl) {
    const proxied = resolveProxiedMediaUrl(videoUrl);
    enqueueEncryptedMediaPrefetch(videoUrl, proxied, 'video/mp4', true);
    if (!preloadedMediaUrls.has(proxied)) {
      preloadedMediaUrls.add(proxied);
      try {
        if (!activePreloadVideo) {
          activePreloadVideo = document.createElement('video');
          activePreloadVideo.crossOrigin = 'anonymous';
          activePreloadVideo.muted = true;
          activePreloadVideo.playsInline = true;
          activePreloadVideo.preload = 'auto';
        }
        activePreloadVideo.src = getHotMediaUrl(videoUrl) || proxied;
        activePreloadVideo.load();
      } catch {
        // ignore
      }
    }
  }
}

interface RegionStats {
  avgSat: number;
  maxSat: number;
  avgLuma: number;
  brightRatio: number;
  darkRatio: number;
  highSatRatio: number;
}

function measureRegionStats(
  data: Uint8ClampedArray,
  w: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  step = 2,
): RegionStats {
  let satSum = 0;
  let maxSat = 0;
  let lumaSum = 0;
  let brightCount = 0;
  let darkCount = 0;
  let highSatCount = 0;
  let count = 0;

  const sx = Math.max(0, Math.floor(x0));
  const ex = Math.min(w, Math.floor(x1));
  const sy = Math.max(0, Math.floor(y0));
  const ey = Math.floor(y1);

  for (let y = sy; y < ey; y += step) {
    const rowOff = y * w * 4;
    for (let x = sx; x < ex; x += step) {
      const i = rowOff + x * 4;
      const r = data[i];
      const g = data[i + 1];
      const b = data[i + 2];
      const sat = Math.abs(r - g) + Math.abs(g - b) + Math.abs(r - b);
      const luma = (r + g + b) / 3;
      satSum += sat;
      if (sat > maxSat) maxSat = sat;
      if (sat > 28) highSatCount++;
      lumaSum += luma;
      if (luma > 18) brightCount++;
      if (luma <= 24) darkCount++;
      count++;
    }
  }

  if (count === 0) {
    return { avgSat: 0, maxSat: 0, avgLuma: 0, brightRatio: 0, darkRatio: 0, highSatRatio: 0 };
  }
  return {
    avgSat: satSum / count,
    maxSat,
    avgLuma: lumaSum / count,
    brightRatio: brightCount / count,
    darkRatio: darkCount / count,
    highSatRatio: highSatCount / count,
  };
}

/**
 * Verifies that a region behaves like a genuine grayscale alpha matte channel:
 * - Has visible opaque foreground pixels (brightRatio > 0.015)
 * - Has genuine transparent/dark background pixels (darkRatio > 0.02) — prevents slicing
 *   opaque white/marble full-screen portrait videos like Legendary Lion!
 * - Is genuinely grayscale (almost zero colorful pixels with sat > 28)
 */
function isTrueAlphaMatte(stats: RegionStats, maxAvgSat = 11.0, maxHighSatRatio = 0.05): boolean {
  return (
    stats.brightRatio > 0.008 &&
    stats.darkRatio > 0.01 &&
    stats.avgSat < maxAvgSat &&
    stats.highSatRatio < maxHighSatRatio
  );
}

function measureVerticalSeamContrast(
  data: Uint8ClampedArray,
  w: number,
  h: number,
  seamX: number,
): number {
  if (seamX < 4 || seamX > w - 5) return 0;
  let diffSum = 0;
  let count = 0;
  const step = Math.max(1, Math.floor(h / 48));
  for (let y = 4; y < h - 4; y += step) {
    const rowOff = y * w * 4;
    const li = rowOff + (seamX - 2) * 4;
    const ri = rowOff + (seamX + 2) * 4;
    const d =
      Math.abs(data[li] - data[ri]) +
      Math.abs(data[li + 1] - data[ri + 1]) +
      Math.abs(data[li + 2] - data[ri + 2]);
    diffSum += d;
    count++;
  }
  return count > 0 ? diffSum / count : 0;
}

/**
 * Detects ALL packed MP4 Alpha layouts while strictly protecting standard full-screen
 * non-alpha portrait videos (like 9:16 Legendary Lion / Iron Man) from false half-screen splits:
 *   - Alpha on LEFT,  RGB on RIGHT (1:1 or 1:2 — billionaire_car, Algeria, Yemen, etc.)
 *   - RGB on LEFT,    Alpha on RIGHT (1:1 or 2:1)
 *   - Alpha on TOP,   RGB on BOTTOM (50/50 vertical stack)
 *   - RGB on TOP,     Alpha on BOTTOM (50/50 vertical stack)
 */
export function detectPackedAlphaLayout(
  data: Uint8ClampedArray,
  w: number,
  h: number,
): AlphaLayout | null {
  if (w < 64 || h < 64) return null;

  const aspect = w / h;
  const rowStart = Math.floor(h * 0.04);
  const rowEnd = Math.floor(h * 0.96);
  const halfH = Math.floor(h * 0.5);

  // Priority check: 2:1 VAP / YYEVA packed alpha (2/3 full-height RGB + 1/3 half-height Alpha with solid black bottom padding).
  // Note: Tall phone-portrait VAP room entries (e.g. 9:19.5 RGB + 1/2-width alpha) have total aspect ~0.58–0.75,
  // so this high-precision check runs down to aspect >= 0.45 with strict black-bottom + grayscale-top + seam verification.
  if (aspect >= 0.45) {
    const findBestSeamX = (minRatio: number, maxRatio: number, fallbackX: number): { x: number; score: number } => {
      const startX = Math.max(8, Math.floor(w * minRatio));
      const endX = Math.min(w - 8, Math.floor(w * maxRatio));
      let bestX = fallbackX;
      let bestScore = -1;
      for (let x = startX; x <= endX; x += 2) {
        const score = measureVerticalSeamContrast(data, w, h, x);
        if (score > bestScore) {
          bestScore = score;
          bestX = x;
        }
      }
      return { x: bestX, score: bestScore };
    };

    const topMatteEndY = Math.max(12, Math.floor(h * 0.46));
    const botPadStartY = Math.min(h - 12, Math.floor(h * 0.60));

    // 2:1 VAP with RGB on LEFT (~2/3) and Alpha on RIGHT (~1/3, top half matte + bottom half solid black)
    const rightSeam = findBestSeamX(0.58, 0.72, Math.floor((w * 2) / 3));
    const splitRightX = rightSeam.score > 14 ? rightSeam.x : Math.floor((w * 2) / 3);
    if (splitRightX >= 16 && w - splitRightX >= 16) {
      const alphaRight13Top = measureRegionStats(data, w, splitRightX + 4, 4, w - 4, topMatteEndY, 3);
      const alphaRight13Bot = measureRegionStats(data, w, splitRightX + 4, botPadStartY, w - 4, h - 4, 3);
      const rightThirdHalfPad =
        alphaRight13Bot.avgLuma < 10 &&
        alphaRight13Bot.brightRatio < 0.02 &&
        alphaRight13Bot.avgSat < 5 &&
        alphaRight13Top.avgLuma > 6 &&
        alphaRight13Top.brightRatio > 0.015;
      if (rightThirdHalfPad) {
        const rgbLeft23 = measureRegionStats(data, w, 4, rowStart, splitRightX - 4, rowEnd, 3);
        const rgbLeft23Bot = measureRegionStats(data, w, 4, botPadStartY, splitRightX - 4, h - 4, 3);
        const hasDistinctRgb =
          rgbLeft23.avgSat > 3.0 &&
          rgbLeft23.maxSat > 14 &&
          (rightSeam.score > 12 || rgbLeft23Bot.avgLuma > 8 || alphaRight13Top.avgLuma > 35);
        if (
          alphaRight13Top.avgSat < 14 &&
          alphaRight13Top.highSatRatio < 0.04 &&
          hasDistinctRgb
        ) {
          const safeRgbW = Math.max(16, splitRightX - 1);
          const safeAlphaX = Math.min(w - 16, splitRightX + 1);
          return {
            rgbX: 0,
            rgbY: 0,
            rgbW: safeRgbW,
            rgbH: h,
            alphaX: safeAlphaX,
            alphaY: 0,
            alphaW: Math.max(16, w - safeAlphaX),
            alphaH: halfH,
            alphaFirst: false,
          };
        }
      }
    }

    // 1:2 VAP with Alpha on LEFT (~1/3, top half matte + bottom half solid black) and RGB on RIGHT (~2/3)
    const leftSeam = findBestSeamX(0.28, 0.42, Math.floor(w / 3));
    const splitLeftX = leftSeam.score > 14 ? leftSeam.x : Math.floor(w / 3);
    if (splitLeftX >= 16 && w - splitLeftX >= 16) {
      const alphaLeft13Top = measureRegionStats(data, w, 4, 4, splitLeftX - 4, topMatteEndY, 3);
      const alphaLeft13Bot = measureRegionStats(data, w, 4, botPadStartY, splitLeftX - 4, h - 4, 3);
      const leftThirdHalfPad =
        alphaLeft13Bot.avgLuma < 10 &&
        alphaLeft13Bot.brightRatio < 0.02 &&
        alphaLeft13Bot.avgSat < 5 &&
        alphaLeft13Top.avgLuma > 6 &&
        alphaLeft13Top.brightRatio > 0.015;
      if (leftThirdHalfPad) {
        const rgbRight23 = measureRegionStats(data, w, splitLeftX + 4, rowStart, w - 4, rowEnd, 3);
        const rgbRight23Bot = measureRegionStats(data, w, splitLeftX + 4, botPadStartY, w - 4, h - 4, 3);
        const hasDistinctRgb =
          rgbRight23.avgSat > 3.0 &&
          rgbRight23.maxSat > 14 &&
          (leftSeam.score > 12 || rgbRight23Bot.avgLuma > 8 || alphaLeft13Top.avgLuma > 35);
        if (
          alphaLeft13Top.avgSat < 14 &&
          alphaLeft13Top.highSatRatio < 0.04 &&
          hasDistinctRgb
        ) {
          const safeAlphaW = Math.max(16, splitLeftX - 1);
          const safeRgbX = Math.min(w - 16, splitLeftX + 1);
          return {
            alphaX: 0,
            alphaY: 0,
            alphaW: safeAlphaW,
            alphaH: halfH,
            rgbX: safeRgbX,
            rgbY: 0,
            rgbW: Math.max(16, w - safeRgbX),
            rgbH: h,
            alphaFirst: true,
          };
        }
      }
    }
  }

  // Horizontal 50/50 or general side-by-side packed alpha videos have width/height >= 0.72.
  // Standard 9:16 portrait non-alpha videos (~0.56) MUST NEVER be sliced 50/50 horizontally!
  if (aspect >= 0.72) {
    const colSat = new Float32Array(w);
    const colLuma = new Float32Array(w);
    const colBottomLuma = new Float32Array(w);
    const rowStep = Math.max(1, Math.floor((rowEnd - rowStart) / 40));
    let sampleRows = 0;
    let bottomRows = 0;

    for (let y = rowStart; y < rowEnd; y += rowStep) {
      sampleRows++;
      const isBottom = y >= h * 0.56;
      if (isBottom) bottomRows++;
      const rowOff = y * w * 4;
      for (let x = 0; x < w; x++) {
        const i = rowOff + x * 4;
        const r = data[i];
        const g = data[i + 1];
        const b = data[i + 2];
        colSat[x] += Math.abs(r - g) + Math.abs(g - b) + Math.abs(r - b);
        const luma = (r + g + b) / 3;
        colLuma[x] += luma;
        if (isBottom) colBottomLuma[x] += luma;
      }
    }

    if (sampleRows > 0) {
      for (let x = 0; x < w; x++) {
        colSat[x] /= sampleRows;
        colLuma[x] /= sampleRows;
        colBottomLuma[x] = bottomRows > 0 ? colBottomLuma[x] / bottomRows : 0;
      }

      const checkBottomBlackPadding = (xStart: number, xEnd: number): boolean => {
        let topSum = 0;
        let botSum = 0;
        let cnt = 0;
        for (let x = Math.max(0, xStart + 4); x < Math.min(w, xEnd - 4); x += 2) {
          topSum += colLuma[x];
          botSum += colBottomLuma[x];
          cnt++;
        }
        return cnt > 0 && botSum / cnt < 8 && topSum / cnt > 10;
      };

      const nearMid = Math.floor(w * 0.5);
      const nearOneThird = Math.floor(w / 3);
      const nearTwoThirds = Math.floor((w * 2) / 3);
      const rightThirdHalfPad = false;
      const leftThirdHalfPad = false;

      // Instant check: exact 50/50 split where one half is a true grayscale alpha matte & the other carries color
      const midLeft = measureRegionStats(data, w, 4, rowStart, nearMid - 4, rowEnd, 3);
      const midRight = measureRegionStats(data, w, nearMid + 4, rowStart, w - 4, rowEnd, 3);
      const midSeam = measureVerticalSeamContrast(data, w, h, nearMid);

      if (
        !leftThirdHalfPad &&
        !rightThirdHalfPad &&
        isTrueAlphaMatte(midLeft, 10.5, 0.05) &&
        midRight.avgSat > 4.0 &&
        (midRight.avgSat >= Math.max(midLeft.avgSat * 2.0, midLeft.avgSat + 3.5) || midSeam > 16)
      ) {
        const halfAlpha = checkBottomBlackPadding(0, nearMid);
        return {
          alphaX: 0,
          alphaY: 0,
          alphaW: nearMid,
          alphaH: halfAlpha ? halfH : h,
          rgbX: nearMid,
          rgbY: 0,
          rgbW: w - nearMid,
          rgbH: h,
          alphaFirst: true,
        };
      }
      if (
        !leftThirdHalfPad &&
        !rightThirdHalfPad &&
        isTrueAlphaMatte(midRight, 10.5, 0.05) &&
        midLeft.avgSat > 4.0 &&
        (midLeft.avgSat >= Math.max(midRight.avgSat * 2.0, midRight.avgSat + 3.5) || midSeam > 16)
      ) {
        const halfAlpha = checkBottomBlackPadding(nearMid, w);
        return {
          rgbX: 0,
          rgbY: 0,
          rgbW: nearMid,
          rgbH: h,
          alphaX: nearMid,
          alphaY: 0,
          alphaW: w - nearMid,
          alphaH: halfAlpha ? halfH : h,
          alphaFirst: false,
        };
      }

      let bestRgbLeftSeam = -1;
      let bestRgbLeftScore = 0;
      let bestAlphaLeftSeam = -1;
      let bestAlphaLeftScore = 0;

      const spanStart = Math.floor(w * 0.25);
      const spanEnd = Math.floor(w * 0.75);
      const band = Math.max(8, Math.floor(w * 0.08));

      for (let x = spanStart; x <= spanEnd; x += 2) {
        let leftSatSum = 0;
        let leftSatMax = 0;
        let leftCnt = 0;
        for (let lx = Math.max(0, x - band); lx < x; lx += 2) {
          leftSatSum += colSat[lx];
          if (colSat[lx] > leftSatMax) leftSatMax = colSat[lx];
          leftCnt++;
        }
        let rightSatSum = 0;
        let rightSatMax = 0;
        let rightCnt = 0;
        for (let rx = x; rx < Math.min(w, x + band); rx += 2) {
          rightSatSum += colSat[rx];
          if (colSat[rx] > rightSatMax) rightSatMax = colSat[rx];
          rightCnt++;
        }
        if (leftCnt === 0 || rightCnt === 0) continue;

        const lAvg = leftSatSum / leftCnt;
        const rAvg = rightSatSum / rightCnt;
        const dist = Math.min(
          Math.abs(x - nearMid),
          Math.abs(x - nearOneThird),
          Math.abs(x - nearTwoThirds),
        );
        const snapBonus = dist < w * 0.04 ? 1.25 : 1.0;

        if (lAvg > 5 && rAvg < 11 && leftSatMax > 10 && rightSatMax < 24) {
          const score = (lAvg - rAvg) * snapBonus;
          if (score > bestRgbLeftScore) {
            bestRgbLeftScore = score;
            bestRgbLeftSeam = x;
          }
        }

        if (rAvg > 5 && lAvg < 11 && rightSatMax > 10 && leftSatMax < 24) {
          const score = (rAvg - lAvg) * snapBonus;
          if (score > bestAlphaLeftScore) {
            bestAlphaLeftScore = score;
            bestAlphaLeftSeam = x;
          }
        }
      }

      const validateSplit = (seam: number, alphaOnLeft: boolean): { layout: AlphaLayout; score: number } | null => {
        if (seam <= Math.floor(w * 0.2) || seam >= Math.floor(w * 0.8)) return null;
        const leftStats = measureRegionStats(data, w, 4, rowStart, seam - 4, rowEnd, 3);
        const rightStats = measureRegionStats(data, w, seam + 4, rowStart, w - 4, rowEnd, 3);
        const alphaStats = alphaOnLeft ? leftStats : rightStats;
        const rgbStats = alphaOnLeft ? rightStats : leftStats;

        if (!isTrueAlphaMatte(alphaStats, 10.5, 0.03)) return null;
        if (rgbStats.avgSat < 4.5 || rgbStats.maxSat < 18) return null;
        const seamJump = measureVerticalSeamContrast(data, w, h, seam);
        const strongContrast = rgbStats.avgSat >= Math.max(alphaStats.avgSat * 2.0, alphaStats.avgSat + 4.5);
        const seamAssisted = seamJump > 22 && alphaStats.avgSat < 6.5 && rgbStats.avgSat > alphaStats.avgSat * 1.5;
        if (!strongContrast && !seamAssisted) return null;

        const score = rgbStats.avgSat - alphaStats.avgSat + seamJump * 0.15;

        if (alphaOnLeft) {
          const halfAlpha = checkBottomBlackPadding(0, seam);
          return {
            score,
            layout: {
              alphaX: 0,
              alphaY: 0,
              alphaW: seam,
              alphaH: halfAlpha ? Math.floor(h / 2) : h,
              rgbX: seam,
              rgbY: 0,
              rgbW: w - seam,
              rgbH: h,
              alphaFirst: true,
            },
          };
        }

        const halfAlpha = checkBottomBlackPadding(seam, w);
        return {
          score,
          layout: {
            rgbX: 0,
            rgbY: 0,
            rgbW: seam,
            rgbH: h,
            alphaX: seam,
            alphaY: 0,
            alphaW: w - seam,
            alphaH: halfAlpha ? Math.floor(h / 2) : h,
            alphaFirst: false,
          },
        };
      };

      const candidates: Array<[number, boolean]> = [];
      if (bestAlphaLeftSeam > 0) candidates.push([bestAlphaLeftSeam, true]);
      if (bestRgbLeftSeam > 0) candidates.push([bestRgbLeftSeam, false]);
      candidates.push(
        [nearMid, true],
        [nearMid, false],
        [nearOneThird, true],
        [nearTwoThirds, false],
        [nearTwoThirds, true],
        [nearOneThird, false],
      );

      let best: { layout: AlphaLayout; score: number } | null = null;
      for (const [seam, alphaLeft] of candidates) {
        const res = validateSplit(seam, alphaLeft);
        if (res && (!best || res.score > best.score)) {
          best = res;
        }
      }
      if (best) return best.layout;
    }
  }

  // Vertical stacked split (top/bottom 50/50) — strictly requires a genuine grayscale alpha matte half
  const midY = Math.floor(h / 2);
  const topStats = measureRegionStats(data, w, 4, 4, w - 4, midY - 4, 4);
  const botStats = measureRegionStats(data, w, 4, midY + 4, w - 4, h - 4, 4);

  if (
    isTrueAlphaMatte(topStats, 7.5, 0.025) &&
    botStats.avgSat > 8 &&
    botStats.avgSat > topStats.avgSat * 2.2
  ) {
    return {
      alphaX: 0,
      alphaY: 0,
      alphaW: w,
      alphaH: midY,
      rgbX: 0,
      rgbY: midY,
      rgbW: w,
      rgbH: h - midY,
      alphaFirst: true,
    };
  }
  if (
    isTrueAlphaMatte(botStats, 7.5, 0.025) &&
    topStats.avgSat > 8 &&
    topStats.avgSat > botStats.avgSat * 2.2
  ) {
    return {
      rgbX: 0,
      rgbY: 0,
      rgbW: w,
      rgbH: midY,
      alphaX: 0,
      alphaY: midY,
      alphaW: w,
      alphaH: h - midY,
      alphaFirst: false,
    };
  }

  return null;
}

/**
 * Fast-path check: returns true when a decoded frame clearly carries full-color non-alpha video
 * across the entire frame, allowing instant transition to full-screen playback without waiting.
 */
function isClearlyNonAlphaFrame(data: Uint8ClampedArray, w: number, h: number): boolean {
  const aspect = w / h;
  const midY = Math.floor(h / 2);
  const topStats = measureRegionStats(data, w, 4, 4, w - 4, midY - 4, 5);
  const botStats = measureRegionStats(data, w, 4, midY + 4, w - 4, h - 4, 5);

  if (aspect < 0.72) {
    // Guard against tall portrait 2:1 VAP/YYEVA frames where a 1/3 side strip has grayscale top + dark bottom padding
    const twoThirdsX = Math.floor((w * 2) / 3);
    const oneThirdX = Math.floor(w / 3);
    const topEndY = Math.max(12, Math.floor(h * 0.46));
    const botStartY = Math.min(h - 12, Math.floor(h * 0.60));
    const rightTop = measureRegionStats(data, w, twoThirdsX + 4, 4, w - 4, topEndY, 4);
    const rightBot = measureRegionStats(data, w, twoThirdsX + 4, botStartY, w - 4, h - 4, 4);
    const leftTop = measureRegionStats(data, w, 4, 4, oneThirdX - 4, topEndY, 4);
    const leftBot = measureRegionStats(data, w, 4, botStartY, oneThirdX - 4, h - 4, 4);
    const maybePortraitVap =
      (rightTop.avgSat < 15 && rightTop.highSatRatio < 0.05 && rightBot.avgLuma < 14 && rightBot.brightRatio < 0.03) ||
      (leftTop.avgSat < 15 && leftTop.highSatRatio < 0.05 && leftBot.avgLuma < 14 && leftBot.brightRatio < 0.03);
    if (maybePortraitVap) return false;

    // Portrait video: only non-alpha if neither top nor bottom is a grayscale alpha matte
    const hasContent = topStats.avgLuma > 16 || botStats.avgLuma > 16;
    const bothNotMatte = !isTrueAlphaMatte(topStats, 9.5, 0.04) && !isTrueAlphaMatte(botStats, 9.5, 0.04);
    const hasColor = topStats.maxSat > 24 || botStats.maxSat > 24;
    return hasContent && bothNotMatte && hasColor;
  }

  const midX = Math.floor(w / 2);
  const leftStats = measureRegionStats(data, w, 4, 4, midX - 4, h - 4, 5);
  const rightStats = measureRegionStats(data, w, midX + 4, 4, w - 4, h - 4, 5);
  // Strict guard: never treat a side-by-side grayscale matte + color RGB video as non-alpha
  if (
    (leftStats.avgSat < 12 && rightStats.avgSat > 12) ||
    (rightStats.avgSat < 12 && leftStats.avgSat > 12)
  ) {
    return false;
  }
  const bothSidesColorful =
    leftStats.avgSat > 12 &&
    rightStats.avgSat > 12 &&
    leftStats.highSatRatio > 0.10 &&
    rightStats.highSatRatio > 0.10;
  const bothVertColorful =
    topStats.avgSat > 12 &&
    botStats.avgSat > 12 &&
    topStats.highSatRatio > 0.10 &&
    botStats.highSatRatio > 0.10;
  return bothSidesColorful && bothVertColorful;
}

interface WebGLRendererState {
  gl: WebGLRenderingContext;
  texture: WebGLTexture;
  uRgbRect: WebGLUniformLocation | null;
  uAlphaRect: WebGLUniformLocation | null;
}

function initWebGLAlphaRenderer(canvas: HTMLCanvasElement): WebGLRendererState | null {
  try {
    const gl = canvas.getContext('webgl', {
      alpha: true,
      premultipliedAlpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      powerPreference: 'high-performance',
    });
    if (!gl) return null;

    const vsSource = `
      attribute vec2 aPos;
      varying vec2 vUv;
      void main() {
        gl_Position = vec4(aPos, 0.0, 1.0);
        vUv = vec2((aPos.x + 1.0) * 0.5, (1.0 - aPos.y) * 0.5);
      }
    `;

    const fsSource = `
      precision mediump float;
      varying vec2 vUv;
      uniform sampler2D uVideo;
      uniform vec4 uRgbRect;
      uniform vec4 uAlphaRect;
      void main() {
        vec2 rgbUv = uRgbRect.xy + vUv * uRgbRect.zw;
        vec2 alphaUv = uAlphaRect.xy + vUv * uAlphaRect.zw;
        vec3 rgb = texture2D(uVideo, rgbUv).rgb;
        vec3 matte = texture2D(uVideo, alphaUv).rgb;
        float luma = dot(matte, vec3(0.299, 0.587, 0.114));
        float a = smoothstep(0.055, 0.945, luma);
        gl_FragColor = vec4(rgb, a);
      }
    `;

    const compile = (type: number, src: string) => {
      const sh = gl.createShader(type);
      if (!sh) return null;
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        gl.deleteShader(sh);
        return null;
      }
      return sh;
    };

    const vs = compile(gl.VERTEX_SHADER, vsSource);
    const fs = compile(gl.FRAGMENT_SHADER, fsSource);
    if (!vs || !fs) return null;

    const program = gl.createProgram();
    if (!program) return null;
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return null;
    }

    gl.useProgram(program);

    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    const aPos = gl.getAttribLocation(program, 'aPos');
    gl.enableVertexAttribArray(aPos);
    gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);

    const texture = gl.createTexture();
    if (!texture) return null;
    gl.bindTexture(gl.TEXTURE_2D, texture);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.clearColor(0, 0, 0, 0);

    return {
      gl,
      texture,
      uRgbRect: gl.getUniformLocation(program, 'uRgbRect'),
      uAlphaRect: gl.getUniformLocation(program, 'uAlphaRect'),
    };
  } catch {
    return null;
  }
}

/**
 * Hardware-accelerated GPU Alpha + Full-Screen MP4 player:
 * - Single `<video>` pipeline (zero re-download, zero desync, zero Safari autoplay drop).
 * - Tightly locks any companion `audio.mp3` to the exact video playback clock (start/pause/buffer/drift).
 * - Renders packed RGB+Alpha transparently via WebGL and full-screen portrait videos edge-to-edge.
 */
export const AlphaVideoPlayer: React.FC<AlphaVideoPlayerProps> = ({
  url,
  companionAudioUrl,
  className = 'w-full h-full',
  alt = 'Alpha Animation',
  loop = true,
  muted = true,
  maxWidth = 720,
  fullScreen = false,
  hideLoader = false,
  fallbackImageUrl,
  onEnded,
  onReady,
  onLayoutDetected,
}) => {
  const sourceVideoRef = useRef<HTMLVideoElement | null>(null);
  const webglCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const companionAudioRef = useRef<HTMLAudioElement | null>(null);
  const onEndedRef = useRef(onEnded);
  const onReadyRef = useRef(onReady);
  const onLayoutDetectedRef = useRef(onLayoutDetected);
  onEndedRef.current = onEnded;
  onReadyRef.current = onReady;
  onLayoutDetectedRef.current = onLayoutDetected;

  const [status, setStatus] = useState<'loading' | 'canvas' | 'fallback' | 'error'>('loading');
  const [canvasAspect, setCanvasAspect] = useState<string>('9 / 16');
  const [isPortraitRgb, setIsPortraitRgb] = useState<boolean>(true);
  const [isPortraitFallback, setIsPortraitFallback] = useState<boolean>(true);
  const [isMuted, setIsMuted] = useState<boolean>(muted);
  const [needsTapForSound, setNeedsTapForSound] = useState<boolean>(false);

  const isMutedRef = useRef<boolean>(muted);
  useEffect(() => {
    setIsMuted(muted);
    isMutedRef.current = muted;
    setNeedsTapForSound(false);
  }, [url, muted]);

  const toggleSound = (e: React.MouseEvent) => {
    e.stopPropagation();
    const nextMuted = !isMuted;
    setIsMuted(nextMuted);
    isMutedRef.current = nextMuted;
    setNeedsTapForSound(false);

    const vid = sourceVideoRef.current;
    const comp = companionAudioRef.current;

    if (comp) {
      comp.muted = nextMuted;
      if (!nextMuted) {
        comp.volume = 1;
        if (vid) {
          try {
            comp.currentTime = vid.currentTime;
          } catch {
            // ignore
          }
        }
        void comp.play().catch(() => {});
      } else {
        comp.pause();
      }
      if (vid) {
        vid.muted = true;
      }
      return;
    }

    if (vid) {
      vid.muted = nextMuted;
      if (!nextMuted) {
        vid.volume = 1;
        void vid.play().catch(() => {});
      }
    }
  };

  useEffect(() => {
    const video = sourceVideoRef.current;
    const outCanvas = webglCanvasRef.current;
    if (!url || !video || !outCanvas) return;

    let cancelled = false;
    let rafId = 0;
    let layout: AlphaLayout | null | undefined = undefined;
    let lastCheckedTime = -1;
    let nonAlphaVotes = 0;
    let activeChecks = 0;
    let retryCount = 0;
    let playbackVisible = false;
    let companionFailed = false;
    let playRequested = false;
    let startedSrc = false;
    let cacheWaitTimer = 0;
    let glState: WebGLRendererState | null = initWebGLAlphaRenderer(outCanvas);
    let ctx2d: CanvasRenderingContext2D | null = null;
    if (!glState) {
      ctx2d = outCanvas.getContext('2d');
    }

    if (fullScreen) {
      setGiftPlaybackBusy(true);
    }

    setStatus('loading');
    setNeedsTapForSound(false);

    const proxiedUrl = resolveProxiedMediaUrl(url);
    const proxyFallbackUrl = buildProxyFallbackUrl(url);
    const hasCachedLayoutDecision =
      isCachedNonAlpha(url) || Boolean(getCachedAlphaLayoutNormalized(url));

    // Prepare companion audio track if this gift folder includes separate audio.mp3
    let compAudio: HTMLAudioElement | null = null;
    if (companionAudioUrl) {
      const proxiedAudio = resolveProxiedMediaUrl(companionAudioUrl);
      const hotAudio = getHotMediaUrl(companionAudioUrl);
      compAudio = fullScreen ? getSharedCompanionAudio() : new Audio();
      if (compAudio) {
        compAudio.crossOrigin = 'anonymous';
        compAudio.loop = loop;
        compAudio.preload = 'auto';
        compAudio.volume = 1;
        compAudio.muted = isMutedRef.current;
        compAudio.pause();
        try {
          compAudio.currentTime = 0;
        } catch {
          // ignore
        }
        const initialAudioSrc = hotAudio || proxiedAudio;
        if (compAudio.src !== initialAudioSrc && !compAudio.src.endsWith(initialAudioSrc)) {
          compAudio.src = initialAudioSrc;
          compAudio.load();
        }
        companionAudioRef.current = compAudio;

        if (!hotAudio) {
          void resolveEncryptedOrStreamUrl(companionAudioUrl, proxiedAudio, 'audio/mpeg', true).then(
            (res) => {
              if (cancelled || !compAudio || !res.fromCache) return;
              if (compAudio.paused && !playbackVisible) {
                compAudio.src = res.url;
                compAudio.load();
              }
            },
          );
        }
      }
    } else {
      companionAudioRef.current = null;
    }

    // Configure SINGLE source video element (always start immediately so iOS Safari never deadlocks!)
    video.crossOrigin = 'anonymous';
    video.loop = loop;
    // Start muted while companion audio is used OR briefly while uncached layout is detected (1-2 frames)
    // so sound NEVER starts before the first visible video frame!
    const startWithEmbeddedSound =
      !companionAudioUrl && !isMutedRef.current && hasCachedLayoutDecision;
    video.muted = !startWithEmbeddedSound;
    video.defaultMuted = video.muted;
    video.volume = 1;
    video.playsInline = true;
    video.autoplay = true;
    video.preload = 'auto';

    const srcCanvas = document.createElement('canvas');
    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
    const rgbCanvas = document.createElement('canvas');
    const rgbCtx = rgbCanvas.getContext('2d', { willReadFrequently: true });
    const alphaCanvas = document.createElement('canvas');
    const alphaCtx = alphaCanvas.getContext('2d', { willReadFrequently: true });

    const syncCompanionPlay = () => {
      if (cancelled || !compAudio || companionFailed) return;
      if (!playbackVisible || video.paused || video.readyState < 2) {
        if (!compAudio.paused) compAudio.pause();
        return;
      }
      if (isMutedRef.current) {
        compAudio.muted = true;
        if (!compAudio.paused) compAudio.pause();
        return;
      }
      compAudio.muted = false;
      compAudio.volume = 1;
      try {
        const targetTime = Math.max(0, video.currentTime);
        if (Math.abs(compAudio.currentTime - targetTime) > 0.06) {
          compAudio.currentTime = targetTime;
        }
      } catch {
        // ignore seek before metadata
      }
      if (compAudio.paused) {
        const p = compAudio.play();
        if (p && typeof p.catch === 'function') {
          p.catch(() => {
            if (!cancelled) {
              setIsMuted(true);
              isMutedRef.current = true;
              setNeedsTapForSound(true);
            }
          });
        }
      }
    };

    const activateVisibleAudioSync = (wasUncached: boolean) => {
      if (cancelled) return;
      if (compAudio && !companionFailed) {
        video.muted = true;
        if (wasUncached && video.currentTime > 0.15 && video.currentTime < 1.2) {
          try {
            video.currentTime = 0;
          } catch {
            // ignore
          }
        }
        syncCompanionPlay();
        return;
      }

      // Embedded MP4 audio path: keep single <video> pipeline sample-accurate
      if (!isMutedRef.current) {
        if (wasUncached && video.currentTime > 0.15 && video.currentTime < 1.2) {
          try {
            video.currentTime = 0;
          } catch {
            // ignore
          }
        }
        video.muted = false;
        video.volume = 1;
        if (video.paused) {
          const p = video.play();
          if (p && typeof p.catch === 'function') {
            p.catch(() => {
              if (!cancelled) {
                video.muted = true;
                setIsMuted(true);
                isMutedRef.current = true;
                setNeedsTapForSound(true);
                void video.play().catch(() => {});
              }
            });
          }
        }
      }
    };

    const attemptVideoPlay = () => {
      if (cancelled) return;
      if (!video.paused && !video.ended) return;
      playRequested = true;
      const playPromise = video.play();
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            if (cancelled) return;
            if (playbackVisible && compAudio && !companionFailed) {
              syncCompanionPlay();
            }
          })
          .catch(() => {
            if (cancelled) return;
            // iOS Safari fallback: if unmuted autoplay was blocked, immediately play muted
            // so the animation NEVER freezes blank, and show tap-for-sound pill
            if (!video.muted) {
              video.muted = true;
              setIsMuted(true);
              isMutedRef.current = true;
              setNeedsTapForSound(true);
              void video.play().catch(() => {});
            }
          });
      }
    };

    const handleCompanionCanPlay = () => {
      if (cancelled) return;
      if (playbackVisible && !video.paused && compAudio && !companionFailed) {
        syncCompanionPlay();
      }
    };

    const handleCompanionError = () => {
      if (cancelled) return;
      companionFailed = true;
      companionAudioRef.current = null;
      // Fall back cleanly to embedded video audio if companion mp3 failed
      if (playbackVisible && !isMutedRef.current) {
        video.muted = false;
      }
    };

    if (compAudio) {
      compAudio.addEventListener('canplay', handleCompanionCanPlay);
      compAudio.addEventListener('canplaythrough', handleCompanionCanPlay);
      compAudio.addEventListener('loadeddata', handleCompanionCanPlay);
      compAudio.addEventListener('error', handleCompanionError);
    }

    const enterNonAlphaFullScreen = (wasUncached = false) => {
      layout = null;
      playbackVisible = true;
      setCachedNonAlpha(url);
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setIsPortraitFallback(video.videoWidth / video.videoHeight <= 1.45);
      }
      setStatus('fallback');
      onLayoutDetectedRef.current?.(false);
      onReadyRef.current?.();
      activateVisibleAudioSync(wasUncached);
    };

    const applyAlphaLayout = (nextLayout: AlphaLayout, wasUncached = false) => {
      layout = nextLayout;
      playbackVisible = true;
      const outW = Math.min(maxWidth, Math.max(1, nextLayout.rgbW));
      const outH = Math.max(1, Math.round((nextLayout.rgbH * outW) / Math.max(1, nextLayout.rgbW)));
      outCanvas.width = outW;
      outCanvas.height = outH;
      if (glState) {
        glState.gl.viewport(0, 0, outW, outH);
      } else {
        rgbCanvas.width = outW;
        rgbCanvas.height = outH;
        alphaCanvas.width = outW;
        alphaCanvas.height = outH;
      }
      setCanvasAspect(`${outW} / ${outH}`);
      // Keep portrait & near-square composited alpha gifts full-screen edge-to-edge (no black bars!)
      setIsPortraitRgb(outW / outH <= 1.45);
      setStatus('canvas');
      onLayoutDetectedRef.current?.(true);
      onReadyRef.current?.();
      activateVisibleAudioSync(wasUncached);
    };

    const drawAlphaFrame = () => {
      if (!layout || video.videoWidth <= 0 || video.videoHeight <= 0) return;

      if (glState) {
        const { gl, texture, uRgbRect, uAlphaRect } = glState;
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        gl.bindTexture(gl.TEXTURE_2D, texture);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        gl.uniform4f(uRgbRect, layout.rgbX / vw, layout.rgbY / vh, layout.rgbW / vw, layout.rgbH / vh);
        gl.uniform4f(uAlphaRect, layout.alphaX / vw, layout.alphaY / vh, layout.alphaW / vw, layout.alphaH / vh);
        gl.clear(gl.COLOR_BUFFER_BIT);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
        return;
      }

      if (ctx2d && rgbCtx && alphaCtx) {
        const outW = outCanvas.width;
        const outH = outCanvas.height;
        rgbCtx.drawImage(video, layout.rgbX, layout.rgbY, layout.rgbW, layout.rgbH, 0, 0, outW, outH);
        alphaCtx.drawImage(video, layout.alphaX, layout.alphaY, layout.alphaW, layout.alphaH, 0, 0, outW, outH);
        const rgbFrame = rgbCtx.getImageData(0, 0, outW, outH);
        const alphaFrame = alphaCtx.getImageData(0, 0, outW, outH);
        const rData = rgbFrame.data;
        const aData = alphaFrame.data;
        for (let i = 0; i < rData.length; i += 4) {
          const luma = 0.299 * aData[i] + 0.587 * aData[i + 1] + 0.114 * aData[i + 2];
          const t = Math.max(0, Math.min(1, (luma - 14) / (241 - 14)));
          rData[i + 3] = Math.round(t * t * (3 - 2 * t) * 255);
        }
        ctx2d.putImageData(rgbFrame, 0, 0);
      }
    };

    const renderLoop = () => {
      if (cancelled) return;

      if (video.readyState >= 2 && video.videoWidth > 0 && video.videoHeight > 0 && srcCtx) {
        // Fast path: check session cache first (0ms detection!)
        if (layout === undefined) {
          if (isCachedNonAlpha(url)) {
            enterNonAlphaFullScreen(false);
            return;
          }
          const cached = getCachedAlphaLayout(url, video.videoWidth, video.videoHeight);
          if (cached) {
            applyAlphaLayout(cached, false);
          }
        }

        if (layout === undefined) {
          const sampleW = Math.min(360, video.videoWidth);
          const sampleH = Math.max(8, Math.round((video.videoHeight * sampleW) / video.videoWidth));
          srcCanvas.width = sampleW;
          srcCanvas.height = sampleH;
          srcCtx.drawImage(video, 0, 0, sampleW, sampleH);

          try {
            const sampleData = srcCtx.getImageData(0, 0, sampleW, sampleH).data;
            const detected = detectPackedAlphaLayout(sampleData, sampleW, sampleH);
            if (detected) {
              const scaleX = video.videoWidth / sampleW;
              const scaleY = video.videoHeight / sampleH;
              const fullLayout: AlphaLayout = {
                rgbX: Math.round(detected.rgbX * scaleX),
                rgbY: Math.round(detected.rgbY * scaleY),
                rgbW: Math.max(1, Math.round(detected.rgbW * scaleX)),
                rgbH: Math.max(1, Math.round(detected.rgbH * scaleY)),
                alphaX: Math.round(detected.alphaX * scaleX),
                alphaY: Math.round(detected.alphaY * scaleY),
                alphaW: Math.max(1, Math.round(detected.alphaW * scaleX)),
                alphaH: Math.max(1, Math.round(detected.alphaH * scaleY)),
                alphaFirst: detected.alphaFirst,
              };
              setCachedAlphaLayout(url, fullLayout, video.videoWidth, video.videoHeight);
              applyAlphaLayout(fullLayout, true);
            } else {
              // Fast-path immediate non-alpha classification (0–100ms!)
              if (isClearlyNonAlphaFrame(sampleData, sampleW, sampleH)) {
                nonAlphaVotes += 2;
              }
              const timeMoved = video.currentTime > lastCheckedTime + 0.03;
              if (timeMoved) {
                lastCheckedTime = video.currentTime;
                const frameStats = measureRegionStats(sampleData, sampleW, 0, 0, sampleW, sampleH, 5);
                if (frameStats.avgLuma > 10) {
                  activeChecks++;
                  if (frameStats.avgLuma > 16 && frameStats.maxSat > 24 && isClearlyNonAlphaFrame(sampleData, sampleW, sampleH)) {
                    nonAlphaVotes++;
                  }
                }
              }
              // Confirm non-alpha strictly from genuine colorful both-sides frames — never dump a fade-in alpha gift as raw split video
              if (nonAlphaVotes >= 4 || (activeChecks >= 36 && nonAlphaVotes >= 2)) {
                enterNonAlphaFullScreen(true);
                return;
              }
            }
          } catch {
            // Do not permanently cache as non-alpha if canvas read threw transiently
            if (layout === undefined) {
              layout = null;
              playbackVisible = true;
              setStatus('fallback');
              onReadyRef.current?.();
              activateVisibleAudioSync(true);
            }
            return;
          }
        }

        if (layout) {
          try {
            drawAlphaFrame();
          } catch {
            if (glState) {
              glState = null;
              ctx2d = outCanvas.getContext('2d');
              rgbCanvas.width = outCanvas.width;
              rgbCanvas.height = outCanvas.height;
              alphaCanvas.width = outCanvas.width;
              alphaCanvas.height = outCanvas.height;
            }
          }
          if (compAudio && !companionFailed && !isMutedRef.current && compAudio.paused && !video.paused) {
            syncCompanionPlay();
          }
        }
      }

      rafId = requestAnimationFrame(renderLoop);
    };

    const handleVideoReady = () => {
      if (cancelled) return;
      if (video.videoWidth > 0 && video.videoHeight > 0) {
        setIsPortraitFallback(video.videoWidth / video.videoHeight <= 1.45);
      }
      if (video.paused || !playRequested) {
        attemptVideoPlay();
      }
      if (!rafId && layout !== null) {
        rafId = requestAnimationFrame(renderLoop);
      }
    };

    const handleVideoPlaying = () => {
      if (cancelled) return;
      if (playbackVisible && compAudio && !companionFailed) {
        syncCompanionPlay();
      }
    };

    const handleVideoWaitingOrPause = () => {
      if (cancelled) return;
      if (compAudio && !compAudio.paused) {
        compAudio.pause();
      }
    };

    const handleVideoTimeUpdate = () => {
      if (cancelled || !compAudio || companionFailed) return;
      if (playbackVisible && !video.paused && !isMutedRef.current && compAudio.paused) {
        syncCompanionPlay();
        return;
      }
      if (compAudio.paused) return;
      const drift = Math.abs(compAudio.currentTime - video.currentTime);
      if (drift > 0.07) {
        try {
          compAudio.currentTime = video.currentTime;
        } catch {
          // ignore
        }
      }
    };

    const handleEnded = () => {
      if (cancelled) return;
      if (compAudio) {
        try {
          compAudio.pause();
          compAudio.currentTime = 0;
        } catch {
          // ignore
        }
      }
      if (!loop) onEndedRef.current?.();
    };

    const handleError = () => {
      if (cancelled) return;
      if (retryCount === 0) {
        retryCount++;
        // First retry: try proxy fallback (on same-origin web) if different from current src, else retry direct URL
        const currentSrc = video.currentSrc || video.src;
        const nextSrc =
          proxyFallbackUrl !== url && currentSrc !== proxyFallbackUrl
            ? proxyFallbackUrl
            : url;
        video.crossOrigin = 'anonymous';
        video.src = nextSrc;
        video.load();
        attemptVideoPlay();
        return;
      }
      if (retryCount === 1) {
        retryCount++;
        const retrySrc = url.includes('?') ? `${url}&r=1` : `${url}?r=1`;
        video.crossOrigin = 'anonymous';
        video.src = retrySrc;
        video.load();
        attemptVideoPlay();
        return;
      }
      // Never substitute a static gift icon for an MP4 alpha video gift.
      setStatus('error');
      if (fullScreen && !loop) {
        window.setTimeout(() => {
          if (!cancelled) onEndedRef.current?.();
        }, 120);
      }
    };

    video.addEventListener('loadedmetadata', handleVideoReady);
    video.addEventListener('loadeddata', handleVideoReady);
    video.addEventListener('canplay', handleVideoReady);
    video.addEventListener('playing', handleVideoPlaying);
    video.addEventListener('waiting', handleVideoWaitingOrPause);
    video.addEventListener('stalled', handleVideoWaitingOrPause);
    video.addEventListener('pause', handleVideoWaitingOrPause);
    video.addEventListener('timeupdate', handleVideoTimeUpdate);
    video.addEventListener('ended', handleEnded);
    video.addEventListener('error', handleError);

    const startWithSrc = (targetSrc: string) => {
      if (cancelled || startedSrc) return;
      startedSrc = true;
      window.clearTimeout(cacheWaitTimer);
      video.src = targetSrc;
      video.load();
      // CRITICAL FOR iOS SAFARI: Invoke video.play() immediately instead of waiting for loadeddata/canplay!
      attemptVideoPlay();
      rafId = requestAnimationFrame(renderLoop);
    };

    const hotVideo = getHotMediaUrl(url);
    if (hotVideo) {
      startWithSrc(hotVideo);
    } else {
      cacheWaitTimer = window.setTimeout(() => {
        if (!cancelled && !startedSrc) {
          startWithSrc(proxiedUrl);
        }
      }, 180);
      void resolveEncryptedOrStreamUrl(url, proxiedUrl, 'video/mp4', true).then((res) => {
        if (cancelled || startedSrc) return;
        startWithSrc(res.url);
      });
    }

    return () => {
      cancelled = true;
      window.clearTimeout(cacheWaitTimer);
      if (fullScreen) {
        setGiftPlaybackBusy(false);
      }
      cancelAnimationFrame(rafId);
      rafId = 0;
      video.removeEventListener('loadedmetadata', handleVideoReady);
      video.removeEventListener('loadeddata', handleVideoReady);
      video.removeEventListener('canplay', handleVideoReady);
      video.removeEventListener('playing', handleVideoPlaying);
      video.removeEventListener('waiting', handleVideoWaitingOrPause);
      video.removeEventListener('stalled', handleVideoWaitingOrPause);
      video.removeEventListener('pause', handleVideoWaitingOrPause);
      video.removeEventListener('timeupdate', handleVideoTimeUpdate);
      video.removeEventListener('ended', handleEnded);
      video.removeEventListener('error', handleError);
      video.pause();
      video.removeAttribute('src');
      video.load();

      if (compAudio) {
        compAudio.removeEventListener('canplay', handleCompanionCanPlay);
        compAudio.removeEventListener('canplaythrough', handleCompanionCanPlay);
        compAudio.removeEventListener('loadeddata', handleCompanionCanPlay);
        compAudio.removeEventListener('error', handleCompanionError);
        try {
          compAudio.pause();
          compAudio.currentTime = 0;
        } catch {
          // ignore
        }
        if (companionAudioRef.current === compAudio) {
          companionAudioRef.current = null;
        }
      }

      if (glState) {
        try {
          glState.gl.deleteTexture(glState.texture);
        } catch {
          // ignore
        }
        glState = null;
      }
    };
  }, [url, companionAudioUrl, loop, maxWidth, fullScreen]);

  const isFallbackVisible = status === 'fallback';

  return (
    <div
      className={`relative flex items-center justify-center overflow-hidden ${className}`}
      aria-label={alt}
    >
      {/* Single unified <video> element: hidden during WebGL alpha compositing, promoted seamlessly to full-screen for non-alpha gifts */}
      <video
        ref={sourceVideoRef}
        autoPlay
        muted={muted || Boolean(companionAudioUrl)}
        playsInline
        crossOrigin="anonymous"
        aria-hidden={!isFallbackVisible}
        className={
          isFallbackVisible
            ? fullScreen
              ? isPortraitFallback
                ? 'absolute inset-0 w-full h-full object-cover object-center block'
                : 'absolute inset-0 w-full h-full object-contain object-center block'
              : 'max-w-full max-h-full w-auto h-auto object-contain block'
            : 'absolute left-0 top-0 w-px h-px opacity-0 pointer-events-none'
        }
      />

      {/* WebGL / 2D Canvas for packed RGB+Alpha transparent animations */}
      <canvas
        ref={webglCanvasRef}
        style={fullScreen ? undefined : { aspectRatio: canvasAspect }}
        className={`${
          fullScreen
            ? isPortraitRgb
              ? 'absolute inset-0 w-full h-full object-cover object-center'
              : 'absolute inset-0 w-full h-full object-contain object-center'
            : 'max-w-full max-h-full w-auto h-auto object-contain'
        } block transition-opacity duration-100 ${
          status === 'canvas' ? 'opacity-100' : 'opacity-0 pointer-events-none absolute inset-0'
        }`}
      />

      {/* Optional static preview ONLY for non-fullscreen thumbnails — never show an icon as a full-screen video gift */}
      {!fullScreen && fallbackImageUrl && status === 'error' && (
        <div className="pointer-events-none flex items-center justify-center w-full h-full">
          <img
            src={fallbackImageUrl}
            alt={alt}
            referrerPolicy="no-referrer"
            className="max-w-full max-h-full object-contain"
          />
        </div>
      )}

      {fullScreen && (status === 'canvas' || status === 'fallback') && (
        <button
          type="button"
          onClick={toggleSound}
          aria-label={isMuted ? 'تشغيل الصوت' : 'كتم الصوت'}
          className={`pointer-events-auto absolute top-5 left-5 z-20 inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-extrabold backdrop-blur-md border cursor-pointer transition-all ${
            needsTapForSound
              ? 'bg-amber-500/90 border-[#FEF08A] text-white shadow-[0_0_20px_rgba(245,158,11,0.7)] animate-pulse'
              : 'bg-black/55 border-white/25 text-white/95 hover:bg-black/75'
          }`}
        >
          {isMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4 text-[#FFE066]" />}
          {needsTapForSound ? <span>اضغط للصوت</span> : null}
        </button>
      )}

      {status === 'error' && !fallbackImageUrl && !hideLoader && (
        <div className="absolute inset-0 flex flex-col items-center justify-center text-center text-xs text-amber-200/85 p-3">
          تعذّر تشغيل الفيديو داخل الغرفة
        </div>
      )}
    </div>
  );
};
