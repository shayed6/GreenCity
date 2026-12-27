import { useEffect, useState } from 'react';
import { CheckCircle2, Clock, Coins, Play, Sparkles } from 'lucide-react';
import { getFirebaseAuth } from '../lib/firebase';
import { bdDayNow, claimBonusAd } from '../lib/firestore';
import type { AdGuardResult } from '../lib/adBlockGuard';
import { TestAdModal } from './TestAdModal';
import {
  BONUS_AD_COOLDOWN_SECONDS,
  BONUS_AD_DAILY_LIMIT,
  type AppConfig,
  type UserProfile,
} from '../types';

interface Props {
  user: UserProfile;
  config: AppConfig | null;
  adGuard: AdGuardResult | null;
  onVerifyAdBlock: (quietIfOk?: boolean) => Promise<boolean>;
  onGuardResult: (res: AdGuardResult) => void;
  onRefreshMe: () => Promise<void>;
  onCoinEarn: (label?: string) => void;
  notify: (s: string) => void;
}

const bnInt = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(n);

function formatClockBn(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
}

// 2-second UI buffer so Firestore request.time always passes the >= 20m check on first click
const COOLDOWN_BUFFER_MS = (BONUS_AD_COOLDOWN_SECONDS + 2) * 1000;

export function BonusAdCard({
  user,
  config,
  adGuard,
  onVerifyAdBlock,
  onGuardResult,
  onRefreshMe,
  onCoinEarn,
  notify,
}: Props) {
  const [adOpen, setAdOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  const currentBdDay = bdDayNow(nowMs);
  const usedToday = user.bonusDay === currentBdDay ? Math.max(0, user.bonusCount) : 0;
  const cappedToday = usedToday >= BONUS_AD_DAILY_LIMIT;
  const cooldownEndMs = user.lastBonusAtMs !== null ? user.lastBonusAtMs + COOLDOWN_BUFFER_MS : 0;
  const remainingSec = !cappedToday && cooldownEndMs > nowMs
    ? Math.ceil((cooldownEndMs - nowMs) / 1000)
    : 0;
  const inCooldown = remainingSec > 0;
  const adBlocked = Boolean(adGuard?.blocked);
  const disabled = busy || cappedToday || inCooldown || adBlocked || !user.emailVerified || user.isBanned;

  useEffect(() => {
    if (!inCooldown) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(id);
  }, [inCooldown]);

  // Keep local clock synced when user profile refreshes after claiming
  useEffect(() => {
    setNowMs(Date.now());
  }, [user.lastBonusAtMs, user.bonusCount, user.bonusDay]);

  const handleStartAd = async () => {
    if (disabled) return;
    if (!user.emailVerified) {
      notify('বোনাস অ্যাড থেকে কয়েন পেতে আগে ইমেইল ভেরিফাই করুন।');
      return;
    }
    setBusy(true);
    try {
      const ok = await onVerifyAdBlock(true);
      if (!ok) {
        notify('কয়েন পেতে অ্যাডব্লকার বন্ধ করুন।');
        return;
      }
      setAdOpen(true);
    } finally {
      setBusy(false);
    }
  };

  const handleAdCancel = (reason?: 'cancelled' | 'blocked' | 'timeout' | 'failed') => {
    setAdOpen(false);
    if (reason === 'blocked') {
      notify('কয়েন পেতে অ্যাডব্লকার বন্ধ করুন। কোনো কয়েন যোগ হয়নি।');
    } else if (reason === 'timeout') {
      notify('বিজ্ঞাপন লোড টাইমআউট হয়েছে। আপনার দৈনিক সুযোগ সংরক্ষিত আছে।');
    } else if (reason === 'failed') {
      notify('বিজ্ঞাপন লোড ব্যর্থ হয়েছে। আপনার দৈনিক সুযোগ সংরক্ষিত আছে।');
    } else {
      notify('বিজ্ঞাপন শেষ না করায় কোনো কয়েন যোগ হয়নি।');
    }
  };

  const handleAdComplete = async () => {
    setAdOpen(false);
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser) {
      notify('আগে সাইন ইন করুন।');
      return;
    }
    setBusy(true);
    try {
      const ok = await onVerifyAdBlock(true);
      if (!ok) {
        notify('অ্যাডব্লকার চালু থাকায় কয়েন যোগ হয়নি।');
        return;
      }
      const res = await claimBonusAd(fbUser, true);
      setNowMs(Date.now());
      onCoinEarn('+১ কয়েন');
      notify(`অভিনন্দন! বোনাস অ্যাড (${bnInt(res.bonusCount)}/${bnInt(BONUS_AD_DAILY_LIMIT)}) থেকে +১ কয়েন যোগ হয়েছে।`);
      await onRefreshMe();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'বোনাস কয়েন যোগ করা যায়নি।');
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <section className={`bonus-ad-card ${cappedToday ? 'is-done' : ''}`} aria-label="বোনাস অ্যাড">
        <div className="bonus-ad-head">
          <div className="bonus-ad-title-wrap">
            <span className="bonus-ad-orb" aria-hidden="true">
              {cappedToday ? <CheckCircle2 size={22} /> : <Play size={20} fill="currentColor" />}
            </span>
            <div>
              <div className="bonus-ad-title-row">
                <h3>বোনাস অ্যাড</h3>
                <span className="bonus-ad-reward-tag"><Coins size={13} /> +১ কয়েন</span>
              </div>
              <p>নিজে চাপলে রিওয়ার্ড অ্যাড চলবে · দুই অ্যাডের মাঝে ২০ মিনিট বিরতি</p>
            </div>
          </div>

          <div className="bonus-ad-quota">
            <strong>{bnInt(usedToday)} / {bnInt(BONUS_AD_DAILY_LIMIT)}</strong>
            <small>আজকের বোনাস</small>
          </div>
        </div>

        <div className="bonus-ad-slots" aria-label={`আজ ${bnInt(usedToday)}টি শেষ, মোট ${bnInt(BONUS_AD_DAILY_LIMIT)}টি`}>
          {Array.from({ length: BONUS_AD_DAILY_LIMIT }, (_, idx) => {
            const done = idx < usedToday;
            const current = idx === usedToday && !cappedToday;
            return (
              <span
                key={idx}
                className={`bonus-ad-slot ${done ? 'done' : current ? 'current' : ''}`}
              >
                {done ? <CheckCircle2 size={14} /> : bnInt(idx + 1)}
              </span>
            );
          })}
        </div>

        <div className="bonus-ad-footer">
          <div className="bonus-ad-status">
            {!user.emailVerified ? (
              <span>বোনাস কয়েন পেতে আগে ইমেইল ভেরিফাই করুন</span>
            ) : cappedToday ? (
              <span><CheckCircle2 size={15} /> আজকের ৫টি বোনাস অ্যাড সম্পন্ন — কাল আবার আসুন</span>
            ) : inCooldown ? (
              <span className="bonus-ad-countdown">
                <Clock size={15} /> পরের অ্যাড: <b>{formatClockBn(remainingSec)}</b>
              </span>
            ) : adBlocked ? (
              <span>অ্যাডব্লকার চালু আছে — কয়েন পেতে বন্ধ করুন</span>
            ) : (
              <span><Sparkles size={15} /> অ্যাড পুরো শেষ হলে সাথে সাথে +১ কয়েন যোগ হবে</span>
            )}
          </div>

          <button
            type="button"
            className={`bonus-ad-btn ${cappedToday || inCooldown || adBlocked ? 'muted' : ''}`}
            disabled={disabled}
            onClick={() => void handleStartAd()}
          >
            {cappedToday ? (
              <><CheckCircle2 size={16} /> আজকের সীমা পূর্ণ</>
            ) : inCooldown ? (
              <><Clock size={16} /> {formatClockBn(remainingSec)}</>
            ) : adBlocked ? (
              <>অ্যাডব্লকার বন্ধ করুন</>
            ) : busy ? (
              <>যাচাই চলছে...</>
            ) : (
              <><Play size={15} fill="currentColor" /> অ্যাড দেখুন (+১ কয়েন)</>
            )}
          </button>
        </div>
      </section>

      <TestAdModal
        open={adOpen}
        durationSec={5}
        title={config?.testAdsEnabled !== false ? 'বোনাস অ্যাড (টেস্ট মোড)' : 'বোনাস রিওয়ার্ড অ্যাড'}
        isTestMode={config?.testAdsEnabled !== false}
        loadingNote="বোনাস অ্যাড ও অ্যাডব্লকার যাচাই হচ্ছে। লোড ব্যর্থ বা ব্লক হলে কোনো সুযোগ নষ্ট হবে না।"
        playingNote="বিজ্ঞাপনটি পুরো শেষ হলে +১ কয়েন যোগ হবে। মাঝে বন্ধ করলে কোনো কয়েন পাবেন না।"
        completionNote="বিজ্ঞাপন পুরো শেষ হয়েছে! নিচের বাটনে চাপলে +১ কয়েন আপনার অ্যাকাউন্টে যোগ হবে।"
        safeNote="আপনার আজকের বোনাস সুযোগ সংরক্ষিত আছে • অ্যাকাউন্ট বা আগের কয়েনে কোনো প্রভাব পড়বে না"
        unlockButtonLabel="+১ কয়েন সংগ্রহ করুন"
        onComplete={() => void handleAdComplete()}
        onCancel={handleAdCancel}
        onGuardResult={onGuardResult}
      />
    </>
  );
}
