import { useState, type FormEvent } from 'react';
import { Leaf, ShieldCheck, ArrowUpRight, AlertCircle, CheckCircle2 } from 'lucide-react';
import {
  isFirebaseClientConfigured,
  loginWithGoogle,
  loginWithEmail,
  signUpWithEmail,
  resetPassword,
  friendlyFirebaseError,
} from '../lib/firebase';
import type { AppConfig } from '../types';

interface Props {
  config: AppConfig | null;
  apiFallbackUrl?: string | null;
  notify: (s: string) => void;
}

export function AuthGate({ config, apiFallbackUrl, notify }: Props) {
  const [mode, setMode] = useState<'login' | 'signup' | 'forgot'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const ready = isFirebaseClientConfigured;

  const handleGoogle = async () => {
    setError('');
    setInfo('');
    setLoading(true);
    try {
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
          <div className="brand auth-brand">
            <div className="brand-mark">
              <Leaf size={23} />
            </div>
            <div>
              <b>GreenCity</b>
              <small>GROW A GREENER FUTURE</small>
            </div>
          </div>
          <h1>প্রতিদিনের সবুজ কাজে<br /><em>বাস্তব লেজার-ভিত্তিক রিওয়ার্ড।</em></h1>
          <p>Firebase Authentication দিয়ে নিরাপদ প্রবেশ এবং Cloudflare Workers + D1 + R2-তে অপরিবর্তনীয় কয়েন লেজার।</p>
          <div className="auth-points">
            <div><ShieldCheck size={16} /> কোনো ডেমো কয়েন নেই — ইমেইল যাচাই (verify) না করলে কয়েন অর্জন করা যাবে না।</div>
            <div><ShieldCheck size={16} /> অ্যাডমিন অ্যাক্সেস কেবল সার্ভারের ADMIN_EMAIL-এর যাচাইকৃত অ্যাকাউন্টের জন্য।</div>
          </div>
          {config && (
            <div className="runtime-badge">
              রানটাইম: <b>{config.runtime}</b> • Firebase Auth: <b>{ready && config.firebaseAuthConfigured ? 'সক্রিয়' : 'কনফিগার প্রয়োজন'}</b> • Turnstile: <b>{config.turnstileConfigured ? 'সক্রিয়' : 'কনফিগার প্রয়োজন'}</b>
            </div>
          )}
        </div>

        <div className="auth-form-pane">
          <div className="filter-tabs">
            <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); setInfo(''); }}>
              সাইন ইন
            </button>
            <button type="button" className={mode === 'signup' ? 'active' : ''} onClick={() => { setMode('signup'); setError(''); setInfo(''); }}>
              নতুন অ্যাকাউন্ট
            </button>
            <button type="button" className={mode === 'forgot' ? 'active' : ''} onClick={() => { setMode('forgot'); setError(''); setInfo(''); }}>
              পাসওয়ার্ড রিসেট
            </button>
          </div>

          {!ready && (
            <div className="info-banner" style={{ marginBottom: 12 }}>
              <AlertCircle size={15} />
              <span>Firebase চালু করতে <code>VITE_FIREBASE_API_KEY</code>, <code>VITE_FIREBASE_AUTH_DOMAIN</code>, <code>VITE_FIREBASE_PROJECT_ID</code> এবং <code>VITE_FIREBASE_APP_ID</code> সেট করুন।</span>
            </div>
          )}

          {apiFallbackUrl && (
            <div className="info-banner" style={{ marginBottom: 12 }}>
              <AlertCircle size={15} />
              <span><code>{apiFallbackUrl}</code> থেকে API JSON উত্তর আসেনি। প্রিভিউয়ের জন্য একই অরিজিন <code>/api</code> ব্যবহার করা হচ্ছে।</span>
            </div>
          )}

          {mode !== 'forgot' && (
            <>
              <button type="button" className="google-auth-btn" onClick={() => void handleGoogle()} disabled={!ready || loading}>
                <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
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
              <label>
                <span>পূর্ণ নাম</span>
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="আপনার নাম" required minLength={2} maxLength={80} />
              </label>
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
              <div style={{ textAlign: 'right', marginTop: -4 }}>
                <button type="button" className="text-link" onClick={() => { setMode('forgot'); setError(''); setInfo(''); }}>
                  Forgot password?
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

            <button className="primary-btn full" type="submit" disabled={!ready || loading}>
              {loading
                ? 'প্রক্রিয়া চলছে...'
                : mode === 'login'
                  ? 'সাইন ইন করুন'
                  : mode === 'signup'
                    ? 'অ্যাকাউন্ট তৈরি করুন'
                    : 'রিসেট লিংক পাঠান'}
              <ArrowUpRight size={16} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
