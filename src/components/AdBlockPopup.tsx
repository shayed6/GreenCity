import { RefreshCw, ShieldAlert, X, Users, TreePine, Server } from 'lucide-react';

interface Props {
  open: boolean;
  checking: boolean;
  onRecheck: () => void;
  onClose: () => void;
}

export function AdBlockPopup({ open, checking, onRecheck, onClose }: Props) {
  if (!open) return null;

  return (
    <div
      className="test-ad-backdrop adblock-popup-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="adblock-popup-title"
    >
      <div className="adblock-popup-modal">
        <div className="adblock-popup-top">
          <div className="adblock-popup-badge">
            <ShieldAlert size={16} /> অ্যাডব্লকার শনাক্ত হয়েছে
          </div>
          <button
            type="button"
            className="test-ad-close"
            onClick={onClose}
            aria-label="বন্ধ করুন"
          >
            <X size={16} />
          </button>
        </div>

        <div className="adblock-popup-body">
          <div className="adblock-popup-icon" aria-hidden="true">
            <ShieldAlert size={34} />
          </div>
          <h3 id="adblock-popup-title">অ্যাডব্লকার বন্ধ করুন</h3>
          <p className="adblock-popup-lead">
            অ্যাডের আয় থেকেই GreenCity চলে। সাইটের মোট আয়ের:
          </p>

          <ul className="adblock-split-list">
            <li className="split-user">
              <span className="split-ico"><Users size={15} /></span>
              <span>• ৫০% পাবেন ইউজাররা</span>
            </li>
            <li className="split-carbon">
              <span className="split-ico"><TreePine size={15} /></span>
              <span>• ৩০% কার্বন নিঃসরণ কমানো ও বৃক্ষরোপণে</span>
            </li>
            <li className="split-ops">
              <span className="split-ico"><Server size={15} /></span>
              <span>• ২০% সাইট রক্ষণাবেক্ষণ ও সার্ভার খরচে</span>
            </li>
          </ul>

          <div className="revenue-split-bar" aria-hidden="true">
            <span className="seg-user" style={{ width: '50%' }} title="৫০% ইউজাররা" />
            <span className="seg-carbon" style={{ width: '30%' }} title="৩০% কার্বন ও বৃক্ষরোপণ" />
            <span className="seg-ops" style={{ width: '20%' }} title="২০% রক্ষণাবেক্ষণ ও সার্ভার" />
          </div>

          <p className="adblock-popup-note">
            পপ-আপ বন্ধ করলেও অ্যাডব্লকার চালু থাকা পর্যন্ত কয়েন আয় বন্ধ থাকবে। আপনার অ্যাকাউন্ট ব্যান হবে না এবং আগের কোনো কয়েন কাটা হবে না।
          </p>
        </div>

        <div className="adblock-popup-actions">
          <button
            type="button"
            className="adblock-retry-btn"
            onClick={onRecheck}
            disabled={checking}
          >
            <RefreshCw size={14} className={checking ? 'spin' : ''} />
            {checking ? 'চেক করা হচ্ছে...' : 'আবার চেক করুন'}
          </button>
          <button type="button" className="table-btn adblock-close-btn" onClick={onClose}>
            বন্ধ করুন
          </button>
        </div>
      </div>
    </div>
  );
}
