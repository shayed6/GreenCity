import { useEffect, useRef, useState } from 'react';
import Hls from 'hls.js';
import { RefreshCw, SkipForward, Tv, Volume2 } from 'lucide-react';

interface Props {
  src: string;
  title: string;
  onNextChannel?: () => void;
}

export function HlsVideoPlayer({ src, title, onNextChannel }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [retrySeq, setRetrySeq] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video || !src) return;

    let hls: Hls | null = null;
    let cancelled = false;
    setStatus('loading');

    const handlePlaying = () => {
      if (!cancelled) setStatus('ready');
    };
    const handleCanPlay = () => {
      if (!cancelled) setStatus('ready');
    };
    const handleError = () => {
      if (!cancelled) setStatus('error');
    };

    video.addEventListener('playing', handlePlaying);
    video.addEventListener('canplay', handleCanPlay);
    video.addEventListener('error', handleError);

    if (Hls.isSupported()) {
      hls = new Hls({
        enableWorker: true,
        lowLatencyMode: true,
        backBufferLength: 30,
        manifestLoadingTimeOut: 12000,
        fragLoadingTimeOut: 12000,
      });
      hls.loadSource(src);
      hls.attachMedia(video);
      hls.on(Hls.Events.MANIFEST_PARSED, () => {
        if (cancelled) return;
        setStatus('ready');
        void video.play().catch(() => {
          // Autoplay might wait for user tap; controls remain available
        });
      });
      hls.on(Hls.Events.ERROR, (_ev, data) => {
        if (cancelled || !data.fatal) return;
        if (data.type === Hls.ErrorTypes.NETWORK_ERROR) {
          hls?.stopLoad();
          setStatus('error');
        } else if (data.type === Hls.ErrorTypes.MEDIA_ERROR) {
          hls?.recoverMediaError();
        } else {
          hls?.destroy();
          hls = null;
          setStatus('error');
        }
      });
    } else if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      void video.play().catch(() => {});
    } else {
      setStatus('error');
    }

    return () => {
      cancelled = true;
      video.removeEventListener('playing', handlePlaying);
      video.removeEventListener('canplay', handleCanPlay);
      video.removeEventListener('error', handleError);
      if (hls) {
        hls.destroy();
      } else {
        video.removeAttribute('src');
        video.load();
      }
    };
  }, [src, retrySeq]);

  return (
    <div className="tv-hls-wrap">
      <video
        ref={videoRef}
        className="tv-hls-video"
        controls
        playsInline
        autoPlay
        muted
        aria-label={`${title} — ফ্রি IPTV লাইভ`}
      />

      {status === 'loading' && (
        <div className="tv-player-empty tv-hls-overlay">
          <Tv size={30} />
          <p>{title} চালু হচ্ছে...</p>
          <small>
            <Volume2 size={12} style={{ verticalAlign: 'middle', marginRight: 4 }} />
            চালু হলে প্লেয়ার থেকে সাউন্ড অন করুন
          </small>
        </div>
      )}

      {status === 'error' && (
        <div className="tv-player-empty tv-hls-overlay">
          <Tv size={32} />
          <b>এই ফ্রি IPTV স্ট্রিমটি এখন লোড হচ্ছে না</b>
          <p>অঞ্চল-সীমা বা সাময়িক সমস্যার কারণে এটি বন্ধ থাকতে পারে। আবার চেষ্টা করুন বা পরের চ্যানেল চালান।</p>
          <div className="tv-hls-error-actions">
            <button type="button" className="tv-hls-retry-btn" onClick={() => setRetrySeq((s) => s + 1)}>
              <RefreshCw size={14} /> পুনরায় চেষ্টা করুন
            </button>
            {onNextChannel && (
              <button type="button" className="tv-hls-next-btn" onClick={onNextChannel}>
                <SkipForward size={14} /> পরের চ্যানেল
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
