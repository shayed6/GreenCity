import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Tv,
  Search,
  Heart,
  ExternalLink,
  ShieldCheck,
  Radio,
  Sparkles,
  X,
  Coins,
  Clock,
  ShieldAlert,
  RefreshCw,
} from 'lucide-react';
import { getFirebaseAuth } from '../lib/firebase';
import {
  claimTvWatchReward,
  ensureTvWatchSession,
  loadTvChannels,
  loadTvWatchSession,
  TvWatchRulesMissingError,
} from '../lib/firestore';
import type { AdGuardResult } from '../lib/adBlockGuard';
import { HlsVideoPlayer } from './HlsVideoPlayer';
import { TV_CATEGORIES } from '../data/tvCatalog';
import {
  TV_WATCH_DAILY_CLAIM_LIMIT,
  TV_WATCH_INTERVAL_SECONDS,
  type TvChannel,
  type TvWatchSession,
  type UserProfile,
} from '../types';

interface Props {
  user: UserProfile;
  notify: (s: string) => void;
  onRefreshMe: () => Promise<void>;
  onCoinEarn: (label?: string) => void;
  adGuard: AdGuardResult | null;
  adGuardChecking: boolean;
  onVerifyAdBlock: (silent?: boolean) => Promise<boolean>;
}

const ALL_TAB = 'সব';
const FAV_TAB = 'প্রিয়';
const bnInt = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(n);

function formatClockBn(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mm = String(Math.floor(safe / 60)).padStart(2, '0');
  const ss = String(safe % 60).padStart(2, '0');
  return `${mm}:${ss}`.replace(/\d/g, (d) => '০১২৩৪৫৬৭৮৯'[Number(d)]);
}

function isOfficialEmbed(url: string | null | undefined): url is string {
  return Boolean(url && url.startsWith('https://www.youtube.com/embed/'));
}

function isSafeHlsStream(url: string | null | undefined): url is string {
  return Boolean(url && url.startsWith('https://') && /\.m3u8($|\?)/i.test(url));
}

function isPlayableChannel(ch: TvChannel): boolean {
  return (isOfficialEmbed(ch.youtubeEmbedUrl) || isSafeHlsStream(ch.streamUrl))
    && ch.verified !== false
    && ch.isEnabled !== false;
}

function getFavStorageKey(userId: string) {
  return `gc_tv_favs_${userId || 'guest'}`;
}

function readFavorites(userId: string): string[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(getFavStorageKey(userId));
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

export function LiveTvPage({
  user,
  notify,
  onRefreshMe,
  onCoinEarn,
  adGuard,
  adGuardChecking,
  onVerifyAdBlock,
}: Props) {
  const userId = user.id;
  const [channels, setChannels] = useState<TvChannel[]>([]);
  const [loading, setLoading] = useState(true);
  const [activeId, setActiveId] = useState<string>('');
  const [category, setCategory] = useState<string>(ALL_TAB);
  const [queryText, setQueryText] = useState('');
  const [favorites, setFavorites] = useState<string[]>(() => readFavorites(userId));

  // Server-verified 20-minute watch reward state
  const [session, setSession] = useState<TvWatchSession | null>(null);
  const [sessionLoading, setSessionLoading] = useState(true);
  const [rulesMissing, setRulesMissing] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    setFavorites(readFavorites(userId));
  }, [userId]);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    void loadTvChannels()
      .then((list) => {
        if (!alive) return;
        const verifiedOnly = list.filter(isPlayableChannel);
        setChannels(verifiedOnly);
        setActiveId((prev) => {
          if (prev && verifiedOnly.some((c) => c.id === prev)) return prev;
          return verifiedOnly[0]?.id || '';
        });
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, []);

  // Load or auto-start server-time-verified watch session once per visit
  const initSession = useCallback(async (chId: string) => {
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser || !user.emailVerified || user.isBanned) {
      setSessionLoading(false);
      return;
    }
    setSessionLoading(true);
    try {
      const existing = await loadTvWatchSession(fbUser.uid);
      if (existing) {
        setSession(existing);
        setRulesMissing(false);
      } else {
        const created = await ensureTvWatchSession(fbUser, chId || 'tv_live');
        setSession(created);
        setRulesMissing(false);
      }
    } catch (err) {
      if (err instanceof TvWatchRulesMissingError) {
        setRulesMissing(true);
      }
    } finally {
      setSessionLoading(false);
    }
  }, [user.emailVerified, user.isBanned]);

  useEffect(() => {
    if (loading) return;
    if (channels.length === 0) {
      setSessionLoading(false);
      return;
    }
    void initSession(activeId || channels[0]?.id || 'tv_live');
  }, [loading, channels.length, initSession]); // eslint-disable-line react-hooks/exhaustive-deps

  // Lightweight local 1s tick only for countdown UI (zero Firestore reads/writes per tick)
  useEffect(() => {
    if (!session) return;
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => window.clearInterval(timer);
  }, [session]);

  const elapsedSec = session
    ? Math.max(0, Math.floor((nowMs - session.sessionStartedAtMs) / 1000))
    : 0;
  // Add a tiny 2s UI buffer so server request.time always passes the >= 1200s check on first click
  const canClaimNow = Boolean(
    session &&
    elapsedSec >= TV_WATCH_INTERVAL_SECONDS + 2 &&
    session.todayClaimedCount < TV_WATCH_DAILY_CLAIM_LIMIT &&
    !adGuard?.blocked &&
    user.emailVerified &&
    !user.isBanned
  );
  const progressPct = Math.min(100, Math.round((elapsedSec / TV_WATCH_INTERVAL_SECONDS) * 100));
  const remainingSec = Math.max(0, TV_WATCH_INTERVAL_SECONDS + 2 - elapsedSec);
  const cappedToday = Boolean(session && session.todayClaimedCount >= TV_WATCH_DAILY_CLAIM_LIMIT);

  const handleClaimReward = async () => {
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser || claiming) return;
    if (adGuard?.blocked) {
      notify('কয়েন সংগ্রহ করতে আগে অ্যাডব্লকার বন্ধ করুন।');
      return;
    }
    setClaiming(true);
    try {
      const ok = await onVerifyAdBlock(true);
      if (!ok) {
        notify('অ্যাডব্লকার চালু থাকায় কয়েন সংগ্রহ বন্ধ আছে।');
        return;
      }
      const res = await claimTvWatchReward(fbUser, activeChannel?.id || 'tv_live');
      setSession(res.session);
      setNowMs(Date.now());
      onCoinEarn('+১ কয়েন');
      notify('অভিনন্দন! ২০ মিনিট লাইভ টিভি দেখার জন্য ১ কয়েন যোগ হয়েছে।');
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'কয়েন সংগ্রহ করা যায়নি।');
    } finally {
      setClaiming(false);
    }
  };

  const handleStartManualSession = async () => {
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser) return;
    setSessionLoading(true);
    try {
      const next = await ensureTvWatchSession(fbUser, activeChannel?.id || 'tv_live');
      setSession(next);
      setRulesMissing(false);
      setNowMs(Date.now());
      notify('২০ মিনিটের লাইভ টিভি কাউন্টডাউন শুরু হয়েছে।');
    } catch (err) {
      if (err instanceof TvWatchRulesMissingError) {
        setRulesMissing(true);
      }
      notify(err instanceof Error ? err.message : 'সেশন শুরু করা যায়নি।');
    } finally {
      setSessionLoading(false);
    }
  };

  const toggleFavorite = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        window.localStorage.setItem(getFavStorageKey(userId), JSON.stringify(next));
      } catch {
        // ignore storage quota errors
      }
      return next;
    });
  };

  const activeChannel = useMemo(
    () => channels.find((c) => c.id === activeId) || channels[0] || null,
    [channels, activeId]
  );

  const filteredChannels = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    return channels.filter((ch) => {
      if (category === FAV_TAB && !favorites.includes(ch.id)) return false;
      if (category !== ALL_TAB && category !== FAV_TAB && ch.category !== category) return false;
      if (!q) return true;
      return ch.title.toLowerCase().includes(q) || ch.category.toLowerCase().includes(q);
    });
  }, [channels, category, favorites, queryText]);

  const categoryCounts = useMemo(() => {
    const map: Record<string, number> = {
      [ALL_TAB]: channels.length,
      [FAV_TAB]: channels.filter((c) => favorites.includes(c.id)).length,
    };
    for (const cat of TV_CATEGORIES) {
      map[cat] = channels.filter((c) => c.category === cat).length;
    }
    return map;
  }, [channels, favorites]);

  const handleSelectChannel = (id: string) => {
    setActiveId(id);
    if (typeof window !== 'undefined' && window.innerWidth < 768) {
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  };

  const externalLiveUrl = activeChannel?.channelId
    ? `https://www.youtube.com/channel/${activeChannel.channelId}/live`
    : null;

  const isActiveFav = activeChannel ? favorites.includes(activeChannel.id) : false;

  const playNextChannel = () => {
    const pool = filteredChannels.length > 0 ? filteredChannels : channels;
    if (pool.length === 0) return;
    const idx = pool.findIndex((c) => c.id === activeChannel?.id);
    const next = pool[(idx + 1) % pool.length];
    if (next) handleSelectChannel(next.id);
  };

  const isActiveHls = Boolean(activeChannel && isSafeHlsStream(activeChannel.streamUrl) && (activeChannel.streamType === 'hls' || !isOfficialEmbed(activeChannel.youtubeEmbedUrl)));

  return (
    <div className="tv-page">
      <div className="page-head tv-head">
        <div>
          <span className="eyebrow">ফ্রি IPTV ও অফিসিয়াল লাইভ স্ট্রিম</span>
          <h2>GreenCity লাইভ টিভি</h2>
          <p>খেলা, মুভি, নিউজ ও লাইভ টিভি — প্রতি ২০ মিনিটে ১ কয়েন</p>
        </div>
        <div className="tv-verified-note">
          <ShieldCheck size={16} />
          <span>{bnInt(channels.length)}টি যাচাইকৃত চ্যানেল</span>
        </div>
      </div>

      <div className="tv-player-card">
        <div className="tv-player-frame">
          {loading ? (
            <div className="tv-player-empty">
              <Tv size={32} />
              <p>যাচাইকৃত চ্যানেল তালিকা লোড হচ্ছে...</p>
            </div>
          ) : activeChannel && isActiveHls && isSafeHlsStream(activeChannel.streamUrl) ? (
            <HlsVideoPlayer
              key={activeChannel.id}
              src={activeChannel.streamUrl}
              title={activeChannel.title}
              onNextChannel={channels.length > 1 ? playNextChannel : undefined}
            />
          ) : activeChannel && isOfficialEmbed(activeChannel.youtubeEmbedUrl) ? (
            <iframe
              key={activeChannel.id}
              className="tv-iframe"
              src={activeChannel.youtubeEmbedUrl}
              title={`${activeChannel.title} — অফিসিয়াল YouTube লাইভ`}
              allow="autoplay; encrypted-media; picture-in-picture; fullscreen"
              allowFullScreen
              referrerPolicy="strict-origin-when-cross-origin"
              loading="lazy"
            />
          ) : (
            <div className="tv-player-empty">
              <Tv size={34} />
              <b>কোনো যাচাইকৃত লাইভ চ্যানেল চালু নেই</b>
              <p>অ্যাডমিন প্যানেল থেকে অফিসিয়াল YouTube বা ফ্রি .m3u8 IPTV লিংক যোগ করুন।</p>
            </div>
          )}
        </div>

        {activeChannel && (
          <div className="tv-now-bar">
            <div className="tv-now-info">
              <span className="tv-now-emoji" aria-hidden="true">{activeChannel.emoji}</span>
              <div>
                <div className="tv-now-title-row">
                  <h3>{activeChannel.title}</h3>
                  <span className="tv-live-badge">
                    <Radio size={12} /> লাইভ
                  </span>
                  <span className={`tv-type-badge ${isActiveHls ? 'hls' : 'yt'}`}>
                    {isActiveHls ? 'ফ্রি IPTV' : 'YouTube'}
                  </span>
                </div>
                <small>
                  {activeChannel.category} · {isActiveHls ? 'ফ্রি HLS লাইভ স্ট্রিম' : 'অফিসিয়াল YouTube এম্বেড'} · ২০ মিনিটে ১ কয়েন
                </small>
              </div>
            </div>
            <div className="tv-now-actions">
              <button
                type="button"
                className={`tv-fav-btn ${isActiveFav ? 'active' : ''}`}
                onClick={() => toggleFavorite(activeChannel.id)}
                aria-label={isActiveFav ? 'প্রিয় থেকে সরান' : 'প্রিয় তালিকায় যোগ করুন'}
              >
                <Heart size={16} fill={isActiveFav ? 'currentColor' : 'none'} />
                <span>{isActiveFav ? 'প্রিয়তে আছে' : 'প্রিয় করুন'}</span>
              </button>
              {externalLiveUrl && (
                <a
                  className="tv-ext-link"
                  href={externalLiveUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                >
                  <ExternalLink size={15} />
                  <span>YouTube-এ দেখুন</span>
                </a>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Server-time verified 20-minute watch reward tracker — sits cleanly BELOW player */}
      <section className="tv-reward-card" aria-label="লাইভ টিভি পুরস্কার কাউন্টার">
        <div className="tv-reward-top">
          <div className="tv-reward-title">
            <span className="tv-reward-orb"><Coins size={20} /></span>
            <div>
              <strong>২০ মিনিট দেখলে ১ কয়েন</strong>
              <small>
                {session
                  ? `আজ সংগ্রহ: ${bnInt(session.todayClaimedCount)} / ${bnInt(TV_WATCH_DAILY_CLAIM_LIMIT)} কয়েন · মোট: ${bnInt(session.claimedCount)} কয়েন`
                  : 'চ্যানেল পরিবর্তন করলেও আপনার ২০ মিনিটের সময় চালু থাকবে'}
              </small>
            </div>
          </div>
          <div className="tv-reward-clock">
            <Clock size={15} />
            <span>
              {cappedToday
                ? 'আজকের সীমা পূর্ণ'
                : session
                  ? `${formatClockBn(Math.min(TV_WATCH_INTERVAL_SECONDS, elapsedSec))} / ২০:০০`
                  : '০০:০০ / ২০:০০'}
            </span>
          </div>
        </div>

        <div className="tv-reward-bar" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
          <i style={{ width: `${progressPct}%` }} />
        </div>

        {rulesMissing && (
          <div className="tv-reward-warn">
            <ShieldAlert size={16} />
            <span>
              লাইভ টিভি কয়েন টাইমার চালু করতে Firebase Console (greencity-b0670) → Firestore Database → Rules-এ আপডেট করা firestore.rules ফাইলটি Publish করুন। টিভি দেখা চালু থাকবে।
            </span>
            <button type="button" className="table-btn" onClick={() => void initSession(activeChannel?.id || 'tv_live')} disabled={sessionLoading}>
              <RefreshCw size={13} /> আবার চেষ্টা করুন
            </button>
          </div>
        )}

        {adGuard?.blocked && (
          <div className="tv-reward-warn">
            <ShieldAlert size={16} />
            <span>অ্যাডব্লকার চালু আছে। কয়েন সংগ্রহ করতে অ্যাডব্লকার বন্ধ করুন।</span>
            <button type="button" className="table-btn" onClick={() => void onVerifyAdBlock(false)} disabled={adGuardChecking}>
              <RefreshCw size={13} /> আবার চেক করুন
            </button>
          </div>
        )}

        <div className="tv-reward-footer">
          <small>
            {!user.emailVerified
              ? 'কয়েন সংগ্রহ করতে আগে ইমেইল ভেরিফাই করুন।'
              : cappedToday
                ? 'আগামীকাল আবার লাইভ টিভি দেখে কয়েন সংগ্রহ করতে পারবেন।'
                : canClaimNow
                  ? '২০ মিনিট পূর্ণ হয়েছে! এখন ১ কয়েন সংগ্রহ করুন।'
                  : session
                    ? `১ কয়েন পেতে আরও ${formatClockBn(remainingSec)} বাকি`
                    : 'কাউন্টডাউন চালু করতে নিচের বাটনে চাপুন।'}
          </small>

          {!session && user.emailVerified && !user.isBanned ? (
            <button
              type="button"
              className="tv-claim-btn"
              onClick={() => void (rulesMissing ? initSession(activeChannel?.id || 'tv_live') : handleStartManualSession())}
              disabled={sessionLoading || channels.length === 0}
            >
              <Clock size={15} /> {sessionLoading ? 'লোড হচ্ছে...' : rulesMissing ? 'আবার চেষ্টা করুন' : 'টাইমার শুরু করুন'}
            </button>
          ) : (
            <button
              type="button"
              className={`tv-claim-btn ${canClaimNow ? 'ready' : ''}`}
              onClick={() => void handleClaimReward()}
              disabled={!canClaimNow || claiming}
            >
              <Coins size={15} />
              {claiming
                ? 'সংগ্রহ হচ্ছে...'
                : canClaimNow
                  ? '১ কয়েন সংগ্রহ করুন'
                  : cappedToday
                    ? 'সীমা পূর্ণ'
                    : `${formatClockBn(remainingSec)} বাকি`}
            </button>
          )}
        </div>
      </section>

      {/* Banner ad sits cleanly BELOW the player and reward bar — never overlaps video */}
      <aside className="tv-banner-ad" aria-label="বিজ্ঞাপন স্থান">
        <div className="tv-banner-ad-inner">
          <div className="tv-banner-ad-copy">
            <span className="tv-ad-label">
              <Sparkles size={12} /> স্পনসরড ব্যানার
            </span>
            <strong>বিজ্ঞাপন স্থান — প্লেয়ারের নিচে নিরাপদ দূরত্বে</strong>
            <small>GreenCity-র ৫০% আয় ইউজারদের, ৩০% বৃক্ষরোপণে ও ২০% রক্ষণাবেক্ষণে ব্যয় হয়।</small>
          </div>
          <div className="tv-banner-ad-slot">728 × 90 ব্যানার</div>
        </div>
      </aside>

      <div className="tv-controls">
        <div className="tv-search-box">
          <Search size={17} />
          <input
            type="search"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="চ্যানেলের নাম বা ক্যাটাগরি খুঁজুন..."
            aria-label="চ্যানেল খুঁজুন"
          />
          {queryText && (
            <button
              type="button"
              className="tv-search-clear"
              onClick={() => setQueryText('')}
              aria-label="সার্চ মুছুন"
            >
              <X size={15} />
            </button>
          )}
        </div>

        <div className="tv-tabs" role="tablist" aria-label="চ্যানেল ক্যাটাগরি">
          {[ALL_TAB, FAV_TAB, ...TV_CATEGORIES].map((cat) => (
            <button
              key={cat}
              type="button"
              role="tab"
              aria-selected={category === cat}
              className={`tv-tab ${category === cat ? 'active' : ''}`}
              onClick={() => setCategory(cat)}
            >
              <span>{cat}</span>
              <small>{bnInt(categoryCounts[cat] || 0)}</small>
            </button>
          ))}
        </div>
      </div>

      {filteredChannels.length === 0 ? (
        <div className="tv-list-empty">
          <Tv size={28} />
          <p>
            {category === FAV_TAB
              ? 'এখনো কোনো চ্যানেল প্রিয় তালিকায় যোগ করা হয়নি।'
              : 'এই ক্যাটাগরি বা সার্চে কোনো যাচাইকৃত চ্যানেল পাওয়া যায়নি।'}
          </p>
        </div>
      ) : (
        <div className="tv-grid">
          {filteredChannels.map((ch) => {
            const isActive = activeChannel?.id === ch.id;
            const isFav = favorites.includes(ch.id);
            return (
              <div
                key={ch.id}
                className={`tv-channel-card ${isActive ? 'active' : ''}`}
              >
                <button
                  type="button"
                  className="tv-channel-main"
                  onClick={() => handleSelectChannel(ch.id)}
                >
                  <div className="tv-channel-top">
                    <span className="tv-channel-emoji" aria-hidden="true">{ch.emoji}</span>
                    {isActive && <span className="tv-playing-tag">চলছে</span>}
                  </div>
                  <strong>{ch.title}</strong>
                  <small>
                    {ch.category} · {isSafeHlsStream(ch.streamUrl) && (ch.streamType === 'hls' || !isOfficialEmbed(ch.youtubeEmbedUrl)) ? 'IPTV' : 'YouTube'}
                  </small>
                </button>
                <button
                  type="button"
                  className={`tv-card-fav ${isFav ? 'active' : ''}`}
                  onClick={() => toggleFavorite(ch.id)}
                  aria-label={isFav ? `${ch.title} প্রিয় থেকে সরান` : `${ch.title} প্রিয় করুন`}
                >
                  <Heart size={15} fill={isFav ? 'currentColor' : 'none'} />
                </button>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
