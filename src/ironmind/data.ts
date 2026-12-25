import type {
  IronAffirmation,
  IronBadge,
  IronBundle,
  IronJournalDoc,
  IronProfileDoc,
  IronWorkspaceDoc,
} from './types';
import { todayIsoDate } from './types';

export const DEFAULT_BADGES: IronBadge[] = [
  {
    code: 'FIRST_STEP',
    titleEn: 'First Step',
    titleBn: 'প্রথম পদক্ষেপ',
    descriptionEn: 'Commenced the discipline journey with your first log.',
    descriptionBn: 'প্রথম লগের মাধ্যমে শৃঙ্খলার যাত্রা শুরু করেছেন।',
    requiredLevel: 1,
    unlockedAt: null,
  },
  {
    code: 'SEVEN_DAY_IRON',
    titleEn: '7-Day Iron Will',
    titleBn: '৭ দিনের লৌহ ইচ্ছাশক্তি',
    descriptionEn: 'Reached Level 2 through consistent daily action.',
    descriptionBn: 'নিয়মিত কাজের মাধ্যমে লেভেল ২ অর্জন করেছেন।',
    requiredLevel: 2,
    unlockedAt: null,
  },
  {
    code: 'HABIT_ARCHITECT',
    titleEn: 'Habit Architect',
    titleBn: 'অভ্যাস নির্মাতা',
    descriptionEn: 'Reached Level 3 by building lasting routines.',
    descriptionBn: 'টেকসই রুটিন গড়ে লেভেল ৩ অর্জন করেছেন।',
    requiredLevel: 3,
    unlockedAt: null,
  },
  {
    code: 'MONK_MODE',
    titleEn: 'Monk Mode 30',
    titleBn: 'মংক মোড ৩০',
    descriptionEn: 'Reached Level 4 through focused self-command.',
    descriptionBn: 'গভীর মনোযোগ ও আত্মনিয়ন্ত্রণে লেভেল ৪ অর্জন করেছেন।',
    requiredLevel: 4,
    unlockedAt: null,
  },
  {
    code: 'IRON_MIND_75',
    titleEn: '75 Hard Mindset',
    titleBn: '৭৫ হার্ড মানসিকতা',
    descriptionEn: 'Reached Level 5 with unbending mental grit.',
    descriptionBn: 'অদম্য মানসিক দৃঢ়তায় লেভেল ৫ অর্জন করেছেন।',
    requiredLevel: 5,
    unlockedAt: null,
  },
  {
    code: 'CENTURY_LEGEND',
    titleEn: 'Century Titan',
    titleBn: 'সেঞ্চুরি টাইটান',
    descriptionEn: 'Reached Level 6 of stoic self-mastery.',
    descriptionBn: 'আত্মনিয়ন্ত্রণের শিখরে পৌঁছে লেভেল ৬ অর্জন করেছেন।',
    requiredLevel: 6,
    unlockedAt: null,
  },
];

export const DEFAULT_AFFIRMATIONS: IronAffirmation[] = [
  {
    id: 'aff_1',
    quote: 'Discipline is choosing between what you want now and what you want most.',
    author: 'IronMind',
    category: 'DISCIPLINE',
    isFavorite: false,
    isUserCreated: false,
  },
  {
    id: 'aff_2',
    quote: 'Small daily improvements compound into remarkable results over time.',
    author: 'IronMind',
    category: 'MINDSET',
    isFavorite: false,
    isUserCreated: false,
  },
  {
    id: 'aff_3',
    quote: 'The urge passes whether you give in or not. Stay calm for five minutes.',
    author: 'IronMind',
    category: 'RESILIENCE',
    isFavorite: false,
    isUserCreated: false,
  },
  {
    id: 'aff_4',
    quote: 'Focus is a muscle: remove one distraction and win the next 25 minutes.',
    author: 'IronMind',
    category: 'FOCUS',
    isFavorite: false,
    isUserCreated: false,
  },
  {
    id: 'aff_5',
    quote: 'আজকের ছোট্ট ধৈর্যই আগামী দিনের বড় শক্তি তৈরি করবে।',
    author: 'IronMind',
    category: 'RESILIENCE',
    isFavorite: false,
    isUserCreated: false,
  },
  {
    id: 'aff_6',
    quote: 'নিখুঁত হওয়ার অপেক্ষা নয়—আজ দুই মিনিট শুরু করলেই গতি তৈরি হয়।',
    author: 'IronMind',
    category: 'DISCIPLINE',
    isFavorite: false,
    isUserCreated: false,
  },
  {
    id: 'aff_7',
    quote: 'মনোযোগ শান্ত রাখো, একটা কাজ শেষ করো, তারপর পরেরটায় যাও।',
    author: 'IronMind',
    category: 'FOCUS',
    isFavorite: false,
    isUserCreated: false,
  },
  {
    id: 'aff_8',
    quote: 'এক দিনের বিরতি মানে হার নয়; পরের দিন ফিরে আসাই আসল শৃঙ্খলা।',
    author: 'IronMind',
    category: 'MINDSET',
    isFavorite: false,
    isUserCreated: false,
  },
];

export const CHALLENGE_PRESETS = [
  { titleEn: '7-Day Digital Detox', titleBn: '৭ দিনের ডিজিটাল ডিটক্স', days: 7 },
  { titleEn: '21-Day Habit Reset', titleBn: '২১ দিনের অভ্যাস রিসেট', days: 21 },
  { titleEn: '30-Day Monk Mode Focus', titleBn: '৩০ দিনের মংক মোড ফোকাস', days: 30 },
  { titleEn: '75-Day Iron Protocol', titleBn: '৭৫ দিনের আয়রন প্রোটোকল', days: 75 },
];

export const WEB_LIMITATIONS = [
  {
    titleEn: 'Closed-app background reminders & alarms',
    titleBn: 'অ্যাপ বন্ধ থাকলে ব্যাকগ্রাউন্ড রিমাইন্ডার ও অ্যালার্ম',
    descEn: 'Android AlarmManager/WorkManager wakes the phone even when closed. Standard web apps cannot schedule exact offline alarms when the tab is closed.',
    descBn: 'অ্যান্ড্রয়েডের মতো বন্ধ অ্যাপে নির্দিষ্ট সময়ে অ্যালার্ম/নোটিফিকেশন পাঠানো সাধারণ ওয়েব অ্যাপে সম্ভব নয়।',
  },
  {
    titleEn: 'Device Biometric / Fingerprint App Lock',
    titleBn: 'ফিঙ্গারপ্রিন্ট / বায়োমেট্রিক অ্যাপ লক',
    descEn: 'Native BiometricPrompt lock is not available in standard SPA mode; your privacy is instead protected by GreenCity sign-in and strict owner-only Firestore rules.',
    descBn: 'ফোনের নেটিভ বায়োমেট্রিক লক ওয়েবে পাওয়া যায় না। তবে আপনার ডেটা GreenCity লগইন ও owner-only Firestore Rules দিয়ে সুরক্ষিত থাকে।',
  },
  {
    titleEn: 'Foreground Service Background Timer',
    titleBn: 'অ্যাপ বন্ধ করে ব্যাকগ্রাউন্ড ফোকাস টাইমার',
    descEn: 'Focus Timer uses wall-clock timestamps so elapsed time stays accurate if you switch tabs, but browsers may throttle sound/alerts while minimized or closed.',
    descBn: 'ট্যাব বদলালে সময় ঠিক হিসাব থাকে, কিন্তু ব্রাউজার বন্ধ থাকলে ব্যাকগ্রাউন্ড সার্ভিস সাউন্ড/অ্যালার্ট বাজাতে পারে না।',
  },
];

export function createDefaultProfile(displayName: string): IronProfileDoc {
  return {
    onboardingDone: false,
    displayName: displayName || 'IronMind Member',
    primaryGoal: '',
    language: 'bn',
    xp: 0,
    level: 1,
    trustedContactName: '',
    trustedContactPhone: '',
    soundEnabled: true,
    faithConfig: {
      religion: 'MUSLIM',
      placeId: 'bd_dhaka',
      placeNameEn: 'Dhaka',
      placeNameBn: 'ঢাকা',
      lat: 23.8103,
      lng: 90.4125,
      timeZoneId: 'Asia/Dhaka',
      calcMethod: 'KARACHI',
      asrSchool: 'HANAFI',
      sundayServiceTime: '10:00',
      neverUseGps: true,
    },
    affirmations: DEFAULT_AFFIRMATIONS,
    badges: DEFAULT_BADGES,
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultWorkspace(): IronWorkspaceDoc {
  return {
    habits: [],
    tasks: [],
    goals: [],
    routines: [],
    focusSessions: [],
    challenges: [],
    selfControl: {
      habitName: 'Self-Control Journey',
      cleanStartDate: todayIsoDate(),
      lastCleanCheckinDate: '',
      bestStreakDays: 0,
      relapses: [],
    },
    completedLessonIds: [],
    faithLogs: {},
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultJournal(): IronJournalDoc {
  return {
    entries: [],
    updatedAt: new Date().toISOString(),
  };
}

export function createDefaultBundle(displayName: string): IronBundle {
  return {
    profile: createDefaultProfile(displayName),
    workspace: createDefaultWorkspace(),
    journal: createDefaultJournal(),
  };
}
