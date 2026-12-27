import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play, X, CheckCircle2, Sparkles, ShieldAlert, Loader2, RefreshCw, AlertTriangle,
} from 'lucide-react';
import { loadAndVerifyRewardedAd, type AdGuardResult } from '../lib/adBlockGuard';

type AdPhase = 'loading' | 'playing' | 'completed' | 'blocked' | 'timeout' | 'failed';

interface Props {
  open: boolean;
  durationSec?: number;
  loadTimeoutMs?: number;
  title?: string;
  isTestMode?: boolean;
  loadingNote?: string;
  playingNote?: string;
  completionNote?: string;
  safeNote?: string;
  unlockButtonLabel?: string;
  onComplete: () => void;
  onCancel: (reason?: 'cancelled' | 'blocked' | 'timeout' | 'failed') => void;
  onGuardResult?: (result: AdGuardResult) => void;
}

export function TestAdModal({
  open,
  durationSec = 5,
  loadTimeoutMs = 5000,
  title = 'রিওয়ার্ডেড বিজ্ঞাপন (টেস্ট মোড)',
  isTestMode = true,
  loadingNote = 'অ্যাড স্ক্রিপ্ট ও প্রদর্শন যাচাই করে নেওয়া হচ্ছে। লোড ব্যর্থ বা ব্লক হলে কয়েন দেওয়া হবে না।',
  playingNote = 'সম্পূর্ণ শেষ হলে কয়েন আনলক হবে। মাঝে বন্ধ করলে কোনো কয়েন যোগ হবে না এবং দিনের স্ক্র্যাচ নষ্ট হবে না।',
  completionNote = 'বিজ্ঞাপন পুরো শেষ হওয়ার সংকেত পাওয়া গেছে। এখন নিচের বাটনে ট্যাপ করে স্ক্র্যাচ কার্ড খুলুন।',
  safeNote = 'আপনার দিনের স্ক্র্যাচ সংরক্ষিত আছে • অ্যাকাউন্ট বা আগের কয়েনে কোনো প্রভাব পড়বে না',
  unlockButtonLabel = 'পুরস্কার আনলক করুন ও স্ক্র্যাচ করুন',
  onComplete,
  onCancel,
  onGuardResult,
}: Props) {
  const [phase, setPhase] = useState<AdPhase>('loading');
  const [errorMsg, setErrorMsg] = useState('');
  const [elapsedMs, setElapsedMs] = useState(0);
  const [loadNonce, setLoadNonce] = useState(0);
  const [adVerifiedSignal, setAdVerifiedSignal] = useState(false);

  const totalMs = Math.max(1000, durationSec * 1000);
  const mountedRef = useRef(true);
  const onGuardResultRef = useRef(onGuardResult);
  onGuardResultRef.current = onGuardResult;

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const beginLoad = useCallback(() => {
    setPhase('loading');
    setErrorMsg('');
    setElapsedMs(0);
    setAdVerifiedSignal(false);
    setLoadNonce((n) => n + 1);
  }, []);

  useEffect(() => {
    if (!open) {
      setPhase('loading');
      setErrorMsg('');
      setElapsedMs(0);
      setAdVerifiedSignal(false);
      return;
    }

    let cancelled = false;
    setPhase('loading');
    setErrorMsg('');
    setElapsedMs(0);
    setAdVerifiedSignal(false);

    void (async () => {
      try {
        const res = await loadAndVerifyRewardedAd(loadTimeoutMs);
        if (cancelled || !mountedRef.current) return;
        onGuardResultRef.current?.(res.guard);

        if (!res.ok) {
          setErrorMsg(res.messageBn);
          setPhase(res.status === 'timeout' ? 'timeout' : res.status === 'failed' ? 'failed' : 'blocked');
          return;
        }

        setPhase('playing');
      } catch {
        if (cancelled || !mountedRef.current) return;
        setErrorMsg('বিজ্ঞাপন লোড ব্যর্থ হয়েছে। কোনো কয়েন যোগ হয়নি এবং আপনার দিনের স্ক্র্যাচ নষ্ট হয়নি।');
        setPhase('failed');
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [open, loadTimeoutMs, loadNonce]);

  useEffect(() => {
    if (!open || phase !== 'playing') return;

    const start = Date.now();
    const id = window.setInterval(() => {
      const next = Date.now() - start;
      if (next >= totalMs) {
        setElapsedMs(totalMs);
        setAdVerifiedSignal(true);
        setPhase('completed');
        window.clearInterval(id);
      } else {
        setElapsedMs(next);
      }
    }, 100);

    return () => window.clearInterval(id);
  }, [open, phase, totalMs]);

  if (!open) return null;

  const remainingSec = Math.max(0, Math.ceil((totalMs - elapsedMs) / 1000));
  const pct = Math.min(100, Math.round((elapsedMs / totalMs) * 100));
  const isErrorState = phase === 'blocked' || phase === 'timeout' || phase === 'failed';

  const handleClose = () => {
    if (phase === 'blocked') {
      onCancel('blocked');
    } else if (phase === 'timeout') {
      onCancel('timeout');
    } else if (phase === 'failed') {
      onCancel('failed');
    } else {
      onCancel('cancelled');
    }
  };

  const handleUnlock = () => {
    if (phase !== 'completed' || !adVerifiedSignal) return;
    onComplete();
  };

  return (
    <div className="test-ad-backdrop" role="dialog" aria-modal="true" aria-label={title}>
      <div className="test-ad-modal">
        <div className="test-ad-top">
          <span className="tag">
            <Sparkles size={12} /> {isTestMode ? 'টেস্ট অ্যাড — আসল অ্যাড নয়' : 'স্পনসরড রিওয়ার্ড অ্যাড'}
          </span>
          <button
            type="button"
            className="test-ad-close"
            onClick={handleClose}
            aria-label="বিজ্ঞাপন বন্ধ করুন"
            title={phase === 'completed' ? 'বন্ধ করুন' : 'বন্ধ করলে কয়েন পাবেন না এবং স্ক্র্যাচ নষ্ট হবে না'}
          >
            <X size={16} />
          </button>
        </div>

        <div className={`test-ad-stage ${isErrorState ? 'is-error' : ''}`}>
          <div className={`test-ad-icon ${isErrorState ? 'error' : ''}`}>
            {phase === 'loading' && <Loader2 size={36} className="spin" />}
            {phase === 'playing' && <Play size={38} fill="currentColor" />}
            {phase === 'completed' && <CheckCircle2 size={42} />}
            {phase === 'blocked' && <ShieldAlert size={38} />}
            {(phase === 'timeout' || phase === 'failed') && <AlertTriangle size={38} />}
          </div>

          <h3>
            {phase === 'loading' && 'বিজ্ঞাপন ও অ্যাডব্লকার যাচাই হচ্ছে…'}
            {phase === 'playing' && title}
            {phase === 'completed' && 'বিজ্ঞাপন দেখা সম্পন্ন!'}
            {phase === 'blocked' && 'কয়েন পেতে অ্যাডব্লকার বন্ধ করুন'}
            {phase === 'timeout' && 'বিজ্ঞাপন লোড টাইমআউট হয়েছে'}
            {phase === 'failed' && 'বিজ্ঞাপন লোড ব্যর্থ হয়েছে'}
          </h3>

          <p>
            {phase === 'loading' && loadingNote}
            {phase === 'playing' && playingNote}
            {phase === 'completed' && completionNote}
            {isErrorState && (errorMsg || 'কোনো কয়েন যোগ হয়নি। আপনার অ্যাকাউন্ট ব্যান হবে না এবং আগের কয়েনও কাটা হবে না।')}
          </p>

          {phase === 'playing' && (
            <>
              <div className="test-ad-countdown">
                বাকি সময়: {new Intl.NumberFormat('bn-BD').format(remainingSec)} সেকেন্ড
              </div>
              <div className="progress progress-animated test-ad-bar">
                <i style={{ width: `${pct}%` }} />
              </div>
            </>
          )}

          {phase === 'completed' && (
            <>
              <div className="test-ad-countdown">সম্পন্ন ✓</div>
              <div className="progress progress-animated test-ad-bar">
                <i style={{ width: '100%' }} />
              </div>
            </>
          )}

          {isErrorState && (
            <div className="test-ad-safe-note">
              {safeNote}
            </div>
          )}
        </div>

        <div className="test-ad-actions">
          {phase === 'completed' && adVerifiedSignal && (
            <button type="button" className="primary-btn full" onClick={handleUnlock}>
              <CheckCircle2 size={16} /> {unlockButtonLabel}
            </button>
          )}
          {phase === 'loading' && (
            <button type="button" className="table-btn" onClick={handleClose}>
              বাতিল করুন
            </button>
          )}
          {phase === 'playing' && (
            <button type="button" className="table-btn danger" onClick={handleClose}>
              মাঝে বন্ধ করুন (কয়েন পাবেন না)
            </button>
          )}
          {isErrorState && (
            <div className="test-ad-error-btns">
              <button type="button" className="adblock-retry-btn" onClick={beginLoad}>
                <RefreshCw size={14} /> আবার চেক করুন
              </button>
              <button type="button" className="table-btn" onClick={handleClose}>
                পরে চেষ্টা করুন
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
