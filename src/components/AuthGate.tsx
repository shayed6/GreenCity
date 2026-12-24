import { useEffect, useRef, useState, useCallback, type FormEvent } from 'react';
import { Leaf, ShieldCheck, ArrowUpRight, AlertCircle } from 'lucide-react';
import { apiRequest, setAuthToken } from '../lib/api';
import type { AppConfig, UserProfile } from '../types';
import { TurnstileWidget } from './TurnstileWidget';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: { client_id: string; callback: (resp: { credential: string }) => void }) => void;
          renderButton: (el: HTMLElement, options: Record<string, unknown>) => void;
        };
      };
    };
  }
}

interface Props {
  config: AppConfig | null;
  onAuthenticated: (user: UserProfile) => void;
}

export function AuthGate({ config, onAuthenticated }: Props) {
  const [mode, setMode] = useState<'login' | 'register'>('register');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [claimInitialAdmin, setClaimInitialAdmin] = useState(false);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [resetTick, setResetTick] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  const googleClientId = (import.meta.env.VITE_GOOGLE_CLIENT_ID || '').trim();
  const canGoogle = Boolean(googleClientId && config?.googleSignInConfigured);

  const handleTurnstile = useCallback((t: string | null) => setTurnstileToken(t), []);

  useEffect(() => {
    if (!canGoogle || !googleBtnRef.current) return;
    const render = () => {
      if (!window.google || !googleBtnRef.current) return;
      window.google.accounts.id.initialize({
        client_id: googleClientId,
        callback: async (resp) => {
          setError('');
          setLoading(true);
          try {
            const data = await apiRequest<{ token: string; user: UserProfile }>('/api/auth/google', {
              method: 'POST',
              body: JSON.stringify({ idToken: resp.credential }),
            });
            setAuthToken(data.token);
            onAuthenticated(data.user);
          } catch (e) {
            setError(e instanceof Error ? e.message : 'Google Sign-In ব্যর্থ হয়েছে।');
          } finally {
            setLoading(false);
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 320,
        text: 'continue_with',
      });
    };

    const existing = document.querySelector('script[data-gsi="true"]');
    if (window.google) {
      render();
    } else if (existing) {
      existing.addEventListener('load', render);
    } else {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.defer = true;
      script.dataset.gsi = 'true';
      script.addEventListener('load', render);
      document.head.appendChild(script);
    }
  }, [canGoogle, googleClientId, onAuthenticated]);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      const path = mode === 'register' ? '/api/auth/register' : '/api/auth/login';
      const payload =
        mode === 'register'
          ? { name, email, password, claimInitialAdmin, turnstileToken }
          : { email, password };
      const data = await apiRequest<{ token: string; user: UserProfile }>(path, {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      setAuthToken(data.token);
      onAuthenticated(data.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'অনুরোধ সম্পন্ন করা যায়নি।');
      setResetTick((n) => n + 1);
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
          <p>সার্ভার-সাইড কয়েন লেজার, কুইজ যাচাই, ডেইলি চেক-ইন, স্ক্র্যাচ কার্ড, ভার্চুয়াল বৃক্ষরোপণ এবং Cloudflare Workers + D1 + R2 আর্কিটেকচার।</p>
          <div className="auth-points">
            <div><ShieldCheck size={16} /> কোনো ডেমো কয়েন বা ফেক ব্যালেন্স নেই — প্রতিটি অ্যাকাউন্ট ০.০০ কয়েন থেকে শুরু হয়।</div>
            <div><ShieldCheck size={16} /> Google Sign-In ও Turnstile যাচাইকরণ সম্পূর্ণ সার্ভার-সাইডে সংযুক্ত।</div>
          </div>
          {config && (
            <div className="runtime-badge">
              রানটাইম: <b>{config.runtime}</b> • Google Auth: <b>{canGoogle ? 'সক্রিয়' : 'কনফিগার প্রয়োজন'}</b> • Turnstile: <b>{config.turnstileConfigured ? 'সক্রিয়' : 'কনফিগার প্রয়োজন'}</b>
            </div>
          )}
        </div>

        <div className="auth-form-pane">
          <div className="filter-tabs">
            <button type="button" className={mode === 'register' ? 'active' : ''} onClick={() => { setMode('register'); setError(''); }}>
              নতুন অ্যাকাউন্ট
            </button>
            <button type="button" className={mode === 'login' ? 'active' : ''} onClick={() => { setMode('login'); setError(''); }}>
              সাইন ইন
            </button>
          </div>

          {canGoogle ? (
            <div className="google-btn-wrap">
              <div ref={googleBtnRef} />
            </div>
          ) : (
            <div className="info-banner">
              <AlertCircle size={15} />
              <span>Google Sign-In চালু করতে <code>GOOGLE_CLIENT_ID</code> ও <code>VITE_GOOGLE_CLIENT_ID</code> সেট করুন। নিচে ইমেইল দিয়ে বাস্তব সার্ভার অ্যাকাউন্ট তৈরি করতে পারবেন।</span>
            </div>
          )}

          <div className="auth-divider"><span>অথবা ইমেইল ব্যবহার করুন</span></div>

          <form onSubmit={submit} className="gc-form">
            {mode === 'register' && (
              <label>
                <span>পূর্ণ নাম</span>
                <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder="আপনার নাম" required minLength={2} maxLength={80} />
              </label>
            )}
            <label>
              <span>ইমেইল ঠিকানা</span>
              <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" required />
            </label>
            <label>
              <span>পাসওয়ার্ড</span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="কমপক্ষে ৮ অক্ষর" required minLength={8} />
            </label>

            {mode === 'register' && config && !config.hasAdminAccount && (
              <label className="checkbox-row">
                <input type="checkbox" checked={claimInitialAdmin} onChange={(e) => setClaimInitialAdmin(e.target.checked)} />
                <span>প্রথম অ্যাডমিন অ্যাকাউন্ট হিসেবে সেট করুন (কোনো অ্যাডমিন না থাকায় একবারের জন্য সক্রিয়)</span>
              </label>
            )}

            {mode === 'register' && <TurnstileWidget onToken={handleTurnstile} resetSignal={resetTick} />}

            {error && (
              <div className="error-banner">
                <AlertCircle size={15} /> {error}
              </div>
            )}

            <button className="primary-btn full" type="submit" disabled={loading}>
              {loading ? 'প্রক্রিয়া চলছে...' : mode === 'register' ? 'অ্যাকাউন্ট তৈরি করুন' : 'সাইন ইন করুন'}
              <ArrowUpRight size={16} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
