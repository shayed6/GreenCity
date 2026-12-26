import { useCallback, useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {
  Footprints, Play, Square, ShieldAlert, Coins, Award,
  Navigation, AlertTriangle, CheckCircle2, Lock, Gauge, Route
} from 'lucide-react';
import { getFirebaseAuth } from '../lib/firebase';
import {
  bdDayNow,
  claimWalkingMilestone,
  loadWalkingData,
  syncWalkingSteps,
} from '../lib/firestore';
import {
  distanceToEstimatedSteps,
  eligibleMilestonesFor,
  evaluateGpsSample,
  type GpsPoint,
} from '../lib/walkingMath';
import {
  WALKING_DAILY_STEP_LIMIT,
  WALKING_MAX_SPEED_KMH,
  WALKING_MILESTONE_STEPS,
  WALKING_STEP_METERS,
  type UserProfile,
  type WalkingDailyRecord,
  type WalkingProfile,
} from '../types';

const bnInt = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(n);
const bnNum = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(n);

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
}

interface NavigatorWithWakeLock {
  wakeLock?: {
    request: (type: 'screen') => Promise<WakeLockSentinelLike>;
  };
}

interface WalkinghubProps {
  user: UserProfile;
  notify: (msg: string) => void;
  onRefreshMe: () => Promise<void>;
  onCoinEarn: (label?: string) => void;
}

const DEFAULT_CENTER: [number, number] = [23.8103, 90.4125]; // Dhaka fallback center before GPS lock

export function Walkinghub({ user, notify, onRefreshMe, onCoinEarn }: WalkinghubProps) {
  const [profile, setProfile] = useState<WalkingProfile | null>(null);
  const [dailyHistory, setDailyHistory] = useState<WalkingDailyRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [isTracking, setIsTracking] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [claiming, setClaiming] = useState(false);

  // Live session UI counters (route coords live ONLY in Leaflet/memory, never saved)
  const [sessionDistMeters, setSessionDistMeters] = useState(0);
  const [sessionSpeedKmh, setSessionSpeedKmh] = useState(0);
  const [gpsAccuracy, setGpsAccuracy] = useState<number | null>(null);
  const [gpsStatus, setGpsStatus] = useState<'idle' | 'requesting' | 'active' | 'weak' | 'denied' | 'error'>('idle');
  const [gpsMessage, setGpsMessage] = useState('');
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [sessionFlags, setSessionFlags] = useState({ weak: 0, fast: 0, jump: 0 });
  const [unsyncedStepsView, setUnsyncedStepsView] = useState(0);

  // Refs for stable callbacks inside watchPosition / intervals
  const mapElRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const markerRef = useRef<L.CircleMarker | null>(null);
  const accuracyCircleRef = useRef<L.Circle | null>(null);
  const polylineRef = useRef<L.Polyline | null>(null);
  const watchIdRef = useRef<number | null>(null);
  const wakeLockRef = useRef<WakeLockSentinelLike | null>(null);
  const lastAcceptedRef = useRef<GpsPoint | null>(null);
  const trackingRef = useRef(false);

  // Memory-only accumulators since last Firestore sync
  const pendingDistRef = useRef(0);
  const syncedDistRef = useRef(0);
  const pendingStepsRemainderDistRef = useRef(0);
  const unsyncedStepsRef = useRef(0);
  const unsyncedFlagsRef = useRef(0);
  const peakSpeedRef = useRef(0);
  const syncTimerRef = useRef<number | null>(null);
  const syncInFlightRef = useRef(false);

  const todayBdDay = bdDayNow();
  const baseTodaySteps = profile && profile.todayBdDay === todayBdDay ? profile.todaySteps : 0;
  const displayTodaySteps = Math.min(WALKING_DAILY_STEP_LIMIT, baseTodaySteps + unsyncedStepsView);
  const displayTotalSteps = (profile?.totalSteps || 0) + Math.max(0, displayTodaySteps - baseTodaySteps);
  const claimedMilestones = profile?.claimedMilestones || 0;
  const eligibleMilestones = eligibleMilestonesFor(displayTotalSteps);
  const claimableCount = Math.max(0, eligibleMilestones - claimedMilestones);
  const nextMilestoneTarget = (claimedMilestones + 1) * WALKING_MILESTONE_STEPS;
  const milestoneCycleStart = claimedMilestones * WALKING_MILESTONE_STEPS;
  const milestonePct = Math.min(
    100,
    Math.max(0, Math.round(((displayTotalSteps - milestoneCycleStart) / WALKING_MILESTONE_STEPS) * 100))
  );
  const dailyPct = Math.min(100, Math.round((displayTodaySteps / WALKING_DAILY_STEP_LIMIT) * 100));
  const dailyLimitReached = baseTodaySteps + unsyncedStepsView >= WALKING_DAILY_STEP_LIMIT;
  const isBlocked = Boolean(profile?.isBlocked || user.isBanned);

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const res = await loadWalkingData(user.id);
      setProfile(res.profile);
      setDailyHistory(res.dailyHistory);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'Walkinghub তথ্য লোড করা যায়নি।');
    } finally {
      setLoading(false);
    }
  }, [user.id, notify]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Initialize Leaflet + OpenStreetMap map once
  useEffect(() => {
    if (!mapElRef.current || mapRef.current) return;
    const map = L.map(mapElRef.current, {
      center: DEFAULT_CENTER,
      zoom: 14,
      zoomControl: true,
      attributionControl: true,
    });
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; OpenStreetMap',
    }).addTo(map);
    const polyline = L.polyline([], {
      color: '#0e8a55',
      weight: 5,
      opacity: 0.88,
      lineJoin: 'round',
      lineCap: 'round',
    }).addTo(map);
    mapRef.current = map;
    polylineRef.current = polyline;
    window.setTimeout(() => map.invalidateSize(), 120);

    return () => {
      map.remove();
      mapRef.current = null;
      markerRef.current = null;
      accuracyCircleRef.current = null;
      polylineRef.current = null;
    };
  }, []);

  const releaseWakeLock = useCallback(async () => {
    try {
      if (wakeLockRef.current && !wakeLockRef.current.released) {
        await wakeLockRef.current.release();
      }
    } catch {
      // Ignore Wake Lock release errors
    } finally {
      wakeLockRef.current = null;
      setWakeLockActive(false);
    }
  }, []);

  const requestWakeLock = useCallback(async () => {
    const nav = navigator as unknown as NavigatorWithWakeLock;
    if (!nav.wakeLock || typeof nav.wakeLock.request !== 'function') {
      setWakeLockActive(false);
      return;
    }
    try {
      const sentinel = await nav.wakeLock.request('screen');
      wakeLockRef.current = sentinel;
      setWakeLockActive(true);
    } catch {
      setWakeLockActive(false);
    }
  }, []);

  // Re-acquire Wake Lock if tab returns visible while tracking
  useEffect(() => {
    const onVis = () => {
      if (document.visibilityState === 'visible' && trackingRef.current) {
        void requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [requestWakeLock]);

  const flushSync = useCallback(async (force = false) => {
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser || syncInFlightRef.current) return;
    const stepsToSend = unsyncedStepsRef.current;
    const flagsToSend = unsyncedFlagsRef.current;
    const peakSpeed = peakSpeedRef.current;
    if (!force && stepsToSend < 120 && flagsToSend === 0) return;
    if (stepsToSend === 0 && flagsToSend === 0) return;

    syncInFlightRef.current = true;
    setSyncing(true);
    const distToSend = Math.round(pendingStepsRemainderDistRef.current);
    try {
      const updated = await syncWalkingSteps(fbUser, {
        deltaSteps: stepsToSend,
        deltaDistanceMeters: distToSend,
        deltaFlaggedCount: flagsToSend,
        peakSpeedKmh: peakSpeed,
      });
      unsyncedStepsRef.current = 0;
      unsyncedFlagsRef.current = 0;
      pendingStepsRemainderDistRef.current = 0;
      setUnsyncedStepsView(0);
      setProfile(updated);
      setDailyHistory((prev) => {
        const idx = prev.findIndex((d) => d.bdDay === updated.todayBdDay);
        const row: WalkingDailyRecord = {
          id: String(updated.todayBdDay),
          bdDay: updated.todayBdDay,
          dateStr: new Date(updated.todayBdDay * 86400 * 1000).toISOString().slice(0, 10),
          steps: updated.todaySteps,
          distanceMeters: updated.todayDistanceMeters,
          flaggedCount: updated.todayFlaggedCount,
          maxSpeedKmh: updated.maxSpeedKmh,
          updatedAt: updated.updatedAt,
        };
        if (idx >= 0) {
          const copy = [...prev];
          copy[idx] = row;
          return copy;
        }
        return [row, ...prev].slice(0, 14);
      });
    } catch (e) {
      notify(e instanceof Error ? e.message : 'স্টেপ সংরক্ষণ করা যায়নি।');
    } finally {
      syncInFlightRef.current = false;
      setSyncing(false);
    }
  }, [notify]);

  const stopTracking = useCallback(async (saveNow = true) => {
    trackingRef.current = false;
    setIsTracking(false);
    if (watchIdRef.current !== null && navigator.geolocation) {
      navigator.geolocation.clearWatch(watchIdRef.current);
      watchIdRef.current = null;
    }
    if (syncTimerRef.current !== null) {
      window.clearInterval(syncTimerRef.current);
      syncTimerRef.current = null;
    }
    await releaseWakeLock();
    setGpsStatus('idle');
    setSessionSpeedKmh(0);
    if (saveNow) {
      await flushSync(true);
    }
  }, [flushSync, releaseWakeLock]);

  useEffect(() => {
    return () => {
      trackingRef.current = false;
      if (watchIdRef.current !== null && navigator.geolocation) {
        navigator.geolocation.clearWatch(watchIdRef.current);
      }
      if (syncTimerRef.current !== null) {
        window.clearInterval(syncTimerRef.current);
      }
      void releaseWakeLock();
    };
  }, [releaseWakeLock]);

  const handleStart = async () => {
    if (!user.emailVerified) {
      notify('হাঁটার স্টেপ সংরক্ষণ করতে আগে ইমেইল ভেরিফাই করুন।');
      return;
    }
    if (isBlocked) {
      notify('আপনার Walkinghub অ্যাকাউন্টটি ব্লক করা আছে।');
      return;
    }
    if (dailyLimitReached) {
      notify('আজকের সর্বোচ্চ ১৫,০০০ স্টেপ পূর্ণ হয়েছে! কাল আবার হাঁটুন।');
      return;
    }
    if (!navigator.geolocation) {
      setGpsStatus('error');
      setGpsMessage('আপনার ব্রাউজার GPS লোকেশন সমর্থন করে না।');
      notify('আপনার ব্রাউজার GPS লোকেশন সমর্থন করে না।');
      return;
    }

    lastAcceptedRef.current = null;
    pendingDistRef.current = 0;
    syncedDistRef.current = 0;
    pendingStepsRemainderDistRef.current = 0;
    unsyncedStepsRef.current = 0;
    unsyncedFlagsRef.current = 0;
    peakSpeedRef.current = 0;
    setSessionDistMeters(0);
    setUnsyncedStepsView(0);
    setSessionSpeedKmh(0);
    setSessionFlags({ weak: 0, fast: 0, jump: 0 });
    setGpsStatus('requesting');
    setGpsMessage('লোকেশন অনুমতি নেওয়া হচ্ছে...');
    if (polylineRef.current) polylineRef.current.setLatLngs([]);

    trackingRef.current = true;
    setIsTracking(true);
    await requestWakeLock();

    watchIdRef.current = navigator.geolocation.watchPosition(
      (pos) => {
        if (!trackingRef.current) return;
        const point: GpsPoint = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
          timestamp: pos.timestamp || Date.now(),
          speedMs: typeof pos.coords.speed === 'number' ? pos.coords.speed : null,
        };
        setGpsAccuracy(Math.round(pos.coords.accuracy));

        // Update map viewport & accuracy indicator even if sample is weak
        const map = mapRef.current;
        if (map && Number.isFinite(point.lat) && Number.isFinite(point.lng)) {
          const latlng: [number, number] = [point.lat, point.lng];
          if (!markerRef.current) {
            markerRef.current = L.circleMarker(latlng, {
              radius: 9,
              fillColor: '#10b981',
              fillOpacity: 1,
              color: '#ffffff',
              weight: 3,
            }).addTo(map);
            map.setView(latlng, 16);
          } else {
            markerRef.current.setLatLng(latlng);
            map.panTo(latlng, { animate: true, duration: 0.4 });
          }
          if (!accuracyCircleRef.current) {
            accuracyCircleRef.current = L.circle(latlng, {
              radius: Math.min(pos.coords.accuracy, 200),
              color: '#10b981',
              weight: 1,
              fillColor: '#34d399',
              fillOpacity: 0.14,
            }).addTo(map);
          } else {
            accuracyCircleRef.current.setLatLng(latlng);
            accuracyCircleRef.current.setRadius(Math.min(pos.coords.accuracy, 200));
          }
        }

        const evalRes = evaluateGpsSample(lastAcceptedRef.current, point);
        if (!evalRes.accepted) {
          if (evalRes.reason === 'weak_gps') {
            setGpsStatus('weak');
            setGpsMessage(`দুর্বল GPS সিগন্যাল (±${Math.round(point.accuracy)}মি) — এই পয়েন্ট গণনা করা হয়নি।`);
            setSessionFlags((f) => ({ ...f, weak: f.weak + 1 }));
          } else if (evalRes.reason === 'too_fast') {
            setGpsStatus('active');
            setSessionSpeedKmh(Math.round(evalRes.speedKmh * 10) / 10);
            setGpsMessage(`ঘণ্টায় ${bnNum(evalRes.speedKmh)} কিমি — ৮ কিমি/ঘণ্টার বেশি গতি গণনা করা হয়নি।`);
            setSessionFlags((f) => ({ ...f, fast: f.fast + 1 }));
            unsyncedFlagsRef.current += 1;
            if (evalRes.speedKmh > peakSpeedRef.current) peakSpeedRef.current = evalRes.speedKmh;
          } else if (evalRes.reason === 'jump') {
            setGpsStatus('active');
            setGpsMessage(`হঠাৎ GPS লাফ (${Math.round(evalRes.distanceMeters)}মি) বাদ দেওয়া হয়েছে।`);
            setSessionFlags((f) => ({ ...f, jump: f.jump + 1 }));
            unsyncedFlagsRef.current += 1;
            if (evalRes.speedKmh > peakSpeedRef.current) peakSpeedRef.current = evalRes.speedKmh;
          }
          return;
        }

        setGpsStatus('active');
        setGpsMessage('GPS সংযুক্ত — শুধু দিনের মোট স্টেপ সংরক্ষিত হবে।');
        setSessionSpeedKmh(Math.round(evalRes.speedKmh * 10) / 10);
        if (evalRes.speedKmh > peakSpeedRef.current) peakSpeedRef.current = evalRes.speedKmh;
        lastAcceptedRef.current = point;

        if (polylineRef.current) {
          polylineRef.current.addLatLng([point.lat, point.lng]);
        }

        if (evalRes.distanceMeters > 0) {
          pendingDistRef.current += evalRes.distanceMeters;
          setSessionDistMeters(pendingDistRef.current);

          const totalStepsThisSession = distanceToEstimatedSteps(pendingDistRef.current);
          const alreadySyncedThisSession = distanceToEstimatedSteps(syncedDistRef.current);
          const newlyAddedSteps = Math.max(0, totalStepsThisSession - alreadySyncedThisSession);
          if (newlyAddedSteps > 0) {
            syncedDistRef.current = pendingDistRef.current;
            pendingStepsRemainderDistRef.current += evalRes.distanceMeters;
            unsyncedStepsRef.current += newlyAddedSteps;
            setUnsyncedStepsView(unsyncedStepsRef.current);

            if (baseTodaySteps + unsyncedStepsRef.current >= WALKING_DAILY_STEP_LIMIT) {
              notify('আজকের সর্বোচ্চ ১৫,০০০ স্টেপ পূর্ণ হয়েছে! সংরক্ষণ করা হচ্ছে।');
              void stopTracking(true);
            } else if (unsyncedStepsRef.current >= 120) {
              void flushSync(false);
            }
          } else {
            pendingStepsRemainderDistRef.current += evalRes.distanceMeters;
          }
        }
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          setGpsStatus('denied');
          setGpsMessage('লোকেশন অনুমতি দেওয়া হয়নি। ব্রাউজার সেটিংস থেকে Location চালু করুন।');
          notify('GPS লোকেশন অনুমতি পাওয়া যায়নি।');
          void stopTracking(false);
        } else {
          setGpsStatus('weak');
          setGpsMessage('GPS সিগন্যাল খুঁজছে — খোলা জায়গায় যান।');
        }
      },
      {
        enableHighAccuracy: true,
        maximumAge: 2000,
        timeout: 15000,
      }
    );

    syncTimerRef.current = window.setInterval(() => {
      if (trackingRef.current && (unsyncedStepsRef.current > 0 || unsyncedFlagsRef.current > 0)) {
        void flushSync(true);
      }
    }, 45000);
  };

  const handleClaimMilestone = async () => {
    const fbUser = getFirebaseAuth()?.currentUser;
    if (!fbUser || claiming || claimableCount <= 0) return;
    setClaiming(true);
    try {
      // Save any pending session steps first so Firestore matches UI
      if (unsyncedStepsRef.current > 0) {
        await flushSync(true);
      }
      const res = await claimWalkingMilestone(fbUser);
      onCoinEarn(`+${bnInt(res.reward)} কয়েন`);
      notify(`অভিনন্দন! মাইলস্টোন #${bnInt(res.milestone)} থেকে +${bnInt(res.reward)} কয়েন পেয়েছেন!`);
      await Promise.all([loadData(), onRefreshMe()]);
    } catch (e) {
      notify(e instanceof Error ? e.message : 'মাইলস্টোন পুরস্কার দাবি করা যায়নি।');
    } finally {
      setClaiming(false);
    }
  };

  return (
    <div className="walk-page">
      <div className="page-head">
        <div>
          <span className="eyebrow">স্বাস্থ্য ও সবুজ চলাচল</span>
          <h2>Walkinghub</h2>
          <p>হাঁটুন, সুস্থ থাকুন আর স্টেপ জমিয়ে কয়েন অর্জন করুন। পথের লোকেশন কখনো সেভ করা হয় না।</p>
        </div>
        <button
          type="button"
          className="walk-privacy-pill"
          onClick={() => notify('আপনার GPS পথ শুধু চলাকালীন মেমোরিতে দেখানো হয়; ডাটাবেসে শুধু দিনের মোট স্টেপ সংরক্ষিত হয়।')}
        >
          <Lock size={14} /> প্রাইভেসি সুরক্ষিত
        </button>
      </div>

      {isBlocked && (
        <div className="walk-alert danger">
          <ShieldAlert size={20} />
          <div>
            <b>Walkinghub ব্লক করা হয়েছে</b>
            <p>অস্বাভাবিক কার্যকলাপ বা অ্যাকাউন্ট নিষেধাজ্ঞার কারণে বর্তমানে স্টেপ ও কয়েন আয় বন্ধ রয়েছে।</p>
          </div>
        </div>
      )}

      {/* Hero Stats */}
      <div className="walk-stats-grid">
        <div className="walk-stat-hero">
          <div className="walk-stat-top">
            <span><Footprints size={17} /> আজকের স্টেপ</span>
            <em className="approx-tag">আনুমানিক</em>
          </div>
          <strong>{bnInt(displayTodaySteps)} <small>/ {bnInt(WALKING_DAILY_STEP_LIMIT)}</small></strong>
          <div className="walk-progress"><i style={{ width: `${dailyPct}%` }} /></div>
          <p className="walk-formula">
            স্টেপ = দূরত্ব ÷ {bnNum(WALKING_STEP_METERS)} মিটার (আনুমানিক) · সর্বোচ্চ গতি {bnInt(WALKING_MAX_SPEED_KMH)} কিমি/ঘণ্টা
          </p>
        </div>

        <div className="walk-stat-card gold">
          <div className="walk-stat-top">
            <span><Award size={17} /> ৫০,০০০ স্টেপে ৫০ কয়েন</span>
            <Coins size={18} className="gold-ico" />
          </div>
          <strong>{bnInt(displayTotalSteps)} <small>মোট স্টেপ</small></strong>
          <div className="walk-progress gold"><i style={{ width: `${milestonePct}%` }} /></div>
          <div className="walk-milestone-row">
            <small>
              পরবর্তী লক্ষ্য: {bnInt(nextMilestoneTarget)} স্টেপ · দাবি সম্পন্ন: {bnInt(claimedMilestones)} বার
            </small>
            {claimableCount > 0 && (
              <button
                type="button"
                className="btn-gold walk-claim-btn"
                disabled={claiming || isBlocked}
                onClick={() => void handleClaimMilestone()}
              >
                {claiming ? 'যোগ হচ্ছে...' : '৫০ কয়েন নিন'}
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live Map Card */}
      <div className="panel walk-map-panel">
        <div className="walk-map-head">
          <div>
            <h3><Navigation size={17} /> লাইভ GPS ম্যাপ</h3>
            <small>
              {isTracking
                ? gpsMessage || 'ট্র্যাকিং চলছে...'
                : 'হাঁটা শুরু করলে OpenStreetMap-এ আপনার বর্তমান অবস্থান ও লাইভ পথ দেখা যাবে (সেভ হবে না)।'}
            </small>
          </div>
          <div className="walk-badges">
            {wakeLockActive && isTracking && (
              <span className="walk-chip ok">স্ক্রিন চালু</span>
            )}
            {gpsAccuracy !== null && (
              <span className={`walk-chip ${gpsAccuracy <= 30 ? 'ok' : 'warn'}`}>
                ±{bnInt(gpsAccuracy)} মিটার
              </span>
            )}
          </div>
        </div>

        <div className="walk-map-frame">
          <div ref={mapElRef} className="walk-leaflet-map" />
          {!isTracking && gpsStatus === 'denied' && (
            <div className="walk-map-overlay">
              <AlertTriangle size={22} />
              <p>লোকেশন অনুমতি বন্ধ আছে। ব্রাউজার সেটিংস থেকে চালু করে আবার চেষ্টা করুন।</p>
            </div>
          )}
        </div>

        <div className="walk-live-metrics">
          <div>
            <small><Route size={13} /> এই সেশনের দূরত্ব</small>
            <b>{bnNum(sessionDistMeters / 1000)} কিমি</b>
          </div>
          <div>
            <small><Footprints size={13} /> আনুমানিক সেশন স্টেপ</small>
            <b>{bnInt(distanceToEstimatedSteps(sessionDistMeters))}</b>
          </div>
          <div>
            <small><Gauge size={13} /> বর্তমান গতি</small>
            <b>{bnNum(sessionSpeedKmh)} কিমি/ঘণ্টা</b>
          </div>
        </div>

        {(sessionFlags.weak > 0 || sessionFlags.fast > 0 || sessionFlags.jump > 0) && (
          <div className="walk-filter-note">
            <AlertTriangle size={14} />
            <span>
              বাদ দেওয়া পয়েন্ট: দুর্বল GPS ({bnInt(sessionFlags.weak)}) · দ্রুত গতি &gt;৮ কিমি/ঘণ্টা ({bnInt(sessionFlags.fast)}) · হঠাৎ লাফ ({bnInt(sessionFlags.jump)})
            </span>
          </div>
        )}

        <div className="walk-actions">
          {!isTracking ? (
            <button
              type="button"
              className="primary-btn walk-start-btn"
              disabled={isBlocked || dailyLimitReached || loading}
              onClick={() => void handleStart()}
            >
              <Play size={18} />
              {dailyLimitReached ? 'আজকের সীমা পূর্ণ (১৫,০০০)' : 'হাঁটা শুরু'}
            </button>
          ) : (
            <button
              type="button"
              className="walk-stop-btn"
              onClick={() => void stopTracking(true)}
              disabled={syncing}
            >
              <Square size={17} />
              {syncing ? 'সংরক্ষণ হচ্ছে...' : 'থামান ও সংরক্ষণ করুন'}
            </button>
          )}
          {unsyncedStepsView > 0 && !isTracking && (
            <button
              type="button"
              className="btn-gold"
              disabled={syncing}
              onClick={() => void flushSync(true)}
            >
              {syncing ? 'সংরক্ষণ হচ্ছে...' : `অসংরক্ষিত ${bnInt(unsyncedStepsView)} স্টেপ সেভ করুন`}
            </button>
          )}
        </div>
      </div>

      {/* Rules & Daily History */}
      <div className="walk-lower-grid">
        <div className="panel">
          <h3>নিরাপত্তা ও নিয়মাবলী</h3>
          <ul className="walk-rules">
            <li><CheckCircle2 size={15} /> স্টেপ = দূরত্ব ÷ ০.৭৫ মিটার (<strong>আনুমানিক</strong>)।</li>
            <li><CheckCircle2 size={15} /> ঘণ্টায় ৮ কিমির বেশি গতি, দুর্বল GPS (±৩০ মিটারের বেশি) ও হঠাৎ লাফ গোনা হবে না।</li>
            <li><CheckCircle2 size={15} /> দিনে সর্বোচ্চ ১৫,০০০ স্টেপ জমা করা যাবে।</li>
            <li><CheckCircle2 size={15} /> স্টেপ জমতে থাকবে; প্রতি ৫০,০০০ স্টেপে ৫০ কয়েন (একই ধাপে একবারই)।</li>
            <li><CheckCircle2 size={15} /> হাঁটার সময় স্ক্রিন চালু রাখার চেষ্টা করা হয় (Wake Lock)।</li>
            <li><CheckCircle2 size={15} /> পথের কোনো লোকেশন সেভ হয় না—শুধু দিনের মোট স্টেপ সংরক্ষিত হয়।</li>
          </ul>
        </div>

        <div className="panel">
          <h3>সাম্প্রতিক দিনের স্টেপ</h3>
          {loading ? (
            <p className="muted-note">লোড হচ্ছে...</p>
          ) : dailyHistory.length === 0 ? (
            <p className="muted-note">এখনো কোনো হাঁটার রেকর্ড নেই। "হাঁটা শুরু" চেপে প্রথম পদক্ষেপ নিন!</p>
          ) : (
            <div className="walk-history">
              {dailyHistory.map((d) => (
                <div className="walk-history-row" key={d.id}>
                  <div>
                    <b>{d.dateStr}</b>
                    <small>{bnNum(d.distanceMeters / 1000)} কিমি{d.flaggedCount > 0 ? ` · ${bnInt(d.flaggedCount)}টি ফিল্টার` : ''}</small>
                  </div>
                  <strong>{bnInt(d.steps)} <small>স্টেপ (আনুমানিক)</small></strong>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
