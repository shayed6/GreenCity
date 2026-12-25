import { Capacitor } from '@capacitor/core';

export function getPlatform(): 'web' | 'android' | 'ios' {
  const p = Capacitor.getPlatform();
  if (p === 'android') return 'android';
  if (p === 'ios') return 'ios';
  return 'web';
}

export function isNativePlatform(): boolean {
  return Capacitor.isNativePlatform();
}

export function resolveMediaUrl(pathOrUrl: string | null): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith('https://')) return pathOrUrl;
  return null;
}
