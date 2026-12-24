import { getApiBaseUrl } from './platform';

// Session token held strictly in JS memory (never persisted to localStorage/sessionStorage)
let authToken: string | null = null;

export function setAuthToken(token: string | null) {
  authToken = token;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function apiRequest<T>(path: string, options: RequestInit = {}): Promise<T> {
  const base = getApiBaseUrl();
  const headers = new Headers(options.headers || {});
  if (authToken) {
    headers.set('Authorization', `Bearer ${authToken}`);
  }
  if (options.body && !(options.body instanceof Blob) && !(options.body instanceof ArrayBuffer) && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(`${base}${path}`, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const data = contentType.includes('application/json') ? await res.json() : null;
  if (!res.ok) {
    const msg = (data && typeof data.error === 'string' && data.error) || `Request failed (${res.status})`;
    throw new ApiError(msg, res.status);
  }
  return data as T;
}

export async function uploadTreePhoto(treeId: string, file: File): Promise<{ photoUrl: string }> {
  const base = getApiBaseUrl();
  const headers = new Headers({ 'Content-Type': file.type });
  if (authToken) headers.set('Authorization', `Bearer ${authToken}`);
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
