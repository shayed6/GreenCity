export type Page =
  | 'home'
  | 'quiz'
  | 'scratch'
  | 'trees'
  | 'walkinghub'
  | 'wallet'
  | 'tv'
  | 'leaderboard'
  | 'missions'
  | 'carbon'
  | 'ironmind'
  | 'profile'
  | 'admin';

export const WALKING_STEP_METERS = 0.75;
export const WALKING_MAX_SPEED_KMH = 8;
export const WALKING_DAILY_STEP_LIMIT = 15000;
export const WALKING_MILESTONE_STEPS = 50000;
export const WALKING_MILESTONE_REWARD_CENTS = 5000; // 50 coins

export const XP_DAILY_EARN_LIMIT = 1000;
export const XP_CONVERT_STEP = 100000; // 1,00,000 XP
export const XP_CONVERT_REWARD_CENTS = 50000; // 500 coins

export const TV_WATCH_INTERVAL_SECONDS = 1200; // 20 minutes
export const TV_WATCH_REWARD_CENTS = 100; // 1 coin
export const TV_WATCH_DAILY_CLAIM_LIMIT = 72; // max 20-min windows in 24 hours

export const BONUS_AD_REWARD_CENTS = 100; // 1 coin per completed bonus ad
export const BONUS_AD_DAILY_LIMIT = 5; // max 5 bonus ads per BD day
export const BONUS_AD_COOLDOWN_SECONDS = 1200; // 20 minutes between bonus ads

export const QUIZ_DAILY_LIMIT = 100; // max 100 quiz attempts per BD day
export const QUIZ_AD_INTERVAL = 5; // rewarded ad prompt after every 5 questions
export const QUIZ_REWARD_CENTS = 50; // 0.50 coin per correct answer

export interface TvWatchSession {
  uid: string;
  channelId: string;
  sessionStartedAtMs: number;
  lastClaimedAtMs: number | null;
  claimedCount: number;
  todayBdDay: number;
  todayClaimedCount: number;
  updatedAtMs: number;
}

export interface XpWallet {
  uid: string;
  userName: string;
  userEmail: string;
  availableXp: number;
  totalEarnedXp: number;
  totalConvertedXp: number;
  pendingXp: number;
  todayBdDay: number;
  todayEarnedXp: number;
  updatedAt: string;
}

export interface XpConversionRequest {
  id: string;
  uid: string;
  userName: string;
  userEmail: string;
  xpAmount: number;
  coinCents: number;
  coins: number;
  status: 'pending' | 'approved' | 'rejected';
  adminNote: string;
  ledgerId: string | null;
  createdAt: string;
  reviewedAt: string | null;
}

export interface WalkingDailyRecord {
  id: string;
  bdDay: number;
  dateStr: string;
  steps: number;
  distanceMeters: number;
  flaggedCount: number;
  maxSpeedKmh: number;
  updatedAt: string;
}

export interface WalkingProfile {
  uid: string;
  userName: string;
  userEmail: string;
  totalSteps: number;
  claimedMilestones: number;
  todayBdDay: number;
  todaySteps: number;
  todayDistanceMeters: number;
  todayFlaggedCount: number;
  maxSpeedKmh: number;
  isSuspicious: boolean;
  isBlocked: boolean;
  lastSyncedAt: string;
  updatedAt: string;
}

export const SCRATCH_CYCLE_CENTS = [25, 50, 25, 100, 50, 200, 25, 100, 50, 500] as const;
export const REFERRAL_THRESHOLD_CENTS = 500000; // 5,000 coins
export const REFERRAL_BONUS_CENTS = 50000; // 500 coins

export interface AppConfig {
  runtime: 'firebase-spark';
  database: 'Cloud Firestore';
  storage: 'https-url';
  firebaseAuthConfigured: boolean;
  coinsPerBdt: number;
  minRechargeBdt: number;
  dailyCheckinCoin: number;
  quizRewardCoin: number;
  quizDailyLimit: number;
  treeDailyBonusLimitCents: number;
  treeMaxBonusPerTreeCents: number;
  testAdsEnabled: boolean;
  bdToday: string;
  bdDay: number;
}

export interface UserProfile {
  id: string;
  firebaseUid: string;
  email: string;
  emailVerified: boolean;
  name: string;
  avatarUrl: string | null;
  authProvider: string;
  role: 'user' | 'admin';
  referralCode: string;
  referredByUid: string | null;
  coinCents: number;
  totalEarnedCents: number;
  bdtPaisa: number;
  coinBalance: number;
  totalEarnedBalance: number;
  bdtBalance: number;
  checkinStreak: number;
  lastCheckinDay: number;
  lastCheckinDate: string;
  scratchIndex: number;
  lastScratchDay: number;
  lastScratchDate: string;
  bonusDay: number;
  bonusCount: number;
  lastBonusAtMs: number | null;
  quizCorrectTotal: number;
  isBanned: boolean;
  createdAt: string;
}

export interface DashboardSummary {
  todayEarned: number;
  treeCount: number;
  growingTreeCount: number;
  rank: number;
  checkedInToday: boolean;
  scratchClaimedToday: boolean;
  scratchRewardToday: number | null;
  scratchNextIndex: number;
  scratchNextRewardCents: number;
  quizAnsweredToday: number;
  quizDailyLimit: number;
  bdDay: number;
  bdToday: string;
}

export interface QuizQuestion {
  id: string;
  category: string;
  question: string;
  options: string[];
}

export interface TreeSpecies {
  id: string;
  name: string;
  emoji: string;
  imageUrl: string | null;
  plantCost: number;
  plantCostCents: number;
  waterCost: number;
  waterCostCents: number;
  requiredWaters: number;
  realGrowthHours: number;
  virtualGrowthHours: number;
  waterCooldownMinutes: number;
  description: string;
  isActive?: boolean;
}

export type TreeStage = 'seed' | 'sprout' | 'sapling' | 'mature';

export interface TreeItem {
  id: string;
  speciesId: string;
  name: string;
  emoji: string;
  location: string;
  countryCode: string;
  lat: number | null;
  lng: number | null;
  stage: TreeStage;
  stageLabelBn: string;
  stageEmoji: string;
  growthPct: number;
  timeProgressPct: number;
  waterProgressPct: number;
  timeReady: boolean;
  waterReady: boolean;
  waterCount: number;
  requiredWaters: number;
  waterCost: number;
  waterCostCents: number;
  totalSpent: number;
  totalSpentCents: number;
  expectedHarvest: number;
  expectedHarvestCents: number;
  expectedBonusCents: number;
  remainingSeconds: number;
  waterCooldownRemainingSec: number;
  waterCooldownMinutes: number;
  canWater: boolean;
  canHarvest: boolean;
  status: 'growing' | 'mature' | 'harvested';
  harvestReward: number;
  isRealPlanted: boolean;
  photoUrl: string | null;
  plantedAt: string;
  matureAt: string;
  harvestedAt: string | null;
}

export interface TreeBonusLimits {
  treeDailyBonusLimitCents: number;
  treeMaxBonusPerTreeCents: number;
  usedDailyBonusCents?: number;
  remainingDailyBonusCents?: number;
}

export interface AdminTreeItem extends TreeItem {
  userId: string;
  userName: string;
  userEmail: string;
}

export interface PlantationProject {
  id: string;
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
  isDefault?: boolean;
}

export interface RealTreeProof {
  treeId: string;
  realPlantedDate: string | null;
  photoUrl: string | null;
}

export interface LedgerEntry {
  id: string;
  entryType: string;
  amount: number;
  balanceAfter: number;
  isTest?: boolean;
  note: string;
  createdAt: string;
}

export interface RedemptionItem {
  id: string;
  uid: string;
  userName?: string;
  operator: string;
  mobileNumber: string;
  amountPaisa: number;
  amountBdt: number;
  status: 'pending' | 'approved' | 'rejected' | 'paid';
  adminNote: string | null;
  createdAt: string;
}

export interface DonationOrg {
  id: string;
  name: string;
  category: string;
  description: string;
  totalReceivedBdt: number;
}

export interface DonationItem {
  id: string;
  orgName: string;
  source: 'bdt' | 'coin';
  amountBdt: number;
  coinsUsed: number;
  receiptCode: string;
  createdAt: string;
}

export interface MonthlyShareRecord {
  id: string;
  monthKey: string;
  revenuePaisa: number;
  revenueBdt: number;
  sharePct: number;
  poolPaisa: number;
  poolBdt: number;
  carbonSharePct: number;
  carbonPoolPaisa: number;
  carbonPoolBdt: number;
  opsSharePct: number;
  opsPoolPaisa: number;
  opsPoolBdt: number;
  distributedPaisa: number;
  distributedBdt: number;
  totalCoinsSnapshotCents: number;
  eligibleUserCount: number;
  approvedBy: string;
  approvedAt: string;
}

export interface MonthlySharePreviewRow {
  uid: string;
  name: string;
  email: string;
  coinCents: number;
  coinBalance: number;
  sharePaisa: number;
  shareBdt: number;
}

export interface MonthlySharePreview {
  revenuePaisa: number;
  revenueBdt: number;
  poolPaisa: number;
  poolBdt: number;
  carbonPoolPaisa: number;
  carbonPoolBdt: number;
  opsPoolPaisa: number;
  opsPoolBdt: number;
  totalCoinsSnapshotCents: number;
  eligibleUserCount: number;
  rows: MonthlySharePreviewRow[];
}

export interface ReferralRecord {
  id: string;
  friendUid: string;
  friendName: string;
  referrerUid: string;
  codeUsed: string;
  status: 'pending' | 'approved' | 'rejected';
  bonusCents: number;
  friendTotalEarnedCents: number;
  friendCoinBalance: number;
  eligibleForApproval: boolean;
  createdAt: string;
  reviewedAt?: string | null;
}

export interface WalletData {
  coinBalance: number;
  bdtBalance: number;
  currentMonth: string;
  coinsPerBdt: number;
  minRechargeBdt: number;
  ledger: LedgerEntry[];
  bdtLedger: LedgerEntry[];
  redemptions: RedemptionItem[];
  donations: DonationItem[];
}

export interface TvChannel {
  id: string;
  title: string;
  category: string;
  emoji: string;
  streamType?: 'youtube' | 'hls';
  youtubeEmbedUrl: string | null;
  streamUrl?: string | null;
  channelId?: string | null;
  isLive: boolean;
  isEnabled?: boolean;
  verified?: boolean;
  sortOrder?: number;
}

export interface LeaderEntry {
  rank: number;
  id: string;
  name: string;
  coinBalance: number;
  quizCorrectTotal: number;
}

export interface AdminOverview {
  stats: {
    totalUsers: number;
    circulatingCoins: number;
    totalBdtLiabilities: number;
    pendingRecharges: number;
    pendingReferrals: number;
    eligibleReferrals: number;
    totalDonationsBdt: number;
  };
  coinsPerBdt: number;
  minRechargeBdt: number;
  testAdsEnabled: boolean;
  currentMonth: string;
  bdToday: string;
}

export interface AdminQuizQuestion {
  id: string;
  category: string;
  question: string;
  options: string[];
  correctIndex: number;
  explanation: string;
  isActive: boolean;
}

export interface AdminLedgerEntry {
  id: string;
  userId: string;
  userName: string;
  userEmail: string;
  entryType: string;
  amountCents: number;
  amount: number;
  balanceAfterCents: number;
  balanceAfter: number;
  isTest: boolean;
  note: string;
  createdAt: string;
}

export interface AdminLedgerData {
  summary: {
    totalEntries: number;
    sumLedgerCents: number;
    sumUserCoinsCents: number;
    driftCents: number;
    testEntryCount: number;
    bdToday: string;
    filterUserId: string | null;
  };
  entries: AdminLedgerEntry[];
}

export interface AdminSettings {
  dailyCheckinCoinCents: number;
  quizRewardCoinCents: number;
  quizDailyLimit: number;
  coinsPerBdt: number;
  minRechargeBdt: number;
  treeDailyBonusLimitCents: number;
  treeMaxBonusPerTreeCents: number;
  testAdsEnabled: boolean;
  bdToday: string;
}
