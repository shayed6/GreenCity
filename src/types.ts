export type Page =
  | 'home'
  | 'quiz'
  | 'scratch'
  | 'trees'
  | 'wallet'
  | 'tv'
  | 'leaderboard'
  | 'missions'
  | 'profile'
  | 'admin';

export interface AppConfig {
  runtime: string;
  database: string;
  storage: string;
  googleSignInConfigured: boolean;
  turnstileConfigured: boolean;
  jwtConfigured: boolean;
  hasAdminAccount: boolean;
  coinsPerBdt: number;
  minRechargeBdt: number;
}

export interface UserProfile {
  id: string;
  email: string;
  name: string;
  avatarUrl: string | null;
  role: 'user' | 'admin';
  coinBalance: number;
  bdtBalance: number;
  checkinStreak: number;
  lastCheckinDate: string | null;
  quizCorrectTotal: number;
  isBanned: boolean;
  hasGoogleLink: boolean;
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
  quizAnsweredToday: number;
  quizDailyLimit: number;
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
  plantCost: number;
  waterCost: number;
  waterGrowthPct: number;
  harvestReward: number;
  description: string;
}

export interface TreeItem {
  id: string;
  speciesId: string;
  name: string;
  emoji: string;
  location: string;
  countryCode: string;
  growthPct: number;
  waterCount: number;
  status: 'growing' | 'mature' | 'harvested';
  harvestReward: number;
  photoUrl: string | null;
  plantedAt: string;
  harvestedAt: string | null;
}

export interface LedgerEntry {
  id: string;
  entryType: string;
  amount: number;
  balanceAfter: number;
  note: string;
  createdAt: string;
}

export interface RedemptionItem {
  id: string;
  userName?: string;
  userEmail?: string;
  operator: string;
  mobileNumber: string;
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

export interface SettlementItem {
  id: string;
  monthKey: string;
  coinsConverted: number;
  bdtCredited: number;
  coinsPerBdt: number;
  status: string;
  createdAt: string;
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
  settlements: SettlementItem[];
}

export interface TvChannel {
  id: string;
  title: string;
  category: string;
  emoji: string;
  youtubeEmbedUrl: string | null;
  isLive: boolean;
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
    totalDonationsBdt: number;
    unresolvedFraudEvents: number;
  };
  coinsPerBdt: number;
  minRechargeBdt: number;
  currentMonth: string;
  readiness: {
    googleSignInConfigured: boolean;
    turnstileConfigured: boolean;
    jwtConfigured: boolean;
    database: string;
    storage: string;
  };
}

export interface FraudEventItem {
  id: string;
  userId: string | null;
  eventType: string;
  severity: 'low' | 'medium' | 'high';
  ipAddress: string;
  details: string;
  resolved: boolean;
  createdAt: string;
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
