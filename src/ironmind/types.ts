export type IronTab =
  | 'home'
  | 'actions'
  | 'habits'
  | 'tasks'
  | 'goals'
  | 'routine'
  | 'timer'
  | 'challenges'
  | 'journal'
  | 'selfcontrol'
  | 'urge'
  | 'faith'
  | 'learning'
  | 'affirmations'
  | 'analytics'
  | 'rewards'
  | 'profile'
  | 'settings'
  | 'privacy'
  | 'terms';

export type IronLang = 'bn' | 'en';

export type ReligionType = 'MUSLIM' | 'HINDU' | 'CHRISTIAN' | 'BUDDHIST' | 'OTHER' | 'NONE';
export type CalcMethod = 'KARACHI' | 'MWL' | 'MAKKAH' | 'EGYPT' | 'ISNA';
export type AsrSchool = 'HANAFI' | 'SHAFI';

export type LevelTierType = 'IRON' | 'STEEL' | 'SILVER' | 'GOLD' | 'DIAMOND';

export interface LevelTier {
  type: LevelTierType;
  minLevel: number;
  maxLevel: number;
  nameEn: string;
  nameBn: string;
  subtitleEn: string;
  subtitleBn: string;
  primaryColor: string;
  secondaryColor: string;
  glowColor: string;
}

export interface IronHabit {
  id: string;
  title: string;
  category: string;
  graceDaysAllowed: number;
  targetDaysPerWeek: number;
  logs: string[]; // YYYY-MM-DD dates marked done (kept compact, max 120 recent days)
  createdAt: string;
}

export interface IronTask {
  id: string;
  title: string;
  priority: 'low' | 'medium' | 'high';
  dueDate: string; // YYYY-MM-DD or ''
  done: boolean;
  createdAt: string;
}

export interface IronGoalMilestone {
  id: string;
  title: string;
  done: boolean;
}

export interface IronGoal {
  id: string;
  title: string;
  category: string;
  targetDate: string;
  milestones: IronGoalMilestone[];
  completed: boolean;
  createdAt: string;
}

export interface IronRoutineItem {
  id: string;
  title: string;
  timeOfDay: 'morning' | 'afternoon' | 'evening' | 'night';
  scheduledTime: string; // HH:mm
  durationMinutes: number;
  doneDates: string[]; // YYYY-MM-DD (compact recent)
}

export interface IronFocusSession {
  id: string;
  label: string;
  minutes: number;
  completedAt: string;
  date: string; // YYYY-MM-DD
}

export interface IronChallenge {
  id: string;
  title: string;
  days: number;
  progressDays: number;
  startDate: string;
  lastCheckinDate: string;
  status: 'IN_PROGRESS' | 'COMPLETED';
}

export interface IronJournalEntry {
  id: string;
  date: string; // YYYY-MM-DD
  mood: 'great' | 'good' | 'calm' | 'stressed' | 'low';
  title: string;
  body: string;
  gratitude: string;
  isWeeklyReview: boolean;
  createdAt: string;
}

export interface IronRelapseLog {
  id: string;
  date: string;
  trigger: string;
  lesson: string;
}

export interface IronSelfControl {
  habitName: string;
  cleanStartDate: string; // ISO string or YYYY-MM-DD
  lastCleanCheckinDate: string; // YYYY-MM-DD
  bestStreakDays: number;
  relapses: IronRelapseLog[];
}

export interface IronAffirmation {
  id: string;
  quote: string;
  author: string;
  category: 'DISCIPLINE' | 'MINDSET' | 'RESILIENCE' | 'FOCUS' | 'CUSTOM';
  isFavorite: boolean;
  isUserCreated: boolean;
}

export interface IronBadge {
  code: string;
  titleEn: string;
  titleBn: string;
  descriptionEn: string;
  descriptionBn: string;
  requiredLevel: number;
  unlockedAt: string | null;
}

export interface IronFaithConfig {
  religion: ReligionType;
  placeId: string;
  placeNameEn: string;
  placeNameBn: string;
  lat: number;
  lng: number;
  timeZoneId: string;
  calcMethod: CalcMethod;
  asrSchool: AsrSchool;
  sundayServiceTime: string; // HH:mm
  neverUseGps: boolean;
}

export interface IronProfileDoc {
  onboardingDone: boolean;
  displayName: string;
  primaryGoal: string;
  language: IronLang;
  xp: number;
  level: number;
  trustedContactName: string;
  trustedContactPhone: string;
  soundEnabled: boolean;
  faithConfig: IronFaithConfig;
  affirmations: IronAffirmation[];
  badges: IronBadge[];
  updatedAt: string;
}

export interface IronWorkspaceDoc {
  habits: IronHabit[];
  tasks: IronTask[];
  goals: IronGoal[];
  routines: IronRoutineItem[];
  focusSessions: IronFocusSession[];
  challenges: IronChallenge[];
  selfControl: IronSelfControl;
  completedLessonIds: string[];
  faithLogs: Record<string, string[]>; // YYYY-MM-DD -> list of item ids
  updatedAt: string;
}

export interface IronJournalDoc {
  entries: IronJournalEntry[];
  updatedAt: string;
}

export interface IronBundle {
  profile: IronProfileDoc;
  workspace: IronWorkspaceDoc;
  journal: IronJournalDoc;
}

export interface IronLesson {
  id: string;
  category: string;
  estimatedMinutes: number;
  titleEn: string;
  titleBn: string;
  bodyEn: string;
  bodyBn: string;
  exerciseEn: string;
  exerciseBn: string;
}

export interface IronPlace {
  id: string;
  nameEn: string;
  nameBn: string;
  countryEn: string;
  countryBn: string;
  lat: number;
  lng: number;
  timeZoneId: string;
}

// === XP Rules (ported verbatim from IronMind2 XpRules.kt; strictly separate from GreenCity coins) ===
export const XP_RULES = {
  HABIT_COMPLETION: 15,
  FOCUS_PER_MINUTE: 1,
  JOURNAL_DAILY_LOG: 20,
  WEEKLY_REVIEW: 35,
  CHALLENGE_DAY_CHECKIN: 30,
  CHALLENGE_COMPLETION: 200,
  ROUTINE_COMPLETION: 25,
  GOAL_MILESTONE: 50,
  GOAL_COMPLETED: 150,
  SELF_CONTROL_CLEAN_DAY: 25,
  LESSON_COMPLETION: 25,
} as const;

export function calculateLevel(totalXp: number): number {
  if (totalXp <= 0) return 1;
  let level = 1;
  let threshold = 100;
  let xpRemaining = totalXp;
  while (xpRemaining >= threshold) {
    xpRemaining -= threshold;
    level += 1;
    threshold += 50;
  }
  return level;
}

export function getLevelProgress(totalXp: number): { current: number; required: number; ratio: number } {
  if (totalXp <= 0) return { current: 0, required: 100, ratio: 0 };
  let threshold = 100;
  let xpRemaining = totalXp;
  while (xpRemaining >= threshold) {
    xpRemaining -= threshold;
    threshold += 50;
  }
  return {
    current: xpRemaining,
    required: threshold,
    ratio: Math.min(1, Math.max(0, xpRemaining / threshold)),
  };
}

export function formatLevelXp(totalXp: number): string {
  return `Level ${calculateLevel(totalXp)} • ${totalXp} XP`;
}

// === Level Tiers (ported verbatim from IronMind2 LevelBadges.kt) ===
export const LEVEL_TIERS: LevelTier[] = [
  {
    type: 'IRON',
    minLevel: 1,
    maxLevel: 4,
    nameEn: 'Iron',
    nameBn: 'লৌহ',
    subtitleEn: 'Raw foundation. Unbending will begins here.',
    subtitleBn: 'দৃঢ় ভিত্তি। এখান থেকেই অটল ইচ্ছাশক্তির সূচনা।',
    primaryColor: '#71717A',
    secondaryColor: '#3F3F46',
    glowColor: 'rgba(82,82,91,0.35)',
  },
  {
    type: 'STEEL',
    minLevel: 5,
    maxLevel: 9,
    nameEn: 'Steel',
    nameBn: 'ইস্পাত',
    subtitleEn: 'Forged in routine. Resilience hardened under pressure.',
    subtitleBn: 'রুটিনে তৈরি। চাপের মুখেও কঠিন সহনশীলতা।',
    primaryColor: '#94A3B8',
    secondaryColor: '#475569',
    glowColor: 'rgba(148,163,184,0.4)',
  },
  {
    type: 'SILVER',
    minLevel: 10,
    maxLevel: 14,
    nameEn: 'Silver',
    nameBn: 'রৌপ্য',
    subtitleEn: 'Refined clarity. Mastery over daily impulses.',
    subtitleBn: 'বিশুদ্ধ স্বচ্ছতা। প্রাত্যহিক আবেগের ওপর নিয়ন্ত্রণ।',
    primaryColor: '#E2E8F0',
    secondaryColor: '#94A3B8',
    glowColor: 'rgba(203,213,225,0.5)',
  },
  {
    type: 'GOLD',
    minLevel: 15,
    maxLevel: 19,
    nameEn: 'Gold',
    nameBn: 'স্বর্ণ',
    subtitleEn: 'Unshakable discipline. Radiating calm authority.',
    subtitleBn: 'অটল শৃঙ্খলা। শান্ত ও আত্মবিশ্বাসী নিয়ন্ত্রণ।',
    primaryColor: '#F5B800',
    secondaryColor: '#B99A62',
    glowColor: 'rgba(245,184,0,0.55)',
  },
  {
    type: 'DIAMOND',
    minLevel: 20,
    maxLevel: 9999,
    nameEn: 'Diamond',
    nameBn: 'হীরক',
    subtitleEn: 'Indestructible focus. A living emblem of self-command.',
    subtitleBn: 'অবিনশ্বর মনোযোগ। আত্মনিয়ন্ত্রণের এক জীবন্ত প্রতীক।',
    primaryColor: '#38BDF8',
    secondaryColor: '#0284C7',
    glowColor: 'rgba(56,189,248,0.65)',
  },
];

export function getTierForLevel(level: number): LevelTier {
  const safe = Math.max(1, level);
  return LEVEL_TIERS.find((t) => safe >= t.minLevel && safe <= t.maxLevel) || LEVEL_TIERS[LEVEL_TIERS.length - 1];
}

// === Date helpers (local YYYY-MM-DD) ===
export function todayIsoDate(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export function addDaysIso(isoDate: string, delta: number): string {
  const [y, m, d] = isoDate.split('-').map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + delta);
  return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

export function daysBetweenIso(fromIso: string, toIso: string): number {
  const [y1, m1, d1] = fromIso.split('-').map(Number);
  const [y2, m2, d2] = toIso.split('-').map(Number);
  const t1 = Date.UTC(y1, m1 - 1, d1);
  const t2 = Date.UTC(y2, m2 - 1, d2);
  return Math.round((t2 - t1) / 86400000);
}

// === Habit Streak Calculator (ported from IronMind2 HabitStreakCalculator.kt) ===
export interface StreakResult {
  currentStreak: number;
  bestStreak: number;
  totalCompletions: number;
  completionRate: number;
  isInGracePeriod: boolean;
  supportiveMessageEn: string;
  supportiveMessageBn: string;
}

export function calculateHabitStreak(habit: IronHabit, referenceDate = todayIsoDate()): StreakResult {
  const doneDates = [...new Set(habit.logs)].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));
  if (doneDates.length === 0) {
    return {
      currentStreak: 0,
      bestStreak: 0,
      totalCompletions: 0,
      completionRate: 0,
      isInGracePeriod: false,
      supportiveMessageEn: 'Every master begins with a single step. Start today.',
      supportiveMessageBn: 'প্রতিটি সাফল্যের শুরু একটি ছোট পদক্ষেপে। আজই শুরু করুন।',
    };
  }

  const maxGrace = Math.max(0, habit.graceDaysAllowed || 0);
  const latestDone = doneDates[0];
  const daysSinceLatest = daysBetweenIso(latestDone, referenceDate);

  let currentStreak = 0;
  let isInGracePeriod = false;
  if (daysSinceLatest === 0) {
    currentStreak = 1;
  } else if (daysSinceLatest <= 1 + maxGrace) {
    currentStreak = 1;
    if (daysSinceLatest > 1) isInGracePeriod = true;
  }

  if (currentStreak > 0) {
    let checkDate = latestDone;
    for (let i = 1; i < doneDates.length; i++) {
      const prevDone = doneDates[i];
      const gap = daysBetweenIso(prevDone, checkDate);
      if (gap === 1 || gap - 1 <= maxGrace) {
        currentStreak += 1;
        checkDate = prevDone;
      } else {
        break;
      }
    }
  }

  const sortedAsc = [...doneDates].reverse();
  let temp = 1;
  let best = 1;
  for (let i = 1; i < sortedAsc.length; i++) {
    const gap = daysBetweenIso(sortedAsc[i - 1], sortedAsc[i]);
    if (gap === 1 || gap - 1 <= maxGrace) {
      temp += 1;
    } else {
      temp = 1;
    }
    if (temp > best) best = temp;
  }
  best = Math.max(best, currentStreak);

  const firstDate = sortedAsc[0];
  const totalDays = Math.max(1, daysBetweenIso(firstDate, referenceDate) + 1);
  const completionRate = Math.min(100, Math.max(0, Math.round((doneDates.length / totalDays) * 100)));

  let supportiveMessageEn = 'A minor pause is not a failure. Pick up right where you left off.';
  let supportiveMessageBn = 'সামান্য বিরতি মানেই ব্যর্থতা নয়। আজ আবার নতুন করে শুরু করুন।';
  if (isInGracePeriod) {
    supportiveMessageEn = 'Grace period active: check in today to protect your momentum.';
    supportiveMessageBn = 'গ্রেস পিরিয়ড চালু: স্ট্রিক ধরে রাখতে আজ চেক-ইন করুন।';
  } else if (currentStreak >= 14) {
    supportiveMessageEn = 'Formidable consistency. Your habits are forging an unshakeable identity.';
    supportiveMessageBn = 'অসাধারণ ধারাবাহিকতা! আপনার অভ্যাসগুলো আপনাকে আরও দৃঢ় করছে।';
  } else if (currentStreak >= 7) {
    supportiveMessageEn = '7 solid days. Momentum is firmly on your side.';
    supportiveMessageBn = 'টানা ৭ দিন! গতি এখন পুরোপুরি আপনার পক্ষে।';
  } else if (currentStreak >= 3) {
    supportiveMessageEn = 'Great steady progress. Keep this deliberate rhythm going.';
    supportiveMessageBn = 'দারুণ অগ্রগতি। এই ছন্দটা ধরে রাখুন।';
  } else if (currentStreak === 1) {
    supportiveMessageEn = 'Off to a strong start. Focus on winning today.';
    supportiveMessageBn = 'সুন্দর শুরু! আজকের দিনটি জিতে নেওয়ার দিকে মনোযোগ দিন।';
  }

  return {
    currentStreak,
    bestStreak: best,
    totalCompletions: doneDates.length,
    completionRate,
    isInGracePeriod,
    supportiveMessageEn,
    supportiveMessageBn,
  };
}

export function uidShort(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}
