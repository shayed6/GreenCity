import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  ShieldAlert, Users, Coins, Wallet, CheckCircle2, XCircle, Plus, Trash2, RefreshCw, Calculator, BookOpen, SlidersHorizontal
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type {
  AdminLedgerData, AdminOverview, AdminQuizQuestion, AdminSettings, FraudEventItem, RedemptionItem, UserProfile
} from '../types';

const bn = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(n);
const bnInt = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(n);

interface Props {
  notify: (s: string) => void;
  onRefreshMe: () => Promise<void>;
  onConfigUpdated?: () => Promise<void>;
}

type AdminTab = 'overview' | 'users' | 'ledger' | 'settings' | 'recharges' | 'settlement' | 'quiz' | 'fraud';

export function AdminPanel({ notify, onRefreshMe, onConfigUpdated }: Props) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [ledger, setLedger] = useState<AdminLedgerData | null>(null);
  const [ledgerUserFilter, setLedgerUserFilter] = useState('');
  const [rewardSettings, setRewardSettings] = useState<AdminSettings | null>(null);
  const [recharges, setRecharges] = useState<RedemptionItem[]>([]);
  const [questions, setQuestions] = useState<AdminQuizQuestion[]>([]);
  const [fraud, setFraud] = useState<FraudEventItem[]>([]);
  const [loading, setLoading] = useState(false);

  // Reward settings form (integer minor units: 1 coin = 100 units)
  const [sDaily, setSDaily] = useState('25');
  const [sQuiz, setSQuiz] = useState('50');
  const [sQuizLimit, setSQuizLimit] = useState('100');
  const [sScratchMin, setSScratchMin] = useState('25');
  const [sScratchMax, setSScratchMax] = useState('500');
  const [sRate, setSRate] = useState('100');
  const [sMinRecharge, setSMinRecharge] = useState('20');

  // Settlement runner
  const [month, setMonth] = useState('');
  const [rate, setRate] = useState('100');

  // New quiz form
  const [qCat, setQCat] = useState('পরিবেশ ও প্রকৃতি');
  const [qText, setQText] = useState('');
  const [qOpts, setQOpts] = useState(['', '', '', '']);
  const [qCorrect, setQCorrect] = useState(0);
  const [qExp, setQExp] = useState('');

  const loadTab = useCallback(async (active: AdminTab, userIdOverride?: string) => {
    setLoading(true);
    try {
      if (active === 'overview' || active === 'settlement') {
        const d = await apiRequest<AdminOverview>('/api/admin/overview');
        setOverview(d);
        setMonth((m) => m || d.currentMonth);
        setRate(String(d.coinsPerBdt));
      } else if (active === 'users') {
        const d = await apiRequest<{ users: UserProfile[] }>('/api/admin/users');
        setUsersList(d.users);
      } else if (active === 'ledger') {
        const targetUid = userIdOverride !== undefined ? userIdOverride : ledgerUserFilter;
        const qs = targetUid ? `?userId=${encodeURIComponent(targetUid)}&limit=100` : '?limit=100';
        const [uRes, lRes] = await Promise.all([
          apiRequest<{ users: UserProfile[] }>('/api/admin/users'),
          apiRequest<AdminLedgerData>(`/api/admin/ledger${qs}`),
        ]);
        setUsersList(uRes.users);
        setLedger(lRes);
      } else if (active === 'settings') {
        const s = await apiRequest<AdminSettings>('/api/admin/settings');
        setRewardSettings(s);
        setSDaily(String(s.dailyCheckinCoinCents));
        setSQuiz(String(s.quizRewardCoinCents));
        setSQuizLimit(String(s.quizDailyLimit));
        setSScratchMin(String(s.scratchMinCoinCents));
        setSScratchMax(String(s.scratchMaxCoinCents));
        setSRate(String(s.coinsPerBdt));
        setSMinRecharge(String(s.minRechargeBdt));
      } else if (active === 'recharges') {
        const d = await apiRequest<{ redemptions: RedemptionItem[] }>('/api/admin/redemptions');
        setRecharges(d.redemptions);
      } else if (active === 'quiz') {
        const d = await apiRequest<{ questions: AdminQuizQuestion[] }>('/api/admin/quiz');
        setQuestions(d.questions);
      } else if (active === 'fraud') {
        const d = await apiRequest<{ events: FraudEventItem[] }>('/api/admin/fraud');
        setFraud(d.events);
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'অ্যাডমিন ডেটা লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [notify, ledgerUserFilter]);

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  const toggleBan = async (u: UserProfile) => {
    try {
      await apiRequest(`/api/admin/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isBanned: !u.isBanned, banReason: !u.isBanned ? 'Admin moderation' : '' }),
      });
      notify(u.isBanned ? 'ব্যবহারকারী পুনরায় সক্রিয় হয়েছে' : 'ব্যবহারকারী স্থগিত করা হয়েছে');
      await loadTab('users');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'আপডেট ব্যর্থ');
    }
  };

  const openUserLedger = (userId: string) => {
    setLedgerUserFilter(userId);
    setTab('ledger');
  };

  const saveRewardSettings = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const updated = await apiRequest<AdminSettings>('/api/admin/settings', {
        method: 'PATCH',
        body: JSON.stringify({
          dailyCheckinCoinCents: Number(sDaily),
          quizRewardCoinCents: Number(sQuiz),
          quizDailyLimit: Number(sQuizLimit),
          scratchMinCoinCents: Number(sScratchMin),
          scratchMaxCoinCents: Number(sScratchMax),
          coinsPerBdt: Number(sRate),
          minRechargeBdt: Number(sMinRecharge),
        }),
      });
      setRewardSettings(updated);
      notify('রিওয়ার্ডের মান সফলভাবে সার্ভারে সংরক্ষিত হয়েছে');
      if (onConfigUpdated) await onConfigUpdated();
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সেটিংস সংরক্ষণ ব্যর্থ');
    }
  };

  const reviewRecharge = async (id: string, status: 'approved' | 'paid' | 'rejected') => {
    try {
      await apiRequest(`/api/admin/redemptions/${id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, adminNote: status === 'rejected' ? 'যাচাইয়ে বাতিল (টাকা রিফান্ড)' : `Admin marked ${status}` }),
      });
      notify(`রিচার্জ স্ট্যাটাস: ${status}`);
      await loadTab('recharges');
      await onRefreshMe();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'আপডেট ব্যর্থ');
    }
  };

  const runSettlement = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiRequest<{ month: string; settledUsers: number; totalBdtCredited: number; coinsPerBdt: number }>(
        '/api/admin/settlements/run',
        {
          method: 'POST',
          body: JSON.stringify({ month, coinsPerBdt: Number(rate) }),
        }
      );
      notify(`সেটেলমেন্ট সম্পন্ন: ${res.settledUsers} জন ব্যবহারকারী, ৳${bn(res.totalBdtCredited)}`);
      await loadTab('settlement');
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সেটেলমেন্ট ব্যর্থ');
    }
  };

  const addQuestion = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await apiRequest('/api/admin/quiz', {
        method: 'POST',
        body: JSON.stringify({ category: qCat, question: qText, options: qOpts, correctIndex: qCorrect, explanation: qExp }),
      });
      notify('নতুন কুইজ প্রশ্ন যুক্ত হয়েছে');
      setQText('');
      setQOpts(['', '', '', '']);
      setQExp('');
      await loadTab('quiz');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'প্রশ্ন যোগ করা যায়নি');
    }
  };

  const deactivateQuestion = async (id: string) => {
    try {
      await apiRequest(`/api/admin/quiz/${id}`, { method: 'DELETE' });
      notify('প্রশ্নটি নিষ্ক্রিয় করা হয়েছে');
      await loadTab('quiz');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ব্যর্থ');
    }
  };

  const resolveFraud = async (id: string) => {
    try {
      await apiRequest(`/api/admin/fraud/${id}/resolve`, { method: 'POST' });
      notify('ফ্রড অ্যালার্ট সমাধান হিসেবে চিহ্নিত হয়েছে');
      await loadTab('fraud');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ব্যর্থ');
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">ADMINISTRATION • LEDGER CONTROL</span>
          <h2>অ্যাডমিন প্যানেল</h2>
          <p>ব্যবহারকারী, মোবাইল রিচার্জ, মাসিক সেটেলমেন্ট, কুইজ ব্যাংক ও ফ্রড মনিটরিং।</p>
        </div>
        <button className="primary-btn" onClick={() => void loadTab(tab)} disabled={loading}>
          <RefreshCw size={15} /> রিফ্রেশ
        </button>
      </div>

      <div className="filter-tabs admin-tabs">
        {([
          ['overview', 'ওভারভিউ'],
          ['users', 'ব্যবহারকারী'],
          ['ledger', 'কয়েন লেজার'],
          ['settings', 'রিওয়ার্ড সেটিংস'],
          ['recharges', 'রিচার্জ কিউ'],
          ['settlement', 'মাসিক সেটেলমেন্ট'],
          ['quiz', 'কুইজ ব্যাংক'],
          ['fraud', 'ফ্রড লগ'],
        ] as [AdminTab, string][]).map(([id, label]) => (
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && overview && (
        <>
          <div className="stats-grid admin-stats">
            <div className="stat-card">
              <div className="stat-top"><span>মোট ব্যবহারকারী</span><span className="stat-icon blue"><Users size={18} /></span></div>
              <strong>{bn(overview.stats.totalUsers)}</strong>
              <div className="stat-foot">নিবন্ধিত সদস্য</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>প্রচলিত কয়েন</span><span className="stat-icon gold"><Coins size={18} /></span></div>
              <strong>{bn(overview.stats.circulatingCoins)}</strong>
              <div className="stat-foot">সার্ভার লেজার ব্যালেন্স</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>টাকা দায় (BDT)</span><span className="stat-icon mint"><Wallet size={18} /></span></div>
              <strong>৳{bn(overview.stats.totalBdtLiabilities)}</strong>
              <div className="stat-foot">পেন্ডিং রিচার্জ: {bn(overview.stats.pendingRecharges)}</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>ফ্রড অ্যালার্ট</span><span className="stat-icon green"><ShieldAlert size={18} /></span></div>
              <strong>{bn(overview.stats.unresolvedFraudEvents)}</strong>
              <div className="stat-foot">মোট ডোনেশন: ৳{bn(overview.stats.totalDonationsBdt)}</div>
            </div>
          </div>

          <div className="panel admin-readiness">
            <h3>সিস্টেম ও সিকিউরিটি স্ট্যাটাস</h3>
            <div className="mini-stat"><span>ডাটাবেস ব্যাকএন্ড</span><b>{overview.readiness.database}</b></div>
            <div className="mini-stat"><span>মিডিয়া স্টোরেজ (R2)</span><b>{overview.readiness.storage}</b></div>
            <div className="mini-stat"><span>Firebase Auth (Server)</span><b className={overview.readiness.firebaseAuthConfigured ? 'green-text' : 'red-text'}>{overview.readiness.firebaseAuthConfigured ? 'সক্রিয়' : 'কনফিগার করা নেই'}</b></div>
            <div className="mini-stat"><span>ADMIN_EMAIL (Server)</span><b className={overview.readiness.adminEmailConfigured ? 'green-text' : 'red-text'}>{overview.readiness.adminEmailConfigured ? 'সেট করা আছে' : 'কনফিগার করা নেই'}</b></div>
            <div className="mini-stat"><span>Cloudflare Turnstile Secret</span><b className={overview.readiness.turnstileConfigured ? 'green-text' : 'red-text'}>{overview.readiness.turnstileConfigured ? 'সক্রিয়' : 'কনফিগার করা নেই'}</b></div>
            <div className="mini-stat"><span>রূপান্তর হার</span><b>{bn(overview.coinsPerBdt)} কয়েন = ৳১</b></div>
          </div>
        </>
      )}

      {tab === 'users' && (
        <div className="panel">
          <h3>নিবন্ধিত ব্যবহারকারী ({bn(usersList.length)})</h3>
          {usersList.length === 0 && <p className="muted">এখনো কোনো ব্যবহারকারী নেই।</p>}
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>নাম / ইমেইল</th>
                  <th>রোল</th>
                  <th>কয়েন</th>
                  <th>টাকা</th>
                  <th>অবস্থা</th>
                  <th>অ্যাকশন</th>
                </tr>
              </thead>
              <tbody>
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td><b>{u.name}</b><br /><small>{u.email}</small></td>
                    <td><span className="tag">{u.role}</span></td>
                    <td><b>{bn(u.coinBalance)}</b><br /><small>{bnInt(u.coinCents)} একক</small></td>
                    <td>৳{bn(u.bdtBalance)}</td>
                    <td><span className={`status-pill ${u.isBanned ? 'rejected' : 'paid'}`}>{u.isBanned ? 'স্থগিত' : 'সক্রিয়'}</span></td>
                    <td className="action-cell">
                      <button className="table-btn" onClick={() => openUserLedger(u.id)}>
                        <BookOpen size={13} /> লেজার
                      </button>
                      <button className={`table-btn ${u.isBanned ? 'ok' : 'danger'}`} onClick={() => void toggleBan(u)}>
                        {u.isBanned ? 'আনব্লক' : 'ব্লক'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">IMMUTABLE COIN_LEDGER • 1 COIN = 100 UNITS</span>
              <h3><BookOpen size={17} /> কয়েন লেজার অডিট</h3>
            </div>
            <select
              value={ledgerUserFilter}
              onChange={(e) => setLedgerUserFilter(e.target.value)}
              style={{ padding: '7px 10px', borderRadius: 9, border: '1px solid #dce8de', background: '#fbfdfb', fontSize: 11 }}
            >
              <option value="">সকল ব্যবহারকারী</option>
              {usersList.map((u) => (
                <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
              ))}
            </select>
          </div>

          {ledger && (
            <>
              <div className="stats-grid admin-stats" style={{ marginTop: 14, marginBottom: 14 }}>
                <div className="stat-card">
                  <div className="stat-top"><span>মোট লেজার এন্ট্রি</span></div>
                  <strong>{bnInt(ledger.summary.totalEntries)}</strong>
                  <div className="stat-foot">বাংলাদেশ তারিখ: {ledger.summary.bdToday}</div>
                </div>
                <div className="stat-card">
                  <div className="stat-top"><span>লেজার যোগফল (একক)</span></div>
                  <strong>{bnInt(ledger.summary.sumLedgerCents)}</strong>
                  <div className="stat-foot">{bn(ledger.summary.sumLedgerCents / 100)} কয়েন</div>
                </div>
                <div className="stat-card">
                  <div className="stat-top"><span>ইউজার ব্যালেন্স (একক)</span></div>
                  <strong>{bnInt(ledger.summary.sumUserCoinsCents)}</strong>
                  <div className="stat-foot">{bn(ledger.summary.sumUserCoinsCents / 100)} কয়েন</div>
                </div>
                <div className="stat-card">
                  <div className="stat-top"><span>পার্থক্য (Drift)</span></div>
                  <strong className={ledger.summary.driftCents === 0 ? 'green-text' : 'red-text'}>{bnInt(ledger.summary.driftCents)}</strong>
                  <div className="stat-foot">{ledger.summary.driftCents === 0 ? 'লেজার ও ব্যালেন্স মিলেছে' : 'অসামঞ্জস্য ধরা পড়েছে'}</div>
                </div>
              </div>

              {ledger.entries.length === 0 ? (
                <p className="muted">এখনো কোনো coin_ledger এন্ট্রি নেই।</p>
              ) : (
                <div className="admin-table-wrap">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>ব্যবহারকারী</th>
                        <th>ধরন</th>
                        <th>পরিবর্তন (একক / কয়েন)</th>
                        <th>ব্যালেন্স</th>
                        <th>নোট ও সময়</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledger.entries.map((entry) => (
                        <tr key={entry.id}>
                          <td><b>{entry.userName}</b><br /><small>{entry.userEmail}</small></td>
                          <td><span className="tag">{entry.entryType}</span></td>
                          <td>
                            <b className={entry.amountCents >= 0 ? 'green-text' : 'red-text'}>
                              {entry.amountCents >= 0 ? '+' : ''}{bnInt(entry.amountCents)} একক
                            </b>
                            <br />
                            <small>{entry.amount >= 0 ? '+' : ''}{bn(entry.amount)} কয়েন</small>
                          </td>
                          <td><b>{bn(entry.balanceAfter)}</b><br /><small>{bnInt(entry.balanceAfterCents)} একক</small></td>
                          <td><b>{entry.note}</b><br /><small>{entry.createdAt}</small></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {tab === 'settings' && (
        <div className="panel">
          <span className="eyebrow">INTEGER MINOR UNITS • 100 UNITS = 1.00 COIN</span>
          <h3><SlidersHorizontal size={17} /> রিওয়ার্ডের মান ও লিমিট</h3>
          <p className="muted">সব হিসাব পূর্ণসংখ্যায় সার্ভারে সংরক্ষিত হয় (যেমন ২৫ একক = ০.২৫ কয়েন)। ডেইলি চেক-ইন বাংলাদেশ সময় (Asia/Dhaka, UTC+6) অনুযায়ী দিনে ১ বার গণনা হয়{rewardSettings ? ` • আজকের তারিখ: ${rewardSettings.bdToday}` : ''}।</p>
          <form onSubmit={saveRewardSettings} className="gc-form admin-form">
            <label>
              <span>ডেইলি চেক-ইন পুরস্কার (একক) — বর্তমান: {bn((Number(sDaily) || 0) / 100)} কয়েন</span>
              <input type="number" min={1} max={10000} step={1} value={sDaily} onChange={(e) => setSDaily(e.target.value)} required />
            </label>
            <label>
              <span>সঠিক কুইজ উত্তর পুরস্কার (একক) — বর্তমান: {bn((Number(sQuiz) || 0) / 100)} কয়েন</span>
              <input type="number" min={1} max={10000} step={1} value={sQuiz} onChange={(e) => setSQuiz(e.target.value)} required />
            </label>
            <label>
              <span>দৈনিক কুইজ লিমিট (প্রশ্ন/দিন)</span>
              <input type="number" min={1} max={500} step={1} value={sQuizLimit} onChange={(e) => setSQuizLimit(e.target.value)} required />
            </label>
            <label>
              <span>স্ক্র্যাচ কার্ড সর্বনিম্ন (একক) — {bn((Number(sScratchMin) || 0) / 100)} কয়েন</span>
              <input type="number" min={1} max={10000} step={1} value={sScratchMin} onChange={(e) => setSScratchMin(e.target.value)} required />
            </label>
            <label>
              <span>স্ক্র্যাচ কার্ড সর্বোচ্চ (একক) — {bn((Number(sScratchMax) || 0) / 100)} কয়েন</span>
              <input type="number" min={1} max={50000} step={1} value={sScratchMax} onChange={(e) => setSScratchMax(e.target.value)} required />
            </label>
            <label>
              <span>রূপান্তর হার (কয়েন প্রতি ৳১)</span>
              <input type="number" min={1} max={100000} step={1} value={sRate} onChange={(e) => setSRate(e.target.value)} required />
            </label>
            <label>
              <span>ন্যূনতম মোবাইল রিচার্জ (৳)</span>
              <input type="number" min={1} max={10000} step={1} value={sMinRecharge} onChange={(e) => setSMinRecharge(e.target.value)} required />
            </label>
            <button className="primary-btn" type="submit">রিওয়ার্ড সেটিংস সংরক্ষণ করুন</button>
          </form>
        </div>
      )}

      {tab === 'recharges' && (
        <div className="panel">
          <h3>মোবাইল রিচার্জ রিকোয়েস্ট</h3>
          {recharges.length === 0 && <p className="muted">কোনো রিচার্জ রিকোয়েস্ট নেই।</p>}
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>ব্যবহারকারী</th>
                  <th>অপারেটর / নম্বর</th>
                  <th>পরিমাণ</th>
                  <th>স্ট্যাটাস</th>
                  <th>অ্যাকশন</th>
                </tr>
              </thead>
              <tbody>
                {recharges.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.userName}</b><br /><small>{r.userEmail}</small></td>
                    <td>{r.operator}<br /><small>{r.mobileNumber}</small></td>
                    <td><b>৳{bn(r.amountBdt)}</b></td>
                    <td><span className={`status-pill ${r.status}`}>{r.status}</span></td>
                    <td className="action-cell">
                      {r.status === 'pending' && (
                        <>
                          <button className="table-btn ok" onClick={() => void reviewRecharge(r.id, 'paid')}><CheckCircle2 size={14} /> পরিশোধিত</button>
                          <button className="table-btn danger" onClick={() => void reviewRecharge(r.id, 'rejected')}><XCircle size={14} /> বাতিল</button>
                        </>
                      )}
                      {r.status === 'approved' && (
                        <button className="table-btn ok" onClick={() => void reviewRecharge(r.id, 'paid')}>পরিশোধিত</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'settlement' && (
        <div className="panel">
          <h3><Calculator size={18} /> মাসিক সেটেলমেন্ট রানার</h3>
          <p className="muted">অ্যাডমিন অনুমোদনের পর সকল যোগ্য ব্যবহারকারীর কয়েন নির্ধারিত হারে BDT ব্যালেন্সে রূপান্তর হবে। একই মাসে একই ব্যবহারকারী দুবার সেটেল হবে না।</p>
          <form onSubmit={runSettlement} className="gc-form admin-form">
            <label>
              <span>মাস (YYYY-MM)</span>
              <input type="text" value={month} onChange={(e) => setMonth(e.target.value)} pattern="\d{4}-\d{2}" required />
            </label>
            <label>
              <span>রূপান্তর হার (কয়েন প্রতি ৳১)</span>
              <input type="number" min={1} max={10000} value={rate} onChange={(e) => setRate(e.target.value)} required />
            </label>
            <button className="primary-btn" type="submit">সেটেলমেন্ট কার্যকর করুন</button>
          </form>
        </div>
      )}

      {tab === 'quiz' && (
        <div className="quiz-admin-grid">
          <div className="panel">
            <h3><Plus size={16} /> নতুন প্রশ্ন যুক্ত করুন</h3>
            <form onSubmit={addQuestion} className="gc-form">
              <label>
                <span>ক্যাটাগরি</span>
                <input value={qCat} onChange={(e) => setQCat(e.target.value)} required />
              </label>
              <label>
                <span>প্রশ্ন</span>
                <input value={qText} onChange={(e) => setQText(e.target.value)} required />
              </label>
              {qOpts.map((opt, idx) => (
                <label key={idx}>
                  <span>অপশন {idx + 1}</span>
                  <input
                    value={opt}
                    onChange={(e) => setQOpts((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))}
                    required
                  />
                </label>
              ))}
              <label>
                <span>সঠিক উত্তরের ইনডেক্স</span>
                <select value={qCorrect} onChange={(e) => setQCorrect(Number(e.target.value))}>
                  <option value={0}>অপশন ১</option>
                  <option value={1}>অপশন ২</option>
                  <option value={2}>অপশন ৩</option>
                  <option value={3}>অপশন ৪</option>
                </select>
              </label>
              <label>
                <span>ব্যাখ্যা</span>
                <input value={qExp} onChange={(e) => setQExp(e.target.value)} />
              </label>
              <button className="primary-btn full" type="submit">প্রশ্ন সংরক্ষণ করুন</button>
            </form>
          </div>
          <div className="panel">
            <h3>প্রশ্ন তালিকা ({bn(questions.length)})</h3>
            <div className="admin-list">
              {questions.map((q) => (
                <div className="admin-list-row" key={q.id}>
                  <div>
                    <b>{q.question}</b>
                    <small>{q.category} • {q.isActive ? 'সক্রিয়' : 'নিষ্ক্রিয়'}</small>
                  </div>
                  {q.isActive && (
                    <button className="table-btn danger" onClick={() => void deactivateQuestion(q.id)}>
                      <Trash2 size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'fraud' && (
        <div className="panel">
          <h3><ShieldAlert size={18} /> ফ্রড ও সিকিউরিটি ইভেন্ট লগ</h3>
          {fraud.length === 0 && <p className="muted">কোনো সন্দেহজনক কার্যকলাপ রেকর্ড হয়নি।</p>}
          <div className="admin-list">
            {fraud.map((ev) => (
              <div className="admin-list-row" key={ev.id}>
                <div>
                  <b>{ev.eventType} <span className={`status-pill ${ev.severity === 'high' ? 'rejected' : ev.severity === 'medium' ? 'pending' : 'approved'}`}>{ev.severity}</span></b>
                  <small>{ev.details} • IP: {ev.ipAddress}</small>
                </div>
                {!ev.resolved ? (
                  <button className="table-btn ok" onClick={() => void resolveFraud(ev.id)}>সমাধান</button>
                ) : (
                  <span className="status-pill paid">সমাধানকৃত</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}
