import { useState, type FormEvent } from 'react';
import { Leaf, ArrowUpRight, AlertCircle, CheckCircle2, UserPlus, Sparkles, TreePine, Trophy } from 'lucide-react';
import {
  isFirebaseClientConfigured,
  loginWithGoogle,
  loginWithEmail,
  signUpWithEmail,
  resetPassword,
  friendlyFirebaseError,
} from '../lib/firebase';
import type { AppConfig } from '../types';

export const PENDING_REF_CODE_KEY = 'gc_pending_ref_code';

interface Props {
  config: AppConfig | null;
  notify: (s: string) => void;
}

function GreenCitySkyline() {
  return (
    <div className="skyline-wrap" aria-hidden="true">
      <div className="skyline-orb" />
      <span className="leaf-float lf1">🍃</span>
      <span className="leaf-float lf2">🌿</span>
      <span className="leaf-float lf3">🍃</span>
      <span className="leaf-float lf4">✨</span>
      <span className="leaf-float lf5">🍀</span>

      <svg
        className="skyline-svg"
        viewBox="0 0 480 210"
        preserveAspectRatio="xMidYMax slice"
        xmlns="http://www.w3.org/2000/svg"
      >
        <defs>
          <linearGradient id="gcSkySun" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#f9df86" stopOpacity="0.92" />
            <stop offset="100%" stopColor="#d99a1e" stopOpacity="0.18" />
          </linearGradient>
          <linearGradient id="gcHillBack" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#147a52" />
            <stop offset="100%" stopColor="#074430" />
          </linearGradient>
          <linearGradient id="gcHillFront" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#1ea06a" />
            <stop offset="100%" stopColor="#063927" />
          </linearGradient>
          <linearGradient id="gcTowerA" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#0f6b4a" />
            <stop offset="100%" stopColor="#053022" />
          </linearGradient>
          <linearGradient id="gcTowerB" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#19825a" />
            <stop offset="100%" stopColor="#073a29" />
          </linearGradient>
        </defs>

        {/* Warm golden sun halo */}
        <circle className="svg-sun" cx="356" cy="54" r="34" fill="url(#gcSkySun)" />
        <circle cx="356" cy="54" r="18" fill="#ffe799" opacity="0.9" />

        {/* Soft clouds */}
        <g className="svg-cloud-a" fill="#c9f5dc" opacity="0.18">
          <ellipse cx="96" cy="48" rx="34" ry="11" />
          <ellipse cx="116" cy="42" rx="22" ry="9" />
        </g>
        <g className="svg-cloud-b" fill="#d9fae7" opacity="0.16">
          <ellipse cx="255" cy="36" rx="28" ry="9" />
          <ellipse cx="272" cy="31" rx="18" ry="8" />
        </g>

        {/* Distant eco-city skyline */}
        <g opacity="0.62">
          <rect x="38" y="96" width="32" height="82" rx="4" fill="#094a34" />
          <rect x="78" y="76" width="38" height="102" rx="5" fill="#0b573d" />
          <rect x="192" y="88" width="34" height="90" rx="5" fill="#0a5138" />
          <rect x="312" y="78" width="32" height="100" rx="5" fill="#094933" />
          <rect x="404" y="98" width="38" height="80" rx="4" fill="#084630" />
        </g>

        {/* Back hill */}
        <path d="M0 156 Q125 110 250 144 T480 132 L480 210 L0 210 Z" fill="url(#gcHillBack)" />

        {/* Main eco-towers with glowing windows */}
        <g>
          <rect x="118" y="74" width="44" height="96" rx="6" fill="url(#gcTowerA)" />
          <path d="M128 74 Q140 54 152 74 Z" fill="#46cc8b" />
          <rect x="128" y="88" width="6" height="8" rx="1.5" fill="#ffe085" opacity="0.88" />
          <rect x="142" y="88" width="6" height="8" rx="1.5" fill="#ffe085" opacity="0.55" />
          <rect x="128" y="106" width="6" height="8" rx="1.5" fill="#c7fadb" opacity="0.7" />
          <rect x="142" y="106" width="6" height="8" rx="1.5" fill="#ffe085" opacity="0.85" />
          <rect x="128" y="124" width="6" height="8" rx="1.5" fill="#ffe085" opacity="0.6" />
          <rect x="142" y="124" width="6" height="8" rx="1.5" fill="#c7fadb" opacity="0.75" />

          <rect x="234" y="58" width="52" height="114" rx="7" fill="url(#gcTowerB)" />
          <rect x="242" y="50" width="36" height="8" rx="4" fill="#5fe09f" opacity="0.85" />
          <rect x="246" y="74" width="7" height="9" rx="1.5" fill="#ffe085" opacity="0.92" />
          <rect x="266" y="74" width="7" height="9" rx="1.5" fill="#ffe085" opacity="0.65" />
          <rect x="246" y="94" width="7" height="9" rx="1.5" fill="#c9fbe0" opacity="0.72" />
          <rect x="266" y="94" width="7" height="9" rx="1.5" fill="#ffe085" opacity="0.92" />
          <rect x="246" y="114" width="7" height="9" rx="1.5" fill="#ffe085" opacity="0.55" />
          <rect x="266" y="114" width="7" height="9" rx="1.5" fill="#c9fbe0" opacity="0.8" />
          <rect x="246" y="134" width="7" height="9" rx="1.5" fill="#ffe085" opacity="0.8" />

          <rect x="352" y="88" width="42" height="84" rx="6" fill="url(#gcTowerA)" />
          <rect x="362" y="102" width="6" height="8" rx="1.5" fill="#ffe085" opacity="0.88" />
          <rect x="378" y="102" width="6" height="8" rx="1.5" fill="#c7fadb" opacity="0.72" />
          <rect x="362" y="120" width="6" height="8" rx="1.5" fill="#c7fadb" opacity="0.6" />
          <rect x="378" y="120" width="6" height="8" rx="1.5" fill="#ffe085" opacity="0.85" />
        </g>

        {/* Swaying foreground trees */}
        <g className="svg-tree-sway-a" style={{ transformOrigin: '62px 170px' }}>
          <rect x="59" y="142" width="6" height="28" rx="2" fill="#4f3523" />
          <circle cx="62" cy="130" r="20" fill="#2cc77c" />
          <circle cx="49" cy="138" r="13" fill="#1ea866" />
          <circle cx="75" cy="137" r="12" fill="#5ce8a2" />
        </g>

        <g className="svg-tree-sway-b" style={{ transformOrigin: '188px 172px' }}>
          <rect x="185" y="144" width="6" height="28" rx="2" fill="#4f3523" />
          <circle cx="188" cy="131" r="22" fill="#34d186" />
          <circle cx="172" cy="140" r="13" fill="#1c9e60" />
          <circle cx="204" cy="141" r="12" fill="#77f2b4" />
        </g>

        <g className="svg-tree-sway-a" style={{ transformOrigin: '314px 172px' }}>
          <rect x="311" y="146" width="6" height="26" rx="2" fill="#4f3523" />
          <circle cx="314" cy="135" r="18" fill="#25b871" />
          <circle cx="302" cy="142" r="11" fill="#1a965b" />
          <circle cx="326" cy="141" r="11" fill="#68eea8" />
        </g>

        <g className="svg-tree-sway-b" style={{ transformOrigin: '434px 174px' }}>
          <rect x="431" y="148" width="6" height="26" rx="2" fill="#4f3523" />
          <circle cx="434" cy="134" r="20" fill="#31cc81" />
          <circle cx="420" cy="142" r="12" fill="#1b9a5e" />
          <circle cx="447" cy="142" r="12" fill="#7bf3b7" />
        </g>

        {/* Lush foreground hill */}
        <path d="M0 174 Q140 144 275 170 T480 158 L480 210 L0 210 Z" fill="url(#gcHillFront)" />
        <path d="M0 190 Q180 168 350 186 T480 178 L480 210 L0 210 Z" fill="#052f21" opacity="0.58" />
      </svg>
    </div>
  );
}

export function AuthGate({ config: _config, notify }: Props) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const ready = isFirebaseClientConfigured;

  const savePendingReferral = () => {
    const clean = referralCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
    try {
      if (clean.length >= 6 && clean.length <= 16) {
        sessionStorage.setItem(PENDING_REF_CODE_KEY, clean);
      } else {
        sessionStorage.removeItem(PENDING_REF_CODE_KEY);
      }
    } catch {
      // ignore storage errors
    }
  };

  const handleGoogle = async () => {
    setError('');
    setInfo('');
    setLoading(true);
    try {
      savePendingReferral();
      await loginWithGoogle();
      notify('Google দিয়ে সফলভাবে সাইন ইন হয়েছে');
    } catch (e) {
      setError(friendlyFirebaseError(e));
    } finally {
      setLoading(false);
    }
  };

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      if (mode === 'login') {
        await loginWithEmail(email, password);
        notify('সফলভাবে সাইন ইন হয়েছে');
      } else if (mode === 'signup') {
        savePendingReferral();
        await signUpWithEmail(name, email, password);
        notify('অ্যাকাউন্ট তৈরি হয়েছে! যাচাই লিংক আপনার ইমেইলে পাঠানো হয়েছে।');
      } else {
        await resetPassword(email);
        setInfo('পাসওয়ার্ড রিসেট লিংক আপনার ইমেইলে পাঠানো হয়েছে। ইনবক্স/স্প্যাম ফোল্ডার চেক করুন।');
      }
    } catch (err) {
      setError(friendlyFirebaseError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="auth-shell">
      <div className="auth-card">
        <div className="auth-hero">
          <GreenCitySkyline />

          <div className="auth-hero-copy">
            <div className="brand auth-brand">
              <div className="brand-mark brand-mark-gold">
                <Leaf size={24} />
              </div>
              <div>
                <b>GreenCity</b>
                <small>সবুজ ভবিষ্যতের সঙ্গী</small>
              </div>
            </div>

            <h1>খেলুন, শিখুন,<br /><em>গাছ লাগান</em></h1>
            <p className="auth-slogan-sub">
              প্রতিদিনের ছোট সবুজ কাজ, মজার কুইজ আর স্ক্র্যাচ কার্ডে জিতে নিন সোনালি কয়েন ও আসল পুরস্কার।
            </p>

            <div className="auth-highlights">
              <div><Sparkles size={15} /><span>দৈনিক পুরস্কার ও স্ক্র্যাচ</span></div>
              <div><TreePine size={15} /><span>ভার্চুয়াল বাগান</span></div>
              <div><Trophy size={15} /><span>লিডারবোর্ড ও ব্যাজ</span></div>
            </div>
          </div>
        </div>

        <div className="auth-form-pane">
          <div className="auth-form-head">
            <h2>
              {mode === 'login'
                ? 'স্বাগতম! সাইন ইন করুন'
                : mode === 'signup'
                  ? 'নতুন অ্যাকাউন্ট খুলুন'
                  : 'পাসওয়ার্ড রিসেট করুন'}
            </h2>
            <p>
              {mode === 'login'
                ? 'আপনার সবুজ যাত্রা চালিয়ে যেতে প্রবেশ করুন।'
                : mode === 'signup'
                  ? 'কয়েক সেকেন্ডেই শুরু করুন খেলুন, শিখুন, গাছ লাগান।'
                  : 'আপনার ইমেইলে একটি রিসেট লিংক পাঠানো হবে।'}
            </p>
          </div>

          <div className="filter-tabs auth-tabs">
            <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); setInfo(''); }}>
              সাইন ইন
            </button>
            <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); setInfo(''); }}>
              নতুন অ্যাকাউন্ট
            </button>
            <button type="button" className={mode === 'forgot' ? 'active' : ''} onClick={() => { setMode('forgot'); setError(''); setInfo(''); }}>
              রিসেট
            </button>
          </div>

          {!ready && (
            <div className="info-banner" style={{ marginBottom: 12 }}>
              <AlertCircle size={15} />
              <span>লগইন সেবা সাময়িকভাবে প্রস্তুত নয়। কিছুক্ষণ পরে আবার চেষ্টা করুন।</span>
            </div>
          )}

          {mode !== 'forgot' && (
            <>
              <button type="button" className="google-auth-btn" onClick={() => void handleGoogle()} disabled={!ready || loading}>
                <svg width="19" height="19" viewBox="0 0 48 48" aria-hidden="true">
                  <path fill="#FFC107" d="M43.6 20.1H42V20H24v8h11.3C33.6 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.3-.1-2.6-.4-3.9z"/>
                  <path fill="#FF3D00" d="M6.3 14.7l6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7z"/>
                  <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2C29.2 35.1 26.7 36 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44z"/>
                  <path fill="#1976D2" d="M43.6 20.1H42V20H24v8h11.3c-.8 2.2-2.2 4.1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.3-.1-2.6-.4-3.9z"/>
                </svg>
                <span>Google দিয়ে চালিয়ে যান</span>
              </button>
              <div className="auth-divider"><span>অথবা ইমেইল ব্যবহার করুন</span></div>
            </>
          )}

          <form onSubmit={submit} className="gc-form">
            {mode === 'signup' && (
              <>
                <label>
                  <span>পূর্ণ নাম</span>
                  <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="আপনার নাম" required minLength={2} maxLength={80} />
                </label>
                <label>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                    <UserPlus size={14} /> রেফারেল কোড (ঐচ্ছিক)
                  </span>
                  <input
                    type="text"
                    value={referralCode}
                    onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                    placeholder="বন্ধুর কোড থাকলে লিখুন"
                    maxLength={16}
                  />
                </label>
              </>
            )}
            <label>
              <span>ইমেইল ঠিকানা</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
            </label>
            {mode !== 'forgot' && (
              <label>
                <span>পাসওয়ার্ড</span>
                <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder={mode === 'signup' ? 'কমপক্ষে ৬ অক্ষর' : 'আপনার পাসওয়ার্ড'} required minLength={6} />
              </label>
            )}

            {mode === 'login' && (
              <div style={{ textAlign: 'right', marginTop: -2 }}>
                <button type="button" className="text-link" onClick={() => { setMode('forgot'); setError(''); setInfo(''); }}>
                  পাসওয়ার্ড ভুলে গেছেন?
                </button>
              </div>
            )}

            {info && (
              <div className="info-banner">
                <CheckCircle2 size={15} /> {info}
              </div>
            )}

            {error && (
              <div className="error-banner">
                <AlertCircle size={15} /> {error}
              </div>
            )}

            <button className="primary-btn full auth-submit-btn" type="submit" disabled={!ready || loading}>
              {loading
                ? 'প্রক্রিয়া চলছে...'
                : mode === 'login'
                  ? 'সাইন ইন করুন'
                  : mode === 'signup'
                    ? 'অ্যাকাউন্ট তৈরি করুন'
                    : 'রিসেট লিংক পাঠান'}
              <ArrowUpRight size={17} />
            </button>
          </form>

          <p className="auth-safe-foot">
            ইমেইল যাচাইয়ের পর সবুজ পুরস্কার ও গাছ লাগানো চালু হবে।
          </p>
        </div>
      </div>
    </div>
  );
}
