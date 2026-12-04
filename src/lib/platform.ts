import { Capacitor } from '@capacitor/core';
import { Browser } from '@capacitor/browser';

const DEFAULT_NATIVE_API_ORIGIN = 'https://tn-digital-pass-688398324995.asia-southeast1.run.app';
const NATIVE_TOKEN_STORAGE_KEY = 'tn_native_auth_token';

export function isNativePlatform(): boolean {
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export function isAndroidApp(): boolean {
  try {
    return Capacitor.isNativePlatform() && Capacitor.getPlatform() === 'android';
  } catch {
    return false;
  }
}

function normalizeOrigin(raw?: string | null): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return '';
  if (trimmed.endsWith('/api')) {
    return trimmed.slice(0, -4);
  }
  return trimmed;
}

export function getApiOrigin(): string {
  const envOrigin =
    typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE_URL
      ? normalizeOrigin(String(import.meta.env.VITE_API_BASE_URL))
      : '';

  if (envOrigin) {
    return envOrigin;
  }

  if (isNativePlatform()) {
    return DEFAULT_NATIVE_API_ORIGIN;
  }

  return '';
}

export function resolveApiUrl(path: string): string {
  if (!path) return path;
  if (
    path.startsWith('http://') ||
    path.startsWith('https://') ||
    path.startsWith('data:') ||
    path.startsWith('blob:')
  ) {
    return path;
  }

  const origin = getApiOrigin();
  if (!origin) return path;

  const normalizedPath = path.startsWith('/') ? path : `/${path}`;
  return `${origin}${normalizedPath}`;
}

export function readNativeAuthToken(): string | null {
  if (!isNativePlatform() || typeof window === 'undefined') return null;
  try {
    return window.localStorage.getItem(NATIVE_TOKEN_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function persistNativeAuthToken(token: string | null): void {
  if (!isNativePlatform() || typeof window === 'undefined') return;
  try {
    if (token) {
      window.localStorage.setItem(NATIVE_TOKEN_STORAGE_KEY, token);
    } else {
      window.localStorage.removeItem(NATIVE_TOKEN_STORAGE_KEY);
    }
  } catch {
    // Ignore storage errors in restricted environments
  }
}

export async function openExternalUrlInAppBrowser(url: string): Promise<void> {
  if (!url) return;
  if (isNativePlatform()) {
    try {
      await Browser.open({ url, toolbarColor: '#0B1F3A' });
      return;
    } catch {
      // Fallback below
    }
  }
  window.open(url, '_blank', 'noopener,noreferrer');
}
