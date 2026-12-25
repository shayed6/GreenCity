import { doc, getDoc, setDoc } from 'firebase/firestore';
import { getFirestoreDb, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  createDefaultBundle,
  createDefaultJournal,
  createDefaultProfile,
  createDefaultWorkspace,
} from './data';
import {
  calculateLevel,
  type IronBundle,
  type IronJournalDoc,
  type IronProfileDoc,
  type IronWorkspaceDoc,
} from './types';

// In-memory cache per uid so switching IronMind sub-tabs costs ZERO extra Firestore reads
const bundleCache = new Map<string, IronBundle>();

function ironDocRef(uid: string, docId: 'profile' | 'workspace' | 'journal') {
  const db = getFirestoreDb();
  if (!db) throw new Error('Firestore কনফিগার করা নেই।');
  return doc(db, 'users', uid, 'ironmind', docId);
}

/**
 * Loads ALL IronMind data for a user in at most 3 Firestore reads (Spark-friendly!).
 * Reuses memory cache if already loaded during this session.
 */
export async function loadIronMindBundle(
  uid: string,
  displayName: string,
  forceRefresh = false
): Promise<IronBundle> {
  if (!forceRefresh) {
    const cached = bundleCache.get(uid);
    if (cached) return cached;
  }

  const base = createDefaultBundle(displayName);
  try {
    const [pSnap, wSnap, jSnap] = await Promise.all([
      getDoc(ironDocRef(uid, 'profile')),
      getDoc(ironDocRef(uid, 'workspace')),
      getDoc(ironDocRef(uid, 'journal')),
    ]);

    const profile: IronProfileDoc = pSnap.exists()
      ? {
          ...base.profile,
          ...(pSnap.data() as Partial<IronProfileDoc>),
          faithConfig: {
            ...base.profile.faithConfig,
            ...((pSnap.data() as Partial<IronProfileDoc>).faithConfig || {}),
          },
          affirmations: Array.isArray((pSnap.data() as Partial<IronProfileDoc>).affirmations)
            ? ((pSnap.data() as Partial<IronProfileDoc>).affirmations as IronProfileDoc['affirmations'])
            : base.profile.affirmations,
          badges: Array.isArray((pSnap.data() as Partial<IronProfileDoc>).badges)
            ? ((pSnap.data() as Partial<IronProfileDoc>).badges as IronProfileDoc['badges'])
            : base.profile.badges,
        }
      : createDefaultProfile(displayName);

    const workspace: IronWorkspaceDoc = wSnap.exists()
      ? {
          ...base.workspace,
          ...(wSnap.data() as Partial<IronWorkspaceDoc>),
          selfControl: {
            ...base.workspace.selfControl,
            ...((wSnap.data() as Partial<IronWorkspaceDoc>).selfControl || {}),
          },
          faithLogs: (wSnap.data() as Partial<IronWorkspaceDoc>).faithLogs || {},
        }
      : createDefaultWorkspace();

    const journal: IronJournalDoc = jSnap.exists()
      ? {
          entries: Array.isArray((jSnap.data() as Partial<IronJournalDoc>).entries)
            ? ((jSnap.data() as Partial<IronJournalDoc>).entries as IronJournalDoc['entries'])
            : [],
          updatedAt: String((jSnap.data() as Partial<IronJournalDoc>).updatedAt || new Date().toISOString()),
        }
      : createDefaultJournal();

    const bundle: IronBundle = { profile, workspace, journal };
    bundleCache.set(uid, bundle);
    return bundle;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `users/${uid}/ironmind`);
  }
}

export async function saveIronProfile(uid: string, profile: IronProfileDoc): Promise<void> {
  const next: IronProfileDoc = {
    ...profile,
    level: calculateLevel(profile.xp),
    updatedAt: new Date().toISOString(),
  };
  const cached = bundleCache.get(uid);
  if (cached) bundleCache.set(uid, { ...cached, profile: next });
  try {
    await setDoc(ironDocRef(uid, 'profile'), next);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ironmind/profile`);
  }
}

export async function saveIronWorkspace(uid: string, workspace: IronWorkspaceDoc): Promise<void> {
  // Keep arrays compact so the document stays tiny and fast under Spark free tier
  const next: IronWorkspaceDoc = {
    ...workspace,
    habits: workspace.habits.map((h) => ({ ...h, logs: [...new Set(h.logs)].sort().slice(-120) })),
    focusSessions: workspace.focusSessions.slice(0, 60),
    routines: workspace.routines.map((r) => ({ ...r, doneDates: [...new Set(r.doneDates)].sort().slice(-60) })),
    selfControl: {
      ...workspace.selfControl,
      relapses: workspace.selfControl.relapses.slice(0, 50),
    },
    updatedAt: new Date().toISOString(),
  };

  // Keep only last 35 days of faith logs
  const faithKeys = Object.keys(next.faithLogs || {}).sort().slice(-35);
  const compactFaithLogs: Record<string, string[]> = {};
  for (const k of faithKeys) {
    compactFaithLogs[k] = [...new Set(next.faithLogs[k] || [])];
  }
  next.faithLogs = compactFaithLogs;

  const cached = bundleCache.get(uid);
  if (cached) bundleCache.set(uid, { ...cached, workspace: next });
  try {
    await setDoc(ironDocRef(uid, 'workspace'), next);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ironmind/workspace`);
  }
}

export async function saveIronJournal(uid: string, journal: IronJournalDoc): Promise<void> {
  const next: IronJournalDoc = {
    entries: journal.entries.slice(0, 150),
    updatedAt: new Date().toISOString(),
  };
  const cached = bundleCache.get(uid);
  if (cached) bundleCache.set(uid, { ...cached, journal: next });
  try {
    await setDoc(ironDocRef(uid, 'journal'), next);
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `users/${uid}/ironmind/journal`);
  }
}

export function applyXpAndBadges(profile: IronProfileDoc, deltaXp: number): IronProfileDoc {
  const xp = Math.max(0, profile.xp + Math.max(0, Math.round(deltaXp)));
  const level = calculateLevel(xp);
  const now = new Date().toISOString();
  const badges = profile.badges.map((b) => {
    if (b.unlockedAt) return b;
    if (b.code === 'FIRST_STEP' && xp > 0) return { ...b, unlockedAt: now };
    if (level >= b.requiredLevel) return { ...b, unlockedAt: now };
    return b;
  });
  return { ...profile, xp, level, badges, updatedAt: now };
}
