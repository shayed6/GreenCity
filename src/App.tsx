import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import {
  Leaf, LayoutDashboard, CircleHelp, Gift, TreePine, Wallet, Tv, Trophy,
  Target, UserRound, Menu, Bell, ChevronRight, Coins, Sprout,
  Play, CheckCircle2, ArrowUpRight, Copy, UserPlus,
  Sparkles, ShieldCheck, LogOut, X, ShieldAlert, Calculator, Share2, Footprints,
  Volume2, VolumeX, Flag, RefreshCw
} from 'lucide-react';
import {
  firebaseLogout,
  friendlyFirebaseError,
  getFirebaseAuth,
  isFirebaseClientConfigured,
  onAuthStateChanged,
  refreshFirebaseUser,
  resendVerificationEmail,
  testFirestoreConnection,
  type FirebaseUser,
} from './lib/firebase';
import {
  bdDayNow,
  claimDailyCheckin,
  claimDailyScratch,
  ensureUserProfile,
  getNextQuizQuestion,
  loadAppConfig,
  loadDonationOrgs,
  loadLeaderboard,
  loadMyReferrals,
  loadWalletData,
  requestRecharge,
  submitDonation,
  submitQuizAnswer,
} from './lib/firestore';
import { AuthGate, PENDING_REF_CODE_KEY } from './components/AuthGate';
import { AdminPanel } from './components/AdminPanel';
import { CarbonCalculator } from './components/CarbonCalculator';
import { TreePlantation } from './components/TreePlantation';
import { TestAdModal } from './components/TestAdModal';
import { AdBlockBanner } from './components/AdBlockBanner';
import { AdBlockPopup } from './components/AdBlockPopup';
import { CoinRain } from './components/CoinRain';
import { ScratchCanvas } from './components/ScratchCanvas';
import { Walkinghub } from './components/Walkinghub';
import { XpConvertCard } from './components/XpConvertCard';
import { LiveTvPage } from './components/LiveTvPage';
import { BonusAdCard } from './components/BonusAdCard';
import { formatBnCoin, splitBnCoin, useAnimatedCoinValue } from './components/AnimatedCoinBalance';
import { checkAdBlocker, type AdGuardResult } from './lib/adBlockGuard';
import {
  isNatureSoundEnabled,
  playCoinSound,
  playQuizCorrectSound,
  playQuizWrongSound,
  setNatureSoundEnabled,
  subscribeSoundPreference,
} from './lib/natureAudio';
import { IronMindHub } from './ironmind/IronMindHub';
import { QUIZ_REPORT_REASONS, saveQuizReport } from './data/quizReports';
import {
  QUIZ_AD_INTERVAL,
  REFERRAL_THRESHOLD_CENTS,
  SCRATCH_CYCLE_CENTS,
  type AppConfig,
  type DashboardSummary,
  type DonationOrg,
  type LeaderEntry,
  type Page,
  type QuizQuestion,
  type ReferralRecord,
  type UserProfile,
  type WalletData,
} from './types';

const baseNav: { id: Page; label: string; icon: typeof LayoutDashboard }[] = [
  { id: 'home', label: 'হোম', icon: LayoutDashboard },
  { id: 'quiz', label: 'কুইজ', icon: CircleHelp },
  { id: 'scratch', label: 'স্ক্র্যাচ', icon: Gift },
  { id: 'trees', label: 'গাছ লাগান', icon: TreePine },
  { id: 'walkinghub', label: 'Walkinghub', icon: Footprints },
  { id: 'wallet', label: 'ওয়ালেট', icon: Wallet },
  { id: 'tv', label: 'লাইভ টিভি', icon: Tv },
  { id: 'leaderboard', label: 'লিডারবোর্ড', icon: Trophy },
  { id: 'missions', label: 'মিশন', icon: Target },
  { id: 'carbon', label: 'কার্বন হিসাব', icon: Calculator },
  { id: 'ironmind', label: 'IronMind', icon: ShieldCheck },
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

function requireCurrentFbUser(): FirebaseUser {
  const u = getFirebaseAuth()?.currentUser;
  if (!u) throw new Error('আগে সাইন ইন করুন।');
  return u;
}

function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [authChecking, setAuthChecking] = useState<boolean>(isFirebaseClientConfigured);
  const [authSyncError, setAuthSyncError] = useState<string>('');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [page, setPage] = useState<Page>('home');
  const [menu, setMenu] = useState(false);
  const [toast, setToast] = useState('');
  const [adGuard, setAdGuard] = useState<AdGuardResult | null>(null);
  const [adGuardChecking, setAdGuardChecking] = useState(false);
  const [adPopupOpen, setAdPopupOpen] = useState(false);
  const [coinBurst, setCoinBurst] = useState<{ seq: number; label: string }>({ seq: 0, label: '' });
  const [soundOn, setSoundOn] = useState<boolean>(() => isNatureSoundEnabled());
  const autoBonusAttemptedRef = useRef<string | null>(null);
  const tabIdRef = useRef<string>(`${Date.now()}_${Math.random().toString(36).slice(2, 8)}`);

  useEffect(() => subscribeSoundPreference(setSoundOn), []);

  const notify = useCallback((s: string) => {
    setToast(s);
    window.setTimeout(() => setToast(''), 3200);
  }, []);

  const toggleSound = useCallback(() => {
    const next = !isNatureSoundEnabled();
    setSoundOn(next);
    setNatureSoundEnabled(next);
    if (next) {
      playCoinSound();
    }
    notify(next ? 'সাউন্ড ইফেক্ট চালু হয়েছে' : 'সাউন্ড ইফেক্ট বন্ধ করা হয়েছে');
  }, [notify]);

  const triggerCoinRain = useCallback((label = '', skipSound = false) => {
    if (!skipSound) {
      playCoinSound();
    }
    setCoinBurst({ seq: Date.now(), label });
  }, []);

  const loadConfig = useCallback(async () => {
    try {
      const cfg = await loadAppConfig();
      setConfig(cfg);
    } catch {
      // ignore initial offline load
    }
  }, []);

  useEffect(() => {
    void testFirestoreConnection();
    void loadConfig();
  }, [loadConfig]);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu]);

  const verifyAdBlock = useCallback(async (quietIfOk = true): Promise<boolean> => {
    setAdGuardChecking(true);
    try {
      const res = await checkAdBlocker();
      setAdGuard(res);
      if (res.blocked) {
        setAdPopupOpen(true);
        if (!quietIfOk) {
          notify('কয়েন পেতে অ্যাডব্লকার বন্ধ করুন');
        }
        return false;
      }
      setAdPopupOpen(false);
      if (!quietIfOk) {
        notify('অ্যাডব্লকার বন্ধ পাওয়া গেছে! এখন কয়েন আয় করতে পারবেন।');
      }
      return true;
    } finally {
      setAdGuardChecking(false);
    }
  }, [notify]);

  const handleGuardResult = useCallback((res: AdGuardResult) => {
    setAdGuard(res);
    if (res.blocked) {
      setAdPopupOpen(true);
    } else {
      setAdPopupOpen(false);
    }
  }, []);

  useEffect(() => {
    if (!user) return;
    void verifyAdBlock(true);
  }, [user?.id, verifyAdBlock]);

  const refreshMe = useCallback(async (throwOnError = false) => {
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser) return null;
    try {
      let pendingRef: string | null = null;
      try {
        pendingRef = sessionStorage.getItem(PENDING_REF_CODE_KEY);
      } catch {
        pendingRef = null;
      }
      const data = await ensureUserProfile(fbUser, pendingRef);
      try {
        if (pendingRef) sessionStorage.removeItem(PENDING_REF_CODE_KEY);
      } catch {
        // ignore
      }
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

  // Automatic daily login bonus (+0.25 coin, once per BD day) using existing claimDailyCheckin
  useEffect(() => {
    if (!user || !summary || !adGuard) return;
    if (adGuard.blocked) return; // Do not award coins when ad blocker is active
    if (!user.emailVerified || user.isBanned) return;

    const bdDay = summary.bdDay || bdDayNow();
    const keySuffix = `${user.id}_${bdDay}`;
    const doneKey = `gc_auto_login_bonus_done_${keySuffix}`;
    const lockKey = `gc_auto_login_bonus_lock_${keySuffix}`;
    const deniedSessionKey = `gc_auto_login_bonus_denied_${keySuffix}`;

    const markDone = () => {
      try {
        localStorage.setItem(doneKey, '1');
        localStorage.removeItem(lockKey);
        sessionStorage.removeItem(deniedSessionKey);
      } catch {
        // ignore storage errors
      }
    };

    if (summary.checkedInToday || user.lastCheckinDay >= bdDay) {
      markDone();
      return;
    }

    if (autoBonusAttemptedRef.current === keySuffix) return;

    try {
      if (localStorage.getItem(doneKey) === '1' || sessionStorage.getItem(deniedSessionKey) === '1') {
        autoBonusAttemptedRef.current = keySuffix;
        return;
      }
      const existingLock = localStorage.getItem(lockKey);
      if (existingLock) {
        const lockTs = Number(existingLock.split(':')[0] || 0);
        if (Number.isFinite(lockTs) && Date.now() - lockTs < 30_000) {
          return; // Another tab is already claiming today's bonus
        }
      }
    } catch {
      // proceed to server-side transaction which strictly prevents duplicates
    }

    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser || fbUser.uid !== user.id) return;

    const myLockVal = `${Date.now()}:${tabIdRef.current}`;
    try {
      localStorage.setItem(lockKey, myLockVal);
      if (localStorage.getItem(lockKey) !== myLockVal) {
        return; // Lost race with another tab
      }
    } catch {
      // ignore storage errors
    }

    autoBonusAttemptedRef.current = keySuffix;

    let cancelled = false;
    (async () => {
      try {
        await claimDailyCheckin(fbUser);
        markDone();
        if (!cancelled) {
          triggerCoinRain('+০.২৫ কয়েন');
          notify('আজকের লগইন বোনাস +০.২৫ কয়েন');
          await refreshMe(false);
        }
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('ইতিমধ্যেই সম্পন্ন')) {
          markDone();
          return;
        }
        if (msg.includes('permission-denied')) {
          try {
            sessionStorage.setItem(deniedSessionKey, '1');
          } catch {
            // ignore
          }
        }
        try {
          if (localStorage.getItem(lockKey) === myLockVal) {
            localStorage.removeItem(lockKey);
          }
        } catch {
          // ignore
        }
        console.warn('Auto login bonus skipped:', err);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    user?.id,
    user?.emailVerified,
    user?.isBanned,
    user?.lastCheckinDay,
    summary?.bdDay,
    summary?.checkedInToday,
    adGuard?.blocked,
    adGuard,
    notify,
    refreshMe,
    triggerCoinRain,
  ]);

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
      } catch (e) {
        const msg = e instanceof Error ? e.message : 'অ্যাকাউন্টের তথ্য লোড করা যায়নি।';
        setUser(null);
        setSummary(null);
        setAuthSyncError(msg);
        notify(msg);
      } finally {
        setAuthChecking(false);
      }
    });

    return () => unsubscribe();
  }, [refreshMe, notify]);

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
          <div className="brand-mark brand-mark-gold"><Leaf size={23} /></div>
          <h3>অ্যাকাউন্ট খোলা হচ্ছে…</h3>
          <p className="muted">আপনার তথ্য ও ব্যালেন্স প্রস্তুত করা হচ্ছে।</p>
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
        <AuthGate config={config} notify={notify} />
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

  const initial = (user.name || 'G').charAt(0);

  return (
    <div className="app-shell">
      <aside className={`sidebar ${menu ? 'open' : ''}`}>
        <div className="brand">
          <div className="brand-mark"><Leaf size={23} /></div>
          <div><b>GreenCity</b><small>GROW A GREENER FUTURE</small></div>
          <button type="button" className="close-menu" aria-label="মেনু বন্ধ করুন" onClick={() => setMenu(false)}><X /></button>
        </div>
        <div className="side-label">মেনু</div>
        <nav aria-label="প্রধান মেনু">
          {nav.map((n) => (
            <button
              key={n.id}
              type="button"
              onClick={() => go(n.id)}
              className={`nav-item ${page === n.id ? 'active' : ''}`}
              aria-current={page === n.id ? 'page' : undefined}
            >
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
            <button type="button" className="menu-btn" aria-label="মেনু খুলুন" onClick={() => setMenu(true)}><Menu /></button>
            <div>
              <span className="eyebrow">খেলুন · শিখুন · গাছ লাগান</span>
              <h1>{nav.find((n) => n.id === page)?.label || 'হোম'}</h1>
            </div>
          </div>
          <div className="top-actions">
            <TopbarCoinChip balance={user.coinBalance} pulseKey={coinBurst.seq} onOpenWallet={() => go('wallet')} />
            <button
              type="button"
              className={`icon-btn topbar-sound-btn ${soundOn ? 'sound-on' : 'sound-off'}`}
              onClick={toggleSound}
              aria-label={soundOn ? 'সাউন্ড ইফেক্ট বন্ধ করুন' : 'সাউন্ড ইফেক্ট চালু করুন'}
              aria-pressed={soundOn}
              title={soundOn ? 'সাউন্ড চালু (কয়েন, কুইজ ও গাছ)' : 'সাউন্ড বন্ধ (মিউট)'}
            >
              {soundOn ? <Volume2 size={18} /> : <VolumeX size={18} />}
            </button>
            <button className="icon-btn" onClick={() => notify('নতুন নোটিফিকেশন নেই')} aria-label="নোটিফিকেশন"><Bell size={19} /><i /></button>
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
              adGuard={adGuard}
              adGuardChecking={adGuardChecking}
              onVerifyAdBlock={verifyAdBlock}
              onGuardResult={handleGuardResult}
              onRefreshMe={refreshMeVoid}
              onCoinEarn={triggerCoinRain}
              notify={notify}
              go={go}
              pulseKey={coinBurst.seq}
            />
          )}
          {page === 'quiz' && (
            <Quiz
              user={user}
              config={config}
              notify={notify}
              onRefreshMe={refreshMeVoid}
              adGuard={adGuard}
              adGuardChecking={adGuardChecking}
              onVerifyAdBlock={verifyAdBlock}
              onGuardResult={handleGuardResult}
              onCoinEarn={triggerCoinRain}
            />
          )}
          {page === 'scratch' && (
            <Scratch
              user={user}
              summary={summary}
              config={config}
              notify={notify}
              onRefreshMe={refreshMeVoid}
              adGuard={adGuard}
              adGuardChecking={adGuardChecking}
              onVerifyAdBlock={verifyAdBlock}
              onGuardResult={handleGuardResult}
              onCoinEarn={triggerCoinRain}
            />
          )}
          {page === 'trees' && (
            <TreePlantation
              user={user}
              notify={notify}
              onRefreshMe={refreshMeVoid}
              adGuard={adGuard}
              adGuardChecking={adGuardChecking}
              onVerifyAdBlock={verifyAdBlock}
              onCoinEarn={triggerCoinRain}
            />
          )}
          {page === 'walkinghub' && (
            <Walkinghub
              user={user}
              notify={notify}
              onRefreshMe={refreshMeVoid}
              onCoinEarn={triggerCoinRain}
            />
          )}
          {page === 'wallet' && <WalletPage user={user} notify={notify} onRefreshMe={refreshMeVoid} />}
          {page === 'tv' && (
            <LiveTvPage
              user={user}
              notify={notify}
              onRefreshMe={refreshMeVoid}
              onCoinEarn={triggerCoinRain}
              adGuard={adGuard}
              adGuardChecking={adGuardChecking}
              onVerifyAdBlock={verifyAdBlock}
            />
          )}
          {page === 'leaderboard' && (
            <Leaderboard
              currentUserId={user.id}
              currentUserName={user.name}
              currentUserCoins={user.coinBalance}
              fallbackRank={summary?.rank}
              notify={notify}
            />
          )}
          {page === 'missions' && <Missions user={user} summary={summary} notify={notify} />}
          {page === 'carbon' && <CarbonCalculator go={go} notify={notify} />}
          {page === 'ironmind' && <IronMindHub user={user} notify={notify} />}
          {page === 'profile' && (
            <Profile
              user={user}
              summary={summary}
              soundOn={soundOn}
              onToggleSound={toggleSound}
              onLogout={logout}
              notify={notify}
            />
          )}
          {page === 'admin' && user.role === 'admin' && <AdminPanel adminUid={user.id} notify={notify} onRefreshMe={refreshMeVoid} onConfigUpdated={loadConfig} />}
        </div>
        <footer className="footer">
          © 2026 GreenCity <span>·</span> খেলুন, শিখুন, গাছ লাগান
          <span className="secure"><ShieldCheck size={13} /> নিরাপদ ও যাচাইকৃত পুরস্কার</span>
        </footer>
      </main>
      <CoinRain trigger={coinBurst.seq} amountLabel={coinBurst.label} />
      <AdBlockPopup
        open={adPopupOpen && Boolean(adGuard?.blocked)}
        checking={adGuardChecking}
        onRecheck={() => void verifyAdBlock(false)}
        onClose={() => setAdPopupOpen(false)}
      />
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
  user, summary, config, adGuard, adGuardChecking, onVerifyAdBlock, onGuardResult, onRefreshMe, onCoinEarn, notify, go, pulseKey,
}: {
  user: UserProfile;
  summary: DashboardSummary | null;
  config: AppConfig | null;
  adGuard: AdGuardResult | null;
  adGuardChecking: boolean;
  onVerifyAdBlock: (quietIfOk?: boolean) => Promise<boolean>;
  onGuardResult: (res: AdGuardResult) => void;
  onRefreshMe: () => Promise<void>;
  onCoinEarn: (label?: string) => void;
  notify: (s: string) => void;
  go: (p: Page) => void;
  pulseKey?: number;
}) {
  const { display: animBalance, popping: heroPop } = useAnimatedCoinValue(user.coinBalance, pulseKey || 0);
  const coinParts = splitBnCoin(animBalance);
  const refPct = Math.min(100, Math.round((user.totalEarnedCents / REFERRAL_THRESHOLD_CENTS) * 100));
  return (
    <>
      <section className="hero-dashboard-grid">
        <div className="home-coin-hero">
          <div className="coin-hero-glow" aria-hidden="true" />
          <div className="coin-hero-top">
            <span className="coin-hero-label"><Coins size={16} /> মোট কয়েন ব্যালেন্স</span>
            <span className="coin-hero-today">আজ +{bn(summary?.todayEarned || 0)}</span>
          </div>
          <div className={`coin-hero-value ${heroPop ? 'coin-pop' : ''}`}>
            <strong>{coinParts.whole}.<small>{coinParts.frac}</small></strong>
            <span className="coin-hero-unit">কয়েন</span>
          </div>
          <div className="coin-hero-sub">
            <span>টাকা ব্যালেন্স: <b>৳{bn(user.bdtBalance)}</b></span>
            <span>র‍্যাংক: <b>#{bn(summary?.rank || 1)}</b></span>
          </div>
          <div className="hero-buttons">
            <button type="button" className="btn-gold" onClick={() => go('trees')}>গাছ লাগান <ArrowUpRight size={16} /></button>
            <button type="button" className="btn-glass" onClick={() => go('wallet')}>ওয়ালেট</button>
          </div>
        </div>
      </section>

      <section className="stats-grid home-mini-stats">
        <div className="stat-card">
          <div className="stat-top"><span>আজকের অর্জন</span><span className="stat-icon gold"><Coins size={18} /></span></div>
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
        <div className="stat-card">
          <div className="stat-top"><span>টাকা ব্যালেন্স</span><span className="stat-icon mint"><Wallet size={18} /></span></div>
          <strong>৳{bn(user.bdtBalance)}</strong>
          <div className="stat-foot">মাসিক ৫০% আয় ভাগ</div>
        </div>
      </section>

      <div className="section-title">
        <div><span className="eyebrow">খেলুন · শিখুন · গাছ লাগান</span><h3>আজকের কার্যক্রম</h3></div>
        <button className="text-link" onClick={() => go('missions')}>সব দেখুন <ChevronRight size={16} /></button>
      </div>
      <BonusAdCard
        user={user}
        config={config}
        adGuard={adGuard}
        onVerifyAdBlock={onVerifyAdBlock}
        onGuardResult={onGuardResult}
        onRefreshMe={onRefreshMe}
        onCoinEarn={onCoinEarn}
        notify={notify}
      />
      <AdBlockBanner
        guard={adGuard}
        checking={adGuardChecking}
        onRecheck={() => void onVerifyAdBlock(false)}
      />
      <section className="activity-grid colorful-features">
        <Activity icon={<CircleHelp />} tint="purple" title="দৈনিক কুইজ" sub="জ্ঞান বাড়ান, কয়েন জিতুন" reward="০.৫০ / সঠিক উত্তর" button="কুইজ খেলুন" onClick={() => go('quiz')} />
        <Activity icon={<Gift />} tint="peach" title="লাকি স্ক্র্যাচ" sub={summary?.scratchClaimedToday ? 'কাল আসুন' : 'আঙুল ঘষে পুরস্কার খুলুন'} reward="০.২৫–৫ চক্র" button={summary?.scratchClaimedToday ? 'কাল আসুন' : 'স্ক্র্যাচ করুন'} done={summary?.scratchClaimedToday} onClick={() => go('scratch')} />
        <Activity icon={<TreePine />} tint="green" title="ট্রী প্ল্যান্টেশন" sub="ভার্চুয়ালি গাছ বড় করুন" reward="২× পর্যন্ত রিটার্ন" button="গাছ লাগান" onClick={() => go('trees')} />
        <Activity icon={<ShieldCheck />} tint="mint" title="IronMind" sub="অভ্যাস, ফোকাস ও নামাজ" reward="আলাদা XP ও ব্যাজ" button="শুরু করুন" onClick={() => go('ironmind')} />
      </section>
      <section className="lower-grid">
        <div className="panel impact-panel">
          <div className="panel-head"><div><span className="eyebrow">YOUR GREEN IMPACT</span><h3>সবুজ অবদান ও রেফারেল লক্ষ্য</h3></div><span className="tag">কোড: {user.referralCode}</span></div>
          <div className="impact-content">
            <div className="impact-visual">🌱<span>{String(summary?.treeCount || 0).padStart(2, '0')}</span></div>
            <div style={{ flex: 1 }}>
              <strong>{bn(user.totalEarnedBalance)} / ৫,০০০ কয়েন অর্জিত</strong>
              <div className="progress progress-animated"><i style={{ width: `${refPct}%` }} /></div>
              <p>বন্ধু ৫,০০০ কয়েন অর্জন করলে অ্যাডমিন অনুমোদনের পর রেফারকারী একবারই ৫০০ কয়েন বোনাস পাবেন।</p>
              <button className="text-link" onClick={() => go('trees')}>বাগান দেখুন <ChevronRight size={15} /></button>
            </div>
          </div>
        </div>
        <div className="panel quick-panel">
          <div className="panel-head"><div><span className="eyebrow">QUICK ACCESS</span><h3>দ্রুত প্রবেশ</h3></div></div>
          <div className="quick-links">
            <button onClick={() => go('carbon')}><Calculator />কার্বন ক্যালকুলেটর<ChevronRight /></button>
            <button onClick={() => go('ironmind')}><ShieldCheck />IronMind (শৃঙ্খলা ও নামাজ)<ChevronRight /></button>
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
  user, config, notify, onRefreshMe, adGuard, adGuardChecking, onVerifyAdBlock, onGuardResult, onCoinEarn,
}: {
  user: UserProfile;
  config: AppConfig | null;
  notify: (s: string) => void;
  onRefreshMe: () => Promise<void>;
  adGuard: AdGuardResult | null;
  adGuardChecking: boolean;
  onVerifyAdBlock: (quietIfOk?: boolean) => Promise<boolean>;
  onGuardResult: (res: AdGuardResult) => void;
  onCoinEarn: (label?: string, skipSound?: boolean) => void;
}) {
  const [question, setQuestion] = useState<QuizQuestion | null>(null);
  const [answeredToday, setAnsweredToday] = useState(0);
  const [dailyLimit, setDailyLimit] = useState(100);
  const [bankSize, setBankSize] = useState(0);
  const [allBankDoneToday, setAllBankDoneToday] = useState(false);
  const [completed, setCompleted] = useState(false);
  const [answer, setAnswer] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ isCorrect: boolean; correctIndex: number; explanation: string; reward: number } | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  // Rewarded ad checkpoint after every 5 questions
  const adGateStorageKey = `gc_quiz_ad_gate_${user.id}_${new Date(Date.now() + 6 * 3600 * 1000).toISOString().slice(0, 10)}`;
  const [unlockedCheckpoint, setUnlockedCheckpoint] = useState<number>(() => {
    try {
      return Number(window.localStorage.getItem(adGateStorageKey) || 0);
    } catch {
      return 0;
    }
  });
  const [adOpen, setAdOpen] = useState(false);

  // Report modal state
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>(QUIZ_REPORT_REASONS[0]);
  const [reportNote, setReportNote] = useState('');
  const [reportedIds, setReportedIds] = useState<Record<string, boolean>>({});

  const loadNext = useCallback(async (forceRefresh = false) => {
    if (forceRefresh) setRefreshing(true);
    try {
      const data = await getNextQuizQuestion(user.id, { forceRefresh });
      setQuestion(data.question);
      setAnsweredToday(data.answeredToday);
      setDailyLimit(data.dailyLimit);
      setBankSize(data.bankSize);
      setAllBankDoneToday(data.allBankDoneToday);
      setCompleted(data.completed);
      setAnswer(null);
      setFeedback(null);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'কুইজ লোড করা যায়নি');
    } finally {
      if (forceRefresh) setRefreshing(false);
    }
  }, [notify, user.id]);

  useEffect(() => {
    void loadNext();
  }, [loadNext]);

  const currentRequiredCheckpoint = answeredToday >= QUIZ_AD_INTERVAL
    ? Math.floor(answeredToday / QUIZ_AD_INTERVAL) * QUIZ_AD_INTERVAL
    : 0;
  const needsAdGate = Boolean(
    !completed && question && currentRequiredCheckpoint > 0 && unlockedCheckpoint < currentRequiredCheckpoint
  );
  const untilNextAd = QUIZ_AD_INTERVAL - (answeredToday % QUIZ_AD_INTERVAL);

  const handleOpenQuizAd = async () => {
    const ok = await onVerifyAdBlock(true);
    if (!ok) {
      notify('পরবর্তী ৫টি প্রশ্ন খেলতে অ্যাডব্লকার বন্ধ করুন।');
      return;
    }
    setAdOpen(true);
  };

  const handleQuizAdComplete = () => {
    setAdOpen(false);
    const nextCheckpoint = Math.max(unlockedCheckpoint, currentRequiredCheckpoint);
    setUnlockedCheckpoint(nextCheckpoint);
    try {
      window.localStorage.setItem(adGateStorageKey, String(nextCheckpoint));
    } catch {
      // ignore storage quota errors
    }
    notify('বিজ্ঞাপন সম্পন্ন! পরবর্তী ৫টি প্রশ্ন আনলক হয়েছে।');
  };

  const handleQuizAdCancel = () => {
    setAdOpen(false);
    notify('পরবর্তী প্রশ্ন আনলক করতে বিজ্ঞাপনটি পুরো শেষ করুন।');
  };

  const submitAnswer = async () => {
    if (!question || answer === null || needsAdGate) return;
    setSubmitting(true);
    try {
      const ok = await onVerifyAdBlock(true);
      if (!ok) {
        notify('কয়েন পেতে অ্যাডব্লকার বন্ধ করুন');
        return;
      }
      const res = await submitQuizAnswer(requireCurrentFbUser(), question.id, answer);
      setFeedback({
        isCorrect: res.isCorrect,
        correctIndex: res.correctIndex,
        explanation: res.explanation,
        reward: res.reward,
      });
      setAnsweredToday(res.answeredToday);
      if (res.isCorrect) {
        playQuizCorrectSound();
        onCoinEarn(`+${bn(res.reward)} কয়েন`, true);
      } else {
        playQuizWrongSound();
      }
      notify(res.isCorrect ? `সঠিক উত্তর! +${bn(res.reward)} কয়েন অর্জিত` : 'উত্তরটি সঠিক নয়');
      await onRefreshMe();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'উত্তর জমা ব্যর্থ');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitReport = (e: FormEvent) => {
    e.preventDefault();
    if (!question) return;
    saveQuizReport({
      questionId: question.id,
      questionText: question.question,
      category: question.category,
      reason: reportReason,
      note: reportNote.trim().slice(0, 200),
      reporterEmail: user.email,
    });
    setReportedIds((prev) => ({ ...prev, [question.id]: true }));
    setReportOpen(false);
    setReportNote('');
    notify('রিপোর্ট সংরক্ষিত হয়েছে — ধন্যবাদ!');
  };

  const handleAdvanceAfterFeedback = async () => {
    await loadNext();
  };

  const optBn = ['ক', 'খ', 'গ', 'ঘ'];

  return (
    <>
      <PageHead
        tag="দৈনিক জ্ঞানের চ্যালেঞ্জ"
        title="আজকের কুইজ"
        desc="বাংলাদেশ সময় দিনে ১০০টি পর্যন্ত কুইজ · প্রতি ৫টির পর রিওয়ার্ড অ্যাড · প্রতিটি সঠিক উত্তরে ০.৫০ কয়েন।"
        action={(
          <button type="button" className="table-btn" onClick={() => void loadNext(true)} disabled={refreshing}>
            <RefreshCw size={14} className={refreshing ? 'spin' : ''} /> রিফ্রেশ
          </button>
        )}
      />
      <AdBlockBanner
        guard={adGuard}
        checking={adGuardChecking}
        onRecheck={() => void onVerifyAdBlock(false)}
        context="কুইজ থেকে কয়েন আয়"
      />
      <div className="quiz-layout">
        <div className="panel quiz-panel">
          <div className="quiz-top">
            <span className="tag">প্রশ্ন {bn(Math.min(dailyLimit, answeredToday + (question ? 1 : 0)))} / {bn(dailyLimit)}</span>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <span className="timer">নিরাপদ যাচাই</span>
              {question && !completed && (
                <button
                  type="button"
                  className={`quiz-report-btn ${reportedIds[question.id] ? 'done' : ''}`}
                  onClick={() => setReportOpen(true)}
                  disabled={reportedIds[question.id]}
                  aria-label="ভুল প্রশ্ন রিপোর্ট করুন"
                >
                  <Flag size={13} /> {reportedIds[question.id] ? 'রিপোর্ট হয়েছে' : 'রিপোর্ট'}
                </button>
              )}
            </div>
          </div>
          <div className="progress progress-animated"><i style={{ width: `${Math.min(100, (answeredToday / Math.max(1, dailyLimit)) * 100)}%` }} /></div>
          {completed || !question ? (
            <div className="empty-state">
              <div className="side-illustration">🎉</div>
              <h3>{allBankDoneToday ? 'অনুমোদিত সব প্রশ্ন আজ শেষ!' : bankSize === 0 ? 'কোনো অনুমোদিত প্রশ্ন নেই' : 'আজকের ১০০টি কুইজ সম্পন্ন!'}</h3>
              <p className="muted">
                {allBankDoneToday
                  ? `বর্তমান প্রশ্নব্যাংকের ${bn(bankSize)}টি অনুমোদিত প্রশ্ন আজ সম্পন্ন হয়েছে। আগামীকাল আবার শুরু থেকে খেলতে পারবেন অথবা অ্যাডমিন নতুন প্রশ্ন অনুমোদন করলে আরও খেলতে পারবেন।`
                  : bankSize === 0
                    ? 'অ্যাডমিন প্রশ্নব্যাংক থেকে প্রশ্ন অনুমোদন করলে এখানে দেখতে পাবেন।'
                    : 'বাংলাদেশ সময় অনুযায়ী আজকের সীমা পূর্ণ হয়েছে। আগামীকাল আবার শুরু থেকে খেলুন।'}
              </p>
            </div>
          ) : needsAdGate ? (
            <div className="quiz-ad-gate">
              <div className="side-illustration">🎬</div>
              <h3>{bn(answeredToday)}টি প্রশ্ন সম্পন্ন!</h3>
              <p className="muted">পরবর্তী ৫টি প্রশ্ন আনলক করতে একটি সংক্ষিপ্ত রিওয়ার্ড অ্যাড শেষ করুন।</p>
              <button
                type="button"
                className="primary-btn"
                onClick={() => void handleOpenQuizAd()}
                disabled={Boolean(adGuard?.blocked)}
              >
                <Play size={15} fill="currentColor" /> {adGuard?.blocked ? 'অ্যাডব্লকার বন্ধ করুন' : 'রিওয়ার্ড অ্যাড দেখে চালিয়ে যান'}
              </button>
            </div>
          ) : (
            <>
              <div className="question-label">{question.category}</div>
              <h2>{question.question}</h2>
              <p className="muted">নিচের সঠিক উত্তরটি নির্বাচন করুন।</p>
              <div className="answers">
                {question.options.map((o, i) => (
                  <button
                    key={`${question.id}_${i}`}
                    onClick={() => setAnswer(i)}
                    className={
                      feedback
                        ? i === feedback.correctIndex
                          ? 'chosen'
                          : answer === i
                            ? 'wrong-choice'
                            : ''
                        : answer === i
                          ? 'chosen'
                          : ''
                    }
                    disabled={Boolean(feedback)}
                  >
                    <span>{optBn[i]}</span>
                    {o}
                    {answer === i && !feedback && <CheckCircle2 size={17} />}
                    {feedback && i === feedback.correctIndex && <CheckCircle2 size={17} />}
                  </button>
                ))}
              </div>
              {feedback ? (
                <div className={`feedback-box ${feedback.isCorrect ? 'ok' : 'bad'}`}>
                  <b>
                    {feedback.isCorrect
                      ? `সঠিক! +${bn(feedback.reward)} কয়েন অর্জিত`
                      : `ভুল উত্তর · সঠিক: ${optBn[feedback.correctIndex]}) ${question.options[feedback.correctIndex] || ''}`}
                  </b>
                  {feedback.explanation && <p>{feedback.explanation}</p>}
                  <button className="primary-btn full" onClick={() => void handleAdvanceAfterFeedback()}>পরবর্তী প্রশ্ন <ArrowUpRight size={16} /></button>
                </div>
              ) : (
                <button
                  className="primary-btn full"
                  disabled={answer === null || submitting || Boolean(adGuard?.blocked)}
                  onClick={() => void submitAnswer()}
                >
                  {submitting
                    ? 'যাচাই চলছে...'
                    : adGuard?.blocked
                      ? 'কয়েন পেতে অ্যাডব্লকার বন্ধ করুন'
                      : 'উত্তর জমা দিন'} <ArrowUpRight size={16} />
                </button>
              )}
            </>
          )}
        </div>
        <div className="panel quiz-side">
          <div className="side-illustration">🧠</div>
          <h3>জ্ঞানই শক্তি!</h3>
          <p>সঠিক উত্তর আলাদা সুরক্ষিত ভল্টে যাচাই হয় এবং একই প্রশ্নে কয়েন দিনে একবারই যোগ হয়।</p>
          <div className="mini-stat"><span>আজকের সম্পন্ন</span><b>{bn(answeredToday)}টি</b></div>
          <div className="mini-stat"><span>দৈনিক সীমা</span><b>{bn(dailyLimit)}টি</b></div>
          <div className="mini-stat"><span>অনুমোদিত প্রশ্নব্যাংক</span><b>{bn(bankSize)}টি</b></div>
          <div className="mini-stat"><span>পরবর্তী অ্যাড</span><b>{bn(untilNextAd)}টি পরে</b></div>
          <div className="mini-stat"><span>প্রতি সঠিক উত্তর</span><b className="green-text">০.৫০ কয়েন</b></div>
        </div>
      </div>

      {reportOpen && question && (
        <div className="test-ad-backdrop" role="dialog" aria-modal="true" aria-label="ভুল প্রশ্ন রিপোর্ট">
          <form className="panel quiz-report-modal" onSubmit={handleSubmitReport}>
            <div className="admin-card-head">
              <h3><Flag size={16} /> ভুল প্রশ্ন রিপোর্ট করুন</h3>
              <button type="button" className="icon-btn" onClick={() => setReportOpen(false)} aria-label="বন্ধ করুন"><X size={16} /></button>
            </div>
            <p className="muted" style={{ margin: '4px 0 10px' }}>{question.question}</p>
            <div className="quiz-report-reasons">
              {QUIZ_REPORT_REASONS.map((reason) => (
                <button
                  key={reason}
                  type="button"
                  className={`table-btn ${reportReason === reason ? 'ok' : ''}`}
                  onClick={() => setReportReason(reason)}
                >
                  {reason}
                </button>
              ))}
            </div>
            <label style={{ display: 'block', marginTop: 12 }}>
              <span style={{ fontSize: 13, fontWeight: 700, display: 'block', marginBottom: 4 }}>অতিরিক্ত মন্তব্য (ঐচ্ছিক)</span>
              <input
                type="text"
                value={reportNote}
                onChange={(e) => setReportNote(e.target.value)}
                maxLength={200}
                placeholder="সংক্ষেপে সমস্যাটি লিখুন..."
                style={{ width: '100%' }}
              />
            </label>
            <div className="action-cell" style={{ marginTop: 14, justifyContent: 'flex-end' }}>
              <button type="button" className="table-btn" onClick={() => setReportOpen(false)}>বাতিল</button>
              <button type="submit" className="primary-btn">রিপোর্ট জমা দিন</button>
            </div>
          </form>
        </div>
      )}

      <TestAdModal
        open={adOpen}
        durationSec={5}
        title={config?.testAdsEnabled !== false ? 'কুইজ রিওয়ার্ড অ্যাড (টেস্ট মোড)' : 'কুইজ রিওয়ার্ড অ্যাড'}
        isTestMode={config?.testAdsEnabled !== false}
        loadingNote="পরবর্তী ৫টি প্রশ্ন আনলক করতে বিজ্ঞাপন যাচাই হচ্ছে।"
        playingNote="বিজ্ঞাপনটি শেষ হলে পরবর্তী ৫টি প্রশ্ন সাথে সাথে খুলে যাবে।"
        completionNote="বিজ্ঞাপন সম্পন্ন হয়েছে! নিচের বাটনে চাপলে কুইজ চালিয়ে যেতে পারবেন।"
        safeNote="আপনার আজকের কুইজ অগ্রগতি সংরক্ষিত আছে।"
        unlockButtonLabel="পরবর্তী ৫টি প্রশ্ন চালু করুন"
        onComplete={handleQuizAdComplete}
        onCancel={handleQuizAdCancel}
        onGuardResult={onGuardResult}
      />
    </>
  );
}

function Scratch({
  user, summary, config, notify, onRefreshMe, adGuard, adGuardChecking, onVerifyAdBlock, onGuardResult, onCoinEarn,
}: {
  user: UserProfile;
  summary: DashboardSummary | null;
  config: AppConfig | null;
  notify: (s: string) => void;
  onRefreshMe: () => Promise<void>;
  adGuard: AdGuardResult | null;
  adGuardChecking: boolean;
  onVerifyAdBlock: (quietIfOk?: boolean) => Promise<boolean>;
  onGuardResult: (res: AdGuardResult) => void;
  onCoinEarn: (label?: string) => void;
}) {
  const [adOpen, setAdOpen] = useState(false);
  const [adDone, setAdDone] = useState(false);
  const [busy, setBusy] = useState(false);
  const claimed = Boolean(summary?.scratchClaimedToday);
  const reward = summary?.scratchRewardToday;
  const currentIdx = user.scratchIndex % 10;
  const adBlocked = Boolean(adGuard?.blocked);

  const startAd = async () => {
    if (claimed || busy) return;
    setBusy(true);
    try {
      const ok = await onVerifyAdBlock(true);
      if (!ok) {
        setAdDone(false);
        setAdOpen(false);
        notify('কয়েন পেতে অ্যাডব্লকার বন্ধ করুন (আপনার দিনের স্ক্র্যাচ নষ্ট হয়নি)');
        return;
      }
      setAdDone(false);
      setAdOpen(true);
    } finally {
      setBusy(false);
    }
  };

  const handleAdCancel = (reason?: 'cancelled' | 'blocked' | 'timeout' | 'failed') => {
    setAdOpen(false);
    setAdDone(false);
    if (reason === 'blocked') {
      notify('কয়েন পেতে অ্যাডব্লকার বন্ধ করুন। আপনার দিনের স্ক্র্যাচ নষ্ট হয়নি।');
    } else if (reason === 'timeout') {
      notify('বিজ্ঞাপন লোড টাইমআউট হয়েছে। কোনো কয়েন যোগ হয়নি এবং দিনের স্ক্র্যাচ নষ্ট হয়নি।');
    } else if (reason === 'failed') {
      notify('বিজ্ঞাপন লোড ব্যর্থ হয়েছে। কোনো কয়েন যোগ হয়নি এবং দিনের স্ক্র্যাচ নষ্ট হয়নি।');
    } else {
      notify('বিজ্ঞাপন মাঝে বন্ধ করায় কোনো কয়েন যোগ হয়নি। দিনের স্ক্র্যাচ নষ্ট হয়নি।');
    }
  };

  const handleAdComplete = async () => {
    setAdOpen(false);
    setAdDone(true);
    notify('বিজ্ঞাপন সম্পন্ন হয়েছে! এখন স্ক্র্যাচ কার্ডে ট্যাপ করুন।');
  };

  const claim = async () => {
    if (claimed || busy || !adDone) return;
    setBusy(true);
    try {
      const ok = await onVerifyAdBlock(true);
      if (!ok) {
        setAdDone(false);
        notify('কয়েন পেতে অ্যাডব্লকার বন্ধ করুন (আপনার দিনের স্ক্র্যাচ নষ্ট হয়নি)');
        return;
      }
      const res = await claimDailyScratch(requireCurrentFbUser(), true);
      setAdDone(false);
      onCoinEarn(`+${bn(res.reward)} কয়েন`);
      notify(`অভিনন্দন! চক্র পুরস্কার +${bn(res.reward)} কয়েন যোগ হয়েছে`);
      await onRefreshMe();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'স্ক্র্যাচ কার্ড দাবি ব্যর্থ (দিনের স্ক্র্যাচ নষ্ট হয়নি)');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHead
        tag="প্রতিদিনের পুরস্কার"
        title="লাকি স্ক্র্যাচ কার্ড"
        desc="দিনে ১ বার সুযোগ। বিজ্ঞাপন শেষ হলে আঙুল দিয়ে ঘষে আপনার পুরস্কার খুলে নিন।"
      />
      <AdBlockBanner
        guard={adGuard}
        checking={adGuardChecking}
        onRecheck={() => void onVerifyAdBlock(false)}
        context="স্ক্র্যাচ কার্ডের কয়েন আয়"
      />
      <div className="scratch-wrap">
        <div className={`scratch-card ${adDone && !claimed ? 'scratch-unlocked' : ''}`}>
          <div className="scratch-spark">✦ ✧ ✦</div>
          <span className="scratch-label">GREENCITY · ধাপ {bn(currentIdx + 1)}/১০</span>

          {adDone && !claimed ? (
            <>
              <ScratchCanvas
                width={236}
                height={164}
                disabled={busy || adBlocked}
                onReveal={() => void claim()}
              >
                <div className="scratch-prize-reveal">
                  <span className="prize-emoji">🎉</span>
                  <strong>+{bn(SCRATCH_CYCLE_CENTS[currentIdx] / 100)}</strong>
                  <small>কয়েন পুরস্কার!</small>
                </div>
              </ScratchCanvas>
              <button type="button" onClick={() => void claim()} disabled={busy || adBlocked}>
                {busy ? 'খোলা হচ্ছে...' : adBlocked ? 'অ্যাডব্লকার বন্ধ করুন' : 'সরাসরি কয়েন নিন'}
              </button>
            </>
          ) : (
            <>
              <div className="scratch-gift">{claimed ? '🌙' : '🎁'}</div>
              <strong>
                {claimed
                  ? (reward !== null && reward !== undefined ? bn(reward) : '✓')
                  : '🔒'}
              </strong>
              <small>{claimed ? 'কাল আসুন' : 'আগে বিজ্ঞাপন শেষ করুন'}</small>

              {claimed ? (
                <button type="button" disabled>কাল আসুন</button>
              ) : (
                <button type="button" onClick={() => void startAd()} disabled={busy || adBlocked}>
                  <Play size={13} style={{ verticalAlign: 'middle', marginRight: 4 }} />
                  {busy
                    ? 'যাচাই হচ্ছে...'
                    : adBlocked
                      ? 'কয়েন পেতে অ্যাডব্লকার বন্ধ করুন'
                      : config?.testAdsEnabled
                        ? 'টেস্ট অ্যাড দেখে স্ক্র্যাচ করুন'
                        : 'অ্যাড দেখে স্ক্র্যাচ করুন'}
                </button>
              )}
            </>
          )}
        </div>

        <div className="scratch-info">
          <span className="eyebrow">পুরস্কার চক্র</span>
          <h3>{claimed ? 'আজ খেলা হয়ে গেছে — কাল আসুন' : '১০-ধাপের নির্দিষ্ট পুরস্কার চক্র'}</h3>
          <p>
            {claimed
              ? 'বাংলাদেশ সময় অনুযায়ী আজকের স্ক্র্যাচ শেষ। আগামীকাল আবার আসুন।'
              : 'বিজ্ঞাপনটি পুরো শেষ হলে সোনালি কার্ডটি আঙুল দিয়ে ঘষে আপনার পুরস্কার সংগ্রহ করুন।'}
          </p>

          <div className="scratch-cycle-grid">
            {SCRATCH_CYCLE_CENTS.map((cents, i) => (
              <div
                key={i}
                className={`cycle-pill ${i === currentIdx && !claimed ? 'current' : i < currentIdx ? 'done' : ''}`}
              >
                <small>{bn(i + 1)}</small>
                <b>{bn(cents / 100)}</b>
              </div>
            ))}
          </div>

          <div className="rule"><CheckCircle2 /> বাংলাদেশ সময় দিনে ১ বার সুযোগ</div>
          <div className="rule"><CheckCircle2 /> নির্দিষ্ট চক্র অনুযায়ী পুরস্কার নিশ্চিত</div>
          <div className="rule"><CheckCircle2 /> {config?.testAdsEnabled ? 'বর্তমানে টেস্ট অ্যাড মোড চালু আছে' : 'রিয়েল রিওয়ার্ড মোড চালু'}</div>
        </div>
      </div>

      <TestAdModal
        open={adOpen}
        durationSec={5}
        isTestMode={config?.testAdsEnabled !== false}
        onComplete={() => void handleAdComplete()}
        onCancel={handleAdCancel}
        onGuardResult={onGuardResult}
      />
    </>
  );
}

function WalletPage({ user, notify, onRefreshMe }: { user: UserProfile; notify: (s: string) => void; onRefreshMe: () => Promise<void> }) {
  const [wallet, setWallet] = useState<WalletData | null>(null);
  const [orgs, setOrgs] = useState<DonationOrg[]>([]);
  const [activeForm, setActiveForm] = useState<'none' | 'recharge' | 'donate'>('none');

  const [operator, setOperator] = useState('Grameenphone');
  const [mobile, setMobile] = useState('');
  const [rechargeAmt, setRechargeAmt] = useState('20');

  const [orgId, setOrgId] = useState('');
  const [donateSource, setDonateSource] = useState<'coin' | 'bdt'>('coin');
  const [donateAmt, setDonateAmt] = useState('1');

  const load = useCallback(async () => {
    try {
      const [w, o] = await Promise.all([loadWalletData(user.id), loadDonationOrgs()]);
      setWallet(w);
      setOrgs(o);
      if (o.length > 0) setOrgId((prev) => prev || o[0].id);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'ওয়ালেট লোড ব্যর্থ');
    }
  }, [notify, user.id]);

  useEffect(() => {
    void load();
  }, [load]);

  const submitRecharge = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await requestRecharge(requireCurrentFbUser(), {
        operator,
        mobileNumber: mobile,
        amountBdt: Number(rechargeAmt),
      });
      notify('মোবাইল রিচার্জ রিকোয়েস্ট জমা হয়েছে (অ্যাডমিন অনুমোদনের অপেক্ষায়)');
      setActiveForm('none');
      setMobile('');
      await load();
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'রিচার্জ রিকোয়েস্ট ব্যর্থ');
    }
  };

  const submitDonationForm = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await submitDonation(requireCurrentFbUser(), {
        orgId,
        source: donateSource,
        amount: Number(donateAmt),
      });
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
      <PageHead tag="আপনার পুরস্কার কেন্দ্র" title="আমার ওয়ালেট" desc="কয়েনের ইতিহাস, মাসিক ৫০/৩০/২০ আয় ভাগ, রিচার্জ এবং ডোনেশন।" />
      <div className="wallet-grid">
        <div className="wallet-main">
          <span>মোট কয়েন ব্যালেন্স</span>
          <div className="wallet-balance"><Coins size={27} /> {bn(user.coinBalance)}</div>
          <p>রূপান্তর হার: {bn(wallet?.coinsPerBdt || 100)} কয়েন = ৳১ (মাসিক আয়ের ৫০% ইউজাররা, ৩০% কার্বন ও বৃক্ষরোপণে, ২০% সার্ভার ও রক্ষণাবেক্ষণে)</p>
          <div className="wallet-bottom">
            <span><i /> মোট অর্জিত কয়েন: {bn(user.totalEarnedBalance)}</span>
            <span>{wallet?.currentMonth || ''}</span>
          </div>
        </div>
        <div className="cash-card">
          <div className="stat-top"><span>টাকা ব্যালেন্স (BDT)</span><span className="stat-icon mint"><Wallet /></span></div>
          <strong>৳ {bn(user.bdtBalance)}</strong>
          <p>মাসিক ৫০% ইউজার আয় ভাগের পর উত্তোলনযোগ্য</p>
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
          <h4>মাসিক ৫০% ইউজার ভাগ</h4>
          <p>মোট আয়ের ৫০% কয়েন অনুযায়ী (৩০% বৃক্ষরোপণ, ২০% সার্ভার)</p>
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
              <button className="primary-btn" type="submit">রিকোয়েস্ট জমা দিন</button>
            </form>
          ) : (
            <form onSubmit={submitDonationForm} className="gc-form mt-12">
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
              <button className="primary-btn" type="submit">ডোনেশন নিশ্চিত করুন</button>
            </form>
          )}
        </div>
      )}

      <div className="panel history">
        <div className="panel-head"><h3>সাম্প্রতিক কয়েনের ইতিহাস</h3><span className="tag">সুরক্ষিত রেকর্ড</span></div>
        {(!wallet || wallet.ledger.length === 0) ? (
          <p className="muted mt-12">এখনো কোনো লেনদেন নেই। চেক-ইন বা কুইজ থেকে শুরু করুন।</p>
        ) : (
          wallet.ledger.map((x) => (
            <div className="history-row" key={x.id}>
              <div className="history-icon"><Leaf /></div>
              <div>
                <b>{x.note} {x.isTest && <span className="status-pill pending">TEST</span>}</b>
                <small>{new Date(x.createdAt).toLocaleString('bn-BD')} • ব্যালেন্স: {bn(x.balanceAfter)}</small>
              </div>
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

function Leaderboard({
  currentUserId,
  currentUserName,
  currentUserCoins,
  fallbackRank,
  notify,
}: {
  currentUserId: string;
  currentUserName: string;
  currentUserCoins: number;
  fallbackRank?: number;
  notify: (s: string) => void;
}) {
  const [leaders, setLeaders] = useState<LeaderEntry[]>([]);
  const [shareOpen, setShareOpen] = useState(false);

  useEffect(() => {
    void loadLeaderboard().then(setLeaders).catch(() => {});
  }, []);

  const top = leaders.slice(0, 3);
  const myEntry = leaders.find((l) => l.id === currentUserId);
  const myRank = myEntry?.rank ?? fallbackRank ?? 1;
  const myCoins = myEntry?.coinBalance ?? currentUserCoins;
  const shareUrl = typeof window !== 'undefined' ? window.location.origin : 'https://greencity.app';
  const shareText = `আমি GreenCity লিডারবোর্ডে #${bn(myRank)} অবস্থানে আছি (${bn(myCoins)} কয়েন)! 🌿 আপনিও কুইজ, স্ক্র্যাচ ও গাছ লাগিয়ে সবুজ ভবিষ্যৎ গড়ুন।`;

  const encodedText = encodeURIComponent(shareText);
  const encodedUrl = encodeURIComponent(shareUrl);
  const encodedCombo = encodeURIComponent(`${shareText} ${shareUrl}`);

  const handleShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `GreenCity লিডারবোর্ড — #${bn(myRank)}`,
          text: shareText,
          url: shareUrl,
        });
        notify('লিডারবোর্ড র‍্যাংক সফলভাবে শেয়ার হয়েছে!');
        return;
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') {
          return;
        }
      }
    }
    setShareOpen(true);
  };

  const copyShareText = async () => {
    const full = `${shareText}\n${shareUrl}`;
    try {
      await navigator.clipboard.writeText(full);
      notify('শেয়ার টেক্সট কপি হয়েছে! এখন যেকোনো সোশ্যাল মিডিয়ায় পেস্ট করুন।');
    } catch {
      notify('কপি করা যায়নি, নিচের টেক্সট ম্যানুয়ালি কপি করুন।');
    }
  };

  return (
    <>
      <PageHead
        tag="COMMUNITY RANKING"
        title="লিডারবোর্ড"
        desc="সর্বাধিক কয়েন অর্জনকারী সবুজ যোদ্ধাদের তালিকা (ইমেইল গোপন রাখা হয়)।"
        action={
          <button type="button" className="primary-btn leader-share-btn" onClick={() => void handleShare()}>
            <Share2 size={15} /> শেয়ার
          </button>
        }
      />
      <div className="leader-hero">
        <Trophy size={34} />
        <h2>সেরা পরিবেশ যোদ্ধা</h2>
        <p>প্রতিদিন কুইজ, চেক-ইন ও গাছ লাগিয়ে তালিকার শীর্ষে উঠুন।</p>
        <div className="leader-my-bar">
          <span>আপনার অবস্থান: <b>#{bn(myRank)}</b> • <b>{bn(myCoins)}</b> কয়েন</span>
          <button type="button" className="leader-hero-share-btn" onClick={() => void handleShare()}>
            <Share2 size={13} /> র‍্যাংক শেয়ার করুন
          </button>
        </div>
        {top.length > 0 && (
          <div className="podium">
            <div className="podium-backdrop" aria-hidden="true">
              <i className="podium-aura podium-aura-main" />
              <i className="podium-aura podium-aura-left" />
              <i className="podium-aura podium-aura-right" />
              <span className="podium-particle p1" />
              <span className="podium-particle p2" />
              <span className="podium-particle p3" />
              <span className="podium-particle p4" />
              <span className="podium-particle p5" />
              <span className="podium-particle p6" />
              <span className="podium-particle p7" />
              <span className="podium-particle p8" />
            </div>
            {top[1] && (
              <div className="podium-card second">
                <span className="podium-medal">🥈</span>
                <b>{top[1].name}</b>
                <small>{bn(top[1].coinBalance)} কয়েন</small>
              </div>
            )}
            {top[0] && (
              <div className="podium-card first">
                <span className="podium-medal">🥇</span>
                <b>{top[0].name}</b>
                <small>{bn(top[0].coinBalance)} কয়েন</small>
              </div>
            )}
            {top[2] && (
              <div className="podium-card third">
                <span className="podium-medal">🥉</span>
                <b>{top[2].name}</b>
                <small>{bn(top[2].coinBalance)} কয়েন</small>
              </div>
            )}
          </div>
        )}
      </div>
      <div className="panel rank-list">
        {leaders.map((l) => (
          <div className="rank-row" key={l.id} style={l.id === currentUserId ? { background: '#effaf2', borderRadius: 10, paddingInline: 8 } : undefined}>
            <span>#{bn(l.rank)}</span>
            <b>{l.name}{l.id === currentUserId ? ' (আপনি)' : ''}</b>
            <strong>{bn(l.coinBalance)} <small>কয়েন</small></strong>
          </div>
        ))}
      </div>

      {shareOpen && (
        <div className="test-ad-backdrop share-modal-backdrop" role="dialog" aria-modal="true" aria-label="র‍্যাংক শেয়ার করুন">
          <div className="share-modal">
            <div className="test-ad-top">
              <span className="tag"><Share2 size={12} /> র‍্যাংক শেয়ার করুন</span>
              <button type="button" className="test-ad-close" onClick={() => setShareOpen(false)} aria-label="বন্ধ করুন">
                <X size={16} />
              </button>
            </div>

            <div className="share-preview-card">
              <div className="share-rank-pill">#{bn(myRank)}</div>
              <div>
                <strong>{currentUserName}</strong>
                <small>{bn(myCoins)} কয়েন • GreenCity লিডারবোর্ড</small>
              </div>
            </div>

            <p className="share-preview-text">{shareText}</p>

            <div className="share-social-grid">
              <a
                className="share-social-btn fb"
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}&quote=${encodedText}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Facebook
              </a>
              <a
                className="share-social-btn wa"
                href={`https://wa.me/?text=${encodedCombo}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                WhatsApp
              </a>
              <a
                className="share-social-btn x"
                href={`https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                X (Twitter)
              </a>
              <a
                className="share-social-btn tg"
                href={`https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                Telegram
              </a>
            </div>

            <div className="share-modal-actions">
              <button type="button" className="primary-btn full" onClick={() => void copyShareText()}>
                <Copy size={15} /> টেক্সট কপি করুন
              </button>
              <button type="button" className="table-btn" onClick={() => setShareOpen(false)}>
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function ReferralBox({ user, notify }: { user: UserProfile; notify: (s: string) => void }) {
  const [refs, setRefs] = useState<ReferralRecord[]>([]);
  useEffect(() => {
    void loadMyReferrals(user.id).then(setRefs);
  }, [user.id]);

  const copyCode = async () => {
    try {
      await navigator.clipboard.writeText(user.referralCode);
      notify('রেফারেল কোড কপি হয়েছে!');
    } catch {
      notify(`আপনার কোড: ${user.referralCode}`);
    }
  };

  return (
    <div className="panel referral-card">
      <div className="panel-head">
        <div>
          <span className="eyebrow">INVITE &amp; EARN • +500 COINS</span>
          <h3><UserPlus size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> বন্ধুদের আমন্ত্রণ জানান</h3>
        </div>
        <button type="button" className="table-btn ok" onClick={() => void copyCode()}>
          <Copy size={13} /> {user.referralCode}
        </button>
      </div>
      <p className="muted" style={{ marginTop: 8 }}>
        নতুন বন্ধু সাইন-আপ করার সময় আপনার কোড <b>{user.referralCode}</b> দিলে এবং মোট <b>৫,০০০ কয়েন</b> অর্জন করলে অ্যাডমিন অনুমোদনের পর আপনি একবারই <b>৫০০ কয়েন</b> বোনাস পাবেন।
      </p>
      {refs.length > 0 && (
        <div className="admin-list" style={{ marginTop: 10 }}>
          {refs.map((r) => (
            <div className="admin-list-row" key={r.id}>
              <div><b>{r.friendName}</b><small>কোড: {r.codeUsed}</small></div>
              <span className={`status-pill ${r.status === 'approved' ? 'paid' : r.status === 'rejected' ? 'rejected' : 'pending'}`}>
                {r.status === 'approved' ? 'অনুমোদিত (+৫০০)' : r.status === 'rejected' ? 'বাতিল' : 'চলমান'}
              </span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function Missions({ user, summary, notify }: { user: UserProfile; summary: DashboardSummary | null; notify: (s: string) => void }) {
  const doneCount = (summary?.checkedInToday ? 1 : 0) + (summary?.scratchClaimedToday ? 1 : 0) + (summary?.quizAnsweredToday ? 1 : 0);
  const pct = Math.min(100, Math.round((doneCount / 3) * 100));
  return (
    <>
      <PageHead tag="DAILY CHALLENGES" title="মিশন ও ব্যাজ" desc="দৈনিক লক্ষ্য পূরণ করুন এবং রেফারেল বোনাস সংগ্রহ করুন।" />
      <div className="mission-highlight">
        <div style={{ flex: 1 }}>
          <span className="pill light">আজকের অগ্রগতি</span>
          <h2>{bn(doneCount)} / ৩টি দৈনিক মিশন সম্পন্ন</h2>
          <div className="progress progress-animated"><i style={{ width: `${pct}%` }} /></div>
          <small>লগইন বোনাস, স্ক্র্যাচ এবং কুইজ সম্পন্ন করুন।</small>
        </div>
        <div className="mission-medal">🏅</div>
      </div>

      <div style={{ marginTop: 16 }}>
        <ReferralBox user={user} notify={notify} />
      </div>

      <div className="section-title"><div><span className="eyebrow">ACHIEVEMENTS</span><h3>ব্যাজসমূহ</h3></div></div>
      <div className="badge-grid">
        <div className={`badge-card ${summary?.checkedInToday ? '' : 'locked'}`}><span>📅</span><b>নিয়মিত সদস্য</b><small>আজকের লগইন বোনাস প্রাপ্ত</small></div>
        <div className={`badge-card ${summary?.scratchClaimedToday ? '' : 'locked'}`}><span>🎁</span><b>ভাগ্যবান</b><small>স্ক্র্যাচ কার্ড সম্পন্ন</small></div>
        <div className={`badge-card ${user.quizCorrectTotal >= 1 ? '' : 'locked'}`}><span>🧠</span><b>সবুজ জ্ঞানী</b><small>সঠিক কুইজ উত্তর</small></div>
        <div className={`badge-card ${(summary?.treeCount || 0) >= 1 ? '' : 'locked'}`}><span>🌳</span><b>বৃক্ষপ্রেমী</b><small>প্রথম গাছ রোপণ</small></div>
      </div>
    </>
  );
}

function Profile({
  user, summary, soundOn, onToggleSound, onLogout, notify,
}: {
  user: UserProfile;
  summary: DashboardSummary | null;
  soundOn: boolean;
  onToggleSound: () => void;
  onLogout: () => void;
  notify: (s: string) => void;
}) {
  return (
    <>
      <PageHead tag="ACCOUNT &amp; REFERRAL" title="আমার প্রোফাইল" desc="অ্যাকাউন্ট তথ্য, সাউন্ড সেটিংস, রেফারেল কোড ও লগআউট।" />
      <div className="profile-layout">
        <div className="panel profile-card">
          <div className="profile-avatar">{(user.name || 'G').charAt(0)}</div>
          <h2>{user.name}</h2>
          <p>{user.email}</p>
          <span className="tag">{user.role === 'admin' ? 'Admin' : 'Green Member'} • {user.emailVerified ? 'Verified' : 'Unverified'}</span>
          <div className="profile-stats">
            <div><b>{bn(user.coinBalance)}</b><small>কয়েন</small></div>
            <div><b>৳{bn(user.bdtBalance)}</b><small>টাকা</small></div>
            <div><b>{bn(summary?.treeCount || 0)}</b><small>গাছ</small></div>
          </div>
        </div>
        <div style={{ display: 'grid', gap: 14 }}>
          <XpConvertCard
            uid={user.firebaseUid}
            userName={user.name}
            userEmail={user.email}
            notify={notify}
            compact
          />
          <ReferralBox user={user} notify={notify} />
          <div className="panel profile-settings">
            <h3>সেটিংস ও অ্যাকাউন্ট</h3>
            <button
              type="button"
              className="sound-setting-row"
              role="switch"
              aria-checked={soundOn}
              onClick={onToggleSound}
            >
              <span className="sound-setting-label">
                {soundOn ? <Volume2 size={17} /> : <VolumeX size={17} />}
                <span>
                  <b>সাউন্ড ইফেক্ট</b>
                  <small>কয়েন সংগ্রহ, কুইজ ও গাছে পানি দেওয়ার শব্দ</small>
                </span>
              </span>
              <span className={`sound-switch ${soundOn ? 'on' : ''}`} aria-hidden="true">
                <i />
              </span>
            </button>
            <button onClick={() => notify(`রেফারেল কোড: ${user.referralCode}`)}><UserPlus size={16} /> রেফারেল কোড: {user.referralCode}<ChevronRight /></button>
            <button className="logout" onClick={onLogout}><LogOut size={16} /> লগআউট করুন<ChevronRight /></button>
          </div>
        </div>
      </div>
    </>
  );
}

function TopbarCoinChip({
  balance,
  pulseKey,
  onOpenWallet,
}: {
  balance: number;
  pulseKey: number;
  onOpenWallet: () => void;
}) {
  const { display, popping, gainLabel } = useAnimatedCoinValue(balance, pulseKey);
  return (
    <button
      type="button"
      className={`topbar-coin-btn ${popping ? 'coin-pop' : ''}`}
      onClick={onOpenWallet}
      aria-label={`কয়েন ব্যালেন্স ${formatBnCoin(balance)}`}
      title="ওয়ালেট খুলুন"
    >
      <Coins size={15} />
      <span className="topbar-coin-num">{formatBnCoin(display)}</span>
      {gainLabel !== null && gainLabel > 0 && (
        <span className="topbar-coin-delta" aria-hidden="true">+{formatBnCoin(gainLabel)}</span>
      )}
    </button>
  );
}

export default App;
