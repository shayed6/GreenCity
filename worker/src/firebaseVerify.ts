export interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  picture: string | null;
  provider: string;
}

interface JwkKey {
  kid?: string;
  kty?: string;
  alg?: string;
  use?: string;
  n?: string;
  e?: string;
}

const FIREBASE_JWKS_URL = 'https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com';
const decoder = new TextDecoder();

let cachedKeys: Map<string, CryptoKey> = new Map();
let cacheExpiresAt = 0;

function b64urlToBytes(input: string): Uint8Array {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((input.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer;
}

function parseMaxAge(cacheControl: string | null): number {
  if (!cacheControl) return 3600;
  const match = cacheControl.match(/max-age=(\d+)/i);
  const seconds = match ? Number(match[1]) : 3600;
  return Number.isFinite(seconds) && seconds > 60 ? seconds : 3600;
}

async function getFirebasePublicKey(kid: string, forceRefresh = false): Promise<CryptoKey | null> {
  const now = Date.now();
  if (!forceRefresh && now < cacheExpiresAt && cachedKeys.has(kid)) {
    return cachedKeys.get(kid) || null;
  }
  const res = await fetch(FIREBASE_JWKS_URL);
  if (!res.ok) return null;
  const data = (await res.json()) as { keys?: JwkKey[] };
  if (!Array.isArray(data.keys)) return null;

  const next = new Map<string, CryptoKey>();
  for (const jwk of data.keys) {
    if (jwk.kid && jwk.kty === 'RSA' && jwk.n && jwk.e) {
      const cryptoKey = await crypto.subtle.importKey(
        'jwk',
        { kty: 'RSA', n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
        { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' },
        false,
        ['verify']
      );
      next.set(jwk.kid, cryptoKey);
    }
  }
  cachedKeys = next;
  cacheExpiresAt = now + parseMaxAge(res.headers.get('cache-control')) * 1000;
  return cachedKeys.get(kid) || null;
}

export async function verifyFirebaseIdToken(idToken: string, projectId: string): Promise<VerifiedFirebaseUser | null> {
  if (!idToken || !projectId) return null;
  const parts = idToken.split('.');
  if (parts.length !== 3) return null;

  try {
    const header = JSON.parse(decoder.decode(b64urlToBytes(parts[0]))) as { alg?: string; kid?: string };
    if (header.alg !== 'RS256' || typeof header.kid !== 'string' || !header.kid) return null;

    let key = await getFirebasePublicKey(header.kid);
    if (!key) key = await getFirebasePublicKey(header.kid, true);
    if (!key) return null;

    const sigBytes = b64urlToBytes(parts[2]);
    const signedData = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
    const valid = await crypto.subtle.verify(
      'RSASSA-PKCS1-v1_5',
      key,
      toArrayBuffer(sigBytes),
      toArrayBuffer(signedData)
    );
    if (!valid) return null;

    const payload = JSON.parse(decoder.decode(b64urlToBytes(parts[1]))) as {
      iss?: string;
      aud?: string;
      sub?: string;
      exp?: number;
      iat?: number;
      auth_time?: number;
      email?: string;
      email_verified?: boolean;
      name?: string;
      picture?: string;
      firebase?: { sign_in_provider?: string };
    };

    const nowSec = Math.floor(Date.now() / 1000);
    const expectedIss = `https://securetoken.google.com/${projectId}`;

    if (payload.iss !== expectedIss) return null;
    if (payload.aud !== projectId) return null;
    if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) return null;
    if (typeof payload.exp !== 'number' || payload.exp <= nowSec) return null;
    if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) return null;
    if (typeof payload.auth_time === 'number' && payload.auth_time > nowSec + 300) return null;
    if (typeof payload.email !== 'string' || !payload.email.includes('@')) return null;

    const email = payload.email.trim().toLowerCase();
    return {
      uid: payload.sub,
      email,
      emailVerified: payload.email_verified === true,
      name: (payload.name || email.split('@')[0] || 'Green Member').trim().slice(0, 80),
      picture: typeof payload.picture === 'string' && payload.picture.startsWith('https://') ? payload.picture : null,
      provider: payload.firebase?.sign_in_provider || 'password',
    };
  } catch {
    return null;
  }
}
