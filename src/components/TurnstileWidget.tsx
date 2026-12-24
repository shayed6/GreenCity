import { useEffect, useRef } from 'react';
import { ShieldCheck, Info } from 'lucide-react';

declare global {
  interface Window {
    turnstile?: {
      render: (el: HTMLElement, options: Record<string, unknown>) => string;
      reset: (widgetId?: string) => void;
      remove: (widgetId?: string) => void;
    };
  }
}

interface Props {
  onToken: (token: string | null) => void;
  resetSignal?: number;
}

export function TurnstileWidget({ onToken, resetSignal = 0 }: Props) {
  const siteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY || '').trim();
  const ref = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    if (!siteKey) {
      onToken(null);
      return;
    }
    let active = true;
    const mount = () => {
      if (!active || !ref.current || !window.turnstile) return;
      if (widgetIdRef.current) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
      }
      widgetIdRef.current = window.turnstile.render(ref.current, {
        sitekey: siteKey,
        theme: 'light',
        callback: (token: string) => onToken(token),
        'expired-callback': () => onToken(null),
        'error-callback': () => onToken(null),
      });
    };

    const existing = document.querySelector('script[data-turnstile="true"]');
    if (window.turnstile) {
      mount();
    } else if (existing) {
      existing.addEventListener('load', mount);
    } else {
      const script = document.createElement('script');
      script.src = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
      script.async = true;
      script.defer = true;
      script.dataset.turnstile = 'true';
      script.addEventListener('load', mount);
      document.head.appendChild(script);
    }

    return () => {
      active = false;
      if (widgetIdRef.current && window.turnstile) {
        try {
          window.turnstile.remove(widgetIdRef.current);
        } catch {
          // ignore
        }
        widgetIdRef.current = null;
      }
    };
  }, [siteKey, resetSignal, onToken]);

  if (!siteKey) {
    return (
      <div className="turnstile-note">
        <Info size={14} />
        <span>Turnstile Site Key কনফিগার করা নেই; সার্ভার-সাইড রেট লিমিট ও ফ্রড চেক সক্রিয়।</span>
      </div>
    );
  }

  return (
    <div className="turnstile-box">
      <div className="turnstile-label">
        <ShieldCheck size={13} /> Cloudflare Turnstile যাচাইকরণ
      </div>
      <div ref={ref} />
    </div>
  );
}
