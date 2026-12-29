import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
  type DocumentData,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  getFirebaseClientInfo,
  getFirestoreDb,
  handleFirestoreError,
  isFirebaseClientConfigured,
  OperationType,
  type FirebaseUser,
} from './firebase';
import { computeTreeState } from './treeMath';
import {
  makeTvChannelId,
  parseOfficialYoutubeEmbedUrl,
  parseSafeHlsUrl,
  parseTvStreamInput,
  TV_CATALOG_DEFAULTS,
  VERIFIED_TV_SEEDS,
  type ParsedTvCsvRow,
} from '../data/tvCatalog';
import type { ParsedQuizInput } from '../data/quizParser';
import {
  BONUS_AD_COOLDOWN_SECONDS,
  BONUS_AD_DAILY_LIMIT,
  BONUS_AD_REWARD_CENTS,
  QUIZ_DAILY_LIMIT,
  QUIZ_REWARD_CENTS,
  REFERRAL_BONUS_CENTS,
  REFERRAL_THRESHOLD_CENTS,
  SCRATCH_CYCLE_CENTS,
  TV_WATCH_DAILY_CLAIM_LIMIT,
  TV_WATCH_INTERVAL_SECONDS,
  TV_WATCH_REWARD_CENTS,
  WALKING_DAILY_STEP_LIMIT,
  WALKING_MILESTONE_REWARD_CENTS,
  WALKING_MILESTONE_STEPS,
  XP_CONVERT_REWARD_CENTS,
  XP_CONVERT_STEP,
  XP_DAILY_EARN_LIMIT,
  type AdminLedgerData,
  type AdminLedgerEntry,
  type AdminOverview,
  type AdminQuizQuestion,
  type AdminSettings,
  type AdminTreeItem,
  type AppConfig,
  type DashboardSummary,
  type DonationItem,
  type DonationOrg,
  type LeaderEntry,
  type LedgerEntry,
  type MonthlySharePreview,
  type MonthlySharePreviewRow,
  type MonthlyShareRecord,
  type PlantationProject,
  type QuizQuestion,
  type RealTreeProof,
  type RedemptionItem,
  type ReferralRecord,
  type TreeBonusLimits,
  type TreeItem,
  type TreeSpecies,
  type TvChannel,
  type TvWatchSession,
  type UserProfile,
  type WalkingDailyRecord,
  type WalkingProfile,
  type WalletData,
  type XpConversionRequest,
  type XpWallet,
} from '../types';

const BD_OFFSET_MS = 6 * 60 * 60 * 1000;
const DAY_MS = 86400 * 1000;

export function bdDayNow(nowMs = Date.now()): number {
  return Math.floor((nowMs + BD_OFFSET_MS) / DAY_MS);
}

export function bdDateString(dayIndex = bdDayNow()): string {
  return new Date(dayIndex * DAY_MS).toISOString().slice(0, 10);
}

export function currentMonthKey(nowMs = Date.now()): string {
  return new Date(nowMs + BD_OFFSET_MS).toISOString().slice(0, 7);
}

function centsToNum(c: number): number {
  return Math.round(c) / 100;
}

function tsToIso(val: unknown): string {
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string' && val) return val;
  return new Date().toISOString();
}

function tsToIsoNullable(val: unknown): string | null {
  if (!val) return null;
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val;
  return null;
}

function generateId(prefix = 'gc'): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}_${crypto.randomUUID().replace(/-/g, '').slice(0, 16)}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function generateReferralCode(uid: string): string {
  const clean = uid.replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 6);
  const rand = Math.random().toString(36).replace(/[^a-zA-Z0-9]/g, '').toUpperCase().slice(0, 4);
  return `${clean}${rand}`.padEnd(8, 'G').slice(0, 10);
}

function safeHttpsUrl(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  const trimmed = url.trim();
  if (!trimmed || trimmed.length > 500) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function isSafeYoutubeEmbed(url: unknown): string | null {
  if (typeof url !== 'string') return null;
  try {
    const parsed = new URL(url.trim());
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

function requireDb() {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firebase Firestore কনফিগার করা নেই।');
  return db;
}

const DEFAULT_SETTINGS = {
  dailyCheckinCoinCents: 25,
  quizRewardCoinCents: 50,
  quizDailyLimit: 100,
  coinsPerBdt: 100,
  minRechargeBdt: 20,
  treeDailyBonusLimitCents: 2000,
  treeMaxBonusPerTreeCents: 1000,
  testAdsEnabled: true,
};

function mapUserDoc(uid: string, d: DocumentData, fbUser?: FirebaseUser | null): UserProfile {
  const email = String(d.email || fbUser?.email || '');
  const emailVerified = fbUser ? Boolean(fbUser.emailVerified) : Boolean(email === ADMIN_EMAIL);
  const role: 'user' | 'admin' = emailVerified && email.toLowerCase() === ADMIN_EMAIL.toLowerCase() ? 'admin' : 'user';
  const coinCents = Number(d.coinCents || 0);
  const totalEarnedCents = Number(d.totalEarnedCents || 0);
  const bdtPaisa = Number(d.bdtPaisa || 0);
  return {
    id: uid,
    firebaseUid: uid,
    email,
    emailVerified,
    name: String(d.name || fbUser?.displayName || 'Green Member'),
    avatarUrl: safeHttpsUrl(d.avatarUrl || fbUser?.photoURL || null),
    authProvider: fbUser?.providerData?.[0]?.providerId || 'password',
    role,
    referralCode: String(d.referralCode || ''),
    referredByUid: d.referredByUid ? String(d.referredByUid) : null,
    coinCents,
    totalEarnedCents,
    bdtPaisa,
    coinBalance: centsToNum(coinCents),
    totalEarnedBalance: centsToNum(totalEarnedCents),
    bdtBalance: centsToNum(bdtPaisa),
    checkinStreak: Number(d.checkinStreak || 0),
    lastCheckinDay: Number(d.lastCheckinDay || 0),
    lastCheckinDate: String(d.lastCheckinDate || ''),
    scratchIndex: Number(d.scratchIndex || 0) % 10,
    lastScratchDay: Number(d.lastScratchDay || 0),
    lastScratchDate: String(d.lastScratchDate || ''),
    bonusDay: Math.max(0, Math.round(Number(d.bonusDay || 0))),
    bonusCount: Math.max(0, Math.round(Number(d.bonusCount || 0))),
    lastBonusAtMs: d.lastBonusAt instanceof Timestamp
      ? d.lastBonusAt.toMillis()
      : d.lastBonusAt
        ? Date.parse(tsToIso(d.lastBonusAt)) || null
        : null,
    quizCorrectTotal: Number(d.quizCorrectTotal || 0),
    isBanned: Boolean(d.isBanned),
    createdAt: tsToIso(d.createdAt),
  };
}

function mapSpeciesDoc(id: string, d: DocumentData): TreeSpecies {
  const plantCostCents = Number(d.plantCostCents || 0);
  const waterCostCents = Number(d.waterCostCents || 0);
  const realGrowthHours = Number(d.realGrowthHours || 24);
  return {
    id,
    name: String(d.name || ''),
    emoji: String(d.emoji || '🌱'),
    imageUrl: safeHttpsUrl(d.imageUrl),
    plantCost: centsToNum(plantCostCents),
    plantCostCents,
    waterCost: centsToNum(waterCostCents),
    waterCostCents,
    requiredWaters: Number(d.requiredWaters || 1),
    realGrowthHours,
    virtualGrowthHours: Math.round((realGrowthHours / 2) * 100) / 100,
    waterCooldownMinutes: Number(d.waterCooldownMinutes || 0),
    description: String(d.description || ''),
    isActive: d.isActive !== false,
  };
}

function mapTreeDoc(id: string, d: DocumentData, maxBonusPerTreeCents: number, remainingDailyBonusCents: number, nowMs = Date.now()): TreeItem {
  const plantedAt = tsToIso(d.plantedAt);
  const matureAt = tsToIso(d.matureAt);
  const lastWateredAt = tsToIsoNullable(d.lastWateredAt);
  const harvestedAt = tsToIsoNullable(d.harvestedAt);
  const totalSpentCents = Number(d.totalSpentCents || 0);
  const waterCostCents = Number(d.waterCostCents || 0);
  const harvestRewardCents = Number(d.harvestRewardCents || 0);
  const dbStatus = (d.status || 'growing') as 'growing' | 'mature' | 'harvested';

  const computed = computeTreeState(
    {
      plantedAt,
      matureAt,
      lastWateredAt,
      waterCount: Number(d.waterCount || 0),
      requiredWaters: Number(d.requiredWaters || 1),
      growthDurationSeconds: Number(d.growthDurationSeconds || 3600),
      waterCooldownSeconds: Number(d.waterCooldownSeconds || 0),
      totalSpentCents,
      dbStatus,
      harvestRewardCents,
      maxBonusPerTreeCents,
      remainingDailyBonusCents,
    },
    nowMs
  );

  return {
    id,
    speciesId: String(d.speciesId || ''),
    name: String(d.name || ''),
    emoji: String(d.emoji || '🌱'),
    location: String(d.location || ''),
    countryCode: String(d.countryCode || 'WW'),
    lat: typeof d.lat === 'number' ? d.lat : null,
    lng: typeof d.lng === 'number' ? d.lng : null,
    stage: computed.stage,
    stageLabelBn: computed.stageLabelBn,
    stageEmoji: computed.stageEmoji,
    growthPct: computed.growthPct,
    timeProgressPct: computed.timeProgressPct,
    waterProgressPct: computed.waterProgressPct,
    timeReady: computed.timeReady,
    waterReady: computed.waterReady,
    waterCount: Number(d.waterCount || 0),
    requiredWaters: Number(d.requiredWaters || 1),
    waterCost: centsToNum(waterCostCents),
    waterCostCents,
    totalSpent: centsToNum(totalSpentCents),
    totalSpentCents,
    expectedHarvest: centsToNum(computed.expectedHarvestCents),
    expectedHarvestCents: computed.expectedHarvestCents,
    expectedBonusCents: computed.expectedBonusCents,
    remainingSeconds: computed.remainingSeconds,
    waterCooldownRemainingSec: computed.waterCooldownRemainingSec,
    waterCooldownMinutes: Math.round(Number(d.waterCooldownSeconds || 0) / 60),
    canWater: computed.canWater,
    canHarvest: computed.canHarvest,
    status: computed.effectiveStatus,
    harvestReward: centsToNum(harvestRewardCents),
    isRealPlanted: Boolean(d.isRealPlanted),
    photoUrl: safeHttpsUrl(d.photoUrl),
    plantedAt,
    matureAt: computed.matureAtIso,
    harvestedAt,
  };
}

export async function loadAppSettingsRaw() {
  const db = requireDb();
  try {
    const snap = await getDoc(doc(db, 'app_config', 'settings'));
    if (!snap.exists()) return { ...DEFAULT_SETTINGS };
    const d = snap.data();
    return {
      dailyCheckinCoinCents: Number(d.dailyCheckinCoinCents ?? DEFAULT_SETTINGS.dailyCheckinCoinCents),
      quizRewardCoinCents: Number(d.quizRewardCoinCents ?? DEFAULT_SETTINGS.quizRewardCoinCents),
      quizDailyLimit: Number(d.quizDailyLimit ?? DEFAULT_SETTINGS.quizDailyLimit),
      coinsPerBdt: Number(d.coinsPerBdt ?? DEFAULT_SETTINGS.coinsPerBdt),
      minRechargeBdt: Number(d.minRechargeBdt ?? DEFAULT_SETTINGS.minRechargeBdt),
      treeDailyBonusLimitCents: Number(d.treeDailyBonusLimitCents ?? DEFAULT_SETTINGS.treeDailyBonusLimitCents),
      treeMaxBonusPerTreeCents: Number(d.treeMaxBonusPerTreeCents ?? DEFAULT_SETTINGS.treeMaxBonusPerTreeCents),
      testAdsEnabled: d.testAdsEnabled !== false,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export async function loadAppConfig(): Promise<AppConfig> {
  const s = await loadAppSettingsRaw();
  const bdDay = bdDayNow();
  return {
    runtime: 'firebase-spark',
    database: 'Cloud Firestore',
    storage: 'https-url',
    firebaseAuthConfigured: isFirebaseClientConfigured,
    coinsPerBdt: s.coinsPerBdt,
    minRechargeBdt: s.minRechargeBdt,
    dailyCheckinCoin: centsToNum(s.dailyCheckinCoinCents),
    quizRewardCoin: centsToNum(s.quizRewardCoinCents),
    quizDailyLimit: s.quizDailyLimit,
    treeDailyBonusLimitCents: s.treeDailyBonusLimitCents,
    treeMaxBonusPerTreeCents: s.treeMaxBonusPerTreeCents,
    testAdsEnabled: s.testAdsEnabled,
    bdToday: bdDateString(bdDay),
    bdDay,
  };
}

export async function ensureUserProfile(
  fbUser: FirebaseUser,
  pendingReferralCode?: string | null
): Promise<{ user: UserProfile; summary: DashboardSummary }> {
  const db = requireDb();
  const uid = fbUser.uid;
  const userRef = doc(db, 'users', uid);

  let userSnap;
  try {
    userSnap = await getDoc(userRef);
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }

  if (!userSnap.exists()) {
    const code = generateReferralCode(uid);
    const displayName = (fbUser.displayName || fbUser.email?.split('@')[0] || 'Green Member').trim().slice(0, 80);
    const avatarUrl = safeHttpsUrl(fbUser.photoURL);

    let referrerUid: string | null = null;
    const cleanRefCode = (pendingReferralCode || '').trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (cleanRefCode.length >= 6 && cleanRefCode.length <= 16) {
      try {
        const refCodeSnap = await getDoc(doc(db, 'referral_codes', cleanRefCode));
        if (refCodeSnap.exists()) {
          const candidate = String(refCodeSnap.data().uid || '');
          if (candidate && candidate !== uid) {
            referrerUid = candidate;
          }
        }
      } catch {
        referrerUid = null;
      }
    }

    const batch = writeBatch(db);
    const userData: Record<string, unknown> = {
      uid,
      email: fbUser.email || '',
      name: displayName,
      referralCode: code,
      coinCents: 0,
      totalEarnedCents: 0,
      bdtPaisa: 0,
      checkinStreak: 0,
      lastCheckinDay: 0,
      lastCheckinDate: '',
      scratchIndex: 0,
      lastScratchDay: 0,
      lastScratchDate: '',
      quizCorrectTotal: 0,
      lastLedgerId: '',
      lastLedgerDeltaCents: 0,
      isBanned: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    if (avatarUrl) userData.avatarUrl = avatarUrl;
    if (referrerUid) userData.referredByUid = referrerUid;

    batch.set(userRef, userData);
    batch.set(doc(db, 'referral_codes', code), {
      uid,
      code,
      createdAt: serverTimestamp(),
    });
    batch.set(doc(db, 'leaderboard', uid), {
      uid,
      name: displayName,
      coinCents: 0,
      quizCorrectTotal: 0,
      updatedAt: serverTimestamp(),
    });

    if (referrerUid) {
      batch.set(doc(db, 'referrals', uid), {
        friendUid: uid,
        friendName: displayName,
        referrerUid,
        codeUsed: cleanRefCode,
        status: 'pending',
        bonusCents: REFERRAL_BONUS_CENTS,
        createdAt: serverTimestamp(),
      });
    }

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `users/${uid}`);
    }

    try {
      userSnap = await getDoc(userRef);
    } catch (err) {
      handleFirestoreError(err, OperationType.GET, `users/${uid}`);
    }
  }

  const user = mapUserDoc(uid, userSnap.data() || {}, fbUser);
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();

  const [todayLedgerRes, myTreesRes, leadersRes, quizTodayRes] = await Promise.allSettled([
    getDocs(query(collection(db, 'users', uid, 'ledger'), where('bdDay', '==', bdDay))),
    getDocs(query(collection(db, 'trees'), where('userId', '==', uid))),
    getDocs(query(collection(db, 'leaderboard'), orderBy('coinCents', 'desc'), limit(100))),
    getDocs(query(collection(db, 'quiz_attempts'), where('uid', '==', uid), where('bdDay', '==', bdDay))),
  ]);

  let todayEarnedCents = 0;
  let scratchRewardTodayCents: number | null = null;
  if (todayLedgerRes.status === 'fulfilled') {
    todayLedgerRes.value.forEach((ds) => {
      const ld = ds.data();
      const amt = Number(ld.amountCents || 0);
      if (amt > 0) todayEarnedCents += amt;
      if (ld.entryType === 'scratch_reward') scratchRewardTodayCents = amt;
    });
  } else {
    console.warn('Could not load today ledger summary:', todayLedgerRes.reason);
  }

  let treeCount = 0;
  let growingTreeCount = 0;
  if (myTreesRes.status === 'fulfilled') {
    treeCount = myTreesRes.value.size;
    myTreesRes.value.forEach((ts) => {
      if (ts.data().status !== 'harvested') growingTreeCount += 1;
    });
  } else {
    console.warn('Could not load trees summary:', myTreesRes.reason);
  }

  let rank = 1;
  if (leadersRes.status === 'fulfilled') {
    rank = leadersRes.value.size + 1;
    let idx = 0;
    leadersRes.value.forEach((ls) => {
      idx += 1;
      if (ls.id === uid) rank = idx;
    });
  } else {
    console.warn('Could not load leaderboard rank:', leadersRes.reason);
  }

  const quizAnsweredToday = quizTodayRes.status === 'fulfilled' ? quizTodayRes.value.size : 0;
  if (quizTodayRes.status === 'rejected') {
    console.warn('Could not load quiz attempts summary:', quizTodayRes.reason);
  }

  const scratchNextIndex = user.scratchIndex % 10;
  const summary: DashboardSummary = {
    todayEarned: centsToNum(todayEarnedCents),
    treeCount,
    growingTreeCount,
    rank,
    checkedInToday: user.lastCheckinDay === bdDay,
    scratchClaimedToday: user.lastScratchDay === bdDay,
    scratchRewardToday: scratchRewardTodayCents !== null ? centsToNum(scratchRewardTodayCents) : null,
    scratchNextIndex,
    scratchNextRewardCents: SCRATCH_CYCLE_CENTS[scratchNextIndex],
    quizAnsweredToday,
    quizDailyLimit: settings.quizDailyLimit,
    bdDay,
    bdToday: bdDateString(bdDay),
  };

  return { user, summary };
}

async function assertEmailVerifiedFresh(fbUser: FirebaseUser, actionLabel: string): Promise<void> {
  if (!fbUser.emailVerified) {
    try {
      await fbUser.reload();
      await fbUser.getIdToken(true);
    } catch {
      // ignore reload network failure; fall through to friendly message below
    }
  }
  if (!fbUser.emailVerified) {
    throw new Error(`${actionLabel} করতে আগে আপনার ইমেইল ভেরিফাই করুন (ভেরিফাই করে "রিফ্রেশ" বা পুনরায় লগইন করুন)।`);
  }
}

function isRuleSafeHttpsUrl(val: unknown): boolean {
  if (val === null) return true;
  return typeof val === 'string' && val.length >= 8 && val.length <= 500 && /^https:\/\/.+/.test(val);
}

function isRuleValidId(val: unknown): boolean {
  return typeof val === 'string' && val.length >= 1 && val.length <= 128 && /^[a-zA-Z0-9_-]+$/.test(val);
}

function findInvalidUserShapeFields(u: DocumentData): string[] {
  const issues: string[] = [];
  const isInt = (v: unknown) => typeof v === 'number' && Number.isInteger(v);
  const has = (k: string) => Object.prototype.hasOwnProperty.call(u, k);
  if (typeof u.uid !== 'string' || u.uid.length > 128) issues.push('uid');
  if (typeof u.email !== 'string' || u.email.length > 160) issues.push('email');
  if (typeof u.name !== 'string' || u.name.length < 1 || u.name.length > 80) issues.push('name');
  if (has('avatarUrl') && !isRuleSafeHttpsUrl(u.avatarUrl)) issues.push('avatarUrl');
  if (typeof u.referralCode !== 'string' || !/^[A-Z0-9]{6,16}$/.test(u.referralCode)) issues.push('referralCode');
  if (has('referredByUid') && u.referredByUid !== null && !isRuleValidId(u.referredByUid)) issues.push('referredByUid');
  if (!isInt(u.coinCents) || (u.coinCents as number) < 0) issues.push('coinCents');
  if (!isInt(u.totalEarnedCents) || (u.totalEarnedCents as number) < 0) issues.push('totalEarnedCents');
  if (!isInt(u.bdtPaisa) || (u.bdtPaisa as number) < 0) issues.push('bdtPaisa');
  if (!isInt(u.checkinStreak) || (u.checkinStreak as number) < 0) issues.push('checkinStreak');
  if (!isInt(u.lastCheckinDay) || (u.lastCheckinDay as number) < 0) issues.push('lastCheckinDay');
  if (typeof u.lastCheckinDate !== 'string' || u.lastCheckinDate.length > 10) issues.push('lastCheckinDate');
  if (!isInt(u.scratchIndex) || (u.scratchIndex as number) < 0 || (u.scratchIndex as number) > 9) issues.push('scratchIndex');
  if (!isInt(u.lastScratchDay) || (u.lastScratchDay as number) < 0) issues.push('lastScratchDay');
  if (typeof u.lastScratchDate !== 'string' || u.lastScratchDate.length > 10) issues.push('lastScratchDate');
  if (!isInt(u.quizCorrectTotal) || (u.quizCorrectTotal as number) < 0) issues.push('quizCorrectTotal');
  if (typeof u.lastLedgerId !== 'string' || u.lastLedgerId.length > 128) issues.push('lastLedgerId');
  if (!isInt(u.lastLedgerDeltaCents)) issues.push('lastLedgerDeltaCents');
  if (typeof u.isBanned !== 'boolean') issues.push('isBanned');
  if (!(u.createdAt instanceof Timestamp)) issues.push('createdAt');
  return issues;
}

export async function claimDailyCheckin(fbUser: FirebaseUser): Promise<{ reward: number; streak: number }> {
  await assertEmailVerifiedFresh(fbUser, 'ডেইলি চেক-ইন');
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();
  const todayStr = bdDateString(bdDay);
  const ledgerId = `checkin_${bdDay}`;

  try {
    return await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const ledgerRef = doc(db, 'users', uid, 'ledger', ledgerId);
      const [userSnap, ledgerSnap] = await Promise.all([tx.get(userRef), tx.get(ledgerRef)]);
      if (!userSnap.exists()) throw new Error('ব্যবহারকারীর প্রোফাইল পাওয়া যায়নি।');
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const lastDay = Math.round(Number(u.lastCheckinDay || 0));
      if (lastDay >= bdDay || ledgerSnap.exists()) {
        throw new Error('আজকের চেক-ইন ইতিমধ্যেই সম্পন্ন হয়েছে। কাল আসুন।');
      }

      const badFields = findInvalidUserShapeFields(u);
      if (badFields.length > 0) {
        throw new Error(`প্রোফাইলের পুরনো ডেটা আপডেট করা দরকার (অসম্পূর্ণ ফিল্ড: ${badFields.join(', ')})।`);
      }

      const delta = 25; // strictly 0.25 coin enforced by Firestore Rules
      const currentCoinCents = Math.round(Number(u.coinCents || 0));
      const currentTotalEarned = Math.round(Number(u.totalEarnedCents || 0));
      const currentStreak = Math.round(Number(u.checkinStreak || 0));
      const quizCorrectTotal = Math.round(Number(u.quizCorrectTotal || 0));
      const safeName = String(u.name || 'Green Member').trim().slice(0, 80) || 'Green Member';
      const nextCoinCents = currentCoinCents + delta;
      const nextTotalEarned = currentTotalEarned + delta;
      const nextStreak = lastDay === bdDay - 1 ? currentStreak + 1 : 1;

      tx.update(userRef, {
        coinCents: nextCoinCents,
        totalEarnedCents: nextTotalEarned,
        checkinStreak: nextStreak,
        lastCheckinDay: bdDay,
        lastCheckinDate: todayStr,
        lastLedgerId: ledgerId,
        lastLedgerDeltaCents: delta,
        updatedAt: serverTimestamp(),
      });

      tx.set(ledgerRef, {
        uid,
        entryType: 'checkin',
        amountCents: delta,
        balanceAfterCents: nextCoinCents,
        bdDay,
        isTest: Boolean(settings.testAdsEnabled),
        refType: 'checkin',
        refId: todayStr,
        note: 'ডেইলি চেক-ইন পুরস্কার (০.২৫ কয়েন)',
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: safeName,
        coinCents: nextCoinCents,
        quizCorrectTotal,
        updatedAt: serverTimestamp(),
      });

      return { reward: centsToNum(delta), streak: nextStreak };
    });
  } catch (err) {
    handleFirestoreError(
      err,
      OperationType.WRITE,
      `tx[users/${uid} + users/${uid}/ledger/${ledgerId} + leaderboard/${uid}]`
    );
  }
}

export async function claimDailyScratch(
  fbUser: FirebaseUser,
  adCompleted: boolean
): Promise<{ reward: number; rewardCents: number; nextIndex: number }> {
  if (!adCompleted) {
    throw new Error('পুরস্কার পেতে বিজ্ঞাপনটি সম্পূর্ণ শেষ পর্যন্ত দেখতে হবে।');
  }
  await assertEmailVerifiedFresh(fbUser, 'লাকি স্ক্র্যাচ');
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();
  const todayStr = bdDateString(bdDay);
  const ledgerId = `scratch_${bdDay}`;

  try {
    return await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const ledgerRef = doc(db, 'users', uid, 'ledger', ledgerId);
      const [userSnap, ledgerSnap] = await Promise.all([tx.get(userRef), tx.get(ledgerRef)]);
      if (!userSnap.exists()) throw new Error('ব্যবহারকারীর প্রোফাইল পাওয়া যায়নি।');
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const lastScratchDay = Math.round(Number(u.lastScratchDay || 0));
      if (lastScratchDay >= bdDay || ledgerSnap.exists()) {
        throw new Error('কাল আসুন');
      }

      const badFields = findInvalidUserShapeFields(u);
      if (badFields.length > 0) {
        throw new Error(`প্রোফাইলের পুরনো ডেটা আপডেট করা দরকার (অসম্পূর্ণ ফিল্ড: ${badFields.join(', ')})।`);
      }

      const scratchIndexBefore = Math.round(Number(u.scratchIndex || 0)) % 10;
      const delta = SCRATCH_CYCLE_CENTS[scratchIndexBefore];
      const nextIndex = (scratchIndexBefore + 1) % 10;
      const nextCoinCents = Math.round(Number(u.coinCents || 0)) + delta;
      const nextTotalEarned = Math.round(Number(u.totalEarnedCents || 0)) + delta;
      const quizCorrectTotal = Math.round(Number(u.quizCorrectTotal || 0));
      const safeName = String(u.name || 'Green Member').trim().slice(0, 80) || 'Green Member';

      tx.update(userRef, {
        coinCents: nextCoinCents,
        totalEarnedCents: nextTotalEarned,
        scratchIndex: nextIndex,
        lastScratchDay: bdDay,
        lastScratchDate: todayStr,
        lastLedgerId: ledgerId,
        lastLedgerDeltaCents: delta,
        updatedAt: serverTimestamp(),
      });

      tx.set(ledgerRef, {
        uid,
        entryType: 'scratch_reward',
        amountCents: delta,
        balanceAfterCents: nextCoinCents,
        bdDay,
        scratchIndexBefore,
        adCompleted: true,
        isTest: Boolean(settings.testAdsEnabled),
        refType: 'scratch',
        refId: todayStr,
        note: `লাকি স্ক্র্যাচ পুরস্কার (ধাপ ${scratchIndexBefore + 1}/১০${settings.testAdsEnabled ? ' • টেস্ট' : ''})`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: safeName,
        coinCents: nextCoinCents,
        quizCorrectTotal,
        updatedAt: serverTimestamp(),
      });

      return { reward: centsToNum(delta), rewardCents: delta, nextIndex };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ledger/${ledgerId}`);
  }
}

export async function claimBonusAd(
  fbUser: FirebaseUser,
  adCompleted: boolean
): Promise<{ reward: number; rewardCents: number; bonusDay: number; bonusCount: number; lastBonusAtMs: number }> {
  if (!adCompleted) {
    throw new Error('কয়েন পেতে বিজ্ঞাপনটি সম্পূর্ণ শেষ পর্যন্ত দেখতে হবে।');
  }
  await assertEmailVerifiedFresh(fbUser, 'বোনাস অ্যাড');
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();

  try {
    return await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('ব্যবহারকারীর প্রোফাইল পাওয়া যায়নি।');
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const badFields = findInvalidUserShapeFields(u);
      if (badFields.length > 0) {
        throw new Error(`প্রোফাইলের পুরনো ডেটা আপডেট করা দরকার (অসম্পূর্ণ ফিল্ড: ${badFields.join(', ')})।`);
      }

      const existingBonusDay = Math.round(Number(u.bonusDay || 0));
      const existingBonusCount = Math.round(Number(u.bonusCount || 0));
      const nextBonusCount = existingBonusDay === bdDay ? existingBonusCount + 1 : 1;

      if (nextBonusCount > BONUS_AD_DAILY_LIMIT) {
        throw new Error('আজকের ৫টি বোনাস অ্যাড সম্পন্ন হয়েছে। কাল আবার আসুন।');
      }

      if (u.lastBonusAt instanceof Timestamp) {
        const elapsedMs = Date.now() - u.lastBonusAt.toMillis();
        const cooldownMs = BONUS_AD_COOLDOWN_SECONDS * 1000;
        if (elapsedMs < cooldownMs) {
          const remainSec = Math.ceil((cooldownMs - elapsedMs) / 1000);
          const mins = Math.floor(remainSec / 60);
          const secs = remainSec % 60;
          throw new Error(`পরের বোনাস অ্যাডের জন্য আরও ${mins} মিনিট ${secs} সেকেন্ড অপেক্ষা করুন।`);
        }
      }

      const delta = BONUS_AD_REWARD_CENTS; // strictly 100 cents = 1 coin
      const ledgerId = `bonus_${bdDay}_${nextBonusCount}`;
      const nextCoinCents = Math.round(Number(u.coinCents || 0)) + delta;
      const nextTotalEarned = Math.round(Number(u.totalEarnedCents || 0)) + delta;
      const quizCorrectTotal = Math.round(Number(u.quizCorrectTotal || 0));
      const safeName = String(u.name || 'Green Member').trim().slice(0, 80) || 'Green Member';

      tx.update(userRef, {
        coinCents: nextCoinCents,
        totalEarnedCents: nextTotalEarned,
        bonusDay: bdDay,
        bonusCount: nextBonusCount,
        lastBonusAt: serverTimestamp(),
        lastLedgerId: ledgerId,
        lastLedgerDeltaCents: delta,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'users', uid, 'ledger', ledgerId), {
        uid,
        entryType: 'bonus_ad',
        amountCents: delta,
        balanceAfterCents: nextCoinCents,
        bdDay,
        adCompleted: true,
        isTest: Boolean(settings.testAdsEnabled),
        refType: 'bonus_ad',
        refId: `${bdDay}_${nextBonusCount}`,
        note: `বোনাস অ্যাড পুরস্কার (${nextBonusCount}/৫${settings.testAdsEnabled ? ' • টেস্ট' : ''})`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: safeName,
        coinCents: nextCoinCents,
        quizCorrectTotal,
        updatedAt: serverTimestamp(),
      });

      return {
        reward: centsToNum(delta),
        rewardCents: delta,
        bonusDay: bdDay,
        bonusCount: nextBonusCount,
        lastBonusAtMs: Date.now(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ledger/bonus_${bdDay}`);
  }
}

const QUIZ_BANK_CACHE_KEY = 'gc_quiz_bank_cache_v1';
const QUIZ_BANK_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes to minimize Firestore list reads

interface CachedQuizBank {
  fetchedAt: number;
  questions: QuizQuestion[];
}

let memoryQuizBank: CachedQuizBank | null = null;
const memoryAnsweredToday = new Map<string, Set<string>>();

function quizAttemptsMemKey(uid: string, bdDay: number): string {
  return `${uid}_${bdDay}`;
}

function quizCursorKey(uid: string): string {
  return `gc_quiz_cursor_${uid}`;
}

function readQuizCursor(uid: string): number {
  if (typeof window === 'undefined') return 0;
  try {
    const n = Number(window.localStorage.getItem(quizCursorKey(uid)) || 0);
    return Number.isFinite(n) && n >= 0 ? Math.floor(n) : 0;
  } catch {
    return 0;
  }
}

function writeQuizCursor(uid: string, nextCursor: number): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(quizCursorKey(uid), String(Math.max(0, Math.floor(nextCursor))));
  } catch {
    // ignore storage quota errors
  }
}

export function invalidateQuizCache(): void {
  memoryQuizBank = null;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(QUIZ_BANK_CACHE_KEY);
    } catch {
      // ignore storage errors
    }
  }
}

async function loadApprovedQuizBankCached(forceRefresh = false): Promise<QuizQuestion[]> {
  const now = Date.now();
  if (!forceRefresh && memoryQuizBank && now - memoryQuizBank.fetchedAt < QUIZ_BANK_CACHE_TTL_MS) {
    return memoryQuizBank.questions;
  }
  if (!forceRefresh && typeof window !== 'undefined') {
    try {
      const raw = window.localStorage.getItem(QUIZ_BANK_CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as CachedQuizBank;
        if (parsed && Array.isArray(parsed.questions) && now - Number(parsed.fetchedAt || 0) < QUIZ_BANK_CACHE_TTL_MS) {
          memoryQuizBank = parsed;
          return parsed.questions;
        }
      }
    } catch {
      // ignore malformed cache
    }
  }

  const db = requireDb();
  const qSnap = await getDocs(query(collection(db, 'quiz_questions'), where('isActive', '==', true)));
  const questions: QuizQuestion[] = qSnap.docs
    .map((ds) => {
      const d = ds.data();
      return {
        id: ds.id,
        category: String(d.category || 'পরিবেশ'),
        question: String(d.question || ''),
        options: Array.isArray(d.options) ? d.options.map(String) : [],
      };
    })
    .filter((q) => q.question.length >= 3 && q.options.length === 4)
    .sort((a, b) => a.id.localeCompare(b.id));

  const payload: CachedQuizBank = { fetchedAt: now, questions };
  memoryQuizBank = payload;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(QUIZ_BANK_CACHE_KEY, JSON.stringify(payload));
    } catch {
      // ignore quota errors
    }
  }
  return questions;
}

async function loadAnsweredTodayCached(uid: string, bdDay: number, forceRefresh = false): Promise<Set<string>> {
  const key = quizAttemptsMemKey(uid, bdDay);
  const existing = memoryAnsweredToday.get(key);
  if (!forceRefresh && existing) {
    return existing;
  }
  const db = requireDb();
  const attSnap = await getDocs(
    query(collection(db, 'quiz_attempts'), where('uid', '==', uid), where('bdDay', '==', bdDay))
  );
  const set = new Set<string>();
  attSnap.forEach((ds) => {
    const qid = String(ds.data().questionId || '');
    if (qid) set.add(qid);
  });
  memoryAnsweredToday.set(key, set);
  return set;
}

export async function getNextQuizQuestion(
  uid: string,
  options?: { forceRefresh?: boolean }
): Promise<{
  question: QuizQuestion | null;
  answeredToday: number;
  dailyLimit: number;
  completed: boolean;
  bankSize: number;
  allBankDoneToday: boolean;
}> {
  const bdDay = bdDayNow();
  const forceRefresh = Boolean(options?.forceRefresh);

  try {
    const [settings, bank, answered] = await Promise.all([
      loadAppSettingsRaw(),
      loadApprovedQuizBankCached(forceRefresh),
      loadAnsweredTodayCached(uid, bdDay, forceRefresh),
    ]);
    const dailyLimit = Math.min(QUIZ_DAILY_LIMIT, Math.max(1, settings.quizDailyLimit || QUIZ_DAILY_LIMIT));

    if (answered.size >= dailyLimit) {
      return {
        question: null,
        answeredToday: answered.size,
        dailyLimit,
        completed: true,
        bankSize: bank.length,
        allBankDoneToday: false,
      };
    }

    if (bank.length === 0) {
      return {
        question: null,
        answeredToday: answered.size,
        dailyLimit,
        completed: true,
        bankSize: 0,
        allBankDoneToday: false,
      };
    }

    const startIdx = readQuizCursor(uid) % bank.length;
    let nextQ: QuizQuestion | null = null;
    for (let offset = 0; offset < bank.length; offset++) {
      const candidate = bank[(startIdx + offset) % bank.length];
      if (!answered.has(candidate.id)) {
        nextQ = candidate;
        break;
      }
    }

    return {
      question: nextQ,
      answeredToday: answered.size,
      dailyLimit,
      completed: !nextQ,
      bankSize: bank.length,
      allBankDoneToday: !nextQ && bank.length > 0 && answered.size < dailyLimit,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quiz_questions');
  }
}

export async function submitQuizAnswer(
  fbUser: FirebaseUser,
  questionId: string,
  selectedIndex: number
): Promise<{ isCorrect: boolean; correctIndex: number; explanation: string; reward: number; answeredToday: number }> {
  const db = requireDb();
  const uid = fbUser.uid;
  await assertEmailVerifiedFresh(fbUser, 'কুইজ');
  const safeIdx = Math.round(selectedIndex);
  if (safeIdx < 0 || safeIdx > 3) {
    throw new Error('অবৈধ উত্তর নির্বাচন করা হয়েছে।');
  }

  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();
  const attemptId = `${uid}_${questionId}_${bdDay}`;
  const ledgerId = `quiz_${questionId}_${bdDay}`;

  // Step 1: Atomically create quiz_attempts/{uid}_{questionId}_{bdDay} + update users/{uid} (Action J)
  let nextAttemptsToday = 1;
  try {
    nextAttemptsToday = await runTransaction(db, async (tx) => {
      const attRef = doc(db, 'quiz_attempts', attemptId);
      const userRef = doc(db, 'users', uid);
      const qRef = doc(db, 'quiz_questions', questionId);

      const [attSnap, userSnap, qSnap] = await Promise.all([tx.get(attRef), tx.get(userRef), tx.get(qRef)]);
      if (attSnap.exists()) {
        throw new Error('এই প্রশ্নের উত্তর আজ ইতিমধ্যেই জমা দেওয়া হয়েছে।');
      }
      if (!userSnap.exists()) {
        throw new Error('প্রোফাইল পাওয়া যায়নি।');
      }
      if (!qSnap.exists() || qSnap.data().isActive !== true) {
        invalidateQuizCache();
        throw new Error('এই প্রশ্নটি বর্তমানে সক্রিয় নেই। নতুন প্রশ্ন লোড করতে পেজ রিফ্রেশ করুন।');
      }

      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const badFields = findInvalidUserShapeFields(u);
      if (badFields.length > 0) {
        throw new Error(`প্রোফাইলের পুরনো ডেটা আপডেট করা দরকার (অসম্পূর্ণ/ভুল ফিল্ড: ${badFields.join(', ')})।`);
      }

      const prevQuizDay = Math.round(Number(u.quizDay || 0));
      const prevAttempts = Math.round(Number(u.quizAttemptsToday || 0));
      const attempts = prevQuizDay === bdDay ? prevAttempts + 1 : 1;
      if (attempts > QUIZ_DAILY_LIMIT) {
        throw new Error('আজকের সর্বোচ্চ ১০০টি কুইজ সম্পন্ন হয়েছে।');
      }

      tx.set(attRef, {
        uid,
        questionId,
        bdDay,
        selectedIndex: safeIdx,
        createdAt: serverTimestamp(),
      });

      tx.update(userRef, {
        quizDay: bdDay,
        quizAttemptsToday: attempts,
        lastAttemptId: attemptId,
        updatedAt: serverTimestamp(),
      });

      return attempts;
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `quiz_attempts/${attemptId}`);
  }

  // Update local answered set & bank cursor immediately so next load uses 0 extra list reads
  const memKey = quizAttemptsMemKey(uid, bdDay);
  const memSet = memoryAnsweredToday.get(memKey) || new Set<string>();
  memSet.add(questionId);
  memoryAnsweredToday.set(memKey, memSet);
  if (memoryQuizBank && memoryQuizBank.questions.length > 0) {
    const idx = memoryQuizBank.questions.findIndex((q) => q.id === questionId);
    if (idx >= 0) {
      writeQuizCursor(uid, (idx + 1) % memoryQuizBank.questions.length);
    }
  }

  // Step 2: Now that quiz_attempts/{attemptId} exists, Rules allow reading quiz_answers/{questionId}
  let correctIndex = 0;
  let explanation = '';
  try {
    const ansSnap = await getDoc(doc(db, 'quiz_answers', questionId));
    if (!ansSnap.exists()) {
      throw new Error('এই প্রশ্নের উত্তর এখনো অ্যাডমিন যোগ করেননি।');
    }
    const ans = ansSnap.data();
    correctIndex = Number(ans.correctIndex ?? 0);
    explanation = String(ans.explanation || '');
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `quiz_answers/${questionId}`);
  }

  const isCorrect = safeIdx === correctIndex;
  const rewardCents = isCorrect ? QUIZ_REWARD_CENTS : 0; // strictly 0.50 coin verified by Rules

  // Step 3: If answer matches quiz_answers/{questionId}, award 0.50 coin atomically (Action D + ledger + leaderboard)
  if (isCorrect) {
    try {
      await runTransaction(db, async (tx) => {
        const userRef = doc(db, 'users', uid);
        const ledgerRef = doc(db, 'users', uid, 'ledger', ledgerId);
        const [userSnap, ledgerSnap] = await Promise.all([tx.get(userRef), tx.get(ledgerRef)]);
        if (ledgerSnap.exists()) return; // already rewarded once today for this question
        if (!userSnap.exists()) throw new Error('প্রোফাইল পাওয়া যায়নি।');

        const u = userSnap.data();
        if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

        const badFields = findInvalidUserShapeFields(u);
        if (badFields.length > 0) {
          throw new Error(`প্রোফাইলের পুরনো ডেটা আপডেট করা দরকার (অসম্পূর্ণ/ভুল ফিল্ড: ${badFields.join(', ')})।`);
        }

        const nextCoinCents = Math.round(Number(u.coinCents || 0)) + rewardCents;
        const nextTotalEarned = Math.round(Number(u.totalEarnedCents || 0)) + rewardCents;
        const nextQuizTotal = Math.round(Number(u.quizCorrectTotal || 0)) + 1;
        const safeName = String(u.name || 'Green Member').trim().slice(0, 80) || 'Green Member';

        tx.update(userRef, {
          coinCents: nextCoinCents,
          totalEarnedCents: nextTotalEarned,
          quizCorrectTotal: nextQuizTotal,
          lastLedgerId: ledgerId,
          lastLedgerDeltaCents: rewardCents,
          updatedAt: serverTimestamp(),
        });

        tx.set(ledgerRef, {
          uid,
          entryType: 'quiz_reward',
          amountCents: rewardCents,
          balanceAfterCents: nextCoinCents,
          bdDay,
          isTest: Boolean(settings.testAdsEnabled),
          refType: 'quiz',
          refId: questionId,
          note: 'সঠিক কুইজ উত্তর পুরস্কার (০.৫০ কয়েন)',
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'leaderboard', uid), {
          uid,
          name: safeName,
          coinCents: nextCoinCents,
          quizCorrectTotal: nextQuizTotal,
          updatedAt: serverTimestamp(),
        });
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ledger/${ledgerId}`);
    }
  }

  return {
    isCorrect,
    correctIndex,
    explanation,
    reward: centsToNum(rewardCents),
    answeredToday: Math.max(memSet.size, nextAttemptsToday),
  };
}

export async function listTreeSpecies(activeOnly = true): Promise<TreeSpecies[]> {
  const db = requireDb();
  try {
    const snap = await getDocs(collection(db, 'tree_species'));
    const list: TreeSpecies[] = [];
    snap.forEach((ds) => {
      const sp = mapSpeciesDoc(ds.id, ds.data());
      if (!activeOnly || sp.isActive) list.push(sp);
    });
    return list.sort((a, b) => a.plantCostCents - b.plantCostCents);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'tree_species');
  }
}

function getUsedDailyTreeBonusCentsFromDocs(treeDocs: DocumentData[], todayStr: string): number {
  let sum = 0;
  for (const d of treeDocs) {
    if (d.status === 'harvested' && d.harvestedAt) {
      const iso = tsToIso(d.harvestedAt);
      const hBd = new Date(Date.parse(iso) + BD_OFFSET_MS).toISOString().slice(0, 10);
      if (hBd === todayStr) sum += Number(d.harvestBonusCents || 0);
    }
  }
  return sum;
}

export async function listMyTrees(uid: string): Promise<{ trees: TreeItem[]; limits: TreeBonusLimits }> {
  const db = requireDb();
  try {
    const [settings, snap] = await Promise.all([
      loadAppSettingsRaw(),
      getDocs(query(collection(db, 'trees'), where('userId', '==', uid))),
    ]);
    const todayStr = bdDateString(bdDayNow());
    const rawList = snap.docs.map((ds) => ({ id: ds.id, data: ds.data() }));
    const usedDaily = getUsedDailyTreeBonusCentsFromDocs(rawList.map((r) => r.data), todayStr);
    const remDaily = Math.max(0, settings.treeDailyBonusLimitCents - usedDaily);
    const nowMs = Date.now();
    const trees = rawList
      .map((r) => mapTreeDoc(r.id, r.data, settings.treeMaxBonusPerTreeCents, remDaily, nowMs))
      .sort((a, b) => b.plantedAt.localeCompare(a.plantedAt));
    return {
      trees,
      limits: {
        treeDailyBonusLimitCents: settings.treeDailyBonusLimitCents,
        treeMaxBonusPerTreeCents: settings.treeMaxBonusPerTreeCents,
        usedDailyBonusCents: usedDaily,
        remainingDailyBonusCents: remDaily,
      },
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'trees');
  }
}

export async function plantTree(
  fbUser: FirebaseUser,
  input: { speciesId: string; location: string; countryCode: string; lat: number; lng: number }
): Promise<{ treeId: string }> {
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const treeId = generateId('tree');
  const ledgerId = `plant_${treeId}`;
  const bdDay = bdDayNow();

  try {
    await runTransaction(db, async (tx) => {
      const spRef = doc(db, 'tree_species', input.speciesId);
      const userRef = doc(db, 'users', uid);
      const [spSnap, userSnap] = await Promise.all([tx.get(spRef), tx.get(userRef)]);
      if (!spSnap.exists() || spSnap.data().isActive === false) {
        throw new Error('গাছের ধরন পাওয়া যায়নি বা বর্তমানে নিষ্ক্রিয়।');
      }
      if (!userSnap.exists()) throw new Error('প্রোফাইল পাওয়া যায়নি।');

      const sp = spSnap.data();
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const plantCostCents = Number(sp.plantCostCents || 0);
      const waterCostCents = Number(sp.waterCostCents || 0);
      const requiredWaters = Number(sp.requiredWaters || 1);
      const realGrowthHours = Number(sp.realGrowthHours || 24);
      const growthDurationSeconds = realGrowthHours * 1800; // strictly half of real hours
      const waterCooldownSeconds = Number(sp.waterCooldownMinutes || 0) * 60;

      const currentCoins = Number(u.coinCents || 0);
      if (currentCoins < plantCostCents) {
        throw new Error(`পর্যাপ্ত কয়েন নেই। প্রয়োজন: ${centsToNum(plantCostCents)} কয়েন।`);
      }

      const nextCoinCents = currentCoins - plantCostCents;
      const matureAtMs = Date.now() + growthDurationSeconds * 1000;

      tx.update(userRef, {
        coinCents: nextCoinCents,
        lastLedgerId: ledgerId,
        lastLedgerDeltaCents: -plantCostCents,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'users', uid, 'ledger', ledgerId), {
        uid,
        entryType: 'tree_plant',
        amountCents: -plantCostCents,
        balanceAfterCents: nextCoinCents,
        bdDay,
        isTest: settings.testAdsEnabled,
        refType: 'tree',
        refId: treeId,
        note: `${String(sp.name || 'গাছ')} বীজ ক্রয় ও রোপণ`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'trees', treeId), {
        userId: uid,
        userName: String(u.name || 'Green Member'),
        speciesId: input.speciesId,
        name: String(sp.name || ''),
        emoji: String(sp.emoji || '🌱'),
        location: input.location.trim().slice(0, 60) || 'বাংলাদেশ',
        countryCode: input.countryCode.trim().toUpperCase().slice(0, 4) || 'WW',
        lat: Math.round(input.lat * 100000) / 100000,
        lng: Math.round(input.lng * 100000) / 100000,
        waterCount: 0,
        requiredWaters,
        plantCostCents,
        waterCostCents,
        totalSpentCents: plantCostCents,
        growthDurationSeconds,
        waterCooldownSeconds,
        matureAt: Timestamp.fromMillis(matureAtMs),
        status: 'growing',
        harvestRewardCents: 0,
        harvestBonusCents: 0,
        isRealPlanted: false,
        plantedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: String(u.name || 'Green Member'),
        coinCents: nextCoinCents,
        quizCorrectTotal: Number(u.quizCorrectTotal || 0),
        updatedAt: serverTimestamp(),
      });
    });

    return { treeId };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `trees/${treeId}`);
  }
}

export async function waterTree(fbUser: FirebaseUser, treeId: string): Promise<{ waterCount: number; requiredWaters: number }> {
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();

  try {
    return await runTransaction(db, async (tx) => {
      const treeRef = doc(db, 'trees', treeId);
      const userRef = doc(db, 'users', uid);
      const [treeSnap, userSnap] = await Promise.all([tx.get(treeRef), tx.get(userRef)]);
      if (!treeSnap.exists()) throw new Error('গাছটি পাওয়া যায়নি।');
      if (!userSnap.exists()) throw new Error('প্রোফাইল পাওয়া যায়নি।');

      const t = treeSnap.data();
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');
      if (t.userId !== uid) throw new Error('এই গাছে পানি দেওয়ার অনুমতি নেই।');
      if (t.status === 'harvested') throw new Error('এই গাছটি ইতিমধ্যেই harvest করা হয়েছে।');

      const waterCount = Number(t.waterCount || 0);
      const requiredWaters = Number(t.requiredWaters || 1);
      if (waterCount >= requiredWaters) throw new Error('এই গাছের প্রয়োজনীয় পানি দেওয়া সম্পন্ন হয়েছে।');

      const cooldownSec = Number(t.waterCooldownSeconds || 0);
      if (t.lastWateredAt instanceof Timestamp && cooldownSec > 0) {
        const nextAllowedMs = t.lastWateredAt.toMillis() + cooldownSec * 1000;
        if (Date.now() < nextAllowedMs) {
          const mins = Math.ceil((nextAllowedMs - Date.now()) / 60000);
          throw new Error(`আবার পানি দিতে আরও ${mins} মিনিট অপেক্ষা করুন।`);
        }
      }

      const waterCostCents = Number(t.waterCostCents || 0);
      const currentCoins = Number(u.coinCents || 0);
      if (currentCoins < waterCostCents) {
        throw new Error(`পানি দিতে ${centsToNum(waterCostCents)} কয়েন প্রয়োজন।`);
      }

      const nextCount = waterCount + 1;
      const nextCoinCents = currentCoins - waterCostCents;
      const nextSpent = Number(t.totalSpentCents || 0) + waterCostCents;
      const ledgerId = `water_${treeId}_${nextCount}`;

      tx.update(userRef, {
        coinCents: nextCoinCents,
        lastLedgerId: ledgerId,
        lastLedgerDeltaCents: -waterCostCents,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'users', uid, 'ledger', ledgerId), {
        uid,
        entryType: 'tree_water',
        amountCents: -waterCostCents,
        balanceAfterCents: nextCoinCents,
        bdDay,
        isTest: settings.testAdsEnabled,
        refType: 'tree',
        refId: treeId,
        note: `${String(t.name || 'গাছ')}-এ পানি প্রদান (${nextCount}/${requiredWaters})`,
        createdAt: serverTimestamp(),
      });

      tx.update(treeRef, {
        waterCount: nextCount,
        totalSpentCents: nextSpent,
        lastWateredAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: String(u.name || 'Green Member'),
        coinCents: nextCoinCents,
        quizCorrectTotal: Number(u.quizCorrectTotal || 0),
        updatedAt: serverTimestamp(),
      });

      return { waterCount: nextCount, requiredWaters };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `trees/${treeId}`);
  }
}

export async function harvestTree(
  fbUser: FirebaseUser,
  treeId: string
): Promise<{ reward: number; principalCents: number; bonusCents: number }> {
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();
  const todayStr = bdDateString(bdDay);
  const ledgerId = `harvest_${treeId}`;

  const myTreesSnap = await getDocs(query(collection(db, 'trees'), where('userId', '==', uid)));
  const usedDailyBonus = getUsedDailyTreeBonusCentsFromDocs(myTreesSnap.docs.map((ds) => ds.data()), todayStr);
  const remainingDailyBonus = Math.max(0, settings.treeDailyBonusLimitCents - usedDailyBonus);

  try {
    return await runTransaction(db, async (tx) => {
      const treeRef = doc(db, 'trees', treeId);
      const userRef = doc(db, 'users', uid);
      const [treeSnap, userSnap] = await Promise.all([tx.get(treeRef), tx.get(userRef)]);
      if (!treeSnap.exists()) throw new Error('গাছটি পাওয়া যায়নি।');
      if (!userSnap.exists()) throw new Error('প্রোফাইল পাওয়া যায়নি।');

      const t = treeSnap.data();
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');
      if (t.userId !== uid) throw new Error('অনুমতি নেই।');
      if (t.status === 'harvested') throw new Error('এই গাছটি ইতিমধ্যেই harvest করা হয়েছে।');

      const matureMs = t.matureAt instanceof Timestamp ? t.matureAt.toMillis() : Date.parse(tsToIso(t.matureAt));
      if (Date.now() < matureMs) throw new Error('গাছটি এখনো বড় হওয়ার সময় পূরণ করেনি।');
      if (Number(t.waterCount || 0) < Number(t.requiredWaters || 1)) {
        throw new Error('Harvest-এর আগে প্রয়োজনীয় সব পানি দিন।');
      }

      const spent = Number(t.totalSpentCents || 0);
      const bonusCents = Math.min(spent, settings.treeMaxBonusPerTreeCents, remainingDailyBonus);
      const rewardCents = spent + bonusCents;
      const nextCoinCents = Number(u.coinCents || 0) + rewardCents;
      const nextTotalEarned = Number(u.totalEarnedCents || 0) + rewardCents;

      tx.update(userRef, {
        coinCents: nextCoinCents,
        totalEarnedCents: nextTotalEarned,
        lastLedgerId: ledgerId,
        lastLedgerDeltaCents: rewardCents,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'users', uid, 'ledger', ledgerId), {
        uid,
        entryType: 'tree_harvest',
        amountCents: rewardCents,
        balanceAfterCents: nextCoinCents,
        bdDay,
        isTest: settings.testAdsEnabled,
        refType: 'tree',
        refId: treeId,
        note: `${String(t.name || 'গাছ')} Harvest (মূল ${centsToNum(spent)} + বোনাস ${centsToNum(bonusCents)})`,
        createdAt: serverTimestamp(),
      });

      tx.update(treeRef, {
        status: 'harvested',
        harvestRewardCents: rewardCents,
        harvestBonusCents: bonusCents,
        harvestedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: String(u.name || 'Green Member'),
        coinCents: nextCoinCents,
        quizCorrectTotal: Number(u.quizCorrectTotal || 0),
        updatedAt: serverTimestamp(),
      });

      return { reward: centsToNum(rewardCents), principalCents: spent, bonusCents };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `trees/${treeId}`);
  }
}

export async function saveTreePhotoUrl(treeId: string, photoUrl: string | null): Promise<void> {
  const db = requireDb();
  const clean = photoUrl ? safeHttpsUrl(photoUrl) : null;
  if (photoUrl && !clean) {
    throw new Error('শুধু https:// দিয়ে শুরু হওয়া সঠিক ছবির URL দিন।');
  }
  try {
    await updateDoc(doc(db, 'trees', treeId), { photoUrl: clean });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `trees/${treeId}`);
  }
}

export async function loadWalletData(uid: string): Promise<WalletData> {
  const db = requireDb();
  try {
    const [settings, userSnap, ledgerSnap, bdtSnap, redSnap, donSnap] = await Promise.all([
      loadAppSettingsRaw(),
      getDoc(doc(db, 'users', uid)),
      getDocs(query(collection(db, 'users', uid, 'ledger'), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, 'users', uid, 'bdt_ledger'), orderBy('createdAt', 'desc'), limit(50))),
      getDocs(query(collection(db, 'redemptions'), where('uid', '==', uid))),
      getDocs(query(collection(db, 'donations'), where('uid', '==', uid))),
    ]);

    const u = userSnap.data() || {};
    const ledger: LedgerEntry[] = ledgerSnap.docs.map((ds) => {
      const d = ds.data();
      return {
        id: ds.id,
        entryType: String(d.entryType || ''),
        amount: centsToNum(Number(d.amountCents || 0)),
        balanceAfter: centsToNum(Number(d.balanceAfterCents || 0)),
        isTest: Boolean(d.isTest),
        note: String(d.note || ''),
        createdAt: tsToIso(d.createdAt),
      };
    });

    const bdtLedger: LedgerEntry[] = bdtSnap.docs.map((ds) => {
      const d = ds.data();
      return {
        id: ds.id,
        entryType: String(d.entryType || ''),
        amount: centsToNum(Number(d.amountPaisa || 0)),
        balanceAfter: centsToNum(Number(d.balanceAfterPaisa || 0)),
        note: String(d.note || ''),
        createdAt: tsToIso(d.createdAt),
      };
    });

    const redemptions: RedemptionItem[] = redSnap.docs
      .map((ds) => {
        const d = ds.data();
        const amountPaisa = Number(d.amountPaisa || 0);
        return {
          id: ds.id,
          uid: String(d.uid || uid),
          userName: String(d.userName || ''),
          operator: String(d.operator || ''),
          mobileNumber: String(d.mobileNumber || ''),
          amountPaisa,
          amountBdt: centsToNum(amountPaisa),
          status: (d.status || 'pending') as RedemptionItem['status'],
          adminNote: d.adminNote ? String(d.adminNote) : null,
          createdAt: tsToIso(d.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    const donations: DonationItem[] = donSnap.docs
      .map((ds) => {
        const d = ds.data();
        return {
          id: ds.id,
          orgName: String(d.orgName || ''),
          source: (d.source || 'coin') as 'bdt' | 'coin',
          amountBdt: centsToNum(Number(d.amountPaisa || 0)),
          coinsUsed: centsToNum(Number(d.coinsUsedCents || 0)),
          receiptCode: String(d.receiptCode || ''),
          createdAt: tsToIso(d.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      coinBalance: centsToNum(Number(u.coinCents || 0)),
      bdtBalance: centsToNum(Number(u.bdtPaisa || 0)),
      currentMonth: currentMonthKey(),
      coinsPerBdt: settings.coinsPerBdt,
      minRechargeBdt: settings.minRechargeBdt,
      ledger,
      bdtLedger,
      redemptions,
      donations,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}`);
  }
}

export async function requestRecharge(
  fbUser: FirebaseUser,
  input: { operator: string; mobileNumber: string; amountBdt: number }
): Promise<void> {
  const db = requireDb();
  const uid = fbUser.uid;
  const amountPaisa = Math.round(input.amountBdt * 100);
  const redemptionId = generateId('rch');

  try {
    await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('প্রোফাইল পাওয়া যায়নি।');
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const curBdt = Number(u.bdtPaisa || 0);
      if (amountPaisa < 2000) throw new Error('ন্যূনতম রিচার্জ ৳২০।');
      if (curBdt < amountPaisa) throw new Error('পর্যাপ্ত টাকা (BDT) ব্যালেন্স নেই।');

      const nextBdt = curBdt - amountPaisa;
      tx.update(userRef, { bdtPaisa: nextBdt, updatedAt: serverTimestamp() });
      tx.set(doc(db, 'users', uid, 'bdt_ledger', redemptionId), {
        uid,
        entryType: 'recharge_debit',
        amountPaisa: -amountPaisa,
        balanceAfterPaisa: nextBdt,
        refType: 'redemption',
        refId: redemptionId,
        note: `মোবাইল রিচার্জ (${input.operator} ${input.mobileNumber})`,
        createdAt: serverTimestamp(),
      });
      tx.set(doc(db, 'redemptions', redemptionId), {
        uid,
        userName: String(u.name || 'Green Member'),
        operator: input.operator,
        mobileNumber: input.mobileNumber,
        amountPaisa,
        status: 'pending',
        createdAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `redemptions/${redemptionId}`);
  }
}

export async function submitDonation(
  fbUser: FirebaseUser,
  input: { orgId: string; source: 'coin' | 'bdt'; amount: number }
): Promise<{ receiptCode: string }> {
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const donationId = generateId('don');
  const receiptCode = `GC-${donationId.slice(-6).toUpperCase()}`;
  const bdDay = bdDayNow();

  try {
    await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const orgRef = doc(db, 'donation_orgs', input.orgId);
      const [userSnap, orgSnap] = await Promise.all([tx.get(userRef), tx.get(orgRef)]);
      if (!userSnap.exists()) throw new Error('প্রোফাইল পাওয়া যায়নি।');
      if (!orgSnap.exists()) throw new Error('সংস্থাটি পাওয়া যায়নি।');
      const u = userSnap.data();
      const org = orgSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      if (input.source === 'coin') {
        const coinsUsedCents = Math.round(input.amount * 100);
        if (coinsUsedCents < 100) throw new Error('সর্বনিম্ন ১ কয়েন ডোনেশন করুন।');
        const curCoins = Number(u.coinCents || 0);
        if (curCoins < coinsUsedCents) throw new Error('পর্যাপ্ত কয়েন নেই।');
        const amountPaisa = Math.max(1, Math.round((coinsUsedCents / settings.coinsPerBdt) * 100) / 100);
        const amountPaisaInt = Math.max(1, Math.round(amountPaisa));
        const nextCoins = curCoins - coinsUsedCents;

        tx.update(userRef, {
          coinCents: nextCoins,
          lastLedgerId: donationId,
          lastLedgerDeltaCents: -coinsUsedCents,
          updatedAt: serverTimestamp(),
        });
        tx.set(doc(db, 'users', uid, 'ledger', donationId), {
          uid,
          entryType: 'donation_debit',
          amountCents: -coinsUsedCents,
          balanceAfterCents: nextCoins,
          bdDay,
          isTest: settings.testAdsEnabled,
          refType: 'donation',
          refId: donationId,
          note: `ডোনেশন: ${String(org.name || '')}`,
          createdAt: serverTimestamp(),
        });
        tx.set(doc(db, 'donations', donationId), {
          uid,
          orgId: input.orgId,
          orgName: String(org.name || ''),
          source: 'coin',
          amountPaisa: amountPaisaInt,
          coinsUsedCents,
          receiptCode,
          createdAt: serverTimestamp(),
        });
        tx.update(orgRef, {
          totalReceivedPaisa: Number(org.totalReceivedPaisa || 0) + amountPaisaInt,
        });
        tx.set(doc(db, 'leaderboard', uid), {
          uid,
          name: String(u.name || 'Green Member'),
          coinCents: nextCoins,
          quizCorrectTotal: Number(u.quizCorrectTotal || 0),
          updatedAt: serverTimestamp(),
        });
      } else {
        const amountPaisa = Math.round(input.amount * 100);
        if (amountPaisa < 100) throw new Error('সর্বনিম্ন ৳১ ডোনেশন করুন।');
        const curBdt = Number(u.bdtPaisa || 0);
        if (curBdt < amountPaisa) throw new Error('পর্যাপ্ত টাকা (BDT) ব্যালেন্স নেই।');
        const nextBdt = curBdt - amountPaisa;

        tx.update(userRef, { bdtPaisa: nextBdt, updatedAt: serverTimestamp() });
        tx.set(doc(db, 'users', uid, 'bdt_ledger', donationId), {
          uid,
          entryType: 'donation_debit',
          amountPaisa: -amountPaisa,
          balanceAfterPaisa: nextBdt,
          refType: 'donation',
          refId: donationId,
          note: `ডোনেশন: ${String(org.name || '')}`,
          createdAt: serverTimestamp(),
        });
        tx.set(doc(db, 'donations', donationId), {
          uid,
          orgId: input.orgId,
          orgName: String(org.name || ''),
          source: 'bdt',
          amountPaisa,
          coinsUsedCents: 0,
          receiptCode,
          createdAt: serverTimestamp(),
        });
        tx.update(orgRef, {
          totalReceivedPaisa: Number(org.totalReceivedPaisa || 0) + amountPaisa,
        });
      }
    });
    return { receiptCode };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `donations/${donationId}`);
  }
}

export async function loadDonationOrgs(): Promise<DonationOrg[]> {
  const db = requireDb();
  try {
    const snap = await getDocs(collection(db, 'donation_orgs'));
    return snap.docs.map((ds) => {
      const d = ds.data();
      return {
        id: ds.id,
        name: String(d.name || ''),
        category: String(d.category || ''),
        description: String(d.description || ''),
        totalReceivedBdt: centsToNum(Number(d.totalReceivedPaisa || 0)),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'donation_orgs');
  }
}

function mapTvDoc(id: string, d: DocumentData): TvChannel {
  const rawEmbed = typeof d.youtubeEmbedUrl === 'string' ? d.youtubeEmbedUrl : '';
  const parsedYt = rawEmbed ? parseOfficialYoutubeEmbedUrl(rawEmbed) : null;
  const legacySafe = !parsedYt ? isSafeYoutubeEmbed(rawEmbed) : null;
  const embedUrl = parsedYt ? parsedYt.embedUrl : legacySafe;
  const rawHls = typeof d.streamUrl === 'string' ? d.streamUrl : '';
  const streamUrl = rawHls ? parseSafeHlsUrl(rawHls) : null;
  const streamType: 'youtube' | 'hls' = streamUrl && !embedUrl ? 'hls' : (d.streamType === 'hls' && streamUrl ? 'hls' : 'youtube');
  const channelId = typeof d.channelId === 'string' && d.channelId.startsWith('UC')
    ? d.channelId
    : parsedYt?.channelId || null;
  const hasValidMedia = Boolean(embedUrl || streamUrl);
  const verified = hasValidMedia && d.verified !== false;
  const isEnabled = d.isEnabled !== false;

  return {
    id,
    title: String(d.title || ''),
    category: String(d.category || 'অন্যান্য'),
    emoji: String(d.emoji || '📺'),
    streamType,
    youtubeEmbedUrl: embedUrl,
    streamUrl,
    channelId,
    isLive: Boolean(d.isLive ?? hasValidMedia),
    isEnabled,
    verified,
    sortOrder: typeof d.sortOrder === 'number' ? d.sortOrder : 999,
  };
}

async function fetchMergedTvChannels(): Promise<TvChannel[]> {
  const db = requireDb();
  const merged = new Map<string, TvChannel>();
  for (const def of TV_CATALOG_DEFAULTS) {
    merged.set(def.id, { ...def });
  }
  try {
    const snap = await getDocs(collection(db, 'tv_channels'));
    snap.forEach((ds) => {
      const d = ds.data();
      if (ds.id.startsWith('tp_') || d.docType === 'tree_project' || d.docType === 'tree_real_proof') {
        return;
      }
      merged.set(ds.id, mapTvDoc(ds.id, d));
    });
  } catch {
    // If offline or rules blocked, fall back gracefully to catalog defaults (verified only for users)
  }
  return Array.from(merged.values()).sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 999) - (b.sortOrder ?? 999);
    if (orderDiff !== 0) return orderDiff;
    return a.title.localeCompare(b.title);
  });
}

export async function loadTvChannels(): Promise<TvChannel[]> {
  const all = await fetchMergedTvChannels();
  // Strictly hide unverified or disabled channels from regular users
  return all.filter((c) => Boolean(c.youtubeEmbedUrl || c.streamUrl) && c.verified !== false && c.isEnabled !== false);
}

export async function adminListTvChannels(): Promise<TvChannel[]> {
  return fetchMergedTvChannels();
}

export async function adminSaveTvChannel(
  id: string | null,
  input: {
    title: string;
    category: string;
    emoji: string;
    youtubeUrl: string;
    isEnabled: boolean;
  }
): Promise<string> {
  const db = requireDb();
  const title = input.title.trim().slice(0, 80);
  if (!title) throw new Error('চ্যানেলের নাম লিখুন।');
  const rawUrl = input.youtubeUrl.trim();
  let streamType: 'youtube' | 'hls' = 'youtube';
  let youtubeEmbedUrl: string | null = null;
  let streamUrl: string | null = null;
  let channelId: string | null = null;
  if (rawUrl) {
    const parsed = parseTvStreamInput(rawUrl);
    if (!parsed) {
      throw new Error('বৈধ অফিসিয়াল YouTube লিংক অথবা HTTPS .m3u8 IPTV লিংক দিন।');
    }
    streamType = parsed.streamType;
    youtubeEmbedUrl = parsed.youtubeEmbedUrl;
    streamUrl = parsed.streamUrl;
    channelId = parsed.channelId;
  }
  const hasValidMedia = Boolean(youtubeEmbedUrl || streamUrl);
  const channelDocId = id && !id.startsWith('tp_') ? id : makeTvChannelId(title);
  const existingDefault = TV_CATALOG_DEFAULTS.find((c) => c.id === channelDocId);
  try {
    await setDoc(doc(db, 'tv_channels', channelDocId), {
      docType: 'tv_channel',
      title,
      category: input.category.trim() || 'অন্যান্য',
      emoji: input.emoji.trim().slice(0, 8) || '📺',
      streamType,
      youtubeEmbedUrl,
      streamUrl,
      channelId,
      isLive: hasValidMedia,
      isEnabled: Boolean(input.isEnabled),
      verified: hasValidMedia,
      sortOrder: existingDefault?.sortOrder ?? 500,
      updatedAt: serverTimestamp(),
    });
    return channelDocId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tv_channels/${channelDocId}`);
  }
}

export async function adminDeleteTvChannel(channelId: string): Promise<void> {
  const db = requireDb();
  if (!channelId || channelId.startsWith('tp_')) throw new Error('অবৈধ চ্যানেল আইডি।');
  try {
    await deleteDoc(doc(db, 'tv_channels', channelId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tv_channels/${channelId}`);
  }
}

export async function adminBulkImportTvChannels(rows: ParsedTvCsvRow[]): Promise<number> {
  const db = requireDb();
  if (rows.length === 0) return 0;
  const batch = writeBatch(db);
  for (const r of rows.slice(0, 120)) {
    const existingDefault = TV_CATALOG_DEFAULTS.find((c) => c.id === r.id);
    batch.set(doc(db, 'tv_channels', r.id), {
      docType: 'tv_channel',
      title: r.title,
      category: r.category,
      emoji: r.emoji,
      streamType: r.streamType,
      youtubeEmbedUrl: r.youtubeEmbedUrl,
      streamUrl: r.streamUrl,
      channelId: r.channelId,
      isLive: true,
      isEnabled: r.isEnabled,
      verified: true,
      sortOrder: existingDefault?.sortOrder ?? 500,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return Math.min(rows.length, 120);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'tv_channels/bulk_import');
  }
}

export async function adminSeedVerifiedTvChannels(): Promise<number> {
  const db = requireDb();
  const batch = writeBatch(db);
  for (const c of VERIFIED_TV_SEEDS) {
    batch.set(doc(db, 'tv_channels', c.id), {
      docType: 'tv_channel',
      title: c.title,
      category: c.category,
      emoji: c.emoji,
      streamType: c.streamType || (c.streamUrl ? 'hls' : 'youtube'),
      youtubeEmbedUrl: c.youtubeEmbedUrl,
      streamUrl: c.streamUrl || null,
      channelId: c.channelId || null,
      isLive: true,
      isEnabled: true,
      verified: true,
      sortOrder: c.sortOrder ?? 100,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
    return VERIFIED_TV_SEEDS.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'tv_channels/seed_verified');
  }
}

export async function loadLeaderboard(): Promise<LeaderEntry[]> {
  const db = requireDb();
  try {
    const snap = await getDocs(query(collection(db, 'leaderboard'), orderBy('coinCents', 'desc'), limit(25)));
    return snap.docs.map((ds, idx) => {
      const d = ds.data();
      return {
        rank: idx + 1,
        id: ds.id,
        name: String(d.name || 'Green Member'),
        coinBalance: centsToNum(Number(d.coinCents || 0)),
        quizCorrectTotal: Number(d.quizCorrectTotal || 0),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'leaderboard');
  }
}

export async function loadMyReferrals(uid: string): Promise<ReferralRecord[]> {
  const db = requireDb();
  try {
    const snap = await getDocs(query(collection(db, 'referrals'), where('referrerUid', '==', uid)));
    return snap.docs.map((ds) => {
      const d = ds.data();
      return {
        id: ds.id,
        friendUid: String(d.friendUid || ds.id),
        friendName: String(d.friendName || ''),
        referrerUid: String(d.referrerUid || uid),
        codeUsed: String(d.codeUsed || ''),
        status: (d.status || 'pending') as ReferralRecord['status'],
        bonusCents: Number(d.bonusCents || REFERRAL_BONUS_CENTS),
        friendTotalEarnedCents: 0,
        friendCoinBalance: 0,
        eligibleForApproval: false,
        createdAt: tsToIso(d.createdAt),
        reviewedAt: tsToIsoNullable(d.reviewedAt),
      };
    });
  } catch {
    return [];
  }
}

// =========================================================================
// ADMIN FUNCTIONS (Strictly verified shayedafride@gmail.com in Rules)
// =========================================================================

export async function adminGetOverview(): Promise<AdminOverview> {
  const db = requireDb();
  try {
    const [settings, usersSnap, redSnap, refSnap, donSnap] = await Promise.all([
      loadAppSettingsRaw(),
      getDocs(collection(db, 'users')),
      getDocs(query(collection(db, 'redemptions'), where('status', '==', 'pending'))),
      getDocs(query(collection(db, 'referrals'), where('status', '==', 'pending'))),
      getDocs(collection(db, 'donations')),
    ]);

    const earnedMap = new Map<string, number>();
    let totalCoins = 0;
    let totalBdt = 0;
    usersSnap.forEach((ds) => {
      const d = ds.data();
      totalCoins += Number(d.coinCents || 0);
      totalBdt += Number(d.bdtPaisa || 0);
      earnedMap.set(ds.id, Number(d.totalEarnedCents || 0));
    });

    let eligibleReferrals = 0;
    refSnap.forEach((ds) => {
      const friendUid = String(ds.data().friendUid || ds.id);
      if ((earnedMap.get(friendUid) || 0) >= REFERRAL_THRESHOLD_CENTS) {
        eligibleReferrals += 1;
      }
    });

    let totalDonPaisa = 0;
    donSnap.forEach((ds) => {
      totalDonPaisa += Number(ds.data().amountPaisa || 0);
    });

    return {
      stats: {
        totalUsers: usersSnap.size,
        circulatingCoins: centsToNum(totalCoins),
        totalBdtLiabilities: centsToNum(totalBdt),
        pendingRecharges: redSnap.size,
        pendingReferrals: refSnap.size,
        eligibleReferrals,
        totalDonationsBdt: centsToNum(totalDonPaisa),
      },
      coinsPerBdt: settings.coinsPerBdt,
      minRechargeBdt: settings.minRechargeBdt,
      testAdsEnabled: settings.testAdsEnabled,
      currentMonth: currentMonthKey(),
      bdToday: bdDateString(bdDayNow()),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function adminListUsers(): Promise<UserProfile[]> {
  const db = requireDb();
  try {
    const snap = await getDocs(collection(db, 'users'));
    return snap.docs
      .map((ds) => mapUserDoc(ds.id, ds.data()))
      .sort((a, b) => b.coinCents - a.coinCents);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users');
  }
}

export async function adminToggleBan(uid: string, isBanned: boolean): Promise<void> {
  const db = requireDb();
  try {
    await updateDoc(doc(db, 'users', uid), { isBanned, updatedAt: serverTimestamp() });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${uid}`);
  }
}

export async function adminListLedgers(filterUserId?: string): Promise<AdminLedgerData> {
  const db = requireDb();
  try {
    const users = await adminListUsers();
    const targetUsers = filterUserId ? users.filter((u) => u.id === filterUserId) : users;
    const entries: AdminLedgerEntry[] = [];
    let sumLedgerCents = 0;
    let sumUserCoinsCents = 0;
    let testEntryCount = 0;

    for (const u of targetUsers) {
      sumUserCoinsCents += u.coinCents;
      const snap = await getDocs(query(collection(db, 'users', u.id, 'ledger'), orderBy('createdAt', 'desc'), limit(60)));
      snap.forEach((ds) => {
        const d = ds.data();
        const amountCents = Number(d.amountCents || 0);
        const balanceAfterCents = Number(d.balanceAfterCents || 0);
        sumLedgerCents += amountCents;
        if (d.isTest) testEntryCount += 1;
        entries.push({
          id: ds.id,
          userId: u.id,
          userName: u.name,
          userEmail: u.email,
          entryType: String(d.entryType || ''),
          amountCents,
          amount: centsToNum(amountCents),
          balanceAfterCents,
          balanceAfter: centsToNum(balanceAfterCents),
          isTest: Boolean(d.isTest),
          note: String(d.note || ''),
          createdAt: tsToIso(d.createdAt),
        });
      });
    }

    entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));

    return {
      summary: {
        totalEntries: entries.length,
        sumLedgerCents,
        sumUserCoinsCents,
        driftCents: sumUserCoinsCents - sumLedgerCents,
        testEntryCount,
        bdToday: bdDateString(bdDayNow()),
        filterUserId: filterUserId || null,
      },
      entries: entries.slice(0, 120),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'users/ledger');
  }
}

export async function adminGetSettings(): Promise<AdminSettings> {
  const s = await loadAppSettingsRaw();
  return {
    ...s,
    bdToday: bdDateString(bdDayNow()),
  };
}

export async function adminSaveSettings(input: Omit<AdminSettings, 'bdToday'>): Promise<void> {
  const db = requireDb();
  try {
    await setDoc(doc(db, 'app_config', 'settings'), {
      dailyCheckinCoinCents: 25,
      quizRewardCoinCents: 50,
      quizDailyLimit: Math.max(1, Math.min(500, Math.round(input.quizDailyLimit))),
      coinsPerBdt: Math.max(1, Math.min(100000, Math.round(input.coinsPerBdt))),
      minRechargeBdt: Math.max(1, Math.min(10000, Math.round(input.minRechargeBdt))),
      treeDailyBonusLimitCents: Math.max(0, Math.min(10000000, Math.round(input.treeDailyBonusLimitCents))),
      treeMaxBonusPerTreeCents: Math.max(0, Math.min(10000000, Math.round(input.treeMaxBonusPerTreeCents))),
      testAdsEnabled: Boolean(input.testAdsEnabled),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'app_config/settings');
  }
}

// Admin button: Reset/wipe all test-mode coins before real launch
export async function adminResetTestCoins(): Promise<{ resetUsers: number; wipedCoinsCents: number }> {
  const db = requireDb();
  const bdDay = bdDayNow();
  const stamp = Date.now();
  try {
    const usersSnap = await getDocs(collection(db, 'users'));
    let resetUsers = 0;
    let wipedCoinsCents = 0;

    let batch = writeBatch(db);
    let ops = 0;

    for (const ds of usersSnap.docs) {
      const d = ds.data();
      const curCoins = Number(d.coinCents || 0);
      if (curCoins <= 0) continue;

      const ledgerId = `test_reset_${stamp}_${ds.id.slice(0, 6)}`;
      batch.update(doc(db, 'users', ds.id), {
        coinCents: 0,
        lastLedgerId: ledgerId,
        lastLedgerDeltaCents: -curCoins,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', ds.id, 'ledger', ledgerId), {
        uid: ds.id,
        entryType: 'test_reset',
        amountCents: -curCoins,
        balanceAfterCents: 0,
        bdDay,
        isTest: true,
        refType: 'test_reset',
        refId: String(stamp),
        note: 'রিয়েল লঞ্চের আগে টেস্ট কয়েন রিসেট',
        createdAt: serverTimestamp(),
      });
      batch.set(doc(db, 'leaderboard', ds.id), {
        uid: ds.id,
        name: String(d.name || 'Green Member'),
        coinCents: 0,
        quizCorrectTotal: Number(d.quizCorrectTotal || 0),
        updatedAt: serverTimestamp(),
      });

      resetUsers += 1;
      wipedCoinsCents += curCoins;
      ops += 3;

      if (ops >= 300) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
    }

    if (ops > 0) await batch.commit();
    return { resetUsers, wipedCoinsCents };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'users/test_reset');
  }
}

export async function adminListReferrals(): Promise<ReferralRecord[]> {
  const db = requireDb();
  try {
    const [refSnap, usersSnap] = await Promise.all([
      getDocs(collection(db, 'referrals')),
      getDocs(collection(db, 'users')),
    ]);
    const userMap = new Map<string, DocumentData>();
    usersSnap.forEach((ds) => userMap.set(ds.id, ds.data()));

    return refSnap.docs
      .map((ds) => {
        const d = ds.data();
        const friendUid = String(d.friendUid || ds.id);
        const friendDoc = userMap.get(friendUid);
        const totalEarned = Number(friendDoc?.totalEarnedCents || 0);
        const coinCents = Number(friendDoc?.coinCents || 0);
        return {
          id: ds.id,
          friendUid,
          friendName: String(d.friendName || friendDoc?.name || 'সদস্য'),
          referrerUid: String(d.referrerUid || ''),
          codeUsed: String(d.codeUsed || ''),
          status: (d.status || 'pending') as ReferralRecord['status'],
          bonusCents: Number(d.bonusCents || REFERRAL_BONUS_CENTS),
          friendTotalEarnedCents: totalEarned,
          friendCoinBalance: centsToNum(coinCents),
          eligibleForApproval: totalEarned >= REFERRAL_THRESHOLD_CENTS,
          createdAt: tsToIso(d.createdAt),
          reviewedAt: tsToIsoNullable(d.reviewedAt),
        };
      })
      .sort((a, b) => Number(b.eligibleForApproval) - Number(a.eligibleForApproval) || b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'referrals');
  }
}

export async function adminReviewReferral(
  adminUid: string,
  friendUid: string,
  status: 'approved' | 'rejected'
): Promise<void> {
  const db = requireDb();
  const bdDay = bdDayNow();

  try {
    await runTransaction(db, async (tx) => {
      const refDocRef = doc(db, 'referrals', friendUid);
      const friendRef = doc(db, 'users', friendUid);
      const [refSnap, friendSnap] = await Promise.all([tx.get(refDocRef), tx.get(friendRef)]);
      if (!refSnap.exists()) throw new Error('রেফারেল রেকর্ড পাওয়া যায়নি।');
      const r = refSnap.data();
      if (r.status !== 'pending') throw new Error('এই রেফারেলটি ইতিমধ্যেই যাচাই করা হয়েছে।');

      if (status === 'approved') {
        const friendEarned = Number(friendSnap.data()?.totalEarnedCents || 0);
        if (friendEarned < REFERRAL_THRESHOLD_CENTS) {
          throw new Error('বন্ধুর মোট অর্জন এখনো ৫,০০০ কয়েনে পৌঁছায়নি।');
        }
        const referrerUid = String(r.referrerUid || '');
        const referrerRef = doc(db, 'users', referrerUid);
        const referrerSnap = await tx.get(referrerRef);
        if (!referrerSnap.exists()) throw new Error('রেফারকারীর অ্যাকাউন্ট পাওয়া যায়নি।');

        const ru = referrerSnap.data();
        const bonus = REFERRAL_BONUS_CENTS; // 500 coins
        const nextCoins = Number(ru.coinCents || 0) + bonus;
        const nextEarned = Number(ru.totalEarnedCents || 0) + bonus;
        const ledgerId = `ref_${friendUid}`;

        tx.update(referrerRef, {
          coinCents: nextCoins,
          totalEarnedCents: nextEarned,
          lastLedgerId: ledgerId,
          lastLedgerDeltaCents: bonus,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'users', referrerUid, 'ledger', ledgerId), {
          uid: referrerUid,
          entryType: 'referral_bonus',
          amountCents: bonus,
          balanceAfterCents: nextCoins,
          bdDay,
          isTest: false,
          refType: 'referral',
          refId: friendUid,
          note: `রেফারেল বোনাস (${String(r.friendName || 'বন্ধু')} ৫,০০০ কয়েন পূর্ণ করেছে)`,
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'leaderboard', referrerUid), {
          uid: referrerUid,
          name: String(ru.name || 'Green Member'),
          coinCents: nextCoins,
          quizCorrectTotal: Number(ru.quizCorrectTotal || 0),
          updatedAt: serverTimestamp(),
        });
      }

      tx.update(refDocRef, {
        status,
        reviewedBy: adminUid,
        reviewedAt: serverTimestamp(),
      });
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `referrals/${friendUid}`);
  }
}

export async function adminPreviewMonthlyShare(revenueBdt: number): Promise<MonthlySharePreview> {
  const revenuePaisa = Math.round(revenueBdt * 100);
  if (!Number.isFinite(revenuePaisa) || revenuePaisa < 100) {
    throw new Error('মাসিক আয় কমপক্ষে ৳১ লিখুন।');
  }
  const poolPaisa = Math.floor((revenuePaisa * 50) / 100);
  const carbonPoolPaisa = Math.floor((revenuePaisa * 30) / 100);
  const opsPoolPaisa = revenuePaisa - poolPaisa - carbonPoolPaisa;
  const users = await adminListUsers();
  const eligible = users.filter((u) => !u.isBanned && u.coinCents > 0);
  const totalCoinsSnapshotCents = eligible.reduce((sum, u) => sum + u.coinCents, 0);

  const rows: MonthlySharePreviewRow[] = eligible.map((u) => {
    const sharePaisa = totalCoinsSnapshotCents > 0 ? Math.floor((poolPaisa * u.coinCents) / totalCoinsSnapshotCents) : 0;
    return {
      uid: u.id,
      name: u.name,
      email: u.email,
      coinCents: u.coinCents,
      coinBalance: u.coinBalance,
      sharePaisa,
      shareBdt: centsToNum(sharePaisa),
    };
  });

  return {
    revenuePaisa,
    revenueBdt: centsToNum(revenuePaisa),
    poolPaisa,
    poolBdt: centsToNum(poolPaisa),
    carbonPoolPaisa,
    carbonPoolBdt: centsToNum(carbonPoolPaisa),
    opsPoolPaisa,
    opsPoolBdt: centsToNum(opsPoolPaisa),
    totalCoinsSnapshotCents,
    eligibleUserCount: eligible.length,
    rows,
  };
}

export async function adminListMonthlyShares(): Promise<MonthlyShareRecord[]> {
  const db = requireDb();
  try {
    const snap = await getDocs(collection(db, 'monthly_shares'));
    return snap.docs
      .map((ds) => {
        const d = ds.data();
        const revP = Number(d.revenuePaisa || 0);
        const sharePct = Number(d.sharePct || 50);
        const poolP = Number(d.poolPaisa ?? Math.floor((revP * sharePct) / 100));
        const carbonPct = Number(d.carbonSharePct ?? (sharePct === 50 ? 30 : 0));
        const carbonP = Number(d.carbonPoolPaisa ?? (sharePct === 50 ? Math.floor((revP * 30) / 100) : 0));
        const opsPct = Number(d.opsSharePct ?? (sharePct === 50 ? 20 : Math.max(0, 100 - sharePct)));
        const opsP = Number(d.opsPoolPaisa ?? Math.max(0, revP - poolP - carbonP));
        const distP = Number(d.distributedPaisa || 0);
        return {
          id: ds.id,
          monthKey: String(d.monthKey || ds.id),
          revenuePaisa: revP,
          revenueBdt: centsToNum(revP),
          sharePct,
          poolPaisa: poolP,
          poolBdt: centsToNum(poolP),
          carbonSharePct: carbonPct,
          carbonPoolPaisa: carbonP,
          carbonPoolBdt: centsToNum(carbonP),
          opsSharePct: opsPct,
          opsPoolPaisa: opsP,
          opsPoolBdt: centsToNum(opsP),
          distributedPaisa: distP,
          distributedBdt: centsToNum(distP),
          totalCoinsSnapshotCents: Number(d.totalCoinsSnapshotCents || 0),
          eligibleUserCount: Number(d.eligibleUserCount || 0),
          approvedBy: String(d.approvedBy || ''),
          approvedAt: tsToIso(d.approvedAt),
        };
      })
      .sort((a, b) => b.monthKey.localeCompare(a.monthKey));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'monthly_shares');
  }
}

export async function adminExecuteMonthlyShare(
  adminUid: string,
  monthKey: string,
  revenueBdt: number
): Promise<MonthlyShareRecord> {
  const db = requireDb();
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(monthKey)) {
    throw new Error('সঠিক মাসের ফরম্যাট লিখুন (যেমন 2026-12)।');
  }

  const shareRef = doc(db, 'monthly_shares', monthKey);
  const existing = await getDoc(shareRef);
  if (existing.exists()) {
    throw new Error(`${monthKey} মাসের ৫০/৩০/২০ ভাগ ইতিমধ্যেই অনুমোদিত হয়েছে। একই মাস দুবার ভাগ হবে না।`);
  }

  const preview = await adminPreviewMonthlyShare(revenueBdt);
  if (preview.eligibleUserCount === 0 || preview.totalCoinsSnapshotCents <= 0) {
    throw new Error('ভাগ করার মতো কয়েনসহ কোনো সক্রিয় ব্যবহারকারী নেই।');
  }

  const distributedPaisa = preview.rows.reduce((sum, r) => sum + r.sharePaisa, 0);

  try {
    // 1. Lock the month FIRST (immutable document — Rules block update/delete/duplicate)
    await setDoc(shareRef, {
      monthKey,
      revenuePaisa: preview.revenuePaisa,
      sharePct: 50,
      poolPaisa: preview.poolPaisa,
      carbonSharePct: 30,
      carbonPoolPaisa: preview.carbonPoolPaisa,
      opsSharePct: 20,
      opsPoolPaisa: preview.opsPoolPaisa,
      distributedPaisa,
      totalCoinsSnapshotCents: preview.totalCoinsSnapshotCents,
      eligibleUserCount: preview.eligibleUserCount,
      approvedBy: adminUid,
      approvedAt: serverTimestamp(),
    });

    // 2. Credit eligible users ONLY from the 50% user pool in BDT paisa with immutable bdt_ledger entry
    let batch = writeBatch(db);
    let ops = 0;

    for (const row of preview.rows) {
      if (row.sharePaisa <= 0) continue;
      const userSnap = await getDoc(doc(db, 'users', row.uid));
      if (!userSnap.exists()) continue;
      const curBdt = Number(userSnap.data().bdtPaisa || 0);
      const nextBdt = curBdt + row.sharePaisa;
      const bdtLedgerId = `share_${monthKey}`;

      batch.update(doc(db, 'users', row.uid), {
        bdtPaisa: nextBdt,
        updatedAt: serverTimestamp(),
      });
      batch.set(doc(db, 'users', row.uid, 'bdt_ledger', bdtLedgerId), {
        uid: row.uid,
        entryType: 'monthly_share',
        amountPaisa: row.sharePaisa,
        balanceAfterPaisa: nextBdt,
        refType: 'monthly_share',
        refId: monthKey,
        note: `${monthKey} মাসের ৫০% ইউজার আয় ভাগের অংশ`,
        createdAt: serverTimestamp(),
      });

      ops += 2;
      if (ops >= 300) {
        await batch.commit();
        batch = writeBatch(db);
        ops = 0;
      }
    }

    if (ops > 0) await batch.commit();

    return {
      id: monthKey,
      monthKey,
      revenuePaisa: preview.revenuePaisa,
      revenueBdt: preview.revenueBdt,
      sharePct: 50,
      poolPaisa: preview.poolPaisa,
      poolBdt: preview.poolBdt,
      carbonSharePct: 30,
      carbonPoolPaisa: preview.carbonPoolPaisa,
      carbonPoolBdt: preview.carbonPoolBdt,
      opsSharePct: 20,
      opsPoolPaisa: preview.opsPoolPaisa,
      opsPoolBdt: preview.opsPoolBdt,
      distributedPaisa,
      distributedBdt: centsToNum(distributedPaisa),
      totalCoinsSnapshotCents: preview.totalCoinsSnapshotCents,
      eligibleUserCount: preview.eligibleUserCount,
      approvedBy: adminUid,
      approvedAt: new Date().toISOString(),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `monthly_shares/${monthKey}`);
  }
}

export async function adminSaveSpecies(id: string | null, input: {
  name: string;
  emoji: string;
  description: string;
  plantCostCents: number;
  waterCostCents: number;
  requiredWaters: number;
  realGrowthHours: number;
  waterCooldownMinutes: number;
  imageUrl: string | null;
  isActive: boolean;
}): Promise<void> {
  const db = requireDb();
  const speciesId = id || generateId('sp');
  const cleanUrl = input.imageUrl ? safeHttpsUrl(input.imageUrl) : null;
  if (input.imageUrl && !cleanUrl) {
    throw new Error('শুধু https:// ছবির URL দিন।');
  }
  const payload: Record<string, unknown> = {
    name: input.name.trim().slice(0, 60),
    emoji: input.emoji.trim().slice(0, 8) || '🌱',
    description: input.description.trim().slice(0, 200),
    plantCostCents: Math.max(1, Math.round(input.plantCostCents)),
    waterCostCents: Math.max(1, Math.round(input.waterCostCents)),
    requiredWaters: Math.max(1, Math.round(input.requiredWaters)),
    realGrowthHours: Math.max(1, Math.round(input.realGrowthHours)),
    waterCooldownMinutes: Math.max(0, Math.round(input.waterCooldownMinutes)),
    isActive: Boolean(input.isActive),
  };
  if (cleanUrl) payload.imageUrl = cleanUrl;
  try {
    await setDoc(doc(db, 'tree_species', speciesId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tree_species/${speciesId}`);
  }
}

export async function adminListAllTrees(): Promise<AdminTreeItem[]> {
  const db = requireDb();
  try {
    const [settings, treeSnap, userSnap] = await Promise.all([
      loadAppSettingsRaw(),
      getDocs(collection(db, 'trees')),
      getDocs(collection(db, 'users')),
    ]);
    const userMap = new Map<string, { name: string; email: string }>();
    userSnap.forEach((ds) => {
      const d = ds.data();
      userMap.set(ds.id, { name: String(d.name || ''), email: String(d.email || '') });
    });
    const nowMs = Date.now();
    return treeSnap.docs
      .map((ds) => {
        const d = ds.data();
        const owner = userMap.get(String(d.userId || '')) || { name: String(d.userName || 'User'), email: '' };
        const base = mapTreeDoc(ds.id, d, settings.treeMaxBonusPerTreeCents, settings.treeDailyBonusLimitCents, nowMs);
        return {
          ...base,
          userId: String(d.userId || ''),
          userName: owner.name,
          userEmail: owner.email,
        };
      })
      .sort((a, b) => b.plantedAt.localeCompare(a.plantedAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'trees');
  }
}

export async function adminUpdateTree(treeId: string, patch: { isRealPlanted?: boolean; photoUrl?: string | null }): Promise<void> {
  const db = requireDb();
  const data: { isRealPlanted?: boolean; photoUrl?: string | null } = {};
  if (patch.isRealPlanted !== undefined) data.isRealPlanted = patch.isRealPlanted;
  if (patch.photoUrl !== undefined) {
    const clean = patch.photoUrl ? safeHttpsUrl(patch.photoUrl) : null;
    if (patch.photoUrl && !clean) throw new Error('শুধু https:// ছবির URL ব্যবহার করুন।');
    data.photoUrl = clean;
  }
  try {
    await updateDoc(doc(db, 'trees', treeId), data);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `trees/${treeId}`);
  }
}

export async function adminListRedemptions(): Promise<RedemptionItem[]> {
  const db = requireDb();
  try {
    const snap = await getDocs(collection(db, 'redemptions'));
    return snap.docs
      .map((ds) => {
        const d = ds.data();
        const amountPaisa = Number(d.amountPaisa || 0);
        return {
          id: ds.id,
          uid: String(d.uid || ''),
          userName: String(d.userName || ''),
          operator: String(d.operator || ''),
          mobileNumber: String(d.mobileNumber || ''),
          amountPaisa,
          amountBdt: centsToNum(amountPaisa),
          status: (d.status || 'pending') as RedemptionItem['status'],
          adminNote: d.adminNote ? String(d.adminNote) : null,
          createdAt: tsToIso(d.createdAt),
        };
      })
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'redemptions');
  }
}

export async function adminReviewRedemption(
  redemption: RedemptionItem,
  status: 'approved' | 'paid' | 'rejected',
  adminNote: string
): Promise<void> {
  const db = requireDb();
  try {
    await runTransaction(db, async (tx) => {
      const rRef = doc(db, 'redemptions', redemption.id);
      const rSnap = await tx.get(rRef);
      if (!rSnap.exists()) throw new Error('রিচার্জ রিকোয়েস্ট পাওয়া যায়নি।');
      const r = rSnap.data();
      if (!['pending', 'approved'].includes(String(r.status))) {
        throw new Error('এই রিকোয়েস্টটি ইতিমধ্যেই নিষ্পত্তি হয়েছে।');
      }

      tx.update(rRef, { status, adminNote, reviewedAt: serverTimestamp() });

      if (status === 'rejected') {
        const userRef = doc(db, 'users', redemption.uid);
        const uSnap = await tx.get(userRef);
        if (uSnap.exists()) {
          const curBdt = Number(uSnap.data().bdtPaisa || 0);
          const nextBdt = curBdt + redemption.amountPaisa;
          tx.update(userRef, { bdtPaisa: nextBdt, updatedAt: serverTimestamp() });
          tx.set(doc(db, 'users', redemption.uid, 'bdt_ledger', `refund_${redemption.id}`), {
            uid: redemption.uid,
            entryType: 'recharge_refund',
            amountPaisa: redemption.amountPaisa,
            balanceAfterPaisa: nextBdt,
            refType: 'redemption',
            refId: redemption.id,
            note: 'রিচার্জ বাতিলের রিফান্ড',
            createdAt: serverTimestamp(),
          });
        }
      }
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `redemptions/${redemption.id}`);
  }
}

export async function adminListQuiz(): Promise<AdminQuizQuestion[]> {
  const db = requireDb();
  try {
    const [qSnap, aSnap] = await Promise.all([
      getDocs(collection(db, 'quiz_questions')),
      getDocs(collection(db, 'quiz_answers')),
    ]);
    const ansMap = new Map<string, { correctIndex: number; explanation: string }>();
    aSnap.forEach((ds) => {
      const ad = ds.data();
      ansMap.set(ds.id, {
        correctIndex: Math.max(0, Math.min(3, Math.round(Number(ad.correctIndex ?? 0)))),
        explanation: String(ad.explanation || ''),
      });
    });

    return qSnap.docs
      .map((ds) => {
        const d = ds.data();
        const ans = ansMap.get(ds.id);
        return {
          id: ds.id,
          category: String(d.category || ''),
          question: String(d.question || ''),
          options: Array.isArray(d.options) ? d.options.map(String) : [],
          correctIndex: ans ? ans.correctIndex : Number(d.correctIndex ?? 0),
          explanation: ans ? ans.explanation : String(d.explanation || ''),
          isActive: d.isActive === true,
        };
      })
      .sort((a, b) => Number(a.isActive) - Number(b.isActive) || a.id.localeCompare(b.id));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quiz_questions');
  }
}

export async function adminAddQuiz(input: {
  category: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  isActive?: boolean;
}): Promise<string> {
  const db = requireDb();
  const id = generateId('q');
  const category = input.category.trim().slice(0, 60) || 'সাধারণ জ্ঞান';
  const question = input.question.trim().slice(0, 300);
  const options = input.options.map((o) => o.trim()).slice(0, 4);
  const correctIndex = Math.max(0, Math.min(3, Math.round(input.correctIndex)));
  const explanation = input.explanation.trim().slice(0, 300);
  const isActive = Boolean(input.isActive); // unapproved until admin explicitly approves

  try {
    const batch = writeBatch(db);
    batch.set(doc(db, 'quiz_questions', id), {
      category,
      question,
      options,
      isActive,
    });
    batch.set(doc(db, 'quiz_answers', id), {
      correctIndex,
      explanation,
    });
    await batch.commit();
    invalidateQuizCache();
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `quiz_questions/${id}`);
  }
}

export async function adminBulkImportQuizzes(
  items: ParsedQuizInput[],
  approveImmediately = false
): Promise<{ imported: number }> {
  const db = requireDb();
  if (items.length === 0) return { imported: 0 };

  const CHUNK_SIZE = 180; // 180 * 2 writes = 360 ops (safely under Firestore 500-op batch limit)
  try {
    for (let i = 0; i < items.length; i += CHUNK_SIZE) {
      const slice = items.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      slice.forEach((item, offset) => {
        const id = `q_${Date.now().toString(36)}_${(i + offset).toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
        batch.set(doc(db, 'quiz_questions', id), {
          category: item.category.trim().slice(0, 60) || 'সাধারণ জ্ঞান',
          question: item.question.trim().slice(0, 300),
          options: item.options.map((o) => o.trim()).slice(0, 4),
          isActive: Boolean(approveImmediately),
        });
        batch.set(doc(db, 'quiz_answers', id), {
          correctIndex: Math.max(0, Math.min(3, Math.round(item.correctIndex))),
          explanation: item.explanation.trim().slice(0, 300),
        });
      });
      await batch.commit();
    }
    invalidateQuizCache();
    return { imported: items.length };
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'quiz_questions/bulk_import');
  }
}

export async function adminSetQuizApproval(
  questions: AdminQuizQuestion[],
  isActive: boolean
): Promise<number> {
  const db = requireDb();
  if (questions.length === 0) return 0;

  const CHUNK_SIZE = 200; // 2 writes each (ensure quiz_answers doc is clean too)
  try {
    for (let i = 0; i < questions.length; i += CHUNK_SIZE) {
      const slice = questions.slice(i, i + CHUNK_SIZE);
      const batch = writeBatch(db);
      for (const q of slice) {
        batch.set(doc(db, 'quiz_questions', q.id), {
          category: q.category.trim().slice(0, 60) || 'সাধারণ জ্ঞান',
          question: q.question.trim().slice(0, 300),
          options: q.options.map((o) => o.trim()).slice(0, 4),
          isActive: Boolean(isActive),
        });
        batch.set(doc(db, 'quiz_answers', q.id), {
          correctIndex: Math.max(0, Math.min(3, Math.round(q.correctIndex))),
          explanation: q.explanation.trim().slice(0, 300),
        });
      }
      await batch.commit();
    }
    invalidateQuizCache();
    return questions.length;
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'quiz_questions/approval');
  }
}

export async function adminDeleteQuiz(id: string): Promise<void> {
  const db = requireDb();
  try {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'quiz_questions', id));
    batch.delete(doc(db, 'quiz_answers', id));
    await batch.commit();
    invalidateQuizCache();
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `quiz_questions/${id}`);
  }
}

// Explicit admin button: idempotently seed default species, quizzes, orgs, TV channels, settings
export async function adminSeedDefaults(): Promise<void> {
  const db = requireDb();
  const batch = writeBatch(db);

  batch.set(doc(db, 'app_config', 'settings'), {
    ...DEFAULT_SETTINGS,
    updatedAt: serverTimestamp(),
  }, { merge: true });

  const defaultSpecies = [
    { id: 'mango', name: 'আম গাছ', emoji: '🥭', plantCostCents: 200, waterCostCents: 25, requiredWaters: 4, realGrowthHours: 48, waterCooldownMinutes: 60, description: 'বাংলাদেশের জাতীয় ফলদ গাছ; সময় ও পানি পূরণে ২× রিটার্ন।', isActive: true },
    { id: 'neem', name: 'নিম গাছ', emoji: '🌳', plantCostCents: 150, waterCostCents: 20, requiredWaters: 3, realGrowthHours: 24, waterCooldownMinutes: 45, description: 'ঔষধি ও পরিবেশবান্ধব গাছ; দ্রুত বেড়ে ওঠে।', isActive: true },
    { id: 'banyan', name: 'বট গাছ', emoji: '🌴', plantCostCents: 300, waterCostCents: 30, requiredWaters: 6, realGrowthHours: 96, waterCooldownMinutes: 90, description: 'দীর্ঘস্থায়ী ছায়াদানকারী মহীরুহ; সর্বোচ্চ রিটার্ন।', isActive: true },
    { id: 'jackfruit', name: 'কাঁঠাল গাছ', emoji: '🌲', plantCostCents: 250, waterCostCents: 25, requiredWaters: 5, realGrowthHours: 72, waterCooldownMinutes: 60, description: 'বাংলাদেশের জাতীয় ফল; পুষ্টি ও সবুজের প্রতীক।', isActive: true },
  ];
  for (const s of defaultSpecies) {
    const { id, ...rest } = s;
    batch.set(doc(db, 'tree_species', id), rest, { merge: true });
  }

  const defaultQuizzes = [
    { id: 'q1', category: 'পরিবেশ ও প্রকৃতি', question: 'বাংলাদেশের জাতীয় গাছ কোনটি?', options: ['আম গাছ', 'বটগাছ', 'সুন্দরী গাছ', 'নারিকেল গাছ'], correctIndex: 0, explanation: 'বাংলাদেশের জাতীয় গাছ হলো আম গাছ (Mangifera indica)।', isActive: true },
    { id: 'q2', category: 'জলবায়ু ও বায়ুমণ্ডল', question: 'গাছ সালোকসংশ্লেষণের মাধ্যমে বাতাস থেকে কোন গ্যাস শোষণ করে?', options: ['অক্সিজেন', 'কার্বন ডাই অক্সাইড', 'নাইট্রোজেন', 'হাইড্রোজেন'], correctIndex: 1, explanation: 'গাছ সূর্যের আলোর সাহায্যে কার্বন ডাই অক্সাইড শোষণ করে এবং অক্সিজেন ত্যাগ করে।', isActive: true },
    { id: 'q3', category: 'বনাঞ্চল ও জীববৈচিত্র্য', question: 'বিশ্বের বৃহত্তম ম্যানগ্রোভ বন কোনটি?', options: ['আমাজন বন', 'সুন্দরবন', 'কঙ্গো রেইনফরেস্ট', 'টাইগা বন'], correctIndex: 1, explanation: 'সুন্দরবন বিশ্বের বৃহত্তম ম্যানগ্রোভ বন।', isActive: true },
    { id: 'q4', category: 'পুনর্ব্যবহার ও বর্জ্য', question: 'কোনটি প্রাকৃতিকভাবে পচনশীল বর্জ্য?', options: ['প্লাস্টিক বোতল', 'কাঁচের টুকরো', 'সবজির খোসা', 'অ্যালুমিনিয়াম ক্যান'], correctIndex: 2, explanation: 'সবজির খোসা ও জৈব বর্জ্য প্রাকৃতিকভাবে পচে মাটির উর্বরতা বাড়ায়।', isActive: true },
    { id: 'q5', category: 'নবায়নযোগ্য শক্তি', question: 'নিচের কোনটি নবায়নযোগ্য শক্তির উৎস?', options: ['কয়লা', 'প্রাকৃতিক গ্যাস', 'সৌর শক্তি', 'পেট্রোলিয়াম'], correctIndex: 2, explanation: 'সৌর শক্তি, বায়ু শক্তি ও জলবিদ্যুৎ নবায়নযোগ্য শক্তির উৎস।', isActive: true },
    { id: 'q6', category: 'পরিবেশ দিবস', question: 'বিশ্ব পরিবেশ দিবস কবে পালিত হয়?', options: ['৫ জুন', '২২ এপ্রিল', '২১ মার্চ', '১৬ সেপ্টেম্বর'], correctIndex: 0, explanation: 'প্রতি বছর ৫ জুন বিশ্ব পরিবেশ দিবস পালিত হয়।', isActive: true },
  ];
  for (const q of defaultQuizzes) {
    batch.set(doc(db, 'quiz_questions', q.id), {
      category: q.category,
      question: q.question,
      options: q.options,
      isActive: q.isActive,
    });
    batch.set(doc(db, 'quiz_answers', q.id), {
      correctIndex: q.correctIndex,
      explanation: q.explanation,
    });
  }
  invalidateQuizCache();

  const defaultOrgs = [
    { id: 'green-bangla', name: 'সবুজ বাংলা বনায়ন উদ্যোগ', category: 'বৃক্ষরোপণ', description: 'শহরের পার্ক ও রাস্তার ধারে দেশীয় চারা রোপণ কর্মসূচি।', totalReceivedPaisa: 0 },
    { id: 'mangrove-fund', name: 'উপকূলীয় ম্যানগ্রোভ তহবিল', category: 'উপকূল সুরক্ষা', description: 'উপকূলীয় সবুজ বেষ্টনী রক্ষা প্রকল্প।', totalReceivedPaisa: 0 },
    { id: 'school-trees', name: 'স্কুল বৃক্ষরোপণ প্রকল্প', category: 'শিক্ষা ও প্রকৃতি', description: 'বিদ্যালয় প্রাঙ্গণে সবুজ ক্যাম্পাস গড়ে তোলা।', totalReceivedPaisa: 0 },
  ];
  for (const o of defaultOrgs) {
    const { id, ...rest } = o;
    const snap = await getDoc(doc(db, 'donation_orgs', id));
    if (!snap.exists()) batch.set(doc(db, 'donation_orgs', id), rest);
  }

  const defaultTv = [
    { id: 'nature-world', title: 'Nature World', category: 'প্রকৃতি', emoji: '🌿', youtubeEmbedUrl: null, isLive: true },
    { id: 'earth-stories', title: 'Earth Stories', category: 'ডকুমেন্টারি', emoji: '🌎', youtubeEmbedUrl: null, isLive: false },
    { id: 'eco-learning', title: 'Eco Learning', category: 'শিক্ষা', emoji: '📚', youtubeEmbedUrl: null, isLive: false },
  ];
  for (const tv of defaultTv) {
    const { id, ...rest } = tv;
    batch.set(doc(db, 'tv_channels', id), rest, { merge: true });
  }

  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, 'seed_defaults');
  }
}

// ===== WALKINGHUB (Daily totals only — zero GPS route/location persistence) =====

function mapWalkingProfileDoc(uid: string, d: DocumentData): WalkingProfile {
  return {
    uid: String(d.uid || uid),
    userName: String(d.userName || 'Green Member'),
    userEmail: String(d.userEmail || ''),
    totalSteps: Math.round(Number(d.totalSteps || 0)),
    claimedMilestones: Math.round(Number(d.claimedMilestones || 0)),
    todayBdDay: Math.round(Number(d.todayBdDay || 0)),
    todaySteps: Math.round(Number(d.todaySteps || 0)),
    todayDistanceMeters: Math.round(Number(d.todayDistanceMeters || 0)),
    todayFlaggedCount: Math.round(Number(d.todayFlaggedCount || 0)),
    maxSpeedKmh: Math.round(Number(d.maxSpeedKmh || 0) * 10) / 10,
    isSuspicious: Boolean(d.isSuspicious),
    isBlocked: Boolean(d.isBlocked),
    lastSyncedAt: tsToIso(d.lastSyncedAt),
    updatedAt: tsToIso(d.updatedAt),
  };
}

export async function loadWalkingData(uid: string): Promise<{
  profile: WalkingProfile | null;
  dailyHistory: WalkingDailyRecord[];
  bdDay: number;
  dateStr: string;
}> {
  const db = requireDb();
  const bdDay = bdDayNow();
  const dateStr = bdDateString(bdDay);

  try {
    const [profSnap, dailySnap] = await Promise.all([
      getDoc(doc(db, 'walking_users', uid)),
      getDocs(query(collection(db, 'walking_users', uid, 'daily'), orderBy('bdDay', 'desc'), limit(14))),
    ]);

    const profile = profSnap.exists() ? mapWalkingProfileDoc(uid, profSnap.data()) : null;
    const dailyHistory: WalkingDailyRecord[] = dailySnap.docs.map((ds) => {
      const d = ds.data();
      return {
        id: ds.id,
        bdDay: Math.round(Number(d.bdDay || 0)),
        dateStr: String(d.dateStr || ''),
        steps: Math.round(Number(d.steps || 0)),
        distanceMeters: Math.round(Number(d.distanceMeters || 0)),
        flaggedCount: Math.round(Number(d.flaggedCount || 0)),
        maxSpeedKmh: Math.round(Number(d.maxSpeedKmh || 0) * 10) / 10,
        updatedAt: tsToIso(d.updatedAt),
      };
    });

    return { profile, dailyHistory, bdDay, dateStr };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `walking_users/${uid}`);
  }
}

export async function syncWalkingSteps(
  fbUser: FirebaseUser,
  input: {
    deltaSteps: number;
    deltaDistanceMeters: number;
    deltaFlaggedCount: number;
    peakSpeedKmh: number;
  }
): Promise<WalkingProfile> {
  const db = requireDb();
  const uid = fbUser.uid;
  const bdDay = bdDayNow();
  const dateStr = bdDateString(bdDay);
  const deltaSteps = Math.max(0, Math.round(Number(input.deltaSteps || 0)));
  const deltaDist = Math.max(0, Math.round(Number(input.deltaDistanceMeters || 0)));
  const deltaFlags = Math.max(0, Math.round(Number(input.deltaFlaggedCount || 0)));
  const peakSpeed = Math.min(250, Math.max(0, Math.round(Number(input.peakSpeedKmh || 0) * 10) / 10));

  try {
    return await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const walkRef = doc(db, 'walking_users', uid);
      const dailyRef = doc(db, 'walking_users', uid, 'daily', String(bdDay));

      const [userSnap, walkSnap, dailySnap] = await Promise.all([
        tx.get(userRef),
        tx.get(walkRef),
        tx.get(dailyRef),
      ]);

      if (!userSnap.exists()) throw new Error('ব্যবহারকারীর প্রোফাইল পাওয়া যায়নি।');
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const existing = walkSnap.exists() ? walkSnap.data() : null;
      if (existing?.isBlocked) {
        throw new Error('আপনার Walkinghub অ্যাকাউন্টটি অ্যাডমিন ব্লক করেছেন।');
      }

      const prevBdDay = existing ? Math.round(Number(existing.todayBdDay || 0)) : 0;
      const isSameDay = prevBdDay === bdDay;
      const prevTodaySteps = isSameDay ? Math.round(Number(existing?.todaySteps || 0)) : 0;
      const prevTodayDist = isSameDay ? Math.round(Number(existing?.todayDistanceMeters || 0)) : 0;
      const prevTodayFlags = isSameDay ? Math.round(Number(existing?.todayFlaggedCount || 0)) : 0;
      const prevMaxSpeed = isSameDay ? Number(existing?.maxSpeedKmh || 0) : 0;
      const prevTotalSteps = existing ? Math.round(Number(existing.totalSteps || 0)) : 0;
      const claimedMilestones = existing ? Math.round(Number(existing.claimedMilestones || 0)) : 0;

      const nextTodaySteps = Math.min(WALKING_DAILY_STEP_LIMIT, prevTodaySteps + deltaSteps);
      const acceptedStepDelta = nextTodaySteps - prevTodaySteps;
      const nextTodayDist = Math.min(12000, prevTodayDist + (acceptedStepDelta > 0 ? Math.min(deltaDist, Math.ceil(acceptedStepDelta * 0.75) + 5) : 0));
      const nextTodayFlags = prevTodayFlags + deltaFlags;
      const nextMaxSpeed = Math.min(250, Math.max(prevMaxSpeed, peakSpeed));
      const nextTotalSteps = prevTotalSteps + acceptedStepDelta;
      const isSuspicious = Boolean(existing?.isSuspicious) || nextTodayFlags >= 5 || nextMaxSpeed >= 12;

      const userName = String(u.name || fbUser.displayName || 'Green Member').trim().slice(0, 80) || 'Green Member';
      const userEmail = String(u.email || fbUser.email || '').trim().slice(0, 160);

      tx.set(walkRef, {
        uid,
        userName,
        userEmail,
        totalSteps: nextTotalSteps,
        claimedMilestones,
        todayBdDay: bdDay,
        todaySteps: nextTodaySteps,
        todayDistanceMeters: nextTodayDist,
        todayFlaggedCount: nextTodayFlags,
        maxSpeedKmh: nextMaxSpeed,
        isSuspicious,
        isBlocked: false,
        lastSyncedAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      const dailyPrevSteps = dailySnap.exists() ? Math.round(Number(dailySnap.data().steps || 0)) : 0;
      tx.set(dailyRef, {
        uid,
        bdDay,
        dateStr,
        steps: Math.max(dailyPrevSteps, nextTodaySteps),
        distanceMeters: nextTodayDist,
        flaggedCount: nextTodayFlags,
        maxSpeedKmh: nextMaxSpeed,
        updatedAt: serverTimestamp(),
      });

      return {
        uid,
        userName,
        userEmail,
        totalSteps: nextTotalSteps,
        claimedMilestones,
        todayBdDay: bdDay,
        todaySteps: nextTodaySteps,
        todayDistanceMeters: nextTodayDist,
        todayFlaggedCount: nextTodayFlags,
        maxSpeedKmh: nextMaxSpeed,
        isSuspicious,
        isBlocked: false,
        lastSyncedAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `walking_users/${uid}`);
  }
}

export async function claimWalkingMilestone(
  fbUser: FirebaseUser
): Promise<{ milestone: number; reward: number; totalSteps: number; claimedMilestones: number }> {
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();

  try {
    return await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const walkRef = doc(db, 'walking_users', uid);

      const [userSnap, walkSnap] = await Promise.all([tx.get(userRef), tx.get(walkRef)]);
      if (!userSnap.exists()) throw new Error('ব্যবহারকারীর প্রোফাইল পাওয়া যায়নি।');
      if (!walkSnap.exists()) throw new Error('এখনো কোনো স্টেপ জমা হয়নি।');

      const u = userSnap.data();
      const w = walkSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');
      if (w.isBlocked) throw new Error('আপনার Walkinghub অ্যাকাউন্টটি অ্যাডমিন ব্লক করেছেন।');

      const totalSteps = Math.round(Number(w.totalSteps || 0));
      const claimed = Math.round(Number(w.claimedMilestones || 0));
      const nextMilestone = claimed + 1;
      const neededSteps = nextMilestone * WALKING_MILESTONE_STEPS;

      if (totalSteps < neededSteps) {
        throw new Error(`পরবর্তী ৫০ কয়েনের জন্য আরও ${(neededSteps - totalSteps).toLocaleString('bn-BD')} স্টেপ প্রয়োজন।`);
      }

      const ledgerId = `walk_m${nextMilestone}`;
      const rewardCents = WALKING_MILESTONE_REWARD_CENTS;
      const nextCoinCents = Math.round(Number(u.coinCents || 0)) + rewardCents;
      const nextTotalEarned = Math.round(Number(u.totalEarnedCents || 0)) + rewardCents;
      const quizCorrectTotal = Math.round(Number(u.quizCorrectTotal || 0));
      const safeName = String(u.name || 'Green Member').trim().slice(0, 80) || 'Green Member';

      tx.update(walkRef, {
        claimedMilestones: nextMilestone,
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        coinCents: nextCoinCents,
        totalEarnedCents: nextTotalEarned,
        lastLedgerId: ledgerId,
        lastLedgerDeltaCents: rewardCents,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'users', uid, 'ledger', ledgerId), {
        uid,
        entryType: 'walking_reward',
        amountCents: rewardCents,
        balanceAfterCents: nextCoinCents,
        bdDay,
        isTest: Boolean(settings.testAdsEnabled),
        refType: 'walking',
        refId: `m${nextMilestone}`,
        note: `Walkinghub মাইলস্টোন #${nextMilestone} (${(neededSteps).toLocaleString('bn-BD')} স্টেপ • ৫০ কয়েন)`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: safeName,
        coinCents: nextCoinCents,
        quizCorrectTotal,
        updatedAt: serverTimestamp(),
      });

      return {
        milestone: nextMilestone,
        reward: centsToNum(rewardCents),
        totalSteps,
        claimedMilestones: nextMilestone,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `walking_users/${uid}`);
  }
}

export async function adminListWalkingUsers(): Promise<WalkingProfile[]> {
  const db = requireDb();
  try {
    const snap = await getDocs(query(collection(db, 'walking_users'), limit(200)));
    return snap.docs
      .map((ds) => mapWalkingProfileDoc(ds.id, ds.data()))
      .sort((a, b) => {
        if (a.isSuspicious !== b.isSuspicious) return a.isSuspicious ? -1 : 1;
        if (a.todayFlaggedCount !== b.todayFlaggedCount) return b.todayFlaggedCount - a.todayFlaggedCount;
        return b.totalSteps - a.totalSteps;
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'walking_users');
  }
}

export async function adminToggleWalkingBlock(
  uid: string,
  isBlocked: boolean,
  clearSuspicious = false
): Promise<void> {
  const db = requireDb();
  try {
    let isSuspicious = false;
    if (!clearSuspicious) {
      const snap = await getDoc(doc(db, 'walking_users', uid));
      isSuspicious = snap.exists() ? Boolean(snap.data().isSuspicious) : false;
    }
    await updateDoc(doc(db, 'walking_users', uid), {
      isBlocked,
      isSuspicious,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `walking_users/${uid}`);
  }
}

// ===== TREE PLANTATION PROJECTS & REAL-TREE PROOF METADATA (uses existing admin-only collection; zero rules change) =====
export async function loadTreeHubMeta(): Promise<{
  projects: PlantationProject[];
  proofs: Record<string, RealTreeProof>;
}> {
  const db = requireDb();
  try {
    const snap = await getDocs(collection(db, 'tv_channels'));
    const projects: PlantationProject[] = [];
    const proofs: Record<string, RealTreeProof> = {};

    snap.forEach((ds) => {
      const d = ds.data();
      if (d.docType === 'tree_project' || ds.id.startsWith('tp_proj_')) {
        projects.push({
          id: ds.id,
          title: String(d.title || ''),
          region: String(d.region || ''),
          countryCode: String(d.countryCode || 'BD'),
          speciesId: String(d.speciesId || ''),
          speciesName: String(d.speciesName || ''),
          description: String(d.description || ''),
          imageUrl: safeHttpsUrl(d.imageUrl),
          lat: Number.isFinite(Number(d.lat)) ? Number(d.lat) : 23.8103,
          lng: Number.isFinite(Number(d.lng)) ? Number(d.lng) : 90.4125,
          isActive: d.isActive !== false,
        });
      } else if (d.docType === 'tree_real_proof' || ds.id.startsWith('tp_proof_')) {
        const treeId = String(d.treeId || ds.id.replace(/^tp_proof_/, ''));
        if (treeId) {
          proofs[treeId] = {
            treeId,
            realPlantedDate: typeof d.realPlantedDate === 'string' && d.realPlantedDate ? d.realPlantedDate : null,
            photoUrl: safeHttpsUrl(d.photoUrl),
          };
        }
      }
    });

    projects.sort((a, b) => a.title.localeCompare(b.title));
    return { projects, proofs };
  } catch {
    return { projects: [], proofs: {} };
  }
}

export async function adminSaveTreeProject(
  id: string | null,
  input: {
    title: string;
    region: string;
    countryCode: string;
    speciesId: string;
    speciesName: string;
    description: string;
    imageUrl: string | null;
    lat: number;
    lng: number;
    isActive: boolean;
  }
): Promise<string> {
  const db = requireDb();
  const title = input.title.trim().slice(0, 80);
  const region = input.region.trim().slice(0, 60);
  if (!title || !region) throw new Error('প্রকল্পের নাম ও এলাকা লিখুন।');
  const imageUrl = input.imageUrl ? safeHttpsUrl(input.imageUrl) : null;
  if (input.imageUrl && !imageUrl) throw new Error('শুধু https:// ছবির URL ব্যবহার করুন।');
  const lat = Number(input.lat);
  const lng = Number(input.lng);
  if (!Number.isFinite(lat) || lat < -90 || lat > 90 || !Number.isFinite(lng) || lng < -180 || lng > 180) {
    throw new Error('সঠিক অক্ষাংশ ও দ্রাঘিমাংশ দিন।');
  }
  const projectId = id && id.startsWith('tp_proj_') ? id : `tp_proj_${generateId('p')}`;
  try {
    await setDoc(doc(db, 'tv_channels', projectId), {
      docType: 'tree_project',
      title,
      region,
      countryCode: (input.countryCode || 'BD').trim().toUpperCase().slice(0, 4),
      speciesId: input.speciesId.trim().slice(0, 80),
      speciesName: input.speciesName.trim().slice(0, 60),
      description: input.description.trim().slice(0, 240),
      imageUrl,
      lat: Math.round(lat * 10000) / 10000,
      lng: Math.round(lng * 10000) / 10000,
      isActive: Boolean(input.isActive),
      updatedAt: serverTimestamp(),
    });
    return projectId;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tv_channels/${projectId}`);
  }
}

export async function adminDeleteTreeProject(projectId: string): Promise<void> {
  const db = requireDb();
  if (!projectId.startsWith('tp_proj_')) throw new Error('অবৈধ প্রকল্প আইডি।');
  try {
    await deleteDoc(doc(db, 'tv_channels', projectId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `tv_channels/${projectId}`);
  }
}

export async function adminSaveRealTreeProof(
  treeId: string,
  input: { realPlantedDate: string | null; photoUrl: string | null }
): Promise<void> {
  const db = requireDb();
  const cleanPhoto = input.photoUrl ? safeHttpsUrl(input.photoUrl) : null;
  if (input.photoUrl && !cleanPhoto) throw new Error('শুধু https:// ছবির URL ব্যবহার করুন।');
  const cleanDate = input.realPlantedDate && /^\d{4}-\d{2}-\d{2}$/.test(input.realPlantedDate.trim())
    ? input.realPlantedDate.trim()
    : null;
  const proofDocId = `tp_proof_${treeId}`;
  try {
    await setDoc(doc(db, 'tv_channels', proofDocId), {
      docType: 'tree_real_proof',
      treeId,
      realPlantedDate: cleanDate,
      photoUrl: cleanPhoto,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tv_channels/${proofDocId}`);
  }
}

// ===== XP WALLET & XP-TO-COIN CONVERSIONS (1,000 XP/day cap; 100,000 XP = 500 coins) =====
function mapXpWalletDoc(uid: string, d: DocumentData): XpWallet {
  const today = bdDayNow();
  const storedDay = Number(d.todayBdDay || 0);
  return {
    uid,
    userName: String(d.userName || 'Green Member'),
    userEmail: String(d.userEmail || ''),
    availableXp: Math.max(0, Math.round(Number(d.availableXp || 0))),
    totalEarnedXp: Math.max(0, Math.round(Number(d.totalEarnedXp || 0))),
    totalConvertedXp: Math.max(0, Math.round(Number(d.totalConvertedXp || 0))),
    pendingXp: Math.max(0, Math.round(Number(d.pendingXp || 0))),
    todayBdDay: storedDay,
    todayEarnedXp: storedDay === today ? Math.max(0, Math.round(Number(d.todayEarnedXp || 0))) : 0,
    updatedAt: tsToIso(d.updatedAt),
  };
}

function mapXpConversionDoc(id: string, d: DocumentData): XpConversionRequest {
  const coinCents = Math.max(0, Math.round(Number(d.coinCents || 0)));
  return {
    id,
    uid: String(d.uid || ''),
    userName: String(d.userName || 'Green Member'),
    userEmail: String(d.userEmail || ''),
    xpAmount: Math.max(0, Math.round(Number(d.xpAmount || 0))),
    coinCents,
    coins: centsToNum(coinCents),
    status: (d.status === 'approved' || d.status === 'rejected' ? d.status : 'pending'),
    adminNote: String(d.adminNote || ''),
    ledgerId: typeof d.ledgerId === 'string' && d.ledgerId ? d.ledgerId : null,
    createdAt: tsToIso(d.createdAt),
    reviewedAt: d.reviewedAt ? tsToIso(d.reviewedAt) : null,
  };
}

export async function loadXpWalletAndHistory(uid: string): Promise<{
  wallet: XpWallet;
  requests: XpConversionRequest[];
}> {
  const db = requireDb();
  const today = bdDayNow();
  const emptyWallet: XpWallet = {
    uid,
    userName: '',
    userEmail: '',
    availableXp: 0,
    totalEarnedXp: 0,
    totalConvertedXp: 0,
    pendingXp: 0,
    todayBdDay: today,
    todayEarnedXp: 0,
    updatedAt: new Date().toISOString(),
  };
  try {
    const [wSnap, reqSnap] = await Promise.all([
      getDoc(doc(db, 'xp_wallets', uid)),
      getDocs(query(collection(db, 'xp_conversions'), where('uid', '==', uid))),
    ]);
    const wallet = wSnap.exists() ? mapXpWalletDoc(uid, wSnap.data()) : emptyWallet;
    const requests = reqSnap.docs
      .map((ds) => mapXpConversionDoc(ds.id, ds.data()))
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    return { wallet, requests };
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `xp_wallets/${uid}`);
  }
}

export async function earnXpInWallet(
  fbUser: FirebaseUser,
  rawDeltaXp: number,
  userName: string,
  userEmail: string
): Promise<{ addedXp: number; capped: boolean; todayEarnedXp: number; availableXp: number }> {
  const db = requireDb();
  const requested = Math.max(0, Math.round(rawDeltaXp));
  if (requested <= 0) {
    return { addedXp: 0, capped: false, todayEarnedXp: 0, availableXp: 0 };
  }
  const uid = fbUser.uid;
  const bdDay = bdDayNow();
  const safeName = (userName || fbUser.displayName || 'Green Member').trim().slice(0, 80) || 'Green Member';
  const safeEmail = (userEmail || fbUser.email || '').trim().slice(0, 160);

  try {
    return await runTransaction(db, async (tx) => {
      const ref = doc(db, 'xp_wallets', uid);
      const snap = await tx.get(ref);
      if (!snap.exists()) {
        const addedXp = Math.min(requested, XP_DAILY_EARN_LIMIT);
        tx.set(ref, {
          uid,
          userName: safeName,
          userEmail: safeEmail,
          availableXp: addedXp,
          totalEarnedXp: addedXp,
          totalConvertedXp: 0,
          pendingXp: 0,
          todayBdDay: bdDay,
          todayEarnedXp: addedXp,
          updatedAt: serverTimestamp(),
        });
        return {
          addedXp,
          capped: addedXp < requested,
          todayEarnedXp: addedXp,
          availableXp: addedXp,
        };
      }

      const d = snap.data();
      const prevDay = Number(d.todayBdDay || 0);
      const prevTodayEarned = prevDay === bdDay ? Math.max(0, Math.round(Number(d.todayEarnedXp || 0))) : 0;
      const remaining = Math.max(0, XP_DAILY_EARN_LIMIT - prevTodayEarned);
      const addedXp = Math.min(requested, remaining);
      const prevAvail = Math.max(0, Math.round(Number(d.availableXp || 0)));
      const prevTotal = Math.max(0, Math.round(Number(d.totalEarnedXp || 0)));

      if (addedXp <= 0) {
        return {
          addedXp: 0,
          capped: true,
          todayEarnedXp: prevTodayEarned,
          availableXp: prevAvail,
        };
      }

      const nextToday = prevTodayEarned + addedXp;
      const nextAvail = prevAvail + addedXp;
      const nextTotal = prevTotal + addedXp;

      tx.update(ref, {
        userName: safeName,
        userEmail: safeEmail,
        availableXp: nextAvail,
        totalEarnedXp: nextTotal,
        todayBdDay: bdDay,
        todayEarnedXp: nextToday,
        updatedAt: serverTimestamp(),
      });

      return {
        addedXp,
        capped: addedXp < requested,
        todayEarnedXp: nextToday,
        availableXp: nextAvail,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `xp_wallets/${uid}`);
  }
}

export async function requestXpConversion(
  fbUser: FirebaseUser,
  userName: string,
  userEmail: string
): Promise<{ reqId: string; xpAmount: number; coins: number; remainingXp: number }> {
  const db = requireDb();
  const uid = fbUser.uid;
  if (!fbUser.emailVerified) {
    throw new Error('কনভার্ট করতে আগে আপনার ইমেইল ভেরিফাই করুন।');
  }
  const safeName = (userName || fbUser.displayName || 'Green Member').trim().slice(0, 80) || 'Green Member';
  const safeEmail = (userEmail || fbUser.email || '').trim().slice(0, 160);
  const reqId = generateId('xpc');

  try {
    return await runTransaction(db, async (tx) => {
      const walletRef = doc(db, 'xp_wallets', uid);
      const wSnap = await tx.get(walletRef);
      if (!wSnap.exists()) {
        throw new Error(`কনভার্ট করতে কমপক্ষে ${XP_CONVERT_STEP.toLocaleString('bn-BD')} XP প্রয়োজন।`);
      }
      const w = wSnap.data();
      const avail = Math.max(0, Math.round(Number(w.availableXp || 0)));
      const steps = Math.floor(avail / XP_CONVERT_STEP);
      if (steps < 1) {
        throw new Error(`কমপক্ষে ${XP_CONVERT_STEP.toLocaleString('bn-BD')} XP হলে তবেই কনভার্ট করতে পারবেন।`);
      }
      const xpAmount = steps * XP_CONVERT_STEP;
      const coinCents = steps * XP_CONVERT_REWARD_CENTS;
      const prevPending = Math.max(0, Math.round(Number(w.pendingXp || 0)));
      const remainingXp = avail - xpAmount;

      tx.update(walletRef, {
        availableXp: remainingXp,
        pendingXp: prevPending + xpAmount,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'xp_conversions', reqId), {
        uid,
        userName: safeName,
        userEmail: safeEmail,
        xpAmount,
        coinCents,
        status: 'pending',
        adminNote: '',
        ledgerId: null,
        createdAt: serverTimestamp(),
        reviewedAt: null,
      });

      return {
        reqId,
        xpAmount,
        coins: centsToNum(coinCents),
        remainingXp,
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `xp_conversions/${reqId}`);
  }
}

export async function adminListXpConversions(): Promise<XpConversionRequest[]> {
  const db = requireDb();
  try {
    const snap = await getDocs(collection(db, 'xp_conversions'));
    return snap.docs
      .map((ds) => mapXpConversionDoc(ds.id, ds.data()))
      .sort((a, b) => {
        if (a.status !== b.status) {
          if (a.status === 'pending') return -1;
          if (b.status === 'pending') return 1;
        }
        return b.createdAt.localeCompare(a.createdAt);
      });
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'xp_conversions');
  }
}

export async function adminReviewXpConversion(
  reqId: string,
  decision: 'approved' | 'rejected',
  adminNote = ''
): Promise<{ coinCents: number; xpAmount: number }> {
  const db = requireDb();
  const cleanNote = adminNote.trim().slice(0, 200);
  const bdDay = bdDayNow();

  try {
    return await runTransaction(db, async (tx) => {
      const reqRef = doc(db, 'xp_conversions', reqId);
      const reqSnap = await tx.get(reqRef);
      if (!reqSnap.exists()) throw new Error('অনুরোধটি পাওয়া যায়নি।');
      const r = reqSnap.data();
      if (r.status !== 'pending') {
        throw new Error('এই অনুরোধটি আগেই প্রক্রিয়া করা হয়েছে।');
      }

      const uid = String(r.uid || '');
      const xpAmount = Math.max(0, Math.round(Number(r.xpAmount || 0)));
      const coinCents = Math.max(0, Math.round(Number(r.coinCents || 0)));

      const walletRef = doc(db, 'xp_wallets', uid);
      const wSnap = await tx.get(walletRef);
      if (!wSnap.exists()) throw new Error('ইউজারের XP ওয়ালেট পাওয়া যায়নি।');
      const w = wSnap.data();
      const prevPending = Math.max(0, Math.round(Number(w.pendingXp || 0)));
      const prevAvail = Math.max(0, Math.round(Number(w.availableXp || 0)));
      const prevConverted = Math.max(0, Math.round(Number(w.totalConvertedXp || 0)));
      const nextPending = Math.max(0, prevPending - xpAmount);

      if (decision === 'rejected') {
        tx.update(walletRef, {
          pendingXp: nextPending,
          availableXp: prevAvail + xpAmount,
          updatedAt: serverTimestamp(),
        });
        tx.update(reqRef, {
          status: 'rejected',
          adminNote: cleanNote || 'অনুরোধ বাতিল করা হয়েছে; XP ফেরত দেওয়া হলো।',
          ledgerId: null,
          reviewedAt: serverTimestamp(),
        });
        return { coinCents: 0, xpAmount };
      }

      // Approved: atomically settle XP wallet, credit user coin balance, write immutable coin ledger, sync leaderboard
      const userRef = doc(db, 'users', uid);
      const uSnap = await tx.get(userRef);
      if (!uSnap.exists()) throw new Error('ইউজারের প্রোফাইল পাওয়া যায়নি।');
      const u = uSnap.data();
      const prevCoin = Math.round(Number(u.coinCents || 0));
      const prevEarned = Math.round(Number(u.totalEarnedCents || 0));
      const nextCoin = prevCoin + coinCents;
      const nextEarned = prevEarned + coinCents;
      const ledgerId = `xpconv_${reqId}`;

      tx.update(walletRef, {
        pendingXp: nextPending,
        totalConvertedXp: prevConverted + xpAmount,
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        coinCents: nextCoin,
        totalEarnedCents: nextEarned,
        lastLedgerId: ledgerId,
        lastLedgerDeltaCents: coinCents,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'users', uid, 'ledger', ledgerId), {
        uid,
        entryType: 'xp_convert',
        amountCents: coinCents,
        balanceAfterCents: nextCoin,
        bdDay,
        isTest: false,
        refType: 'xp_conversion',
        refId: reqId,
        note: `XP কনভার্ট অনুমোদিত (${xpAmount.toLocaleString('en-US')} XP → ${centsToNum(coinCents)} কয়েন)`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: String(u.name || r.userName || 'Green Member').trim().slice(0, 80) || 'Green Member',
        coinCents: nextCoin,
        quizCorrectTotal: Math.max(0, Math.round(Number(u.quizCorrectTotal || 0))),
        updatedAt: serverTimestamp(),
      });

      tx.update(reqRef, {
        status: 'approved',
        adminNote: cleanNote || 'অনুমোদিত',
        ledgerId,
        reviewedAt: serverTimestamp(),
      });

      return { coinCents, xpAmount };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `xp_conversions/${reqId}`);
  }
}

// ===== LIVE TV WATCH REWARD (1 coin per 20 real minutes; server request.time verified; max 72/day) =====
function mapTvWatchSessionDoc(uid: string, d: DocumentData): TvWatchSession {
  const today = bdDayNow();
  const storedDay = Number(d.todayBdDay || 0);
  const startedMs = d.sessionStartedAt instanceof Timestamp
    ? d.sessionStartedAt.toMillis()
    : Date.parse(tsToIso(d.sessionStartedAt)) || Date.now();
  const lastClaimMs = d.lastClaimedAt instanceof Timestamp
    ? d.lastClaimedAt.toMillis()
    : d.lastClaimedAt
      ? Date.parse(tsToIso(d.lastClaimedAt)) || null
      : null;
  const updatedMs = d.updatedAt instanceof Timestamp
    ? d.updatedAt.toMillis()
    : Date.parse(tsToIso(d.updatedAt)) || Date.now();

  return {
    uid,
    channelId: String(d.channelId || 'tv_default'),
    sessionStartedAtMs: startedMs,
    lastClaimedAtMs: lastClaimMs,
    claimedCount: Math.max(0, Math.round(Number(d.claimedCount || 0))),
    todayBdDay: storedDay,
    todayClaimedCount: storedDay === today ? Math.max(0, Math.round(Number(d.todayClaimedCount || 0))) : 0,
    updatedAtMs: updatedMs,
  };
}

function safeTvChannelId(channelId: string): string {
  const cleaned = channelId.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  return cleaned || 'tv_live';
}

export class TvWatchRulesMissingError extends Error {
  constructor() {
    super('লাইভ টিভি কয়েন টাইমার চালু করতে Firebase Console (greencity-b0670) → Firestore Database → Rules-এ আপডেট করা firestore.rules ফাইলটি পেস্ট করে Publish করুন।');
    this.name = 'TvWatchRulesMissingError';
  }
}

function isPermissionDeniedError(err: unknown): boolean {
  const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : '';
  return code === 'permission-denied';
}

export async function loadTvWatchSession(uid: string): Promise<TvWatchSession | null> {
  const db = requireDb();
  try {
    const snap = await getDoc(doc(db, 'tv_watch_sessions', uid));
    if (!snap.exists()) return null;
    return mapTvWatchSessionDoc(uid, snap.data());
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      throw new TvWatchRulesMissingError();
    }
    handleFirestoreError(err, OperationType.GET, `tv_watch_sessions/${uid}`);
  }
}

export async function ensureTvWatchSession(
  fbUser: FirebaseUser,
  channelId: string
): Promise<TvWatchSession> {
  const db = requireDb();
  const uid = fbUser.uid;
  const safeCh = safeTvChannelId(channelId);
  const bdDay = bdDayNow();

  try {
    return await runTransaction(db, async (tx) => {
      const ref = doc(db, 'tv_watch_sessions', uid);
      const snap = await tx.get(ref);
      if (snap.exists()) {
        // Keep active session intact so switching channels or refreshing never loses progress
        return mapTvWatchSessionDoc(uid, snap.data());
      }
      tx.set(ref, {
        uid,
        channelId: safeCh,
        sessionStartedAt: serverTimestamp(),
        lastClaimedAt: null,
        claimedCount: 0,
        todayBdDay: bdDay,
        todayClaimedCount: 0,
        updatedAt: serverTimestamp(),
      });
      const nowMs = Date.now();
      return {
        uid,
        channelId: safeCh,
        sessionStartedAtMs: nowMs,
        lastClaimedAtMs: null,
        claimedCount: 0,
        todayBdDay: bdDay,
        todayClaimedCount: 0,
        updatedAtMs: nowMs,
      };
    });
  } catch (err) {
    if (isPermissionDeniedError(err)) {
      throw new TvWatchRulesMissingError();
    }
    handleFirestoreError(err, OperationType.WRITE, `tv_watch_sessions/${uid}`);
  }
}

export async function claimTvWatchReward(
  fbUser: FirebaseUser,
  channelId: string
): Promise<{ coinCents: number; session: TvWatchSession }> {
  const db = requireDb();
  const uid = fbUser.uid;
  if (!fbUser.emailVerified) {
    throw new Error('কয়েন সংগ্রহ করতে আগে আপনার ইমেইল ভেরিফাই করুন।');
  }
  const settings = await loadAppSettingsRaw();
  const safeCh = safeTvChannelId(channelId);
  const bdDay = bdDayNow();

  try {
    return await runTransaction(db, async (tx) => {
      const sessionRef = doc(db, 'tv_watch_sessions', uid);
      const userRef = doc(db, 'users', uid);
      const [sessionSnap, userSnap] = await Promise.all([tx.get(sessionRef), tx.get(userRef)]);

      if (!userSnap.exists()) throw new Error('প্রোফাইল পাওয়া যায়নি।');
      if (!sessionSnap.exists()) throw new Error('আগে লাইভ টিভি সেশন শুরু করুন।');

      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const s = sessionSnap.data();
      const startedMs = s.sessionStartedAt instanceof Timestamp
        ? s.sessionStartedAt.toMillis()
        : Date.parse(tsToIso(s.sessionStartedAt)) || Date.now();
      const elapsedSec = Math.floor((Date.now() - startedMs) / 1000);
      if (elapsedSec < TV_WATCH_INTERVAL_SECONDS) {
        const remainSec = TV_WATCH_INTERVAL_SECONDS - Math.max(0, elapsedSec);
        const mins = Math.floor(remainSec / 60);
        const secs = remainSec % 60;
        throw new Error(`আরও ${mins} মিনিট ${secs} সেকেন্ড অপেক্ষা করুন।`);
      }

      const prevDay = Number(s.todayBdDay || 0);
      const prevTodayClaimed = prevDay === bdDay ? Math.max(0, Math.round(Number(s.todayClaimedCount || 0))) : 0;
      if (prevTodayClaimed >= TV_WATCH_DAILY_CLAIM_LIMIT) {
        throw new Error(`আজকের সর্বোচ্চ ${TV_WATCH_DAILY_CLAIM_LIMIT} কয়েন সংগ্রহ সম্পন্ন হয়েছে।`);
      }

      const nextClaimedCount = Math.max(0, Math.round(Number(s.claimedCount || 0))) + 1;
      const nextTodayClaimed = prevTodayClaimed + 1;
      const rewardCents = TV_WATCH_REWARD_CENTS; // strictly 100 cents = 1 coin
      const ledgerId = `tv_w${nextClaimedCount}`;
      const refId = `w${nextClaimedCount}`;

      const nextCoinCents = Math.round(Number(u.coinCents || 0)) + rewardCents;
      const nextTotalEarned = Math.round(Number(u.totalEarnedCents || 0)) + rewardCents;
      const safeName = String(u.name || 'Green Member').trim().slice(0, 80) || 'Green Member';

      tx.update(sessionRef, {
        uid,
        channelId: safeCh,
        sessionStartedAt: serverTimestamp(),
        lastClaimedAt: serverTimestamp(),
        claimedCount: nextClaimedCount,
        todayBdDay: bdDay,
        todayClaimedCount: nextTodayClaimed,
        updatedAt: serverTimestamp(),
      });

      tx.update(userRef, {
        coinCents: nextCoinCents,
        totalEarnedCents: nextTotalEarned,
        lastLedgerId: ledgerId,
        lastLedgerDeltaCents: rewardCents,
        updatedAt: serverTimestamp(),
      });

      tx.set(doc(db, 'users', uid, 'ledger', ledgerId), {
        uid,
        entryType: 'tv_watch_reward',
        amountCents: rewardCents,
        balanceAfterCents: nextCoinCents,
        bdDay,
        isTest: Boolean(settings.testAdsEnabled),
        refType: 'tv_watch',
        refId,
        note: `লাইভ টিভি ২০ মিনিট দেখার পুরস্কার (#${nextClaimedCount} — ১ কয়েন)`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: safeName,
        coinCents: nextCoinCents,
        quizCorrectTotal: Math.max(0, Math.round(Number(u.quizCorrectTotal || 0))),
        updatedAt: serverTimestamp(),
      });

      const nowMs = Date.now();
      return {
        coinCents: rewardCents,
        session: {
          uid,
          channelId: safeCh,
          sessionStartedAtMs: nowMs,
          lastClaimedAtMs: nowMs,
          claimedCount: nextClaimedCount,
          todayBdDay: bdDay,
          todayClaimedCount: nextTodayClaimed,
          updatedAtMs: nowMs,
        },
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `tv_watch_sessions/${uid}`);
  }
}

export type DiagnosticFieldStatus = 'ok' | 'missing' | 'invalid';

export interface DiagnosticFieldResult {
  key: string;
  labelBn: string;
  expectedTypeBn: string;
  firestoreConsoleType: string;
  status: DiagnosticFieldStatus;
  actualTypeBn: string;
  valuePreview: string;
  defaultDisplay: string;
  immutableByRules: boolean;
  reasonBn?: string;
}

export interface CheckinLedgerCheck {
  ledgerId: string;
  bdDay: number;
  labelBn: string;
  exists: boolean | null;
  error?: string;
}

export interface CheckinDiagnosticsReport {
  checkedAtIso: string;
  projectId: string;
  authDomain: string;
  databaseId: string;
  uid: string;
  authEmail: string;
  authEmailVerified: boolean;
  tokenEmailVerified: boolean;
  tokenEmail: string;
  tokenIsAdmin: boolean;
  tokenError?: string;
  userDocExists: boolean | null;
  userDocReadError?: string;
  fields: DiagnosticFieldResult[];
  missingKeys: string[];
  missingRepairableKeys: string[];
  missingLockedKeys: string[];
  invalidKeys: string[];
  isBanned: boolean;
  lastCheckinDay: number | null;
  ledgerChecks: CheckinLedgerCheck[];
  deviceNowIso: string;
  deviceBdDay: number;
  deviceBdDate: string;
  serverNowIso: string | null;
  serverBdDay: number | null;
  serverBdDate: string | null;
  serverTimeSource: string | null;
  serverDayMatchesDevice: boolean | null;
  clockDiffMinutes: number | null;
  serverTimeError?: string;
}

export interface RepairUserProfileResult {
  ok: boolean;
  updatedKeys: string[];
  skippedLockedKeys: string[];
  remainingInvalidKeys: string[];
  errorCode?: string;
  errorMessage?: string;
  messageBn: string;
}

export interface UsersDocWriteProbeResult {
  ok: boolean;
  errorCode?: string;
  errorMessage?: string;
  messageBn: string;
}

const IMMUTABLE_USER_RULE_KEYS = new Set(['uid', 'email', 'referralCode', 'createdAt']);

function formatFieldValuePreview(val: unknown): string {
  if (val === undefined) return '— (নেই)';
  if (val === null) return 'null';
  if (val instanceof Timestamp) return val.toDate().toISOString();
  if (typeof val === 'string') return val === '' ? '"" (খালি স্ট্রিং)' : `"${val}"`;
  if (typeof val === 'boolean' || typeof val === 'number') return String(val);
  try {
    return JSON.stringify(val);
  } catch {
    return String(val);
  }
}

function describeActualTypeBn(val: unknown): string {
  if (val === undefined) return 'অনুপস্থিত';
  if (val === null) return 'null';
  if (val instanceof Timestamp) return 'timestamp';
  if (Array.isArray(val)) return 'array';
  if (typeof val === 'number') return Number.isInteger(val) ? 'int (পূর্ণসংখ্যা)' : 'float (দশমিক)';
  return typeof val;
}

function buildUserFieldChecks(u: DocumentData, fbUser: FirebaseUser): DiagnosticFieldResult[] {
  const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
  const safeNameDefault = (fbUser.displayName || fbUser.email?.split('@')[0] || 'Green Member').trim().slice(0, 80) || 'Green Member';
  const refDefault = generateReferralCode(fbUser.uid);

  const specs: Array<{
    key: string;
    labelBn: string;
    expectedTypeBn: string;
    firestoreConsoleType: string;
    defaultDisplay: string;
    check: (v: unknown) => string | null;
  }> = [
    {
      key: 'uid',
      labelBn: 'uid',
      expectedTypeBn: 'string (<= ১২৮ অক্ষর)',
      firestoreConsoleType: 'string',
      defaultDisplay: fbUser.uid,
      check: (v) => (typeof v === 'string' && v.length <= 128 ? null : 'string হতে হবে (<= ১২৮ অক্ষর)'),
    },
    {
      key: 'email',
      labelBn: 'email',
      expectedTypeBn: 'string (<= ১৬০ অক্ষর)',
      firestoreConsoleType: 'string',
      defaultDisplay: fbUser.email || '',
      check: (v) => (typeof v === 'string' && v.length <= 160 ? null : 'string হতে হবে (<= ১৬০ অক্ষর)'),
    },
    {
      key: 'name',
      labelBn: 'name',
      expectedTypeBn: 'string (১–৮০ অক্ষর)',
      firestoreConsoleType: 'string',
      defaultDisplay: safeNameDefault,
      check: (v) => (typeof v === 'string' && v.length >= 1 && v.length <= 80 ? null : 'string হতে হবে (১–৮০ অক্ষর)'),
    },
    {
      key: 'referralCode',
      labelBn: 'referralCode',
      expectedTypeBn: 'string (A–Z, 0–9; ৬–১৬ অক্ষর)',
      firestoreConsoleType: 'string',
      defaultDisplay: refDefault,
      check: (v) => (typeof v === 'string' && /^[A-Z0-9]{6,16}$/.test(v) ? null : 'শুধু বড় হাতের অক্ষর ও সংখ্যা (৬–১৬ অক্ষর)'),
    },
    {
      key: 'coinCents',
      labelBn: 'coinCents',
      expectedTypeBn: 'int (>= ০)',
      firestoreConsoleType: 'number (integer)',
      defaultDisplay: '0',
      check: (v) => (isInt(v) && v >= 0 ? null : 'অঋণাত্মক পূর্ণসংখ্যা (int) হতে হবে'),
    },
    {
      key: 'totalEarnedCents',
      labelBn: 'totalEarnedCents',
      expectedTypeBn: 'int (>= ০)',
      firestoreConsoleType: 'number (integer)',
      defaultDisplay: '0',
      check: (v) => (isInt(v) && v >= 0 ? null : 'অঋণাত্মক পূর্ণসংখ্যা (int) হতে হবে'),
    },
    {
      key: 'bdtPaisa',
      labelBn: 'bdtPaisa',
      expectedTypeBn: 'int (>= ০)',
      firestoreConsoleType: 'number (integer)',
      defaultDisplay: '0',
      check: (v) => (isInt(v) && v >= 0 ? null : 'অঋণাত্মক পূর্ণসংখ্যা (int) হতে হবে'),
    },
    {
      key: 'checkinStreak',
      labelBn: 'checkinStreak',
      expectedTypeBn: 'int (>= ০)',
      firestoreConsoleType: 'number (integer)',
      defaultDisplay: '0',
      check: (v) => (isInt(v) && v >= 0 ? null : 'অঋণাত্মক পূর্ণসংখ্যা (int) হতে হবে'),
    },
    {
      key: 'lastCheckinDay',
      labelBn: 'lastCheckinDay',
      expectedTypeBn: 'int (>= ০)',
      firestoreConsoleType: 'number (integer)',
      defaultDisplay: '0',
      check: (v) => (isInt(v) && v >= 0 ? null : 'অঋণাত্মক পূর্ণসংখ্যা (int) হতে হবে'),
    },
    {
      key: 'lastCheckinDate',
      labelBn: 'lastCheckinDate',
      expectedTypeBn: 'string (<= ১০ অক্ষর)',
      firestoreConsoleType: 'string',
      defaultDisplay: '"" (খালি স্ট্রিং)',
      check: (v) => (typeof v === 'string' && v.length <= 10 ? null : 'string হতে হবে (<= ১০ অক্ষর)'),
    },
    {
      key: 'scratchIndex',
      labelBn: 'scratchIndex',
      expectedTypeBn: 'int (০–৯)',
      firestoreConsoleType: 'number (integer)',
      defaultDisplay: '0',
      check: (v) => (isInt(v) && v >= 0 && v <= 9 ? null : 'পূর্ণসংখ্যা ০ থেকে ৯-এর মধ্যে হতে হবে'),
    },
    {
      key: 'lastScratchDay',
      labelBn: 'lastScratchDay',
      expectedTypeBn: 'int (>= ০)',
      firestoreConsoleType: 'number (integer)',
      defaultDisplay: '0',
      check: (v) => (isInt(v) && v >= 0 ? null : 'অঋণাত্মক পূর্ণসংখ্যা (int) হতে হবে'),
    },
    {
      key: 'lastScratchDate',
      labelBn: 'lastScratchDate',
      expectedTypeBn: 'string (<= ১০ অক্ষর)',
      firestoreConsoleType: 'string',
      defaultDisplay: '"" (খালি স্ট্রিং)',
      check: (v) => (typeof v === 'string' && v.length <= 10 ? null : 'string হতে হবে (<= ১০ অক্ষর)'),
    },
    {
      key: 'quizCorrectTotal',
      labelBn: 'quizCorrectTotal',
      expectedTypeBn: 'int (>= ০)',
      firestoreConsoleType: 'number (integer)',
      defaultDisplay: '0',
      check: (v) => (isInt(v) && v >= 0 ? null : 'অঋণাত্মক পূর্ণসংখ্যা (int) হতে হবে'),
    },
    {
      key: 'lastLedgerId',
      labelBn: 'lastLedgerId',
      expectedTypeBn: 'string (<= ১২৮ অক্ষর)',
      firestoreConsoleType: 'string',
      defaultDisplay: '"" (খালি স্ট্রিং)',
      check: (v) => (typeof v === 'string' && v.length <= 128 ? null : 'string হতে হবে (<= ১২৮ অক্ষর)'),
    },
    {
      key: 'lastLedgerDeltaCents',
      labelBn: 'lastLedgerDeltaCents',
      expectedTypeBn: 'int',
      firestoreConsoleType: 'number (integer)',
      defaultDisplay: '0',
      check: (v) => (isInt(v) ? null : 'পূর্ণসংখ্যা (int) হতে হবে'),
    },
    {
      key: 'isBanned',
      labelBn: 'isBanned',
      expectedTypeBn: 'boolean',
      firestoreConsoleType: 'boolean',
      defaultDisplay: 'false',
      check: (v) => (typeof v === 'boolean' ? null : 'boolean (true/false) হতে হবে'),
    },
    {
      key: 'createdAt',
      labelBn: 'createdAt',
      expectedTypeBn: 'timestamp',
      firestoreConsoleType: 'timestamp',
      defaultDisplay: 'বর্তমান সময় (timestamp)',
      check: (v) => (v instanceof Timestamp ? null : 'Firestore timestamp হতে হবে'),
    },
    {
      key: 'avatarUrl',
      labelBn: 'avatarUrl (ঐচ্ছিক)',
      expectedTypeBn: 'অনুপস্থিত, null, বা https:// URL (৮–৫০০ অক্ষর)',
      firestoreConsoleType: 'string / null (বা ফিল্ডটি মুছে দিন)',
      defaultDisplay: 'ফিল্ডটি মুছে দিন বা null',
      check: (v) => (isRuleSafeHttpsUrl(v) ? null : 'খালি স্ট্রিং বা অ-https লিংক থাকলে isValidUserShape ফেল করে'),
    },
    {
      key: 'referredByUid',
      labelBn: 'referredByUid (ঐচ্ছিক)',
      expectedTypeBn: 'অনুপস্থিত, null, বা বৈধ UID (a-z, A-Z, 0-9, _, -)',
      firestoreConsoleType: 'string / null (বা ফিল্ডটি মুছে দিন)',
      defaultDisplay: 'ফিল্ডটি মুছে দিন বা null',
      check: (v) => (v === null || isRuleValidId(v) ? null : 'খালি স্ট্রিং বা অবৈধ অক্ষর থাকলে isValidUserShape ফেল করে'),
    },
  ];

  const OPTIONAL_KEYS = new Set(['avatarUrl', 'referredByUid']);

  return specs.map((spec) => {
    const present = Object.prototype.hasOwnProperty.call(u, spec.key);
    const val = present ? u[spec.key] : undefined;
    const immutableByRules = IMMUTABLE_USER_RULE_KEYS.has(spec.key);
    if (!present) {
      if (OPTIONAL_KEYS.has(spec.key)) {
        return {
          key: spec.key,
          labelBn: spec.labelBn,
          expectedTypeBn: spec.expectedTypeBn,
          firestoreConsoleType: spec.firestoreConsoleType,
          status: 'ok' as const,
          actualTypeBn: 'অনুপস্থিত (অনুমোদিত)',
          valuePreview: '— (নেই, ঐচ্ছিক)',
          defaultDisplay: spec.defaultDisplay,
          immutableByRules: false,
        };
      }
      return {
        key: spec.key,
        labelBn: spec.labelBn,
        expectedTypeBn: spec.expectedTypeBn,
        firestoreConsoleType: spec.firestoreConsoleType,
        status: 'missing' as const,
        actualTypeBn: 'অনুপস্থিত',
        valuePreview: '— (নেই)',
        defaultDisplay: spec.defaultDisplay,
        immutableByRules,
        reasonBn: immutableByRules
          ? 'ফিল্ডটি নেই এবং Rules-এ অপরিবর্তনীয় (Console থেকে যোগ করতে হবে)'
          : 'ফিল্ডটি ডকুমেন্টে নেই',
      };
    }
    const reason = spec.check(val);
    return {
      key: spec.key,
      labelBn: spec.labelBn,
      expectedTypeBn: spec.expectedTypeBn,
      firestoreConsoleType: spec.firestoreConsoleType,
      status: reason ? ('invalid' as const) : ('ok' as const),
      actualTypeBn: describeActualTypeBn(val),
      valuePreview: formatFieldValuePreview(val),
      defaultDisplay: spec.defaultDisplay,
      immutableByRules,
      reasonBn: reason || undefined,
    };
  });
}

async function fetchServerNowMs(): Promise<{ ms: number | null; source: string | null; error?: string }> {
  try {
    const res = await fetch('/api/server-time', { cache: 'no-store' });
    if (res.ok) {
      const data = (await res.json()) as { serverNowMs?: unknown };
      if (typeof data.serverNowMs === 'number' && Number.isFinite(data.serverNowMs)) {
        return { ms: data.serverNowMs, source: '/api/server-time' };
      }
    }
  } catch {
    // fallback to HTTP Date header below
  }
  try {
    const res = await fetch(`${window.location.origin}/`, { method: 'HEAD', cache: 'no-store' });
    const dateHdr = res.headers.get('date');
    if (dateHdr) {
      const parsed = Date.parse(dateHdr);
      if (Number.isFinite(parsed)) {
        return { ms: parsed, source: 'HTTP Date হেডার' };
      }
    }
    return { ms: null, source: null, error: 'সার্ভারের Date হেডার পাওয়া যায়নি' };
  } catch (err) {
    return {
      ms: null,
      source: null,
      error: err instanceof Error ? err.message : 'সার্ভার সময় পড়া যায়নি',
    };
  }
}

export async function inspectCheckinDiagnostics(fbUser: FirebaseUser): Promise<CheckinDiagnosticsReport> {
  const clientInfo = getFirebaseClientInfo();
  const db = requireDb();
  const uid = fbUser.uid;
  const deviceNowMs = Date.now();
  const deviceBdDay = bdDayNow(deviceNowMs);

  let tokenEmailVerified = false;
  let tokenEmail = '';
  let tokenError: string | undefined;
  try {
    await fbUser.reload();
    const tokenRes = await fbUser.getIdTokenResult(true);
    tokenEmailVerified = tokenRes.claims.email_verified === true;
    tokenEmail = String(tokenRes.claims.email || '');
  } catch (err) {
    tokenError = err instanceof Error ? err.message : 'টোকেন রিফ্রেশ ব্যর্থ';
  }

  const serverTime = await fetchServerNowMs();
  const serverBdDay = serverTime.ms !== null ? bdDayNow(serverTime.ms) : null;
  const clockDiffMinutes = serverTime.ms !== null ? Math.round((deviceNowMs - serverTime.ms) / 60000) : null;

  let userDocExists: boolean | null = null;
  let userDocReadError: string | undefined;
  let fields: DiagnosticFieldResult[] = [];
  let isBanned = false;
  let lastCheckinDay: number | null = null;

  try {
    const snap = await getDoc(doc(db, 'users', uid));
    userDocExists = snap.exists();
    if (snap.exists()) {
      const data = snap.data();
      fields = buildUserFieldChecks(data, fbUser);
      isBanned = Boolean(data.isBanned);
      lastCheckinDay = typeof data.lastCheckinDay === 'number' ? data.lastCheckinDay : null;
    } else {
      fields = buildUserFieldChecks({}, fbUser);
    }
  } catch (err) {
    userDocReadError = err instanceof Error ? err.message : String(err);
  }

  const missingKeys = fields.filter((f) => f.status === 'missing').map((f) => f.key);
  const missingRepairableKeys = fields
    .filter((f) => f.status === 'missing' && !f.immutableByRules)
    .map((f) => f.key);
  const missingLockedKeys = fields
    .filter((f) => f.status === 'missing' && f.immutableByRules)
    .map((f) => f.key);
  const invalidKeys = fields.filter((f) => f.status === 'invalid').map((f) => f.key);

  const daysToCheck: Array<{ bdDay: number; labelBn: string }> = [
    { bdDay: deviceBdDay, labelBn: 'ফোনের আজকের দিন' },
  ];
  if (serverBdDay !== null && serverBdDay !== deviceBdDay) {
    daysToCheck.push({ bdDay: serverBdDay, labelBn: 'সার্ভারের আজকের দিন' });
  }

  const ledgerChecks: CheckinLedgerCheck[] = [];
  for (const item of daysToCheck) {
    const ledgerId = `checkin_${item.bdDay}`;
    try {
      const lSnap = await getDoc(doc(db, 'users', uid, 'ledger', ledgerId));
      ledgerChecks.push({
        ledgerId,
        bdDay: item.bdDay,
        labelBn: item.labelBn,
        exists: lSnap.exists(),
      });
    } catch (err) {
      ledgerChecks.push({
        ledgerId,
        bdDay: item.bdDay,
        labelBn: item.labelBn,
        exists: null,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }

  return {
    checkedAtIso: new Date(deviceNowMs).toISOString(),
    projectId: clientInfo.projectId,
    authDomain: clientInfo.authDomain,
    databaseId: clientInfo.databaseId,
    uid,
    authEmail: fbUser.email || '',
    authEmailVerified: Boolean(fbUser.emailVerified),
    tokenEmailVerified,
    tokenEmail,
    tokenIsAdmin: tokenEmailVerified && tokenEmail.toLowerCase() === ADMIN_EMAIL.toLowerCase(),
    tokenError,
    userDocExists,
    userDocReadError,
    fields,
    missingKeys,
    missingRepairableKeys,
    missingLockedKeys,
    invalidKeys,
    isBanned,
    lastCheckinDay,
    ledgerChecks,
    deviceNowIso: new Date(deviceNowMs).toISOString(),
    deviceBdDay,
    deviceBdDate: bdDateString(deviceBdDay),
    serverNowIso: serverTime.ms !== null ? new Date(serverTime.ms).toISOString() : null,
    serverBdDay,
    serverBdDate: serverBdDay !== null ? bdDateString(serverBdDay) : null,
    serverTimeSource: serverTime.source,
    serverDayMatchesDevice: serverBdDay !== null ? serverBdDay === deviceBdDay : null,
    clockDiffMinutes,
    serverTimeError: serverTime.error,
  };
}

export async function repairMissingUserFields(fbUser: FirebaseUser): Promise<RepairUserProfileResult> {
  const db = requireDb();
  const uid = fbUser.uid;
  const userRef = doc(db, 'users', uid);

  let snap;
  try {
    snap = await getDoc(userRef);
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : undefined;
    return {
      ok: false,
      updatedKeys: [],
      skippedLockedKeys: [],
      remainingInvalidKeys: [],
      errorCode: code,
      errorMessage: err instanceof Error ? err.message : String(err),
      messageBn: 'users/{uid} ডকুমেন্টটি পড়া যায়নি।',
    };
  }

  if (!snap.exists()) {
    return {
      ok: false,
      updatedKeys: [],
      skippedLockedKeys: Array.from(IMMUTABLE_USER_RULE_KEYS),
      remainingInvalidKeys: [],
      messageBn: `users/${uid} ডকুমেন্টটি ডাটাবেসে নেই। পেজ রিলোড করে আবার সাইন ইন করুন বা Firebase Console-এ ডকুমেন্টটি তৈরি করুন।`,
    };
  }

  const data = snap.data();
  const checks = buildUserFieldChecks(data, fbUser);
  const missingLockedKeys = checks.filter((f) => f.status === 'missing' && f.immutableByRules).map((f) => f.key);
  const remainingInvalidKeys = checks.filter((f) => f.status === 'invalid').map((f) => f.key);

  const defaults: Record<string, unknown> = {
    name: (fbUser.displayName || fbUser.email?.split('@')[0] || 'Green Member').trim().slice(0, 80) || 'Green Member',
    coinCents: 0,
    totalEarnedCents: 0,
    bdtPaisa: 0,
    checkinStreak: 0,
    lastCheckinDay: 0,
    lastCheckinDate: '',
    scratchIndex: 0,
    lastScratchDay: 0,
    lastScratchDate: '',
    quizCorrectTotal: 0,
    lastLedgerId: '',
    lastLedgerDeltaCents: 0,
    isBanned: false,
  };

  const patch: DocumentData = {};
  const updatedKeys: string[] = [];

  for (const field of checks) {
    if (field.status === 'missing' && !field.immutableByRules && Object.prototype.hasOwnProperty.call(defaults, field.key)) {
      patch[field.key] = defaults[field.key];
      updatedKeys.push(field.key);
    }
  }

  if (updatedKeys.length === 0) {
    return {
      ok: false,
      updatedKeys: [],
      skippedLockedKeys: missingLockedKeys,
      remainingInvalidKeys,
      messageBn:
        missingLockedKeys.length > 0 || remainingInvalidKeys.length > 0
          ? 'অ্যাপ থেকে যোগ করার মতো কোনো সাধারণ অনুপস্থিত ফিল্ড নেই; অপরিবর্তনীয় বা ভুল টাইপের ফিল্ডগুলো Firebase Console থেকে ঠিক করতে হবে।'
          : 'সব ফিল্ডই আগে থেকে সঠিক আছে; মেরামতের কিছু নেই।',
    };
  }

  if (missingLockedKeys.length > 0) {
    return {
      ok: false,
      updatedKeys: [],
      skippedLockedKeys: missingLockedKeys,
      remainingInvalidKeys,
      messageBn: `Rules অনুযায়ী অপরিবর্তনীয় ফিল্ড (${missingLockedKeys.join(', ')}) অনুপস্থিত থাকায় অ্যাপ থেকে আপডেট অনুমোদিত হবে না। আগে Firebase Console-এ এই ফিল্ডগুলো যোগ করুন।`,
    };
  }

  patch.updatedAt = serverTimestamp();

  try {
    await updateDoc(userRef, patch);
    return {
      ok: true,
      updatedKeys,
      skippedLockedKeys: [],
      remainingInvalidKeys,
      messageBn: `অনুপস্থিত ${updatedKeys.length}টি ফিল্ডে ডিফল্ট মান বসানো হয়েছে (${updatedKeys.join(', ')})। আগের কোনো মান বদলানো হয়নি।`,
    };
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : undefined;
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      updatedKeys: [],
      skippedLockedKeys: missingLockedKeys,
      remainingInvalidKeys,
      errorCode: code,
      errorMessage: msg,
      messageBn: `প্রোফাইল মেরামত ব্যর্থ (${code || 'error'}): firestore.rules এই আপডেটটি আটকিয়ে দিয়েছে। নিচের Console নির্দেশনা অনুসরণ করুন।`,
    };
  }
}

export async function probeUsersDocWrite(fbUser: FirebaseUser): Promise<UsersDocWriteProbeResult> {
  const db = requireDb();
  const uid = fbUser.uid;
  try {
    await updateDoc(doc(db, 'users', uid), { updatedAt: serverTimestamp() });
    return {
      ok: true,
      messageBn:
        'users/{uid} ডকুমেন্টে একক আপডেট সফল হয়েছে! এর অর্থ isValidUserShape, অপরিবর্তনীয় ফিল্ড (uid, email, referralCode, createdAt) এবং isAdmin() সব ঠিক আছে। তাই লগইন বোনাস ও কুইজের permission-denied সমস্যাটি users/{uid} ডকের নয় — এটি ledger/checkin_{day} বা quiz_attempts ডকুমেন্টের Published Rules (যেমন bdDayNow(), string(bdDayNow()), getAfter(), অথবা quiz_questions.isActive) যাচাইয়ে আটকাচ্ছে।',
    };
  } catch (err) {
    const code = typeof err === 'object' && err !== null && 'code' in err ? String((err as { code?: unknown }).code) : undefined;
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      errorCode: code,
      errorMessage: msg,
      messageBn: `users/{uid} একক আপডেট ব্যর্থ হয়েছে (${code || 'error'})! এর অর্থ সমস্যাটি ledger বা quiz_attempts-এ নয় — সরাসরি users/${uid} ডকুমেন্টের কোনো ফিল্ড (যেমন avatarUrl, referredByUid, createdAt, referralCode) অথবা Console-এ Published Rules-এর users/{uid} আপডেট শর্তে আটকাচ্ছে।`,
    };
  }
}
