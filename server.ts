import crypto from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import express, { type Request, type Response, type NextFunction } from 'express';
import { createServer as createViteServer } from 'vite';
import { verifyFirebaseIdToken, type VerifiedFirebaseUser } from './worker/src/firebaseVerify';

interface UserRec {
  id: string;
  firebaseUid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  avatarUrl: string | null;
  authProvider: string;
  role: 'user' | 'admin';
  coinCents: number;
  bdtPaisa: number;
  checkinStreak: number;
  lastCheckinDate: string | null;
  quizCorrectTotal: number;
  isBanned: boolean;
  banReason: string | null;
  createdAt: string;
}

interface LedgerRec {
  id: string;
  userId: string;
  entryType: string;
  amountCents: number;
  balanceAfterCents: number;
  refType?: string;
  refId?: string;
  idempotencyKey: string;
  note: string;
  createdAt: string;
}

interface BdtLedgerRec {
  id: string;
  userId: string;
  entryType: string;
  amountPaisa: number;
  balanceAfterPaisa: number;
  refType?: string;
  refId?: string;
  idempotencyKey: string;
  note: string;
  createdAt: string;
}

interface QuizQuestionRec {
  id: string;
  category: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  isActive: boolean;
  createdAt: string;
}

interface QuizAttemptRec {
  id: string;
  userId: string;
  questionId: string;
  bdDate: string;
  selectedIndex: number;
  isCorrect: boolean;
  rewardCents: number;
  createdAt: string;
}

interface ScratchRec {
  id: string;
  userId: string;
  bdDate: string;
  rewardCents: number;
  claimedAt: string;
}

interface TreeSpeciesRec {
  id: string;
  name: string;
  emoji: string;
  plantCostCents: number;
  waterCostCents: number;
  waterGrowthPct: number;
  harvestRewardCents: number;
  description: string;
}

interface TreeRec {
  id: string;
  userId: string;
  speciesId: string;
  name: string;
  emoji: string;
  location: string;
  countryCode: string;
  growthPct: number;
  waterCount: number;
  status: 'growing' | 'mature' | 'harvested';
  harvestRewardCents: number;
  photoKey: string | null;
  plantedAt: string;
  harvestedAt: string | null;
}

interface RedemptionRec {
  id: string;
  userId: string;
  operator: string;
  mobileNumber: string;
  amountPaisa: number;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  adminNote: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  createdAt: string;
}

interface DonationOrgRec {
  id: string;
  name: string;
  category: string;
  description: string;
  totalReceivedPaisa: number;
}

interface DonationRec {
  id: string;
  userId: string;
  orgId: string;
  source: 'bdt' | 'coin';
  amountPaisa: number;
  coinsUsedCents: number;
  receiptCode: string;
  createdAt: string;
}

interface SettlementRec {
  id: string;
  monthKey: string;
  userId: string;
  coinsConvertedCents: number;
  bdtCreditedPaisa: number;
  coinsPerBdt: number;
  status: 'completed';
  executedBy: string;
  createdAt: string;
}

interface FraudRec {
  id: string;
  userId: string | null;
  eventType: string;
  severity: 'low' | 'medium' | 'high';
  ipAddress: string;
  details: string;
  resolved: boolean;
  createdAt: string;
}

interface TvChannelRec {
  id: string;
  title: string;
  category: string;
  emoji: string;
  youtubeEmbedUrl: string | null;
  isLive: boolean;
}

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getFirebaseProjectId(): string {
  return (process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || 'greencity-b0670').trim();
}

const OPERATORS = new Set(['Grameenphone', 'Robi', 'Banglalink', 'Airtel', 'Teletalk']);
const BD_MOBILE_REGEX = /^01[3-9]\d{8}$/;
const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

// Server-side in-memory store mirroring D1 schema (production uses Cloudflare D1 in /worker)
const users = new Map<string, UserRec>();
const usersByFirebaseUid = new Map<string, string>();
const usersByEmail = new Map<string, string>();
const coinLedger: LedgerRec[] = [];
const bdtLedger: BdtLedgerRec[] = [];
const usedIdempotency = new Set<string>();
const quizAttempts: QuizAttemptRec[] = [];
const scratchCards = new Map<string, ScratchRec>();
const trees = new Map<string, TreeRec>();
const redemptions = new Map<string, RedemptionRec>();
const donations: DonationRec[] = [];
const settlements: SettlementRec[] = [];
const fraudEvents: FraudRec[] = [];
const rateLimits = new Map<string, { count: number; windowStart: number }>();
const mediaStore = new Map<string, { buffer: Buffer; contentType: string }>();

const settings = {
  coinsPerBdt: 100,
  minRechargeBdt: 20,
  dailyCheckinCoinCents: 25,
  quizRewardCoinCents: 50,
  quizDailyLimit: 100,
  scratchMinCoinCents: 25,
  scratchMaxCoinCents: 500,
};

const quizQuestions = new Map<string, QuizQuestionRec>([
  ['q1', { id: 'q1', category: 'পরিবেশ ও প্রকৃতি', question: 'বাংলাদেশের জাতীয় গাছ কোনটি?', options: ['আম গাছ', 'বটগাছ', 'সুন্দরী গাছ', 'নারিকেল গাছ'], correctIndex: 0, explanation: 'বাংলাদেশের জাতীয় গাছ হলো আম গাছ (Mangifera indica)।', isActive: true, createdAt: new Date().toISOString() }],
  ['q2', { id: 'q2', category: 'জলবায়ু ও বায়ুমণ্ডল', question: 'গাছ সালোকসংশ্লেষণের মাধ্যমে বাতাস থেকে কোন গ্যাস শোষণ করে?', options: ['অক্সিজেন', 'কার্বন ডাই অক্সাইড', 'নাইট্রোজেন', 'হাইড্রোজেন'], correctIndex: 1, explanation: 'গাছ সূর্যের আলোর সাহায্যে কার্বন ডাই অক্সাইড শোষণ করে এবং অক্সিজেন ত্যাগ করে।', isActive: true, createdAt: new Date().toISOString() }],
  ['q3', { id: 'q3', category: 'বনাঞ্চল ও জীববৈচিত্র্য', question: 'বিশ্বের বৃহত্তম ম্যানগ্রোভ বন কোনটি?', options: ['আমাজন বন', 'সুন্দরবন', 'কঙ্গো রেইনফরেস্ট', 'টাইগা বন'], correctIndex: 1, explanation: 'বাংলাদেশ ও ভারতের উপকূলে অবস্থিত সুন্দরবন বিশ্বের বৃহত্তম ম্যানগ্রোভ বন।', isActive: true, createdAt: new Date().toISOString() }],
  ['q4', { id: 'q4', category: 'পুনর্ব্যবহার ও বর্জ্য', question: 'কোনটি প্রাকৃতিকভাবে পচনশীল (Biodegradable) বর্জ্য?', options: ['প্লাস্টিক বোতল', 'কাঁচের টুকরো', 'সবজির খোসা', 'অ্যালুমিনিয়াম ক্যান'], correctIndex: 2, explanation: 'সবজির খোসা ও জৈব বর্জ্য প্রাকৃতিকভাবে পচে মাটির উর্বরতা বাড়ায়।', isActive: true, createdAt: new Date().toISOString() }],
  ['q5', { id: 'q5', category: 'নবায়নযোগ্য শক্তি', question: 'নিচের কোনটি নবায়নযোগ্য শক্তির উৎস?', options: ['কয়লা', 'প্রাকৃতিক গ্যাস', 'সৌর শক্তি', 'পেট্রোলিয়াম'], correctIndex: 2, explanation: 'সৌর শক্তি, বায়ু শক্তি এবং জলবিদ্যুৎ নবায়নযোগ্য ও পরিবেশবান্ধব শক্তির উৎস।', isActive: true, createdAt: new Date().toISOString() }],
  ['q6', { id: 'q6', category: 'পরিবেশ দিবস', question: 'বিশ্ব পরিবেশ দিবস কবে পালিত হয়?', options: ['৫ জুন', '২২ এপ্রিল', '২১ মার্চ', '১৬ সেপ্টেম্বর'], correctIndex: 0, explanation: 'প্রতি বছর ৫ জুন বিশ্বজুড়ে পরিবেশ সংরক্ষণে সচেতনতা বাড়াতে বিশ্ব পরিবেশ দিবস পালিত হয়।', isActive: true, createdAt: new Date().toISOString() }],
  ['q7', { id: 'q7', category: 'পানি সংরক্ষণ', question: 'বৃষ্টির পানি সংরক্ষণ করে ব্যবহার করার পদ্ধতিকে কী বলে?', options: ['ডিফরেস্টেশন', 'রেইনওয়াটার হার্ভেস্টিং', 'ইরোশন', 'কন্ডেনসেশন'], correctIndex: 1, explanation: 'বৃষ্টির পানি ধরে রেখে গৃহস্থালি ও কৃষিকাজে ব্যবহার করার পদ্ধতি হলো রেইনওয়াটার হার্ভেস্টিং।', isActive: true, createdAt: new Date().toISOString() }],
  ['q8', { id: 'q8', category: 'ওজোন স্তর', question: 'পৃথিবীর ওজোন স্তর আমাদের কোন ক্ষতিকর রশ্মি থেকে রক্ষা করে?', options: ['ইনফ্রারেড রশ্মি', 'আল্ট্রাভায়োলেট (অতিবেগুনি) রশ্মি', 'রেডিও তরঙ্গ', 'মাইক্রোওয়েভ'], correctIndex: 1, explanation: 'ওজোন স্তর সূর্যের ক্ষতিকর অতিবেগুনি রশ্মি (UV) শোষণ করে জীবজগৎকে রক্ষা করে।', isActive: true, createdAt: new Date().toISOString() }],
  ['q9', { id: 'q9', category: 'বাংলাদেশের প্রকৃতি', question: 'বাংলাদেশের কোন গাছকে "চিরসবুজ রক্ষক" হিসেবে উপকূলে রোপণ করা হয়?', options: ['ম্যানগ্রোভ / সুন্দরী', 'ক্যাকটাস', 'পাইন', 'ওক'], correctIndex: 0, explanation: 'উপকূলীয় এলাকায় ঝড় ও জলোচ্ছ্বাস থেকে রক্ষায় ম্যানগ্রোভ ও সুন্দরী গাছ গুরুত্বপূর্ণ ভূমিকা রাখে।', isActive: true, createdAt: new Date().toISOString() }],
  ['q10', { id: 'q10', category: 'সবুজ শহর', question: 'শহরে তাপমাত্রা কমাতে ছাদে বাগান করার পদ্ধতি কী নামে পরিচিত?', options: ['রুফটপ গার্ডেনিং', 'মাইনিং', 'লগিং', 'কম্প্যাক্টিং'], correctIndex: 0, explanation: 'ছাদে বাগান (Rooftop Gardening) শহরের তাপমাত্রা কমায় এবং বায়ুর মান উন্নত করে।', isActive: true, createdAt: new Date().toISOString() }],
]);

const treeSpecies: TreeSpeciesRec[] = [
  { id: 'mango', name: 'আম গাছ', emoji: '🥭', plantCostCents: 200, waterCostCents: 25, waterGrowthPct: 20, harvestRewardCents: 400, description: 'বাংলাদেশের জাতীয় ফলদ গাছ; পূর্ণ হলে ২× রিটার্ন।' },
  { id: 'neem', name: 'নিম গাছ', emoji: '🌳', plantCostCents: 150, waterCostCents: 20, waterGrowthPct: 25, harvestRewardCents: 300, description: 'ঔষধি ও পরিবেশবান্ধব গাছ; দ্রুত বেড়ে ওঠে।' },
  { id: 'banyan', name: 'বট গাছ', emoji: '🌴', plantCostCents: 300, waterCostCents: 30, waterGrowthPct: 15, harvestRewardCents: 600, description: 'দীর্ঘস্থায়ী ছায়াদানকারী মহীরুহ; সর্বোচ্চ রিটার্ন।' },
  { id: 'jackfruit', name: 'কাঁঠাল গাছ', emoji: '🌲', plantCostCents: 250, waterCostCents: 25, waterGrowthPct: 20, harvestRewardCents: 500, description: 'বাংলাদেশের জাতীয় ফল; পুষ্টি ও সবুজের প্রতীক।' },
];

const donationOrgs: DonationOrgRec[] = [
  { id: 'green-bangla', name: 'সবুজ বাংলা বনায়ন উদ্যোগ', category: 'বৃক্ষরোপণ', description: 'শহরের পার্ক ও রাস্তার ধারে দেশীয় প্রজাতির চারা রোপণ কর্মসূচি।', totalReceivedPaisa: 0 },
  { id: 'mangrove-fund', name: 'উপকূলীয় ম্যানগ্রোভ তহবিল', category: 'উপকূল সুরক্ষা', description: 'ঘূর্ণিঝড় ও লবণাক্ততা প্রতিরোধে উপকূলীয় সবুজ বেষ্টনী রক্ষা।', totalReceivedPaisa: 0 },
  { id: 'school-trees', name: 'স্কুল বৃক্ষরোপণ প্রকল্প', category: 'শিক্ষা ও প্রকৃতি', description: 'বিদ্যালয়ের প্রাঙ্গণে শিক্ষার্থীদের নিয়ে সবুজ ক্যাম্পাস গড়ে তোলা।', totalReceivedPaisa: 0 },
];

const tvChannels: TvChannelRec[] = [
  { id: 'nature-world', title: 'Nature World', category: 'প্রকৃতি', emoji: '🌿', youtubeEmbedUrl: null, isLive: true },
  { id: 'earth-stories', title: 'Earth Stories', category: 'ডকুমেন্টারি', emoji: '🌎', youtubeEmbedUrl: null, isLive: false },
  { id: 'eco-learning', title: 'Eco Learning', category: 'শিক্ষা', emoji: '📚', youtubeEmbedUrl: null, isLive: false },
];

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

function sanitizeUser(u: UserRec) {
  return {
    id: u.id,
    firebaseUid: u.firebaseUid,
    email: u.email,
    emailVerified: u.emailVerified,
    name: u.name,
    avatarUrl: u.avatarUrl,
    authProvider: u.authProvider,
    role: u.role,
    coinCents: u.coinCents,
    bdtPaisa: u.bdtPaisa,
    coinBalance: centsToNum(u.coinCents),
    bdtBalance: centsToNum(u.bdtPaisa),
    checkinStreak: u.checkinStreak,
    lastCheckinDate: u.lastCheckinDate,
    quizCorrectTotal: u.quizCorrectTotal,
    isBanned: u.isBanned,
    createdAt: u.createdAt,
  };
}

function clientIp(req: Request): string {
  return (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() || req.socket.remoteAddress || 'unknown';
}

function checkRateLimit(key: string, maxRequests: number, windowSec: number): boolean {
  const nowSec = Math.floor(Date.now() / 1000);
  const existing = rateLimits.get(key);
  if (!existing || nowSec - existing.windowStart >= windowSec) {
    rateLimits.set(key, { count: 1, windowStart: nowSec });
    return true;
  }
  if (existing.count >= maxRequests) return false;
  existing.count += 1;
  return true;
}

function logFraud(userId: string | null, eventType: string, severity: 'low' | 'medium' | 'high', ip: string, details: string) {
  fraudEvents.unshift({
    id: crypto.randomUUID(),
    userId,
    eventType,
    severity,
    ipAddress: ip,
    details: details.slice(0, 500),
    resolved: false,
    createdAt: new Date().toISOString(),
  });
}

function isListedAdmin(email: string): boolean {
  const list = [process.env.ADMIN_EMAIL || '', process.env.ADMIN_EMAILS || '']
    .join(',')
    .split(',')
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(email.trim().toLowerCase());
}

function secureScratchRewardCents(minCents = 25, maxCents = 500): number {
  const safeMin = Math.max(1, Math.floor(minCents));
  const safeMax = Math.max(safeMin, Math.floor(maxCents));
  if (safeMin === 25 && safeMax === 500) {
    const r = crypto.randomInt(0, 1000);
    if (r < 450) return 25;
    if (r < 720) return 50;
    if (r < 870) return 75;
    if (r < 945) return 100;
    if (r < 985) return 200;
    return 500;
  }
  return crypto.randomInt(safeMin, safeMax + 1);
}

async function verifyTurnstile(token: unknown, ip: string, userId: string | null): Promise<{ ok: boolean; error?: string; status?: number }> {
  const secret = process.env.TURNSTILE_SECRET_KEY;
  if (!secret) {
    if (isProduction) {
      return { ok: false, error: 'Turnstile secret is not configured on the server.', status: 503 };
    }
    return { ok: true };
  }
  if (typeof token !== 'string' || token.length < 10) {
    logFraud(userId, 'turnstile_missing', 'medium', ip, 'Missing Turnstile token on protected action');
    return { ok: false, error: 'Turnstile যাচাইকরণ সম্পন্ন করুন।', status: 403 };
  }
  const form = new URLSearchParams();
  form.set('secret', secret);
  form.set('response', token);
  form.set('remoteip', ip);
  const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', { method: 'POST', body: form });
  const data = (await res.json()) as { success?: boolean; 'error-codes'?: string[] };
  if (!data.success) {
    logFraud(userId, 'turnstile_failed', 'high', ip, `Codes: ${(data['error-codes'] || []).join(',')}`);
    return { ok: false, error: 'Turnstile যাচাইকরণ ব্যর্থ হয়েছে।', status: 403 };
  }
  return { ok: true };
}

function upsertFirebaseUser(fb: VerifiedFirebaseUser): UserRec {
  // Admin role strictly requires BOTH server ADMIN_EMAIL match AND Firebase emailVerified === true
  const role: 'user' | 'admin' = fb.emailVerified && isListedAdmin(fb.email) ? 'admin' : 'user';
  const existingId = usersByFirebaseUid.get(fb.uid) || usersByEmail.get(fb.email);
  let user = existingId ? users.get(existingId) : undefined;
  if (!user) {
    const id = crypto.randomUUID();
    user = {
      id,
      firebaseUid: fb.uid,
      email: fb.email,
      emailVerified: fb.emailVerified,
      name: fb.name,
      avatarUrl: fb.picture,
      authProvider: fb.provider,
      role,
      coinCents: 0,
      bdtPaisa: 0,
      checkinStreak: 0,
      lastCheckinDate: null,
      quizCorrectTotal: 0,
      isBanned: false,
      banReason: null,
      createdAt: new Date().toISOString(),
    };
    users.set(id, user);
    usersByFirebaseUid.set(fb.uid, id);
    usersByEmail.set(fb.email, id);
    return user;
  }
  user.firebaseUid = fb.uid;
  user.emailVerified = fb.emailVerified;
  user.authProvider = fb.provider;
  user.avatarUrl = fb.picture || user.avatarUrl;
  if (fb.name) user.name = fb.name;
  user.role = role;
  usersByFirebaseUid.set(fb.uid, user.id);
  return user;
}

function appendCoinLedger(user: UserRec, entryType: string, amountCents: number, idempotencyKey: string, note: string, refType?: string, refId?: string) {
  if (usedIdempotency.has(idempotencyKey)) {
    throw new Error('Duplicate idempotency key');
  }
  const next = user.coinCents + amountCents;
  if (next < 0) throw new Error('Insufficient coin balance');
  usedIdempotency.add(idempotencyKey);
  user.coinCents = next;
  coinLedger.unshift({
    id: crypto.randomUUID(),
    userId: user.id,
    entryType,
    amountCents,
    balanceAfterCents: next,
    refType,
    refId,
    idempotencyKey,
    note,
    createdAt: new Date().toISOString(),
  });
}

function appendBdtLedger(user: UserRec, entryType: string, amountPaisa: number, idempotencyKey: string, note: string, refType?: string, refId?: string) {
  if (usedIdempotency.has(idempotencyKey)) {
    throw new Error('Duplicate idempotency key');
  }
  const next = user.bdtPaisa + amountPaisa;
  if (next < 0) throw new Error('Insufficient BDT balance');
  usedIdempotency.add(idempotencyKey);
  user.bdtPaisa = next;
  bdtLedger.unshift({
    id: crypto.randomUUID(),
    userId: user.id,
    entryType,
    amountPaisa,
    balanceAfterPaisa: next,
    refType,
    refId,
    idempotencyKey,
    note,
    createdAt: new Date().toISOString(),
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

interface AuthedRequest extends Request {
  user?: UserRec;
}

async function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const projectId = getFirebaseProjectId();
  if (!projectId) {
    res.status(503).json({ error: 'FIREBASE_PROJECT_ID সার্ভার এনভায়রনমেন্টে সেট করা নেই।' });
    return;
  }
  const auth = req.headers.authorization || '';
  if (!auth.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Firebase Authentication required.' });
    return;
  }
  const fb = await verifyFirebaseIdToken(auth.slice(7).trim(), projectId);
  if (!fb) {
    res.status(401).json({ error: 'Invalid or expired Firebase ID token.' });
    return;
  }
  const user = upsertFirebaseUser(fb);
  if (user.isBanned) {
    res.status(403).json({ error: 'অ্যাকাউন্টটি স্থগিত করা হয়েছে।' });
    return;
  }
  req.user = user;
  next();
}

function requireVerifiedEmail(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user?.emailVerified) {
    res.status(403).json({
      error: 'কয়েন অর্জন বা লেনদেনের আগে আপনার ইমেইল যাচাই (Verify) করুন।',
      code: 'EMAIL_NOT_VERIFIED',
    });
    return;
  }
  next();
}

function requireAdmin(req: AuthedRequest, res: Response, next: NextFunction) {
  if (!req.user || req.user.role !== 'admin' || !req.user.emailVerified || !isListedAdmin(req.user.email)) {
    logFraud(req.user?.id || null, 'unauthorized_admin_access', 'high', clientIp(req), `Attempted ${req.method} ${req.path}`);
    res.status(403).json({ error: 'Admin access required.' });
    return;
  }
  next();
}

async function start() {
  const app = express();
  app.disable('x-powered-by');
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Runtime', 'node-preview');
    const origin = req.headers.origin;
    const allowed = (process.env.ALLOWED_ORIGINS || '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    if (origin && (allowed.includes(origin) || origin === 'capacitor://localhost' || origin === 'https://localhost')) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PATCH,DELETE,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type,Authorization,X-Idempotency-Key');
      res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.post(
    '/api/trees/:id/photo',
    requireAuth,
    requireVerifiedEmail,
    express.raw({ type: ['image/jpeg', 'image/png', 'image/webp'], limit: '2mb' }),
    (req: AuthedRequest, res: Response) => {
      const user = req.user!;
      const tree = trees.get(String(req.params.id));
      if (!tree || tree.userId !== user.id) {
        res.status(404).json({ error: 'Tree not found.' });
        return;
      }
      const contentType = (req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
      if (!ALLOWED_IMAGE_TYPES.has(contentType)) {
        res.status(400).json({ error: 'Only JPEG, PNG, or WebP images are allowed.' });
        return;
      }
      const buf = req.body as Buffer;
      if (!Buffer.isBuffer(buf) || buf.byteLength === 0 || buf.byteLength > MAX_UPLOAD_BYTES) {
        res.status(400).json({ error: 'Image must be between 1 byte and 2 MB.' });
        return;
      }
      const ext = contentType === 'image/png' ? 'png' : contentType === 'image/webp' ? 'webp' : 'jpg';
      const key = `trees/${user.id}/${crypto.randomUUID()}.${ext}`;
      mediaStore.set(key, { buffer: buf, contentType });
      tree.photoKey = key;
      res.json({ photoUrl: `/api/media/${key}` });
    }
  );

  app.use('/api', express.json({ limit: '100kb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, runtime: 'node-preview', date: bdDateString() });
  });

  app.get('/api/config', (_req, res) => {
    res.json({
      runtime: 'node-preview',
      database: 'in-memory-preview (D1 schema ready in /worker)',
      storage: 'in-memory-preview (R2 handler ready in /worker)',
      firebaseAuthConfigured: Boolean(getFirebaseProjectId()),
      turnstileConfigured: Boolean(process.env.TURNSTILE_SECRET_KEY),
      adminEmailConfigured: Boolean((process.env.ADMIN_EMAIL || process.env.ADMIN_EMAILS || '').trim()),
      coinsPerBdt: settings.coinsPerBdt,
      minRechargeBdt: settings.minRechargeBdt,
      dailyCheckinCoin: centsToNum(settings.dailyCheckinCoinCents),
      quizRewardCoin: centsToNum(settings.quizRewardCoinCents),
      bdToday: bdDateString(0),
    });
  });

  app.get(/^\/api\/media\/(.+)$/, (req, res) => {
    const key = req.path.slice('/api/media/'.length);
    if (!key.startsWith('trees/') || key.includes('..')) {
      res.status(400).json({ error: 'Invalid media key.' });
      return;
    }
    const item = mediaStore.get(key);
    if (!item) {
      res.status(404).json({ error: 'Media not found.' });
      return;
    }
    res.setHeader('Content-Type', item.contentType);
    res.setHeader('Cache-Control', 'public, max-age=86400');
    res.send(item.buffer);
  });

  app.get('/api/tv/channels', (_req, res) => {
    res.json({
      channels: tvChannels.map((c) => ({ ...c, youtubeEmbedUrl: isSafeYoutubeEmbed(c.youtubeEmbedUrl) })),
    });
  });

  app.get('/api/trees/species', (_req, res) => {
    res.json({
      species: treeSpecies.map((s) => ({
        id: s.id,
        name: s.name,
        emoji: s.emoji,
        plantCost: centsToNum(s.plantCostCents),
        waterCost: centsToNum(s.waterCostCents),
        waterGrowthPct: s.waterGrowthPct,
        harvestReward: centsToNum(s.harvestRewardCents),
        description: s.description,
      })),
    });
  });

  app.get('/api/donations/orgs', (_req, res) => {
    res.json({
      orgs: donationOrgs.map((o) => ({
        id: o.id,
        name: o.name,
        category: o.category,
        description: o.description,
        totalReceivedBdt: centsToNum(o.totalReceivedPaisa),
      })),
    });
  });

  app.get('/api/leaderboard', (_req, res) => {
    const leaders = Array.from(users.values())
      .filter((u) => !u.isBanned)
      .sort((a, b) => b.coinCents - a.coinCents || a.createdAt.localeCompare(b.createdAt))
      .slice(0, 25)
      .map((u, i) => ({
        rank: i + 1,
        id: u.id,
        name: u.name,
        coinBalance: centsToNum(u.coinCents),
        quizCorrectTotal: u.quizCorrectTotal,
      }));
    res.json({ leaders });
  });

  app.get('/api/me', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const today = bdDateString(0);
    const todayEarnedCents = coinLedger
      .filter((l) => l.userId === user.id && l.amountCents > 0 && new Date(Date.parse(l.createdAt) + 6 * 3600_000).toISOString().slice(0, 10) === today)
      .reduce((acc, l) => acc + l.amountCents, 0);
    const myTrees = Array.from(trees.values()).filter((t) => t.userId === user.id);
    const rank = Array.from(users.values()).filter((u) => !u.isBanned && u.coinCents > user.coinCents).length + 1;
    const scratch = scratchCards.get(`${user.id}:${today}`);
    const quizAnsweredToday = quizAttempts.filter((a) => a.userId === user.id && a.bdDate === today).length;
    res.json({
      user: sanitizeUser(user),
      summary: {
        todayEarned: centsToNum(todayEarnedCents),
        treeCount: myTrees.length,
        growingTreeCount: myTrees.filter((t) => t.status === 'growing').length,
        rank,
        checkedInToday: user.lastCheckinDate === today,
        scratchClaimedToday: Boolean(scratch),
        scratchRewardToday: scratch ? centsToNum(scratch.rewardCents) : null,
        quizAnsweredToday,
        quizDailyLimit: settings.quizDailyLimit,
      },
    });
  });

  app.post('/api/checkin', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const ip = clientIp(req);
    if (!checkRateLimit(`checkin:${user.id}`, 10, 60)) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const turnstile = await verifyTurnstile(req.body?.turnstileToken, ip, user.id);
    if (!turnstile.ok) {
      res.status(turnstile.status || 403).json({ error: turnstile.error });
      return;
    }
    const today = bdDateString(0);
    if (user.lastCheckinDate === today) {
      res.status(409).json({ error: 'আজকের চেক-ইন ইতিমধ্যেই সম্পন্ন হয়েছে।' });
      return;
    }
    const yesterday = bdDateString(-1);
    user.checkinStreak = user.lastCheckinDate === yesterday ? user.checkinStreak + 1 : 1;
    user.lastCheckinDate = today;
    appendCoinLedger(user, 'checkin', settings.dailyCheckinCoinCents, `checkin:${user.id}:${today}`, 'ডেইলি চেক-ইন পুরস্কার', 'checkin', today);
    res.json({ reward: centsToNum(settings.dailyCheckinCoinCents), rewardCents: settings.dailyCheckinCoinCents, bdDate: today, streak: user.checkinStreak, user: sanitizeUser(user) });
  });

  app.get('/api/quiz/next', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const today = bdDateString(0);
    const answeredIds = new Set(quizAttempts.filter((a) => a.userId === user.id && a.bdDate === today).map((a) => a.questionId));
    if (answeredIds.size >= settings.quizDailyLimit) {
      res.json({ question: null, answeredToday: answeredIds.size, dailyLimit: settings.quizDailyLimit, completed: true });
      return;
    }
    const nextQ = Array.from(quizQuestions.values()).find((q) => q.isActive && !answeredIds.has(q.id));
    if (!nextQ) {
      res.json({ question: null, answeredToday: answeredIds.size, dailyLimit: settings.quizDailyLimit, completed: true });
      return;
    }
    res.json({
      question: { id: nextQ.id, category: nextQ.category, question: nextQ.question, options: nextQ.options },
      answeredToday: answeredIds.size,
      dailyLimit: settings.quizDailyLimit,
      completed: false,
      rewardPerCorrect: centsToNum(settings.quizRewardCoinCents),
    });
  });

  app.post('/api/quiz/answer', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const ip = clientIp(req);
    if (!checkRateLimit(`quiz:${user.id}`, 30, 60)) {
      logFraud(user.id, 'quiz_velocity', 'medium', ip, 'Quiz answer rate limit exceeded');
      res.status(429).json({ error: 'অনুগ্রহ করে কিছুক্ষণ অপেক্ষা করে আবার চেষ্টা করুন।' });
      return;
    }
    const turnstile = await verifyTurnstile(req.body?.turnstileToken, ip, user.id);
    if (!turnstile.ok) {
      res.status(turnstile.status || 403).json({ error: turnstile.error });
      return;
    }
    const questionId = String(req.body?.questionId || '');
    const selectedIndex = Number(req.body?.selectedIndex);
    const q = quizQuestions.get(questionId);
    if (!q || !q.isActive || !Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex > 3) {
      res.status(400).json({ error: 'সঠিক প্রশ্ন এবং উত্তর নির্বাচন করুন।' });
      return;
    }
    const today = bdDateString(0);
    if (quizAttempts.some((a) => a.userId === user.id && a.questionId === q.id && a.bdDate === today)) {
      res.status(409).json({ error: 'এই প্রশ্নের উত্তর আজ ইতিমধ্যেই জমা দেওয়া হয়েছে।' });
      return;
    }
    const isCorrect = selectedIndex === q.correctIndex;
    const rewardCents = isCorrect ? settings.quizRewardCoinCents : 0;
    const attemptId = crypto.randomUUID();
    quizAttempts.push({ id: attemptId, userId: user.id, questionId: q.id, bdDate: today, selectedIndex, isCorrect, rewardCents, createdAt: new Date().toISOString() });
    if (isCorrect) {
      user.quizCorrectTotal += 1;
      appendCoinLedger(user, 'quiz_reward', rewardCents, `quiz:${user.id}:${q.id}:${today}`, 'সঠিক কুইজ উত্তর পুরস্কার', 'quiz', attemptId);
    }
    res.json({ isCorrect, correctIndex: q.correctIndex, explanation: q.explanation, reward: centsToNum(rewardCents), user: sanitizeUser(user) });
  });

  app.post('/api/scratch/claim', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const ip = clientIp(req);
    if (!checkRateLimit(`scratch:${user.id}`, 10, 60)) {
      res.status(429).json({ error: 'Too many requests.' });
      return;
    }
    const turnstile = await verifyTurnstile(req.body?.turnstileToken, ip, user.id);
    if (!turnstile.ok) {
      res.status(turnstile.status || 403).json({ error: turnstile.error });
      return;
    }
    const today = bdDateString(0);
    const key = `${user.id}:${today}`;
    const existing = scratchCards.get(key);
    if (existing) {
      res.status(409).json({ error: 'আজকের স্ক্র্যাচ কার্ড ইতিমধ্যেই ব্যবহার হয়েছে।', reward: centsToNum(existing.rewardCents) });
      return;
    }
    const rewardCents = secureScratchRewardCents(settings.scratchMinCoinCents, settings.scratchMaxCoinCents);
    const id = crypto.randomUUID();
    scratchCards.set(key, { id, userId: user.id, bdDate: today, rewardCents, claimedAt: new Date().toISOString() });
    appendCoinLedger(user, 'scratch_reward', rewardCents, `scratch:${user.id}:${today}`, 'লাকি স্ক্র্যাচ কার্ড পুরস্কার', 'scratch', id);
    res.json({ reward: centsToNum(rewardCents), rewardCents, bdDate: today, user: sanitizeUser(user) });
  });

  app.get('/api/trees', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    const list = Array.from(trees.values())
      .filter((t) => t.userId === user.id)
      .sort((a, b) => b.plantedAt.localeCompare(a.plantedAt))
      .map((t) => ({
        id: t.id,
        speciesId: t.speciesId,
        name: t.name,
        emoji: t.emoji,
        location: t.location,
        countryCode: t.countryCode,
        growthPct: t.growthPct,
        waterCount: t.waterCount,
        status: t.status,
        harvestReward: centsToNum(t.harvestRewardCents),
        photoUrl: t.photoKey ? `/api/media/${t.photoKey}` : null,
        plantedAt: t.plantedAt,
        harvestedAt: t.harvestedAt,
      }));
    res.json({ trees: list });
  });

  app.post('/api/trees/plant', requireAuth, requireVerifiedEmail, (req: AuthedRequest, res) => {
    const user = req.user!;
    const speciesId = String(req.body?.speciesId || '');
    const sp = treeSpecies.find((s) => s.id === speciesId);
    if (!sp) {
      res.status(404).json({ error: 'Tree species not found.' });
      return;
    }
    if (user.coinCents < sp.plantCostCents) {
      res.status(400).json({ error: `পর্যাপ্ত কয়েন নেই। প্রয়োজন: ${centsToNum(sp.plantCostCents)} কয়েন।` });
      return;
    }
    const id = crypto.randomUUID();
    const location = String(req.body?.location || 'বাংলাদেশ').trim().slice(0, 60);
    const countryCode = String(req.body?.countryCode || 'BD').trim().toUpperCase().slice(0, 4);
    appendCoinLedger(user, 'tree_plant', -sp.plantCostCents, `plant:${id}`, `${sp.name} রোপণ`, 'tree', id);
    trees.set(id, {
      id,
      userId: user.id,
      speciesId: sp.id,
      name: sp.name,
      emoji: sp.emoji,
      location,
      countryCode,
      growthPct: 15,
      waterCount: 0,
      status: 'growing',
      harvestRewardCents: sp.harvestRewardCents,
      photoKey: null,
      plantedAt: new Date().toISOString(),
      harvestedAt: null,
    });
    res.status(201).json({ treeId: id, user: sanitizeUser(user) });
  });

  app.post('/api/trees/:id/water', requireAuth, requireVerifiedEmail, (req: AuthedRequest, res) => {
    const user = req.user!;
    const tree = trees.get(String(req.params.id));
    if (!tree || tree.userId !== user.id) {
      res.status(404).json({ error: 'Tree not found.' });
      return;
    }
    if (tree.status !== 'growing') {
      res.status(400).json({ error: 'এই গাছটি ইতিমধ্যেই পূর্ণ হয়েছে।' });
      return;
    }
    const sp = treeSpecies.find((s) => s.id === tree.speciesId)!;
    if (user.coinCents < sp.waterCostCents) {
      res.status(400).json({ error: `পানি দিতে ${centsToNum(sp.waterCostCents)} কয়েন প্রয়োজন।` });
      return;
    }
    appendCoinLedger(user, 'tree_water', -sp.waterCostCents, `water:${crypto.randomUUID()}`, `${tree.name}-এ পানি প্রদান`, 'tree', tree.id);
    tree.growthPct = Math.min(100, tree.growthPct + sp.waterGrowthPct);
    tree.waterCount += 1;
    if (tree.growthPct >= 100) tree.status = 'mature';
    res.json({ growthPct: tree.growthPct, status: tree.status, user: sanitizeUser(user) });
  });

  app.post('/api/trees/:id/harvest', requireAuth, requireVerifiedEmail, (req: AuthedRequest, res) => {
    const user = req.user!;
    const tree = trees.get(String(req.params.id));
    if (!tree || tree.userId !== user.id) {
      res.status(404).json({ error: 'Tree not found.' });
      return;
    }
    if (tree.status !== 'mature') {
      res.status(400).json({ error: 'গাছটি এখনো সংগ্রহের উপযোগী হয়নি।' });
      return;
    }
    tree.status = 'harvested';
    tree.harvestedAt = new Date().toISOString();
    appendCoinLedger(user, 'tree_harvest', tree.harvestRewardCents, `harvest:${tree.id}`, `${tree.name} রিটার্ন সংগ্রহ`, 'tree', tree.id);
    res.json({ reward: centsToNum(tree.harvestRewardCents), user: sanitizeUser(user) });
  });

  app.get('/api/wallet', requireAuth, (req: AuthedRequest, res) => {
    const user = req.user!;
    res.json({
      coinBalance: centsToNum(user.coinCents),
      bdtBalance: centsToNum(user.bdtPaisa),
      currentMonth: monthKey(),
      coinsPerBdt: settings.coinsPerBdt,
      minRechargeBdt: settings.minRechargeBdt,
      ledger: coinLedger
        .filter((l) => l.userId === user.id)
        .slice(0, 30)
        .map((l) => ({ id: l.id, entryType: l.entryType, amount: centsToNum(l.amountCents), balanceAfter: centsToNum(l.balanceAfterCents), note: l.note, createdAt: l.createdAt })),
      bdtLedger: bdtLedger
        .filter((l) => l.userId === user.id)
        .slice(0, 20)
        .map((l) => ({ id: l.id, entryType: l.entryType, amount: centsToNum(l.amountPaisa), balanceAfter: centsToNum(l.balanceAfterPaisa), note: l.note, createdAt: l.createdAt })),
      redemptions: Array.from(redemptions.values())
        .filter((r) => r.userId === user.id)
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((r) => ({ id: r.id, operator: r.operator, mobileNumber: r.mobileNumber, amountBdt: centsToNum(r.amountPaisa), status: r.status, adminNote: r.adminNote, createdAt: r.createdAt })),
      donations: donations
        .filter((d) => d.userId === user.id)
        .map((d) => ({
          id: d.id,
          orgName: donationOrgs.find((o) => o.id === d.orgId)?.name || d.orgId,
          source: d.source,
          amountBdt: centsToNum(d.amountPaisa),
          coinsUsed: centsToNum(d.coinsUsedCents),
          receiptCode: d.receiptCode,
          createdAt: d.createdAt,
        })),
      settlements: settlements
        .filter((s) => s.userId === user.id)
        .map((s) => ({
          id: s.id,
          monthKey: s.monthKey,
          coinsConverted: centsToNum(s.coinsConvertedCents),
          bdtCredited: centsToNum(s.bdtCreditedPaisa),
          coinsPerBdt: s.coinsPerBdt,
          status: s.status,
          createdAt: s.createdAt,
        })),
    });
  });

  app.post('/api/wallet/recharge', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const ip = clientIp(req);
    const turnstile = await verifyTurnstile(req.body?.turnstileToken, ip, user.id);
    if (!turnstile.ok) {
      res.status(turnstile.status || 403).json({ error: turnstile.error });
      return;
    }
    const operator = String(req.body?.operator || '');
    const mobileNumber = String(req.body?.mobileNumber || '').replace(/\D/g, '');
    const amountBdt = Number(req.body?.amountBdt || 0);
    const amountPaisa = Math.round(amountBdt * 100);
    if (!OPERATORS.has(operator) || !BD_MOBILE_REGEX.test(mobileNumber)) {
      res.status(400).json({ error: 'সঠিক অপারেটর এবং ১১ সংখ্যার মোবাইল নম্বর দিন (01XXXXXXXXX)।' });
      return;
    }
    if (!Number.isFinite(amountBdt) || amountBdt < settings.minRechargeBdt || amountBdt > 5000) {
      res.status(400).json({ error: `রিচার্জের পরিমাণ ৳${settings.minRechargeBdt} থেকে ৳5000 এর মধ্যে হতে হবে।` });
      return;
    }
    if (user.bdtPaisa < amountPaisa) {
      res.status(400).json({ error: 'পর্যাপ্ত টাকা (৳) ব্যালেন্স নেই। মাসিক সেটেলমেন্ট সম্পন্ন হলে ব্যালেন্স যুক্ত হবে।' });
      return;
    }
    const pendingCount = Array.from(redemptions.values()).filter((r) => r.userId === user.id && r.status === 'pending').length;
    if (pendingCount >= 3) {
      logFraud(user.id, 'recharge_velocity', 'medium', ip, 'Multiple pending recharge requests');
      res.status(429).json({ error: 'একসাথে সর্বোচ্চ ৩টি পেন্ডিং রিচার্জ রিকোয়েস্ট থাকতে পারে।' });
      return;
    }
    const id = crypto.randomUUID();
    appendBdtLedger(user, 'recharge_debit', -amountPaisa, `recharge:${id}`, `${operator} রিচার্জ রিকোয়েস্ট`, 'redemption', id);
    redemptions.set(id, {
      id,
      userId: user.id,
      operator,
      mobileNumber,
      amountPaisa,
      status: 'pending',
      adminNote: null,
      reviewedBy: null,
      reviewedAt: null,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ id, status: 'pending', user: sanitizeUser(user) });
  });

  app.post('/api/wallet/donate', requireAuth, requireVerifiedEmail, async (req: AuthedRequest, res) => {
    const user = req.user!;
    const ip = clientIp(req);
    const turnstile = await verifyTurnstile(req.body?.turnstileToken, ip, user.id);
    if (!turnstile.ok) {
      res.status(turnstile.status || 403).json({ error: turnstile.error });
      return;
    }
    const org = donationOrgs.find((o) => o.id === String(req.body?.orgId || ''));
    if (!org) {
      res.status(404).json({ error: 'সংস্থা পাওয়া যায়নি।' });
      return;
    }
    const source: 'bdt' | 'coin' = req.body?.source === 'coin' ? 'coin' : 'bdt';
    const amount = Number(req.body?.amount || 0);
    if (!Number.isFinite(amount) || amount <= 0) {
      res.status(400).json({ error: 'সঠিক পরিমাণ দিন।' });
      return;
    }
    const id = crypto.randomUUID();
    const receiptCode = `GC-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
    if (source === 'coin') {
      const coinCents = Math.round(amount * 100);
      if (coinCents < 100 || user.coinCents < coinCents) {
        res.status(400).json({ error: 'সর্বনিম্ন ১ কয়েন এবং পর্যাপ্ত কয়েন ব্যালেন্স প্রয়োজন।' });
        return;
      }
      const bdtEquivPaisa = Math.round(coinCents / settings.coinsPerBdt);
      appendCoinLedger(user, 'donation_debit', -coinCents, `donation:${id}`, `${org.name}-এ ডোনেশন`, 'donation', id);
      org.totalReceivedPaisa += bdtEquivPaisa;
      donations.unshift({ id, userId: user.id, orgId: org.id, source: 'coin', amountPaisa: bdtEquivPaisa, coinsUsedCents: coinCents, receiptCode, createdAt: new Date().toISOString() });
    } else {
      const paisa = Math.round(amount * 100);
      if (paisa < 100 || user.bdtPaisa < paisa) {
        res.status(400).json({ error: 'সর্বনিম্ন ৳১ এবং পর্যাপ্ত টাকা ব্যালেন্স প্রয়োজন।' });
        return;
      }
      appendBdtLedger(user, 'donation_debit', -paisa, `donation:${id}`, `${org.name}-এ ডোনেশন`, 'donation', id);
      org.totalReceivedPaisa += paisa;
      donations.unshift({ id, userId: user.id, orgId: org.id, source: 'bdt', amountPaisa: paisa, coinsUsedCents: 0, receiptCode, createdAt: new Date().toISOString() });
    }
    res.status(201).json({ id, receiptCode, user: sanitizeUser(user) });
  });

  // ===== ADMIN ROUTES =====
  app.get('/api/admin/overview', requireAuth, requireAdmin, (_req, res) => {
    const allUsers = Array.from(users.values());
    res.json({
      stats: {
        totalUsers: allUsers.length,
        circulatingCoins: centsToNum(allUsers.reduce((a, u) => a + u.coinCents, 0)),
        totalBdtLiabilities: centsToNum(allUsers.reduce((a, u) => a + u.bdtPaisa, 0)),
        pendingRecharges: Array.from(redemptions.values()).filter((r) => r.status === 'pending').length,
        totalDonationsBdt: centsToNum(donations.reduce((a, d) => a + d.amountPaisa, 0)),
        unresolvedFraudEvents: fraudEvents.filter((e) => !e.resolved).length,
      },
      coinsPerBdt: settings.coinsPerBdt,
      minRechargeBdt: settings.minRechargeBdt,
      currentMonth: monthKey(),
      readiness: {
        firebaseAuthConfigured: Boolean(getFirebaseProjectId()),
        turnstileConfigured: Boolean(process.env.TURNSTILE_SECRET_KEY),
        adminEmailConfigured: Boolean((process.env.ADMIN_EMAIL || process.env.ADMIN_EMAILS || '').trim()),
        database: 'node-preview-memory (deploy /worker for D1)',
        storage: 'node-preview-memory (deploy /worker for R2)',
      },
    });
  });

  app.get('/api/admin/users', requireAuth, requireAdmin, (_req, res) => {
    res.json({ users: Array.from(users.values()).map(sanitizeUser) });
  });

  app.patch('/api/admin/users/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const target = users.get(String(req.params.id));
    if (!target) {
      res.status(404).json({ error: 'User not found.' });
      return;
    }
    if (target.id === req.user!.id && req.body?.isBanned === true) {
      res.status(400).json({ error: 'You cannot suspend your own admin account.' });
      return;
    }
    if (typeof req.body?.isBanned === 'boolean') {
      target.isBanned = req.body.isBanned;
      target.banReason = String(req.body.banReason || '').slice(0, 200);
    }
    res.json({ user: sanitizeUser(target) });
  });

  app.get('/api/admin/ledger', requireAuth, requireAdmin, (req, res) => {
    const filterUserId = typeof req.query.userId === 'string' ? req.query.userId.trim() : '';
    const rawLimit = Number(req.query.limit || 100);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(Math.floor(rawLimit), 1), 250) : 100;
    const filtered = filterUserId ? coinLedger.filter((l) => l.userId === filterUserId) : coinLedger;
    const sumLedgerCents = filtered.reduce((acc, l) => acc + l.amountCents, 0);
    const sumUserCoinsCents = filterUserId
      ? users.get(filterUserId)?.coinCents || 0
      : Array.from(users.values()).reduce((acc, u) => acc + u.coinCents, 0);

    res.json({
      summary: {
        totalEntries: filtered.length,
        sumLedgerCents,
        sumUserCoinsCents,
        driftCents: sumUserCoinsCents - sumLedgerCents,
        bdToday: bdDateString(0),
        filterUserId: filterUserId || null,
      },
      entries: filtered.slice(0, limit).map((l) => {
        const u = users.get(l.userId);
        return {
          id: l.id,
          userId: l.userId,
          userName: u?.name || 'Unknown',
          userEmail: u?.email || '',
          entryType: l.entryType,
          amountCents: l.amountCents,
          amount: centsToNum(l.amountCents),
          balanceAfterCents: l.balanceAfterCents,
          balanceAfter: centsToNum(l.balanceAfterCents),
          idempotencyKey: l.idempotencyKey,
          note: l.note,
          createdAt: l.createdAt,
        };
      }),
    });
  });

  app.get('/api/admin/settings', requireAuth, requireAdmin, (_req, res) => {
    res.json({
      dailyCheckinCoinCents: settings.dailyCheckinCoinCents,
      quizRewardCoinCents: settings.quizRewardCoinCents,
      quizDailyLimit: settings.quizDailyLimit,
      scratchMinCoinCents: settings.scratchMinCoinCents,
      scratchMaxCoinCents: settings.scratchMaxCoinCents,
      coinsPerBdt: settings.coinsPerBdt,
      minRechargeBdt: settings.minRechargeBdt,
      bdToday: bdDateString(0),
    });
  });

  app.patch('/api/admin/settings', requireAuth, requireAdmin, (req, res) => {
    const body = req.body || {};
    const parseBound = (val: unknown, fallback: number, min: number, max: number, label: string) => {
      if (val === undefined) return { ok: true as const, value: fallback };
      const n = Number(val);
      if (!Number.isInteger(n) || n < min || n > max) {
        return { ok: false as const, error: `${label} অবশ্যই ${min} থেকে ${max} এর মধ্যে পূর্ণসংখ্যা হতে হবে।` };
      }
      return { ok: true as const, value: n };
    };
    const pDaily = parseBound(body.dailyCheckinCoinCents, settings.dailyCheckinCoinCents, 1, 10000, 'ডেইলি চেক-ইন একক');
    const pQuiz = parseBound(body.quizRewardCoinCents, settings.quizRewardCoinCents, 1, 10000, 'কুইজ পুরস্কার একক');
    const pQuizLimit = parseBound(body.quizDailyLimit, settings.quizDailyLimit, 1, 500, 'দৈনিক কুইজ লিমিট');
    const pScratchMin = parseBound(body.scratchMinCoinCents, settings.scratchMinCoinCents, 1, 10000, 'স্ক্র্যাচ সর্বনিম্ন একক');
    const pScratchMax = parseBound(body.scratchMaxCoinCents, settings.scratchMaxCoinCents, 1, 50000, 'স্ক্র্যাচ সর্বোচ্চ একক');
    const pRate = parseBound(body.coinsPerBdt, settings.coinsPerBdt, 1, 100000, 'প্রতি ৳১ কয়েন হার');
    const pMinRech = parseBound(body.minRechargeBdt, settings.minRechargeBdt, 1, 10000, 'ন্যূনতম রিচার্জ (৳)');
    for (const p of [pDaily, pQuiz, pQuizLimit, pScratchMin, pScratchMax, pRate, pMinRech]) {
      if (!p.ok) {
        res.status(400).json({ error: p.error });
        return;
      }
    }
    if (pScratchMin.value > pScratchMax.value) {
      res.status(400).json({ error: 'স্ক্র্যাচ সর্বনিম্ন একক সর্বোচ্চ এককের চেয়ে বেশি হতে পারবে না।' });
      return;
    }
    settings.dailyCheckinCoinCents = pDaily.value;
    settings.quizRewardCoinCents = pQuiz.value;
    settings.quizDailyLimit = pQuizLimit.value;
    settings.scratchMinCoinCents = pScratchMin.value;
    settings.scratchMaxCoinCents = pScratchMax.value;
    settings.coinsPerBdt = pRate.value;
    settings.minRechargeBdt = pMinRech.value;
    res.json({
      dailyCheckinCoinCents: settings.dailyCheckinCoinCents,
      quizRewardCoinCents: settings.quizRewardCoinCents,
      quizDailyLimit: settings.quizDailyLimit,
      scratchMinCoinCents: settings.scratchMinCoinCents,
      scratchMaxCoinCents: settings.scratchMaxCoinCents,
      coinsPerBdt: settings.coinsPerBdt,
      minRechargeBdt: settings.minRechargeBdt,
      bdToday: bdDateString(0),
    });
  });

  app.get('/api/admin/redemptions', requireAuth, requireAdmin, (_req, res) => {
    res.json({
      redemptions: Array.from(redemptions.values())
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
        .map((r) => {
          const u = users.get(r.userId);
          return {
            id: r.id,
            userName: u?.name || 'Unknown',
            userEmail: u?.email || '',
            operator: r.operator,
            mobileNumber: r.mobileNumber,
            amountBdt: centsToNum(r.amountPaisa),
            status: r.status,
            adminNote: r.adminNote,
            createdAt: r.createdAt,
          };
        }),
    });
  });

  app.patch('/api/admin/redemptions/:id', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const rec = redemptions.get(String(req.params.id));
    if (!rec) {
      res.status(404).json({ error: 'Redemption not found.' });
      return;
    }
    const status = String(req.body?.status || '') as 'approved' | 'paid' | 'rejected';
    if (!['approved', 'paid', 'rejected'].includes(status)) {
      res.status(400).json({ error: 'Invalid status.' });
      return;
    }
    if (rec.status === 'rejected' || rec.status === 'paid') {
      res.status(409).json({ error: 'Redemption already finalized.' });
      return;
    }
    rec.status = status;
    rec.adminNote = String(req.body?.adminNote || '').slice(0, 200);
    rec.reviewedBy = req.user!.id;
    rec.reviewedAt = new Date().toISOString();
    if (status === 'rejected') {
      const target = users.get(rec.userId);
      if (target) {
        appendBdtLedger(target, 'recharge_refund', rec.amountPaisa, `refund:${rec.id}`, 'রিচার্জ বাতিল রিফান্ড', 'redemption', rec.id);
      }
    }
    res.json({ ok: true });
  });

  app.post('/api/admin/settlements/run', requireAuth, requireAdmin, (req: AuthedRequest, res) => {
    const m = typeof req.body?.month === 'string' && /^\d{4}-\d{2}$/.test(req.body.month) ? req.body.month : monthKey();
    const rate = Number(req.body?.coinsPerBdt || settings.coinsPerBdt);
    if (!Number.isFinite(rate) || rate < 1) {
      res.status(400).json({ error: 'Invalid conversion rate.' });
      return;
    }
    settings.coinsPerBdt = Math.floor(rate);
    let settledUsers = 0;
    let totalBdtPaisa = 0;
    for (const u of users.values()) {
      if (u.isBanned || u.coinCents < settings.coinsPerBdt) continue;
      if (settlements.some((s) => s.monthKey === m && s.userId === u.id)) continue;
      const bdtPaisa = Math.floor(u.coinCents / settings.coinsPerBdt);
      if (bdtPaisa <= 0) continue;
      const coinsToConvert = bdtPaisa * settings.coinsPerBdt;
      const sid = crypto.randomUUID();
      appendCoinLedger(u, 'settlement_debit', -coinsToConvert, `settle_c:${m}:${u.id}`, `${m} মাসিক সেটেলমেন্ট`, 'settlement', sid);
      appendBdtLedger(u, 'settlement_credit', bdtPaisa, `settle_b:${m}:${u.id}`, `${m} মাসিক সেটেলমেন্ট ক্রেডিট`, 'settlement', sid);
      settlements.unshift({
        id: sid,
        monthKey: m,
        userId: u.id,
        coinsConvertedCents: coinsToConvert,
        bdtCreditedPaisa: bdtPaisa,
        coinsPerBdt: settings.coinsPerBdt,
        status: 'completed',
        executedBy: req.user!.id,
        createdAt: new Date().toISOString(),
      });
      settledUsers++;
      totalBdtPaisa += bdtPaisa;
    }
    res.json({ month: m, coinsPerBdt: settings.coinsPerBdt, settledUsers, totalBdtCredited: centsToNum(totalBdtPaisa) });
  });

  app.get('/api/admin/quiz', requireAuth, requireAdmin, (_req, res) => {
    res.json({ questions: Array.from(quizQuestions.values()) });
  });

  app.post('/api/admin/quiz', requireAuth, requireAdmin, (req, res) => {
    const question = String(req.body?.question || '').trim();
    const options = Array.isArray(req.body?.options) ? req.body.options.map((o: unknown) => String(o).trim().slice(0, 120)) : [];
    const correctIndex = Number(req.body?.correctIndex);
    if (!question || options.length !== 4 || options.some((o: string) => !o) || !Number.isInteger(correctIndex) || correctIndex < 0 || correctIndex > 3) {
      res.status(400).json({ error: 'Question, 4 options, and correctIndex (0-3) are required.' });
      return;
    }
    const id = `q-${crypto.randomUUID().slice(0, 8)}`;
    quizQuestions.set(id, {
      id,
      category: String(req.body?.category || 'সাধারণ জ্ঞান').slice(0, 60),
      question: question.slice(0, 300),
      options,
      correctIndex,
      explanation: String(req.body?.explanation || '').slice(0, 300),
      isActive: true,
      createdAt: new Date().toISOString(),
    });
    res.status(201).json({ id });
  });

  app.delete('/api/admin/quiz/:id', requireAuth, requireAdmin, (req, res) => {
    const q = quizQuestions.get(String(req.params.id));
    if (q) q.isActive = false;
    res.json({ ok: true });
  });

  app.get('/api/admin/fraud', requireAuth, requireAdmin, (_req, res) => {
    res.json({ events: fraudEvents.slice(0, 100) });
  });

  app.post('/api/admin/fraud/:id/resolve', requireAuth, requireAdmin, (req, res) => {
    const e = fraudEvents.find((ev) => ev.id === String(req.params.id));
    if (e) e.resolved = true;
    res.json({ ok: true });
  });

  app.all(/^\/api\/.*/, (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  if (isProduction && fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get(/.*/, (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const vite = await createViteServer({
      server: { middlewareMode: true, host: '0.0.0.0', port: PORT, allowedHosts: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`GreenCity server listening on http://0.0.0.0:${PORT}`);
  });
}

start().catch((err) => {
  console.error('Failed to start GreenCity server:', err);
  process.exit(1);
});
