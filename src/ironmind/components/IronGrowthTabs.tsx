import { useMemo, useState, type FormEvent } from 'react';
import {
  Activity,
  Award,
  BookOpen,
  CheckCircle2,
  FileText,
  Heart,
  Lock,
  Plus,
  RefreshCw,
  Sparkles,
  Trash2,
} from 'lucide-react';
import lessonsRaw from '../../data/ironmindLessons.json';
import { XpConvertCard } from '../../components/XpConvertCard';
import {
  calculateHabitStreak,
  getLevelProgress,
  getTierForLevel,
  LEVEL_TIERS,
  todayIsoDate,
  uidShort,
  XP_RULES,
  type IronAffirmation,
  type IronBundle,
  type IronLang,
  type IronLesson,
  type IronProfileDoc,
  type IronWorkspaceDoc,
} from '../types';
import { IronBadgeArtwork } from './IronBadgeArtwork';

const LESSONS = lessonsRaw as IronLesson[];
const t = (lang: IronLang, bn: string, en: string) => (lang === 'bn' ? bn : en);

/* ==================== LEARNING (assets/lessons.json) ==================== */
export function IronLearningTab({
  bundle,
  lang,
  onUpdateWorkspace,
}: {
  bundle: IronBundle;
  lang: IronLang;
  onUpdateWorkspace: (next: IronWorkspaceDoc, xpDelta?: number, toastMsg?: string) => Promise<void>;
}) {
  const { workspace } = bundle;
  const [selectedCat, setSelectedCat] = useState('ALL');
  const [openId, setOpenId] = useState<string | null>(LESSONS[0]?.id || null);

  const categories = useMemo(() => ['ALL', ...new Set(LESSONS.map((l) => l.category))], []);
  const filtered = selectedCat === 'ALL' ? LESSONS : LESSONS.filter((l) => l.category === selectedCat);
  const doneSet = new Set(workspace.completedLessonIds);

  const markComplete = async (lessonId: string) => {
    if (doneSet.has(lessonId)) return;
    await onUpdateWorkspace(
      { ...workspace, completedLessonIds: [...workspace.completedLessonIds, lessonId] },
      XP_RULES.LESSON_COMPLETION,
      `+${XP_RULES.LESSON_COMPLETION} XP • ${t(lang, 'লেসন সম্পন্ন!', 'Lesson completed!')}`
    );
  };

  return (
    <div className="im-stack">
      <section className="panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">LEARNING LIBRARY • +{XP_RULES.LESSON_COMPLETION} XP / LESSON</span>
            <h3><BookOpen size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, '২০টি মাইন্ডসেট ও শৃঙ্খলা লেসন', '20 Discipline & Mindset Lessons')}</h3>
          </div>
          <span className="tag">{doneSet.size} / {LESSONS.length}</span>
        </div>
        <div className="progress progress-animated" style={{ marginBottom: 8 }}>
          <i style={{ width: `${Math.round((doneSet.size / Math.max(1, LESSONS.length)) * 100)}%` }} />
        </div>
        <div className="filter-tabs" style={{ flexWrap: 'wrap', marginTop: 10 }}>
          {categories.map((c) => (
            <button key={c} type="button" className={selectedCat === c ? 'active' : ''} onClick={() => setSelectedCat(c)}>
              {c === 'ALL' ? t(lang, 'সব', 'All') : c}
            </button>
          ))}
        </div>
      </section>

      <div className="im-stack">
        {filtered.map((lesson) => {
          const isOpen = openId === lesson.id;
          const isDone = doneSet.has(lesson.id);
          return (
            <article key={lesson.id} className="panel">
              <div
                className="im-card-top"
                onClick={() => setOpenId(isOpen ? null : lesson.id)}
                role="button"
                tabIndex={0}
                style={{ cursor: 'pointer' }}
              >
                <div>
                  <span className="tag">{lesson.category} • {lesson.estimatedMinutes} min</span>
                  <h4>{isDone ? '✅ ' : ''}{t(lang, lesson.titleBn, lesson.titleEn)}</h4>
                </div>
                <span className="text-link">{isOpen ? t(lang, 'বন্ধ', 'Hide') : t(lang, 'পড়ুন', 'Read')}</span>
              </div>
              {isOpen && (
                <div className="im-lesson-body">
                  <p>{t(lang, lesson.bodyBn, lesson.bodyEn)}</p>
                  <div className="im-exercise-box">
                    <strong>{t(lang, 'আজকের অনুশীলন:', 'Practice Exercise:')}</strong>
                    <p>{t(lang, lesson.exerciseBn, lesson.exerciseEn)}</p>
                  </div>
                  <button
                    type="button"
                    className={isDone ? 'done-btn' : 'primary-btn'}
                    disabled={isDone}
                    onClick={() => void markComplete(lesson.id)}
                  >
                    <CheckCircle2 size={15} />
                    {isDone ? t(lang, 'সম্পন্ন হয়েছে', 'Completed') : t(lang, 'লেসন সম্পন্ন করুন (+২৫ XP)', 'Mark Complete (+25 XP)')}
                  </button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}

/* ==================== DAILY AFFIRMATIONS ==================== */
export function IronAffirmationsTab({
  bundle,
  lang,
  onUpdateProfile,
}: {
  bundle: IronBundle;
  lang: IronLang;
  onUpdateProfile: (next: IronProfileDoc, toastMsg?: string) => Promise<void>;
}) {
  const { profile } = bundle;
  const [filter, setFilter] = useState<'ALL' | 'FAVORITES' | IronAffirmation['category']>('ALL');
  const [spotOffset, setSpotOffset] = useState(0);
  const [quote, setQuote] = useState('');
  const [author, setAuthor] = useState('');
  const [category, setCategory] = useState<IronAffirmation['category']>('CUSTOM');

  const all = profile.affirmations;
  const featured = all.length > 0 ? all[(new Date().getDate() + spotOffset) % all.length] : null;
  const filtered = all.filter((a) =>
    filter === 'ALL' ? true : filter === 'FAVORITES' ? a.isFavorite : a.category === filter
  );

  const toggleFav = async (id: string) => {
    const next = all.map((a) => (a.id === id ? { ...a, isFavorite: !a.isFavorite } : a));
    await onUpdateProfile({ ...profile, affirmations: next });
  };

  const deleteAff = async (id: string) => {
    await onUpdateProfile({ ...profile, affirmations: all.filter((a) => a.id !== id) });
  };

  const addCustom = async (e: FormEvent) => {
    e.preventDefault();
    if (!quote.trim()) return;
    const item: IronAffirmation = {
      id: uidShort('aff'),
      quote: quote.trim(),
      author: author.trim() || profile.displayName,
      category,
      isFavorite: true,
      isUserCreated: true,
    };
    setQuote('');
    setAuthor('');
    await onUpdateProfile({ ...profile, affirmations: [item, ...all] }, t(lang, 'নতুন অ্যাফার্মেশন যোগ হয়েছে', 'Affirmation added'));
  };

  return (
    <div className="im-stack">
      {featured && (
        <section className="im-hero" style={{ background: 'linear-gradient(120deg,#125c42,#2a9a66)' }}>
          <div className="im-hero-left">
            <span className="eyebrow" style={{ color: '#c4f1d3' }}><Sparkles size={12} style={{ verticalAlign: 'middle' }} /> DAILY SPOTLIGHT</span>
            <h3 style={{ margin: '8px 0', lineHeight: 1.55 }}>“{featured.quote}”</h3>
            <small style={{ color: '#d7f4e0' }}>— {featured.author} • {featured.category}</small>
            <div className="im-btn-row mt-12">
              <button type="button" className="btn-white" onClick={() => setSpotOffset((v) => v + 1)}>
                <RefreshCw size={14} /> {t(lang, 'পরবর্তী উক্তি', 'Next Quote')}
              </button>
              <button type="button" className="btn-glass" onClick={() => void toggleFav(featured.id)}>
                <Heart size={14} fill={featured.isFavorite ? 'currentColor' : 'none'} />
                {featured.isFavorite ? t(lang, 'পছন্দ করা হয়েছে', 'Favorited') : t(lang, 'পছন্দ করুন', 'Favorite')}
              </button>
            </div>
          </div>
        </section>
      )}

      <section className="panel">
        <h4>{t(lang, 'নিজের অ্যাফার্মেশন লিখুন', 'Add Custom Affirmation')}</h4>
        <form onSubmit={(e) => void addCustom(e)} className="gc-form mt-12">
          <input value={quote} onChange={(e) => setQuote(e.target.value)} placeholder={t(lang, 'একটি অনুপ্রেরণামূলক বাক্য লিখুন...', 'Write an empowering statement...')} maxLength={240} required />
          <div className="im-inline-form">
            <input value={author} onChange={(e) => setAuthor(e.target.value)} placeholder={t(lang, 'লেখক (ঐচ্ছিক)', 'Author (optional)')} maxLength={60} />
            <select value={category} onChange={(e) => setCategory(e.target.value as IronAffirmation['category'])}>
              <option value="CUSTOM">Custom</option>
              <option value="DISCIPLINE">Discipline</option>
              <option value="MINDSET">Mindset</option>
              <option value="RESILIENCE">Resilience</option>
              <option value="FOCUS">Focus</option>
            </select>
            <button type="submit" className="primary-btn"><Plus size={15} /> {t(lang, 'যোগ', 'Add')}</button>
          </div>
        </form>
      </section>

      <div className="filter-tabs" style={{ flexWrap: 'wrap' }}>
        {(['ALL', 'FAVORITES', 'DISCIPLINE', 'MINDSET', 'RESILIENCE', 'FOCUS', 'CUSTOM'] as const).map((f) => (
          <button key={f} type="button" className={filter === f ? 'active' : ''} onClick={() => setFilter(f)}>{f}</button>
        ))}
      </div>

      <div className="im-card-grid">
        {filtered.map((a) => (
          <article key={a.id} className="panel">
            <p className="im-journal-body">“{a.quote}”</p>
            <div className="im-card-top" style={{ marginTop: 10 }}>
              <small className="muted">— {a.author} • {a.category}</small>
              <div style={{ display: 'flex', gap: 6 }}>
                <button type="button" className="table-btn" onClick={() => void toggleFav(a.id)}>
                  <Heart size={13} fill={a.isFavorite ? '#e0574a' : 'none'} color={a.isFavorite ? '#e0574a' : undefined} />
                </button>
                {a.isUserCreated && (
                  <button type="button" className="im-icon-del" onClick={() => void deleteAff(a.id)}><Trash2 size={13} /></button>
                )}
              </div>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}

/* ==================== ANALYTICS ==================== */
export function IronAnalyticsTab({ bundle, lang }: { bundle: IronBundle; lang: IronLang }) {
  const { profile, workspace, journal } = bundle;
  const today = todayIsoDate();

  const totalFocusMins = workspace.focusSessions.reduce((a, b) => a + b.minutes, 0);
  const completedTasks = workspace.tasks.filter((x) => x.done).length;
  const completedGoals = workspace.goals.filter((g) => g.completed).length;
  const completedChallenges = workspace.challenges.filter((c) => c.status === 'COMPLETED').length;
  const avgHabitRate = workspace.habits.length === 0
    ? 0
    : Math.round(workspace.habits.reduce((acc, h) => acc + calculateHabitStreak(h, today).completionRate, 0) / workspace.habits.length);

  const metrics = [
    { label: t(lang, 'অভ্যাস গড় ধারাবাহিকতা', 'Habit Avg Rate'), pct: avgHabitRate, text: `${avgHabitRate}%` },
    { label: t(lang, 'টাস্ক সম্পন্ন', 'Tasks Completed'), pct: workspace.tasks.length ? Math.round((completedTasks / workspace.tasks.length) * 100) : 0, text: `${completedTasks}/${workspace.tasks.length}` },
    { label: t(lang, 'লার্নিং লেসন', 'Lessons Completed'), pct: Math.round((workspace.completedLessonIds.length / LESSONS.length) * 100), text: `${workspace.completedLessonIds.length}/${LESSONS.length}` },
    { label: t(lang, 'লক্ষ্য সম্পন্ন', 'Goals Completed'), pct: workspace.goals.length ? Math.round((completedGoals / workspace.goals.length) * 100) : 0, text: `${completedGoals}/${workspace.goals.length}` },
  ];

  return (
    <div className="im-stack">
      <div className="stats-grid im-stats">
        <div className="stat-card"><div className="stat-top"><span>XP</span></div><strong>{profile.xp}</strong><div className="stat-foot">Level {profile.level}</div></div>
        <div className="stat-card"><div className="stat-top"><span>{t(lang, 'ফোকাস মিনিট', 'Focus Minutes')}</span></div><strong>{totalFocusMins}</strong><div className="stat-foot">{workspace.focusSessions.length} {t(lang, 'সেশন', 'sessions')}</div></div>
        <div className="stat-card"><div className="stat-top"><span>{t(lang, 'জার্নাল এন্ট্রি', 'Journal Logs')}</span></div><strong>{journal.entries.length}</strong><div className="stat-foot">{t(lang, 'ব্যক্তিগত', 'Private')}</div></div>
        <div className="stat-card"><div className="stat-top"><span>{t(lang, 'সম্পন্ন চ্যালেঞ্জ', 'Challenges Won')}</span></div><strong>{completedChallenges}</strong><div className="stat-foot">{workspace.challenges.length} {t(lang, 'মোট', 'total')}</div></div>
      </div>

      <section className="panel">
        <span className="eyebrow">PROGRESS SNAPSHOT</span>
        <h3><Activity size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'সামগ্রিক অগ্রগতি', 'Overall Discipline Breakdown')}</h3>
        <div className="im-stack mt-12">
          {metrics.map((m) => (
            <div key={m.label}>
              <div className="tree-progress"><span>{m.label}</span><b>{m.text}</b></div>
              <div className="progress progress-animated"><i style={{ width: `${m.pct}%` }} /></div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ==================== REWARDS & BADGES ==================== */
export function IronRewardsTab({
  bundle,
  lang,
  uid,
  userName,
  userEmail,
  notify,
  xpRefreshSeq = 0,
}: {
  bundle: IronBundle;
  lang: IronLang;
  uid: string;
  userName: string;
  userEmail: string;
  notify: (s: string) => void;
  xpRefreshSeq?: number;
}) {
  const { profile } = bundle;
  const tier = getTierForLevel(profile.level);
  const prog = getLevelProgress(profile.xp);

  return (
    <div className="im-stack">
      <XpConvertCard
        uid={uid}
        userName={userName}
        userEmail={userEmail}
        notify={notify}
        refreshTrigger={xpRefreshSeq}
      />

      <section className="mission-highlight">
        <div>
          <span className="eyebrow" style={{ color: '#c8f2d4' }}>IRONMIND LEVEL &amp; XP</span>
          <h2>{t(lang, tier.nameBn, tier.nameEn)} • Level {profile.level}</h2>
          <p>{profile.xp} XP • {prog.current}/{prog.required} XP {t(lang, 'পরবর্তী লেভেলে', 'to next level')}</p>
          <div className="progress progress-animated"><i style={{ width: `${Math.round(prog.ratio * 100)}%` }} /></div>
          <small>{t(lang, 'প্রতি ১,০০,০০০ XP = ৫০০ GreenCity কয়েন (দিনে সর্বোচ্চ ১,০০০ XP অর্জন, অ্যাডমিন অনুমোদনের পর কয়েন যোগ হয়)।', 'Every 100,000 XP converts to 500 GreenCity coins after admin approval (max 1,000 XP/day).')}</small>
        </div>
        <IronBadgeArtwork tier={tier} size={86} />
      </section>

      <section className="panel">
        <span className="eyebrow">BADGES</span>
        <h3><Award size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'অর্জিত ও লকড ব্যাজ', 'Achievement Badges')}</h3>
        <div className="badge-grid mt-12">
          {profile.badges.map((b) => {
            const unlocked = Boolean(b.unlockedAt);
            return (
              <div key={b.code} className={`badge-card ${unlocked ? '' : 'locked'}`}>
                <span>{unlocked ? '🛡️' : '🔒'}</span>
                <b>{t(lang, b.titleBn, b.titleEn)}</b>
                <small>{t(lang, b.descriptionBn, b.descriptionEn)}</small>
                <span className="tag">Lv {b.requiredLevel}+</span>
              </div>
            );
          })}
        </div>
      </section>

      <section className="panel">
        <span className="eyebrow">TIER ROADMAP</span>
        <div className="im-card-grid mt-12">
          {LEVEL_TIERS.map((tr) => (
            <div key={tr.type} className="im-tier-row">
              <IronBadgeArtwork tier={tr} size={42} />
              <div>
                <strong>{t(lang, tr.nameBn, tr.nameEn)} (Lv {tr.minLevel}{tr.maxLevel > 100 ? '+' : `–${tr.maxLevel}`})</strong>
                <small className="muted" style={{ display: 'block' }}>{t(lang, tr.subtitleBn, tr.subtitleEn)}</small>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ==================== PRIVACY POLICY & TERMS ==================== */
export function IronPrivacyTab({ lang }: { lang: IronLang }) {
  return (
    <article className="panel im-legal">
      <span className="eyebrow">IRONMIND • PRIVACY POLICY</span>
      <h3><Lock size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'গোপনীয়তা নীতিমালা', 'Privacy Policy')}</h3>
      <p>{t(lang, 'IronMind আপনার ব্যক্তিগত অভ্যাস, জার্নাল, লক্ষ্য, সেল্ফ-কন্ট্রোল লগ ও ধর্মীয় সময়সূচি শুধুমাত্র আপনার নিজের Firebase অ্যাকাউন্টের অধীনে users/{uid}/ironmind/ পাথে সংরক্ষণ করে।', 'Your IronMind habits, journal entries, goals, self-control logs, and faith preferences are stored strictly under users/{uid}/ironmind/ in Firestore.')}</p>
      <ul>
        <li>{t(lang, 'শুধুমাত্র আপনি (অ্যাকাউন্টের মালিক) এই ডেটা পড়তে ও লিখতে পারেন। অ্যাডমিন অ্যাকাউন্টেরও এতে অ্যাক্সেস নেই।', 'Only the signed-in account owner can read or write this data. Even administrators cannot view it.')}</li>
        <li>{t(lang, 'IronMind-এ কোনো AdMob বা বিজ্ঞাপন SDK নেই।', 'No AdMob or third-party ad tracking SDKs are included in IronMind.')}</li>
        <li>{t(lang, 'GPS অবস্থান কেবল আপনি নিজে "GPS ব্যবহার" বাটনে চাপলে নেওয়া হয়; ডিফল্টভাবে বন্ধ থাকে।', 'GPS coordinates are requested only when you explicitly click "Use GPS".')}</li>
        <li>{t(lang, 'কোনো ব্যক্তিগত তথ্য অন্য কোনো ব্যবহারকারী বা বাইরের প্রতিষ্ঠানের কাছে বিক্রি বা শেয়ার করা হয় না।', 'Your personal logs are never sold or shared with other users.')}</li>
      </ul>
    </article>
  );
}

export function IronTermsTab({ lang }: { lang: IronLang }) {
  return (
    <article className="panel im-legal">
      <span className="eyebrow">IRONMIND • TERMS OF USE</span>
      <h3><FileText size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'ব্যবহারের শর্তাবলি', 'Terms of Use')}</h3>
      <p>{t(lang, 'IronMind একটি ব্যক্তিগত আত্মউন্নয়ন ও শৃঙ্খলা সহায়ক টুল। এটি চিকিৎসা, মানসিক স্বাস্থ্যসেবা বা পেশাদার পরামর্শের বিকল্প নয়।', 'IronMind is a personal self-discipline and productivity tool. It is not medical or psychological advice.')}</p>
      <ul>
        <li>{t(lang, 'দিনে সর্বোচ্চ ১,০০০ XP অর্জন করা যায়। প্রতি ১,০০,০০০ XP পূর্ণ হলে ৫০০ GreenCity কয়েনে কনভার্টের অনুরোধ করা যাবে; অ্যাডমিন অনুমোদনের পর কয়েন যোগ হবে, বাতিল হলে XP ফেরত দেওয়া হবে।', 'Up to 1,000 XP can be earned per day. Every full 100,000 XP can be requested for conversion to 500 GreenCity coins; coins are credited upon admin approval and XP is refunded if rejected.')}</li>
        <li>{t(lang, 'নামাজের সময় NOAA অ্যাস্ট্রোনমিক্যাল সূত্র অনুযায়ী হিসাব করা হয়; স্থানীয় মসজিদ বা ইসলামিক ফাউন্ডেশনের সাথে সামান্য পার্থক্য থাকতে পারে।', 'Prayer times are calculated via astronomical formulas; slight local variations may apply.')}</li>
        <li>{t(lang, 'ওয়েব ব্রাউজারের সীমাবদ্ধতার কারণে বন্ধ অ্যাপে অ্যালার্ম বা নেটিভ বায়োমেট্রিক লক এখানে কার্যকর নয়।', 'Due to standard web browser constraints, closed-app alarms and native biometric locks are not provided.')}</li>
      </ul>
    </article>
  );
}
