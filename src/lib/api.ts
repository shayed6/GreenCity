import { getApiBaseUrl, isNativePlatform } from './platform';
import { getFirebaseAuth } from './firebase';

let activeBaseUrl: string | null = null;
let fallbackFromUrl: string | null = null;

function resolveBase(): string {
  return activeBaseUrl !== null ? activeBaseUrl : getApiBaseUrl();
}

export function getApiFallbackUrl(): string | null {
  return fallbackFromUrl;
}

export function resolveActiveMediaUrl(pathOrUrl: string | null): string | null {
  if (!pathOrUrl) return null;
  if (pathOrUrl.startsWith('https://') || pathOrUrl.startsWith('http://')) return pathOrUrl;
  return `${resolveBase()}${pathOrUrl}`;
}

async function getBearerToken(): Promise<string | null> {
  const auth = getFirebaseAuth();
  const user = auth?.currentUser;
  if (!user) return null;
  try {
    return await user.getIdToken();
  } catch {
    return null;
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;
  constructor(message: string, status: number, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function fetchAppConfig<T>(): Promise<T> {
  const configured = getApiBaseUrl();
  if (configured && !isNativePlatform()) {
    try {
      const res = await fetch(`${configured}/api/config`);
      const contentType = res.headers.get('content-type') || '';
      if (res.ok && contentType.includes('application/json')) {
        activeBaseUrl = configured;
        fallbackFromUrl = null;
        return (await res.json()) as T;
      }
      activeBaseUrl = '';
      fallbackFromUrl = configured;
    } catch {
      activeBaseUrl = '';
      fallbackFromUrl = configured;
    }
    const localRes = await fetch('/api/config');
    if (!localRes.ok) throw new ApiError(`Request failed (${localRes.status})`, localRes.status);
    return (await localRes.json()) as T;
  }
  activeBaseUrl = configured;
  fallbackFromUrl = null;
  return apiRequest<T>('/api/config');
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const base = resolveBase();
  const headers = new Headers(options.headers || {});
  const token = await getBearerToken();
  if (token) {
    headers.set('Authorization', `Bearer ${token}`);
  }
  if (options.body && !(options.body instanceof Blob) && !(options.body instanceof ArrayBuffer) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${base}${path}`, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    const msg = (data && typeof data.error === 'string' && data.error) || `Request failed (${res.status})`;
    const code = data && typeof data.code === 'string' ? data.code : undefined;
    throw new ApiError(msg, res.status, code);
  }
  if (data === null) {
    throw new ApiError('সার্ভার থেকে সঠিক JSON উত্তর পাওয়া যায়নি।', 502);
  }
  return data as T;
}

export async function uploadTreePhoto(treeId: string, file: File): Promise<{ photoUrl: string }> {
  const base = resolveBase();
  const headers = new Headers({ 'Content-Type': file.type });
  const token = await getBearerToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  const res = await fetch(`${base}/api/trees/${encodeURIComponent(treeId)}/photo`, {
    method: 'POST',
    headers,
    body: file,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(typeof data.error === 'string' ? data.error : 'ছবি আপলোড ব্যর্থ হয়েছে।', res.status);
  }
  return data as { photoUrl: string };
}
