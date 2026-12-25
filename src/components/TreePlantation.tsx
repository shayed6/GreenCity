import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  Clock, Coins, Droplets, Globe2, Link2, MapPin, Play, ShieldCheck, Sprout, CheckCircle2, Sparkles, TreePine, Volume2, VolumeX
} from 'lucide-react';
import { getFirebaseAuth, type FirebaseUser } from '../lib/firebase';
import {
  harvestTree,
  listMyTrees,
  listTreeSpecies,
  plantTree,
  saveTreePhotoUrl,
  waterTree,
} from '../lib/firestore';
import {
  isNatureSoundEnabled,
  playHarvestSound,
  playPlantSound,
  playWaterSound,
  setNatureSoundEnabled,
} from '../lib/natureAudio';
import { WorldTreeMap } from './WorldTreeMap';
import { AdBlockBanner } from './AdBlockBanner';
import type { AdGuardResult } from '../lib/adBlockGuard';
import type { TreeBonusLimits, TreeItem, TreeSpecies, TreeStage, UserProfile } from '../types';

const bn = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(n);

const PRESET_SPOTS = [
  { label: 'ঢাকা, বাংলাদেশ', countryCode: 'BD', lat: 23.8103, lng: 90.4125 },
  { label: 'সুন্দরবন, বাংলাদেশ', countryCode: 'BD', lat: 21.9497, lng: 89.1833 },
  { label: 'চট্টগ্রাম, বাংলাদেশ', countryCode: 'BD', lat: 22.3569, lng: 91.7832 },
  { label: 'সিলেট, বাংলাদেশ', countryCode: 'BD', lat: 24.8949, lng: 91.8687 },
  { label: 'আমাজন, ব্রাজিল', countryCode: 'BR', lat: -3.4653, lng: -62.2159 },
  { label: 'নাইরোবি, কেনিয়া', countryCode: 'KE', lat: -1.2921, lng: 36.8219 },
];

const STAGES: { key: TreeStage; label: string; emoji: string }[] = [
  { key: 'seed', label: 'বীজ', emoji: '🌰' },
  { key: 'sprout', label: 'চারা', emoji: '🌱' },
  { key: 'sapling', label: 'ছোট গাছ', emoji: '🌿' },
  { key: 'mature', label: 'বড় গাছ', emoji: '🌳' },
];

function formatDurationBn(totalSec: number): string {
  const s = Math.max(0, Math.floor(totalSec));
  if (s === 0) return 'সম্পন্ন';
  const d = Math.floor(s / 86400);
  const h = Math.floor((s % 86400) / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  if (d > 0) return `${bn(d)} দিন ${bn(h)} ঘণ্টা`;
  if (h > 0) return `${bn(h)} ঘণ্টা ${bn(m)} মিনিট`;
  if (m > 0) return `${bn(m)} মিনিট ${bn(sec)} সেকেন্ড`;
  return `${bn(sec)} সেকেন্ড`;
}

function safeHttpsUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

interface Props {
  user: UserProfile;
  notify: (s: string) => void;
  onRefreshMe: () => Promise<void>;
  adGuard?: AdGuardResult | null;
  adGuardChecking?: boolean;
  onVerifyAdBlock?: (quietIfOk?: boolean) => Promise<boolean>;
}

export function TreePlantation({
  user,
  notify,
  onRefreshMe,
  adGuard = null,
  adGuardChecking = false,
  onVerifyAdBlock,
}: Props) {
  const [species, setSpecies] = useState<TreeSpecies[]>([]);
  const [myTrees, setMyTrees] = useState<TreeItem[]>([]);
  const [limits, setLimits] = useState<TreeBonusLimits | null>(null);
  const [selectedSpeciesId, setSelectedSpeciesId] = useState('');
  const [lat, setLat] = useState(23.8103);
  const [lng, setLng] = useState(90.4125);
  const [locationLabel, setLocationLabel] = useState('ঢাকা, বাংলাদেশ');
  const [countryCode, setCountryCode] = useState('BD');
  const [focusTreeId, setFocusTreeId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [photoEditId, setPhotoEditId] = useState<string | null>(null);
  const [photoDraft, setPhotoDraft] = useState('');
  const [tickSec, setTickSec] = useState(0);
  const [soundOn, setSoundOn] = useState<boolean>(() => isNatureSoundEnabled());
  const [waterFxIds, setWaterFxIds] = useState<Record<string, number>>({});
  const [harvestFxIds, setHarvestFxIds] = useState<Record<string, number>>({});

  const triggerFx = useCallback((kind: 'water' | 'harvest', treeId: string) => {
    const stamp = Date.now();
    if (kind === 'water') {
      setWaterFxIds((prev) => ({ ...prev, [treeId]: stamp }));
      window.setTimeout(() => {
        setWaterFxIds((prev) => {
          if (prev[treeId] !== stamp) return prev;
          const next = { ...prev };
          delete next[treeId];
          return next;
        });
      }, 1150);
    } else {
      setHarvestFxIds((prev) => ({ ...prev, [treeId]: stamp }));
      window.setTimeout(() => {
        setHarvestFxIds((prev) => {
          if (prev[treeId] !== stamp) return prev;
          const next = { ...prev };
          delete next[treeId];
          return next;
        });
      }, 1500);
    }
  }, []);

  const toggleSound = () => {
    setSoundOn((prev) => {
      const next = !prev;
      setNatureSoundEnabled(next);
      notify(next ? 'প্রকৃতির সাউন্ড ইফেক্ট চালু হয়েছে' : 'সাউন্ড ইফেক্ট বন্ধ করা হয়েছে');
      return next;
    });
  };

  const load = useCallback(async () => {
    try {
      const [spList, trRes] = await Promise.all([
        listTreeSpecies(true),
        listMyTrees(user.id),
      ]);
      setSpecies(spList);
      setMyTrees(trRes.trees);
      setLimits(trRes.limits);
      setTickSec(0);
      if (spList.length > 0) {
        setSelectedSpeciesId((prev) => (prev && spList.some((s) => s.id === prev) ? prev : spList[0].id));
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'গাছের তথ্য লোড করা যায়নি');
    }
  }, [notify, user.id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const id = window.setInterval(() => setTickSec((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const currentFbUser = (): FirebaseUser => {
    const u = getFirebaseAuth()?.currentUser;
    if (!u) throw new Error('আগে সাইন ইন করুন।');
    return u;
  };

  const selectedSpecies = useMemo(
    () => species.find((s) => s.id === selectedSpeciesId) || null,
    [species, selectedSpeciesId]
  );

  const handleMapPick = useCallback((nextLat: number, nextLng: number) => {
    setLat(nextLat);
    setLng(nextLng);
    setFocusTreeId(null);
    setLocationLabel(`নির্বাচিত স্থান (${nextLat.toFixed(2)}°, ${nextLng.toFixed(2)}°)`);
    setCountryCode('WW');
  }, []);

  const selectPreset = (spot: (typeof PRESET_SPOTS)[number]) => {
    setLat(spot.lat);
    setLng(spot.lng);
    setLocationLabel(spot.label);
    setCountryCode(spot.countryCode);
    setFocusTreeId(null);
  };

  const handlePlant = async (e: FormEvent) => {
    e.preventDefault();
    if (!selectedSpecies || busyId) return;
    setBusyId('plant');
    try {
      const res = await plantTree(currentFbUser(), {
        speciesId: selectedSpecies.id,
        location: locationLabel.trim() || 'বাংলাদেশ',
        countryCode,
        lat,
        lng,
      });
      notify(`${selectedSpecies.name}-এর বীজ সফলভাবে রোপণ করা হয়েছে!`);
      playPlantSound();
      setFocusTreeId(res.treeId);
      await load();
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'রোপণ ব্যর্থ হয়েছে');
    } finally {
      setBusyId(null);
    }
  };

  const handleWater = async (tree: TreeItem) => {
    if (busyId) return;
    setBusyId(`water:${tree.id}`);
    try {
      const res = await waterTree(currentFbUser(), tree.id);
      playWaterSound();
      triggerFx('water', tree.id);
      notify(
        res.waterCount >= res.requiredWaters
          ? 'প্রয়োজনীয় পানি সম্পন্ন! সময় পূরণ হলে Harvest করে ২× রিটার্ন নিন।'
          : `পানি দেওয়া সম্পন্ন (${bn(res.waterCount)}/${bn(res.requiredWaters)})!`
      );
      await load();
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'পানি দেওয়া যায়নি');
    } finally {
      setBusyId(null);
    }
  };

  const handleHarvest = async (tree: TreeItem) => {
    if (busyId) return;
    setBusyId(`harvest:${tree.id}`);
    try {
      if (onVerifyAdBlock) {
        const ok = await onVerifyAdBlock(true);
        if (!ok) {
          notify('কয়েন পেতে অ্যাডব্লকার বন্ধ করুন');
          return;
        }
      }
      const res = await harvestTree(currentFbUser(), tree.id);
      playHarvestSound();
      triggerFx('harvest', tree.id);
      notify(`Harvest সফল! +${bn(res.reward)} কয়েন (মূল ${bn(res.principalCents / 100)} + বোনাস ${bn(res.bonusCents / 100)})`);
      await load();
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'Harvest করা যায়নি');
    } finally {
      setBusyId(null);
    }
  };

  const handleSavePhotoUrl = async (treeId: string, e: FormEvent) => {
    e.preventDefault();
    try {
      await saveTreePhotoUrl(treeId, photoDraft.trim() || null);
      notify(photoDraft.trim() ? 'গাছের ছবির URL Firestore-এ সংরক্ষিত হয়েছে' : 'গাছের ছবি সরানো হয়েছে');
      setPhotoEditId(null);
      setPhotoDraft('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ছবির URL সংরক্ষণ ব্যর্থ');
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">WORLD TREE PLANTATION • OPENSTREETMAP</span>
          <h2>ট্রী প্ল্যান্টেশন</h2>
          <p>বিশ্ব ম্যাপে জায়গা বেছে বীজ কিনুন, বিরতি মেনে পানি দিন, আর সময় ও পানি পূরণ হলে ২× Harvest করুন।</p>
        </div>
        <div className="tree-head-badges">
          <button
            type="button"
            className={`tree-sound-btn ${soundOn ? 'on' : 'off'}`}
            onClick={toggleSound}
            title={soundOn ? 'সাউন্ড বন্ধ করুন' : 'প্রকৃতির সাউন্ড চালু করুন'}
          >
            {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
            <span>{soundOn ? 'সাউন্ড চালু' : 'মিউট'}</span>
          </button>
          <div className="tree-balance-chip"><Coins size={15} /> ব্যালেন্স: <b>{bn(user.coinBalance)}</b></div>
          {limits && (
            <div className="tree-limit-chip">
              <Sparkles size={14} /> আজকের বাকি বোনাস: <b>{bn((limits.remainingDailyBonusCents ?? 0) / 100)}</b> / {bn(limits.treeDailyBonusLimitCents / 100)}
            </div>
          )}
        </div>
      </div>

      {onVerifyAdBlock && (
        <AdBlockBanner
          guard={adGuard}
          checking={adGuardChecking}
          onRecheck={() => void onVerifyAdBlock(false)}
          context="গাছের Harvest কয়েন আয়"
        />
      )}

      <section className="panel tree-builder-panel">
        <div className="panel-head">
          <div>
            <span className="eyebrow">STEP 1 • CHOOSE LOCATION &amp; SPECIES</span>
            <h3><Globe2 size={17} /> বিশ্ব ম্যাপে জায়গা বাছুন</h3>
          </div>
          <button type="button" className="ad-soon-btn" disabled title="অ্যাড নেটওয়ার্ক যুক্ত হলে চালু হবে">
            <Play size={14} /> ভিডিও দেখে বীজ/পানি — শীঘ্রই আসছে
          </button>
        </div>

        <div className="preset-spots">
          {PRESET_SPOTS.map((spot) => (
            <button
              key={spot.label}
              type="button"
              className={`preset-chip ${locationLabel === spot.label ? 'active' : ''}`}
              onClick={() => selectPreset(spot)}
            >
              <MapPin size={12} /> {spot.label}
            </button>
          ))}
        </div>

        <WorldTreeMap
          selectedLat={lat}
          selectedLng={lng}
          onPick={handleMapPick}
          trees={myTrees}
          focusTreeId={focusTreeId}
        />

        <form onSubmit={handlePlant} className="tree-plant-section">
          <div className="location-input-row">
            <label>
              <span>রোপণের স্থানের নাম</span>
              <input
                value={locationLabel}
                onChange={(e) => setLocationLabel(e.target.value)}
                placeholder="যেমন: ঢাকা, বাংলাদেশ"
                maxLength={60}
                required
              />
            </label>
            <div className="coord-chip">
              <MapPin size={13} /> {lat.toFixed(4)}°, {lng.toFixed(4)}°
            </div>
          </div>

          <div className="section-title tight">
            <div>
              <span className="eyebrow">STEP 2 • SELECT TREE SPECIES</span>
              <h4>গাছের ধরন বাছাই করুন</h4>
            </div>
            <span className="tag">বড় হওয়ার সময় = আসল সময়ের অর্ধেক</span>
          </div>

          {species.length === 0 ? (
            <div className="info-banner">
              এখনো কোনো গাছের ধরন যুক্ত করা হয়নি। অ্যাডমিন প্যানেল → সেটিংস থেকে <b>“ডিফল্ট ডাটা সিড করুন”</b> বাটনে চাপ দিন।
            </div>
          ) : (
            <div className="species-grid">
              {species.map((sp) => {
                const imgUrl = safeHttpsUrl(sp.imageUrl);
                const selected = sp.id === selectedSpeciesId;
                const estTotalSpend = sp.plantCost + sp.waterCost * sp.requiredWaters;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    className={`species-card ${selected ? 'active' : ''}`}
                    onClick={() => setSelectedSpeciesId(sp.id)}
                  >
                    <div className="species-visual">
                      {imgUrl ? <img src={imgUrl} alt={sp.name} /> : <span>{sp.emoji}</span>}
                    </div>
                    <div className="species-info">
                      <strong>{sp.name}</strong>
                      <small>{sp.description}</small>
                      <div className="species-metrics">
                        <span><Sprout size={12} /> বীজ: <b>{bn(sp.plantCost)}</b></span>
                        <span><Droplets size={12} /> পানি: <b>{bn(sp.waterCost)}</b> × {bn(sp.requiredWaters)}</span>
                        <span><Clock size={12} /> সময়: <b>{bn(sp.virtualGrowthHours)} ঘণ্টা</b> <i>(আসল {bn(sp.realGrowthHours)} ঘণ্টা)</i></span>
                        <span>বিরতি: <b>{bn(sp.waterCooldownMinutes)} মি.</b></span>
                      </div>
                      <div className="species-roi">
                        আনুমানিক মোট খরচ {bn(estTotalSpend)} → ২× Harvest: <b>{bn(estTotalSpend * 2)} কয়েন</b>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="plant-cta-bar">
            {selectedSpecies && (
              <div className="plant-cta-summary">
                <b>{selectedSpecies.emoji} {selectedSpecies.name}</b> • {locationLabel} • বীজের দাম: <strong>{bn(selectedSpecies.plantCost)} কয়েন</strong>
              </div>
            )}
            <button
              type="submit"
              className="primary-btn"
              disabled={!selectedSpecies || busyId === 'plant' || (selectedSpecies ? user.coinBalance < selectedSpecies.plantCost : true)}
            >
              <Sprout size={16} />
              {busyId === 'plant' ? 'রোপণ হচ্ছে...' : 'বীজ কিনুন ও রোপণ করুন'}
            </button>
          </div>
        </form>
      </section>

      <div className="section-title">
        <div>
          <span className="eyebrow">MY FOREST • STAGE PROGRESSION</span>
          <h3><TreePine size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} /> আপনার গাছসমূহ</h3>
        </div>
        <span className="tag">{bn(myTrees.length)}টি গাছ</span>
      </div>

      {myTrees.length === 0 ? (
        <div className="panel empty-state">
          <div className="side-illustration">🌱</div>
          <h3>এখনো কোনো গাছ লাগাননি</h3>
          <p className="muted">উপরের ম্যাপে জায়গা বেছে এবং একটি গাছের ধরন নির্বাচন করে প্রথম বীজ রোপণ করুন।</p>
        </div>
      ) : (
        <div className="tree-grid plantation-grid">
          {myTrees.map((t) => {
            const mediaUrl = safeHttpsUrl(t.photoUrl);
            const liveRemSec = Math.max(0, t.remainingSeconds - tickSec);
            const liveCooldownSec = Math.max(0, t.waterCooldownRemainingSec - tickSec);
            const liveTimeReady = t.timeReady || liveRemSec === 0;
            const liveCanWater = t.status !== 'harvested' && !t.waterReady && liveCooldownSec === 0;
            const liveCanHarvest = t.status !== 'harvested' && liveTimeReady && t.waterReady;
            const stageIdx = STAGES.findIndex((s) => s.key === t.stage);
            const waterPct = Math.min(100, Math.round((t.waterCount / Math.max(1, t.requiredWaters)) * 100));

            const waterFx = Boolean(waterFxIds[t.id]);
            const harvestFx = Boolean(harvestFxIds[t.id]);

            return (
              <div className={`tree-card plantation-card ${t.status} ${waterFx ? 'fx-watering' : ''} ${harvestFx ? 'fx-harvesting' : ''}`} key={t.id}>
                <div className="tree-emoji">
                  <span className={`tree-stage-visual ${waterFx ? 'sway' : ''} ${harvestFx ? 'bloom' : ''}`}>
                    {mediaUrl ? <img src={mediaUrl} alt={t.name} className="tree-photo" /> : t.stageEmoji}
                  </span>
                  {waterFx && (
                    <div className="tree-water-fx" aria-hidden="true">
                      <span className="drop d1">💧</span>
                      <span className="drop d2">💧</span>
                      <span className="drop d3">💧</span>
                      <span className="drop d4">💧</span>
                      <i className="water-ripple" />
                    </div>
                  )}
                  {harvestFx && (
                    <div className="tree-harvest-fx" aria-hidden="true">
                      <span className="burst b1">🍃</span>
                      <span className="burst b2">✨</span>
                      <span className="burst b3">🌿</span>
                      <span className="burst b4">🌟</span>
                      <span className="burst b5">🍀</span>
                      <span className="burst b6">✨</span>
                    </div>
                  )}
                  <span className="tree-stage-pill">{t.stageLabelBn}</span>
                </div>

                <div className="tree-card-body">
                  <div className="tree-title-row">
                    <h4>{t.emoji} {t.name}</h4>
                    <span className={`status-pill ${t.status === 'harvested' ? 'paid' : liveCanHarvest ? 'approved' : 'pending'}`}>
                      {t.status === 'harvested' ? 'সংগৃহীত' : liveCanHarvest ? 'Harvest প্রস্তুত' : 'বেড়ে উঠছে'}
                    </span>
                  </div>

                  <p className="tree-loc-row">
                    <MapPin size={13} /> {t.location}
                    {typeof t.lat === 'number' && typeof t.lng === 'number' && (
                      <button type="button" className="map-jump-btn" onClick={() => setFocusTreeId(t.id)}>
                        ম্যাপে দেখুন
                      </button>
                    )}
                  </p>

                  {t.isRealPlanted && (
                    <div className="real-planted-badge">
                      <ShieldCheck size={13} /> বাস্তবে গাছটি রোপিত হয়েছে
                    </div>
                  )}

                  <div className="stage-stepper" aria-label="গাছের বৃদ্ধির ধাপ">
                    {STAGES.map((st, idx) => (
                      <div
                        key={st.key}
                        className={`stage-step ${idx <= stageIdx ? 'done' : ''} ${idx === stageIdx ? 'current' : ''}`}
                      >
                        <span className="stage-dot">{st.emoji}</span>
                        <small>{st.label}</small>
                      </div>
                    ))}
                  </div>

                  <div className="progress progress-animated"><i style={{ width: `${t.growthPct}%` }} /></div>
                  <div className="tree-progress"><span>মোট অগ্রগতি</span><b>{bn(t.growthPct)}%</b></div>

                  <div className="tree-dual-progress">
                    <div className="tree-dual-item">
                      <div className="tree-dual-row">
                        <span><Clock size={12} /> সময়</span>
                        <b>{liveTimeReady ? 'সম্পন্ন' : formatDurationBn(liveRemSec)}</b>
                      </div>
                      <div className="progress progress-mini progress-animated">
                        <i style={{ width: `${liveTimeReady ? 100 : t.timeProgressPct}%` }} />
                      </div>
                    </div>
                    <div className="tree-dual-item">
                      <div className="tree-dual-row">
                        <span><Droplets size={12} /> পানি</span>
                        <b>{bn(t.waterCount)} / {bn(t.requiredWaters)}</b>
                      </div>
                      <div className="progress progress-mini progress-water progress-animated">
                        <i style={{ width: `${waterPct}%` }} />
                      </div>
                    </div>
                  </div>

                  <div className="tree-meta-grid">
                    <div>
                      <small>মোট খরচ</small>
                      <b>{bn(t.totalSpent)} কয়েন</b>
                    </div>
                    <div>
                      <small>{t.status === 'harvested' ? 'প্রাপ্ত Harvest' : 'সম্ভাব্য Harvest (২×)'}</small>
                      <b className="green-text">{bn(t.status === 'harvested' ? t.harvestReward : t.expectedHarvest)} কয়েন</b>
                    </div>
                  </div>

                  {t.status !== 'harvested' && !t.waterReady && liveCooldownSec > 0 && (
                    <div className="cooldown-note">
                      <Clock size={12} /> পরবর্তী পানি দিতে অপেক্ষা: <b>{formatDurationBn(liveCooldownSec)}</b>
                    </div>
                  )}

                  <div className="tree-actions">
                    {t.status !== 'harvested' && !t.waterReady && (
                      <button
                        type="button"
                        disabled={!liveCanWater || busyId === `water:${t.id}`}
                        onClick={() => void handleWater(t)}
                      >
                        <Droplets size={14} />
                        {busyId === `water:${t.id}`
                          ? 'পানি দেওয়া হচ্ছে...'
                          : `পানি দিন (${bn(t.waterCost)})`}
                      </button>
                    )}

                    {t.status !== 'harvested' && (
                      <button
                        type="button"
                        className={liveCanHarvest && !adGuard?.blocked ? 'harvest-ready-btn' : 'harvest-locked-btn'}
                        disabled={!liveCanHarvest || Boolean(adGuard?.blocked) || busyId === `harvest:${t.id}`}
                        onClick={() => void handleHarvest(t)}
                        title={adGuard?.blocked ? 'কয়েন পেতে অ্যাডব্লকার বন্ধ করুন' : undefined}
                      >
                        {liveCanHarvest ? <CheckCircle2 size={14} /> : <Coins size={14} />}
                        {busyId === `harvest:${t.id}`
                          ? 'সংগ্রহ হচ্ছে...'
                          : adGuard?.blocked
                            ? 'অ্যাডব্লকার বন্ধ করুন'
                            : `Harvest (${bn(t.expectedHarvest)})`}
                      </button>
                    )}

                    <button
                      type="button"
                      className="upload-chip"
                      onClick={() => {
                        if (photoEditId === t.id) {
                          setPhotoEditId(null);
                          setPhotoDraft('');
                        } else {
                          setPhotoEditId(t.id);
                          setPhotoDraft(t.photoUrl || '');
                        }
                      }}
                    >
                      <Link2 size={13} /> ছবির URL
                    </button>
                  </div>

                  {photoEditId === t.id && (
                    <form onSubmit={(e) => void handleSavePhotoUrl(t.id, e)} className="gc-form" style={{ marginTop: 10 }}>
                      <input
                        type="url"
                        placeholder="https://example.com/tree.jpg"
                        value={photoDraft}
                        onChange={(e) => setPhotoDraft(e.target.value)}
                      />
                      <button type="submit" className="table-btn ok">সেভ করুন</button>
                    </form>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </>
  );
}
