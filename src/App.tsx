import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Leaf, LayoutDashboard, CircleHelp, Gift, TreePine, Wallet, Tv, Trophy,
  Target, UserRound, Menu, Bell, ChevronRight, Coins, Sprout,
  Droplets, MapPin, Play, CheckCircle2, ArrowUpRight,
  Plus, Sparkles, CalendarCheck, Globe2, ShieldCheck, LogOut, X, ShieldAlert, Link2
} from 'lucide-react';
import { apiRequest, fetchAppConfig, getApiFallbackUrl, saveTreePhotoUrl } from './lib/api';
import {
  firebaseLogout,
  friendlyFirebaseError,
  getFirebaseAuth,
  isFirebaseClientConfigured,
  onAuthStateChanged,
  refreshFirebaseUser,
  resendVerificationEmail,
} from './lib/firebase';
import { getPlatform } from './lib/platform';
import { AuthGate } from './components/AuthGate';
import { AdminPanel } from './components/AdminPanel';
import { TurnstileWidget } from './components/TurnstileWidget';
import type {
  AppConfig, DashboardSummary, DonationOrg, LeaderEntry, Page, QuizQuestion,
  TreeItem, TreeSpecies, TvChannel, UserProfile, WalletData
} from './types';

const baseNav: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'home', label: 'হোম', icon: LayoutDashboard },
  { id: 'quiz', label: 'কুইজ', icon: CircleHelp },
  { id: 'scratch', label: 'স্ক্র্যাচ', icon: Gift },
  { id: 'trees', label: 'গাছ লাগান', icon: TreePine },
  { id: 'wallet', label: 'ওয়ালেট', icon: Wallet },
  { id: 'tv', label: 'লাইভ টিভি', icon: Tv },
  { id: 'leaderboard', label: 'লিডারবোর্ড', icon: Trophy },
  { id: 'missions', label: 'মিশন', icon: Target },
  { id: 'profile', label: 'প্রোফাইল', icon: UserRound },
];

const bn = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(n);
const splitCoins = (n: number) => {
  const parts = n.toFixed(2).split('.');
  return {
    whole: new Intl.NumberFormat('bn-BD').format(Number(parts[0])),
    frac: new Intl.NumberFormat('bn-BD').format(Number(parts[1][0])) + new Intl.NumberFormat('bn-BD').format(Number(parts[1][1])),
  };
};

function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [apiFallbackUrl, setApiFallbackUrl] = useState<string | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(isFirebaseClientConfigured);
  const [authSyncError, setAuthSyncError] = useState<string>('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [page, setPage] = useState<Page>('home');
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState('');
  const [tab, setTab] = useState('সব');
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileTick, setTurnstileTick] = useState(0);

  const notify = useCallback((s: string) => {
    setToast(s);
    window.setTimeout(() => setToast(''), 2800);
  }, []);

  const handleTurnstile = useCallback((t: string | null) => setTurnstileToken(t), []);
  const bumpTurnstile = useCallback(() => {
    setTurnstileToken(null);
    setTurnstileTick((n) => n + 1);
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await fetchAppConfig<AppConfig>();
      setConfig(cfg);
      setApiFallbackUrl(getApiFallbackUrl());
    } catch {
      notify('সার্ভার কনফিগারেশন লোড করা যায়নি');
    }
  }, [notify]);

  useEffect(() => {
    void loadConfig();
  }, [loadConfig]);

  const refreshMe = useCallback(async (throwOnError = false) => {
    try {
      const data = await apiRequest<{ user: UserProfile; summary: DashboardSummary }>('/api/me');
      setUser(data.user);
      setSummary(data.summary);
      setAuthSyncError('');
      return data.user;
    } catch (e) {
      if (throwOnError) throw e;
      return null;
    }
  }, []);

  const refreshMeVoid = useCallback(async () => {
    await refreshMe(false);
  }, [refreshMe]);

  useEffect(() => {
    const auth = getFirebaseAuth();
    if (!auth) {
      setAuthChecking(false);
      setUser(null);
      setSummary(null);
      return;
    }

    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      if (!fbUser) {
        setUser(null);
        setSummary(null);
        setAuthSyncError('');
        setAuthChecking(false);
        return;
      }
      setAuthChecking(true);
      try {
        await fbUser.getIdToken();
        await refreshMe(true);
        bumpTurnstile();
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'সার্ভারের সাথে অ্যাকাউন্ট সিঙ্ক করা যায়নি।';
        setUser(null);
        setSummary(null);
        setAuthSyncError(msg);
        notify(msg);
      } finally {
        setAuthChecking(false);
      }
    });

    return () => unsubscribe();
  }, [refreshMe, bumpTurnstile, notify]);

  const logout = useCallback(async () => {
    try {
      await firebaseLogout();
    } catch (e) {
      notify(friendlyFirebaseError(e));
    }
    setUser(null);
    setSummary(null);
    setAuthSyncError('');
    setPage('home');
    notify('সফলভাবে লগআউট হয়েছে');
  }, [notify]);

  const handleResendVerification = useCallback(async () => {
    setVerifyBusy(true);
    try {
      await resendVerificationEmail();
      notify('ভেরিফিকেশন ইমেইল পাঠানো হয়েছে। ইনবক্স ও স্প্যাম ফোল্ডার দেখুন।');
    } catch (e) {
      notify(friendlyFirebaseError(e));
    } finally {
      setVerifyBusy(false);
    }
  }, [notify]);

  const handleRefreshVerification = useCallback(async () => {
    setVerifyBusy(true);
    try {
      const refreshed = await refreshFirebaseUser();
      const updated = await refreshMe(true);
      if (refreshed?.emailVerified || updated?.emailVerified) {
        notify('ইমেইল ভেরিফাই সফল হয়েছে! এখন কয়েন ও রিওয়ার্ড পাবেন।');
      } else {
        notify('ইমেইল এখনো ভেরিফাই হয়নি। ইমেইলের লিংকে ক্লিক করে আবার চেষ্টা করুন।');
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'ভেরিফিকেশন স্ট্যাটাস যাচাই ব্যর্থ হয়েছে');
    } finally {
      setVerifyBusy(false);
    }
  }, [refreshMe, notify]);

  if (authChecking) {
    return (
      <div className="auth-shell">
        <div className="panel auth-loading">
          <div className="brand-mark"><Leaf size={23} /></div>
          <h3>অ্যাকাউন্ট যাচাই হচ্ছে…</h3>
          <p className="muted">Firebase Authentication টোকেন সার্ভারের সাথে মেলানো হচ্ছে।</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <>
        {authSyncError && (
          <div className="auth-sync-bar">
            <span>{authSyncError}</span>
            <div className="auth-sync-actions">
              <button className="table-btn ok" onClick={() => refreshMe(true).catch((e) => setAuthSyncError(e instanceof Error ? e.message : 'সিঙ্ক ব্যর্থ'))}>আবার চেষ্টা</button>
              <button className="table-btn danger" onClick={() => void logout()}>লগআউট</button>
            </div>
          </div>
        )}
        <AuthGate config={config} apiFallbackUrl={apiFallbackUrl} notify={notify} />
        {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
      </>
    );
  }

  const nav = user.role === 'admin'
    ? [...baseNav, { id: 'admin' as Page, label: 'অ্যাডমিন', icon: ShieldAlert }]
    : baseNav;

  const go = (p: Page) => {
    setPage(p);
    setMenu(false);
  };

  const handleCheckIn = async () => {
    try {
      const res = await apiRequest<{ reward: number; streak: number; user: UserProfile }>('/api/checkin', {
        method: 'POST',
        body: JSON.stringify({ turnstileToken }),
      });
      setUser(res.user);
      bumpTurnstile();
      notify(`চেক-ইন সম্পন্ন! +${bn(res.reward)} কয়েন লেজারে যোগ হয়েছে`);
      await refreshMe();
    } catch (e) {
      bumpTurnstile();
      notify(e instanceof Error ? e.message : 'চেক-ইন ব্যর্থ');
    }
  };

  const initial = (user.name || 'G').charAt(0);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menu ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Leaf size={23} /></div>
          <div><b>GreenCity</b><small>GROW A GREENER FUTURE</small></div>
          <button className="close-menu" onClick={() => setMenu(false)}><X /></button>
        </div>
        <div className="side-label">মেনু</div>
        <nav>
          {nav.map((n) => (
            <button key={n.id} onClick={() => go(n.id)} className={`nav-item ${page === n.id ? 'active' : ''}`}>
              <n.icon size={19} />
              <span>{n.label}</span>
              {page === n.id && <i />}
            </button>
          ))}
        </nav>
        <div className="side-bottom">
          <div className="eco-card">
            <div className="eco-orb"><Sprout /></div>
            <b>ছোট পদক্ষেপ,<br />সবুজ পৃথিবী</b>
            <p>আজই একটি ভালো কাজ করুন।</p>
            <button onClick={() => go('trees')}>গাছ লাগান <ArrowUpRight size={14} /></button>
          </div>
          <div className="side-user">
            <div className="avatar">{initial}</div>
            <div><b>{user.name}</b><small>{user.role === 'admin' ? 'Admin Member' : 'Green Member'}</small></div>
            <button onClick={() => go('profile')}><ChevronRight size={17} /></button>
          </div>
        </div>
      </aside>
      {menu && <div className="scrim" onClick={() => setMenu(false)} />}
      <main className="main">
        <header className="topbar">
          <div className="top-left">
            <button className="menu-btn" onClick={() => setMenu(true)}><Menu /></button>
            <div>
              <span className="eyebrow">GREEN LIVING • {config?.runtime === 'cloudflare-worker' ? 'WORKERS + D1' : 'SERVER LEDGER'}</span>
              <h1>{nav.find((n) => n.id === page)?.label || 'হোম'}</h1>
            </div>
          </div>
          <div className="top-actions">
            <button className="icon-btn" onClick={() => notify('নতুন নোটিফিকেশন নেই')}><Bell size={19} /><i /></button>
            <div className="top-user"><div className="avatar small">{initial}</div><span>{user.name.split(' ')[0]}</span></div>
          </div>
        </header>
        <div className="content">
          {!user.emailVerified && (
            <div className="verify-banner">
              <div>
                <strong>ইমেইল ভেরিফাই বাকি আছে ({user.email})</strong>
                <p>কয়েন আয়, চেক-ইন, কুইজ, স্ক্র্যাচ, গাছ লাগানো ও ওয়ালেট লেনদেন চালু করতে আগে আপনার ইমেইল ভেরিফাই করুন।</p>
              </div>
              <div className="verify-actions">
                <button className="table-btn ok" disabled={verifyBusy} onClick={() => void handleRefreshVerification()}>
                  ভেরিফাই হয়ে গেছে, রিফ্রেশ করুন
                </button>
                <button className="table-btn" disabled={verifyBusy} onClick={() => void handleResendVerification()}>
                  আবার লিংক পাঠান
                </button>
              </div>
            </div>
          )}
          {page === 'home' && (
            <Home
              user={user}
              summary={summary}
              config={config}
              onCheck={handleCheckIn}
              go={go}
              onTurnstile={handleTurnstile}
              turnstileTick={turnstileTick}
            />
          )}
          {page === 'quiz' && (
            <Quiz
              turnstileToken={turnstileToken}
              onTurnstile={handleTurnstile}
              turnstileTick={turnstileTick}
              onBumpTurnstile={bumpTurnstile}
              notify={notify}
              onRefreshMe={refreshMeVoid}
            />
          )}
          {page === 'scratch' && (
            <Scratch
              summary={summary}
              turnstileToken={turnstileToken}
              onTurnstile={handleTurnstile}
              turnstileTick={turnstileTick}
              onBumpTurnstile={bumpTurnstile}
              notify={notify}
              onRefreshMe={refreshMeVoid}
            />
          )}
          {page === 'trees' && (
            <Trees
              user={user}
              notify={notify}
              onRefreshMe={refreshMeVoid}
            />
          )}
          {page === 'wallet' && (
            <WalletPage
              user={user}
              turnstileToken={turnstileToken}
              onTurnstile={handleTurnstile}
              turnstileTick={turnstileTick}
              onBumpTurnstile={bumpTurnstile}
              notify={notify}
              onRefreshMe={refreshMeVoid}
            />
          )}
          {page === 'tv' && <TV tab={tab} setTab={setTab} />}
          {page === 'leaderboard' && <Leaderboard currentUserId={user.id} />}
          {page === 'missions' && <Missions user={user} summary={summary} />}
          {page === 'profile' && <Profile user={user} summary={summary} config={config} onLogout={logout} notify={notify} />}
          {page === 'admin' && user.role === 'admin' && <AdminPanel notify={notify} onRefreshMe={refreshMeVoid} onConfigUpdated={loadConfig} />}
        </div>
        <footer className="footer">
          © 2026 GreenCity <span>•</span> Platform: {getPlatform()} <span>•</span> Grow a greener future
          <span className="secure"><ShieldCheck size={13} /> সার্ভার-ভ্যালিডেটেড লেজার</span>
        </footer>
      </main>
      <nav className="mobile-nav">
        {nav.slice(0, 5).map((n) => (
          <button key={n.id} onClick={() => go(n.id)} className={page === n.id ? 'selected' : ''}>
            <n.icon size={19} />
            <small>{n.label}</small>
          </button>
        ))}
      </nav>
      {toast && <div className="toast"><CheckCircle2 size={17} />{toast}</div>}
    </div>
  );
}

function PageHead({ tag, title, desc, action }: { tag: string; title: string; desc: string; action?: JSX.Element }) {
  return (
    <div className="page-head">
      <div>
        <span className="eyebrow">{tag}</span>
        <h2>{title}</h2>
        <p>{desc}</p>
      </div>
      {action}
    </div>
  );
}

function Home({
  user, summary, config, onCheck, go, onTurnstile, turnstileTick,
}: {
  user: UserProfile;
  summary: DashboardSummary | null;
  config: AppConfig | null;
  onCheck: () => void;
  go: (p: Page) => void;
  onTurnstile: (t: string | null) => void;
  turnstileTick: number;
}) {
  const coinParts = splitCoins(user.coinBalance);
  const checked = Boolean(summary?.checkedInToday);
  return (
    <>
      <section className="hero">
        <div className="hero-copy">
          <div className="pill"><Sparkles size={13} /> আজকের সবুজ লক্ষ্য</div>
          <h2>প্রতিদিনের ছোট কাজেই<br /><em>বদলে যাবে পৃথিবী।</em></h2>
          <p>কুইজ খেলুন, নতুন কিছু শিখুন, গাছ লাগান—আর অর্জন করুন সার্ভার-যাচাইকৃত GreenCity কয়েন।</p>
          <div className="hero-buttons">
            <button className="btn-white" onClick={() => go('trees')}>গাছ লাগান <ArrowUpRight size={16} /></button>
            <button className="btn-glass" onClick={() => go('missions')}>মিশন দেখুন</button>
          </div>
          <div className="hero-meta">
            <span><span className="live-dot" /> সার্ভার লেজার সক্রিয়</span>
            <span><Globe2 size={14} /> একটি সবুজ পৃথিবীর জন্য</span>
          </div>
        </div>
        <div className="hero-art">
          <div className="sun-glow" />
          <div className="hero-ring ring1" />
          <div className="hero-ring ring2" />
          <div className="hero-tree">🌳</div>
          <div className="float-chip chip-one"><Sprout size={16} /> +{bn(config?.dailyCheckinCoin ?? 0.25)} <small>আজকের চেক-ইন</small></div>
          <div className="float-chip chip-two"><Leaf size={16} /> Green Impact <small>আপনার অবদান</small></div>
          <div className="hill hill-back" />
          <div className="hill hill-front" />
        </div>
      </section>
      <section className="stats-grid">
        <div className="stat-card coin-stat">
          <div className="stat-top"><span>মোট কয়েন</span><span className="stat-icon gold"><Coins size={18} /></span></div>
          <strong>{coinParts.whole}.<small>{coinParts.frac}</small></strong>
          <div className="stat-foot">টাকা ব্যালেন্স: ৳{bn(user.bdtBalance)}</div>
        </div>
        <div className="stat-card">
          <div className="stat-top"><span>আজকের অর্জন</span><span className="stat-icon mint"><Sparkles size={18} /></span></div>
          <strong>{bn(summary?.todayEarned || 0)}</strong>
          <div className="stat-foot">কয়েন অর্জিত হয়েছে</div>
        </div>
        <div className="stat-card">
          <div className="stat-top"><span>আমার গাছ</span><span className="stat-icon green"><TreePine size={18} /></span></div>
          <strong>{bn(summary?.treeCount || 0)}</strong>
          <div className="stat-foot">{bn(summary?.growingTreeCount || 0)}টি বেড়ে উঠছে</div>
        </div>
        <div className="stat-card">
          <div className="stat-top"><span>আমার অবস্থান</span><span className="stat-icon blue"><Trophy size={18} /></span></div>
          <strong>#{bn(summary?.rank || 1)}</strong>
          <div className="stat-foot">লাইভ র‍্যাঙ্কিং</div>
        </div>
      </section>
      <div className="section-title">
        <div><span className="eyebrow">YOUR DAILY ACTIVITIES</span><h3>আজকের কার্যক্রম</h3></div>
        <button className="text-link" onClick={() => go('missions')}>সব দেখুন <ChevronRight size={16} /></button>
      </div>
      <section className="activity-grid">
        <Activity icon={<CalendarCheck />} tint="mint" title="ডেইলি চেক-ইন" sub="বাংলাদেশ সময় দিনে ১ বার" reward={`${bn(config?.dailyCheckinCoin ?? 0.25)} কয়েন`} button={checked ? 'আজ সম্পন্ন' : 'চেক-ইন করুন'} done={checked} onClick={onCheck} />
        <Activity icon={<CircleHelp />} tint="purple" title="দৈনিক কুইজ" sub="জ্ঞান বাড়ান, কয়েন জিতুন" reward={`${bn(config?.quizRewardCoin ?? 0.5)} / সঠিক উত্তর`} button="কুইজ খেলুন" onClick={() => go('quiz')} />
        <Activity icon={<Gift />} tint="peach" title="লাকি স্ক্র্যাচ" sub="আজকের ভাগ্য পরীক্ষা করুন" reward="০.২৫–৫ কয়েন" button={summary?.scratchClaimedToday ? 'আজ সম্পন্ন' : 'স্ক্র্যাচ করুন'} done={summary?.scratchClaimedToday} onClick={() => go('scratch')} />
        <Activity icon={<TreePine />} tint="green" title="ট্রী প্ল্যান্টেশন" sub="ভার্চুয়ালি গাছ বড় করুন" reward="২× পর্যন্ত রিটার্ন" button="শুরু করুন" onClick={() => go('trees')} />
      </section>
      {!checked && config?.turnstileConfigured && (
        <div className="mt-12">
          <TurnstileWidget onToken={onTurnstile} resetSignal={turnstileTick} />
        </div>
      )}
      <section className="lower-grid">
        <div className="panel impact-panel">
          <div className="panel-head"><div><span className="eyebrow">YOUR GREEN IMPACT</span><h3>সবুজ অবদান</h3></div><span className="tag">বাস্তব রেকর্ড</span></div>
          <div className="impact-content">
            <div className="impact-visual">🌱<span>{String(summary?.treeCount || 0).padStart(2, '0')}</span></div>
            <div>
              <strong>{bn(summary?.treeCount || 0)}টি গাছ</strong>
              <p>আপনার ভার্চুয়াল বাগানে সংরক্ষিত আছে। প্রতিদিন চেক-ইন ও কুইজ থেকে কয়েন অর্জন করে গাছ লাগাতে পারবেন।</p>
              <button className="text-link" onClick={() => go('trees')}>বাগান দেখুন <ChevronRight size={15} /></button>
            </div>
          </div>
        </div>
        <div className="panel quick-panel">
          <div className="panel-head"><div><span className="eyebrow">QUICK ACCESS</span><h3>দ্রুত প্রবেশ</h3></div></div>
          <div className="quick-links">
            <button onClick={() => go('wallet')}><Wallet />ওয়ালেট<ChevronRight /></button>
            <button onClick={() => go('tv')}><Tv />লাইভ টিভি<ChevronRight /></button>
            <button onClick={() => go('leaderboard')}><Trophy />লিডারবোর্ড<ChevronRight /></button>
          </div>
        </div>
      </section>
    </>
  );
}

function Activity({ icon, tint, title, sub, reward, button, onClick, done }: { icon: JSX.Element; tint: string; title: string; sub: string; reward: string; button: string; onClick: () => void; done?: boolean }) {
  return (
    <div className="activity-card">
      <div className={`activity-icon ${tint}`}>{icon}</div>
      <h4>{title}</h4>
      <p>{sub}</p>
      <div className="reward-line"><Coins size={14} />{reward}</div>
      <button className={done ? 'done-btn' : 'activity-btn'} onClick={onClick} disabled={done}>
        {done ? <><CheckCircle2 size={15} />{button}</> : <>{button}<ChevronRight size={15} /></>}
      </button>
    </div>
  );
}

function Quiz({
  turnstileToken, onTurnstile, turnstileTick, onBumpTurnstile, notify, onRefreshMe,
}: {
  turnstileToken: string | null;
  onTurnstile: (t: string | null) => void;
  turnstileTick: number;
  onBumpTurnstile: () => void;
  notify: (s: string) => void;
  onRefreshMe: () => Promise<void>;
}) {
  const [question, setQuestion] = useState<QuizQuestion | null>(null);
  const [answeredToday, setAnsweredToday] = useState(0);
  const [dailyLimit, setDailyLimit] = useState(100);
  const [completed, setCompleted] = useState(false);
  const [answer, setAnswer] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ isCorrect: boolean; explanation: string; reward: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const loadNext = useCallback(async () => {
    try {
      const data = await apiRequest<{ question: QuizQuestion | null; answeredToday: number; dailyLimit: number; completed: boolean }>('/api/quiz/next');
      setQuestion(data.question);
      setAnsweredToday(data.answeredToday);
      setDailyLimit(data.dailyLimit);
      setCompleted(data.completed);
      setAnswer(null);
      setFeedback(null);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'কুইজ লোড করা যায়নি');
    }
  }, [notify]);

  useEffect(() => {
    void loadNext();
  }, [loadNext]);

  const submitAnswer = async () => {
    if (!question || answer === null) return;
    setSubmitting(true);
    try {
      const res = await apiRequest<{ isCorrect: boolean; correctIndex: number; explanation: string; reward: number }>('/api/quiz/answer', {
        method: 'POST',
        body: JSON.stringify({ questionId: question.id, selectedIndex: answer, turnstileToken }),
      });
      setFeedback({ isCorrect: res.isCorrect, explanation: res.explanation, reward: res.reward });
      onBumpTurnstile();
      notify(res.isCorrect ? `সঠিক উত্তর! +${bn(res.reward)} কয়েন অর্জিত` : 'উত্তরটি সঠিক নয়');
      await onRefreshMe();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'উত্তর জমা ব্যর্থ');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <>
      <PageHead tag="DAILY KNOWLEDGE CHALLENGE" title="আজকের কুইজ" desc="প্রতিটি সঠিক উত্তর সার্ভার থেকে যাচাই করে ০.৫০ কয়েন প্রদান করা হয়।" />
      <div className="quiz-layout">
        <div className="panel quiz-panel">
          <div className="quiz-top">
            <span className="tag">প্রশ্ন {bn(answeredToday + (question ? 1 : 0))} / {bn(dailyLimit)}</span>
            <span className="timer"><span className="live-dot" /> সার্ভার-ভ্যালিডেটেড</span>
          </div>
          <div className="progress"><i style={{ width: `${Math.min(100, (answeredToday / Math.max(1, dailyLimit)) * 100)}%` }} /></div>
          {completed || !question ? (
            <div className="empty-state">
              <div className="side-illustration">🎉</div>
              <h3>আজকের সকল প্রশ্ন সম্পন্ন!</h3>
              <p className="muted">আগামীকাল নতুন কুইজ সেট যুক্ত হবে।</p>
            </div>
          ) : (
            <>
              <div className="question-label">{question.category}</div>
              <h2>{question.question}</h2>
              <p className="muted">নিচের সঠিক উত্তরটি নির্বাচন করুন।</p>
              <div className="answers">
                {question.options.map((o, i) => (
                  <button key={o} onClick={() => setAnswer(i)} className={answer === i ? 'chosen' : ''} disabled={Boolean(feedback)}>
                    <span>{['ক', 'খ', 'গ', 'ঘ'][i]}</span>
                    {o}
                    {answer === i && <CheckCircle2 size={17} />}
                  </button>
                ))}
              </div>
              {feedback ? (
                <div className={`feedback-box ${feedback.isCorrect ? 'ok' : 'bad'}`}>
                  <b>{feedback.isCorrect ? `সঠিক! +${bn(feedback.reward)} কয়েন অর্জিত` : 'ভুল উত্তর'}</b>
                  <p>{feedback.explanation}</p>
                  <button className="primary-btn full" onClick={() => void loadNext()}>পরবর্তী প্রশ্ন <ArrowUpRight size={16} /></button>
                </div>
              ) : (
                <>
                  <div className="mt-12"><TurnstileWidget onToken={onTurnstile} resetSignal={turnstileTick} /></div>
                  <button className="primary-btn full" disabled={answer === null || submitting} onClick={() => void submitAnswer()}>
                    {submitting ? 'যাচাই চলছে...' : 'উত্তর জমা দিন'} <ArrowUpRight size={16} />
                  </button>
                </>
              )}
            </>
          )}
        </div>
        <div className="panel quiz-side">
          <div className="side-illustration">🧠</div>
          <h3>জ্ঞানই শক্তি!</h3>
          <p>সঠিক উত্তর ক্লায়েন্টে পাঠানো হয় না — সম্পূর্ণ সার্ভার থেকে যাচাই করে কয়েন লেজারে যোগ করা হয়।</p>
          <div className="mini-stat"><span>আজকের সম্পন্ন</span><b>{bn(answeredToday)}টি</b></div>
          <div className="mini-stat"><span>দৈনিক সীমা</span><b>{bn(dailyLimit)}টি পর্যন্ত</b></div>
          <div className="mini-stat"><span>প্রতি সঠিক উত্তর</span><b className="green-text">০.৫০ কয়েন</b></div>
          <div className="mini-stat"><span>অ্যাড স্লট</span><b>প্রতি ৫ প্রশ্নে</b></div>
        </div>
      </div>
    </>
  );
}

function Scratch({
  summary, turnstileToken, onTurnstile, turnstileTick, onBumpTurnstile, notify, onRefreshMe,
}: {
  summary: DashboardSummary | null;
  turnstileToken: string | null;
  onTurnstile: (t: string | null) => void;
  turnstileTick: number;
  onBumpTurnstile: () => void;
  notify: (s: string) => void;
  onRefreshMe: () => Promise<void>;
}) {
  const [busy, setBusy] = useState(false);
  const claimed = Boolean(summary?.scratchClaimedToday);
  const reward = summary?.scratchRewardToday;

  const claim = async () => {
    if (claimed || busy) return;
    setBusy(true);
    try {
      const res = await apiRequest<{ reward: number }>('/api/scratch/claim', {
        method: 'POST',
        body: JSON.stringify({ turnstileToken }),
      });
      onBumpTurnstile();
      notify(`অভিনন্দন! সার্ভার পুরস্কার +${bn(res.reward)} কয়েন`);
      await onRefreshMe();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'স্ক্র্যাচ কার্ড দাবি ব্যর্থ');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead tag="DAILY LUCKY REWARD" title="লাকি স্ক্র্যাচ কার্ড" desc="সার্ভার-সাইড ক্রিপ্টোগ্রাফিক র‍্যান্ডমনেস দিয়ে প্রতিদিন একবার ০.২৫–৫ কয়েন জিতুন।" />
      <div className="scratch-wrap">
        <div className="scratch-card">
          <div className="scratch-spark">✦ ✧ ✦</div>
          <span className="scratch-label">GREENCITY • DAILY REWARD</span>
          <div className="scratch-gift">{claimed ? '🎉' : '🎁'}</div>
          <strong>{claimed && reward !== null && reward !== undefined ? bn(reward) : '?'}</strong>
          <small>{claimed ? 'আজকের অর্জিত পুরস্কার' : 'আপনার আজকের পুরস্কার'}</small>
          <button onClick={() => void claim()} disabled={claimed || busy}>
            {claimed ? 'আজকের জন্য সম্পন্ন' : busy ? 'খোলা হচ্ছে...' : 'স্ক্র্যাচ করতে ট্যাপ করুন'}
          </button>
        </div>
        <div className="scratch-info">
          <span className="eyebrow">HOW IT WORKS</span>
          <h3>আপনার ভাগ্য পরীক্ষা করুন</h3>
          <p>পুরস্কারের পরিমাণ সম্পূর্ণ সার্ভার থেকে নির্ধারিত হয় এবং একই দিনে দ্বিতীয়বার দাবি করা যায় না।</p>
          <div className="rule"><CheckCircle2 /> দিনে ১ বার সুযোগ</div>
          <div className="rule"><CheckCircle2 /> ০.২৫–৫ কয়েন পুরস্কার</div>
          <div className="rule"><CheckCircle2 /> ইডেমপোটেন্ট লেজার এন্ট্রি</div>
          {!claimed && <div className="mt-12"><TurnstileWidget onToken={onTurnstile} resetSignal={turnstileTick} /></div>}
        </div>
      </div>
    </>
  );
}

function Trees({ user, notify, onRefreshMe }: { user: UserProfile; notify: (s: string) => void; onRefreshMe: () => Promise<void> }) {
  const [species, setSpecies] = useState<TreeSpecies[]>([]);
  const [myTrees, setMyTrees] = useState<TreeItem[]>([]);
  const [showPlant, setShowPlant] = useState(false);
  const [selectedSpecies, setSelectedSpecies] = useState('');
  const [location, setLocation] = useState('ঢাকা, বাংলাদেশ');

  const load = useCallback(async () => {
    try {
      const [spRes, trRes] = await Promise.all([
        apiRequest<{ species: TreeSpecies[] }>('/api/trees/species'),
        apiRequest<{ trees: TreeItem[] }>('/api/trees'),
      ]);
      setSpecies(spRes.species);
      setMyTrees(trRes.trees);
      if (spRes.species.length > 0) setSelectedSpecies((s) => s || spRes.species[0].id);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'গাছের তথ্য লোড করা যায়নি');
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const plant = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/trees/plant', {
        method: 'POST',
        body: JSON.stringify({ speciesId: selectedSpecies, location, countryCode: 'BD' }),
      });
      notify('নতুন গাছ সফলভাবে রোপণ করা হয়েছে!');
      setShowPlant(false);
      await load();
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'রোপণ ব্যর্থ হয়েছে');
    }
  };

  const water = async (id: string) => {
    try {
      const res = await apiRequest<{ growthPct: number; status: string }>(`/api/trees/${id}/water`, { method: 'POST' });
      notify(res.status === 'mature' ? 'গাছটি পূর্ণ হয়েছে! এখন রিটার্ন সংগ্রহ করুন।' : `পানি দেওয়া হয়েছে (বৃদ্ধি: ${bn(res.growthPct)}%)`);
      await load();
      await onRefreshMe();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'পানি দেওয়া যায়নি');
    }
  };

  const harvest = async (id: string) => {
    try {
      const res = await apiRequest<{ reward: number }>(`/api/trees/${id}/harvest`, { method: 'POST' });
      notify(`রিটার্ন সংগৃহীত! +${bn(res.reward)} কয়েন লেজারে যোগ হয়েছে`);
      await load();
      await onRefreshMe();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'রিটার্ন সংগ্রহ ব্যর্থ');
    }
  };

  const [photoEditId, setPhotoEditId] = useState<string | null>(null);
  const [photoDraft, setPhotoDraft] = useState('');

  const handleSavePhotoUrl = async (treeId: string, e: FormEvent) => {
    e.preventDefault();
    try {
      await saveTreePhotoUrl(treeId, photoDraft.trim() || null);
      notify(photoDraft.trim() ? 'গাছের ছবির URL D1 ডাটাবেসে সংরক্ষিত হয়েছে' : 'গাছের ছবি সরানো হয়েছে');
      setPhotoEditId(null);
      setPhotoDraft('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ছবির URL সংরক্ষণ ব্যর্থ');
    }
  };

  return (
    <>
      <PageHead
        tag="PLANT A BETTER TOMORROW"
        title="আমার ভার্চুয়াল বন"
        desc="কয়েন ব্যবহার করে বীজ বপন করুন, পানি দিন এবং পূর্ণ হলে রিটার্ন সংগ্রহ করুন।"
        action={<button className="primary-btn" onClick={() => setShowPlant((v) => !v)}><Plus size={16} /> নতুন গাছ</button>}
      />

      {showPlant && (
        <div className="panel plant-drawer">
          <h3>নতুন গাছ রোপণ (ব্যালেন্স: {bn(user.coinBalance)} কয়েন)</h3>
          <form onSubmit={plant} className="gc-form plant-form">
            <label>
              <span>গাছের প্রজাতি</span>
              <select value={selectedSpecies} onChange={(e) => setSelectedSpecies(e.target.value)}>
                {species.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.emoji} {s.name} — খরচ: {bn(s.plantCost)} কয়েন (রিটার্ন: {bn(s.harvestReward)})
                  </option>
                ))}
              </select>
            </label>
            <label>
              <span>অবস্থান</span>
              <input value={location} onChange={(e) => setLocation(e.target.value)} required maxLength={60} />
            </label>
            <button type="submit" className="primary-btn">রোপণ করুন</button>
          </form>
        </div>
      )}

      <div className="tree-hero">
        <div>
          <span className="pill light"><Globe2 size={13} /> WORLD TREE MAP</span>
          <h2>পৃথিবীকে আরও সবুজ<br />করে তুলুন।</h2>
          <p>আপনার প্রতিটি গাছের রোপণ, বৃদ্ধি ও রিটার্ন সার্ভার লেজারে রেকর্ড থাকে।</p>
          <button className="btn-white" onClick={() => setShowPlant(true)}>বীজ বপন করুন <MapPin size={16} /></button>
        </div>
        <div className="map-art">
          <div className="map-grid" />
          <div className="map-pin pin-a">🌳</div>
          <div className="map-pin pin-b">🌱</div>
          <div className="map-pin pin-c">🌲</div>
          <div className="map-label">YOUR GREEN PLANET</div>
        </div>
      </div>

      <div className="section-title">
        <div><span className="eyebrow">GROWING WITH YOU</span><h3>আপনার গাছসমূহ</h3></div>
        <span className="tag">{bn(myTrees.length)}টি গাছ</span>
      </div>

      {myTrees.length === 0 ? (
        <div className="panel empty-state">
          <div className="side-illustration">🌱</div>
          <h3>এখনো কোনো গাছ লাগাননি</h3>
          <p className="muted">ডেইলি চেক-ইন ও কুইজ থেকে কয়েন অর্জন করে প্রথম গাছটি রোপণ করুন।</p>
        </div>
      ) : (
        <div className="tree-grid">
          {myTrees.map((t) => {
            const mediaUrl = t.photoUrl && t.photoUrl.startsWith('https://') ? t.photoUrl : null;
            return (
              <div className="tree-card" key={t.id}>
                <div className="tree-emoji">
                  {mediaUrl ? <img src={mediaUrl} alt={t.name} className="tree-photo" /> : t.emoji}
                </div>
                <div className="tree-card-body">
                  <span className="tag">{t.status === 'harvested' ? 'সংগৃহীত' : t.status === 'mature' ? 'পূর্ণ' : 'বেড়ে উঠছে'}</span>
                  <h4>{t.name}</h4>
                  <p><MapPin size={13} />{t.location}</p>
                  <div className="progress"><i style={{ width: `${t.growthPct}%` }} /></div>
                  <div className="tree-progress"><span>বৃদ্ধি</span><b>{bn(t.growthPct)}%</b></div>
                  <div className="tree-actions">
                    {t.status === 'growing' && (
                      <button onClick={() => void water(t.id)}><Droplets size={15} /> পানি দিন</button>
                    )}
                    {t.status === 'mature' && (
                      <button onClick={() => void harvest(t.id)}><Coins size={15} /> রিটার্ন ({bn(t.harvestReward)})</button>
                    )}
                    <button
                      type="button"
                      className="upload-chip"
                      onClick={() => {
                        if (photoEditId === t.id) {
                          setPhotoEditId(null);
                          setPhotoDraft('');
                        } else {
                          setPhotoEditId(t.id);
                          setPhotoDraft(t.photoUrl || '');
                        }
                      }}
                    >
                      <Link2 size={13} /> ছবির URL
                    </button>
                  </div>
                  {photoEditId === t.id && (
                    <form onSubmit={(e) => void handleSavePhotoUrl(t.id, e)} className="gc-form" style={{ marginTop: 10 }}>
                      <input
                        type="url"
                        placeholder="https://example.com/tree.jpg"
                        value={photoDraft}
                        onChange={(e) => setPhotoDraft(e.target.value)}
                      />
                      <button type="submit" className="table-btn ok">সেভ করুন</button>
                    </form>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}

function WalletPage({
  user, turnstileToken, onTurnstile, turnstileTick, onBumpTurnstile, notify, onRefreshMe,
}: {
  user: UserProfile;
  turnstileToken: string | null;
  onTurnstile: (t: string | null) => void;
  turnstileTick: number;
  onBumpTurnstile: () => void;
  notify: (s: string) => void;
  onRefreshMe: () => Promise<void>;
}) {
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [orgs, setOrgs] = useState<DonationOrg[]>([]);
  const [activeForm, setActiveForm] = useState<'none' | 'recharge' | 'donate'>('none');

  // Recharge state
  const [operator, setOperator] = useState('Grameenphone');
  const [mobile, setMobile] = useState('');
  const [rechargeAmt, setRechargeAmt] = useState('20');

  // Donation state
  const [orgId, setOrgId] = useState('');
  const [donateSource, setDonateSource] = useState<'coin' | 'bdt'>('coin');
  const [donateAmt, setDonateAmt] = useState('1');

  const load = useCallback(async () => {
    try {
      const [w, o] = await Promise.all([
        apiRequest<WalletData>('/api/wallet'),
        apiRequest<{ orgs: DonationOrg[] }>('/api/donations/orgs'),
      ]);
      setWallet(w);
      setOrgs(o.orgs);
      if (o.orgs.length > 0) setOrgId((prev) => prev || o.orgs[0].id);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'ওয়ালেট লোড ব্যর্থ');
    }
  }, [notify]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitRecharge = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/wallet/recharge', {
        method: 'POST',
        body: JSON.stringify({ operator, mobileNumber: mobile, amountBdt: Number(rechargeAmt), turnstileToken }),
      });
      onBumpTurnstile();
      notify('মোবাইল রিচার্জ রিকোয়েস্ট জমা হয়েছে (অ্যাডমিন অনুমোদনের অপেক্ষায়)');
      setActiveForm('none');
      setMobile('');
      await load();
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'রিচার্জ রিকোয়েস্ট ব্যর্থ');
    }
  };

  const submitDonation = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ receiptCode: string }>('/api/wallet/donate', {
        method: 'POST',
        body: JSON.stringify({ orgId, source: donateSource, amount: Number(donateAmt), turnstileToken }),
      });
      onBumpTurnstile();
      notify(`ডোনেশন সফল! রসিদ: ${res.receiptCode}`);
      setActiveForm('none');
      await load();
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ডোনেশন ব্যর্থ');
    }
  };

  return (
    <>
      <PageHead tag="YOUR REWARD CENTER" title="আমার ওয়ালেট" desc="সার্ভার-ভিত্তিক কয়েন লেজার, মাসিক রূপান্তর, রিচার্জ এবং ডোনেশন হিসাব।" />
      <div className="wallet-grid">
        <div className="wallet-main">
          <span>মোট কয়েন ব্যালেন্স</span>
          <div className="wallet-balance"><Coins size={27} /> {bn(user.coinBalance)}</div>
          <p>রূপান্তর হার: {bn(wallet?.coinsPerBdt || 100)} কয়েন = ৳১ (অ্যাডমিন সেটেলমেন্ট অনুযায়ী)</p>
          <div className="wallet-bottom">
            <span><i /> মাসিক সেটেলমেন্ট: {wallet?.settlements.length ? 'সর্বশেষ সম্পন্ন' : 'অপেক্ষমাণ'}</span>
            <span>{wallet?.currentMonth || ''}</span>
          </div>
        </div>
        <div className="cash-card">
          <div className="stat-top"><span>টাকা ব্যালেন্স (BDT)</span><span className="stat-icon mint"><Wallet /></span></div>
          <strong>৳ {bn(user.bdtBalance)}</strong>
          <p>মাসিক সেটেলমেন্টের পর উত্তোলনযোগ্য</p>
          <button className="primary-btn full" onClick={() => setActiveForm('recharge')}>রিচার্জ করুন <ArrowUpRight size={15} /></button>
        </div>
      </div>

      <div className="section-title"><div><span className="eyebrow">AVAILABLE OPTIONS</span><h3>ব্যালেন্স ব্যবহার করুন</h3></div></div>
      <div className="use-grid">
        <div className="use-card">
          <div className="activity-icon mint"><Wallet /></div>
          <h4>মোবাইল রিচার্জ</h4>
          <p>সর্বনিম্ন ৳{bn(wallet?.minRechargeBdt || 20)} (BDT ব্যালেন্স থেকে)</p>
          <button onClick={() => setActiveForm('recharge')}>রিকোয়েস্ট করুন <ChevronRight /></button>
        </div>
        <div className="use-card">
          <div className="activity-icon peach"><Leaf /></div>
          <h4>ডোনেশন</h4>
          <p>কয়েন বা টাকা দিয়ে পরিবেশ উদ্যোগে সহায়তা</p>
          <button onClick={() => setActiveForm('donate')}>সংস্থা দেখুন <ChevronRight /></button>
        </div>
        <div className="use-card">
          <div className="activity-icon green"><TreePine /></div>
          <h4>মাসিক সেটেলমেন্ট</h4>
          <p>{bn(wallet?.settlements.length || 0)}টি সম্পন্ন সেটেলমেন্ট রেকর্ড</p>
          <button onClick={() => void load()}>হিসাব রিফ্রেশ <ChevronRight /></button>
        </div>
      </div>

      {activeForm !== 'none' && (
        <div className="panel mt-16">
          <div className="panel-head">
            <h3>{activeForm === 'recharge' ? 'মোবাইল রিচার্জ রিকোয়েস্ট' : 'পরিবেশ ডোনেশন'}</h3>
            <button className="table-btn" onClick={() => setActiveForm('none')}>বন্ধ করুন</button>
          </div>
          {activeForm === 'recharge' ? (
            <form onSubmit={submitRecharge} className="gc-form mt-12">
              <label>
                <span>অপারেটর</span>
                <select value={operator} onChange={(e) => setOperator(e.target.value)}>
                  {['Grameenphone', 'Robi', 'Banglalink', 'Airtel', 'Teletalk'].map((op) => <option key={op}>{op}</option>)}
                </select>
              </label>
              <label>
                <span>মোবাইল নম্বর (11 ডিজিট)</span>
                <input value={mobile} onChange={(e) => setMobile(e.target.value)} placeholder="017XXXXXXXX" pattern="01[3-9][0-9]{8}" required />
              </label>
              <label>
                <span>পরিমাণ (৳)</span>
                <input type="number" min={wallet?.minRechargeBdt || 20} max={5000} value={rechargeAmt} onChange={(e) => setRechargeAmt(e.target.value)} required />
              </label>
              <TurnstileWidget onToken={onTurnstile} resetSignal={turnstileTick} />
              <button className="primary-btn" type="submit">রিকোয়েস্ট জমা দিন</button>
            </form>
          ) : (
            <form onSubmit={submitDonation} className="gc-form mt-12">
              <label>
                <span>সংস্থা নির্বাচন করুন</span>
                <select value={orgId} onChange={(e) => setOrgId(e.target.value)}>
                  {orgs.map((o) => <option key={o.id} value={o.id}>{o.name} ({o.category})</option>)}
                </select>
              </label>
              <label>
                <span>উৎস</span>
                <select value={donateSource} onChange={(e) => setDonateSource(e.target.value as 'coin' | 'bdt')}>
                  <option value="coin">কয়েন ব্যালেন্স ({bn(user.coinBalance)})</option>
                  <option value="bdt">টাকা ব্যালেন্স (৳{bn(user.bdtBalance)})</option>
                </select>
              </label>
              <label>
                <span>পরিমাণ</span>
                <input type="number" min={1} step="0.5" value={donateAmt} onChange={(e) => setDonateAmt(e.target.value)} required />
              </label>
              <TurnstileWidget onToken={onTurnstile} resetSignal={turnstileTick} />
              <button className="primary-btn" type="submit">ডোনেশন নিশ্চিত করুন</button>
            </form>
          )}
        </div>
      )}

      <div className="panel history">
        <div className="panel-head"><h3>সাম্প্রতিক কয়েন লেজার</h3><span className="tag">অপরিবর্তনীয় রেকর্ড</span></div>
        {(!wallet || wallet.ledger.length === 0) ? (
          <p className="muted mt-12">এখনো কোনো লেনদেন নেই। চেক-ইন বা কুইজ থেকে শুরু করুন।</p>
        ) : (
          wallet.ledger.map((x) => (
            <div className="history-row" key={x.id}>
              <div className="history-icon"><Leaf /></div>
              <div><b>{x.note}</b><small>{new Date(x.createdAt).toLocaleString('bn-BD')} • ব্যালেন্স: {bn(x.balanceAfter)}</small></div>
              <strong className={x.amount >= 0 ? 'green-text' : 'red-text'}>{x.amount >= 0 ? '+' : ''}{bn(x.amount)}</strong>
            </div>
          ))
        )}
      </div>

      {wallet && wallet.redemptions.length > 0 && (
        <div className="panel history">
          <div className="panel-head"><h3>রিচার্জ রিকোয়েস্টসমূহ</h3></div>
          {wallet.redemptions.map((r) => (
            <div className="history-row" key={r.id}>
              <div className="history-icon"><Wallet /></div>
              <div><b>{r.operator} • {r.mobileNumber}</b><small>{new Date(r.createdAt).toLocaleString('bn-BD')}</small></div>
              <span className={`status-pill ${r.status}`}>{r.status}</span>
              <strong>৳{bn(r.amountBdt)}</strong>
            </div>
          ))}
        </div>
      )}
    </>
  );
}

function TV({ tab, setTab }: { tab: string; setTab: (s: string) => void }) {
  const [channels, setChannels] = useState<TvChannel[]>([]);
  useEffect(() => {
    apiRequest<{ channels: TvChannel[] }>('/api/tv/channels').then((d) => setChannels(d.channels)).catch(() => {});
  }, []);
  const filtered = channels.filter((x) => tab === 'সব' || x.category === tab);
  return (
    <>
      <PageHead tag="WATCH • LEARN • INSPIRE" title="GreenCity লাইভ টিভি" desc="পরিবেশ, প্রকৃতি ও বিশ্বজুড়ে অনুপ্রেরণামূলক কনটেন্ট দেখুন।" />
      <div className="tv-feature">
        <div className="tv-screen">
          <div className="play-circle"><Play fill="currentColor" /></div>
          <span className="tv-live">● LIVE CHANNEL</span>
          <div className="tv-screen-title">NATURE<br /><em>IN FOCUS</em></div>
          <small>অনুমোদিত YouTube এম্বেড যুক্ত হলে এখানে প্রদর্শিত হবে</small>
        </div>
        <div className="tv-feature-info">
          <span className="tag">FEATURED CHANNEL</span>
          <h2>প্রকৃতির সঙ্গে থাকুন</h2>
          <p>প্রকৃতি ও পরিবেশ বিষয়ক ভিডিও এবং নির্বাচিত লাইভ চ্যানেল উপভোগ করুন।</p>
          <div className="rule"><Play /> YouTube নিরাপদ এম্বেড সমর্থিত</div>
          <div className="rule"><ShieldCheck /> ডোমেইন-ভ্যালিডেটেড কনটেন্ট সোর্স</div>
        </div>
      </div>
      <div className="section-title"><div><span className="eyebrow">EXPLORE CHANNELS</span><h3>চ্যানেলসমূহ</h3></div></div>
      <div className="filter-tabs">
        {['সব', 'প্রকৃতি', 'শিক্ষা', 'ডকুমেন্টারি'].map((x) => (
          <button className={tab === x ? 'active' : ''} onClick={() => setTab(x)} key={x}>{x}</button>
        ))}
      </div>
      <div className="channel-grid">
        {filtered.map((x) => (
          <div className="channel-card" key={x.id}>
            <div>{x.emoji}<Play size={16} /></div>
            <b>{x.title}</b>
            <small>{x.category}</small>
          </div>
        ))}
      </div>
      <p className="ad-note">ব্যানার বিজ্ঞাপনের স্থান — অ্যাড-নেটওয়ার্ক অনুমোদনের পর সক্রিয় হবে</p>
    </>
  );
}

function Leaderboard({ currentUserId }: { currentUserId: string }) {
  const [leaders, setLeaders] = useState<LeaderEntry[]>([]);
  useEffect(() => {
    apiRequest<{ leaders: LeaderEntry[] }>('/api/leaderboard').then((d) => setLeaders(d.leaders)).catch(() => {});
  }, []);
  const top3 = leaders.slice(0, 3);
  return (
    <>
      <PageHead tag="COMMUNITY CHALLENGE" title="লাইভ লিডারবোর্ড" desc="সার্ভার লেজারে নিবন্ধিত প্রকৃত সদস্যদের র‍্যাঙ্কিং।" />
      <div className="leader-hero">
        <Trophy size={36} />
        <h2>সবুজের পথে এগিয়ে</h2>
        <p>আপনার ভালো কাজ অন্যদেরও অনুপ্রাণিত করুক।</p>
        {top3.length > 0 && (
          <div className="podium">
            {top3[1] && <div><span>🥈</span><b>{top3[1].name}</b><small>{bn(top3[1].coinBalance)} কয়েন</small></div>}
            {top3[0] && <div className="first"><span>🏆</span><b>{top3[0].name}</b><small>{bn(top3[0].coinBalance)} কয়েন</small></div>}
            {top3[2] && <div><span>🥉</span><b>{top3[2].name}</b><small>{bn(top3[2].coinBalance)} কয়েন</small></div>}
          </div>
        )}
      </div>
      <div className="panel rank-list">
        {leaders.length === 0 ? (
          <p className="muted">এখনো কোনো র‍্যাঙ্কিং রেকর্ড তৈরি হয়নি।</p>
        ) : (
          leaders.map((r) => (
            <div className="rank-row" key={r.id}>
              <span>{String(r.rank).padStart(2, '0')}</span>
              <div className="avatar">{r.name[0]}</div>
              <b>{r.id === currentUserId ? `আপনি — ${r.name}` : r.name}</b>
              <strong>{bn(r.coinBalance)} <small>কয়েন</small></strong>
            </div>
          ))
        )}
      </div>
    </>
  );
}

function Missions({ user, summary }: { user: UserProfile; summary: DashboardSummary | null }) {
  const streak = Math.min(7, user.checkinStreak);
  const trees = summary?.treeCount || 0;
  const quiz = user.quizCorrectTotal;
  const badges = [
    { icon: '🌱', title: 'প্রথম গাছ', desc: 'প্রথম গাছ লাগান', unlocked: trees >= 1 },
    { icon: '🧠', title: 'জ্ঞানী', desc: '১০০টি সঠিক উত্তর', unlocked: quiz >= 100 },
    { icon: '🔥', title: 'ধারাবাহিক', desc: '৭ দিন চেক-ইন', unlocked: user.checkinStreak >= 7 },
    { icon: '🌍', title: 'ইকো হিরো', desc: '১০টি গাছ বড় করুন', unlocked: trees >= 10 },
  ];
  return (
    <>
      <PageHead tag="YOUR GREEN JOURNEY" title="মিশন ও ব্যাজ" desc="সার্ভার থেকে গণনাকৃত আপনার প্রকৃত অগ্রগতি।" />
      <div className="mission-highlight">
        <div>
          <span className="eyebrow">WEEKLY CHALLENGE</span>
          <h2>৭ দিন টানা চেক-ইন</h2>
          <p>আপনার ধারাবাহিকতা গড়ে তুলুন।</p>
          <div className="progress"><i style={{ width: `${Math.round((streak / 7) * 100)}%` }} /></div>
          <small>{bn(streak)} / ৭ দিন সম্পন্ন</small>
        </div>
        <div className="mission-medal">🏅</div>
      </div>
      <div className="section-title"><div><span className="eyebrow">ACHIEVEMENTS</span><h3>আপনার ব্যাজ</h3></div></div>
      <div className="badge-grid">
        {badges.map((b) => (
          <div className={`badge-card ${b.unlocked ? '' : 'locked'}`} key={b.title}>
            <span>{b.unlocked ? b.icon : '🔒'}</span>
            <b>{b.title}</b>
            <small>{b.desc}</small>
          </div>
        ))}
      </div>
    </>
  );
}

function Profile({
  user, summary, config, onLogout, notify,
}: {
  user: UserProfile;
  summary: DashboardSummary | null;
  config: AppConfig | null;
  onLogout: () => void;
  notify: (s: string) => void;
}) {
  return (
    <>
      <PageHead tag="YOUR ACCOUNT" title="আমার প্রোফাইল" desc="আপনার ব্যক্তিগত তথ্য, সংযুক্ত নিরাপত্তা ও অ্যাকাউন্ট সেটিংস।" />
      <div className="profile-layout">
        <div className="panel profile-card">
          <div className="profile-avatar">{(user.name || 'G')[0]}</div>
          <h2>{user.name}</h2>
          <p>{user.email}</p>
          <span className="tag">{user.role === 'admin' ? 'ADMIN MEMBER' : 'GREEN MEMBER'}</span>
          <div className="profile-stats">
            <div><b>{bn(user.coinBalance)}</b><small>মোট কয়েন</small></div>
            <div><b>{bn(summary?.treeCount || 0)}</b><small>গাছ</small></div>
            <div><b>#{bn(summary?.rank || 1)}</b><small>র‍্যাঙ্ক</small></div>
          </div>
        </div>
        <div className="panel profile-settings">
          <h3>অ্যাকাউন্ট ও নিরাপত্তা</h3>
          <button onClick={() => notify(`ইমেইল ভেরিফিকেশন: ${user.emailVerified ? 'ভেরিফাইড' : 'ভেরিফাই বাকি'}`)}>
            ইমেইল ভেরিফিকেশন <span className="tag">{user.emailVerified ? 'ভেরিফাইড' : 'বাকি'}</span>
          </button>
          <button onClick={() => notify(`সাইন-ইন মাধ্যম: ${user.authProvider === 'google.com' ? 'Google (Firebase)' : 'Email / Password (Firebase)'}`)}>
            সাইন-ইন মাধ্যম <span className="tag">{user.authProvider === 'google.com' ? 'Google' : 'Email/Password'}</span>
          </button>
          <button onClick={() => notify(`সার্ভার রানটাইম: ${config?.runtime || 'unknown'}`)}>
            ব্যাকএন্ড রানটাইম <span className="tag">{config?.runtime || '...'}</span>
          </button>
          <button onClick={() => notify(`Turnstile: ${config?.turnstileConfigured ? 'সক্রিয়' : 'কনফিগার প্রয়োজন'}`)}>
            Turnstile ও ফ্রড সুরক্ষা <span className="tag">{config?.turnstileConfigured ? 'সক্রিয়' : 'রেট লিমিট'}</span>
          </button>
          <button onClick={() => notify(`সঠিক কুইজ উত্তর: ${bn(user.quizCorrectTotal)}`)}>
            মোট সঠিক কুইজ উত্তর <span className="tag">{bn(user.quizCorrectTotal)}</span>
          </button>
          <button className="logout" onClick={onLogout}><LogOut /> লগআউট</button>
        </div>
      </div>
    </>
  );
}

export default App;
