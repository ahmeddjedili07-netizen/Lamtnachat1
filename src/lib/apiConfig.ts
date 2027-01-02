/**
 * Central API endpoint resolver so the exact same codebase works seamlessly:
 * - On the web (same-origin `/api/...`)
 * - On GitHub Pages (`https://ahmeddjedili07-netizen.github.io/Lamtnachat1/`)
 * - Inside a standalone Android APK bundled with Capacitor (`VITE_API_BASE_URL` + `/api/...`)
 */
export const DEFAULT_PROD_API_BASE_URL = 'https://135-126-204-236.sslip.io';

export function isStandaloneNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  return window.location.protocol === 'capacitor:';
}

function resolveApiBaseUrl(): string {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');
  if (configured) return configured;
  if (typeof window !== 'undefined') {
    const host = (window.location.hostname || '').toLowerCase();
    if (isStandaloneNativeApp() || host.endsWith('github.io')) {
      return DEFAULT_PROD_API_BASE_URL;
    }
  }
  return '';
}

export const API_BASE_URL = resolveApiBaseUrl();

export function apiUrl(path: string): string {
  if (!path.startsWith('/')) return path;
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

export function resolveStorageProxyOrDirect(proxyPath: string, rawUrl: string): string {
  // The standalone VPS token server only hosts /api/livekit/* (no /api/storage-media proxy),
  // so APK & GitHub Pages builds stream Firebase Storage assets directly with Range support.
  if (API_BASE_URL || isStandaloneNativeApp()) return rawUrl;
  return proxyPath;
}
