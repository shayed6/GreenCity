import { useEffect, useState } from 'react';
import { Play, X, CheckCircle2, Sparkles } from 'lucide-react';

interface Props {
  open: boolean;
  durationSec?: number;
  title?: string;
  isTestMode?: boolean;
  onComplete: () => void;
  onCancel: () => void;
}

export function TestAdModal({
  open,
  durationSec = 5,
  title = 'রিওয়ার্ডেড বিজ্ঞাপন (টেস্ট মোড)',
  isTestMode = true,
  onComplete,
  onCancel,
}: Props) {
  const [elapsedMs, setElapsedMs] = useState(0);
  const totalMs = Math.max(1000, durationSec * 1000);
  const done = elapsedMs >= totalMs;
  const remainingSec = Math.max(0, Math.ceil((totalMs - elapsedMs) / 1000));
  const pct = Math.min(100, Math.round((elapsedMs / totalMs) * 100));

  useEffect(() => {
    if (!open) {
      setElapsedMs(0);
      return;
    }
    const start = Date.now();
    const id = window.setInterval(() => {
      const next = Date.now() - start;
      if (next >= totalMs) {
        setElapsedMs(totalMs);
        window.clearInterval(id);
      } else {
        setElapsedMs(next);
      }
    }, 100);
    return () => window.clearInterval(id);
  }, [open, totalMs]);

  if (!open) return null;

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
            onClick={onCancel}
            aria-label="বিজ্ঞাপন বন্ধ করুন"
            title={done ? 'বন্ধ করুন' : 'মাঝে বন্ধ করলে কয়েন পাবেন না'}
          >
            <X size={16} />
          </button>
        </div>

        <div className="test-ad-stage">
          <div className="test-ad-icon">
            {done ? <CheckCircle2 size={42} /> : <Play size={38} fill="currentColor" />}
          </div>
          <h3>{done ? 'বিজ্ঞাপন দেখা সম্পন্ন!' : title}</h3>
          <p>
            {done
              ? 'এখন নিচের বাটনে ট্যাপ করে আপনার স্ক্র্যাচ কার্ড খুলুন।'
              : `সম্পূর্ণ শেষ হলে কয়েন আনলক হবে। মাঝে বন্ধ করলে কোনো কয়েন যোগ হবে না।`}
          </p>
          <div className="test-ad-countdown">
            {done ? 'সম্পন্ন ✓' : `বাকি সময়: ${new Intl.NumberFormat('bn-BD').format(remainingSec)} সেকেন্ড`}
          </div>
          <div className="progress progress-animated test-ad-bar">
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>

        <div className="test-ad-actions">
          {done ? (
            <button type="button" className="primary-btn full" onClick={onComplete}>
              <CheckCircle2 size={16} /> পুরস্কার আনলক করুন ও স্ক্র্যাচ করুন
            </button>
          ) : (
            <button type="button" className="table-btn danger" onClick={onCancel}>
              মাঝে বন্ধ করুন (কয়েন পাবেন না)
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
