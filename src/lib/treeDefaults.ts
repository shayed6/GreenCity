import heroImg from '../assets/images/greencity_tree_hero_1798274871968.jpg';
import sundarbansImg from '../assets/images/project_sundarbans_mangrove_1798274871382.jpg';
import sylhetImg from '../assets/images/project_sylhet_hills_1798274871599.jpg';
import chattogramImg from '../assets/images/project_chattogram_green_1798274872467.jpg';
import urbanImg from '../assets/images/project_urban_park_1798274873147.jpg';
import type { PlantationProject, TreeItem } from '../types';

export const TREE_HERO_IMAGE = heroImg;

export const DEFAULT_PLANTATION_PROJECTS: PlantationProject[] = [
  {
    id: 'default-sundarbans',
    title: 'সুন্দরবন ম্যানগ্রোভ সুরক্ষা',
    region: 'সুন্দরবন, বাংলাদেশ',
    countryCode: 'BD',
    speciesId: '',
    speciesName: 'ম্যানগ্রোভ চারা',
    description: 'উপকূলীয় নদীভাঙন রোধ ও প্রাকৃতিক সবুজ বেষ্টনী গড়তে ম্যানগ্রোভ চারা রোপণ।',
    imageUrl: sundarbansImg,
    lat: 21.9497,
    lng: 89.1833,
    isActive: true,
    isDefault: true,
  },
  {
    id: 'default-sylhet',
    title: 'সিলেট পাহাড়ি বনায়ন',
    region: 'সিলেট, বাংলাদেশ',
    countryCode: 'BD',
    speciesId: '',
    speciesName: 'দেশি বনজ গাছ',
    description: 'বৃষ্টিসমৃদ্ধ পাহাড়ি এলাকায় জীববৈচিত্র্য ও ছায়া বাড়াতে দেশি গাছ রোপণ।',
    imageUrl: sylhetImg,
    lat: 24.8949,
    lng: 91.8687,
    isActive: true,
    isDefault: true,
  },
  {
    id: 'default-chattogram',
    title: 'চট্টগ্রাম সবুজ টিলা প্রকল্প',
    region: 'চট্টগ্রাম, বাংলাদেশ',
    countryCode: 'BD',
    speciesId: '',
    speciesName: 'ফলজ ও বনজ গাছ',
    description: 'মাটি ক্ষয় কমাতে ও স্থানীয় পরিবেশ শীতল রাখতে পাহাড়ের ঢালে চারা রোপণ।',
    imageUrl: chattogramImg,
    lat: 22.3569,
    lng: 91.7832,
    isActive: true,
    isDefault: true,
  },
  {
    id: 'default-dhaka',
    title: 'শহুরে ছায়া উদ্যান',
    region: 'ঢাকা, বাংলাদেশ',
    countryCode: 'BD',
    speciesId: '',
    speciesName: 'ছায়াদানকারী গাছ',
    description: 'শহরের বাতাস নির্মল ও ছায়াময় রাখতে পার্ক ও রাস্তার পাশে বৃক্ষরোপণ।',
    imageUrl: urbanImg,
    lat: 23.8103,
    lng: 90.4125,
    isActive: true,
    isDefault: true,
  },
];

const BD_OFFSET_MS = 6 * 60 * 60 * 1000;

export function toBdDateKey(input: string | number | Date): string | null {
  const ms = typeof input === 'number' ? input : new Date(input).getTime();
  if (!Number.isFinite(ms)) return null;
  const shifted = new Date(ms + BD_OFFSET_MS);
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatBnDate(input: string | null | undefined): string {
  if (!input) return 'তারিখ যুক্ত হয়নি';
  const d = /^\d{4}-\d{2}-\d{2}$/.test(input) ? new Date(`${input}T00:00:00+06:00`) : new Date(input);
  if (Number.isNaN(d.getTime())) return input;
  return new Intl.DateTimeFormat('bn-BD', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Asia/Dhaka',
  }).format(d);
}

const careStorageKey = (uid: string) => `gc_tree_care_days_${uid}`;

export function loadLocalCareDays(uid: string): string[] {
  try {
    const raw = window.localStorage.getItem(careStorageKey(uid));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((x): x is string => typeof x === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x)).slice(-60);
  } catch {
    return [];
  }
}

export function recordCareDayLocally(uid: string): string[] {
  const today = toBdDateKey(Date.now());
  if (!today) return loadLocalCareDays(uid);
  const existing = new Set(loadLocalCareDays(uid));
  existing.add(today);
  const sorted = Array.from(existing).sort().slice(-60);
  try {
    window.localStorage.setItem(careStorageKey(uid), JSON.stringify(sorted));
  } catch {
    // ignore storage quota errors
  }
  return sorted;
}

export interface CareStreakInfo {
  streakDays: number;
  last7: { key: string; label: string; active: boolean }[];
  badgeTitle: string;
  badgeUnlocked: boolean;
  daysTo7: number;
}

export function computeCareStreak(trees: TreeItem[], localCareDays: string[]): CareStreakInfo {
  const activeSet = new Set<string>(localCareDays);
  for (const t of trees) {
    const pKey = toBdDateKey(t.plantedAt);
    if (pKey) activeSet.add(pKey);
    if (t.harvestedAt) {
      const hKey = toBdDateKey(t.harvestedAt);
      if (hKey) activeSet.add(hKey);
    }
    // Derive approximate last watered date from cooldown only if present.
    if (t.waterCount > 0 && t.waterCooldownRemainingSec > 0 && t.waterCooldownMinutes > 0) {
      const elapsedSec = Math.max(0, t.waterCooldownMinutes * 60 - t.waterCooldownRemainingSec);
      const wateredMs = Date.now() - elapsedSec * 1000;
      const wKey = toBdDateKey(wateredMs);
      if (wKey) activeSet.add(wKey);
    }
  }

  const nowMs = Date.now();
  const dayMs = 24 * 60 * 60 * 1000;

  let streakDays = 0;
  const todayKey = toBdDateKey(nowMs);
  const startOffset = todayKey && activeSet.has(todayKey) ? 0 : 1;
  for (let i = startOffset; i < 365; i++) {
    const k = toBdDateKey(nowMs - i * dayMs);
    if (k && activeSet.has(k)) streakDays += 1;
    else break;
  }

  const bnDigits: Record<string, string> = {
    '0': '০', '1': '১', '2': '২', '3': '৩', '4': '৪',
    '5': '৫', '6': '৬', '7': '৭', '8': '৮', '9': '৯',
  };
  const last7: { key: string; label: string; active: boolean }[] = [];
  for (let i = 6; i >= 0; i--) {
    const k = toBdDateKey(nowMs - i * dayMs) || '';
    const dayLabel = `দিন ${String(7 - i).replace(/[0-9]/g, (d) => bnDigits[d] || d)}`;
    last7.push({ key: k, label: dayLabel, active: activeSet.has(k) });
  }

  let badgeTitle = 'নতুন মালী';
  let badgeUnlocked = false;
  if (streakDays >= 7) {
    badgeTitle = '৭ দিনের সবুজ অভিভাবক';
    badgeUnlocked = true;
  } else if (streakDays >= 3) {
    badgeTitle = 'অঙ্কুর রক্ষক';
    badgeUnlocked = true;
  }

  return {
    streakDays,
    last7,
    badgeTitle,
    badgeUnlocked,
    daysTo7: Math.max(0, 7 - streakDays),
  };
}
