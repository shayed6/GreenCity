import { useState, type FormEvent } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  CalendarClock,
  CheckCircle2,
  ChevronRight,
  Compass,
  FileText,
  Flame,
  Heart,
  Info,
  Languages,
  ListChecks,
  Lock,
  MoonStar,
  NotebookPen,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Target,
  Timer,
  Trophy,
  UserRound,
} from 'lucide-react';
import { WEB_LIMITATIONS } from '../data';
import { buildFaithSchedule, formatTime12h } from '../solarCalculations';
import {
  calculateHabitStreak,
  getLevelProgress,
  getTierForLevel,
  todayIsoDate,
  type IronBundle,
  type IronLang,
  type IronProfileDoc,
  type IronTab,
} from '../types';
import { IronBadgeArtwork } from './IronBadgeArtwork';

interface SharedProps {
  bundle: IronBundle;
  lang: IronLang;
  goTab: (tab: IronTab) => void;
  onUpdateProfile: (next: IronProfileDoc, toastMsg?: string) => Promise<void>;
}

const t = (lang: IronLang, bn: string, en: string) => (lang === 'bn' ? bn : en);

export function IronOnboarding({
  bundle,
  lang,
  onUpdateProfile,
}: Pick<SharedProps, 'bundle' | 'lang' | 'onUpdateProfile'>) {
  const [step, setStep] = useState(0);
  const [name, setName] = useState(bundle.profile.displayName);
  const [goal, setGoal] = useState(bundle.profile.primaryGoal || '');
  const [selectedLang, setSelectedLang] = useState<IronLang>(lang);
  const [saving, setSaving] = useState(false);

  const finish = async (e: FormEvent) => {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await onUpdateProfile(
        {
          ...bundle.profile,
          onboardingDone: true,
          displayName: name.trim() || bundle.profile.displayName,
          primaryGoal: goal.trim(),
          language: selectedLang,
        },
        selectedLang === 'bn' ? 'IronMind প্রস্তুত! আজই শুরু করুন।' : 'IronMind is ready. Begin today.'
      );
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="panel im-onboarding">
      <div className="im-onboard-steps">
        {[0, 1, 2].map((i) => (
          <span key={i} className={`im-step-dot ${step >= i ? 'active' : ''}`} />
        ))}
      </div>

      {step === 0 && (
        <div className="im-onboard-body">
          <div className="im-onboard-icon"><ShieldCheck size={34} /></div>
          <span className="eyebrow">IRONMIND • PERSONAL DISCIPLINE</span>
          <h2>{t(selectedLang, 'শৃঙ্খলা, মনোযোগ ও আত্মনিয়ন্ত্রণের ব্যক্তিগত কক্ষ', 'Your private forge for discipline & focus')}</h2>
          <p className="muted">
            {t(
              selectedLang,
              'অভ্যাস, টাস্ক, রুটিন, ফোকাস টাইমার, জার্নাল, নামাজের সময় ও লার্নিং—সব এক জায়গায়। আপনার ডেটা শুধু আপনার অ্যাকাউন্টেই সংরক্ষিত থাকে (অ্যাডমিনও দেখতে পায় না)।',
              'Habits, tasks, routines, focus timer, journal, faith schedule, and lessons — strictly private under your account (not even admins can view it).'
            )}
          </p>
          <div className="im-lang-switch">
            <button type="button" className={selectedLang === 'bn' ? 'active' : ''} onClick={() => setSelectedLang('bn')}>বাংলা</button>
            <button type="button" className={selectedLang === 'en' ? 'active' : ''} onClick={() => setSelectedLang('en')}>English</button>
          </div>
          <div className="im-info-note">
            <Lock size={14} />
            <span>
              {t(
                selectedLang,
                'দিনে সর্বোচ্চ ১,০০০ XP অর্জন করা যায় এবং প্রতি ১,০০,০০০ XP = ৫০০ GreenCity কয়েনে কনভার্ট করা যাবে (অ্যাডমিন অনুমোদনের পর)।',
                'Earn up to 1,000 XP/day. Every 100,000 XP converts to 500 GreenCity coins after admin approval.'
              )}
            </span>
          </div>
          <button type="button" className="primary-btn full" onClick={() => setStep(1)}>
            {t(selectedLang, 'এগিয়ে যান', 'Continue')} <ChevronRight size={16} />
          </button>
        </div>
      )}

      {step === 1 && (
        <div className="im-onboard-body">
          <span className="eyebrow">STEP 2 • WHAT TO EXPECT</span>
          <h3>{t(selectedLang, 'কী কী থাকছে ও ওয়েবের সীমাবদ্ধতা', 'Included tools & web notes')}</h3>
          <div className="im-feature-chips">
            <span><Flame size={13} /> {t(selectedLang, 'অভ্যাস ও স্ট্রিক', 'Habits & Streaks')}</span>
            <span><ListChecks size={13} /> {t(selectedLang, 'টাস্ক ও লক্ষ্য', 'Tasks & Goals')}</span>
            <span><Timer size={13} /> {t(selectedLang, 'ফোকাস টাইমার', 'Focus Timer')}</span>
            <span><MoonStar size={13} /> {t(selectedLang, 'নামাজ ও ধর্মীয় সময়', 'Faith Schedule')}</span>
            <span><NotebookPen size={13} /> {t(selectedLang, 'জার্নাল ও সেল্ফ-কন্ট্রোল', 'Journal & Control')}</span>
            <span><BookOpen size={13} /> {t(selectedLang, '২০টি বাইলিঙ্গুয়াল লেসন', '20 Lessons')}</span>
          </div>
          <div className="im-limitation-list">
            {WEB_LIMITATIONS.map((lim) => (
              <div key={lim.titleEn} className="im-lim-item">
                <strong>{t(selectedLang, lim.titleBn, lim.titleEn)}</strong>
                <small>{t(selectedLang, lim.descBn, lim.descEn)}</small>
              </div>
            ))}
          </div>
          <div className="im-btn-row">
            <button type="button" className="secondary-btn" onClick={() => setStep(0)}>{t(selectedLang, 'পেছনে', 'Back')}</button>
            <button type="button" className="primary-btn" onClick={() => setStep(2)}>{t(selectedLang, 'পরবর্তী ধাপ', 'Next')}</button>
          </div>
        </div>
      )}

      {step === 2 && (
        <form onSubmit={(e) => void finish(e)} className="im-onboard-body gc-form">
          <span className="eyebrow">STEP 3 • PERSONALIZE</span>
          <h3>{t(selectedLang, 'আপনার লক্ষ্য নির্ধারণ করুন', 'Set your starting intention')}</h3>
          <label>
            <span>{t(selectedLang, 'আপনার নাম', 'Display name')}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
          </label>
          <label>
            <span>{t(selectedLang, 'প্রধান লক্ষ্য (ঐচ্ছিক)', 'Primary goal (optional)')}</span>
            <input
              value={goal}
              onChange={(e) => setGoal(e.target.value)}
              placeholder={t(selectedLang, 'যেমন: প্রতিদিন ১ ঘণ্টা গভীর মনোযোগে পড়াশোনা', 'e.g., 1 hour of deep work every morning')}
              maxLength={120}
            />
          </label>
          <div className="im-btn-row">
            <button type="button" className="secondary-btn" onClick={() => setStep(1)}>{t(selectedLang, 'পেছনে', 'Back')}</button>
            <button type="submit" className="primary-btn" disabled={saving}>
              {saving ? t(selectedLang, 'সংরক্ষণ হচ্ছে...', 'Saving...') : t(selectedLang, 'IronMind শুরু করুন', 'Enter IronMind')}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

export function IronHomeTab({ bundle, lang, goTab }: SharedProps) {
  const { profile, workspace, journal } = bundle;
  const today = todayIsoDate();
  const prog = getLevelProgress(profile.xp);
  const tier = getTierForLevel(profile.level);

  const habitsDoneToday = workspace.habits.filter((h) => h.logs.includes(today)).length;
  const tasksPending = workspace.tasks.filter((tk) => !tk.done).length;
  const focusTodayMins = workspace.focusSessions.filter((s) => s.date === today).reduce((a, b) => a + b.minutes, 0);
  const activeChallenges = workspace.challenges.filter((c) => c.status === 'IN_PROGRESS').length;
  const bestHabitStreak = workspace.habits.reduce(
    (max, h) => Math.max(max, calculateHabitStreak(h, today).currentStreak),
    0
  );

  // 7-day weekly consistency across habits
  const last7 = Array.from({ length: 7 }, (_, i) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - (6 - i));
    const iso = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
    const total = Math.max(1, workspace.habits.length);
    const done = workspace.habits.filter((h) => h.logs.includes(iso)).length;
    return {
      iso,
      label: dt.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-US', { weekday: 'short' }).slice(0, 2),
      pct: workspace.habits.length === 0 ? 0 : Math.round((done / total) * 100),
      done,
    };
  });

  const faithSchedule = buildFaithSchedule(profile.faithConfig, new Date(), workspace.faithLogs[today] || []);
  const featuredAff = profile.affirmations[new Date().getDate() % Math.max(1, profile.affirmations.length)];

  return (
    <div className="im-stack">
      <section className="im-hero">
        <div className="im-hero-left">
          <div className="im-hero-badge">
            <IronBadgeArtwork tier={tier} size={56} />
            <div>
              <span className="eyebrow" style={{ color: '#c4f1d3' }}>
                {t(lang, tier.nameBn, tier.nameEn).toUpperCase()} • LEVEL {profile.level}
              </span>
              <h3>{profile.displayName}</h3>
              <p>{profile.primaryGoal || t(lang, tier.subtitleBn, tier.subtitleEn)}</p>
            </div>
          </div>
          <div className="im-xp-row">
            <span><b>{profile.xp} XP</b> ({t(lang, 'পরবর্তী লেভেল', 'Next level')}: {prog.current}/{prog.required})</span>
            <small>{t(lang, '১,০০,০০০ XP = ৫০০ কয়েন', '100k XP = 500 coins')}</small>
          </div>
          <div className="progress progress-animated im-hero-progress">
            <i style={{ width: `${Math.round(prog.ratio * 100)}%` }} />
          </div>
        </div>
        <div className="im-hero-right">
          <button type="button" className="im-urge-cta" onClick={() => goTab('urge')}>
            <ShieldAlert size={18} />
            <span>{t(lang, 'জরুরি Urge সাপোর্ট', 'Emergency Urge Support')}</span>
          </button>
          <button type="button" className="btn-glass" onClick={() => goTab('timer')}>
            <Timer size={15} /> {t(lang, 'ফোকাস টাইমার শুরু করুন', 'Start Focus Timer')}
          </button>
        </div>
      </section>

      <div className="stats-grid im-stats">
        <div className="stat-card" onClick={() => goTab('habits')} role="button" tabIndex={0}>
          <div className="stat-top"><span>{t(lang, 'আজকের অভ্যাস', 'Habits Today')}</span><div className="stat-icon mint"><Flame size={16} /></div></div>
          <strong>{habitsDoneToday}/{workspace.habits.length}</strong>
          <div className="stat-foot"><span className="up">{t(lang, 'সর্বোচ্চ স্ট্রিক', 'Top streak')}: {bestHabitStreak}</span></div>
        </div>
        <div className="stat-card" onClick={() => goTab('tasks')} role="button" tabIndex={0}>
          <div className="stat-top"><span>{t(lang, 'বাকি টাস্ক', 'Pending Tasks')}</span><div className="stat-icon blue"><ListChecks size={16} /></div></div>
          <strong>{tasksPending}</strong>
          <div className="stat-foot">{t(lang, 'মোট টাস্ক', 'Total')}: {workspace.tasks.length}</div>
        </div>
        <div className="stat-card" onClick={() => goTab('timer')} role="button" tabIndex={0}>
          <div className="stat-top"><span>{t(lang, 'আজকের ফোকাস', 'Focus Today')}</span><div className="stat-icon gold"><Timer size={16} /></div></div>
          <strong>{focusTodayMins} <small>m</small></strong>
          <div className="stat-foot">{t(lang, 'মোট সেশন', 'Sessions')}: {workspace.focusSessions.length}</div>
        </div>
        <div className="stat-card" onClick={() => goTab('challenges')} role="button" tabIndex={0}>
          <div className="stat-top"><span>{t(lang, 'সক্রিয় চ্যালেঞ্জ', 'Active Challenges')}</span><div className="stat-icon green"><Trophy size={16} /></div></div>
          <strong>{activeChallenges}</strong>
          <div className="stat-foot">{t(lang, 'জার্নাল এন্ট্রি', 'Journal')}: {journal.entries.length}</div>
        </div>
      </div>

      <div className="lower-grid">
        <section className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">WEEKLY CONSISTENCY</span>
              <h3>{t(lang, 'সাপ্তাহিক ধারাবাহিকতা', '7-Day Habit Consistency')}</h3>
            </div>
            <button type="button" className="text-link" onClick={() => goTab('habits')}>
              {t(lang, 'সব অভ্যাস', 'View all')} <ChevronRight size={14} />
            </button>
          </div>
          <div className="im-week-bars">
            {last7.map((d) => (
              <div key={d.iso} className="im-week-col">
                <div className="im-week-track">
                  <i style={{ height: `${d.pct}%` }} />
                </div>
                <small>{d.label}</small>
                <b>{d.pct}%</b>
              </div>
            ))}
          </div>
        </section>

        <section className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">FAITH SCHEDULE</span>
              <h3>{t(lang, 'পরবর্তী সময়', 'Next Devotion')}</h3>
            </div>
            <button type="button" className="text-link" onClick={() => goTab('faith')}>
              {t(lang, 'বিস্তারিত', 'Open')} <ChevronRight size={14} />
            </button>
          </div>
          {faithSchedule.nextItem ? (
            <div className="im-faith-next-card">
              <div className="im-faith-icon"><MoonStar size={22} /></div>
              <div>
                <strong>{t(lang, faithSchedule.nextItem.labelBn, faithSchedule.nextItem.labelEn)}</strong>
                <p>{formatTime12h(faithSchedule.nextItem.time)} • {t(lang, profile.faithConfig.placeNameBn, profile.faithConfig.placeNameEn)}</p>
              </div>
              <span className="tag">{faithSchedule.countdownText}</span>
            </div>
          ) : null}
          {featuredAff && (
            <div className="im-aff-mini">
              <Sparkles size={14} />
              <div>
                <p>“{featuredAff.quote}”</p>
                <button type="button" className="text-link" onClick={() => goTab('affirmations')}>
                  {t(lang, 'সব অ্যাফার্মেশন', 'All affirmations')}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export function IronActionsTab({ lang, goTab }: SharedProps) {
  const actions: { tab: IronTab; icon: typeof Flame; bn: string; en: string; descBn: string; descEn: string }[] = [
    { tab: 'habits', icon: Flame, bn: 'অভ্যাস ট্র্যাকার', en: 'Habit Tracker', descBn: 'স্ট্রিক, গ্রেস-ডে ও সাপ্তাহিক চার্ট', descEn: 'Streaks, grace days & weekly rate' },
    { tab: 'tasks', icon: ListChecks, bn: 'টাস্ক লিস্ট', en: 'Tasks', descBn: 'অগ্রাধিকার ও তারিখসহ কাজ', descEn: 'Prioritized daily to-dos' },
    { tab: 'goals', icon: Target, bn: 'লক্ষ্য ও মাইলস্টোন', en: 'Goals', descBn: 'বড় লক্ষ্যকে ছোট ধাপে ভাগ করুন', descEn: 'Break big targets into milestones' },
    { tab: 'routine', icon: CalendarClock, bn: 'রুটিন প্ল্যানার', en: 'Routine Planner', descBn: 'সকাল-দুপুর-সন্ধ্যা-রাতের পরিকল্পনা', descEn: 'Structured daily time blocks' },
    { tab: 'timer', icon: Timer, bn: 'ফোকাস টাইমার', en: 'Focus Timer', descBn: 'পোমোডোরো ও গভীর মনোযোগ সেশন', descEn: 'Pomodoro & deep work sessions' },
    { tab: 'challenges', icon: Trophy, bn: 'চ্যালেঞ্জ', en: 'Challenges', descBn: '৭, ২১, ৩০ বা ৭৫ দিনের স্প্রিন্ট', descEn: '7, 21, 30 or 75-day sprints' },
    { tab: 'journal', icon: NotebookPen, bn: 'জার্নাল', en: 'Journal', descBn: 'দৈনিক অনুভূতি, কৃতজ্ঞতা ও রিভিউ', descEn: 'Mood, gratitude & weekly review' },
    { tab: 'selfcontrol', icon: ShieldCheck, bn: 'সেল্ফ-কন্ট্রোল', en: 'Self-Control', descBn: 'ক্লিন স্ট্রিক ও ট্রিগার বিশ্লেষণ', descEn: 'Clean streak & trigger logs' },
    { tab: 'urge', icon: ShieldAlert, bn: 'জরুরি Urge সাপোর্ট', en: 'Emergency Urge', descBn: '৪-৭-৮ শ্বাস, ৫-মিনিট ডিলে, গ্রাউন্ডিং', descEn: '4-7-8 breath, delay & grounding' },
    { tab: 'faith', icon: MoonStar, bn: 'Faith ও নামাজ', en: 'Faith & Prayer', descBn: 'সূর্যভিত্তিক হিসাব ও ১৪৬টি শহর', descEn: 'Astronomical schedule & 146 places' },
    { tab: 'learning', icon: BookOpen, bn: 'লার্নিং', en: 'Learning', descBn: '২০টি বাংলা-ইংরেজি মাইন্ডসেট লেসন', descEn: '20 bilingual discipline lessons' },
    { tab: 'affirmations', icon: Heart, bn: 'ডেইলি অ্যাফার্মেশন', en: 'Affirmations', descBn: 'প্রেরণাদায়ক উক্তি ও কাস্টম লিস্ট', descEn: 'Daily quotes, favorites & custom' },
    { tab: 'analytics', icon: Activity, bn: 'অ্যানালিটিক্স', en: 'Analytics', descBn: 'আপনার সম্পূর্ণ অগ্রগতির চিত্র', descEn: 'Visual overview of your discipline' },
    { tab: 'rewards', icon: Award, bn: 'রিওয়ার্ড ও ব্যাজ', en: 'Rewards & Badges', descBn: 'XP, লেভেল টিয়ার ও ৬টি ব্যাজ', descEn: 'XP, tier shield & 6 badges' },
  ];

  return (
    <div className="im-action-grid">
      {actions.map((a) => {
        const Icon = a.icon;
        return (
          <button key={a.tab} type="button" className="panel im-action-card" onClick={() => goTab(a.tab)}>
            <div className="activity-icon mint"><Icon size={18} /></div>
            <div>
              <strong>{t(lang, a.bn, a.en)}</strong>
              <small>{t(lang, a.descBn, a.descEn)}</small>
            </div>
            <ChevronRight size={15} className="im-chevron" />
          </button>
        );
      })}
    </div>
  );
}

export function IronProfileTab({ bundle, lang, goTab, onUpdateProfile }: SharedProps) {
  const { profile, workspace, journal } = bundle;
  const tier = getTierForLevel(profile.level);
  const prog = getLevelProgress(profile.xp);
  const [name, setName] = useState(profile.displayName);
  const [goal, setGoal] = useState(profile.primaryGoal);
  const [contactName, setContactName] = useState(profile.trustedContactName);
  const [contactPhone, setContactPhone] = useState(profile.trustedContactPhone);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    await onUpdateProfile(
      {
        ...profile,
        displayName: name.trim() || profile.displayName,
        primaryGoal: goal.trim(),
        trustedContactName: contactName.trim(),
        trustedContactPhone: contactPhone.trim(),
      },
      t(lang, 'IronMind প্রোফাইল আপডেট হয়েছে', 'IronMind profile updated')
    );
  };

  return (
    <div className="profile-layout">
      <div className="panel profile-card">
        <div style={{ display: 'flex', justifyContent: 'center', marginBottom: 8 }}>
          <IronBadgeArtwork tier={tier} size={82} />
        </div>
        <h2>{profile.displayName}</h2>
        <p>{t(lang, tier.nameBn, tier.nameEn)} • Level {profile.level} • {profile.xp} XP</p>
        <div className="progress progress-animated"><i style={{ width: `${Math.round(prog.ratio * 100)}%` }} /></div>
        <small className="muted">{prog.current}/{prog.required} XP {t(lang, 'পরবর্তী লেভেলে', 'to next level')}</small>
        <div className="profile-stats">
          <div><b>{workspace.habits.length}</b><small>{t(lang, 'অভ্যাস', 'Habits')}</small></div>
          <div><b>{workspace.completedLessonIds.length}/20</b><small>{t(lang, 'লেসন', 'Lessons')}</small></div>
          <div><b>{journal.entries.length}</b><small>{t(lang, 'জার্নাল', 'Journal')}</small></div>
        </div>
        <div className="im-info-note mt-12">
          <Lock size={14} />
          <span>{t(lang, 'এই ডেটা শুধু আপনার জন্য—অ্যাডমিনও দেখতে পায় না।', 'Private to your account only — not even admins can access it.')}</span>
        </div>
      </div>

      <div className="panel">
        <span className="eyebrow">EDIT IRONMIND PROFILE</span>
        <h3><UserRound size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'ব্যক্তিগত তথ্য ও বিশ্বস্ত যোগাযোগ', 'Profile & Trusted Contact')}</h3>
        <form onSubmit={(e) => void save(e)} className="gc-form mt-12">
          <label>
            <span>{t(lang, 'নাম', 'Display Name')}</span>
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} required />
          </label>
          <label>
            <span>{t(lang, 'প্রধান লক্ষ্য', 'Primary Goal')}</span>
            <input value={goal} onChange={(e) => setGoal(e.target.value)} maxLength={120} />
          </label>
          <label>
            <span>{t(lang, 'জরুরি সহায়তার বিশ্বস্ত ব্যক্তির নাম', 'Trusted Contact Name')}</span>
            <input value={contactName} onChange={(e) => setContactName(e.target.value)} maxLength={60} />
          </label>
          <label>
            <span>{t(lang, 'বিশ্বস্ত ব্যক্তির ফোন নম্বর', 'Trusted Contact Phone')}</span>
            <input value={contactPhone} onChange={(e) => setContactPhone(e.target.value)} maxLength={24} />
          </label>
          <button type="submit" className="primary-btn">
            <CheckCircle2 size={15} /> {t(lang, 'সংরক্ষণ করুন', 'Save Profile')}
          </button>
        </form>
        <div className="im-btn-row mt-12">
          <button type="button" className="secondary-btn" onClick={() => goTab('rewards')}>{t(lang, 'ব্যাজ দেখুন', 'View Badges')}</button>
          <button type="button" className="secondary-btn" onClick={() => goTab('settings')}>{t(lang, 'সেটিংস', 'Settings')}</button>
        </div>
      </div>
    </div>
  );
}

export function IronSettingsTab({ bundle, lang, goTab, onUpdateProfile }: SharedProps) {
  const { profile } = bundle;

  const setLanguage = async (next: IronLang) => {
    if (next === profile.language) return;
    await onUpdateProfile(
      { ...profile, language: next },
      next === 'bn' ? 'ভাষা বাংলায় পরিবর্তিত হয়েছে' : 'Language changed to English'
    );
  };

  const toggleSound = async () => {
    await onUpdateProfile(
      { ...profile, soundEnabled: !profile.soundEnabled },
      !profile.soundEnabled ? t(lang, 'টাইমার সাউন্ড চালু', 'Timer sound on') : t(lang, 'টাইমার সাউন্ড বন্ধ', 'Timer sound off')
    );
  };

  const replayOnboarding = async () => {
    await onUpdateProfile({ ...profile, onboardingDone: false });
  };

  return (
    <div className="im-stack">
      <div className="panel">
        <span className="eyebrow">LANGUAGE &amp; PREFERENCES</span>
        <h3><Languages size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'ভাষা ও পছন্দ', 'Language & Preferences')}</h3>
        <div className="im-setting-row">
          <div>
            <strong>{t(lang, 'IronMind ভাষা', 'IronMind Language')}</strong>
            <small>{t(lang, 'বাংলা অথবা English বেছে নিন', 'Choose Bangla or English')}</small>
          </div>
          <div className="im-lang-switch compact">
            <button type="button" className={lang === 'bn' ? 'active' : ''} onClick={() => void setLanguage('bn')}>বাংলা</button>
            <button type="button" className={lang === 'en' ? 'active' : ''} onClick={() => void setLanguage('en')}>English</button>
          </div>
        </div>
        <div className="im-setting-row">
          <div>
            <strong>{t(lang, 'ফোকাস টাইমার সাউন্ড', 'Focus Timer Chime')}</strong>
            <small>{t(lang, 'সেশন শেষ হলে মৃদু শব্দ বাজবে', 'Gentle chime when a focus session finishes')}</small>
          </div>
          <button type="button" className={`table-btn ${profile.soundEnabled ? 'ok' : ''}`} onClick={() => void toggleSound()}>
            {profile.soundEnabled ? t(lang, 'চালু', 'On') : t(lang, 'বন্ধ', 'Off')}
          </button>
        </div>
        <div className="im-setting-row">
          <div>
            <strong>{t(lang, 'অনবোর্ডিং আবার দেখুন', 'Replay Onboarding')}</strong>
            <small>{t(lang, 'পরিচিতি ও মূল লক্ষ্য আপডেট করুন', 'Review introduction and primary goal')}</small>
          </div>
          <button type="button" className="table-btn" onClick={() => void replayOnboarding()}>
            <Compass size={13} /> {t(lang, 'খুলুন', 'Open')}
          </button>
        </div>
      </div>

      <div className="panel">
        <span className="eyebrow">WEB PLATFORM LIMITATIONS</span>
        <h3><Info size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'ওয়েবে যে ফিচারগুলো পুরোপুরি কাজ করে না', 'Web Limitations (Compared to Kotlin App)')}</h3>
        <div className="im-limitation-list">
          {WEB_LIMITATIONS.map((lim) => (
            <div key={lim.titleEn} className="im-lim-item">
              <strong>{t(lang, lim.titleBn, lim.titleEn)}</strong>
              <small>{t(lang, lim.descBn, lim.descEn)}</small>
            </div>
          ))}
        </div>
      </div>

      <div className="panel">
        <span className="eyebrow">PRIVACY &amp; LEGAL</span>
        <h3><FileText size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'নীতিমালা ও শর্তাবলি', 'Privacy Policy & Terms')}</h3>
        <div className="im-btn-row mt-12">
          <button type="button" className="secondary-btn" onClick={() => goTab('privacy')}>{t(lang, 'Privacy Policy পড়ুন', 'Privacy Policy')}</button>
          <button type="button" className="secondary-btn" onClick={() => goTab('terms')}>{t(lang, 'Terms of Use পড়ুন', 'Terms of Use')}</button>
        </div>
      </div>
    </div>
  );
}
