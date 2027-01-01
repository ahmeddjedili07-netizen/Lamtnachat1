/**
 * Central API endpoint resolver so the exact same codebase works seamlessly:
 * - On the web (same-origin `/api/...`)
 * - Inside a standalone Android APK bundled with Capacitor (`VITE_API_BASE_URL` + `/api/...`)
 */
export const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL || '').trim().replace(/\/+$/, '');

export function isStandaloneNativeApp(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as {
    Capacitor?: { isNativePlatform?: () => boolean };
  };
  if (win.Capacitor?.isNativePlatform?.()) return true;
  return window.location.protocol === 'capacitor:';
}

export function apiUrl(path: string): string {
  if (!path.startsWith('/')) return path;
  return API_BASE_URL ? `${API_BASE_URL}${path}` : path;
}

export function resolveStorageProxyOrDirect(proxyPath: string, rawUrl: string): string {
  if (API_BASE_URL) return `${API_BASE_URL}${proxyPath}`;
  if (isStandaloneNativeApp()) return rawUrl;
  return proxyPath;
}
