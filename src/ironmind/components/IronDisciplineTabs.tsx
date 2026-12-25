import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  CalendarClock,
  Check,
  CheckCircle2,
  Flame,
  Info,
  ListChecks,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Target,
  Timer,
  Trash2,
  Trophy,
} from 'lucide-react';
import { playHarvestSound } from '../../lib/natureAudio';
import { CHALLENGE_PRESETS } from '../data';
import {
  calculateHabitStreak,
  todayIsoDate,
  uidShort,
  XP_RULES,
  type IronBundle,
  type IronHabit,
  type IronLang,
  type IronRoutineItem,
  type IronTask,
  type IronWorkspaceDoc,
} from '../types';

interface DisciplineProps {
  bundle: IronBundle;
  lang: IronLang;
  onUpdateWorkspace: (next: IronWorkspaceDoc, xpDelta?: number, toastMsg?: string) => Promise<void>;
}

const t = (lang: IronLang, bn: string, en: string) => (lang === 'bn' ? bn : en);

/* ==================== HABIT TRACKER ==================== */
export function IronHabitsTab({ bundle, lang, onUpdateWorkspace }: DisciplineProps) {
  const { workspace } = bundle;
  const today = todayIsoDate();
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Discipline');
  const [grace, setGrace] = useState(1);

  const addHabit = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const habit: IronHabit = {
      id: uidShort('hab'),
      title: title.trim(),
      category,
      graceDaysAllowed: Math.max(0, Math.min(3, grace)),
      targetDaysPerWeek: 7,
      logs: [],
      createdAt: new Date().toISOString(),
    };
    setTitle('');
    await onUpdateWorkspace(
      { ...workspace, habits: [habit, ...workspace.habits] },
      0,
      t(lang, 'নতুন অভ্যাস যোগ হয়েছে', 'Habit added')
    );
  };

  const toggleToday = async (habitId: string) => {
    let addedXp = 0;
    const nextHabits = workspace.habits.map((h) => {
      if (h.id !== habitId) return h;
      const done = h.logs.includes(today);
      if (done) {
        return { ...h, logs: h.logs.filter((d) => d !== today) };
      }
      addedXp = XP_RULES.HABIT_COMPLETION;
      return { ...h, logs: [...h.logs, today] };
    });
    await onUpdateWorkspace(
      { ...workspace, habits: nextHabits },
      addedXp,
      addedXp > 0 ? `+${addedXp} XP • ${t(lang, 'আজকের অভ্যাস সম্পন্ন!', 'Habit completed!')}` : t(lang, 'চিহ্ন সরানো হয়েছে', 'Checkmark removed')
    );
  };

  const removeHabit = async (habitId: string) => {
    await onUpdateWorkspace(
      { ...workspace, habits: workspace.habits.filter((h) => h.id !== habitId) },
      0,
      t(lang, 'অভ্যাস মুছে ফেলা হয়েছে', 'Habit removed')
    );
  };

  const weekDays = Array.from({ length: 7 }, (_, i) => {
    const dt = new Date();
    dt.setDate(dt.getDate() - (6 - i));
    return {
      iso: `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`,
      label: dt.toLocaleDateString(lang === 'bn' ? 'bn-BD' : 'en-US', { weekday: 'short' }).slice(0, 2),
    };
  });

  return (
    <div className="im-stack">
      <section className="panel">
        <span className="eyebrow">HABIT TRACKER • +{XP_RULES.HABIT_COMPLETION} XP / CHECK-IN</span>
        <h3><Flame size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'নতুন অভ্যাস যোগ করুন', 'Add a New Habit')}</h3>
        <form onSubmit={(e) => void addHabit(e)} className="gc-form im-inline-form mt-12">
          <input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder={t(lang, 'যেমন: প্রতিদিন ২০ মিনিট পড়া', 'e.g., Read 20 minutes daily')}
            maxLength={80}
            required
          />
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="Discipline">{t(lang, 'শৃঙ্খলা', 'Discipline')}</option>
            <option value="Health">{t(lang, 'স্বাস্থ্য', 'Health')}</option>
            <option value="Focus">{t(lang, 'ফোকাস', 'Focus')}</option>
            <option value="Faith">{t(lang, 'আধ্যাত্মিকতা', 'Faith')}</option>
          </select>
          <select value={grace} onChange={(e) => setGrace(Number(e.target.value))} title="Grace days">
            <option value={0}>{t(lang, '০ গ্রেস ডে', '0 grace days')}</option>
            <option value={1}>{t(lang, '১ গ্রেস ডে', '1 grace day')}</option>
            <option value={2}>{t(lang, '২ গ্রেস ডে', '2 grace days')}</option>
          </select>
          <button type="submit" className="primary-btn"><Plus size={15} /> {t(lang, 'যোগ করুন', 'Add')}</button>
        </form>
      </section>

      {workspace.habits.length === 0 ? (
        <div className="panel empty-state">
          <div className="side-illustration">🔥</div>
          <h3>{t(lang, 'এখনো কোনো অভ্যাস নেই', 'No habits yet')}</h3>
          <p className="muted">{t(lang, 'উপরের ফর্মে একটি ছোট, বাস্তবসম্মত অভ্যাস দিয়ে শুরু করুন।', 'Start small with one achievable daily habit above.')}</p>
        </div>
      ) : (
        <div className="im-card-grid">
          {workspace.habits.map((habit) => {
            const st = calculateHabitStreak(habit, today);
            const doneToday = habit.logs.includes(today);
            return (
              <article key={habit.id} className={`panel im-habit-card ${doneToday ? 'done' : ''}`}>
                <div className="im-card-top">
                  <div>
                    <span className="tag">{habit.category}</span>
                    <h4>{habit.title}</h4>
                  </div>
                  <button type="button" className="im-icon-del" onClick={() => void removeHabit(habit.id)} aria-label="Delete">
                    <Trash2 size={14} />
                  </button>
                </div>
                <div className="im-streak-strip">
                  <span><Flame size={13} /> {t(lang, 'স্ট্রিক', 'Streak')}: <b>{st.currentStreak}</b></span>
                  <span>{t(lang, 'সেরা', 'Best')}: <b>{st.bestStreak}</b></span>
                  <span>{t(lang, 'হার', 'Rate')}: <b>{st.completionRate}%</b></span>
                </div>
                <div className="im-week-dots">
                  {weekDays.map((wd) => {
                    const hit = habit.logs.includes(wd.iso);
                    return (
                      <span key={wd.iso} className={`im-day-pill ${hit ? 'hit' : ''} ${wd.iso === today ? 'today' : ''}`}>
                        {wd.label}
                      </span>
                    );
                  })}
                </div>
                <div className="progress progress-animated progress-mini">
                  <i style={{ width: `${st.completionRate}%` }} />
                </div>
                <p className="im-support-msg">{t(lang, st.supportiveMessageBn, st.supportiveMessageEn)}</p>
                <button
                  type="button"
                  className={doneToday ? 'done-btn' : 'primary-btn full'}
                  onClick={() => void toggleToday(habit.id)}
                >
                  <CheckCircle2 size={15} />
                  {doneToday ? t(lang, 'আজ সম্পন্ন হয়েছে ✓', 'Completed Today ✓') : t(lang, 'আজ সম্পন্ন করুন (+১৫ XP)', 'Check In Today (+15 XP)')}
                </button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

/* ==================== TASKS ==================== */
export function IronTasksTab({ bundle, lang, onUpdateWorkspace }: DisciplineProps) {
  const { workspace } = bundle;
  const [title, setTitle] = useState('');
  const [priority, setPriority] = useState<IronTask['priority']>('medium');
  const [dueDate, setDueDate] = useState(todayIsoDate());
  const [filter, setFilter] = useState<'all' | 'open' | 'done'>('all');

  const addTask = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const task: IronTask = {
      id: uidShort('tsk'),
      title: title.trim(),
      priority,
      dueDate,
      done: false,
      createdAt: new Date().toISOString(),
    };
    setTitle('');
    await onUpdateWorkspace(
      { ...workspace, tasks: [task, ...workspace.tasks] },
      0,
      t(lang, 'টাস্ক যোগ হয়েছে', 'Task added')
    );
  };

  const toggleTask = async (id: string) => {
    const nextTasks = workspace.tasks.map((tk) => (tk.id === id ? { ...tk, done: !tk.done } : tk));
    await onUpdateWorkspace({ ...workspace, tasks: nextTasks });
  };

  const deleteTask = async (id: string) => {
    await onUpdateWorkspace({ ...workspace, tasks: workspace.tasks.filter((tk) => tk.id !== id) });
  };

  const filtered = workspace.tasks.filter((tk) => (filter === 'all' ? true : filter === 'done' ? tk.done : !tk.done));

  return (
    <div className="im-stack">
      <section className="panel">
        <span className="eyebrow">TASK MANAGER</span>
        <h3><ListChecks size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'নতুন কাজ যোগ করুন', 'Add Task')}</h3>
        <form onSubmit={(e) => void addTask(e)} className="gc-form im-inline-form mt-12">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t(lang, 'কাজের শিরোনাম', 'Task title')} maxLength={120} required />
          <select value={priority} onChange={(e) => setPriority(e.target.value as IronTask['priority'])}>
            <option value="high">{t(lang, 'উচ্চ অগ্রাধিকার', 'High')}</option>
            <option value="medium">{t(lang, 'মাঝারি', 'Medium')}</option>
            <option value="low">{t(lang, 'সাধারণ', 'Low')}</option>
          </select>
          <input type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          <button type="submit" className="primary-btn"><Plus size={15} /> {t(lang, 'যোগ', 'Add')}</button>
        </form>
      </section>

      <div className="filter-tabs">
        <button type="button" className={filter === 'all' ? 'active' : ''} onClick={() => setFilter('all')}>{t(lang, 'সব', 'All')} ({workspace.tasks.length})</button>
        <button type="button" className={filter === 'open' ? 'active' : ''} onClick={() => setFilter('open')}>{t(lang, 'বাকি', 'Open')}</button>
        <button type="button" className={filter === 'done' ? 'active' : ''} onClick={() => setFilter('done')}>{t(lang, 'সম্পন্ন', 'Done')}</button>
      </div>

      <div className="panel">
        {filtered.length === 0 ? (
          <p className="muted" style={{ textAlign: 'center', margin: 18 }}>{t(lang, 'কোনো টাস্ক পাওয়া যায়নি।', 'No tasks in this view.')}</p>
        ) : (
          <div className="im-list">
            {filtered.map((tk) => (
              <div key={tk.id} className={`im-list-row ${tk.done ? 'done' : ''}`}>
                <button type="button" className={`im-check-box ${tk.done ? 'checked' : ''}`} onClick={() => void toggleTask(tk.id)}>
                  {tk.done ? <Check size={13} /> : null}
                </button>
                <div className="im-row-body">
                  <strong>{tk.title}</strong>
                  <small>{tk.dueDate || t(lang, 'তারিখ নেই', 'No date')}</small>
                </div>
                <span className={`status-pill ${tk.priority === 'high' ? 'rejected' : tk.priority === 'medium' ? 'pending' : 'approved'}`}>
                  {tk.priority}
                </span>
                <button type="button" className="im-icon-del" onClick={() => void deleteTask(tk.id)} aria-label="Delete">
                  <Trash2 size={14} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ==================== GOALS ==================== */
export function IronGoalsTab({ bundle, lang, onUpdateWorkspace }: DisciplineProps) {
  const { workspace } = bundle;
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState('Personal');
  const [targetDate, setTargetDate] = useState('');
  const [msDrafts, setMsDrafts] = useState<Record<string, string>>({});

  const addGoal = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const goal = {
      id: uidShort('gol'),
      title: title.trim(),
      category,
      targetDate,
      milestones: [],
      completed: false,
      createdAt: new Date().toISOString(),
    };
    setTitle('');
    setTargetDate('');
    await onUpdateWorkspace({ ...workspace, goals: [goal, ...workspace.goals] }, 0, t(lang, 'লক্ষ্য যুক্ত হয়েছে', 'Goal created'));
  };

  const addMilestone = async (goalId: string) => {
    const text = (msDrafts[goalId] || '').trim();
    if (!text) return;
    const nextGoals = workspace.goals.map((g) =>
      g.id === goalId
        ? { ...g, milestones: [...g.milestones, { id: uidShort('ms'), title: text, done: false }] }
        : g
    );
    setMsDrafts((p) => ({ ...p, [goalId]: '' }));
    await onUpdateWorkspace({ ...workspace, goals: nextGoals });
  };

  const toggleMilestone = async (goalId: string, msId: string) => {
    let xpDelta = 0;
    const nextGoals = workspace.goals.map((g) => {
      if (g.id !== goalId) return g;
      const ms = g.milestones.map((m) => {
        if (m.id !== msId) return m;
        if (!m.done) xpDelta += XP_RULES.GOAL_MILESTONE;
        return { ...m, done: !m.done };
      });
      const allDone = ms.length > 0 && ms.every((m) => m.done);
      if (allDone && !g.completed) xpDelta += XP_RULES.GOAL_COMPLETED;
      return { ...g, milestones: ms, completed: allDone };
    });
    await onUpdateWorkspace(
      { ...workspace, goals: nextGoals },
      xpDelta,
      xpDelta > 0 ? `+${xpDelta} XP • ${t(lang, 'মাইলস্টোন সম্পন্ন!', 'Milestone reached!')}` : undefined
    );
  };

  const removeGoal = async (goalId: string) => {
    await onUpdateWorkspace({ ...workspace, goals: workspace.goals.filter((g) => g.id !== goalId) });
  };

  return (
    <div className="im-stack">
      <section className="panel">
        <span className="eyebrow">GOALS • +{XP_RULES.GOAL_MILESTONE} XP / MILESTONE • +{XP_RULES.GOAL_COMPLETED} XP / GOAL</span>
        <h3><Target size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'নতুন লক্ষ্য তৈরি করুন', 'Create a Goal')}</h3>
        <form onSubmit={(e) => void addGoal(e)} className="gc-form im-inline-form mt-12">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t(lang, 'লক্ষ্যের নাম', 'Goal title')} maxLength={100} required />
          <select value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="Personal">{t(lang, 'ব্যক্তিগত', 'Personal')}</option>
            <option value="Career">{t(lang, 'ক্যারিয়ার', 'Career')}</option>
            <option value="Study">{t(lang, 'পড়াশোনা', 'Study')}</option>
            <option value="Health">{t(lang, 'স্বাস্থ্য', 'Health')}</option>
          </select>
          <input type="date" value={targetDate} onChange={(e) => setTargetDate(e.target.value)} />
          <button type="submit" className="primary-btn"><Plus size={15} /> {t(lang, 'যোগ', 'Add')}</button>
        </form>
      </section>

      <div className="im-card-grid">
        {workspace.goals.map((g) => {
          const doneCount = g.milestones.filter((m) => m.done).length;
          const pct = g.milestones.length === 0 ? (g.completed ? 100 : 0) : Math.round((doneCount / g.milestones.length) * 100);
          return (
            <article key={g.id} className="panel">
              <div className="im-card-top">
                <div>
                  <span className="tag">{g.category}{g.targetDate ? ` • ${g.targetDate}` : ''}</span>
                  <h4>{g.title}</h4>
                </div>
                <button type="button" className="im-icon-del" onClick={() => void removeGoal(g.id)}><Trash2 size={14} /></button>
              </div>
              <div className="progress progress-animated"><i style={{ width: `${pct}%` }} /></div>
              <div className="tree-progress"><span>{doneCount}/{g.milestones.length} {t(lang, 'মাইলস্টোন', 'milestones')}</span><b>{pct}%</b></div>
              <div className="im-list mt-12">
                {g.milestones.map((m) => (
                  <div key={m.id} className={`im-list-row compact ${m.done ? 'done' : ''}`}>
                    <button type="button" className={`im-check-box ${m.done ? 'checked' : ''}`} onClick={() => void toggleMilestone(g.id, m.id)}>
                      {m.done ? <Check size={12} /> : null}
                    </button>
                    <span className="im-row-body"><strong>{m.title}</strong></span>
                  </div>
                ))}
              </div>
              <div className="bill-helper mt-12">
                <input
                  value={msDrafts[g.id] || ''}
                  onChange={(e) => setMsDrafts((p) => ({ ...p, [g.id]: e.target.value }))}
                  placeholder={t(lang, 'নতুন মাইলস্টোন লিখুন', 'Add milestone...')}
                  maxLength={80}
                />
                <button type="button" className="table-btn ok" onClick={() => void addMilestone(g.id)}>
                  <Plus size={13} /> {t(lang, 'যোগ', 'Add')}
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
}

/* ==================== ROUTINE PLANNER ==================== */
export function IronRoutineTab({ bundle, lang, onUpdateWorkspace }: DisciplineProps) {
  const { workspace } = bundle;
  const today = todayIsoDate();
  const [title, setTitle] = useState('');
  const [timeOfDay, setTimeOfDay] = useState<IronRoutineItem['timeOfDay']>('morning');
  const [scheduledTime, setScheduledTime] = useState('06:30');
  const [durationMinutes, setDurationMinutes] = useState(30);

  const addRoutine = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    const item: IronRoutineItem = {
      id: uidShort('rtn'),
      title: title.trim(),
      timeOfDay,
      scheduledTime,
      durationMinutes: Math.max(5, Math.min(240, durationMinutes)),
      doneDates: [],
    };
    setTitle('');
    await onUpdateWorkspace({ ...workspace, routines: [...workspace.routines, item] }, 0, t(lang, 'রুটিন যোগ হয়েছে', 'Routine added'));
  };

  const toggleDone = async (id: string) => {
    let xpDelta = 0;
    const next = workspace.routines.map((r) => {
      if (r.id !== id) return r;
      if (r.doneDates.includes(today)) return { ...r, doneDates: r.doneDates.filter((d) => d !== today) };
      xpDelta = XP_RULES.ROUTINE_COMPLETION;
      return { ...r, doneDates: [...r.doneDates, today] };
    });
    await onUpdateWorkspace({ ...workspace, routines: next }, xpDelta, xpDelta > 0 ? `+${xpDelta} XP • ${t(lang, 'রুটিন সম্পন্ন!', 'Routine completed!')}` : undefined);
  };

  const removeItem = async (id: string) => {
    await onUpdateWorkspace({ ...workspace, routines: workspace.routines.filter((r) => r.id !== id) });
  };

  const blocks: { key: IronRoutineItem['timeOfDay']; bn: string; en: string }[] = [
    { key: 'morning', bn: 'সকাল', en: 'Morning' },
    { key: 'afternoon', bn: 'দুপুর', en: 'Afternoon' },
    { key: 'evening', bn: 'সন্ধ্যা', en: 'Evening' },
    { key: 'night', bn: 'রাত', en: 'Night' },
  ];

  return (
    <div className="im-stack">
      <section className="panel">
        <span className="eyebrow">ROUTINE PLANNER • +{XP_RULES.ROUTINE_COMPLETION} XP / BLOCK</span>
        <h3><CalendarClock size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'দৈনিক রুটিন তৈরি করুন', 'Build Daily Routine')}</h3>
        <form onSubmit={(e) => void addRoutine(e)} className="gc-form im-inline-form mt-12">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t(lang, 'যেমন: সকালের ব্যায়াম', 'e.g., Morning workout')} maxLength={80} required />
          <select value={timeOfDay} onChange={(e) => setTimeOfDay(e.target.value as IronRoutineItem['timeOfDay'])}>
            {blocks.map((b) => <option key={b.key} value={b.key}>{t(lang, b.bn, b.en)}</option>)}
          </select>
          <input type="time" value={scheduledTime} onChange={(e) => setScheduledTime(e.target.value)} />
          <input type="number" min={5} max={240} value={durationMinutes} onChange={(e) => setDurationMinutes(Number(e.target.value))} />
          <button type="submit" className="primary-btn"><Plus size={15} /> {t(lang, 'যোগ', 'Add')}</button>
        </form>
      </section>

      <div className="im-card-grid">
        {blocks.map((blk) => {
          const items = workspace.routines
            .filter((r) => r.timeOfDay === blk.key)
            .sort((a, b) => a.scheduledTime.localeCompare(b.scheduledTime));
          return (
            <section key={blk.key} className="panel">
              <h4>{t(lang, blk.bn, blk.en)}</h4>
              {items.length === 0 ? (
                <small className="muted">{t(lang, 'কোনো ব্লক নেই', 'No blocks yet')}</small>
              ) : (
                <div className="im-list mt-12">
                  {items.map((r) => {
                    const done = r.doneDates.includes(today);
                    return (
                      <div key={r.id} className={`im-list-row compact ${done ? 'done' : ''}`}>
                        <button type="button" className={`im-check-box ${done ? 'checked' : ''}`} onClick={() => void toggleDone(r.id)}>
                          {done ? <Check size={12} /> : null}
                        </button>
                        <div className="im-row-body">
                          <strong>{r.title}</strong>
                          <small>{r.scheduledTime} • {r.durationMinutes} min</small>
                        </div>
                        <button type="button" className="im-icon-del" onClick={() => void removeItem(r.id)}><Trash2 size={13} /></button>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}

/* ==================== FOCUS TIMER ==================== */
export function IronFocusTimerTab({ bundle, lang, onUpdateWorkspace }: DisciplineProps) {
  const { workspace, profile } = bundle;
  const [minutesPreset, setMinutesPreset] = useState(25);
  const [label, setLabel] = useState('Deep Work');
  const [remainingSec, setRemainingSec] = useState(25 * 60);
  const [running, setRunning] = useState(false);
  const endAtRef = useRef<number | null>(null);
  const completingRef = useRef(false);

  const finishSession = async (mins: number) => {
    if (completingRef.current) return;
    completingRef.current = true;
    setRunning(false);
    endAtRef.current = null;
    if (profile.soundEnabled) playHarvestSound();
    const xp = mins * XP_RULES.FOCUS_PER_MINUTE;
    const session = {
      id: uidShort('foc'),
      label: label.trim() || 'Focus Session',
      minutes: mins,
      completedAt: new Date().toISOString(),
      date: todayIsoDate(),
    };
    await onUpdateWorkspace(
      { ...workspace, focusSessions: [session, ...workspace.focusSessions].slice(0, 60) },
      xp,
      `+${xp} XP • ${t(lang, `${mins} মিনিটের ফোকাস সেশন সম্পন্ন!`, `${mins}-min focus session complete!`)}`
    );
    setRemainingSec(minutesPreset * 60);
    completingRef.current = false;
  };

  useEffect(() => {
    if (!running) return;
    if (!endAtRef.current) {
      endAtRef.current = Date.now() + remainingSec * 1000;
    }
    const id = window.setInterval(() => {
      if (!endAtRef.current) return;
      const left = Math.max(0, Math.round((endAtRef.current - Date.now()) / 1000));
      setRemainingSec(left);
      if (left <= 0) {
        window.clearInterval(id);
        void finishSession(minutesPreset);
      }
    }, 500);
    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [running, minutesPreset]);

  const pickPreset = (mins: number) => {
    setRunning(false);
    endAtRef.current = null;
    setMinutesPreset(mins);
    setRemainingSec(mins * 60);
  };

  const toggleRun = () => {
    if (running) {
      setRunning(false);
      endAtRef.current = null;
    } else {
      endAtRef.current = Date.now() + remainingSec * 1000;
      setRunning(true);
    }
  };

  const reset = () => {
    setRunning(false);
    endAtRef.current = null;
    setRemainingSec(minutesPreset * 60);
  };

  const mm = String(Math.floor(remainingSec / 60)).padStart(2, '0');
  const ss = String(remainingSec % 60).padStart(2, '0');
  const totalSec = minutesPreset * 60;
  const pct = Math.min(100, Math.round(((totalSec - remainingSec) / Math.max(1, totalSec)) * 100));

  return (
    <div className="lower-grid">
      <section className="panel im-timer-panel">
        <span className="eyebrow">FOCUS TIMER • +{XP_RULES.FOCUS_PER_MINUTE} XP / MIN</span>
        <div className="im-timer-ring">
          <strong>{mm}:{ss}</strong>
          <small>{running ? t(lang, 'মনোযোগ ধরে রাখুন...', 'Stay locked in...') : t(lang, 'প্রস্তুত', 'Ready')}</small>
        </div>
        <div className="progress progress-animated"><i style={{ width: `${pct}%` }} /></div>
        <div className="filter-tabs" style={{ justifyContent: 'center', marginTop: 12 }}>
          {[15, 25, 45, 60].map((m) => (
            <button key={m} type="button" className={minutesPreset === m ? 'active' : ''} onClick={() => pickPreset(m)}>
              {m}m
            </button>
          ))}
        </div>
        <div className="gc-form" style={{ maxWidth: 280, margin: '0 auto' }}>
          <input value={label} onChange={(e) => setLabel(e.target.value)} placeholder={t(lang, 'সেশনের নাম', 'Session focus')} maxLength={60} />
        </div>
        <div className="im-btn-row" style={{ justifyContent: 'center', marginTop: 14 }}>
          <button type="button" className="primary-btn" onClick={toggleRun}>
            {running ? <Pause size={16} /> : <Play size={16} />}
            {running ? t(lang, 'বিরতি', 'Pause') : t(lang, 'শুরু করুন', 'Start')}
          </button>
          <button type="button" className="secondary-btn" onClick={reset}>
            <RotateCcw size={15} /> {t(lang, 'রিসেট', 'Reset')}
          </button>
        </div>
        <div className="im-info-note mt-12">
          <Info size={14} />
          <span>
            {t(
              lang,
              'ওয়েব নোট: ট্যাব বদলালেও আসল ঘড়ি অনুযায়ী সময় ঠিক থাকে, কিন্তু ব্রাউজার পুরো বন্ধ করলে ব্যাকগ্রাউন্ড অ্যালার্ম বাজবে না।',
              'Web note: Wall-clock timestamps keep time accurate across tabs, though closed browsers cannot play background alarms.'
            )}
          </span>
        </div>
      </section>

      <section className="panel">
        <span className="eyebrow">RECENT SESSIONS</span>
        <h3><Timer size={16} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'সাম্প্রতিক ফোকাস সেশন', 'Recent Sessions')}</h3>
        {workspace.focusSessions.length === 0 ? (
          <p className="muted mt-12">{t(lang, 'এখনো কোনো সেশন সম্পন্ন হয়নি।', 'No completed sessions yet.')}</p>
        ) : (
          <div className="im-list mt-12">
            {workspace.focusSessions.slice(0, 10).map((s) => (
              <div key={s.id} className="im-list-row compact">
                <div className="im-row-body">
                  <strong>{s.label}</strong>
                  <small>{s.date}</small>
                </div>
                <span className="tag">{s.minutes} min</span>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

/* ==================== CHALLENGES ==================== */
export function IronChallengesTab({ bundle, lang, onUpdateWorkspace }: DisciplineProps) {
  const { workspace } = bundle;
  const today = todayIsoDate();
  const [title, setTitle] = useState('');
  const [days, setDays] = useState(21);

  const createChallenge = async (chTitle: string, chDays: number) => {
    if (!chTitle.trim()) return;
    const ch = {
      id: uidShort('chl'),
      title: chTitle.trim(),
      days: Math.max(1, Math.min(365, chDays)),
      progressDays: 0,
      startDate: today,
      lastCheckinDate: '',
      status: 'IN_PROGRESS' as const,
    };
    await onUpdateWorkspace({ ...workspace, challenges: [ch, ...workspace.challenges] }, 0, t(lang, 'চ্যালেঞ্জ শুরু হয়েছে!', 'Challenge started!'));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    await createChallenge(title, days);
    setTitle('');
  };

  const checkin = async (id: string) => {
    let xpDelta = 0;
    let completedNow = false;
    const next = workspace.challenges.map((ch) => {
      if (ch.id !== id || ch.status === 'COMPLETED' || ch.lastCheckinDate === today) return ch;
      const newProg = ch.progressDays + 1;
      const isDone = newProg >= ch.days;
      xpDelta = XP_RULES.CHALLENGE_DAY_CHECKIN + (isDone ? XP_RULES.CHALLENGE_COMPLETION : 0);
      completedNow = isDone;
      return {
        ...ch,
        progressDays: newProg,
        lastCheckinDate: today,
        status: isDone ? ('COMPLETED' as const) : ('IN_PROGRESS' as const),
      };
    });
    if (xpDelta === 0) return;
    await onUpdateWorkspace(
      { ...workspace, challenges: next },
      xpDelta,
      completedNow
        ? `+${xpDelta} XP • ${t(lang, 'অভিনন্দন! চ্যালেঞ্জ সম্পন্ন!', 'Challenge completed!')}`
        : `+${xpDelta} XP • ${t(lang, 'আজকের চেক-ইন সম্পন্ন!', 'Daily check-in complete!')}`
    );
  };

  const removeChallenge = async (id: string) => {
    await onUpdateWorkspace({ ...workspace, challenges: workspace.challenges.filter((c) => c.id !== id) });
  };

  return (
    <div className="im-stack">
      <section className="panel">
        <span className="eyebrow">CHALLENGES • +{XP_RULES.CHALLENGE_DAY_CHECKIN} XP/DAY • +{XP_RULES.CHALLENGE_COMPLETION} XP BONUS</span>
        <h3><Trophy size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> {t(lang, 'চ্যালেঞ্জ শুরু করুন', 'Start a Challenge')}</h3>
        <div className="preset-spots mt-12">
          {CHALLENGE_PRESETS.map((p) => (
            <button key={p.days} type="button" className="preset-chip" onClick={() => void createChallenge(t(lang, p.titleBn, p.titleEn), p.days)}>
              <Plus size={12} /> {t(lang, p.titleBn, p.titleEn)}
            </button>
          ))}
        </div>
        <form onSubmit={(e) => void handleSubmit(e)} className="gc-form im-inline-form mt-12">
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder={t(lang, 'নিজের চ্যালেঞ্জের নাম', 'Custom challenge title')} maxLength={80} required />
          <input type="number" min={1} max={365} value={days} onChange={(e) => setDays(Number(e.target.value))} />
          <button type="submit" className="primary-btn"><Plus size={15} /> {t(lang, 'শুরু করুন', 'Start')}</button>
        </form>
      </section>

      <div className="im-card-grid">
        {workspace.challenges.map((ch) => {
          const pct = Math.min(100, Math.round((ch.progressDays / Math.max(1, ch.days)) * 100));
          const checkedToday = ch.lastCheckinDate === today;
          return (
            <article key={ch.id} className="panel">
              <div className="im-card-top">
                <div>
                  <span className={`status-pill ${ch.status === 'COMPLETED' ? 'paid' : 'pending'}`}>
                    {ch.status === 'COMPLETED' ? t(lang, 'সম্পন্ন', 'Completed') : t(lang, 'চলমান', 'In Progress')}
                  </span>
                  <h4>{ch.title}</h4>
                </div>
                <button type="button" className="im-icon-del" onClick={() => void removeChallenge(ch.id)}><Trash2 size={14} /></button>
              </div>
              <div className="progress progress-animated"><i style={{ width: `${pct}%` }} /></div>
              <div className="tree-progress"><span>{ch.progressDays} / {ch.days} {t(lang, 'দিন', 'days')}</span><b>{pct}%</b></div>
              <button
                type="button"
                className={ch.status === 'COMPLETED' || checkedToday ? 'done-btn' : 'primary-btn full'}
                style={{ marginTop: 12 }}
                disabled={ch.status === 'COMPLETED' || checkedToday}
                onClick={() => void checkin(ch.id)}
              >
                <CheckCircle2 size={15} />
                {ch.status === 'COMPLETED'
                  ? t(lang, 'সম্পন্ন হয়েছে 🏆', 'Completed 🏆')
                  : checkedToday
                  ? t(lang, 'আজকের চেক-ইন সম্পন্ন', 'Checked in today')
                  : t(lang, 'আজ চেক-ইন করুন (+৩০ XP)', 'Check In Today (+30 XP)')}
              </button>
            </article>
          );
        })}
      </div>
    </div>
  );
}
