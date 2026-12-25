import { useEffect, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  NotebookPen,
  Phone,
  RefreshCcw,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Wind,
} from 'lucide-react';
import {
  daysBetweenIso,
  todayIsoDate,
  uidShort,
  XP_RULES,
  type IronBundle,
  type IronJournalDoc,
  type IronJournalEntry,
  type IronLang,
  type IronWorkspaceDoc,
} from '../types';

const t = (lang: IronLang, bn: string, en: string) => (lang === 'bn' ? bn : en);

/* ==================== JOURNAL ==================== */
export function IronJournalTab({
  bundle,
  lang,
  onUpdateJournal,
}: {
  bundle: IronBundle;
  lang: IronLang;
  onUpdateJournal: (next: IronJournalDoc, xpDelta?: number, toastMsg?: string) => Promise<void>;
}) {
  const { journal } = bundle;
  const today = todayIsoDate();
  const [title, setTitle] = useState('');
  const [mood, setMood] = useState<IronJournalEntry['mood']>('good');
  const [body, setBody] = useState('');
  const [gratitude, setGratitude] = useState('');
  const [isWeeklyReview, setIsWeeklyReview] = useState(false);

  const saveEntry = async (e: FormEvent) => {
    e.preventDefault();
    if (!body.trim()) return;
    const entry: IronJournalEntry = {
      id: uidShort('jrn'),
      date: today,
      mood,
      title: title.trim() || (isWeeklyReview ? t(lang, 'সাপ্তাহিক পর্যালোচনা', 'Weekly Review') : t(lang, 'দৈনিক জার্নাল', 'Daily Entry')),
      body: body.trim(),
      gratitude: gratitude.trim(),
      isWeeklyReview,
      createdAt: new Date().toISOString(),
    };
    const alreadyLoggedToday = journal.entries.some((x) => x.date === today && x.isWeeklyReview === isWeeklyReview);
    const xp = alreadyLoggedToday ? 0 : isWeeklyReview ? XP_RULES.WEEKLY_REVIEW : XP_RULES.JOURNAL_DAILY_LOG;
    setTitle('');
    setBody('');
    setGratitude('');
    setIsWeeklyReview(false);
    await onUpdateJournal(
      { entries: [entry, ...journal.entries].slice(0, 150), updatedAt: new Date().toISOString() },
      xp,
      xp > 0 ? `+${xp} XP • ${t(lang, 'জার্নাল সংরক্ষিত হয়েছে!', 'Journal entry saved!')}` : t(lang, 'জার্নাল সংরক্ষিত হয়েছে', 'Journal entry saved')
    );
  };

  const removeEntry = async (id: string) => {
    await onUpdateJournal({
      entries: journal.entries.filter((x) => x.id !== id),
      updatedAt: new Date().toISOString(),
    });
  };

  const moodMeta: Record<IronJournalEntry['mood'], { emoji: string; bn: string; en: string }> = {
    great: { emoji: '😊', bn: 'দারুণ', en: 'Great' },
    good: { emoji: '🙂', bn: 'ভালো', en: 'Good' },
    calm: { emoji: '😌', bn: 'শান্ত', en: 'Calm' },
    stressed: { emoji: '😓', bn: 'চাপে আছি', en: 'Stressed' },
    low: { emoji: '😔', bn: 'মন খারাপ', en: 'Low' },
  };

  return (
    <div className="im-stack">
      <section className="panel">
        <span className="eyebrow">PRIVATE JOURNAL • +{XP_RULES.JOURNAL_DAILY_LOG} XP DAILY • +{XP_RULES.WEEKLY_REVIEW} XP WEEKLY REVIEW</span>
        <h3><NotebookPen size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'আজকের অনুভূতি ও চিন্তা লিখুন', 'Write Your Daily Reflection')}</h3>
        <form onSubmit={(e) => void saveEntry(e)} className="gc-form mt-12">
          <div className="im-mood-row">
            {(Object.keys(moodMeta) as IronJournalEntry['mood'][]).map((k) => (
              <button
                key={k}
                type="button"
                className={`im-mood-btn ${mood === k ? 'active' : ''}`}
                onClick={() => setMood(k)}
              >
                <span>{moodMeta[k].emoji}</span>
                <small>{t(lang, moodMeta[k].bn, moodMeta[k].en)}</small>
              </button>
            ))}
          </div>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t(lang, 'শিরোনাম (ঐচ্ছিক)', 'Title (optional)')} maxLength={80} />
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value)}
            placeholder={t(lang, 'আজ কী ভালো হয়েছে, কী চ্যালেঞ্জ ছিল, কী শিখলেন...', 'What went well today, what challenged you, what did you learn...')}
            rows={4}
            maxLength={1500}
            required
          />
          <input
            value={gratitude}
            onChange={(e) => setGratitude(e.target.value)}
            placeholder={t(lang, 'আজকের কৃতজ্ঞতা (ঐচ্ছিক)', 'One thing you are grateful for (optional)')}
            maxLength={240}
          />
          <label className="checkbox-row">
            <input type="checkbox" checked={isWeeklyReview} onChange={(e) => setIsWeeklyReview(e.target.checked)} />
            <span>{t(lang, 'এটি একটি সাপ্তাহিক পর্যালোচনা (+৩৫ XP)', 'Mark as Weekly Review (+35 XP)')}</span>
          </label>
          <button type="submit" className="primary-btn"><CheckCircle2 size={15} /> {t(lang, 'জার্নাল সেভ করুন', 'Save Entry')}</button>
        </form>
      </section>

      <div className="im-stack">
        {journal.entries.length === 0 ? (
          <div className="panel empty-state">
            <div className="side-illustration">📓</div>
            <p className="muted">{t(lang, 'এখনো কোনো জার্নাল এন্ট্রি নেই। আপনার সব লেখা সম্পূর্ণ ব্যক্তিগত।', 'No entries yet. Everything you write stays strictly private.')}</p>
          </div>
        ) : (
          journal.entries.map((entry) => (
            <article key={entry.id} className="panel">
              <div className="im-card-top">
                <div>
                  <span className="tag">{moodMeta[entry.mood].emoji} {entry.date}{entry.isWeeklyReview ? ' • Weekly' : ''}</span>
                  <h4>{entry.title}</h4>
                </div>
                <button type="button" className="im-icon-del" onClick={() => void removeEntry(entry.id)}><Trash2 size={14} /></button>
              </div>
              <p className="im-journal-body">{entry.body}</p>
              {entry.gratitude && (
                <div className="im-gratitude-chip">🙏 {entry.gratitude}</div>
              )}
            </article>
          ))
        )}
      </div>
    </div>
  );
}

/* ==================== SELF-CONTROL TRACKER ==================== */
export function IronSelfControlTab({
  bundle,
  lang,
  onUpdateWorkspace,
}: {
  bundle: IronBundle;
  lang: IronLang;
  onUpdateWorkspace: (next: IronWorkspaceDoc, xpDelta?: number, toastMsg?: string) => Promise<void>;
}) {
  const { workspace } = bundle;
  const sc = workspace.selfControl;
  const today = todayIsoDate();
  const cleanDays = Math.max(0, daysBetweenIso(sc.cleanStartDate || today, today));
  const checkedToday = sc.lastCleanCheckinDate === today;

  const [habitName, setHabitName] = useState(sc.habitName || 'Self-Control Journey');
  const [showRelapse, setShowRelapse] = useState(false);
  const [trigger, setTrigger] = useState('');
  const [lesson, setLesson] = useState('');

  const saveLabel = async () => {
    await onUpdateWorkspace(
      { ...workspace, selfControl: { ...sc, habitName: habitName.trim() || 'Self-Control Journey' } },
      0,
      t(lang, 'সংরক্ষিত হয়েছে', 'Saved')
    );
  };

  const checkinCleanDay = async () => {
    if (checkedToday) return;
    const best = Math.max(sc.bestStreakDays, cleanDays);
    await onUpdateWorkspace(
      { ...workspace, selfControl: { ...sc, lastCleanCheckinDate: today, bestStreakDays: best } },
      XP_RULES.SELF_CONTROL_CLEAN_DAY,
      `+${XP_RULES.SELF_CONTROL_CLEAN_DAY} XP • ${t(lang, 'আজকের ক্লিন ডে লগ সম্পন্ন!', 'Clean day logged!')}`
    );
  };

  const logRelapse = async (e: FormEvent) => {
    e.preventDefault();
    const best = Math.max(sc.bestStreakDays, cleanDays);
    const nextRelapses = [
      { id: uidShort('rel'), date: today, trigger: trigger.trim() || '-', lesson: lesson.trim() || '-' },
      ...sc.relapses,
    ].slice(0, 50);
    setTrigger('');
    setLesson('');
    setShowRelapse(false);
    await onUpdateWorkspace(
      {
        ...workspace,
        selfControl: {
          ...sc,
          cleanStartDate: today,
          lastCleanCheckinDate: '',
          bestStreakDays: best,
          relapses: nextRelapses,
        },
      },
      0,
      t(lang, 'কোনো লজ্জা নেই—আবার নতুন করে শুরু হলো।', 'No shame — fresh start logged.')
    );
  };

  return (
    <div className="im-stack">
      <section className="im-hero" style={{ background: 'linear-gradient(120deg,#0c4f3d,#1c7f5a)' }}>
        <div className="im-hero-left">
          <span className="eyebrow" style={{ color: '#c4f1d3' }}>SELF-CONTROL TRACKER</span>
          <h2 style={{ margin: '6px 0' }}>{cleanDays} {t(lang, 'দিন', 'Days')}</h2>
          <p>{sc.habitName} • {t(lang, 'সেরা রেকর্ড', 'Best streak')}: <b>{Math.max(sc.bestStreakDays, cleanDays)} {t(lang, 'দিন', 'days')}</b></p>
          <div className="im-btn-row mt-12">
            <button type="button" className="btn-white" disabled={checkedToday} onClick={() => void checkinCleanDay()}>
              <CheckCircle2 size={15} />
              {checkedToday ? t(lang, 'আজ ক্লিন ডে লগ হয়েছে', 'Logged today') : t(lang, 'ক্লিন ডে চেক-ইন (+২৫ XP)', 'Log Clean Day (+25 XP)')}
            </button>
            <button type="button" className="btn-glass" onClick={() => setShowRelapse((v) => !v)}>
              <RefreshCcw size={14} /> {t(lang, 'রিসেট / লগ লিখুন', 'Log Reset')}
            </button>
          </div>
        </div>
      </section>

      <section className="panel">
        <h4>{t(lang, 'যে অভ্যাসটি নিয়ন্ত্রণ করছেন', 'Habit You Are Mastering')}</h4>
        <div className="bill-helper mt-12">
          <input value={habitName} onChange={(e) => setHabitName(e.target.value)} maxLength={80} />
          <button type="button" className="table-btn ok" onClick={() => void saveLabel()}>{t(lang, 'সেভ', 'Save')}</button>
        </div>
      </section>

      {showRelapse && (
        <section className="panel danger-zone-box">
          <h4>{t(lang, 'নিজেকে দোষ নয়—ট্রিগার লিখে আবার এগিয়ে যান', 'Reflect Without Shame & Restart')}</h4>
          <form onSubmit={(e) => void logRelapse(e)} className="gc-form mt-12">
            <label>
              <span>{t(lang, 'কী কারণে চাপ বা ট্রিগার তৈরি হয়েছিল?', 'What triggered this moment?')}</span>
              <input value={trigger} onChange={(e) => setTrigger(e.target.value)} placeholder={t(lang, 'যেমন: রাত জাগা, একাকিত্ব, চাপ', 'e.g., late night, boredom, stress')} maxLength={140} />
            </label>
            <label>
              <span>{t(lang, 'পরের বার কী করবেন?', 'What will you adjust next time?')}</span>
              <input value={lesson} onChange={(e) => setLesson(e.target.value)} maxLength={180} />
            </label>
            <button type="submit" className="primary-btn">{t(lang, 'নতুন শুরু সংরক্ষণ করুন', 'Save Reflection & Reset Counter')}</button>
          </form>
        </section>
      )}

      {sc.relapses.length > 0 && (
        <section className="panel">
          <h4>{t(lang, 'পূর্ববর্তী ট্রিগার নোট', 'Past Trigger Notes')}</h4>
          <div className="im-list mt-12">
            {sc.relapses.slice(0, 10).map((r) => (
              <div key={r.id} className="im-list-row compact">
                <div className="im-row-body">
                  <strong>{r.date} — {r.trigger}</strong>
                  <small>{r.lesson}</small>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}

/* ==================== EMERGENCY URGE SUPPORT ==================== */
export function IronEmergencyUrgeTab({ bundle, lang }: { bundle: IronBundle; lang: IronLang }) {
  const { profile } = bundle;
  const [step, setStep] = useState(1); // 1: Breath 4-7-8, 2: Delay 5min, 3: 5-4-3-2-1 Grounding, 4: Distraction, 5: Trusted Contact, 6: Complete
  const [phaseIdx, setPhaseIdx] = useState(0); // 0=Inhale(4), 1=Hold(7), 2=Exhale(8)
  const [delaySec, setDelaySec] = useState(300);
  const [delayActive, setDelayActive] = useState(false);

  const phases = [
    { labelBn: 'শ্বাস নিন (৪ সে.)', labelEn: 'Inhale (4s)', sec: 4, scale: 1.18 },
    { labelBn: 'ধরে রাখুন (৭ সে.)', labelEn: 'Hold (7s)', sec: 7, scale: 1.18 },
    { labelBn: 'ধীরে ছাড়ুন (৮ সে.)', labelEn: 'Exhale (8s)', sec: 8, scale: 0.9 },
  ];

  useEffect(() => {
    if (step !== 1) return;
    const ms = phases[phaseIdx].sec * 1000;
    const id = window.setTimeout(() => setPhaseIdx((p) => (p + 1) % 3), ms);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, phaseIdx]);

  useEffect(() => {
    if (!delayActive || step !== 2) return;
    const id = window.setInterval(() => {
      setDelaySec((s) => {
        if (s <= 1) {
          setDelayActive(false);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(id);
  }, [delayActive, step]);

  const dMin = String(Math.floor(delaySec / 60)).padStart(2, '0');
  const dSec = String(delaySec % 60).padStart(2, '0');

  return (
    <div className="panel im-urge-shell">
      <div className="im-onboard-steps">
        {[1, 2, 3, 4, 5, 6].map((i) => (
          <span key={i} className={`im-step-dot ${step >= i ? 'active' : ''}`} />
        ))}
      </div>

      {step === 1 && (
        <div className="im-urge-body">
          <span className="eyebrow">STEP 1 • 4-7-8 BREATHING</span>
          <h3><Wind size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'ধীরে শ্বাস নিন ও নিজেকে শান্ত করুন', 'Breathe Slow & Reset Your Nervous System')}</h3>
          <div className="im-breath-ring" style={{ transform: `scale(${phases[phaseIdx].scale})` }}>
            <strong>{t(lang, phases[phaseIdx].labelBn, phases[phaseIdx].labelEn)}</strong>
          </div>
          <button type="button" className="primary-btn" onClick={() => setStep(2)}>
            {t(lang, 'পরবর্তী: ৫-মিনিট বিরতি', 'Next: 5-Minute Delay')}
          </button>
        </div>
      )}

      {step === 2 && (
        <div className="im-urge-body">
          <span className="eyebrow">STEP 2 • 5-MINUTE DELAY</span>
          <h3>{t(lang, '৫ মিনিট অপেক্ষা করুন—আবেগের ঢেউ কমে যাবে', 'Wait 5 Minutes — The Wave Will Pass')}</h3>
          <div className="im-timer-ring"><strong>{dMin}:{dSec}</strong></div>
          <div className="im-btn-row" style={{ justifyContent: 'center' }}>
            <button type="button" className="primary-btn" onClick={() => setDelayActive((v) => !v)}>
              {delayActive ? t(lang, 'বিরতি', 'Pause') : t(lang, 'টাইমার চালান', 'Start Delay Timer')}
            </button>
            <button type="button" className="secondary-btn" onClick={() => setStep(3)}>
              {t(lang, 'পরবর্তী ধাপ', 'Next Step')}
            </button>
          </div>
        </div>
      )}

      {step === 3 && (
        <div className="im-urge-body">
          <span className="eyebrow">STEP 3 • 5-4-3-2-1 GROUNDING</span>
          <h3>{t(lang, 'বর্তমান মুহূর্তে ফিরে আসুন', 'Anchor Yourself Right Now')}</h3>
          <div className="im-ground-list">
            <div><b>5</b><span>{t(lang, 'চারপাশে ৫টি জিনিস দেখুন', 'Name 5 things you can see')}</span></div>
            <div><b>4</b><span>{t(lang, '৪টি জিনিস স্পর্শ করে অনুভব করুন', 'Notice 4 things you can touch')}</span></div>
            <div><b>3</b><span>{t(lang, '৩টি শব্দ শুনুন', 'Listen for 3 distinct sounds')}</span></div>
            <div><b>2</b><span>{t(lang, '২টি গন্ধ লক্ষ্য করুন', 'Notice 2 scents around you')}</span></div>
            <div><b>1</b><span>{t(lang, '১টি ইতিবাচক স্বাদ বা গভীর শ্বাস নিন', 'Take 1 calm breath or sip of water')}</span></div>
          </div>
          <button type="button" className="primary-btn" onClick={() => setStep(4)}>{t(lang, 'পরবর্তী: মনোযোগ ঘোরান', 'Next: Healthy Distractions')}</button>
        </div>
      )}

      {step === 4 && (
        <div className="im-urge-body">
          <span className="eyebrow">STEP 4 • REDIRECT ENERGY</span>
          <h3>{t(lang, 'এখনই এই ছোট কাজগুলোর একটি করুন', 'Pick One Action Right Now')}</h3>
          <div className="im-ground-list">
            <div><b>1</b><span>{t(lang, '১ গ্লাস ঠান্ডা পানি পান করুন', 'Drink a glass of cold water')}</span></div>
            <div><b>2</b><span>{t(lang, 'ফোন অন্য রুমে রেখে ৫ মিনিট হাঁটুন', 'Leave your phone & walk for 5 minutes')}</span></div>
            <div><b>3</b><span>{t(lang, '১০টি পুশ-আপ বা স্ট্রেচ করুন', 'Do 10 push-ups or gentle stretches')}</span></div>
            <div><b>4</b><span>{t(lang, 'মুখে ঠান্ডা পানি দিন বা অযু করুন', 'Splash cold water on your face')}</span></div>
          </div>
          <button type="button" className="primary-btn" onClick={() => setStep(5)}>{t(lang, 'পরবর্তী: বিশ্বস্ত যোগাযোগ', 'Next: Trusted Support')}</button>
        </div>
      )}

      {step === 5 && (
        <div className="im-urge-body">
          <span className="eyebrow">STEP 5 • TRUSTED SUPPORT</span>
          <h3><Phone size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'একা লড়াই করবেন না', 'You Do Not Have to Face It Alone')}</h3>
          {profile.trustedContactName || profile.trustedContactPhone ? (
            <div className="panel" style={{ maxWidth: 360, margin: '12px auto' }}>
              <strong>{profile.trustedContactName || t(lang, 'বিশ্বস্ত ব্যক্তি', 'Trusted Contact')}</strong>
              <p className="muted">{profile.trustedContactPhone}</p>
            </div>
          ) : (
            <p className="muted">{t(lang, 'IronMind Profile থেকে একজন বিশ্বস্ত ব্যক্তির নাম ও নম্বর যুক্ত করতে পারেন।', 'Add a trusted contact in IronMind Profile anytime.')}</p>
          )}
          <button type="button" className="primary-btn" onClick={() => setStep(6)}>{t(lang, 'সম্পন্ন করুন', 'Finish Check-In')}</button>
        </div>
      )}

      {step === 6 && (
        <div className="im-urge-body">
          <div className="im-onboard-icon"><ShieldCheck size={34} /></div>
          <h3>{t(lang, 'সাবাশ! আপনি নিজেকে সামলে নিয়েছেন', 'Strong Hold — You Got Through It')}</h3>
          <p className="muted">{t(lang, 'প্রতিবার আপনি আবেগের বদলে সচেতন সিদ্ধান্ত নিলে আপনার মানসিক শক্তি আরও দৃঢ় হয়।', 'Every pause builds real mental resilience.')}</p>
          <button type="button" className="primary-btn" onClick={() => setStep(1)}>
            <ShieldAlert size={15} /> {t(lang, 'আবার শুরু থেকে খুলুন', 'Restart Protocol')}
          </button>
        </div>
      )}
    </div>
  );
}
