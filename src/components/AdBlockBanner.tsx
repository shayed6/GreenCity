import { RefreshCw, ShieldAlert } from 'lucide-react';
import type { AdGuardResult } from '../lib/adBlockGuard';

interface Props {
  guard: AdGuardResult | null;
  checking: boolean;
  onRecheck: () => void;
  context?: string;
  compact?: boolean;
}

export function AdBlockBanner({ guard, checking, onRecheck, context, compact = false }: Props) {
  if (!guard?.blocked) return null;

  const isTimeout = guard.reason === 'timeout';
  return (
    <div
      className={`adblock-banner ${compact ? 'compact' : ''}`}
      role="alert"
      aria-live="polite"
    >
      <div className="adblock-banner-icon" aria-hidden="true">
        <ShieldAlert size={compact ? 18 : 22} />
      </div>
      <div className="adblock-banner-copy">
        <strong>কয়েন পেতে অ্যাডব্লকার বন্ধ করুন</strong>
        <p>
          {isTimeout
            ? 'অ্যাড লোড হতে টাইমআউট বা ব্লক হয়েছে। '
            : 'অ্যাডব্লকার শনাক্ত হওয়ায় '}
          {context ? `${context} আপাতত বন্ধ আছে। ` : 'চেক-ইন, কুইজ, স্ক্র্যাচ ও গাছের কয়েন আয় আপাতত বন্ধ আছে। '}
          আপনার অ্যাকাউন্ট ব্যান হবে না এবং আগের কোনো কয়েন কাটা হবে না। বাকি সাইট স্বাভাবিকভাবে চলবে।
        </p>
      </div>
      <div className="adblock-banner-actions">
        <button
          type="button"
          className="adblock-retry-btn"
          onClick={onRecheck}
          disabled={checking}
        >
          <RefreshCw size={14} className={checking ? 'spin' : ''} />
          {checking ? 'চেক করা হচ্ছে...' : 'আবার চেক করুন'}
        </button>
      </div>
    </div>
  );
}
