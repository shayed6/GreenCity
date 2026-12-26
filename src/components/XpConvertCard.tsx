import { useCallback, useEffect, useState } from 'react';
import { ArrowRightLeft, CheckCircle2, Clock, Coins, RefreshCw, Sparkles, XCircle } from 'lucide-react';
import { getFirebaseAuth } from '../lib/firebase';
import { loadXpWalletAndHistory, requestXpConversion } from '../lib/firestore';
import {
  XP_CONVERT_REWARD_CENTS,
  XP_CONVERT_STEP,
  XP_DAILY_EARN_LIMIT,
  type XpConversionRequest,
  type XpWallet,
} from '../types';

const bn = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(n);

function formatBnDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat('bn-BD', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(d);
}

interface Props {
  uid: string;
  userName: string;
  userEmail: string;
  notify: (s: string) => void;
  refreshTrigger?: number;
  compact?: boolean;
}

export function XpConvertCard({
  uid,
  userName,
  userEmail,
  notify,
  refreshTrigger = 0,
  compact = false,
}: Props) {
  const [wallet, setWallet] = useState<XpWallet | null>(null);
  const [requests, setRequests] = useState<XpConversionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!uid) return;
    setLoading(true);
    try {
      const res = await loadXpWalletAndHistory(uid);
      setWallet(res.wallet);
      setRequests(res.requests);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'XP তথ্য লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [notify, uid]);

  useEffect(() => {
    void load();
  }, [load, refreshTrigger]);

  const availXp = wallet?.availableXp ?? 0;
  const pendingXp = wallet?.pendingXp ?? 0;
  const todayEarnedXp = wallet?.todayEarnedXp ?? 0;
  const totalConvertedXp = wallet?.totalConvertedXp ?? 0;

  const convertibleSteps = Math.floor(availXp / XP_CONVERT_STEP);
  const convertibleXp = convertibleSteps * XP_CONVERT_STEP;
  const rewardCoins = (convertibleSteps * XP_CONVERT_REWARD_CENTS) / 100;
  const remainderXp = availXp % XP_CONVERT_STEP;
  const progressPct = convertibleSteps >= 1
    ? 100
    : Math.min(100, Math.round((remainderXp / XP_CONVERT_STEP) * 100));
  const dailyPct = Math.min(100, Math.round((todayEarnedXp / XP_DAILY_EARN_LIMIT) * 100));

  const handleConvert = async () => {
    if (busy || convertibleSteps < 1) return;
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser) {
      notify('আগে সাইন ইন করুন।');
      return;
    }
    setBusy(true);
    try {
      const res = await requestXpConversion(fbUser, userName, userEmail);
      notify(
        `অনুরোধ পাঠানো হয়েছে! ${bn(res.xpAmount)} XP → ${bn(res.coins)} কয়েন (বাকি ${bn(res.remainingXp)} XP)। অ্যাডমিন অনুমোদনের পর কয়েন যোগ হবে।`
      );
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'কনভার্ট অনুরোধ ব্যর্থ হয়েছে');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className={`panel xp-card ${compact ? 'xp-card-compact' : ''}`}>
      <div className="xp-card-head">
        <div>
          <span className="eyebrow">XP → কয়েন রূপান্তর</span>
          <h3><Sparkles size={17} /> XP ব্যালেন্স ও কনভার্ট</h3>
          <p>প্রতি ১,০০,০০০ XP = ৫০০ কয়েন · পুরো ধাপ হলে তবেই কনভার্ট হবে, বাকি XP থেকে যাবে।</p>
        </div>
        <button
          type="button"
          className="xp-refresh-btn"
          onClick={() => void load()}
          disabled={loading}
          aria-label="XP তথ্য রিফ্রেশ করুন"
        >
          <RefreshCw size={15} className={loading ? 'spin' : ''} />
        </button>
      </div>

      <div className="xp-stats-row">
        <div className="xp-stat-box">
          <span>ব্যবহারযোগ্য XP</span>
          <strong>{bn(availXp)}</strong>
          <small>{convertibleSteps >= 1 ? `${bn(convertibleXp)} XP কনভার্টযোগ্য` : `আর ${bn(XP_CONVERT_STEP - remainderXp)} XP বাকি`}</small>
        </div>
        <div className="xp-stat-box">
          <span>আজকের অর্জন</span>
          <strong>{bn(todayEarnedXp)} / {bn(XP_DAILY_EARN_LIMIT)}</strong>
          <small>{todayEarnedXp >= XP_DAILY_EARN_LIMIT ? 'আজকের সীমা পূর্ণ' : `আরও ${bn(XP_DAILY_EARN_LIMIT - todayEarnedXp)} XP বাকি`}</small>
        </div>
        <div className="xp-stat-box">
          <span>অপেক্ষমাণ XP</span>
          <strong>{bn(pendingXp)}</strong>
          <small>মোট কনভার্টেড: {bn(totalConvertedXp)}</small>
        </div>
      </div>

      <div className="xp-progress-block">
        <div className="xp-progress-label">
          <span>পরবর্তী ১,০০,০০০ XP ধাপ</span>
          <b>
            {convertibleSteps >= 1
              ? `${bn(convertibleSteps)}টি ধাপ প্রস্তুত (বাকি ${bn(remainderXp)} XP)`
              : `${bn(remainderXp)} / ${bn(XP_CONVERT_STEP)} XP (${bn(progressPct)}%)`}
          </b>
        </div>
        <div className="progress progress-animated xp-progress-bar">
          <i style={{ width: `${progressPct}%` }} />
        </div>
        <div className="xp-progress-label muted-sm">
          <span>দৈনিক XP সীমা</span>
          <b>{bn(dailyPct)}%</b>
        </div>
        <div className="progress progress-mini progress-animated">
          <i style={{ width: `${dailyPct}%` }} />
        </div>
      </div>

      <div className="xp-convert-bar">
        <div className="xp-convert-preview">
          <Coins size={18} />
          <div>
            <strong>
              {convertibleSteps >= 1
                ? `${bn(convertibleXp)} XP → ${bn(rewardCoins)} কয়েন`
                : '১,০০,০০০ XP পূর্ণ হলে কনভার্ট চালু হবে'}
            </strong>
            <small>অনুরোধ অ্যাডমিনের কাছে যাবে; অনুমোদনের পর কয়েন যোগ হবে, বাতিল হলে XP ফেরত।</small>
          </div>
        </div>
        <button
          type="button"
          className="xp-convert-btn"
          disabled={busy || loading || convertibleSteps < 1}
          onClick={() => void handleConvert()}
        >
          <ArrowRightLeft size={16} />
          {busy ? 'পাঠানো হচ্ছে...' : 'কনভার্ট করুন'}
        </button>
      </div>

      {requests.length > 0 && (
        <div className="xp-history">
          <h4>সাম্প্রতিক কনভার্ট অনুরোধ</h4>
          <div className="xp-history-list">
            {requests.slice(0, 6).map((r) => (
              <div className="xp-history-row" key={r.id}>
                <div>
                  <strong>{bn(r.xpAmount)} XP → {bn(r.coins)} কয়েন</strong>
                  <small>
                    {formatBnDateTime(r.createdAt)}
                    {r.adminNote ? ` · ${r.adminNote}` : ''}
                  </small>
                </div>
                <span className={`xp-req-status ${r.status}`}>
                  {r.status === 'approved' && <><CheckCircle2 size={13} /> অনুমোদিত</>}
                  {r.status === 'rejected' && <><XCircle size={13} /> বাতিল (XP ফেরত)</>}
                  {r.status === 'pending' && <><Clock size={13} /> অপেক্ষমাণ</>}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
