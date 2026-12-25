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
  getFirestoreDb,
  handleFirestoreError,
  isFirebaseClientConfigured,
  OperationType,
  type FirebaseUser,
} from './firebase';
import { computeTreeState } from './treeMath';
import {
  REFERRAL_BONUS_CENTS,
  REFERRAL_THRESHOLD_CENTS,
  SCRATCH_CYCLE_CENTS,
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
  type QuizQuestion,
  type RedemptionItem,
  type ReferralRecord,
  type TreeBonusLimits,
  type TreeItem,
  type TreeSpecies,
  type TvChannel,
  type UserProfile,
  type WalletData,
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

export async function claimDailyCheckin(fbUser: FirebaseUser): Promise<{ reward: number; streak: number }> {
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();
  const todayStr = bdDateString(bdDay);
  const ledgerId = `checkin_${bdDay}`;

  try {
    return await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('ব্যবহারকারীর প্রোফাইল পাওয়া যায়নি।');
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const lastDay = Number(u.lastCheckinDay || 0);
      if (lastDay >= bdDay) {
        throw new Error('আজকের চেক-ইন ইতিমধ্যেই সম্পন্ন হয়েছে। কাল আসুন।');
      }

      const delta = 25; // strictly 0.25 coin enforced by Firestore Rules
      const nextCoinCents = Number(u.coinCents || 0) + delta;
      const nextTotalEarned = Number(u.totalEarnedCents || 0) + delta;
      const nextStreak = lastDay === bdDay - 1 ? Number(u.checkinStreak || 0) + 1 : 1;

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

      tx.set(doc(db, 'users', uid, 'ledger', ledgerId), {
        uid,
        entryType: 'checkin',
        amountCents: delta,
        balanceAfterCents: nextCoinCents,
        bdDay,
        isTest: settings.testAdsEnabled,
        refType: 'checkin',
        refId: todayStr,
        note: 'ডেইলি চেক-ইন পুরস্কার (০.২৫ কয়েন)',
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: String(u.name || 'Green Member'),
        coinCents: nextCoinCents,
        quizCorrectTotal: Number(u.quizCorrectTotal || 0),
        updatedAt: serverTimestamp(),
      });

      return { reward: centsToNum(delta), streak: nextStreak };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ledger/${ledgerId}`);
  }
}

export async function claimDailyScratch(
  fbUser: FirebaseUser,
  adCompleted: boolean
): Promise<{ reward: number; rewardCents: number; nextIndex: number }> {
  if (!adCompleted) {
    throw new Error('পুরস্কার পেতে বিজ্ঞাপনটি সম্পূর্ণ শেষ পর্যন্ত দেখতে হবে।');
  }
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();
  const todayStr = bdDateString(bdDay);
  const ledgerId = `scratch_${bdDay}`;

  try {
    return await runTransaction(db, async (tx) => {
      const userRef = doc(db, 'users', uid);
      const userSnap = await tx.get(userRef);
      if (!userSnap.exists()) throw new Error('ব্যবহারকারীর প্রোফাইল পাওয়া যায়নি।');
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const lastScratchDay = Number(u.lastScratchDay || 0);
      if (lastScratchDay >= bdDay) {
        throw new Error('কাল আসুন');
      }

      const scratchIndexBefore = Number(u.scratchIndex || 0) % 10;
      const delta = SCRATCH_CYCLE_CENTS[scratchIndexBefore];
      const nextIndex = (scratchIndexBefore + 1) % 10;
      const nextCoinCents = Number(u.coinCents || 0) + delta;
      const nextTotalEarned = Number(u.totalEarnedCents || 0) + delta;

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

      tx.set(doc(db, 'users', uid, 'ledger', ledgerId), {
        uid,
        entryType: 'scratch_reward',
        amountCents: delta,
        balanceAfterCents: nextCoinCents,
        bdDay,
        scratchIndexBefore,
        adCompleted: true,
        isTest: settings.testAdsEnabled,
        refType: 'scratch',
        refId: todayStr,
        note: `লাকি স্ক্র্যাচ পুরস্কার (ধাপ ${scratchIndexBefore + 1}/১০${settings.testAdsEnabled ? ' • টেস্ট' : ''})`,
        createdAt: serverTimestamp(),
      });

      tx.set(doc(db, 'leaderboard', uid), {
        uid,
        name: String(u.name || 'Green Member'),
        coinCents: nextCoinCents,
        quizCorrectTotal: Number(u.quizCorrectTotal || 0),
        updatedAt: serverTimestamp(),
      });

      return { reward: centsToNum(delta), rewardCents: delta, nextIndex };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ledger/${ledgerId}`);
  }
}

export async function getNextQuizQuestion(uid: string): Promise<{
  question: QuizQuestion | null;
  answeredToday: number;
  dailyLimit: number;
  completed: boolean;
}> {
  const db = requireDb();
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();

  try {
    const [qSnap, attSnap] = await Promise.all([
      getDocs(query(collection(db, 'quiz_questions'), where('isActive', '==', true))),
      getDocs(query(collection(db, 'quiz_attempts'), where('uid', '==', uid), where('bdDay', '==', bdDay))),
    ]);

    const answered = new Set<string>();
    attSnap.forEach((ds) => answered.add(String(ds.data().questionId || '')));

    if (answered.size >= settings.quizDailyLimit) {
      return { question: null, answeredToday: answered.size, dailyLimit: settings.quizDailyLimit, completed: true };
    }

    let nextQ: QuizQuestion | null = null;
    qSnap.forEach((ds) => {
      if (!nextQ && !answered.has(ds.id)) {
        const d = ds.data();
        nextQ = {
          id: ds.id,
          category: String(d.category || 'পরিবেশ'),
          question: String(d.question || ''),
          options: Array.isArray(d.options) ? d.options.map(String) : [],
        };
      }
    });

    return {
      question: nextQ,
      answeredToday: answered.size,
      dailyLimit: settings.quizDailyLimit,
      completed: !nextQ,
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'quiz_questions');
  }
}

export async function submitQuizAnswer(
  fbUser: FirebaseUser,
  questionId: string,
  selectedIndex: number
): Promise<{ isCorrect: boolean; correctIndex: number; explanation: string; reward: number }> {
  const db = requireDb();
  const uid = fbUser.uid;
  const settings = await loadAppSettingsRaw();
  const bdDay = bdDayNow();
  const attemptId = `${uid}_${questionId}_${bdDay}`;
  const ledgerId = `quiz_${questionId}_${bdDay}`;

  try {
    return await runTransaction(db, async (tx) => {
      const qRef = doc(db, 'quiz_questions', questionId);
      const attRef = doc(db, 'quiz_attempts', attemptId);
      const userRef = doc(db, 'users', uid);

      const [qSnap, attSnap, userSnap] = await Promise.all([tx.get(qRef), tx.get(attRef), tx.get(userRef)]);
      if (!qSnap.exists()) throw new Error('প্রশ্নটি পাওয়া যায়নি।');
      if (attSnap.exists()) throw new Error('এই প্রশ্নের উত্তর আজ ইতিমধ্যেই জমা দেওয়া হয়েছে।');
      if (!userSnap.exists()) throw new Error('প্রোফাইল পাওয়া যায়নি।');

      const q = qSnap.data();
      const u = userSnap.data();
      if (u.isBanned) throw new Error('আপনার অ্যাকাউন্টটি স্থগিত করা হয়েছে।');

      const correctIndex = Number(q.correctIndex || 0);
      const isCorrect = selectedIndex === correctIndex;
      const rewardCents = isCorrect ? 50 : 0; // strictly 0.50 coin enforced by Rules

      tx.set(attRef, {
        uid,
        questionId,
        bdDay,
        selectedIndex,
        isCorrect,
        rewardCents,
        createdAt: serverTimestamp(),
      });

      if (isCorrect) {
        const nextCoinCents = Number(u.coinCents || 0) + rewardCents;
        const nextTotalEarned = Number(u.totalEarnedCents || 0) + rewardCents;
        const nextQuizTotal = Number(u.quizCorrectTotal || 0) + 1;

        tx.update(userRef, {
          coinCents: nextCoinCents,
          totalEarnedCents: nextTotalEarned,
          quizCorrectTotal: nextQuizTotal,
          lastLedgerId: ledgerId,
          lastLedgerDeltaCents: rewardCents,
          updatedAt: serverTimestamp(),
        });

        tx.set(doc(db, 'users', uid, 'ledger', ledgerId), {
          uid,
          entryType: 'quiz_reward',
          amountCents: rewardCents,
          balanceAfterCents: nextCoinCents,
          bdDay,
          isTest: settings.testAdsEnabled,
          refType: 'quiz',
          refId: questionId,
          note: 'সঠিক কুইজ উত্তর পুরস্কার (০.৫০ কয়েন)',
          createdAt: serverTimestamp(),
        });

        tx.set(doc(db, 'leaderboard', uid), {
          uid,
          name: String(u.name || 'Green Member'),
          coinCents: nextCoinCents,
          quizCorrectTotal: nextQuizTotal,
          updatedAt: serverTimestamp(),
        });
      }

      return {
        isCorrect,
        correctIndex,
        explanation: String(q.explanation || ''),
        reward: centsToNum(rewardCents),
      };
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `quiz_attempts/${attemptId}`);
  }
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

export async function loadTvChannels(): Promise<TvChannel[]> {
  const db = requireDb();
  try {
    const snap = await getDocs(collection(db, 'tv_channels'));
    return snap.docs.map((ds) => {
      const d = ds.data();
      return {
        id: ds.id,
        title: String(d.title || ''),
        category: String(d.category || ''),
        emoji: String(d.emoji || '🌿'),
        youtubeEmbedUrl: isSafeYoutubeEmbed(d.youtubeEmbedUrl),
        isLive: Boolean(d.isLive),
      };
    });
  } catch {
    return [];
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
    const snap = await getDocs(collection(db, 'quiz_questions'));
    return snap.docs.map((ds) => {
      const d = ds.data();
      return {
        id: ds.id,
        category: String(d.category || ''),
        question: String(d.question || ''),
        options: Array.isArray(d.options) ? d.options.map(String) : [],
        correctIndex: Number(d.correctIndex || 0),
        explanation: String(d.explanation || ''),
        isActive: d.isActive !== false,
      };
    });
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
}): Promise<void> {
  const db = requireDb();
  const id = generateId('q');
  try {
    await setDoc(doc(db, 'quiz_questions', id), {
      category: input.category.trim().slice(0, 60),
      question: input.question.trim().slice(0, 300),
      options: input.options.map((o) => o.trim()),
      correctIndex: Math.max(0, Math.min(3, Math.round(input.correctIndex))),
      explanation: input.explanation.trim().slice(0, 300),
      isActive: true,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `quiz_questions/${id}`);
  }
}

export async function adminDeleteQuiz(id: string): Promise<void> {
  const db = requireDb();
  try {
    await deleteDoc(doc(db, 'quiz_questions', id));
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
    const { id, ...rest } = q;
    batch.set(doc(db, 'quiz_questions', id), rest, { merge: true });
  }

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
