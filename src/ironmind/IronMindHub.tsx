import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  CalendarClock,
  Flame,
  Heart,
  LayoutGrid,
  ListChecks,
  Lock,
  MoonStar,
  NotebookPen,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  Trophy,
  UserRound,
} from 'lucide-react';
import type { UserProfile } from '../types';
import { getFirebaseAuth } from '../lib/firebase';
import { earnXpInWallet } from '../lib/firestore';
import { XpConvertCard } from '../components/XpConvertCard';
import {
  IronActionsTab,
  IronHomeTab,
  IronOnboarding,
  IronProfileTab,
  IronSettingsTab,
} from './components/IronCoreTabs';
import {
  IronChallengesTab,
  IronFocusTimerTab,
  IronGoalsTab,
  IronHabitsTab,
  IronRoutineTab,
  IronTasksTab,
} from './components/IronDisciplineTabs';
import { IronFaithTab } from './components/IronFaithTab';
import {
  IronAffirmationsTab,
  IronAnalyticsTab,
  IronLearningTab,
  IronPrivacyTab,
  IronRewardsTab,
  IronTermsTab,
} from './components/IronGrowthTabs';
import {
  IronEmergencyUrgeTab,
  IronJournalTab,
  IronSelfControlTab,
} from './components/IronMindfulnessTabs';
import {
  applyXpAndBadges,
  loadIronMindBundle,
  saveIronJournal,
  saveIronProfile,
  saveIronWorkspace,
} from './storage';
import type {
  IronBundle,
  IronJournalDoc,
  IronProfileDoc,
  IronTab,
  IronWorkspaceDoc,
} from './types';

interface Props {
  user: UserProfile;
  notify: (s: string) => void;
}

const NAV_ITEMS: { id: IronTab; bn: string; en: string; icon: typeof Flame }[] = [
  { id: 'home', bn: 'হোম', en: 'Home', icon: Sparkles },
  { id: 'actions', bn: 'সব টুলস', en: 'Actions', icon: LayoutGrid },
  { id: 'habits', bn: 'অভ্যাস', en: 'Habits', icon: Flame },
  { id: 'tasks', bn: 'টাস্ক', en: 'Tasks', icon: ListChecks },
  { id: 'goals', bn: 'লক্ষ্য', en: 'Goals', icon: Target },
  { id: 'routine', bn: 'রুটিন', en: 'Routine', icon: CalendarClock },
  { id: 'timer', bn: 'টাইমার', en: 'Timer', icon: Timer },
  { id: 'challenges', bn: 'চ্যালেঞ্জ', en: 'Challenges', icon: Trophy },
  { id: 'journal', bn: 'জার্নাল', en: 'Journal', icon: NotebookPen },
  { id: 'selfcontrol', bn: 'সেল্ফ-কন্ট্রোল', en: 'Control', icon: ShieldCheck },
  { id: 'urge', bn: 'Urge সাপোর্ট', en: 'Urge Help', icon: ShieldAlert },
  { id: 'faith', bn: 'Faith ও নামাজ', en: 'Faith', icon: MoonStar },
  { id: 'learning', bn: 'লার্নিং', en: 'Learn', icon: BookOpen },
  { id: 'affirmations', bn: 'অ্যাফার্মেশন', en: 'Quotes', icon: Heart },
  { id: 'analytics', bn: 'অ্যানালিটিক্স', en: 'Analytics', icon: Activity },
  { id: 'rewards', bn: 'ব্যাজ ও XP', en: 'Rewards', icon: Award },
  { id: 'profile', bn: 'প্রোফাইল', en: 'Profile', icon: UserRound },
  { id: 'settings', bn: 'সেটিংস', en: 'Settings', icon: Settings },
];

export function IronMindHub({ user, notify }: Props) {
  const [bundle, setBundle] = useState<IronBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [tab, setTab] = useState<IronTab>('home');
  const [xpRefreshSeq, setXpRefreshSeq] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await loadIronMindBundle(user.firebaseUid, user.name);
      setBundle(data);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'IronMind ডেটা লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [user.firebaseUid, user.name]);

  useEffect(() => {
    void load();
  }, [load]);

  const handleUpdateProfile = useCallback(
    async (next: IronProfileDoc, toastMsg?: string) => {
      if (!bundle) return;
      const updated = { ...bundle, profile: next };
      setBundle(updated);
      try {
        await saveIronProfile(user.firebaseUid, next);
        if (toastMsg) notify(toastMsg);
      } catch (e) {
        notify(e instanceof Error ? e.message : 'সংরক্ষণ ব্যর্থ হয়েছে');
      }
    },
    [bundle, notify, user.firebaseUid]
  );

  const syncXpDelta = useCallback(
    async (xpDelta: number): Promise<number> => {
      if (xpDelta <= 0) return 0;
      const fbUser = getFirebaseAuth()?.currentUser;
      if (!fbUser) return xpDelta;
      try {
        const res = await earnXpInWallet(fbUser, xpDelta, user.name, user.email);
        setXpRefreshSeq((n) => n + 1);
        if (res.capped) {
          notify(
            res.addedXp > 0
              ? `দৈনিক ১,০০০ XP সীমার কারণে আজ +${res.addedXp} XP যোগ হয়েছে।`
              : 'আজকের সর্বোচ্চ ১,০০০ XP সীমা পূর্ণ হয়েছে। আগামীকাল আবার XP অর্জন করতে পারবেন।'
          );
        }
        return res.addedXp;
      } catch {
        return 0;
      }
    },
    [notify, user.email, user.name]
  );

  const handleUpdateWorkspace = useCallback(
    async (nextWs: IronWorkspaceDoc, xpDelta = 0, toastMsg?: string) => {
      if (!bundle) return;
      try {
        const appliedXp = xpDelta > 0 ? await syncXpDelta(xpDelta) : 0;
        const nextProfile = appliedXp > 0 ? applyXpAndBadges(bundle.profile, appliedXp) : bundle.profile;
        setBundle({ ...bundle, workspace: nextWs, profile: nextProfile });
        await Promise.all([
          saveIronWorkspace(user.firebaseUid, nextWs),
          appliedXp > 0 ? saveIronProfile(user.firebaseUid, nextProfile) : Promise.resolve(),
        ]);
        if (toastMsg && (xpDelta <= 0 || appliedXp > 0)) notify(toastMsg);
      } catch (e) {
        notify(e instanceof Error ? e.message : 'সংরক্ষণ ব্যর্থ হয়েছে');
      }
    },
    [bundle, notify, syncXpDelta, user.firebaseUid]
  );

  const handleUpdateJournal = useCallback(
    async (nextJournal: IronJournalDoc, xpDelta = 0, toastMsg?: string) => {
      if (!bundle) return;
      try {
        const appliedXp = xpDelta > 0 ? await syncXpDelta(xpDelta) : 0;
        const nextProfile = appliedXp > 0 ? applyXpAndBadges(bundle.profile, appliedXp) : bundle.profile;
        setBundle({ ...bundle, journal: nextJournal, profile: nextProfile });
        await Promise.all([
          saveIronJournal(user.firebaseUid, nextJournal),
          appliedXp > 0 ? saveIronProfile(user.firebaseUid, nextProfile) : Promise.resolve(),
        ]);
        if (toastMsg && (xpDelta <= 0 || appliedXp > 0)) notify(toastMsg);
      } catch (e) {
        notify(e instanceof Error ? e.message : 'সংরক্ষণ ব্যর্থ হয়েছে');
      }
    },
    [bundle, notify, syncXpDelta, user.firebaseUid]
  );

  if (loading) {
    return (
      <div className="panel empty-state">
        <div className="side-illustration">🛡️</div>
        <h3>IronMind লোড হচ্ছে...</h3>
        <p className="muted">আপনার ব্যক্তিগত শৃঙ্খলা ও অভ্যাস কক্ষ প্রস্তুত করা হচ্ছে।</p>
      </div>
    );
  }

  if (error || !bundle) {
    return (
      <div className="panel empty-state">
        <div className="side-illustration">⚠️</div>
        <h3>IronMind চালু করা যায়নি</h3>
        <p className="error-banner" style={{ justifyContent: 'center', marginTop: 10 }}>{error || 'Unknown error'}</p>
        <button type="button" className="primary-btn mt-12" onClick={() => void load()}>আবার চেষ্টা করুন</button>
      </div>
    );
  }

  const lang = bundle.profile.language;

  if (!bundle.profile.onboardingDone) {
    return (
      <div className="im-shell">
        <IronOnboarding bundle={bundle} lang={lang} onUpdateProfile={handleUpdateProfile} />
      </div>
    );
  }

  return (
    <div className="im-shell">
      <div className="page-head">
        <div>
          <span className="eyebrow">IRONMIND • PRIVATE DISCIPLINE HUB</span>
          <h2>IronMind</h2>
          <p>{lang === 'bn' ? 'অভ্যাস, ফোকাস, জার্নাল, নামাজের সময় ও আত্মনিয়ন্ত্রণ—সম্পূর্ণ ব্যক্তিগত।' : 'Private habits, focus, journal, faith schedule & self-mastery.'}</p>
        </div>
        <div className="tree-head-badges">
          <div className="tree-balance-chip"><Lock size={14} /> {lang === 'bn' ? 'শুধু আপনার জন্য' : 'Owner-only'}</div>
          <div className="tree-limit-chip"><Sparkles size={14} /> Lv {bundle.profile.level} • <b>{bundle.profile.xp} XP</b></div>
        </div>
      </div>

      <nav className="im-subnav" aria-label="IronMind sections">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.id}
              type="button"
              className={`im-subnav-btn ${tab === item.id ? 'active' : ''}`}
              onClick={() => setTab(item.id)}
            >
              <Icon size={14} />
              <span>{lang === 'bn' ? item.bn : item.en}</span>
            </button>
          );
        })}
      </nav>

      {tab === 'home' && <IronHomeTab bundle={bundle} lang={lang} goTab={setTab} onUpdateProfile={handleUpdateProfile} />}
      {tab === 'actions' && <IronActionsTab bundle={bundle} lang={lang} goTab={setTab} onUpdateProfile={handleUpdateProfile} />}
      {tab === 'habits' && <IronHabitsTab bundle={bundle} lang={lang} onUpdateWorkspace={handleUpdateWorkspace} />}
      {tab === 'tasks' && <IronTasksTab bundle={bundle} lang={lang} onUpdateWorkspace={handleUpdateWorkspace} />}
      {tab === 'goals' && <IronGoalsTab bundle={bundle} lang={lang} onUpdateWorkspace={handleUpdateWorkspace} />}
      {tab === 'routine' && <IronRoutineTab bundle={bundle} lang={lang} onUpdateWorkspace={handleUpdateWorkspace} />}
      {tab === 'timer' && <IronFocusTimerTab bundle={bundle} lang={lang} onUpdateWorkspace={handleUpdateWorkspace} />}
      {tab === 'challenges' && <IronChallengesTab bundle={bundle} lang={lang} onUpdateWorkspace={handleUpdateWorkspace} />}
      {tab === 'journal' && <IronJournalTab bundle={bundle} lang={lang} onUpdateJournal={handleUpdateJournal} />}
      {tab === 'selfcontrol' && <IronSelfControlTab bundle={bundle} lang={lang} onUpdateWorkspace={handleUpdateWorkspace} />}
      {tab === 'urge' && <IronEmergencyUrgeTab bundle={bundle} lang={lang} />}
      {tab === 'faith' && <IronFaithTab bundle={bundle} lang={lang} onUpdateProfile={handleUpdateProfile} onUpdateWorkspace={handleUpdateWorkspace} />}
      {tab === 'learning' && <IronLearningTab bundle={bundle} lang={lang} onUpdateWorkspace={handleUpdateWorkspace} />}
      {tab === 'affirmations' && <IronAffirmationsTab bundle={bundle} lang={lang} onUpdateProfile={handleUpdateProfile} />}
      {tab === 'analytics' && <IronAnalyticsTab bundle={bundle} lang={lang} />}
      {tab === 'rewards' && (
        <IronRewardsTab
          bundle={bundle}
          lang={lang}
          uid={user.firebaseUid}
          userName={user.name}
          userEmail={user.email}
          notify={notify}
          xpRefreshSeq={xpRefreshSeq}
        />
      )}
      {tab === 'profile' && (
        <div className="im-stack">
          <XpConvertCard
            uid={user.firebaseUid}
            userName={user.name}
            userEmail={user.email}
            notify={notify}
            refreshTrigger={xpRefreshSeq}
            compact
          />
          <IronProfileTab bundle={bundle} lang={lang} goTab={setTab} onUpdateProfile={handleUpdateProfile} />
        </div>
      )}
      {tab === 'settings' && <IronSettingsTab bundle={bundle} lang={lang} goTab={setTab} onUpdateProfile={handleUpdateProfile} />}
      {tab === 'privacy' && <IronPrivacyTab lang={lang} />}
      {tab === 'terms' && <IronTermsTab lang={lang} />}
    </div>
  );
}
