import type { Env } from './env';

interface UserRow {
  id: string;
  email: string;
  name: string;
  avatar_url: string | null;
  google_sub: string | null;
  password_hash: string | null;
  role: 'user' | 'admin';
  coin_cents: number;
  bdt_paisa: number;
  checkin_streak: number;
  last_checkin_date: string | null;
  quiz_correct_total: number;
  is_banned: number;
  ban_reason: string | null;
  created_at: string;
}

interface JwtPayload {
  sub: string;
  email: string;
  role: 'user' | 'admin';
  exp: number;
}

const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const BD_MOBILE_REGEX = /^01[3-9]\d{8}$/;
const OPERATORS = new Set(['Grameenphone', 'Robi', 'Banglalink', 'Airtel', 'Teletalk']);

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function bdDateString(offsetDays = 0): string {
  const now = new Date(Date.now() + 6 * 60 * 60 * 1000 + offsetDays * 86400_000);
  return now.toISOString().slice(0, 10);
}

function monthKey(): string {
  const now = new Date(Date.now() + 6 * 60 * 60 * 1000);
  return now.toISOString().slice(0, 7);
}

function centsToNum(c: number): number {
  return Math.round(c) / 100;
}

function b64urlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(str: string): Uint8Array {
  const padded = str.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((str.length + 3) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

async function importHmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', encoder.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']);
}

async function signJwt(payload: JwtPayload, secret: string): Promise<string> {
  const header = b64urlEncode(encoder.encode(JSON.stringify({ alg: 'HS256', typ: 'JWT' })));
  const body = b64urlEncode(encoder.encode(JSON.stringify(payload)));
  const key = await importHmacKey(secret);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(`${header}.${body}`)));
  return `${header}.${body}.${b64urlEncode(sig)}`;
}

async function verifyJwt(token: string, secret: string): Promise<JwtPayload | null> {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const key = await importHmacKey(secret);
    const sigBytes = b64urlDecode(parts[2]);
    const valid = await crypto.subtle.verify(
      'HMAC',
      key,
      sigBytes.buffer.slice(sigBytes.byteOffset, sigBytes.byteOffset + sigBytes.byteLength) as ArrayBuffer,
      encoder.encode(`${parts[0]}.${parts[1]}`)
    );
    if (!valid) return null;
    const payload = JSON.parse(decoder.decode(b64urlDecode(parts[1]))) as JwtPayload;
    if (!payload.sub || typeof payload.exp !== 'number' || payload.exp < Math.floor(Date.now() / 1000)) return null;
    return payload;
  } catch {
    return null;
  }
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
  const derived = new Uint8Array(
    await crypto.subtle.deriveBits({ name: 'PBKDF2', salt, iterations: 100_000, hash: 'SHA-256' }, keyMaterial, 256)
  );
  return `pbkdf2:${b64urlEncode(salt)}:${b64urlEncode(derived)}`;
}

async function verifyPassword(password: string, stored: string): Promise<boolean> {
  const parts = stored.split(':');
  if (parts.length !== 3 || parts[0] !== 'pbkdf2') return false;
  try {
    const salt = b64urlDecode(parts[1]);
    const expected = b64urlDecode(parts[2]);
    const keyMaterial = await crypto.subtle.importKey('raw', encoder.encode(password), 'PBKDF2', false, ['deriveBits']);
    const derived = new Uint8Array(
      await crypto.subtle.deriveBits(
        {
          name: 'PBKDF2',
          salt: salt.buffer.slice(salt.byteOffset, salt.byteOffset + salt.byteLength) as ArrayBuffer,
          iterations: 100_000,
          hash: 'SHA-256',
        },
        keyMaterial,
        256
      )
    );
    if (derived.length !== expected.length) return false;
    let diff = 0;
    for (let i = 0; i < derived.length; i++) diff |= derived[i] ^ expected[i];
    return diff === 0;
  } catch {
    return false;
  }
}

function secureScratchRewardCents(): number {
  const arr = new Uint32Array(1);
  crypto.getRandomValues(arr);
  const r = arr[0] % 1000;
  if (r < 450) return 25;
  if (r < 720) return 50;
  if (r < 870) return 75;
  if (r < 945) return 100;
  if (r < 985) return 200;
  return 500;
}

function getCorsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get('Origin') || '';
  const allowed = (env.ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const headers: Record<string, string> = {
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'X-Runtime': 'cloudflare-worker',
  };
  if (origin && (allowed.includes(origin) || origin === 'capacitor://localhost' || origin === 'https://localhost')) {
    headers['Access-Control-Allow-Origin'] = origin;
    headers['Access-Control-Allow-Methods'] = 'GET,POST,PATCH,DELETE,OPTIONS';
    headers['Access-Control-Allow-Headers'] = 'Content-Type,Authorization,X-Idempotency-Key';
    headers['Vary'] = 'Origin';
  }
  return headers;
}

function json(data: unknown, status: number, cors: Record<string, string>): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors },
  });
}

function isSafeYoutubeEmbed(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (
      parsed.protocol === 'https:' &&
      (parsed.hostname === 'www.youtube.com' || parsed.hostname === 'www.youtube-nocookie.com') &&
      parsed.pathname.startsWith('/embed/')
    ) {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

function clientIp(req: Request): string {
  return req.headers.get('CF-Connecting-IP') || req.headers.get('X-Forwarded-For')?.split(',')[0]?.trim() || 'unknown';
}

function sanitizeUser(u: UserRow) {
  return {
    id: u.id,
    email: u.email,
    name: u.name,
    avatarUrl: u.avatar_url,
    role: u.role,
    coinBalance: centsToNum(u.coin_cents),
    bdtBalance: centsToNum(u.bdt_paisa),
    checkinStreak: u.checkin_streak,
    lastCheckinDate: u.last_checkin_date,
    quizCorrectTotal: u.quiz_correct_total,
    isBanned: u.is_banned === 1,
    hasGoogleLink: Boolean(u.google_sub),
    createdAt: u.created_at,
  };
}

async function getSettingInt(env: Env, key: string, fallback: number): Promise<number> {
  const row = await env.DB.prepare('SELECT value FROM admin_settings WHERE key = ?').bind(key).first<{ value: string }>();
  const n = row ? Number(row.value) : fallback;
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}

async function checkRateLimit(env: Env, key: string, maxRequests: number, windowSec: number): Promise<boolean> {
  const nowSec = Math.floor(Date.now() / 1000);
  const existing = await env.DB.prepare('SELECT count, window_start FROM rate_limits WHERE key = ?').bind(key).first<{ count: number; window_start: number }>();
  if (!existing || nowSec - existing.window_start >= windowSec) {
    await env.DB.prepare(
      'INSERT INTO rate_limits (key, count, window_start) VALUES (?, 1, ?) ON CONFLICT(key) DO UPDATE SET count = 1, window_start = excluded.window_start'
    )
      .bind(key, nowSec)
      .run();
    return true;
  }
  if (existing.count >= maxRequests) return false;
  await env.DB.prepare('UPDATE rate_limits SET count = count + 1 WHERE key = ?').bind(key).run();
  return true;
}

async function logFraud(env: Env, userId: string | null, eventType: string, severity: 'low' | 'medium' | 'high', ip: string, details: string) {
  await env.DB.prepare('INSERT INTO fraud_events (id, user_id, event_type, severity, ip_address, details) VALUES (?, ?, ?, ?, ?, ?)')
    .bind(crypto.randomUUID(), userId, eventType, severity, ip, details.slice(0, 500))
    .run();
}

async function verifyTurnstile(env: Env, token: unknown, ip: string, userId: string | null): Promise<{ ok: boolean; error?: string; status?: number }> {
  if (!env.TURNSTILE_SECRET_KEY) {
    if (env.ENVIRONMENT === 'production') {
      return { ok: false, error: 'Turnstile secret is not configured on the server.', status: 503 };
    }
    return { ok: true };
  }
  if (typeof token !== 'string' || token.length < 10) {
    await logFraud(env, userId, 'turnstile_missing', 'medium', ip, 'Missing Turnstile token on protected action');
    return { ok: false, error: 'Turnstile verification token is required.', status: 403 };
  }
  const form = new URLSearchParams();
  form.set('secret', env.TURNSTILE_SECRET_KEY);
  form.set('response', token);
  form.set('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const data = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
  if (!data.success) {
    await logFraud(env, userId, 'turnstile_failed', 'high', ip, `Codes: ${(data['error-codes'] || []).join(',')}`);
    return { ok: false, error: 'Turnstile verification failed.', status: 403 };
  }
  return { ok: true };
}

async function verifyGoogleIdToken(idToken: string, expectedClientId: string): Promise<{ sub: string; email: string; name: string; picture?: string } | null> {
  const url = `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`;
  const res = await fetch(url);
  if (!res.ok) return null;
  const data = (await res.json()) as {
    sub?: string;
    email?: string;
    email_verified?: string | boolean;
    aud?: string;
    exp?: string;
    name?: string;
    picture?: string;
  };
  if (
    !data.sub ||
    !data.email ||
    data.aud !== expectedClientId ||
    (data.email_verified !== 'true' && data.email_verified !== true) ||
    Number(data.exp || 0) < Math.floor(Date.now() / 1000)
  ) {
    return null;
  }
  return { sub: data.sub, email: data.email.toLowerCase(), name: data.name || data.email.split('@')[0], picture: data.picture };
}

function isListedAdmin(env: Env, email: string): boolean {
  const list = (env.ADMIN_EMAILS || '')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.toLowerCase());
}

async function getAuthUser(req: Request, env: Env): Promise<UserRow | null> {
  if (!env.JWT_SECRET) return null;
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return null;
  const payload = await verifyJwt(auth.slice(7), env.JWT_SECRET);
  if (!payload) return null;
  const user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(payload.sub).first<UserRow>();
  if (!user || user.is_banned === 1) return null;
  return user;
}

async function readJson<T = Record<string, unknown>>(req: Request): Promise<T | null> {
  try {
    return (await req.json()) as T;
  } catch {
    return null;
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = getCorsHeaders(req, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

    const url = new URL(req.url);
    const path = url.pathname;
    const ip = clientIp(req);

    try {
      // Public runtime configuration & readiness (never returns secret values)
      if (path === '/api/config' && req.method === 'GET') {
        const coinsPerBdt = await getSettingInt(env, 'coins_per_bdt', Number(env.DEFAULT_COINS_PER_BDT || 100));
        const minRechargeBdt = await getSettingInt(env, 'min_recharge_bdt', Number(env.MIN_RECHARGE_BDT || 20));
        const adminRow = await env.DB.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").first<{ c: number }>();
        return json(
          {
            runtime: 'cloudflare-worker',
            database: 'cloudflare-d1',
            storage: 'cloudflare-r2',
            googleSignInConfigured: Boolean(env.GOOGLE_CLIENT_ID),
            turnstileConfigured: Boolean(env.TURNSTILE_SECRET_KEY),
            jwtConfigured: Boolean(env.JWT_SECRET),
            hasAdminAccount: (adminRow?.c || 0) > 0,
            coinsPerBdt,
            minRechargeBdt,
          },
          200,
          cors
        );
      }

      if (path === '/api/health' && req.method === 'GET') {
        return json({ ok: true, runtime: 'cloudflare-worker', date: bdDateString() }, 200, cors);
      }

      // Public read-only catalog endpoints
      if (path === '/api/tv/channels' && req.method === 'GET') {
        const res = await env.DB.prepare('SELECT id, title, category_bn, emoji, youtube_embed_url, is_live FROM tv_channels WHERE is_active = 1').all();
        const channels = res.results.map((r) => ({
          id: r.id,
          title: r.title,
          category: r.category_bn,
          emoji: r.emoji,
          youtubeEmbedUrl: isSafeYoutubeEmbed((r.youtube_embed_url as string | null) ?? null),
          isLive: r.is_live === 1,
        }));
        return json({ channels }, 200, cors);
      }

      if (path === '/api/trees/species' && req.method === 'GET') {
        const res = await env.DB.prepare('SELECT * FROM tree_species WHERE is_active = 1 ORDER BY plant_cost_cents ASC').all();
        return json(
          {
            species: res.results.map((s) => ({
              id: s.id,
              name: s.name_bn,
              emoji: s.emoji,
              plantCost: centsToNum(Number(s.plant_cost_cents)),
              waterCost: centsToNum(Number(s.water_cost_cents)),
              waterGrowthPct: Number(s.water_growth_pct),
              harvestReward: centsToNum(Number(s.harvest_reward_cents)),
              description: s.description_bn,
            })),
          },
          200,
          cors
        );
      }

      if (path === '/api/donations/orgs' && req.method === 'GET') {
        const res = await env.DB.prepare('SELECT * FROM donation_orgs WHERE is_active = 1').all();
        return json(
          {
            orgs: res.results.map((o) => ({
              id: o.id,
              name: o.name_bn,
              category: o.category_bn,
              description: o.description_bn,
              totalReceivedBdt: centsToNum(Number(o.total_received_paisa)),
            })),
          },
          200,
          cors
        );
      }

      if (path === '/api/leaderboard' && req.method === 'GET') {
        const res = await env.DB.prepare(
          'SELECT id, name, coin_cents, quiz_correct_total FROM users WHERE is_banned = 0 ORDER BY coin_cents DESC, created_at ASC LIMIT 25'
        ).all();
        return json(
          {
            leaders: res.results.map((u, idx) => ({
              rank: idx + 1,
              id: u.id,
              name: u.name,
              coinBalance: centsToNum(Number(u.coin_cents)),
              quizCorrectTotal: Number(u.quiz_correct_total),
            })),
          },
          200,
          cors
        );
      }

      // Auth: Google Sign-In
      if (path === '/api/auth/google' && req.method === 'POST') {
        if (!env.GOOGLE_CLIENT_ID || !env.JWT_SECRET) {
          return json({ error: 'Google Sign-In or JWT_SECRET is not configured on the Worker.' }, 503, cors);
        }
        const okRate = await checkRateLimit(env, `auth:${ip}`, 20, 60);
        if (!okRate) return json({ error: 'Too many requests. Please wait a moment.' }, 429, cors);

        const body = await readJson<{ idToken?: string }>(req);
        if (!body?.idToken || typeof body.idToken !== 'string') {
          return json({ error: 'Google idToken is required.' }, 400, cors);
        }
        const verified = await verifyGoogleIdToken(body.idToken, env.GOOGLE_CLIENT_ID);
        if (!verified) {
          await logFraud(env, null, 'invalid_google_token', 'medium', ip, 'Failed Google ID token verification');
          return json({ error: 'Invalid or expired Google Sign-In token.' }, 401, cors);
        }

        let user = await env.DB.prepare('SELECT * FROM users WHERE google_sub = ? OR email = ?').bind(verified.sub, verified.email).first<UserRow>();
        if (!user) {
          const id = crypto.randomUUID();
          const role = isListedAdmin(env, verified.email) ? 'admin' : 'user';
          await env.DB.prepare(
            'INSERT INTO users (id, email, name, avatar_url, google_sub, role, coin_cents, bdt_paisa) VALUES (?, ?, ?, ?, ?, ?, 0, 0)'
          )
            .bind(id, verified.email, verified.name, verified.picture || null, verified.sub, role)
            .run();
          user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>();
        } else if (!user.google_sub) {
          await env.DB.prepare('UPDATE users SET google_sub = ?, avatar_url = COALESCE(?, avatar_url), updated_at = datetime("now") WHERE id = ?')
            .bind(verified.sub, verified.picture || null, user.id)
            .run();
          user = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>();
        }

        if (!user || user.is_banned === 1) {
          return json({ error: 'Account is suspended.' }, 403, cors);
        }

        const token = await signJwt({ sub: user.id, email: user.email, role: user.role, exp: Math.floor(Date.now() / 1000) + 86400 * 7 }, env.JWT_SECRET);
        return json({ token, user: sanitizeUser(user) }, 200, cors);
      }

      // Auth: Email + Password register (starts at 0.00 coins)
      if (path === '/api/auth/register' && req.method === 'POST') {
        if (!env.JWT_SECRET) return json({ error: 'JWT_SECRET is not configured.' }, 503, cors);
        const okRate = await checkRateLimit(env, `reg:${ip}`, 10, 60);
        if (!okRate) return json({ error: 'Too many registration attempts.' }, 429, cors);
        const body = await readJson<{ email?: string; password?: string; name?: string; claimInitialAdmin?: boolean; turnstileToken?: string }>(req);
        const email = (body?.email || '').trim().toLowerCase();
        const password = body?.password || '';
        const name = (body?.name || '').trim();
        if (!email.includes('@') || email.length > 160 || password.length < 8 || name.length < 2 || name.length > 80) {
          return json({ error: 'Valid name, email, and password (min 8 chars) are required.' }, 400, cors);
        }
        const turnstile = await verifyTurnstile(env, body?.turnstileToken, ip, null);
        if (!turnstile.ok) return json({ error: turnstile.error }, turnstile.status || 403, cors);

        const exists = await env.DB.prepare('SELECT id FROM users WHERE email = ?').bind(email).first();
        if (exists) return json({ error: 'Email is already registered.' }, 409, cors);

        const adminCount = await env.DB.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'admin'").first<{ c: number }>();
        const role: 'user' | 'admin' =
          isListedAdmin(env, email) || (body?.claimInitialAdmin === true && (adminCount?.c || 0) === 0 && !(env.ADMIN_EMAILS || '').trim())
            ? 'admin'
            : 'user';

        const id = crypto.randomUUID();
        const passwordHash = await hashPassword(password);
        await env.DB.prepare('INSERT INTO users (id, email, name, password_hash, role, coin_cents, bdt_paisa) VALUES (?, ?, ?, ?, ?, 0, 0)')
          .bind(id, email, name, passwordHash, role)
          .run();
        const user = (await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(id).first<UserRow>())!;
        const token = await signJwt({ sub: user.id, email: user.email, role: user.role, exp: Math.floor(Date.now() / 1000) + 86400 * 7 }, env.JWT_SECRET);
        return json({ token, user: sanitizeUser(user) }, 201, cors);
      }

      // Auth: Email + Password login
      if (path === '/api/auth/login' && req.method === 'POST') {
        if (!env.JWT_SECRET) return json({ error: 'JWT_SECRET is not configured.' }, 503, cors);
        const okRate = await checkRateLimit(env, `login:${ip}`, 15, 60);
        if (!okRate) return json({ error: 'Too many login attempts.' }, 429, cors);
        const body = await readJson<{ email?: string; password?: string }>(req);
        const email = (body?.email || '').trim().toLowerCase();
        const password = body?.password || '';
        const user = await env.DB.prepare('SELECT * FROM users WHERE email = ?').bind(email).first<UserRow>();
        if (!user || !user.password_hash || !(await verifyPassword(password, user.password_hash))) {
          return json({ error: 'Invalid email or password.' }, 401, cors);
        }
        if (user.is_banned === 1) return json({ error: 'Account is suspended.' }, 403, cors);
        const token = await signJwt({ sub: user.id, email: user.email, role: user.role, exp: Math.floor(Date.now() / 1000) + 86400 * 7 }, env.JWT_SECRET);
        return json({ token, user: sanitizeUser(user) }, 200, cors);
      }

      // R2 media serving (tree photos)
      if (path.startsWith('/api/media/') && req.method === 'GET') {
        const key = path.slice('/api/media/'.length);
        if (!key.startsWith('trees/') || key.includes('..')) {
          return json({ error: 'Invalid media key.' }, 400, cors);
        }
        const obj = await env.MEDIA.get(key);
        if (!obj) return json({ error: 'Media not found.' }, 404, cors);
        return new Response(obj.body, {
          status: 200,
          headers: {
            'Content-Type': obj.httpMetadata?.contentType || 'application/octet-stream',
            'Cache-Control': 'public, max-age=86400',
            ...cors,
          },
        });
      }

      // Authenticated routes
      const user = await getAuthUser(req, env);
      if (!user) return json({ error: 'Authentication required.' }, 401, cors);

      const today = bdDateString(0);

      if (path === '/api/me' && req.method === 'GET') {
        const todayEarned = await env.DB.prepare(
          "SELECT COALESCE(SUM(amount_cents), 0) as s FROM coin_ledger WHERE user_id = ? AND amount_cents > 0 AND substr(created_at, 1, 10) = ?"
        )
          .bind(user.id, new Date().toISOString().slice(0, 10))
          .first<{ s: number }>();
        const treeCount = await env.DB.prepare('SELECT COUNT(*) as c FROM trees WHERE user_id = ?').bind(user.id).first<{ c: number }>();
        const growingCount = await env.DB.prepare("SELECT COUNT(*) as c FROM trees WHERE user_id = ? AND status = 'growing'")
          .bind(user.id)
          .first<{ c: number }>();
        const rankRow = await env.DB.prepare('SELECT COUNT(*) + 1 as r FROM users WHERE is_banned = 0 AND coin_cents > ?')
          .bind(user.coin_cents)
          .first<{ r: number }>();
        const scratchToday = await env.DB.prepare('SELECT reward_cents, claimed_at FROM scratch_cards WHERE user_id = ? AND bd_date = ?')
          .bind(user.id, today)
          .first<{ reward_cents: number; claimed_at: string }>();
        const quizToday = await env.DB.prepare('SELECT COUNT(*) as c FROM quiz_attempts WHERE user_id = ? AND bd_date = ?')
          .bind(user.id, today)
          .first<{ c: number }>();
        const quizLimit = await getSettingInt(env, 'quiz_daily_limit', 100);
        return json(
          {
            user: sanitizeUser(user),
            summary: {
              todayEarned: centsToNum(todayEarned?.s || 0),
              treeCount: treeCount?.c || 0,
              growingTreeCount: growingCount?.c || 0,
              rank: rankRow?.r || 1,
              checkedInToday: user.last_checkin_date === today,
              scratchClaimedToday: Boolean(scratchToday),
              scratchRewardToday: scratchToday ? centsToNum(scratchToday.reward_cents) : null,
              quizAnsweredToday: quizToday?.c || 0,
              quizDailyLimit: quizLimit,
            },
          },
          200,
          cors
        );
      }

      // Daily Check-In (Server-validated, idempotent 1/day)
      if (path === '/api/checkin' && req.method === 'POST') {
        const okRate = await checkRateLimit(env, `checkin:${user.id}`, 10, 60);
        if (!okRate) return json({ error: 'Too many requests.' }, 429, cors);
        const body = await readJson<{ turnstileToken?: string }>(req);
        const turnstile = await verifyTurnstile(env, body?.turnstileToken, ip, user.id);
        if (!turnstile.ok) return json({ error: turnstile.error }, turnstile.status || 403, cors);

        if (user.last_checkin_date === today) {
          return json({ error: 'আজকের চেক-ইন ইতিমধ্যেই সম্পন্ন হয়েছে।' }, 409, cors);
        }
        const rewardCents = await getSettingInt(env, 'daily_checkin_coin_cents', 25);
        const yesterday = bdDateString(-1);
        const newStreak = user.last_checkin_date === yesterday ? user.checkin_streak + 1 : 1;
        const newBalance = user.coin_cents + rewardCents;
        const idemKey = `checkin:${user.id}:${today}`;

        await env.DB.batch([
          env.DB.prepare('UPDATE users SET coin_cents = coin_cents + ?, checkin_streak = ?, last_checkin_date = ?, updated_at = datetime("now") WHERE id = ? AND (last_checkin_date IS NULL OR last_checkin_date != ?)')
            .bind(rewardCents, newStreak, today, user.id, today),
          env.DB.prepare(
            'INSERT INTO coin_ledger (id, user_id, entry_type, amount_cents, balance_after_cents, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(crypto.randomUUID(), user.id, 'checkin', rewardCents, newBalance, 'checkin', today, idemKey, 'ডেইলি চেক-ইন পুরস্কার'),
          env.DB.prepare('INSERT INTO activity_logs (id, user_id, activity_type, bd_date, ip_address, user_agent) VALUES (?, ?, ?, ?, ?, ?)')
            .bind(crypto.randomUUID(), user.id, 'checkin', today, ip, req.headers.get('User-Agent') || ''),
        ]);

        const updated = (await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>())!;
        return json({ reward: centsToNum(rewardCents), streak: newStreak, user: sanitizeUser(updated) }, 200, cors);
      }

      // Daily Quiz: Next Question (never returns correct_index)
      if (path === '/api/quiz/next' && req.method === 'GET') {
        const quizLimit = await getSettingInt(env, 'quiz_daily_limit', 100);
        const answeredRow = await env.DB.prepare('SELECT COUNT(*) as c FROM quiz_attempts WHERE user_id = ? AND bd_date = ?')
          .bind(user.id, today)
          .first<{ c: number }>();
        const answeredToday = answeredRow?.c || 0;
        if (answeredToday >= quizLimit) {
          return json({ question: null, answeredToday, dailyLimit: quizLimit, completed: true }, 200, cors);
        }
        const q = await env.DB.prepare(
          `SELECT id, category, question_bn, options_json FROM quiz_questions
           WHERE is_active = 1 AND id NOT IN (SELECT question_id FROM quiz_attempts WHERE user_id = ? AND bd_date = ?)
           ORDER BY id ASC LIMIT 1`
        )
          .bind(user.id, today)
          .first<{ id: string; category: string; question_bn: string; options_json: string }>();

        if (!q) {
          return json({ question: null, answeredToday, dailyLimit: quizLimit, completed: true }, 200, cors);
        }
        return json(
          {
            question: { id: q.id, category: q.category, question: q.question_bn, options: JSON.parse(q.options_json) },
            answeredToday,
            dailyLimit: quizLimit,
            completed: false,
            rewardPerCorrect: centsToNum(await getSettingInt(env, 'quiz_reward_coin_cents', 50)),
          },
          200,
          cors
        );
      }

      // Daily Quiz: Submit Answer (Server-graded)
      if (path === '/api/quiz/answer' && req.method === 'POST') {
        const okRate = await checkRateLimit(env, `quiz:${user.id}`, 30, 60);
        if (!okRate) {
          await logFraud(env, user.id, 'quiz_velocity', 'medium', ip, 'Quiz answer rate limit exceeded');
          return json({ error: 'অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।' }, 429, cors);
        }
        const body = await readJson<{ questionId?: string; selectedIndex?: number; turnstileToken?: string }>(req);
        if (!body?.questionId || typeof body.selectedIndex !== 'number' || body.selectedIndex < 0 || body.selectedIndex > 3) {
          return json({ error: 'Valid questionId and selectedIndex (0-3) required.' }, 400, cors);
        }
        const turnstile = await verifyTurnstile(env, body.turnstileToken, ip, user.id);
        if (!turnstile.ok) return json({ error: turnstile.error }, turnstile.status || 403, cors);

        const q = await env.DB.prepare('SELECT id, correct_index, explanation_bn FROM quiz_questions WHERE id = ? AND is_active = 1')
          .bind(body.questionId)
          .first<{ id: string; correct_index: number; explanation_bn: string }>();
        if (!q) return json({ error: 'Question not found.' }, 404, cors);

        const already = await env.DB.prepare('SELECT id FROM quiz_attempts WHERE user_id = ? AND question_id = ? AND bd_date = ?')
          .bind(user.id, q.id, today)
          .first();
        if (already) return json({ error: 'এই প্রশ্নের উত্তর আজ ইতিমধ্যেই জমা দেওয়া হয়েছে।' }, 409, cors);

        const isCorrect = Math.floor(body.selectedIndex) === q.correct_index;
        const rewardCents = isCorrect ? await getSettingInt(env, 'quiz_reward_coin_cents', 50) : 0;
        const newBalance = user.coin_cents + rewardCents;
        const attemptId = crypto.randomUUID();

        const stmts = [
          env.DB.prepare(
            'INSERT INTO quiz_attempts (id, user_id, question_id, bd_date, selected_index, is_correct, reward_cents) VALUES (?, ?, ?, ?, ?, ?, ?)'
          ).bind(attemptId, user.id, q.id, today, Math.floor(body.selectedIndex), isCorrect ? 1 : 0, rewardCents),
        ];
        if (isCorrect) {
          stmts.push(
            env.DB.prepare('UPDATE users SET coin_cents = coin_cents + ?, quiz_correct_total = quiz_correct_total + 1, updated_at = datetime("now") WHERE id = ?').bind(
              rewardCents,
              user.id
            ),
            env.DB.prepare(
              'INSERT INTO coin_ledger (id, user_id, entry_type, amount_cents, balance_after_cents, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(crypto.randomUUID(), user.id, 'quiz_reward', rewardCents, newBalance, 'quiz', attemptId, `quiz:${user.id}:${q.id}:${today}`, 'সঠিক কুইজ উত্তর পুরস্কার')
          );
        }
        await env.DB.batch(stmts);
        const updated = (await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>())!;
        return json(
          { isCorrect, correctIndex: q.correct_index, explanation: q.explanation_bn, reward: centsToNum(rewardCents), user: sanitizeUser(updated) },
          200,
          cors
        );
      }

      // Scratch Card (Server-side CSPRNG, 1/day)
      if (path === '/api/scratch/claim' && req.method === 'POST') {
        const okRate = await checkRateLimit(env, `scratch:${user.id}`, 10, 60);
        if (!okRate) return json({ error: 'Too many requests.' }, 429, cors);
        const body = await readJson<{ turnstileToken?: string }>(req);
        const turnstile = await verifyTurnstile(env, body?.turnstileToken, ip, user.id);
        if (!turnstile.ok) return json({ error: turnstile.error }, turnstile.status || 403, cors);

        const existing = await env.DB.prepare('SELECT reward_cents FROM scratch_cards WHERE user_id = ? AND bd_date = ?')
          .bind(user.id, today)
          .first<{ reward_cents: number }>();
        if (existing) return json({ error: 'আজকের স্ক্র্যাচ কার্ড ইতিমধ্যেই ব্যবহার হয়েছে।', reward: centsToNum(existing.reward_cents) }, 409, cors);

        const rewardCents = secureScratchRewardCents();
        const cardId = crypto.randomUUID();
        const newBalance = user.coin_cents + rewardCents;

        await env.DB.batch([
          env.DB.prepare('INSERT INTO scratch_cards (id, user_id, bd_date, reward_cents) VALUES (?, ?, ?, ?)').bind(cardId, user.id, today, rewardCents),
          env.DB.prepare('UPDATE users SET coin_cents = coin_cents + ?, updated_at = datetime("now") WHERE id = ?').bind(rewardCents, user.id),
          env.DB.prepare(
            'INSERT INTO coin_ledger (id, user_id, entry_type, amount_cents, balance_after_cents, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(crypto.randomUUID(), user.id, 'scratch_reward', rewardCents, newBalance, 'scratch', cardId, `scratch:${user.id}:${today}`, 'লাকি স্ক্র্যাচ কার্ড পুরস্কার'),
        ]);
        const updated = (await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>())!;
        return json({ reward: centsToNum(rewardCents), user: sanitizeUser(updated) }, 200, cors);
      }

      // Trees: List mine
      if (path === '/api/trees' && req.method === 'GET') {
        const res = await env.DB.prepare('SELECT * FROM trees WHERE user_id = ? ORDER BY planted_at DESC').bind(user.id).all();
        return json(
          {
            trees: res.results.map((t) => ({
              id: t.id,
              speciesId: t.species_id,
              name: t.name_bn,
              emoji: t.emoji,
              location: t.location_label,
              countryCode: t.country_code,
              growthPct: Number(t.growth_pct),
              waterCount: Number(t.water_count),
              status: t.status,
              harvestReward: centsToNum(Number(t.harvest_reward_cents)),
              photoUrl: t.photo_key ? `/api/media/${t.photo_key}` : null,
              plantedAt: t.planted_at,
              harvestedAt: t.harvested_at,
            })),
          },
          200,
          cors
        );
      }

      // Trees: Plant
      if (path === '/api/trees/plant' && req.method === 'POST') {
        const body = await readJson<{ speciesId?: string; location?: string; countryCode?: string }>(req);
        if (!body?.speciesId) return json({ error: 'speciesId is required.' }, 400, cors);
        const location = (body.location || 'বাংলাদেশ').trim().slice(0, 60);
        const countryCode = (body.countryCode || 'BD').trim().toUpperCase().slice(0, 4);

        const sp = await env.DB.prepare('SELECT * FROM tree_species WHERE id = ? AND is_active = 1')
          .bind(body.speciesId)
          .first<{ id: string; name_bn: string; emoji: string; plant_cost_cents: number; harvest_reward_cents: number }>();
        if (!sp) return json({ error: 'Tree species not found.' }, 404, cors);
        if (user.coin_cents < sp.plant_cost_cents) {
          return json({ error: `পর্যাপ্ত কয়েন নেই। প্রয়োজন: ${centsToNum(sp.plant_cost_cents)} কয়েন।` }, 400, cors);
        }

        const treeId = crypto.randomUUID();
        const newBalance = user.coin_cents - sp.plant_cost_cents;
        await env.DB.batch([
          env.DB.prepare('UPDATE users SET coin_cents = coin_cents - ?, updated_at = datetime("now") WHERE id = ? AND coin_cents >= ?')
            .bind(sp.plant_cost_cents, user.id, sp.plant_cost_cents),
          env.DB.prepare(
            'INSERT INTO trees (id, user_id, species_id, name_bn, emoji, location_label, country_code, growth_pct, status, harvest_reward_cents) VALUES (?, ?, ?, ?, ?, ?, ?, 15, ?, ?)'
          ).bind(treeId, user.id, sp.id, sp.name_bn, sp.emoji, location, countryCode, 'growing', sp.harvest_reward_cents),
          env.DB.prepare(
            'INSERT INTO coin_ledger (id, user_id, entry_type, amount_cents, balance_after_cents, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(crypto.randomUUID(), user.id, 'tree_plant', -sp.plant_cost_cents, newBalance, 'tree', treeId, `plant:${treeId}`, `${sp.name_bn} রোপণ`),
        ]);
        const updated = (await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>())!;
        return json({ treeId, user: sanitizeUser(updated) }, 201, cors);
      }

      // Trees: Water
      if (/^\/api\/trees\/[^/]+\/water$/.test(path) && req.method === 'POST') {
        const treeId = path.split('/')[3];
        const tree = await env.DB.prepare('SELECT * FROM trees WHERE id = ? AND user_id = ?')
          .bind(treeId, user.id)
          .first<{ id: string; species_id: string; name_bn: string; growth_pct: number; status: string }>();
        if (!tree) return json({ error: 'Tree not found.' }, 404, cors);
        if (tree.status !== 'growing') return json({ error: 'এই গাছটি ইতিমধ্যেই পূর্ণ হয়েছে।' }, 400, cors);

        const sp = await env.DB.prepare('SELECT water_cost_cents, water_growth_pct FROM tree_species WHERE id = ?')
          .bind(tree.species_id)
          .first<{ water_cost_cents: number; water_growth_pct: number }>();
        const waterCost = sp?.water_cost_cents ?? 20;
        const delta = sp?.water_growth_pct ?? 20;
        if (user.coin_cents < waterCost) {
          return json({ error: `পানি দিতে ${centsToNum(waterCost)} কয়েন প্রয়োজন।` }, 400, cors);
        }
        const nextPct = Math.min(100, tree.growth_pct + delta);
        const nextStatus = nextPct >= 100 ? 'mature' : 'growing';
        const newBalance = user.coin_cents - waterCost;

        await env.DB.batch([
          env.DB.prepare('UPDATE users SET coin_cents = coin_cents - ?, updated_at = datetime("now") WHERE id = ? AND coin_cents >= ?')
            .bind(waterCost, user.id, waterCost),
          env.DB.prepare('UPDATE trees SET growth_pct = ?, water_count = water_count + 1, last_watered_at = datetime("now"), status = ? WHERE id = ? AND user_id = ?')
            .bind(nextPct, nextStatus, tree.id, user.id),
          env.DB.prepare(
            'INSERT INTO coin_ledger (id, user_id, entry_type, amount_cents, balance_after_cents, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(crypto.randomUUID(), user.id, 'tree_water', -waterCost, newBalance, 'tree', tree.id, `water:${crypto.randomUUID()}`, `${tree.name_bn}-এ পানি প্রদান`),
        ]);
        const updated = (await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>())!;
        return json({ growthPct: nextPct, status: nextStatus, user: sanitizeUser(updated) }, 200, cors);
      }

      // Trees: Harvest
      if (/^\/api\/trees\/[^/]+\/harvest$/.test(path) && req.method === 'POST') {
        const treeId = path.split('/')[3];
        const tree = await env.DB.prepare('SELECT * FROM trees WHERE id = ? AND user_id = ?')
          .bind(treeId, user.id)
          .first<{ id: string; name_bn: string; status: string; harvest_reward_cents: number }>();
        if (!tree) return json({ error: 'Tree not found.' }, 404, cors);
        if (tree.status !== 'mature') return json({ error: 'গাছটি এখনো সংগ্রহের উপযোগী হয়নি।' }, 400, cors);
        const newBalance = user.coin_cents + tree.harvest_reward_cents;

        await env.DB.batch([
          env.DB.prepare("UPDATE trees SET status = 'harvested', harvested_at = datetime('now') WHERE id = ? AND user_id = ? AND status = 'mature'")
            .bind(tree.id, user.id),
          env.DB.prepare('UPDATE users SET coin_cents = coin_cents + ?, updated_at = datetime("now") WHERE id = ?')
            .bind(tree.harvest_reward_cents, user.id),
          env.DB.prepare(
            'INSERT INTO coin_ledger (id, user_id, entry_type, amount_cents, balance_after_cents, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(crypto.randomUUID(), user.id, 'tree_harvest', tree.harvest_reward_cents, newBalance, 'tree', tree.id, `harvest:${tree.id}`, `${tree.name_bn} রিটার্ন সংগ্রহ`),
        ]);
        const updated = (await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>())!;
        return json({ reward: centsToNum(tree.harvest_reward_cents), user: sanitizeUser(updated) }, 200, cors);
      }

      // Trees: Upload photo to R2
      if (/^\/api\/trees\/[^/]+\/photo$/.test(path) && req.method === 'POST') {
        const treeId = path.split('/')[3];
        const tree = await env.DB.prepare('SELECT id FROM trees WHERE id = ? AND user_id = ?').bind(treeId, user.id).first();
        if (!tree) return json({ error: 'Tree not found.' }, 404, cors);

        const contentType = (req.headers.get('Content-Type') || '').split(';')[0].trim().toLowerCase();
        if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
          return json({ error: 'Only JPEG, PNG, or WebP images are allowed.' }, 400, cors);
        }
        const buf = await req.arrayBuffer();
        if (buf.byteLength === 0 || buf.byteLength > MAX_UPLOAD_BYTES) {
          return json({ error: 'Image must be between 1 byte and 2 MB.' }, 400, cors);
        }
        const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
        const key = `trees/${user.id}/${crypto.randomUUID()}.${ext}`;
        await env.MEDIA.put(key, buf, { httpMetadata: { contentType, cacheControl: 'public, max-age=86400' } });
        await env.DB.prepare('UPDATE trees SET photo_key = ? WHERE id = ? AND user_id = ?').bind(key, treeId, user.id).run();
        return json({ photoUrl: `/api/media/${key}` }, 200, cors);
      }

      // Wallet: Summary & ledgers
      if (path === '/api/wallet' && req.method === 'GET') {
        const ledger = await env.DB.prepare('SELECT * FROM coin_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 30').bind(user.id).all();
        const bdtLedger = await env.DB.prepare('SELECT * FROM bdt_ledger WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').bind(user.id).all();
        const redemptions = await env.DB.prepare('SELECT * FROM redemptions WHERE user_id = ? ORDER BY created_at DESC LIMIT 20').bind(user.id).all();
        const donations = await env.DB.prepare(
          'SELECT d.*, o.name_bn as org_name FROM donations d JOIN donation_orgs o ON o.id = d.org_id WHERE d.user_id = ? ORDER BY d.created_at DESC LIMIT 20'
        )
          .bind(user.id)
          .all();
        const settlements = await env.DB.prepare('SELECT * FROM settlements WHERE user_id = ? ORDER BY created_at DESC LIMIT 12').bind(user.id).all();
        const coinsPerBdt = await getSettingInt(env, 'coins_per_bdt', 100);
        const minRechargeBdt = await getSettingInt(env, 'min_recharge_bdt', 20);
        return json(
          {
            coinBalance: centsToNum(user.coin_cents),
            bdtBalance: centsToNum(user.bdt_paisa),
            currentMonth: monthKey(),
            coinsPerBdt,
            minRechargeBdt,
            ledger: ledger.results.map((r) => ({
              id: r.id,
              entryType: r.entry_type,
              amount: centsToNum(Number(r.amount_cents)),
              balanceAfter: centsToNum(Number(r.balance_after_cents)),
              note: r.note,
              createdAt: r.created_at,
            })),
            bdtLedger: bdtLedger.results.map((r) => ({
              id: r.id,
              entryType: r.entry_type,
              amount: centsToNum(Number(r.amount_paisa)),
              balanceAfter: centsToNum(Number(r.balance_after_paisa)),
              note: r.note,
              createdAt: r.created_at,
            })),
            redemptions: redemptions.results.map((r) => ({
              id: r.id,
              operator: r.operator,
              mobileNumber: r.mobile_number,
              amountBdt: centsToNum(Number(r.amount_paisa)),
              status: r.status,
              adminNote: r.admin_note,
              createdAt: r.created_at,
            })),
            donations: donations.results.map((d) => ({
              id: d.id,
              orgName: d.org_name,
              source: d.source,
              amountBdt: centsToNum(Number(d.amount_paisa)),
              coinsUsed: centsToNum(Number(d.coins_used_cents)),
              receiptCode: d.receipt_code,
              createdAt: d.created_at,
            })),
            settlements: settlements.results.map((s) => ({
              id: s.id,
              monthKey: s.month_key,
              coinsConverted: centsToNum(Number(s.coins_converted_cents)),
              bdtCredited: centsToNum(Number(s.bdt_credited_paisa)),
              coinsPerBdt: Number(s.coins_per_bdt),
              status: s.status,
              createdAt: s.created_at,
            })),
          },
          200,
          cors
        );
      }

      // Mobile Recharge request (deducts settled BDT atomically, queued for admin fulfillment)
      if (path === '/api/wallet/recharge' && req.method === 'POST') {
        const body = await readJson<{ operator?: string; mobileNumber?: string; amountBdt?: number; turnstileToken?: string }>(req);
        const turnstile = await verifyTurnstile(env, body?.turnstileToken, ip, user.id);
        if (!turnstile.ok) return json({ error: turnstile.error }, turnstile.status || 403, cors);

        const operator = body?.operator || '';
        const mobileNumber = (body?.mobileNumber || '').replace(/\D/g, '');
        const minBdt = await getSettingInt(env, 'min_recharge_bdt', 20);
        const amountBdt = Number(body?.amountBdt || 0);
        const amountPaisa = Math.round(amountBdt * 100);

        if (!OPERATORS.has(operator) || !BD_MOBILE_REGEX.test(mobileNumber)) {
          return json({ error: 'সঠিক অপারেটর এবং ১১ সংখ্যার মোবাইল নম্বর দিন (01XXXXXXXXX)।' }, 400, cors);
        }
        if (!Number.isFinite(amountBdt) || amountBdt < minBdt || amountBdt > 5000) {
          return json({ error: `রিচার্জের পরিমাণ ৳${minBdt} থেকে ৳5000 এর মধ্যে হতে হবে।` }, 400, cors);
        }
        if (user.bdt_paisa < amountPaisa) {
          return json({ error: 'পর্যাপ্ত টাকা (৳) ব্যালেন্স নেই। মাসিক সেটেলমেন্ট সম্পন্ন হলে ব্যালেন্স যুক্ত হবে।' }, 400, cors);
        }
        const pendingDup = await env.DB.prepare("SELECT COUNT(*) as c FROM redemptions WHERE user_id = ? AND status = 'pending'")
          .bind(user.id)
          .first<{ c: number }>();
        if ((pendingDup?.c || 0) >= 3) {
          await logFraud(env, user.id, 'recharge_velocity', 'medium', ip, 'Multiple pending recharge requests');
          return json({ error: 'একসাথে সর্বোচ্চ ৩টি পেন্ডিং রিচার্জ রিকোয়েস্ট থাকতে পারে।' }, 429, cors);
        }

        const id = crypto.randomUUID();
        const newBdt = user.bdt_paisa - amountPaisa;
        await env.DB.batch([
          env.DB.prepare('UPDATE users SET bdt_paisa = bdt_paisa - ?, updated_at = datetime("now") WHERE id = ? AND bdt_paisa >= ?')
            .bind(amountPaisa, user.id, amountPaisa),
          env.DB.prepare('INSERT INTO redemptions (id, user_id, operator, mobile_number, amount_paisa, status) VALUES (?, ?, ?, ?, ?, ?)')
            .bind(id, user.id, operator, mobileNumber, amountPaisa, 'pending'),
          env.DB.prepare(
            'INSERT INTO bdt_ledger (id, user_id, entry_type, amount_paisa, balance_after_paisa, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
          ).bind(crypto.randomUUID(), user.id, 'recharge_debit', -amountPaisa, newBdt, 'redemption', id, `recharge:${id}`, `${operator} রিচার্জ রিকোয়েস্ট`),
        ]);
        const updated = (await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>())!;
        return json({ id, status: 'pending', user: sanitizeUser(updated) }, 201, cors);
      }

      // Donation (supports settled BDT or coins)
      if (path === '/api/wallet/donate' && req.method === 'POST') {
        const body = await readJson<{ orgId?: string; source?: 'bdt' | 'coin'; amount?: number; turnstileToken?: string }>(req);
        const turnstile = await verifyTurnstile(env, body?.turnstileToken, ip, user.id);
        if (!turnstile.ok) return json({ error: turnstile.error }, turnstile.status || 403, cors);

        const org = await env.DB.prepare('SELECT id, name_bn FROM donation_orgs WHERE id = ? AND is_active = 1')
          .bind(body?.orgId || '')
          .first<{ id: string; name_bn: string }>();
        if (!org) return json({ error: 'সংস্থা পাওয়া যায়নি।' }, 404, cors);

        const source = body?.source === 'coin' ? 'coin' : 'bdt';
        const amount = Number(body?.amount || 0);
        if (!Number.isFinite(amount) || amount <= 0) return json({ error: 'সঠিক পরিমাণ দিন।' }, 400, cors);

        const donationId = crypto.randomUUID();
        const receiptCode = `GC-${crypto.randomUUID().slice(0, 8).toUpperCase()}`;

        if (source === 'coin') {
          const coinsPerBdt = await getSettingInt(env, 'coins_per_bdt', 100);
          const coinCents = Math.round(amount * 100);
          if (coinCents < 100 || user.coin_cents < coinCents) {
            return json({ error: 'সর্বনিম্ন ১ কয়েন এবং পর্যাপ্ত কয়েন ব্যালেন্স প্রয়োজন।' }, 400, cors);
          }
          const bdtEquivPaisa = Math.round(coinCents / coinsPerBdt);
          const newCoin = user.coin_cents - coinCents;
          await env.DB.batch([
            env.DB.prepare('UPDATE users SET coin_cents = coin_cents - ?, updated_at = datetime("now") WHERE id = ? AND coin_cents >= ?')
              .bind(coinCents, user.id, coinCents),
            env.DB.prepare('UPDATE donation_orgs SET total_received_paisa = total_received_paisa + ? WHERE id = ?').bind(bdtEquivPaisa, org.id),
            env.DB.prepare('INSERT INTO donations (id, user_id, org_id, source, amount_paisa, coins_used_cents, receipt_code) VALUES (?, ?, ?, ?, ?, ?, ?)')
              .bind(donationId, user.id, org.id, 'coin', bdtEquivPaisa, coinCents, receiptCode),
            env.DB.prepare(
              'INSERT INTO coin_ledger (id, user_id, entry_type, amount_cents, balance_after_cents, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(crypto.randomUUID(), user.id, 'donation_debit', -coinCents, newCoin, 'donation', donationId, `donation:${donationId}`, `${org.name_bn}-এ ডোনেশন`),
          ]);
        } else {
          const paisa = Math.round(amount * 100);
          if (paisa < 100 || user.bdt_paisa < paisa) {
            return json({ error: 'সর্বনিম্ন ৳১ এবং পর্যাপ্ত টাকা ব্যালেন্স প্রয়োজন।' }, 400, cors);
          }
          const newBdt = user.bdt_paisa - paisa;
          await env.DB.batch([
            env.DB.prepare('UPDATE users SET bdt_paisa = bdt_paisa - ?, updated_at = datetime("now") WHERE id = ? AND bdt_paisa >= ?')
              .bind(paisa, user.id, paisa),
            env.DB.prepare('UPDATE donation_orgs SET total_received_paisa = total_received_paisa + ? WHERE id = ?').bind(paisa, org.id),
            env.DB.prepare('INSERT INTO donations (id, user_id, org_id, source, amount_paisa, coins_used_cents, receipt_code) VALUES (?, ?, ?, ?, ?, ?, ?)')
              .bind(donationId, user.id, org.id, 'bdt', paisa, 0, receiptCode),
            env.DB.prepare(
              'INSERT INTO bdt_ledger (id, user_id, entry_type, amount_paisa, balance_after_paisa, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
            ).bind(crypto.randomUUID(), user.id, 'donation_debit', -paisa, newBdt, 'donation', donationId, `donation:${donationId}`, `${org.name_bn}-এ ডোনেশন`),
          ]);
        }
        const updated = (await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(user.id).first<UserRow>())!;
        return json({ id: donationId, receiptCode, user: sanitizeUser(updated) }, 201, cors);
      }

      // ===== ADMIN ROUTES (strictly enforce user.role === 'admin') =====
      if (path.startsWith('/api/admin/')) {
        if (user.role !== 'admin') {
          await logFraud(env, user.id, 'unauthorized_admin_access', 'high', ip, `Attempted ${req.method} ${path}`);
          return json({ error: 'Admin access required.' }, 403, cors);
        }

        if (path === '/api/admin/overview' && req.method === 'GET') {
          const usersCount = await env.DB.prepare('SELECT COUNT(*) as c FROM users').first<{ c: number }>();
          const coinsSum = await env.DB.prepare('SELECT COALESCE(SUM(coin_cents), 0) as s FROM users').first<{ s: number }>();
          const bdtSum = await env.DB.prepare('SELECT COALESCE(SUM(bdt_paisa), 0) as s FROM users').first<{ s: number }>();
          const pendingRecharge = await env.DB.prepare("SELECT COUNT(*) as c FROM redemptions WHERE status = 'pending'").first<{ c: number }>();
          const donationsSum = await env.DB.prepare('SELECT COALESCE(SUM(amount_paisa), 0) as s FROM donations').first<{ s: number }>();
          const openFraud = await env.DB.prepare('SELECT COUNT(*) as c FROM fraud_events WHERE resolved = 0').first<{ c: number }>();
          return json(
            {
              stats: {
                totalUsers: usersCount?.c || 0,
                circulatingCoins: centsToNum(coinsSum?.s || 0),
                totalBdtLiabilities: centsToNum(bdtSum?.s || 0),
                pendingRecharges: pendingRecharge?.c || 0,
                totalDonationsBdt: centsToNum(donationsSum?.s || 0),
                unresolvedFraudEvents: openFraud?.c || 0,
              },
              coinsPerBdt: await getSettingInt(env, 'coins_per_bdt', 100),
              minRechargeBdt: await getSettingInt(env, 'min_recharge_bdt', 20),
              currentMonth: monthKey(),
              readiness: {
                googleSignInConfigured: Boolean(env.GOOGLE_CLIENT_ID),
                turnstileConfigured: Boolean(env.TURNSTILE_SECRET_KEY),
                jwtConfigured: Boolean(env.JWT_SECRET),
                database: 'cloudflare-d1',
                storage: 'cloudflare-r2',
              },
            },
            200,
            cors
          );
        }

        if (path === '/api/admin/users' && req.method === 'GET') {
          const res = await env.DB.prepare('SELECT * FROM users ORDER BY created_at DESC LIMIT 100').all<UserRow>();
          return json({ users: res.results.map(sanitizeUser) }, 200, cors);
        }

        if (/^\/api\/admin\/users\/[^/]+$/.test(path) && req.method === 'PATCH') {
          const targetId = path.split('/')[4];
          const body = await readJson<{ isBanned?: boolean; banReason?: string; role?: 'user' | 'admin' }>(req);
          if (targetId === user.id && body?.isBanned === true) {
            return json({ error: 'You cannot suspend your own admin account.' }, 400, cors);
          }
          if (typeof body?.isBanned === 'boolean') {
            await env.DB.prepare('UPDATE users SET is_banned = ?, ban_reason = ?, updated_at = datetime("now") WHERE id = ?')
              .bind(body.isBanned ? 1 : 0, (body.banReason || '').slice(0, 200), targetId)
              .run();
          }
          if (body?.role === 'user' || body?.role === 'admin') {
            await env.DB.prepare('UPDATE users SET role = ?, updated_at = datetime("now") WHERE id = ?').bind(body.role, targetId).run();
          }
          const updated = await env.DB.prepare('SELECT * FROM users WHERE id = ?').bind(targetId).first<UserRow>();
          if (!updated) return json({ error: 'User not found.' }, 404, cors);
          return json({ user: sanitizeUser(updated) }, 200, cors);
        }

        if (path === '/api/admin/redemptions' && req.method === 'GET') {
          const res = await env.DB.prepare(
            'SELECT r.*, u.name as user_name, u.email as user_email FROM redemptions r JOIN users u ON u.id = r.user_id ORDER BY r.created_at DESC LIMIT 100'
          ).all();
          return json(
            {
              redemptions: res.results.map((r) => ({
                id: r.id,
                userName: r.user_name,
                userEmail: r.user_email,
                operator: r.operator,
                mobileNumber: r.mobile_number,
                amountBdt: centsToNum(Number(r.amount_paisa)),
                status: r.status,
                adminNote: r.admin_note,
                createdAt: r.created_at,
              })),
            },
            200,
            cors
          );
        }

        if (/^\/api\/admin\/redemptions\/[^/]+$/.test(path) && req.method === 'PATCH') {
          const id = path.split('/')[4];
          const body = await readJson<{ status?: 'approved' | 'paid' | 'rejected'; adminNote?: string }>(req);
          if (!body?.status || !['approved', 'paid', 'rejected'].includes(body.status)) {
            return json({ error: 'Invalid status.' }, 400, cors);
          }
          const rec = await env.DB.prepare('SELECT * FROM redemptions WHERE id = ?')
            .bind(id)
            .first<{ id: string; user_id: string; amount_paisa: number; status: string }>();
          if (!rec) return json({ error: 'Redemption not found.' }, 404, cors);
          if (rec.status === 'rejected' || rec.status === 'paid') {
            return json({ error: 'Redemption already finalized.' }, 409, cors);
          }
          const note = (body.adminNote || '').slice(0, 200);
          if (body.status === 'rejected') {
            const target = await env.DB.prepare('SELECT bdt_paisa FROM users WHERE id = ?').bind(rec.user_id).first<{ bdt_paisa: number }>();
            const nextBdt = (target?.bdt_paisa || 0) + rec.amount_paisa;
            await env.DB.batch([
              env.DB.prepare("UPDATE redemptions SET status = 'rejected', admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?")
                .bind(note, user.id, id),
              env.DB.prepare('UPDATE users SET bdt_paisa = bdt_paisa + ?, updated_at = datetime("now") WHERE id = ?').bind(rec.amount_paisa, rec.user_id),
              env.DB.prepare(
                'INSERT INTO bdt_ledger (id, user_id, entry_type, amount_paisa, balance_after_paisa, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
              ).bind(crypto.randomUUID(), rec.user_id, 'recharge_refund', rec.amount_paisa, nextBdt, 'redemption', id, `refund:${id}`, 'রিচার্জ বাতিল রিফান্ড'),
            ]);
          } else {
            await env.DB.prepare("UPDATE redemptions SET status = ?, admin_note = ?, reviewed_by = ?, reviewed_at = datetime('now') WHERE id = ?")
              .bind(body.status, note, user.id, id)
              .run();
          }
          return json({ ok: true }, 200, cors);
        }

        if (path === '/api/admin/settlements/run' && req.method === 'POST') {
          const body = await readJson<{ month?: string; coinsPerBdt?: number }>(req);
          const m = body?.month && /^\d{4}-\d{2}$/.test(body.month) ? body.month : monthKey();
          const rate = body?.coinsPerBdt && body.coinsPerBdt >= 1 ? Math.floor(body.coinsPerBdt) : await getSettingInt(env, 'coins_per_bdt', 100);
          await env.DB.prepare('INSERT INTO admin_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime("now")')
            .bind('coins_per_bdt', String(rate))
            .run();

          const eligible = await env.DB.prepare('SELECT id, coin_cents, bdt_paisa FROM users WHERE coin_cents >= ? AND is_banned = 0')
            .bind(rate)
            .all<{ id: string; coin_cents: number; bdt_paisa: number }>();

          let settledUsers = 0;
          let totalBdtPaisa = 0;

          for (const u of eligible.results) {
            const existing = await env.DB.prepare('SELECT id FROM settlements WHERE month_key = ? AND user_id = ?').bind(m, u.id).first();
            if (existing) continue;
            const bdtPaisa = Math.floor(u.coin_cents / rate);
            if (bdtPaisa <= 0) continue;
            const coinsToConvertCents = bdtPaisa * rate;
            const sid = crypto.randomUUID();
            const newCoin = u.coin_cents - coinsToConvertCents;
            const newBdt = u.bdt_paisa + bdtPaisa;

            await env.DB.batch([
              env.DB.prepare('INSERT INTO settlements (id, month_key, user_id, coins_converted_cents, bdt_credited_paisa, coins_per_bdt, status, executed_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
                .bind(sid, m, u.id, coinsToConvertCents, bdtPaisa, rate, 'completed', user.id),
              env.DB.prepare('UPDATE users SET coin_cents = coin_cents - ?, bdt_paisa = bdt_paisa + ?, updated_at = datetime("now") WHERE id = ? AND coin_cents >= ?')
                .bind(coinsToConvertCents, bdtPaisa, u.id, coinsToConvertCents),
              env.DB.prepare(
                'INSERT INTO coin_ledger (id, user_id, entry_type, amount_cents, balance_after_cents, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
              ).bind(crypto.randomUUID(), u.id, 'settlement_debit', -coinsToConvertCents, newCoin, 'settlement', sid, `settle_c:${m}:${u.id}`, `${m} মাসিক সেটেলমেন্ট`),
              env.DB.prepare(
                'INSERT INTO bdt_ledger (id, user_id, entry_type, amount_paisa, balance_after_paisa, ref_type, ref_id, idempotency_key, note) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
              ).bind(crypto.randomUUID(), u.id, 'settlement_credit', bdtPaisa, newBdt, 'settlement', sid, `settle_b:${m}:${u.id}`, `${m} মাসিক সেটেলমেন্ট ক্রেডিট`),
            ]);
            settledUsers++;
            totalBdtPaisa += bdtPaisa;
          }
          return json({ month: m, coinsPerBdt: rate, settledUsers, totalBdtCredited: centsToNum(totalBdtPaisa) }, 200, cors);
        }

        if (path === '/api/admin/quiz' && req.method === 'GET') {
          const res = await env.DB.prepare('SELECT * FROM quiz_questions ORDER BY created_at DESC').all();
          return json(
            {
              questions: res.results.map((q) => ({
                id: q.id,
                category: q.category,
                question: q.question_bn,
                options: JSON.parse(String(q.options_json)),
                correctIndex: Number(q.correct_index),
                explanation: q.explanation_bn,
                isActive: q.is_active === 1,
              })),
            },
            200,
            cors
          );
        }

        if (path === '/api/admin/quiz' && req.method === 'POST') {
          const body = await readJson<{ category?: string; question?: string; options?: string[]; correctIndex?: number; explanation?: string }>(req);
          if (
            !body?.question ||
            !Array.isArray(body.options) ||
            body.options.length !== 4 ||
            typeof body.correctIndex !== 'number' ||
            body.correctIndex < 0 ||
            body.correctIndex > 3
          ) {
            return json({ error: 'Question, 4 options, and correctIndex (0-3) are required.' }, 400, cors);
          }
          const id = `q-${crypto.randomUUID().slice(0, 8)}`;
          await env.DB.prepare(
            'INSERT INTO quiz_questions (id, category, question_bn, options_json, correct_index, explanation_bn) VALUES (?, ?, ?, ?, ?, ?)'
          )
            .bind(id, (body.category || 'সাধারণ জ্ঞান').slice(0, 60), body.question.slice(0, 300), JSON.stringify(body.options.map((o) => String(o).slice(0, 120))), Math.floor(body.correctIndex), (body.explanation || '').slice(0, 300))
            .run();
          return json({ id }, 201, cors);
        }

        if (/^\/api\/admin\/quiz\/[^/]+$/.test(path) && req.method === 'DELETE') {
          const id = path.split('/')[4];
          await env.DB.prepare('UPDATE quiz_questions SET is_active = 0 WHERE id = ?').bind(id).run();
          return json({ ok: true }, 200, cors);
        }

        if (path === '/api/admin/fraud' && req.method === 'GET') {
          const res = await env.DB.prepare('SELECT * FROM fraud_events ORDER BY created_at DESC LIMIT 100').all();
          return json(
            {
              events: res.results.map((e) => ({
                id: e.id,
                userId: e.user_id,
                eventType: e.event_type,
                severity: e.severity,
                ipAddress: e.ip_address,
                details: e.details,
                resolved: e.resolved === 1,
                createdAt: e.created_at,
              })),
            },
            200,
            cors
          );
        }

        if (/^\/api\/admin\/fraud\/[^/]+\/resolve$/.test(path) && req.method === 'POST') {
          const id = path.split('/')[4];
          await env.DB.prepare('UPDATE fraud_events SET resolved = 1 WHERE id = ?').bind(id).run();
          return json({ ok: true }, 200, cors);
        }
      }

      return json({ error: 'Not found' }, 404, cors);
    } catch (err) {
      console.error('Worker error:', err);
      return json({ error: 'Internal server error' }, 500, cors);
    }
  },
};
