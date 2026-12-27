import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  Award, Calendar, Check, CheckCircle2, Clock, Coins, Droplets, Globe2, Link2, MapPin, Sprout, TreePine, Volume2, VolumeX
} from 'lucide-react';
import { getFirebaseAuth, type FirebaseUser } from '../lib/firebase';
import {
  harvestTree,
  listMyTrees,
  listTreeSpecies,
  loadTreeHubMeta,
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
  subscribeSoundPreference,
} from '../lib/natureAudio';
import {
  computeCareStreak,
  DEFAULT_PLANTATION_PROJECTS,
  formatBnDate,
  loadLocalCareDays,
  recordCareDayLocally,
  TREE_HERO_IMAGE,
} from '../lib/treeDefaults';
import { formatBnCoin, useAnimatedCoinValue } from './AnimatedCoinBalance';
import { WorldTreeMap } from './WorldTreeMap';
import { AdBlockBanner } from './AdBlockBanner';
import type { AdGuardResult } from '../lib/adBlockGuard';
import type {
  PlantationProject,
  RealTreeProof,
  TreeBonusLimits,
  TreeItem,
  TreeSpecies,
  TreeStage,
  UserProfile,
} from '../types';

const bn = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(n);
const bnInt = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(n);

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

function safeImageUrl(url: string | null | undefined): string | null {
  if (!url) return null;
  if (url.startsWith('/') || url.startsWith('data:image/')) return url;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function ProjectThumb({ src, alt, fallbackTitle }: { src: string | null; alt: string; fallbackTitle: string }) {
  const [failed, setFailed] = useState(false);
  const clean = safeImageUrl(src);
  if (!clean || failed) {
    return (
      <div className="tp-img-fallback" aria-label={fallbackTitle}>
        <TreePine size={30} />
        <span>{fallbackTitle}</span>
      </div>
    );
  }
  return (
    <img
      src={clean}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
    />
  );
}

interface Props {
  user: UserProfile;
  notify: (s: string) => void;
  onRefreshMe: () => Promise<void>;
  adGuard?: AdGuardResult | null;
  adGuardChecking?: boolean;
  onVerifyAdBlock?: (quietIfOk?: boolean) => Promise<boolean>;
  onCoinEarn?: (label?: string) => void;
}

export function TreePlantation({
  user,
  notify,
  onRefreshMe,
  adGuard = null,
  adGuardChecking = false,
  onVerifyAdBlock,
  onCoinEarn,
}: Props) {
  const [species, setSpecies] = useState<TreeSpecies[]>([]);
  const [myTrees, setMyTrees] = useState<TreeItem[]>([]);
  const [adminProjects, setAdminProjects] = useState<PlantationProject[]>([]);
  const [realProofs, setRealProofs] = useState<Record<string, RealTreeProof>>({});
  const [limits, setLimits] = useState<TreeBonusLimits | null>(null);
  const [localCareDays, setLocalCareDays] = useState<string[]>(() => loadLocalCareDays(user.id));

  const [pickMode, setPickMode] = useState<'project' | 'map'>('project');
  const [selectedProjectId, setSelectedProjectId] = useState<string>('');
  const [selectedSpeciesId, setSelectedSpeciesId] = useState('');
  const [lat, setLat] = useState(21.9497);
  const [lng, setLng] = useState(89.1833);
  const [locationLabel, setLocationLabel] = useState('সুন্দরবন, বাংলাদেশ');
  const [countryCode, setCountryCode] = useState('BD');

  const [gardenTab, setGardenTab] = useState<'virtual' | 'real'>('virtual');
  const [focusTreeId, setFocusTreeId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [photoEditId, setPhotoEditId] = useState<string | null>(null);
  const [photoDraft, setPhotoDraft] = useState('');
  const [tickSec, setTickSec] = useState(0);
  const [soundOn, setSoundOn] = useState<boolean>(() => isNatureSoundEnabled());
  const [waterFxIds, setWaterFxIds] = useState<Record<string, number>>({});
  const [growthFxIds, setGrowthFxIds] = useState<Record<string, number>>({});
  const [harvestFxIds, setHarvestFxIds] = useState<Record<string, { stamp: number; label: string }>>({});
  const prevStagesRef = useRef<Record<string, TreeStage>>({});
  const prevReadyRef = useRef<Record<string, boolean>>({});

  const plantSectionRef = useRef<HTMLElement | null>(null);
  const { display: animBalance, popping: balPop } = useAnimatedCoinValue(user.coinBalance);

  const projects = useMemo<PlantationProject[]>(() => {
    const activeAdmin = adminProjects.filter((p) => p.isActive);
    return activeAdmin.length > 0 ? activeAdmin : DEFAULT_PLANTATION_PROJECTS;
  }, [adminProjects]);

  const virtualTrees = useMemo(() => myTrees.filter((t) => !t.isRealPlanted), [myTrees]);
  const realTrees = useMemo(() => myTrees.filter((t) => t.isRealPlanted), [myTrees]);
  const growingCount = useMemo(
    () => myTrees.filter((t) => t.status !== 'harvested').length,
    [myTrees]
  );

  const streak = useMemo(
    () => computeCareStreak(myTrees, localCareDays),
    [myTrees, localCareDays]
  );

  const triggerFx = useCallback((kind: 'water' | 'growth' | 'harvest', treeId: string, label = 'Harvest প্রস্তুত!') => {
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
    } else if (kind === 'growth') {
      setGrowthFxIds((prev) => ({ ...prev, [treeId]: stamp }));
      window.setTimeout(() => {
        setGrowthFxIds((prev) => {
          if (prev[treeId] !== stamp) return prev;
          const next = { ...prev };
          delete next[treeId];
          return next;
        });
      }, 1600);
    } else {
      setHarvestFxIds((prev) => ({ ...prev, [treeId]: { stamp, label } }));
      window.setTimeout(() => {
        setHarvestFxIds((prev) => {
          if (prev[treeId]?.stamp !== stamp) return prev;
          const next = { ...prev };
          delete next[treeId];
          return next;
        });
      }, 2200);
    }
  }, []);

  // Automatically trigger smooth growth particles when a tree advances stage or reaches harvest.
  useEffect(() => {
    const nextStages: Record<string, TreeStage> = {};
    const nextReady: Record<string, boolean> = {};
    const hadPrev = Object.keys(prevStagesRef.current).length > 0;

    for (const t of myTrees) {
      const liveRemSec = Math.max(0, t.remainingSeconds - tickSec);
      const liveTimeReady = t.timeReady || liveRemSec === 0;
      const isReady = t.status !== 'harvested' && liveTimeReady && t.waterReady;
      nextStages[t.id] = t.stage;
      nextReady[t.id] = isReady;

      if (hadPrev) {
        const prevStage = prevStagesRef.current[t.id];
        if (prevStage && prevStage !== t.stage) {
          triggerFx('growth', t.id);
        }
        const wasReady = prevReadyRef.current[t.id];
        if (wasReady === false && isReady) {
          triggerFx('harvest', t.id, 'Harvest প্রস্তুত!');
        }
      }
    }

    prevStagesRef.current = nextStages;
    prevReadyRef.current = nextReady;
  }, [myTrees, tickSec, triggerFx]);

  useEffect(() => subscribeSoundPreference(setSoundOn), []);

  const toggleSound = () => {
    const next = !soundOn;
    setSoundOn(next);
    setNatureSoundEnabled(next);
    notify(next ? 'সাউন্ড ইফেক্ট চালু হয়েছে' : 'সাউন্ড ইফেক্ট বন্ধ করা হয়েছে');
  };

  const load = useCallback(async () => {
    try {
      const [spList, trRes, meta] = await Promise.all([
        listTreeSpecies(true),
        listMyTrees(user.id),
        loadTreeHubMeta(),
      ]);
      setSpecies(spList);
      setMyTrees(trRes.trees);
      setLimits(trRes.limits);
      setAdminProjects(meta.projects);
      setRealProofs(meta.proofs);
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
    setLocalCareDays(loadLocalCareDays(user.id));
  }, [user.id]);

  useEffect(() => {
    if (projects.length > 0 && (!selectedProjectId || !projects.some((p) => p.id === selectedProjectId))) {
      const first = projects[0];
      setSelectedProjectId(first.id);
      setLat(first.lat);
      setLng(first.lng);
      setLocationLabel(first.region);
      setCountryCode(first.countryCode);
    }
  }, [projects, selectedProjectId]);

  useEffect(() => {
    const id = window.setInterval(() => setTickSec((v) => v + 1), 1000);
    return () => window.clearInterval(id);
  }, []);

  const currentFbUser = (): FirebaseUser => {
    const u = getFirebaseAuth()?.currentUser;
    if (!u) throw new Error('আগে সাইন ইন করুন।');
    return u;
  };

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) || null,
    [projects, selectedProjectId]
  );

  const selectedSpecies = useMemo(
    () => species.find((s) => s.id === selectedSpeciesId) || null,
    [species, selectedSpeciesId]
  );

  const selectProject = (proj: PlantationProject) => {
    setSelectedProjectId(proj.id);
    setLat(proj.lat);
    setLng(proj.lng);
    setLocationLabel(proj.region);
    setCountryCode(proj.countryCode || 'BD');
    setFocusTreeId(null);
    if (proj.speciesId && species.some((s) => s.id === proj.speciesId)) {
      setSelectedSpeciesId(proj.speciesId);
    }
  };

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

  const jumpToMapWithTree = (treeId: string) => {
    setPickMode('map');
    setFocusTreeId(treeId);
    window.setTimeout(() => {
      plantSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 60);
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
      setLocalCareDays(recordCareDayLocally(user.id));
      notify(`${selectedSpecies.name}-এর বীজ সফলভাবে রোপণ করা হয়েছে!`);
      playPlantSound();
      setFocusTreeId(res.treeId);
      setGardenTab('virtual');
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
      setLocalCareDays(recordCareDayLocally(user.id));
      playWaterSound();
      triggerFx('water', tree.id);
      triggerFx('growth', tree.id);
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
      setLocalCareDays(recordCareDayLocally(user.id));
      playHarvestSound();
      triggerFx('harvest', tree.id, `+${bn(res.reward)} কয়েন!`);
      onCoinEarn?.(`+${bn(res.reward)} কয়েন`);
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
      notify(photoDraft.trim() ? 'গাছের ছবির লিংক সংরক্ষিত হয়েছে' : 'গাছের ছবি সরানো হয়েছে');
      setPhotoEditId(null);
      setPhotoDraft('');
      await load();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ছবির URL সংরক্ষণ ব্যর্থ');
    }
  };

  const renderVirtualCard = (t: TreeItem) => {
    const mediaUrl = safeImageUrl(t.photoUrl);
    const liveRemSec = Math.max(0, t.remainingSeconds - tickSec);
    const liveCooldownSec = Math.max(0, t.waterCooldownRemainingSec - tickSec);
    const liveTimeReady = t.timeReady || liveRemSec === 0;
    const liveCanWater = t.status !== 'harvested' && !t.waterReady && liveCooldownSec === 0;
    const liveCanHarvest = t.status !== 'harvested' && liveTimeReady && t.waterReady;
    const stageIdx = STAGES.findIndex((s) => s.key === t.stage);
    const waterPct = Math.min(100, Math.round((t.waterCount / Math.max(1, t.requiredWaters)) * 100));
    const waterFx = Boolean(waterFxIds[t.id]);
    const growthFx = Boolean(growthFxIds[t.id]);
    const harvestFx = harvestFxIds[t.id] || null;
    const stageTrackScale = Math.max(0.08, Math.min(1, stageIdx / (STAGES.length - 1)));

    return (
      <article
        key={t.id}
        className={`tp-garden-card ${t.status} ${liveCanHarvest ? 'is-harvest-ready' : ''} ${waterFx ? 'fx-watering' : ''} ${growthFx ? 'fx-growing' : ''} ${harvestFx ? 'fx-harvesting' : ''}`}
      >
        <div className="tp-garden-media">
          {liveCanHarvest && (
            <div className="tp-harvest-ready-motes" aria-hidden="true">
              <i className="m1" />
              <i className="m2" />
              <i className="m3" />
              <i className="m4" />
              <i className="m5" />
            </div>
          )}
          <span
            key={`${t.id}-${t.stage}-${growthFxIds[t.id] || 0}`}
            className={`tree-stage-visual stage-grow-pop ${waterFx ? 'sway' : ''} ${harvestFx ? 'bloom' : ''}`}
          >
            {mediaUrl ? <img src={mediaUrl} alt={t.name} className="tree-photo" referrerPolicy="no-referrer" /> : t.stageEmoji}
          </span>
          {growthFx && (
            <div className="tp-growth-fx" aria-hidden="true">
              <i className="g-ring" />
              <span className="g-p p1" />
              <span className="g-p p2" />
              <span className="g-p p3" />
              <span className="g-p p4" />
              <span className="g-p p5" />
              <span className="g-p p6" />
              <span className="g-p p7" />
              <span className="g-p p8" />
            </div>
          )}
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
            <div className="tp-harvest-success-fx" aria-hidden="true">
              <i className="hs-ring r1" />
              <i className="hs-ring r2" />
              <span className="hs-p hp1" />
              <span className="hs-p hp2" />
              <span className="hs-p hp3" />
              <span className="hs-p hp4" />
              <span className="hs-p hp5" />
              <span className="hs-p hp6" />
              <span className="hs-p hp7" />
              <span className="hs-p hp8" />
              <div className="hs-badge">
                <CheckCircle2 size={15} />
                <span>{harvestFx.label}</span>
              </div>
            </div>
          )}
        </div>

        <div className="tp-garden-body">
          <div className="tp-card-meta-line">
            <span>{t.stageLabelBn}</span>
            <span aria-hidden="true">·</span>
            <span>{t.status === 'harvested' ? 'সংগৃহীত' : liveCanHarvest ? 'Harvest প্রস্তুত' : 'বেড়ে উঠছে'}</span>
          </div>

          <div className="tp-garden-title-row">
            <h4>{t.emoji} {t.name}</h4>
            <strong className="tp-pct-num">{bnInt(t.growthPct)}%</strong>
          </div>

          <div className="tp-loc-line">
            <MapPin size={13} />
            <span>{t.location}</span>
            {typeof t.lat === 'number' && typeof t.lng === 'number' && (
              <button type="button" className="tp-inline-link" onClick={() => jumpToMapWithTree(t.id)}>
                ম্যাপে দেখুন
              </button>
            )}
          </div>

          <div className="tp-stage-stepper-wrap" aria-label="গাছের বৃদ্ধির ধাপ">
            <div className="tp-stage-track" aria-hidden="true">
              <i style={{ transform: `scaleX(${stageTrackScale})` }} />
            </div>
            <div className="stage-stepper">
              {STAGES.map((st, idx) => (
                <div
                  key={st.key}
                  className={`stage-step ${idx <= stageIdx ? 'done' : ''} ${idx === stageIdx ? 'current' : ''} ${growthFx && idx === stageIdx ? 'stage-pulse' : ''}`}
                >
                  <span className="stage-dot">{st.emoji}</span>
                  <small>{st.label}</small>
                </div>
              ))}
            </div>
          </div>

          <div className="progress progress-animated"><i style={{ width: `${t.growthPct}%` }} /></div>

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
                <b>{bnInt(t.waterCount)} / {bnInt(t.requiredWaters)}</b>
              </div>
              <div className="progress progress-mini progress-water progress-animated">
                <i style={{ width: `${waterPct}%` }} />
              </div>
            </div>
          </div>

          <div className="tp-garden-finance">
            <span>খরচ <b>{bn(t.totalSpent)}</b> কয়েন</span>
            <span aria-hidden="true">·</span>
            <span>
              {t.status === 'harvested' ? 'প্রাপ্ত' : 'সম্ভাব্য Harvest (২×)'}{' '}
              <b className="green-text">{bn(t.status === 'harvested' ? t.harvestReward : t.expectedHarvest)}</b> কয়েন
            </span>
          </div>

          {t.status !== 'harvested' && !t.waterReady && liveCooldownSec > 0 && (
            <p className="tp-cooldown-line">
              <Clock size={12} /> পরবর্তী পানির বিরতি: <b>{formatDurationBn(liveCooldownSec)}</b>
            </p>
          )}

          <div className="tp-garden-actions">
            {t.status !== 'harvested' && !t.waterReady && (
              <button
                type="button"
                className="tp-btn-water"
                disabled={!liveCanWater || busyId === `water:${t.id}`}
                onClick={() => void handleWater(t)}
              >
                <Droplets size={15} />
                {busyId === `water:${t.id}` ? 'পানি দেওয়া হচ্ছে...' : `পানি দিন (${bn(t.waterCost)})`}
              </button>
            )}

            {t.status !== 'harvested' && (
              <button
                type="button"
                className={liveCanHarvest && !adGuard?.blocked ? 'tp-btn-harvest' : 'tp-btn-harvest locked'}
                disabled={!liveCanHarvest || Boolean(adGuard?.blocked) || busyId === `harvest:${t.id}`}
                onClick={() => void handleHarvest(t)}
                title={adGuard?.blocked ? 'কয়েন পেতে অ্যাডব্লকার বন্ধ করুন' : undefined}
              >
                {liveCanHarvest ? <CheckCircle2 size={15} /> : <Coins size={15} />}
                {busyId === `harvest:${t.id}`
                  ? 'সংগ্রহ হচ্ছে...'
                  : adGuard?.blocked
                    ? 'অ্যাডব্লকার বন্ধ করুন'
                    : `Harvest (${bn(t.expectedHarvest)})`}
              </button>
            )}

            <button
              type="button"
              className="tp-btn-subtle"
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
              <Link2 size={13} /> ছবি
            </button>
          </div>

          {photoEditId === t.id && (
            <form onSubmit={(e) => void handleSavePhotoUrl(t.id, e)} className="tp-photo-form">
              <input
                type="url"
                placeholder="https://example.com/tree.jpg"
                value={photoDraft}
                onChange={(e) => setPhotoDraft(e.target.value)}
              />
              <button type="submit" className="table-btn ok">সেভ</button>
            </form>
          )}
        </div>
      </article>
    );
  };

  return (
    <div className="tp-page">
      {/* 1. Calm Hero + Top Contribution Strip */}
      <section className="tp-hero">
        <img src={TREE_HERO_IMAGE} alt="সবুজ ম্যানগ্রোভ ও বনাঞ্চল" className="tp-hero-img" />
        <div className="tp-hero-scrim" aria-hidden="true" />
        <div className="tp-hero-content">
          <div className="tp-hero-top">
            <div className="tp-hero-copy">
              <span className="tp-kicker">GreenCity বৃক্ষরোপণ</span>
              <h2>আমার অবদান</h2>
              <p>প্রকল্প বা ম্যাপে জায়গা বেছে গাছ লাগান, যত্ন নিন, আর সবুজ পৃথিবী গড়ুন।</p>
            </div>
            <div className="tp-hero-controls">
              <button
                type="button"
                className={`tp-sound-btn ${soundOn ? 'on' : ''}`}
                onClick={toggleSound}
                aria-label={soundOn ? 'সাউন্ড বন্ধ করুন' : 'সাউন্ড চালু করুন'}
              >
                {soundOn ? <Volume2 size={15} /> : <VolumeX size={15} />}
                <span>{soundOn ? 'সাউন্ড চালু' : 'মিউট'}</span>
              </button>
              <div className={`tp-balance-display ${balPop ? 'coin-pop' : ''}`}>
                <Coins size={15} />
                <span>{formatBnCoin(animBalance)}</span>
              </div>
            </div>
          </div>

          <div className="tp-contribution-strip">
            <div className="tp-stat">
              <span>মোট গাছ</span>
              <strong>{bnInt(myTrees.length)}</strong>
              <small>অ্যাপে {bnInt(virtualTrees.length)} · আসল {bnInt(realTrees.length)}</small>
            </div>
            <div className="tp-stat">
              <span>বেড়ে ওঠা গাছ</span>
              <strong>{bnInt(growingCount)}</strong>
              <small>সক্রিয় পরিচর্যায়</small>
            </div>
            <div className="tp-stat">
              <span>টানা যত্ন</span>
              <strong>{bnInt(streak.streakDays)} দিন</strong>
              <small>{streak.badgeTitle}</small>
            </div>
          </div>
        </div>
      </section>

      {onVerifyAdBlock && (
        <AdBlockBanner
          guard={adGuard}
          checking={adGuardChecking}
          onRecheck={() => void onVerifyAdBlock(false)}
          context="গাছের Harvest কয়েন আয়"
        />
      )}

      {/* 2. 7-Day Care Streak & Honor Badge (No Extra Coins) */}
      <section className="tp-streak-card" aria-label="৭ দিনের যত্ন ধারাবাহিকতা">
        <div className="tp-streak-head">
          <div>
            <h3><Award size={18} /> ৭ দিনের যত্ন ও সম্মাননা ব্যাজ</h3>
            <p>
              {streak.streakDays >= 7
                ? 'অভিনন্দন! আপনি টানা ৭ দিন গাছের যত্ন নিয়ে “সবুজ অভিভাবক” ব্যাজ অর্জন করেছেন।'
                : `“৭ দিনের সবুজ অভিভাবক” ব্যাজ পেতে আর ${bnInt(streak.daysTo7)} দিন গাছ লাগান বা পানি দিন।`}
            </p>
          </div>
          <div className="tp-badge-note">
            <strong>{streak.badgeTitle}</strong>
            <small>অতিরিক্ত কয়েন নয় · শুধু ব্যাজ</small>
          </div>
        </div>

        <div className="tp-streak-days">
          {streak.last7.map((d) => (
            <div key={d.key} className={`tp-day-cell ${d.active ? 'active' : ''}`}>
              <span className="tp-day-circle">
                {d.active ? <Check size={14} /> : <Sprout size={13} />}
              </span>
              <small>{d.label}</small>
            </div>
          ))}
        </div>
      </section>

      {/* 3. Choose Project or Map Location + Big Plant CTA */}
      <section ref={plantSectionRef} className="tp-plant-panel">
        <div className="tp-section-head">
          <div>
            <h3>বৃক্ষরোপণ প্রকল্প ও স্থান</h3>
            <p>
              {limits
                ? `আজকের বাকি Harvest বোনাস: ${bn((limits.remainingDailyBonusCents ?? 0) / 100)} / ${bn(limits.treeDailyBonusLimitCents / 100)} কয়েন`
                : 'পছন্দের প্রকল্প বা বিশ্ব ম্যাপ থেকে একটি স্থান নির্বাচন করুন।'}
            </p>
          </div>
          <div className="tp-segmented" role="tablist" aria-label="স্থান বাছাই পদ্ধতি">
            <button
              type="button"
              role="tab"
              aria-selected={pickMode === 'project'}
              className={pickMode === 'project' ? 'active' : ''}
              onClick={() => setPickMode('project')}
            >
              প্রকল্প বাছুন
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={pickMode === 'map'}
              className={pickMode === 'map' ? 'active' : ''}
              onClick={() => setPickMode('map')}
            >
              <Globe2 size={14} /> ম্যাপে বাছুন
            </button>
          </div>
        </div>

        {pickMode === 'project' ? (
          <div className="tp-project-grid">
            {projects.map((proj) => {
              const active = selectedProjectId === proj.id;
              return (
                <button
                  key={proj.id}
                  type="button"
                  className={`tp-project-card ${active ? 'selected' : ''}`}
                  onClick={() => selectProject(proj)}
                  aria-pressed={active}
                >
                  <div className="tp-project-img">
                    <ProjectThumb
                      src={proj.imageUrl}
                      alt={proj.title}
                      fallbackTitle={proj.region}
                    />
                  </div>
                  <div className="tp-project-body">
                    <div className="tp-card-meta-line">
                      <span>{proj.region}</span>
                      <span aria-hidden="true">·</span>
                      <span>{proj.speciesName || 'স্থানীয় চারা'}</span>
                    </div>
                    <h4>{proj.title}</h4>
                    <p>{proj.description}</p>
                    <div className="tp-project-select-line">
                      {active ? (
                        <>
                          <CheckCircle2 size={15} /> নির্বাচিত প্রকল্প
                        </>
                      ) : (
                        'এই প্রকল্পটি বাছাই করুন'
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="tp-map-wrap">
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

            <div className="tp-map-input-row">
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
              <div className="tp-coord-text">
                <MapPin size={13} /> {lat.toFixed(4)}°, {lng.toFixed(4)}°
              </div>
            </div>
          </div>
        )}

        <form onSubmit={handlePlant} className="tp-plant-form">
          <div className="tp-species-head">
            <h4>গাছের ধরন বাছুন</h4>
            <span>বড় হওয়ার সময় = আসল সময়ের অর্ধেক</span>
          </div>

          {species.length === 0 ? (
            <div className="info-banner">
              এখনো কোনো গাছের ধরন যুক্ত করা হয়নি। অ্যাডমিন প্যানেল → গাছ ব্যবস্থাপনা থেকে গাছের ধরন যোগ করুন।
            </div>
          ) : (
            <div className="tp-species-grid">
              {species.map((sp) => {
                const imgUrl = safeImageUrl(sp.imageUrl);
                const selected = sp.id === selectedSpeciesId;
                const estTotalSpend = sp.plantCost + sp.waterCost * sp.requiredWaters;
                return (
                  <button
                    key={sp.id}
                    type="button"
                    className={`tp-species-card ${selected ? 'active' : ''}`}
                    onClick={() => setSelectedSpeciesId(sp.id)}
                  >
                    <div className="tp-species-icon">
                      {imgUrl ? (
                        <img src={imgUrl} alt={sp.name} referrerPolicy="no-referrer" />
                      ) : (
                        <span>{sp.emoji}</span>
                      )}
                    </div>
                    <div className="tp-species-info">
                      <strong>{sp.name}</strong>
                      <div className="tp-card-meta-line">
                        <span>বীজ {bn(sp.plantCost)}</span>
                        <span aria-hidden="true">·</span>
                        <span>পানি {bn(sp.waterCost)}×{bnInt(sp.requiredWaters)}</span>
                        <span aria-hidden="true">·</span>
                        <span>{bn(sp.virtualGrowthHours)} ঘ.</span>
                      </div>
                      <small>
                        মোট খরচ {bn(estTotalSpend)} → ২× Harvest: <b>{bn(estTotalSpend * 2)}</b> কয়েন
                      </small>
                    </div>
                  </button>
                );
              })}
            </div>
          )}

          <div className="tp-cta-bar">
            <div className="tp-cta-summary">
              <strong>
                {selectedSpecies ? `${selectedSpecies.emoji} ${selectedSpecies.name}` : 'গাছের ধরন বাছুন'}
              </strong>
              <span>
                {pickMode === 'project' && selectedProject ? selectedProject.region : locationLabel}
                {selectedSpecies ? ` · বীজ ${bn(selectedSpecies.plantCost)} কয়েন` : ''}
              </span>
            </div>
            <button
              type="submit"
              className="tp-big-plant-btn"
              disabled={!selectedSpecies || busyId === 'plant' || (selectedSpecies ? user.coinBalance < selectedSpecies.plantCost : true)}
            >
              <Sprout size={19} />
              {busyId === 'plant' ? 'রোপণ হচ্ছে...' : 'গাছ লাগান'}
            </button>
          </div>
        </form>
      </section>

      {/* 4. My Garden — Strictly separated Virtual vs Real Planted Trees */}
      <section className="tp-garden-section">
        <div className="tp-section-head">
          <div>
            <h3>আমার বাগান</h3>
            <p>অ্যাপের গাছ ও বাস্তবে লাগানো গাছ আলাদা করে দেখুন।</p>
          </div>
          <div className="tp-segmented" role="tablist" aria-label="গাছের তালিকা ধরন">
            <button
              type="button"
              role="tab"
              aria-selected={gardenTab === 'virtual'}
              className={gardenTab === 'virtual' ? 'active' : ''}
              onClick={() => setGardenTab('virtual')}
            >
              অ্যাপের গাছ ({bnInt(virtualTrees.length)})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={gardenTab === 'real'}
              className={gardenTab === 'real' ? 'active' : ''}
              onClick={() => setGardenTab('real')}
            >
              আসল লাগানো গাছ ({bnInt(realTrees.length)})
            </button>
          </div>
        </div>

        {gardenTab === 'virtual' ? (
          virtualTrees.length === 0 ? (
            <div className="tp-empty-state">
              <Sprout size={32} />
              <h4>এখনো অ্যাপে কোনো গাছ লাগাননি</h4>
              <p>উপরের প্রকল্প বা ম্যাপ থেকে জায়গা বেছে “গাছ লাগান” বাটনে চাপ দিন।</p>
            </div>
          ) : (
            <div className="tp-garden-grid">
              {virtualTrees.map(renderVirtualCard)}
            </div>
          )
        ) : realTrees.length === 0 ? (
          <div className="tp-empty-state">
            <TreePine size={32} />
            <h4>এখনো কোনো আসল গাছ যুক্ত হয়নি</h4>
            <p>বাস্তবে গাছ রোপণ করা হলে অ্যাডমিন এখানে তার ছবি ও রোপণের তারিখ প্রকাশ করবেন।</p>
          </div>
        ) : (
          <div className="tp-real-grid">
            {realTrees.map((t) => {
              const proof = realProofs[t.id];
              const photo = safeImageUrl(proof?.photoUrl || t.photoUrl);
              const plantedDateLabel = formatBnDate(proof?.realPlantedDate || t.plantedAt);
              return (
                <article key={t.id} className="tp-real-card">
                  <div className="tp-real-photo">
                    <ProjectThumb src={photo} alt={`${t.name} — আসল গাছ`} fallbackTitle={t.name} />
                  </div>
                  <div className="tp-real-body">
                    <div className="tp-card-meta-line">
                      <span>বাস্তবে রোপিত</span>
                      <span aria-hidden="true">·</span>
                      <span>{t.location}</span>
                    </div>
                    <h4>{t.emoji} {t.name}</h4>
                    <div className="tp-real-date">
                      <Calendar size={14} />
                      <span>রোপণের তারিখ: <b>{plantedDateLabel}</b></span>
                    </div>
                    {typeof t.lat === 'number' && typeof t.lng === 'number' && (
                      <button
                        type="button"
                        className="tp-btn-subtle"
                        onClick={() => jumpToMapWithTree(t.id)}
                      >
                        <MapPin size={13} /> ম্যাপে অবস্থান দেখুন
                      </button>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
}
