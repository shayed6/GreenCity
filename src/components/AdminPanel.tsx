import { useCallback, useEffect, useState, type FormEvent } from 'react';
import {
  Users, Coins, Wallet, CheckCircle2, XCircle, Plus, Trash2, RefreshCw, Calculator,
  BookOpen, SlidersHorizontal, TreePine, Link2, UserPlus, Sparkles, Database, Footprints,
  Tv, Upload, Download
} from 'lucide-react';
import {
  adminAddQuiz,
  adminBulkImportTvChannels,
  adminDeleteQuiz,
  adminDeleteTreeProject,
  adminDeleteTvChannel,
  adminExecuteMonthlyShare,
  adminGetOverview,
  adminGetSettings,
  adminListAllTrees,
  adminListLedgers,
  adminListMonthlyShares,
  adminListQuiz,
  adminListRedemptions,
  adminListReferrals,
  adminListTvChannels,
  adminListUsers,
  adminListWalkingUsers,
  adminListXpConversions,
  adminPreviewMonthlyShare,
  adminResetTestCoins,
  adminReviewRedemption,
  adminReviewReferral,
  adminReviewXpConversion,
  adminSaveRealTreeProof,
  adminSaveSettings,
  adminSaveSpecies,
  adminSaveTreeProject,
  adminSaveTvChannel,
  adminSeedDefaults,
  adminSeedVerifiedTvChannels,
  adminToggleBan,
  adminToggleWalkingBlock,
  adminUpdateTree,
  listTreeSpecies,
  loadTreeHubMeta,
} from '../lib/firestore';
import { TV_CATEGORIES, VERIFIED_TV_SEEDS, parseTvCsv } from '../data/tvCatalog';
import {
  REFERRAL_BONUS_CENTS,
  REFERRAL_THRESHOLD_CENTS,
  type AdminLedgerData,
  type AdminOverview,
  type AdminQuizQuestion,
  type AdminSettings,
  type AdminTreeItem,
  type MonthlySharePreview,
  type MonthlyShareRecord,
  type PlantationProject,
  type RedemptionItem,
  type ReferralRecord,
  type TreeSpecies,
  type TvChannel,
  type UserProfile,
  type WalkingProfile,
  type XpConversionRequest,
} from '../types';

const bn = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 2 }).format(n);
const bnInt = (n: number) => new Intl.NumberFormat('bn-BD', { maximumFractionDigits: 0 }).format(n);

interface Props {
  adminUid: string;
  notify: (s: string) => void;
  onRefreshMe: () => Promise<void>;
  onConfigUpdated?: () => Promise<void>;
}

type AdminTab = 'overview' | 'users' | 'trees' | 'walkinghub' | 'xp' | 'tv' | 'referrals' | 'monthly' | 'ledger' | 'settings' | 'recharges' | 'quiz';

export function AdminPanel({ adminUid, notify, onRefreshMe, onConfigUpdated }: Props) {
  const [tab, setTab] = useState<AdminTab>('overview');
  const [overview, setOverview] = useState<AdminOverview | null>(null);
  const [usersList, setUsersList] = useState<UserProfile[]>([]);
  const [walkingUsers, setWalkingUsers] = useState<WalkingProfile[]>([]);
  const [walkingOnlyFlagged, setWalkingOnlyFlagged] = useState(false);
  const [xpRequests, setXpRequests] = useState<XpConversionRequest[]>([]);
  const [xpFilter, setXpFilter] = useState<'all' | 'pending' | 'approved' | 'rejected'>('pending');
  const [xpNotes, setXpNotes] = useState<Record<string, string>>({});
  const [xpBusyId, setXpBusyId] = useState<string | null>(null);
  // Live TV admin state
  const [tvList, setTvList] = useState<TvChannel[]>([]);
  const [tvFilter, setTvFilter] = useState<'all' | 'verified' | 'missing' | 'disabled'>('all');
  const [editingTvId, setEditingTvId] = useState<string | null>(null);
  const [tvTitle, setTvTitle] = useState('');
  const [tvCategory, setTvCategory] = useState<string>(TV_CATEGORIES[0]);
  const [tvEmoji, setTvEmoji] = useState('📺');
  const [tvUrl, setTvUrl] = useState('');
  const [tvEnabled, setTvEnabled] = useState(true);
  const [tvCsvText, setTvCsvText] = useState('');
  const [tvBusy, setTvBusy] = useState(false);
  const [ledger, setLedger] = useState<AdminLedgerData | null>(null);
  const [ledgerUserFilter, setLedgerUserFilter] = useState('');
  const [rewardSettings, setRewardSettings] = useState<AdminSettings | null>(null);
  const [recharges, setRecharges] = useState<RedemptionItem[]>([]);
  const [referrals, setReferrals] = useState<ReferralRecord[]>([]);
  const [questions, setQuestions] = useState<AdminQuizQuestion[]>([]);
  const [loading, setLoading] = useState(false);

  // Monthly 50/30/20 revenue share state
  const [month, setMonth] = useState('');
  const [revenueBdt, setRevenueBdt] = useState('');
  const [sharePreview, setSharePreview] = useState<MonthlySharePreview | null>(null);
  const [shareHistory, setShareHistory] = useState<MonthlyShareRecord[]>([]);
  const [shareBusy, setShareBusy] = useState(false);

  // Tree plantation admin state
  const [treeSpeciesList, setTreeSpeciesList] = useState<TreeSpecies[]>([]);
  const [plantedTrees, setPlantedTrees] = useState<AdminTreeItem[]>([]);
  const [dailyBonusCap, setDailyBonusCap] = useState('2000');
  const [perTreeBonusCap, setPerTreeBonusCap] = useState('1000');
  const [editingSpeciesId, setEditingSpeciesId] = useState<string | null>(null);
  const [spName, setSpName] = useState('');
  const [spEmoji, setSpEmoji] = useState('🌱');
  const [spDesc, setSpDesc] = useState('');
  const [spPlantCost, setSpPlantCost] = useState('200');
  const [spWaterCost, setSpWaterCost] = useState('25');
  const [spReqWaters, setSpReqWaters] = useState('4');
  const [spRealHours, setSpRealHours] = useState('48');
  const [spCooldownMin, setSpCooldownMin] = useState('60');
  const [spImageUrl, setSpImageUrl] = useState('');
  const [spActive, setSpActive] = useState(true);
  const [treePhotoDrafts, setTreePhotoDrafts] = useState<Record<string, string>>({});
  const [treeDateDrafts, setTreeDateDrafts] = useState<Record<string, string>>({});

  // Tree plantation projects state
  const [projectsList, setProjectsList] = useState<PlantationProject[]>([]);
  const [editingProjId, setEditingProjId] = useState<string | null>(null);
  const [projTitle, setProjTitle] = useState('');
  const [projRegion, setProjRegion] = useState('');
  const [projCountry, setProjCountry] = useState('BD');
  const [projSpeciesId, setProjSpeciesId] = useState('');
  const [projSpeciesName, setProjSpeciesName] = useState('');
  const [projLat, setProjLat] = useState('23.8103');
  const [projLng, setProjLng] = useState('90.4125');
  const [projImageUrl, setProjImageUrl] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projActive, setProjActive] = useState(true);

  // Settings state
  const [sQuizLimit, setSQuizLimit] = useState('100');
  const [sRate, setSRate] = useState('100');
  const [sMinRecharge, setSMinRecharge] = useState('20');
  const [sTestAds, setSTestAds] = useState(true);
  const [resetBusy, setResetBusy] = useState(false);
  const [seedBusy, setSeedBusy] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);

  // New quiz form
  const [qCat, setQCat] = useState('পরিবেশ ও প্রকৃতি');
  const [qText, setQText] = useState('');
  const [qOpts, setQOpts] = useState(['', '', '', '']);
  const [qCorrect, setQCorrect] = useState(0);
  const [qExp, setQExp] = useState('');

  const loadTab = useCallback(async (active: AdminTab, userIdOverride?: string) => {
    setLoading(true);
    try {
      if (active === 'overview') {
        const d = await adminGetOverview();
        setOverview(d);
        setMonth((m) => m || d.currentMonth);
      } else if (active === 'users') {
        setUsersList(await adminListUsers());
      } else if (active === 'trees') {
        const [spList, tList, st, hubMeta] = await Promise.all([
          listTreeSpecies(false),
          adminListAllTrees(),
          adminGetSettings(),
          loadTreeHubMeta(),
        ]);
        setTreeSpeciesList(spList);
        setPlantedTrees(tList);
        setProjectsList(hubMeta.projects);
        setDailyBonusCap(String(st.treeDailyBonusLimitCents));
        setPerTreeBonusCap(String(st.treeMaxBonusPerTreeCents));
        setRewardSettings(st);
        const drafts: Record<string, string> = {};
        const dates: Record<string, string> = {};
        for (const tr of tList) {
          const proof = hubMeta.proofs[tr.id];
          drafts[tr.id] = proof?.photoUrl || tr.photoUrl || '';
          dates[tr.id] = proof?.realPlantedDate || (tr.isRealPlanted ? tr.plantedAt.slice(0, 10) : '');
        }
        setTreePhotoDrafts(drafts);
        setTreeDateDrafts(dates);
      } else if (active === 'referrals') {
        setReferrals(await adminListReferrals());
      } else if (active === 'monthly') {
        const [ov, hist] = await Promise.all([adminGetOverview(), adminListMonthlyShares()]);
        setOverview(ov);
        setMonth((m) => m || ov.currentMonth);
        setShareHistory(hist);
      } else if (active === 'ledger') {
        const targetUid = userIdOverride !== undefined ? userIdOverride : ledgerUserFilter;
        const [uRes, lRes] = await Promise.all([
          adminListUsers(),
          adminListLedgers(targetUid || undefined),
        ]);
        setUsersList(uRes);
        setLedger(lRes);
      } else if (active === 'settings') {
        const s = await adminGetSettings();
        setRewardSettings(s);
        setSQuizLimit(String(s.quizDailyLimit));
        setSRate(String(s.coinsPerBdt));
        setSMinRecharge(String(s.minRechargeBdt));
        setDailyBonusCap(String(s.treeDailyBonusLimitCents));
        setPerTreeBonusCap(String(s.treeMaxBonusPerTreeCents));
        setSTestAds(s.testAdsEnabled);
      } else if (active === 'recharges') {
        setRecharges(await adminListRedemptions());
      } else if (active === 'quiz') {
        setQuestions(await adminListQuiz());
      } else if (active === 'walkinghub') {
        setWalkingUsers(await adminListWalkingUsers());
      } else if (active === 'xp') {
        setXpRequests(await adminListXpConversions());
      } else if (active === 'tv') {
        setTvList(await adminListTvChannels());
      }
    } catch (e) {
      notify(e instanceof Error ? e.message : 'অ্যাডমিন ডেটা লোড করা যায়নি');
    } finally {
      setLoading(false);
    }
  }, [notify, ledgerUserFilter]);

  useEffect(() => {
    void loadTab(tab);
  }, [tab, loadTab]);

  const toggleBan = async (u: UserProfile) => {
    try {
      await adminToggleBan(u.id, !u.isBanned);
      notify(u.isBanned ? 'ব্যবহারকারী পুনরায় সক্রিয় হয়েছে' : 'ব্যবহারকারী স্থগিত করা হয়েছে');
      await loadTab('users');
    } catch (e) {
      notify(e instanceof Error ? e.message : 'আপডেট ব্যর্থ');
    }
  };

  const openUserLedger = (userId: string) => {
    setLedgerUserFilter(userId);
    setTab('ledger');
  };

  const saveRewardSettings = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveSettings({
        dailyCheckinCoinCents: 25,
        quizRewardCoinCents: 50,
        quizDailyLimit: Number(sQuizLimit),
        coinsPerBdt: Number(sRate),
        minRechargeBdt: Number(sMinRecharge),
        treeDailyBonusLimitCents: Number(dailyBonusCap),
        treeMaxBonusPerTreeCents: Number(perTreeBonusCap),
        testAdsEnabled: sTestAds,
      });
      notify('সেটিংস সংরক্ষিত হয়েছে');
      if (onConfigUpdated) await onConfigUpdated();
      await loadTab('settings');
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সেটিংস সংরক্ষণ ব্যর্থ');
    }
  };

  const handleResetTestCoins = async () => {
    setResetBusy(true);
    try {
      const res = await adminResetTestCoins();
      setConfirmReset(false);
      notify(`রিসেট সম্পন্ন: ${bnInt(res.resetUsers)} জন ইউজারের ${bn(res.wipedCoinsCents / 100)} টেস্ট কয়েন মুছে ফেলা হয়েছে`);
      await onRefreshMe();
      await loadTab('settings');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'টেস্ট কয়েন রিসেট ব্যর্থ');
    } finally {
      setResetBusy(false);
    }
  };

  const handleSeedDefaults = async () => {
    setSeedBusy(true);
    try {
      await adminSeedDefaults();
      notify('ডিফল্ট গাছ, কুইজ, ডোনেশন সংস্থা, টিভি চ্যানেল ও সেটিংস সিড সম্পন্ন!');
      if (onConfigUpdated) await onConfigUpdated();
      await loadTab(tab);
    } catch (err) {
      notify(err instanceof Error ? err.message : 'সিড ব্যর্থ');
    } finally {
      setSeedBusy(false);
    }
  };

  const handleReferralReview = async (rec: ReferralRecord, status: 'approved' | 'rejected') => {
    try {
      await adminReviewReferral(adminUid, rec.friendUid, status);
      notify(
        status === 'approved'
          ? `অনুমোদিত! রেফারকারী +${bn(REFERRAL_BONUS_CENTS / 100)} কয়েন পেয়েছেন`
          : 'রেফারেলটি বাতিল করা হয়েছে'
      );
      await loadTab('referrals');
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'রেফারেল যাচাই ব্যর্থ');
    }
  };

  const handlePreviewShare = async (e: FormEvent) => {
    e.preventDefault();
    setShareBusy(true);
    try {
      const pv = await adminPreviewMonthlyShare(Number(revenueBdt));
      setSharePreview(pv);
      notify(`হিসাব প্রস্তুত: ৫০% ইউজার ৳${bn(pv.poolBdt)} • ৩০% কার্বন ৳${bn(pv.carbonPoolBdt)} • ২০% সার্ভার ৳${bn(pv.opsPoolBdt)}`);
    } catch (err) {
      setSharePreview(null);
      notify(err instanceof Error ? err.message : 'হিসাব তৈরি করা যায়নি');
    } finally {
      setShareBusy(false);
    }
  };

  const handleApproveShare = async () => {
    if (!sharePreview || !month) return;
    setShareBusy(true);
    try {
      const rec = await adminExecuteMonthlyShare(adminUid, month, Number(revenueBdt));
      notify(`${rec.monthKey} মাসের ৫০% ইউজার ভাগ সম্পন্ন: ৳${bn(rec.distributedBdt)} বিতরণ হয়েছে`);
      setSharePreview(null);
      setRevenueBdt('');
      await loadTab('monthly');
      await onRefreshMe();
    } catch (err) {
      notify(err instanceof Error ? err.message : 'মাসিক ভাগ অনুমোদন ব্যর্থ');
    } finally {
      setShareBusy(false);
    }
  };

  const reviewRecharge = async (r: RedemptionItem, status: 'approved' | 'paid' | 'rejected') => {
    try {
      await adminReviewRedemption(
        r,
        status,
        status === 'rejected' ? 'যাচাইয়ে বাতিল (টাকা রিফান্ড)' : `Admin marked ${status}`
      );
      notify(`রিচার্জ স্ট্যাটাস: ${status}`);
      await loadTab('recharges');
      await onRefreshMe();
    } catch (e) {
      notify(e instanceof Error ? e.message : 'আপডেট ব্যর্থ');
    }
  };

  const addQuestion = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminAddQuiz({ category: qCat, question: qText, options: qOpts, correctIndex: qCorrect, explanation: qExp });
      notify('নতুন কুইজ প্রশ্ন যুক্ত হয়েছে');
      setQText('');
      setQOpts(['', '', '', '']);
      setQExp('');
      await loadTab('quiz');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'প্রশ্ন যোগ করা যায়নি');
    }
  };

  const removeQuestion = async (id: string) => {
    try {
      await adminDeleteQuiz(id);
      notify('প্রশ্নটি মুছে ফেলা হয়েছে');
      await loadTab('quiz');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'ব্যর্থ');
    }
  };

  const resetSpeciesForm = () => {
    setEditingSpeciesId(null);
    setSpName('');
    setSpEmoji('🌱');
    setSpDesc('');
    setSpPlantCost('200');
    setSpWaterCost('25');
    setSpReqWaters('4');
    setSpRealHours('48');
    setSpCooldownMin('60');
    setSpImageUrl('');
    setSpActive(true);
  };

  const startEditSpecies = (sp: TreeSpecies) => {
    setEditingSpeciesId(sp.id);
    setSpName(sp.name);
    setSpEmoji(sp.emoji);
    setSpDesc(sp.description);
    setSpPlantCost(String(sp.plantCostCents));
    setSpWaterCost(String(sp.waterCostCents));
    setSpReqWaters(String(sp.requiredWaters));
    setSpRealHours(String(sp.realGrowthHours));
    setSpCooldownMin(String(sp.waterCooldownMinutes));
    setSpImageUrl(sp.imageUrl || '');
    setSpActive(sp.isActive !== false);
  };

  const saveTreeLimits = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const cur = rewardSettings || (await adminGetSettings());
      await adminSaveSettings({
        dailyCheckinCoinCents: 25,
        quizRewardCoinCents: 50,
        quizDailyLimit: cur.quizDailyLimit,
        coinsPerBdt: cur.coinsPerBdt,
        minRechargeBdt: cur.minRechargeBdt,
        treeDailyBonusLimitCents: Number(dailyBonusCap),
        treeMaxBonusPerTreeCents: Number(perTreeBonusCap),
        testAdsEnabled: cur.testAdsEnabled,
      });
      notify('গাছের বোনাস সীমা সংরক্ষিত হয়েছে');
      await loadTab('trees');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'বোনাস সীমা সংরক্ষণ ব্যর্থ');
    }
  };

  const saveSpecies = async (e: FormEvent) => {
    e.preventDefault();
    try {
      await adminSaveSpecies(editingSpeciesId, {
        name: spName,
        emoji: spEmoji,
        description: spDesc,
        plantCostCents: Number(spPlantCost),
        waterCostCents: Number(spWaterCost),
        requiredWaters: Number(spReqWaters),
        realGrowthHours: Number(spRealHours),
        waterCooldownMinutes: Number(spCooldownMin),
        imageUrl: spImageUrl.trim() || null,
        isActive: spActive,
      });
      notify(editingSpeciesId ? 'গাছের ধরন আপডেট হয়েছে' : 'নতুন গাছের ধরন যুক্ত হয়েছে');
      resetSpeciesForm();
      await loadTab('trees');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'গাছের ধরন সংরক্ষণ ব্যর্থ');
    }
  };

  const resetProjectForm = () => {
    setEditingProjId(null);
    setProjTitle('');
    setProjRegion('');
    setProjCountry('BD');
    setProjSpeciesId('');
    setProjSpeciesName('');
    setProjLat('23.8103');
    setProjLng('90.4125');
    setProjImageUrl('');
    setProjDesc('');
    setProjActive(true);
  };

  const startEditProject = (p: PlantationProject) => {
    setEditingProjId(p.id);
    setProjTitle(p.title);
    setProjRegion(p.region);
    setProjCountry(p.countryCode || 'BD');
    setProjSpeciesId(p.speciesId || '');
    setProjSpeciesName(p.speciesName || '');
    setProjLat(String(p.lat));
    setProjLng(String(p.lng));
    setProjImageUrl(p.imageUrl || '');
    setProjDesc(p.description || '');
    setProjActive(p.isActive !== false);
  };

  const saveProject = async (e: FormEvent) => {
    e.preventDefault();
    try {
      const matchedSp = treeSpeciesList.find((s) => s.id === projSpeciesId);
      await adminSaveTreeProject(editingProjId, {
        title: projTitle,
        region: projRegion,
        countryCode: projCountry,
        speciesId: projSpeciesId,
        speciesName: projSpeciesName.trim() || matchedSp?.name || 'দেশি চারা',
        description: projDesc,
        imageUrl: projImageUrl.trim() || null,
        lat: Number(projLat),
        lng: Number(projLng),
        isActive: projActive,
      });
      notify(editingProjId ? 'বৃক্ষরোপণ প্রকল্প আপডেট হয়েছে' : 'নতুন বৃক্ষরোপণ প্রকল্প যুক্ত হয়েছে');
      resetProjectForm();
      await loadTab('trees');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'প্রকল্প সংরক্ষণ ব্যর্থ');
    }
  };

  const removeProject = async (projectId: string) => {
    try {
      await adminDeleteTreeProject(projectId);
      notify('প্রকল্প মুছে ফেলা হয়েছে');
      if (editingProjId === projectId) resetProjectForm();
      await loadTab('trees');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'প্রকল্প মুছতে ব্যর্থ');
    }
  };

  const updatePlantedTree = async (
    tree: AdminTreeItem,
    patch: { isRealPlanted?: boolean; photoUrl?: string | null; realPlantedDate?: string | null }
  ) => {
    try {
      const treePatch: { isRealPlanted?: boolean; photoUrl?: string | null } = {};
      if (patch.isRealPlanted !== undefined) treePatch.isRealPlanted = patch.isRealPlanted;
      if (patch.photoUrl !== undefined) treePatch.photoUrl = patch.photoUrl;
      if (Object.keys(treePatch).length > 0) {
        await adminUpdateTree(tree.id, treePatch);
      }
      if (patch.realPlantedDate !== undefined || patch.photoUrl !== undefined || patch.isRealPlanted) {
        const nextPhoto = patch.photoUrl !== undefined ? patch.photoUrl : (treePhotoDrafts[tree.id] || '').trim() || tree.photoUrl || null;
        const nextDate = patch.realPlantedDate !== undefined
          ? patch.realPlantedDate
          : (treeDateDrafts[tree.id] || '').trim() || new Date().toISOString().slice(0, 10);
        await adminSaveRealTreeProof(tree.id, {
          realPlantedDate: nextDate || null,
          photoUrl: nextPhoto,
        });
      }
      notify('গাছের তথ্য আপডেট হয়েছে');
      await loadTab('trees');
    } catch (err) {
      notify(err instanceof Error ? err.message : 'আপডেট ব্যর্থ');
    }
  };

  return (
    <>
      <div className="page-head">
        <div>
          <span className="eyebrow">পরিচালনা প্যানেল</span>
          <h2>অ্যাডমিন প্যানেল</h2>
          <p>ব্যবহারকারী, গাছ, রেফারেল অনুমোদন, মাসিক ৫০/৩০/২০ আয় ভাগ, টেস্ট কয়েন রিসেট ও কুইজ ব্যাংক।</p>
        </div>
        <button className="primary-btn" onClick={() => void loadTab(tab)} disabled={loading}>
          <RefreshCw size={15} /> রিফ্রেশ
        </button>
      </div>

      <div className="filter-tabs admin-tabs">
        {([
          ['overview', 'ওভারভিউ'],
          ['users', 'ব্যবহারকারী'],
          ['trees', 'গাছ ব্যবস্থাপনা'],
          ['walkinghub', 'Walkinghub'],
          ['xp', 'XP কনভার্ট'],
          ['tv', 'লাইভ টিভি'],
          ['referrals', 'রেফারেল অনুমোদন'],
          ['monthly', 'মাসিক ৫০/৩০/২০'],
          ['ledger', 'কয়েনের ইতিহাস'],
          ['settings', 'সেটিংস ও রিসেট'],
          ['recharges', 'রিচার্জ কিউ'],
          ['quiz', 'কুইজ ব্যাংক'],
        ] as [AdminTab, string][]).map(([id, label]) => (
          <button key={id} className={tab === id ? 'active' : ''} onClick={() => setTab(id)}>
            {label}
          </button>
        ))}
      </div>

      {tab === 'xp' && (
        <div className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">XP → কয়েন অনুরোধ</span>
              <h3><Sparkles size={17} /> XP কনভার্ট অনুমোদন কিউ</h3>
              <p>প্রতি ১,০০,০০০ XP = ৫০০ কয়েন। অনুমোদন করলে কয়েন যোগ হবে ও coin ledger-এ লেখা হবে; বাতিল করলে XP ফেরত যাবে।</p>
            </div>
            <div className="walk-admin-filters">
              {([
                ['pending', 'অপেক্ষমাণ'],
                ['approved', 'অনুমোদিত'],
                ['rejected', 'বাতিল'],
                ['all', 'সব'],
              ] as const).map(([fId, fLabel]) => (
                <button
                  key={fId}
                  type="button"
                  className={`table-btn ${xpFilter === fId ? 'ok' : ''}`}
                  onClick={() => setXpFilter(fId)}
                >
                  {fLabel}
                </button>
              ))}
            </div>
          </div>

          {(() => {
            const visible = xpFilter === 'all' ? xpRequests : xpRequests.filter((r) => r.status === xpFilter);
            if (visible.length === 0) {
              return <p className="muted" style={{ marginTop: 14 }}>এই ফিল্টারে কোনো XP কনভার্ট অনুরোধ নেই।</p>;
            }
            return (
              <div className="admin-table-wrap" style={{ marginTop: 14 }}>
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ইউজার</th>
                      <th>পরিমাণ</th>
                      <th>অবস্থা</th>
                      <th>নোট</th>
                      <th>পদক্ষেপ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((req) => (
                      <tr key={req.id}>
                        <td><b>{req.userName}</b><br /><small>{req.userEmail}</small></td>
                        <td>
                          <b>{bnInt(req.xpAmount)} XP</b>
                          <br />
                          <small>→ {bn(req.coins)} কয়েন</small>
                        </td>
                        <td>
                          <span className={`status-pill ${req.status === 'approved' ? 'paid' : req.status === 'rejected' ? 'rejected' : 'pending'}`}>
                            {req.status === 'approved' ? 'অনুমোদিত' : req.status === 'rejected' ? 'বাতিল (XP ফেরত)' : 'অপেক্ষমাণ'}
                          </span>
                        </td>
                        <td>
                          {req.status === 'pending' ? (
                            <input
                              type="text"
                              placeholder="ঐচ্ছিক মন্তব্য"
                              value={xpNotes[req.id] ?? ''}
                              onChange={(e) => setXpNotes((prev) => ({ ...prev, [req.id]: e.target.value }))}
                              maxLength={160}
                              style={{ width: '100%', minWidth: 140, padding: '6px 8px', borderRadius: 8, border: '1px solid #d7e8dc', fontSize: 12 }}
                            />
                          ) : (
                            <small>{req.adminNote || '—'}</small>
                          )}
                        </td>
                        <td>
                          {req.status === 'pending' ? (
                            <div className="action-cell">
                              <button
                                type="button"
                                className="table-btn ok"
                                disabled={xpBusyId === req.id}
                                onClick={async () => {
                                  setXpBusyId(req.id);
                                  try {
                                    await adminReviewXpConversion(req.id, 'approved', xpNotes[req.id] || '');
                                    notify(`অনুমোদিত! +${bn(req.coins)} কয়েন যোগ হয়েছে এবং ledger-এ নথিভুক্ত হয়েছে।`);
                                    await loadTab('xp');
                                    await onRefreshMe();
                                  } catch (err) {
                                    notify(err instanceof Error ? err.message : 'অনুমোদন ব্যর্থ');
                                  } finally {
                                    setXpBusyId(null);
                                  }
                                }}
                              >
                                <CheckCircle2 size={13} /> অনুমোদন
                              </button>
                              <button
                                type="button"
                                className="table-btn bad"
                                disabled={xpBusyId === req.id}
                                onClick={async () => {
                                  setXpBusyId(req.id);
                                  try {
                                    await adminReviewXpConversion(req.id, 'rejected', xpNotes[req.id] || '');
                                    notify(`অনুরোধ বাতিল হয়েছে; ${bnInt(req.xpAmount)} XP ইউজারকে ফেরত দেওয়া হয়েছে।`);
                                    await loadTab('xp');
                                  } catch (err) {
                                    notify(err instanceof Error ? err.message : 'বাতিল ব্যর্থ');
                                  } finally {
                                    setXpBusyId(null);
                                  }
                                }}
                              >
                                <XCircle size={13} /> বাতিল
                              </button>
                            </div>
                          ) : (
                            <small>{req.ledgerId ? `Ledger: ${req.ledgerId}` : 'XP ফেরত'}</small>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </div>
      )}

      {tab === 'overview' && overview && (
        <>
          <div className="stats-grid admin-stats">
            <div className="stat-card">
              <div className="stat-top"><span>মোট ব্যবহারকারী</span><span className="stat-icon blue"><Users size={18} /></span></div>
              <strong>{bn(overview.stats.totalUsers)}</strong>
              <div className="stat-foot">নিবন্ধিত সদস্য</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>প্রচলিত কয়েন</span><span className="stat-icon gold"><Coins size={18} /></span></div>
              <strong>{bn(overview.stats.circulatingCoins)}</strong>
              <div className="stat-foot">সকল সদস্যের মোট ব্যালেন্স</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>টাকা দায় (BDT)</span><span className="stat-icon mint"><Wallet size={18} /></span></div>
              <strong>৳{bn(overview.stats.totalBdtLiabilities)}</strong>
              <div className="stat-foot">পেন্ডিং রিচার্জ: {bn(overview.stats.pendingRecharges)}</div>
            </div>
            <div className="stat-card">
              <div className="stat-top"><span>যোগ্য রেফারেল</span><span className="stat-icon green"><UserPlus size={18} /></span></div>
              <strong>{bn(overview.stats.eligibleReferrals)}</strong>
              <div className="stat-foot">মোট পেন্ডিং রেফারেল: {bn(overview.stats.pendingReferrals)}</div>
            </div>
          </div>

          <div className="panel admin-readiness">
            <h3>অ্যাপের অবস্থা ও সারাংশ</h3>
            <div className="mini-stat"><span>সেবার অবস্থা</span><b className="green-text">সক্রিয়</b></div>
            <div className="mini-stat"><span>টেস্ট অ্যাড মোড</span><b className={overview.testAdsEnabled ? 'red-text' : 'green-text'}>{overview.testAdsEnabled ? 'চালু (লঞ্চের আগে টেস্ট কয়েন মুছুন)' : 'বন্ধ (রিয়েল মোড)'}</b></div>
            <div className="mini-stat"><span>বাংলাদেশ তারিখ</span><b>{overview.bdToday}</b></div>
            <div className="mini-stat"><span>মোট ডোনেশন</span><b>৳{bn(overview.stats.totalDonationsBdt)}</b></div>
            <div className="mini-stat"><span>ডিফল্ট ডাটা</span>
              <button className="table-btn ok" disabled={seedBusy} onClick={() => void handleSeedDefaults()}>
                <Database size={13} /> {seedBusy ? 'সিড হচ্ছে...' : 'ডিফল্ট ডাটা সিড করুন'}
              </button>
            </div>
          </div>
        </>
      )}

      {tab === 'users' && (
        <div className="panel">
          <h3>নিবন্ধিত ব্যবহারকারী ({bn(usersList.length)})</h3>
          {usersList.length === 0 && <p className="muted">এখনো কোনো ব্যবহারকারী নেই।</p>}
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead>
                <tr>
                  <th>নাম / ইমেইল</th>
                  <th>মোট অর্জন</th>
                  <th>কয়েন ব্যালেন্স</th>
                  <th>টাকা</th>
                  <th>অবস্থা</th>
                  <th>অ্যাকশন</th>
                </tr>
              </thead>
              <tbody>
                {usersList.map((u) => (
                  <tr key={u.id}>
                    <td><b>{u.name}</b><br /><small>{u.email}</small></td>
                    <td><b>{bn(u.totalEarnedBalance)}</b><br /><small>কোড: {u.referralCode}</small></td>
                    <td><b>{bn(u.coinBalance)}</b><br /><small>{bnInt(u.coinCents)} একক</small></td>
                    <td>৳{bn(u.bdtBalance)}</td>
                    <td><span className={`status-pill ${u.isBanned ? 'rejected' : 'paid'}`}>{u.isBanned ? 'স্থগিত' : 'সক্রিয়'}</span></td>
                    <td className="action-cell">
                      <button className="table-btn" onClick={() => openUserLedger(u.id)}>
                        <BookOpen size={13} /> ইতিহাস
                      </button>
                      <button className={`table-btn ${u.isBanned ? 'ok' : 'danger'}`} onClick={() => void toggleBan(u)}>
                        {u.isBanned ? 'আনব্লক' : 'ব্লক'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'referrals' && (
        <div className="panel">
          <span className="eyebrow">REFERRAL APPROVAL • 5,000 COINS → +500 BONUS (ONCE)</span>
          <h3><UserPlus size={17} /> রেফারেল অনুমোদন তালিকা ({bn(referrals.length)})</h3>
          <p className="muted">বন্ধু মোট ৫,০০০ কয়েন অর্জন করলেই অনুমোদনের জন্য প্রস্তুত হবে। অনুমোদন দিলে রেফারকারী একবারই ৫০০ কয়েন পাবেন।</p>
          {referrals.length === 0 ? (
            <p className="muted mt-12">এখনো কোনো রেফারেল রেকর্ড নেই।</p>
          ) : (
            <div className="admin-table-wrap">
              <table className="admin-table">
                <thead>
                  <tr>
                    <th>বন্ধু</th>
                    <th>কোড</th>
                    <th>বন্ধুর মোট অর্জন (৫,০০০ লক্ষ্য)</th>
                    <th>অবস্থা</th>
                    <th>অ্যাকশন</th>
                  </tr>
                </thead>
                <tbody>
                  {referrals.map((r) => {
                    const pct = Math.min(100, Math.round((r.friendTotalEarnedCents / REFERRAL_THRESHOLD_CENTS) * 100));
                    return (
                      <tr key={r.id}>
                        <td><b>{r.friendName}</b><br /><small>রেফারকারী ID: {r.referrerUid.slice(0, 8)}…</small></td>
                        <td><span className="tag">{r.codeUsed}</span></td>
                        <td style={{ minWidth: 160 }}>
                          <b>{bn(r.friendTotalEarnedCents / 100)} / ৫,০০০ কয়েন ({bn(pct)}%)</b>
                          <div className="progress progress-mini progress-animated" style={{ margin: '5px 0 0' }}>
                            <i style={{ width: `${pct}%` }} />
                          </div>
                        </td>
                        <td>
                          <span className={`status-pill ${r.status === 'approved' ? 'paid' : r.status === 'rejected' ? 'rejected' : r.eligibleForApproval ? 'approved' : 'pending'}`}>
                            {r.status === 'approved' ? 'অনুমোদিত' : r.status === 'rejected' ? 'বাতিল' : r.eligibleForApproval ? 'অনুমোদনযোগ্য' : 'অপেক্ষমাণ'}
                          </span>
                        </td>
                        <td className="action-cell">
                          {r.status === 'pending' && (
                            <>
                              <button
                                className="table-btn ok"
                                disabled={!r.eligibleForApproval}
                                onClick={() => void handleReferralReview(r, 'approved')}
                              >
                                <CheckCircle2 size={13} /> অনুমোদন (+৫০০)
                              </button>
                              <button
                                className="table-btn danger"
                                onClick={() => void handleReferralReview(r, 'rejected')}
                              >
                                <XCircle size={13} /> বাতিল
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {tab === 'monthly' && (() => {
        const liveRevPaisa = Math.round(Number(revenueBdt || 0) * 100);
        const hasLiveRev = Number.isFinite(liveRevPaisa) && liveRevPaisa >= 100;
        const liveUserPaisa = hasLiveRev ? Math.floor((liveRevPaisa * 50) / 100) : 0;
        const liveCarbonPaisa = hasLiveRev ? Math.floor((liveRevPaisa * 30) / 100) : 0;
        const liveOpsPaisa = hasLiveRev ? liveRevPaisa - liveUserPaisa - liveCarbonPaisa : 0;

        return (
        <div className="admin-trees-stack">
          <div className="panel">
            <span className="eyebrow">MONTHLY 50 / 30 / 20 REVENUE SHARE • IMMUTABLE PER MONTH</span>
            <h3><Calculator size={17} /> মাসিক আয় লিখুন ও ৫০/৩০/২০ ভাগ দেখুন</h3>
            <p className="muted">মাসিক মোট আয় (৳) লিখলেই তিনটি ভাগ (৫০% ইউজার, ৩০% কার্বন ও বৃক্ষরোপণ, ২০% রক্ষণাবেক্ষণ ও সার্ভার) দেখাবে। কয়েন অনুযায়ী শুধু ৫০% ইউজার পুল বণ্টন হবে এবং একই মাস (YYYY-MM) কখনোই দুবার ভাগ হবে না।</p>
            <form onSubmit={handlePreviewShare} className="gc-form admin-form">
              <div className="admin-row-2">
                <label>
                  <span>মাস (YYYY-MM)</span>
                  <input type="text" value={month} onChange={(e) => setMonth(e.target.value)} pattern="\d{4}-(0[1-9]|1[0-2])" required />
                </label>
                <label>
                  <span>মোট মাসিক আয় (৳ BDT)</span>
                  <input type="number" min={1} step="0.01" value={revenueBdt} onChange={(e) => setRevenueBdt(e.target.value)} placeholder="যেমন: 10000" required />
                </label>
              </div>

              {hasLiveRev && (
                <div className="revenue-live-split">
                  <div className="revenue-split-cards">
                    <div className="split-stat user">
                      <span>৫০% পাবেন ইউজাররা (বণ্টনযোগ্য)</span>
                      <b>৳{bn(liveUserPaisa / 100)}</b>
                    </div>
                    <div className="split-stat carbon">
                      <span>৩০% কার্বন ও বৃক্ষরোপণ</span>
                      <b>৳{bn(liveCarbonPaisa / 100)}</b>
                    </div>
                    <div className="split-stat ops">
                      <span>২০% রক্ষণাবেক্ষণ ও সার্ভার</span>
                      <b>৳{bn(liveOpsPaisa / 100)}</b>
                    </div>
                  </div>
                  <div className="revenue-split-bar" aria-hidden="true">
                    <span className="seg-user" style={{ width: '50%' }} />
                    <span className="seg-carbon" style={{ width: '30%' }} />
                    <span className="seg-ops" style={{ width: '20%' }} />
                  </div>
                </div>
              )}

              <button type="submit" className="primary-btn" disabled={shareBusy}>
                <Sparkles size={15} /> {shareBusy ? 'হিসাব হচ্ছে...' : '৫০/৩০/২০ ভাগের হিসাব দেখুন'}
              </button>
            </form>

            {sharePreview && (
              <div className="monthly-preview-box">
                <div className="stats-grid admin-stats" style={{ marginBottom: 12 }}>
                  <div className="stat-card">
                    <div className="stat-top"><span>মোট আয় (১০০%)</span></div>
                    <strong>৳{bn(sharePreview.revenueBdt)}</strong>
                  </div>
                  <div className="stat-card">
                    <div className="stat-top"><span>৫০% ইউজার পুল (বণ্টনযোগ্য)</span></div>
                    <strong className="green-text">৳{bn(sharePreview.poolBdt)}</strong>
                  </div>
                  <div className="stat-card">
                    <div className="stat-top"><span>৩০% কার্বন ও বৃক্ষরোপণ</span></div>
                    <strong>৳{bn(sharePreview.carbonPoolBdt)}</strong>
                  </div>
                  <div className="stat-card">
                    <div className="stat-top"><span>২০% রক্ষণাবেক্ষণ ও সার্ভার</span></div>
                    <strong>৳{bn(sharePreview.opsPoolBdt)}</strong>
                  </div>
                </div>

                <div className="mini-stat-row">
                  <span>মোট কয়েন স্ন্যাপশট: <b>{bn(sharePreview.totalCoinsSnapshotCents / 100)}</b></span>
                  <span>যোগ্য ব্যবহারকারী: <b>{bnInt(sharePreview.eligibleUserCount)} জন</b></span>
                  <span>কয়েন অনুযায়ী বণ্টন হবে: <b className="green-text">শুধু ৫০% (৳{bn(sharePreview.poolBdt)})</b></span>
                </div>

                {sharePreview.rows.length === 0 ? (
                  <p className="muted">কয়েন ব্যালেন্সসহ কোনো সক্রিয় ব্যবহারকারী নেই।</p>
                ) : (
                  <>
                    <div className="admin-table-wrap">
                      <table className="admin-table">
                        <thead>
                          <tr>
                            <th>নাম / ইমেইল</th>
                            <th>কয়েন</th>
                            <th>প্রাপ্য অংশ (৫০% ইউজার পুল থেকে)</th>
                          </tr>
                        </thead>
                        <tbody>
                          {sharePreview.rows.map((row) => (
                            <tr key={row.uid}>
                              <td><b>{row.name}</b><br /><small>{row.email}</small></td>
                              <td>{bn(row.coinBalance)}</td>
                              <td><b className="green-text">৳{bn(row.shareBdt)}</b></td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <button
                      type="button"
                      className="primary-btn full"
                      disabled={shareBusy}
                      onClick={() => void handleApproveShare()}
                    >
                      <CheckCircle2 size={16} /> {shareBusy ? 'অনুমোদন হচ্ছে...' : `${month} মাসের ৫০% ইউজার ভাগ অনুমোদন ও বিতরণ করুন`}
                    </button>
                  </>
                )}
              </div>
            )}
          </div>

          <div className="panel">
            <h3>পূর্ববর্তী অনুমোদিত মাসিক ভাগ ({bn(shareHistory.length)})</h3>
            {shareHistory.length === 0 ? (
              <p className="muted">এখনো কোনো মাসিক আয় ভাগ করা হয়নি।</p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>মাস</th>
                      <th>মোট আয়</th>
                      <th>ইউজার ভাগ</th>
                      <th>৩০% কার্বন</th>
                      <th>২০% সার্ভার</th>
                      <th>বিতরণকৃত</th>
                      <th>ইউজার</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shareHistory.map((h) => (
                      <tr key={h.id}>
                        <td><b>{h.monthKey}</b></td>
                        <td>৳{bn(h.revenueBdt)}</td>
                        <td>৳{bn(h.poolBdt)} ({bnInt(h.sharePct)}%)</td>
                        <td>৳{bn(h.carbonPoolBdt)}</td>
                        <td>৳{bn(h.opsPoolBdt)}</td>
                        <td><b className="green-text">৳{bn(h.distributedBdt)}</b></td>
                        <td>{bnInt(h.eligibleUserCount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
        );
      })()}

      {tab === 'trees' && (
        <div className="admin-trees-stack">
          <div className="panel">
            <span className="eyebrow">HARVEST BONUS CAPS • 1 COIN = 100 UNITS</span>
            <h3><Coins size={17} /> দৈনিক ও প্রতি গাছে সর্বোচ্চ বোনাস সীমা</h3>
            <form onSubmit={saveTreeLimits} className="gc-form admin-form">
              <label>
                <span>দৈনিক সর্বোচ্চ বোনাস (একক) — বর্তমান: {bn((Number(dailyBonusCap) || 0) / 100)} কয়েন</span>
                <input type="number" min={0} max={10000000} step={1} value={dailyBonusCap} onChange={(e) => setDailyBonusCap(e.target.value)} required />
              </label>
              <label>
                <span>প্রতি গাছে সর্বোচ্চ বোনাস (একক) — বর্তমান: {bn((Number(perTreeBonusCap) || 0) / 100)} কয়েন</span>
                <input type="number" min={0} max={10000000} step={1} value={perTreeBonusCap} onChange={(e) => setPerTreeBonusCap(e.target.value)} required />
              </label>
              <button type="submit" className="primary-btn">বোনাস সীমা সংরক্ষণ করুন</button>
            </form>
          </div>

          <div className="admin-species-grid">
            <div className="panel">
              <h3><Plus size={16} /> {editingSpeciesId ? 'গাছের ধরন সম্পাদনা' : 'নতুন গাছের ধরন যোগ করুন'}</h3>
              <form onSubmit={saveSpecies} className="gc-form">
                <div className="admin-row-2">
                  <label><span>নাম (বাংলা)</span><input value={spName} onChange={(e) => setSpName(e.target.value)} required maxLength={60} /></label>
                  <label><span>ইমোজি</span><input value={spEmoji} onChange={(e) => setSpEmoji(e.target.value)} maxLength={8} /></label>
                </div>
                <label><span>বিবরণ</span><input value={spDesc} onChange={(e) => setSpDesc(e.target.value)} maxLength={200} /></label>
                <div className="admin-row-2">
                  <label><span>বীজের দাম (একক)</span><input type="number" min={1} value={spPlantCost} onChange={(e) => setSpPlantCost(e.target.value)} required /></label>
                  <label><span>পানির দাম (একক)</span><input type="number" min={1} value={spWaterCost} onChange={(e) => setSpWaterCost(e.target.value)} required /></label>
                </div>
                <div className="admin-row-2">
                  <label><span>প্রয়োজনীয় পানি (বার)</span><input type="number" min={1} max={100} value={spReqWaters} onChange={(e) => setSpReqWaters(e.target.value)} required /></label>
                  <label><span>পানির বিরতি (মিনিট)</span><input type="number" min={0} max={10080} value={spCooldownMin} onChange={(e) => setSpCooldownMin(e.target.value)} required /></label>
                </div>
                <label>
                  <span>আসল সময় (ঘণ্টা) — ভার্চুয়াল: <b>{bn((Number(spRealHours) || 0) / 2)} ঘণ্টা</b></span>
                  <input type="number" min={1} max={8760} value={spRealHours} onChange={(e) => setSpRealHours(e.target.value)} required />
                </label>
                <label><span>ছবির URL (https://)</span><input type="url" placeholder="https://example.com/mango.jpg" value={spImageUrl} onChange={(e) => setSpImageUrl(e.target.value)} /></label>
                <label className="admin-checkbox-row">
                  <input type="checkbox" checked={spActive} onChange={(e) => setSpActive(e.target.checked)} />
                  <span>সক্রিয়</span>
                </label>
                <div className="action-cell">
                  <button type="submit" className="primary-btn">{editingSpeciesId ? 'আপডেট করুন' : 'যোগ করুন'}</button>
                  {editingSpeciesId && <button type="button" className="table-btn" onClick={resetSpeciesForm}>বাতিল</button>}
                </div>
              </form>
            </div>

            <div className="panel">
              <h3><TreePine size={16} /> গাছের ধরনসমূহ ({bn(treeSpeciesList.length)})</h3>
              <div className="admin-list">
                {treeSpeciesList.map((sp) => (
                  <div className="admin-list-row" key={sp.id}>
                    <div>
                      <b>{sp.emoji} {sp.name} <span className={`status-pill ${sp.isActive !== false ? 'paid' : 'rejected'}`}>{sp.isActive !== false ? 'সক্রিয়' : 'বন্ধ'}</span></b>
                      <small>বীজ: {bn(sp.plantCost)} • পানি: {bn(sp.waterCost)} × {bn(sp.requiredWaters)} • ভার্চুয়াল: {bn(sp.virtualGrowthHours)} ঘ.</small>
                    </div>
                    <button type="button" className="table-btn ok" onClick={() => startEditSpecies(sp)}>সম্পাদনা</button>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="admin-species-grid">
            <div className="panel">
              <h3><Plus size={16} /> {editingProjId ? 'বৃক্ষরোপণ প্রকল্প সম্পাদনা' : 'নতুন বৃক্ষরোপণ প্রকল্প যোগ করুন'}</h3>
              <form onSubmit={saveProject} className="gc-form">
                <div className="admin-row-2">
                  <label><span>প্রকল্পের শিরোনাম</span><input value={projTitle} onChange={(e) => setProjTitle(e.target.value)} placeholder="সুন্দরবন ম্যানগ্রোভ সুরক্ষা" required maxLength={80} /></label>
                  <label><span>দেশ / এলাকা</span><input value={projRegion} onChange={(e) => setProjRegion(e.target.value)} placeholder="সুন্দরবন, বাংলাদেশ" required maxLength={60} /></label>
                </div>
                <div className="admin-row-2">
                  <label>
                    <span>সংযুক্ত গাছের ধরন</span>
                    <select
                      value={projSpeciesId}
                      onChange={(e) => {
                        setProjSpeciesId(e.target.value);
                        const found = treeSpeciesList.find((s) => s.id === e.target.value);
                        if (found) setProjSpeciesName(found.name);
                      }}
                    >
                      <option value="">যেকোনো ধরন</option>
                      {treeSpeciesList.map((s) => (
                        <option key={s.id} value={s.id}>{s.emoji} {s.name}</option>
                      ))}
                    </select>
                  </label>
                  <label><span>গাছের ধরনের নাম (কার্ডে)</span><input value={projSpeciesName} onChange={(e) => setProjSpeciesName(e.target.value)} placeholder="ম্যানগ্রোভ চারা" maxLength={60} /></label>
                </div>
                <div className="admin-row-2">
                  <label><span>অক্ষাংশ (Lat)</span><input type="number" step="any" min={-90} max={90} value={projLat} onChange={(e) => setProjLat(e.target.value)} required /></label>
                  <label><span>দ্রাঘিমাংশ (Lng)</span><input type="number" step="any" min={-180} max={180} value={projLng} onChange={(e) => setProjLng(e.target.value)} required /></label>
                </div>
                <div className="admin-row-2">
                  <label><span>দেশের কোড</span><input value={projCountry} onChange={(e) => setProjCountry(e.target.value.toUpperCase())} maxLength={4} /></label>
                  <label><span>ছবির URL (https://)</span><input type="url" placeholder="https://example.com/project.jpg" value={projImageUrl} onChange={(e) => setProjImageUrl(e.target.value)} /></label>
                </div>
                <label><span>সংক্ষিপ্ত বিবরণ</span><input value={projDesc} onChange={(e) => setProjDesc(e.target.value)} placeholder="প্রকল্পের লক্ষ্য ও উপকারিতা..." maxLength={240} /></label>
                <label className="admin-checkbox-row">
                  <input type="checkbox" checked={projActive} onChange={(e) => setProjActive(e.target.checked)} />
                  <span>সক্রিয় প্রকল্প</span>
                </label>
                <div className="action-cell">
                  <button type="submit" className="primary-btn">{editingProjId ? 'প্রকল্প আপডেট করুন' : 'প্রকল্প যোগ করুন'}</button>
                  {editingProjId && <button type="button" className="table-btn" onClick={resetProjectForm}>বাতিল</button>}
                </div>
              </form>
            </div>

            <div className="panel">
              <h3><TreePine size={16} /> বৃক্ষরোপণ প্রকল্পসমূহ ({bn(projectsList.length)})</h3>
              {projectsList.length === 0 ? (
                <p className="muted">এখনো কোনো কাস্টম প্রকল্প যোগ করা হয়নি — ইউজাররা এখন GreenCity-র ডিফল্ট প্রকল্পগুলো দেখছে।</p>
              ) : (
                <div className="admin-list">
                  {projectsList.map((p) => (
                    <div className="admin-list-row" key={p.id}>
                      <div>
                        <b>{p.title} <span className={`status-pill ${p.isActive ? 'paid' : 'rejected'}`}>{p.isActive ? 'সক্রিয়' : 'বন্ধ'}</span></b>
                        <small>{p.region} • {p.speciesName || 'দেশি চারা'}</small>
                      </div>
                      <div className="action-cell">
                        <button type="button" className="table-btn ok" onClick={() => startEditProject(p)}>সম্পাদনা</button>
                        <button type="button" className="table-btn" onClick={() => void removeProject(p.id)} aria-label="প্রকল্প মুছুন"><Trash2 size={13} /></button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="panel">
            <h3>আসল গাছ লাগানোর তালিকা, ছবি ও তারিখ ({bn(plantedTrees.length)})</h3>
            {plantedTrees.length === 0 ? (
              <p className="muted">এখনো কোনো ইউজার গাছ রোপণ করেনি।</p>
            ) : (
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ইউজার</th>
                      <th>গাছ ও স্থান</th>
                      <th>অবস্থা</th>
                      <th>ছবির URL ও রোপণের তারিখ</th>
                      <th>আসল গাছ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {plantedTrees.map((tr) => (
                      <tr key={tr.id}>
                        <td><b>{tr.userName}</b><br /><small>{tr.userEmail}</small></td>
                        <td><b>{tr.stageEmoji} {tr.name}</b><br /><small>{tr.location}</small></td>
                        <td><span className="tag">{tr.stageLabelBn} • {bn(tr.growthPct)}%</span></td>
                        <td className="admin-photo-cell">
                          <div className="admin-photo-edit">
                            <input
                              type="url"
                              placeholder="https://..."
                              value={treePhotoDrafts[tr.id] ?? ''}
                              onChange={(e) => setTreePhotoDrafts((prev) => ({ ...prev, [tr.id]: e.target.value }))}
                            />
                            <input
                              type="date"
                              aria-label="রোপণের তারিখ"
                              value={treeDateDrafts[tr.id] ?? ''}
                              onChange={(e) => setTreeDateDrafts((prev) => ({ ...prev, [tr.id]: e.target.value }))}
                            />
                            <button
                              type="button"
                              className="table-btn ok"
                              onClick={() => void updatePlantedTree(tr, {
                                photoUrl: (treePhotoDrafts[tr.id] || '').trim() || null,
                                realPlantedDate: (treeDateDrafts[tr.id] || '').trim() || null,
                              })}
                            >
                              <Link2 size={12} /> সেভ
                            </button>
                          </div>
                        </td>
                        <td>
                          <button
                            type="button"
                            className={`table-btn ${tr.isRealPlanted ? 'ok' : ''}`}
                            onClick={() => void updatePlantedTree(tr, {
                              isRealPlanted: !tr.isRealPlanted,
                              realPlantedDate: (treeDateDrafts[tr.id] || '').trim() || new Date().toISOString().slice(0, 10),
                            })}
                          >
                            {tr.isRealPlanted ? '✓ রোপিত' : 'চিহ্নিত করুন'}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {tab === 'ledger' && (
        <div className="panel">
          <div className="panel-head">
            <div>
              <span className="eyebrow">কয়েন রেকর্ড</span>
              <h3><BookOpen size={17} /> কয়েনের ইতিহাস</h3>
            </div>
            <select
              value={ledgerUserFilter}
              onChange={(e) => setLedgerUserFilter(e.target.value)}
              style={{ padding: '7px 10px', borderRadius: 9, border: '1px solid #dce8de', background: '#fbfdfb', fontSize: 11 }}
            >
              <option value="">সকল ব্যবহারকারী</option>
              {usersList.map((u) => (
                <option key={u.id} value={u.id}>{u.name} ({u.email})</option>
              ))}
            </select>
          </div>
          {ledger && (
            <>
              <div className="stats-grid admin-stats" style={{ marginTop: 14, marginBottom: 14 }}>
                <div className="stat-card"><div className="stat-top"><span>মোট এন্ট্রি</span></div><strong>{bnInt(ledger.summary.totalEntries)}</strong></div>
                <div className="stat-card"><div className="stat-top"><span>টেস্ট এন্ট্রি</span></div><strong>{bnInt(ledger.summary.testEntryCount)}</strong></div>
                <div className="stat-card"><div className="stat-top"><span>ইউজার ব্যালেন্স</span></div><strong>{bn(ledger.summary.sumUserCoinsCents / 100)}</strong></div>
                <div className="stat-card"><div className="stat-top"><span>বাংলাদেশ তারিখ</span></div><strong style={{ fontSize: 18 }}>{ledger.summary.bdToday}</strong></div>
              </div>
              <div className="admin-table-wrap">
                <table className="admin-table">
                  <thead><tr><th>ব্যবহারকারী</th><th>ধরন</th><th>পরিবর্তন</th><th>ব্যালেন্স</th><th>নোট</th></tr></thead>
                  <tbody>
                    {ledger.entries.map((entry) => (
                      <tr key={`${entry.userId}_${entry.id}`}>
                        <td><b>{entry.userName}</b><br /><small>{entry.userEmail}</small></td>
                        <td><span className="tag">{entry.entryType}</span>{entry.isTest && <> <span className="status-pill pending">TEST</span></>}</td>
                        <td><b className={entry.amountCents >= 0 ? 'green-text' : 'red-text'}>{entry.amount >= 0 ? '+' : ''}{bn(entry.amount)}</b></td>
                        <td><b>{bn(entry.balanceAfter)}</b></td>
                        <td><b>{entry.note}</b><br /><small>{new Date(entry.createdAt).toLocaleString('bn-BD')}</small></td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </div>
      )}

      {tab === 'settings' && (
        <div className="admin-trees-stack">
          <div className="panel">
            <span className="eyebrow">অ্যাপ সেটিংস</span>
            <h3><SlidersHorizontal size={17} /> সেটিংস ও টেস্ট অ্যাড কন্ট্রোল</h3>
            <p className="muted">চেক-ইন (০.২৫ কয়েন), স্ক্র্যাচ চক্র ও কুইজ পুরস্কার (০.৫০ কয়েন) স্বয়ংক্রিয়ভাবে সুরক্ষিত থাকে।</p>
            <form onSubmit={saveRewardSettings} className="gc-form admin-form">
              <label><span>দৈনিক কুইজ লিমিট</span><input type="number" min={1} max={500} value={sQuizLimit} onChange={(e) => setSQuizLimit(e.target.value)} required /></label>
              <label><span>রূপান্তর হার (কয়েন প্রতি ৳১)</span><input type="number" min={1} max={100000} value={sRate} onChange={(e) => setSRate(e.target.value)} required /></label>
              <label><span>ন্যূনতম মোবাইল রিচার্জ (৳)</span><input type="number" min={1} max={10000} value={sMinRecharge} onChange={(e) => setSMinRecharge(e.target.value)} required /></label>
              <label className="admin-checkbox-row">
                <input type="checkbox" checked={sTestAds} onChange={(e) => setSTestAds(e.target.checked)} />
                <span>টেস্ট অ্যাড মোড চালু রাখুন (রিয়েল অ্যাড চালুর আগে বন্ধ করুন)</span>
              </label>
              <button className="primary-btn" type="submit">সেটিংস সংরক্ষণ করুন</button>
            </form>
          </div>

          <div className="panel danger-zone-box">
            <span className="eyebrow">চালুর আগের পরিচ্ছন্নতা</span>
            <h3><Trash2 size={17} /> রিয়েল লঞ্চের আগে টেস্ট কয়েন মুছুন</h3>
            <p className="muted">এই বাটনে চাপ দিলে সকল ইউজারের বর্তমান কয়েন ব্যালেন্স শূন্য (০) হবে এবং রিসেটের রেকর্ড সংরক্ষিত হবে। আসল লঞ্চের আগে শুধু একবার ব্যবহার করুন।</p>
            <div className="action-cell" style={{ marginTop: 12 }}>
              {!confirmReset ? (
                <button type="button" className="table-btn danger" onClick={() => setConfirmReset(true)}>
                  <Trash2 size={14} /> টেস্ট কয়েন মুছুন
                </button>
              ) : (
                <>
                  <button type="button" className="table-btn danger" disabled={resetBusy} onClick={() => void handleResetTestCoins()}>
                    {resetBusy ? 'মুছে ফেলা হচ্ছে...' : 'নিশ্চিত করুন — সব টেস্ট কয়েন শূন্য করুন'}
                  </button>
                  <button type="button" className="table-btn" onClick={() => setConfirmReset(false)}>বাতিল</button>
                </>
              )}
              <button type="button" className="table-btn ok" disabled={seedBusy} onClick={() => void handleSeedDefaults()}>
                <Database size={14} /> {seedBusy ? 'সিড হচ্ছে...' : 'ডিফল্ট ডাটা সিড করুন'}
              </button>
            </div>
          </div>
        </div>
      )}

      {tab === 'recharges' && (
        <div className="panel">
          <h3>মোবাইল রিচার্জ রিকোয়েস্ট</h3>
          {recharges.length === 0 && <p className="muted">কোনো রিচার্জ রিকোয়েস্ট নেই।</p>}
          <div className="admin-table-wrap">
            <table className="admin-table">
              <thead><tr><th>ব্যবহারকারী</th><th>অপারেটর / নম্বর</th><th>পরিমাণ</th><th>স্ট্যাটাস</th><th>অ্যাকশন</th></tr></thead>
              <tbody>
                {recharges.map((r) => (
                  <tr key={r.id}>
                    <td><b>{r.userName}</b></td>
                    <td>{r.operator}<br /><small>{r.mobileNumber}</small></td>
                    <td><b>৳{bn(r.amountBdt)}</b></td>
                    <td><span className={`status-pill ${r.status}`}>{r.status}</span></td>
                    <td className="action-cell">
                      {r.status === 'pending' && (
                        <>
                          <button className="table-btn ok" onClick={() => void reviewRecharge(r, 'paid')}><CheckCircle2 size={14} /> পরিশোধিত</button>
                          <button className="table-btn danger" onClick={() => void reviewRecharge(r, 'rejected')}><XCircle size={14} /> বাতিল</button>
                        </>
                      )}
                      {r.status === 'approved' && (
                        <button className="table-btn ok" onClick={() => void reviewRecharge(r, 'paid')}>পরিশোধিত</button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'quiz' && (
        <div className="quiz-admin-grid">
          <div className="panel">
            <h3><Plus size={16} /> নতুন প্রশ্ন যুক্ত করুন</h3>
            <form onSubmit={addQuestion} className="gc-form">
              <label><span>ক্যাটাগরি</span><input value={qCat} onChange={(e) => setQCat(e.target.value)} required /></label>
              <label><span>প্রশ্ন</span><input value={qText} onChange={(e) => setQText(e.target.value)} required /></label>
              {qOpts.map((opt, idx) => (
                <label key={idx}>
                  <span>অপশন {idx + 1}</span>
                  <input value={opt} onChange={(e) => setQOpts((prev) => prev.map((v, i) => (i === idx ? e.target.value : v)))} required />
                </label>
              ))}
              <label>
                <span>সঠিক উত্তরের ইনডেক্স</span>
                <select value={qCorrect} onChange={(e) => setQCorrect(Number(e.target.value))}>
                  <option value={0}>অপশন ১</option>
                  <option value={1}>অপশন ২</option>
                  <option value={2}>অপশন ৩</option>
                  <option value={3}>অপশন ৪</option>
                </select>
              </label>
              <label><span>ব্যাখ্যা</span><input value={qExp} onChange={(e) => setQExp(e.target.value)} /></label>
              <button className="primary-btn full" type="submit">প্রশ্ন সংরক্ষণ করুন</button>
            </form>
          </div>
          <div className="panel">
            <h3>প্রশ্ন তালিকা ({bn(questions.length)})</h3>
            <div className="admin-list">
              {questions.map((q) => (
                <div className="admin-list-row" key={q.id}>
                  <div><b>{q.question}</b><small>{q.category}</small></div>
                  <button className="table-btn danger" onClick={() => void removeQuestion(q.id)}><Trash2 size={14} /></button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {tab === 'walkinghub' && (
        <div className="panel">
          <div className="admin-card-head">
            <h3><Footprints size={18} /> Walkinghub ব্যবহারকারী ও অস্বাভাবিক কার্যকলাপ</h3>
            <div className="walk-admin-filters">
              <button
                type="button"
                className={`table-btn ${!walkingOnlyFlagged ? 'ok' : ''}`}
                onClick={() => setWalkingOnlyFlagged(false)}
              >
                সব ({bnInt(walkingUsers.length)})
              </button>
              <button
                type="button"
                className={`table-btn ${walkingOnlyFlagged ? 'danger' : ''}`}
                onClick={() => setWalkingOnlyFlagged(true)}
              >
                অস্বাভাবিক ({bnInt(walkingUsers.filter((w) => w.isSuspicious || w.todayFlaggedCount > 0 || w.isBlocked).length)})
              </button>
            </div>
          </div>
          {loading ? (
            <p className="muted-note">লোড হচ্ছে...</p>
          ) : (() => {
            const list = walkingOnlyFlagged
              ? walkingUsers.filter((w) => w.isSuspicious || w.todayFlaggedCount > 0 || w.isBlocked)
              : walkingUsers;
            if (list.length === 0) {
              return <p className="muted-note">কোনো Walkinghub রেকর্ড পাওয়া যায়নি।</p>;
            }
            return (
              <div className="table-scroll">
                <table className="admin-table">
                  <thead>
                    <tr>
                      <th>ব্যবহারকারী</th>
                      <th>আজকের স্টেপ</th>
                      <th>মোট স্টেপ</th>
                      <th>ফিল্টার / সর্বোচ্চ গতি</th>
                      <th>অবস্থা</th>
                      <th>অ্যাকশন</th>
                    </tr>
                  </thead>
                  <tbody>
                    {list.map((w) => (
                      <tr key={w.uid}>
                        <td>
                          <b>{w.userName}</b>
                          <br />
                          <small>{w.userEmail || w.uid.slice(0, 10)}</small>
                        </td>
                        <td>{bnInt(w.todaySteps)} / ১৫,০০০</td>
                        <td>{bnInt(w.totalSteps)} (দাবি: {bnInt(w.claimedMilestones)})</td>
                        <td>
                          {bnInt(w.todayFlaggedCount)} বার · {bn(w.maxSpeedKmh)} কিমি/ঘ
                        </td>
                        <td>
                          <span className={`status-badge ${w.isBlocked ? 'rejected' : w.isSuspicious ? 'pending' : 'approved'}`}>
                            {w.isBlocked ? 'ব্লক করা' : w.isSuspicious ? 'অস্বাভাবিক' : 'স্বাভাবিক'}
                          </span>
                        </td>
                        <td>
                          <div className="action-row">
                            <button
                              type="button"
                              className={`table-btn ${w.isBlocked ? 'ok' : 'danger'}`}
                              onClick={() => {
                                void (async () => {
                                  try {
                                    await adminToggleWalkingBlock(w.uid, !w.isBlocked, w.isBlocked);
                                    notify(!w.isBlocked ? `${w.userName}-কে Walkinghub থেকে ব্লক করা হয়েছে` : `${w.userName}-কে আনব্লক করা হয়েছে`);
                                    await loadTab('walkinghub');
                                  } catch (e) {
                                    notify(e instanceof Error ? e.message : 'আপডেট ব্যর্থ');
                                  }
                                })();
                              }}
                            >
                              {w.isBlocked ? 'আনব্লক করুন' : 'ব্লক করুন'}
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          })()}
        </div>
      )}

      {tab === 'tv' && (() => {
        const parsedCsv = tvCsvText.trim() ? parseTvCsv(tvCsvText) : { valid: [], errors: [] };
        const hasStream = (c: TvChannel) => Boolean(c.verified && (c.youtubeEmbedUrl || c.streamUrl));
        const verifiedCount = tvList.filter(hasStream).length;
        const missingCount = tvList.filter((c) => !hasStream(c)).length;
        const disabledCount = tvList.filter((c) => c.isEnabled === false).length;
        const filteredTv = tvList.filter((c) => {
          if (tvFilter === 'verified') return hasStream(c) && c.isEnabled !== false;
          if (tvFilter === 'missing') return !hasStream(c);
          if (tvFilter === 'disabled') return c.isEnabled === false;
          return true;
        });

        const resetTvForm = () => {
          setEditingTvId(null);
          setTvTitle('');
          setTvCategory(TV_CATEGORIES[0]);
          setTvEmoji('📺');
          setTvUrl('');
          setTvEnabled(true);
        };

        const handleSaveTv = async (e: FormEvent) => {
          e.preventDefault();
          setTvBusy(true);
          try {
            await adminSaveTvChannel(editingTvId, {
              title: tvTitle,
              category: tvCategory,
              emoji: tvEmoji,
              youtubeUrl: tvUrl,
              isEnabled: tvEnabled,
            });
            notify(editingTvId ? 'চ্যানেল আপডেট হয়েছে' : 'নতুন চ্যানেল যোগ হয়েছে');
            resetTvForm();
            await loadTab('tv');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'চ্যানেল সংরক্ষণ ব্যর্থ');
          } finally {
            setTvBusy(false);
          }
        };

        const handleToggleTv = async (ch: TvChannel) => {
          setTvBusy(true);
          try {
            await adminSaveTvChannel(ch.id, {
              title: ch.title,
              category: ch.category,
              emoji: ch.emoji,
              youtubeUrl: ch.streamUrl || ch.youtubeEmbedUrl || ch.channelId || '',
              isEnabled: ch.isEnabled === false,
            });
            notify(`${ch.title} ${ch.isEnabled === false ? 'চালু' : 'বন্ধ'} করা হয়েছে`);
            await loadTab('tv');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'আপডেট ব্যর্থ');
          } finally {
            setTvBusy(false);
          }
        };

        const handleDeleteTv = async (ch: TvChannel) => {
          setTvBusy(true);
          try {
            await adminDeleteTvChannel(ch.id);
            notify(`${ch.title}-এর কাস্টম রেকর্ড মুছে ফেলা হয়েছে`);
            if (editingTvId === ch.id) resetTvForm();
            await loadTab('tv');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'মুছতে ব্যর্থ');
          } finally {
            setTvBusy(false);
          }
        };

        const handleSeedVerifiedTv = async () => {
          setTvBusy(true);
          try {
            const count = await adminSeedVerifiedTvChannels();
            notify(`যাচাইকৃত ${bnInt(count)}টি YouTube ও ফ্রি IPTV চ্যানেল ডাটাবেসে সংরক্ষিত হয়েছে`);
            await loadTab('tv');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'সিড ব্যর্থ হয়েছে');
          } finally {
            setTvBusy(false);
          }
        };

        const handleImportCsv = async () => {
          if (parsedCsv.valid.length === 0) {
            notify('আমদানির জন্য কোনো বৈধ CSV সারি পাওয়া যায়নি।');
            return;
          }
          setTvBusy(true);
          try {
            const count = await adminBulkImportTvChannels(parsedCsv.valid);
            notify(`${bnInt(count)}টি চ্যানেল সফলভাবে আমদানি হয়েছে`);
            setTvCsvText('');
            await loadTab('tv');
          } catch (err) {
            notify(err instanceof Error ? err.message : 'CSV আমদানি ব্যর্থ হয়েছে');
          } finally {
            setTvBusy(false);
          }
        };

        const handleCsvFileUpload = (file: File | undefined) => {
          if (!file) return;
          const reader = new FileReader();
          reader.onload = () => {
            setTvCsvText(String(reader.result || ''));
          };
          reader.readAsText(file, 'utf-8');
        };

        const handleDownloadSampleCsv = () => {
          const sample = [
            'title,category,url,emoji,enabled',
            'FIFA+ Live,খেলা,https://d2w9q46ikgrcwx.cloudfront.net/v1/master/3722c60a815c199d9c0ef36c5b73da68a62b09d1/cc-of5cbk3sav3w5/v1/sysdata_s_p_a_fifa_7/samsungheadend_us/latest/main/hls/playlist.m3u8,⚽,true',
            '24 Hour Free Movies,মুভি,https://d1j2u714xk898n.cloudfront.net/scheduler/scheduleMaster/145.m3u8,🎬,true',
            'DW News English (IPTV),নিউজ,https://dwamdstream107.akamaized.net/hls/live/2017968/dwstream107/stream05/streamPlaylist.m3u8,🌍,true',
            'Somoy TV,বাংলাদেশ,https://www.youtube.com/channel/UCxHoBXkY88Tb8z1Ssj6CWsQ/live,📺,true',
          ].join('\n');
          const blob = new Blob([sample], { type: 'text/csv;charset=utf-8;' });
          const url = URL.createObjectURL(blob);
          const a = document.createElement('a');
          a.href = url;
          a.download = 'greencity-tv-iptv-sample.csv';
          a.click();
          URL.revokeObjectURL(url);
        };

        return (
          <div className="tv-admin-wrap">
            <div className="panel">
              <div className="section-title">
                <div>
                  <span className="eyebrow">লাইভ টিভি ও ফ্রি IPTV ব্যবস্থাপনা</span>
                  <h3><Tv size={18} style={{ verticalAlign: 'middle', marginRight: 6 }} /> YouTube ও ফ্রি IPTV চ্যানেল</h3>
                  <small>যে চ্যানেলের যাচাইকৃত YouTube বা HTTPS .m3u8 IPTV লিংক নেই, সেটি সাধারণ ইউজারকে দেখানো হবে না। প্রতি ২০ মিনিট দেখলে ১ কয়েন (দিনে সর্বোচ্চ ৭২ কয়েন)।</small>
                </div>
                <button type="button" className="primary-btn" onClick={() => void handleSeedVerifiedTv()} disabled={tvBusy}>
                  <Database size={15} /> যাচাইকৃত {bnInt(VERIFIED_TV_SEEDS.length)}টি চ্যানেল সিড করুন
                </button>
              </div>

              <div className="tv-admin-stats">
                <div><span>মোট তালিকা</span><strong>{bnInt(tvList.length)}</strong></div>
                <div><span>যাচাইকৃত</span><strong>{bnInt(verifiedCount)}</strong></div>
                <div><span>লিংক বাকি</span><strong>{bnInt(missingCount)}</strong></div>
                <div><span>বন্ধ</span><strong>{bnInt(disabledCount)}</strong></div>
              </div>

              <form className="gc-form tv-admin-form" onSubmit={(e) => void handleSaveTv(e)}>
                <h4>{editingTvId ? 'চ্যানেল সম্পাদনা করুন' : 'নতুন চ্যানেল যোগ করুন'}</h4>
                <div className="form-grid-2">
                  <label>
                    চ্যানেলের নাম
                    <input value={tvTitle} onChange={(e) => setTvTitle(e.target.value)} placeholder="যেমন: FIFA+ Live বা Independent TV" required />
                  </label>
                  <label>
                    ক্যাটাগরি
                    <select value={tvCategory} onChange={(e) => setTvCategory(e.target.value)}>
                      {TV_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                </div>
                <div className="form-grid-2">
                  <label>
                    YouTube লিংক/UC আইডি অথবা ফ্রি HTTPS .m3u8 IPTV লিংক
                    <input
                      value={tvUrl}
                      onChange={(e) => setTvUrl(e.target.value)}
                      placeholder="https://.../playlist.m3u8 অথবা youtube.com/channel/UC..."
                    />
                  </label>
                  <label>
                    আইকন ইমোজি
                    <input value={tvEmoji} onChange={(e) => setTvEmoji(e.target.value)} placeholder="📺" maxLength={8} />
                  </label>
                </div>
                <label className="tv-checkbox-row">
                  <input type="checkbox" checked={tvEnabled} onChange={(e) => setTvEnabled(e.target.checked)} />
                  <span>ইউজারদের জন্য চালু রাখুন (শুধু বৈধ YouTube বা HTTPS .m3u8 লিংক থাকলেই দেখাবে)</span>
                </label>
                <div className="action-row">
                  <button type="submit" className="primary-btn" disabled={tvBusy}>
                    <Plus size={15} /> {editingTvId ? 'আপডেট করুন' : 'সংরক্ষণ করুন'}
                  </button>
                  {editingTvId && (
                    <button type="button" className="table-btn" onClick={resetTvForm}>বাতিল করুন</button>
                  )}
                </div>
              </form>
            </div>

            <div className="panel">
              <div className="section-title">
                <div>
                  <span className="eyebrow">বাল্ক আপলোড</span>
                  <h3><Upload size={17} style={{ verticalAlign: 'middle', marginRight: 6 }} /> CSV দিয়ে একসাথে চ্যানেল আমদানি</h3>
                  <small>ফরম্যাট: <code>title,category,url,emoji,enabled</code> (YouTube লিংক ও HTTPS <code>.m3u8</code> IPTV উভয়ই চলবে)</small>
                </div>
                <button type="button" className="table-btn" onClick={handleDownloadSampleCsv}>
                  <Download size={14} /> নমুনা CSV
                </button>
              </div>
              <div className="tv-csv-tools">
                <label className="table-btn tv-file-label">
                  <Upload size={14} /> .csv ফাইল বেছে নিন
                  <input type="file" accept=".csv,text/csv" onChange={(e) => handleCsvFileUpload(e.target.files?.[0])} hidden />
                </label>
              </div>
              <textarea
                className="tv-csv-textarea"
                rows={5}
                value={tvCsvText}
                onChange={(e) => setTvCsvText(e.target.value)}
                placeholder={'title,category,url,emoji,enabled\nMy Sport TV,খেলা,https://example.com/live/playlist.m3u8,⚽,true'}
              />
              {tvCsvText.trim() && (
                <div className="tv-csv-preview">
                  <div className="tv-csv-summary">
                    <span className="status-badge approved">বৈধ সারি: {bnInt(parsedCsv.valid.length)}</span>
                    {parsedCsv.errors.length > 0 && (
                      <span className="status-badge rejected">ত্রুটি: {bnInt(parsedCsv.errors.length)}</span>
                    )}
                  </div>
                  {parsedCsv.errors.length > 0 && (
                    <ul className="tv-csv-errors">
                      {parsedCsv.errors.slice(0, 6).map((err, i) => <li key={i}>{err}</li>)}
                    </ul>
                  )}
                </div>
              )}
              <div className="action-row" style={{ marginTop: 10 }}>
                <button
                  type="button"
                  className="primary-btn"
                  disabled={tvBusy || parsedCsv.valid.length === 0}
                  onClick={() => void handleImportCsv()}
                >
                  <Upload size={15} /> {bnInt(parsedCsv.valid.length)}টি চ্যানেল আমদানি করুন
                </button>
              </div>
            </div>

            <div className="panel">
              <div className="section-title">
                <div>
                  <span className="eyebrow">সম্পূর্ণ তালিকা</span>
                  <h3>সব চ্যানেল ({bnInt(filteredTv.length)})</h3>
                </div>
                <div className="walk-admin-filters">
                  {([
                    ['all', `সব (${bnInt(tvList.length)})`],
                    ['verified', `চালু ও যাচাইকৃত (${bnInt(tvList.filter((c) => hasStream(c) && c.isEnabled !== false).length)})`],
                    ['missing', `লিংক বাকি (${bnInt(missingCount)})`],
                    ['disabled', `বন্ধ (${bnInt(disabledCount)})`],
                  ] as const).map(([key, label]) => (
                    <button
                      key={key}
                      type="button"
                      className={`table-btn ${tvFilter === key ? 'ok' : ''}`}
                      onClick={() => setTvFilter(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
              {loading ? (
                <p className="muted-note">লোড হচ্ছে...</p>
              ) : (
                <div className="table-scroll">
                  <table className="admin-table">
                    <thead>
                      <tr>
                        <th>চ্যানেল</th>
                        <th>ক্যাটাগরি / ধরন</th>
                        <th>অবস্থা</th>
                        <th>অ্যাকশন</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTv.map((ch) => {
                        const ready = hasStream(ch);
                        const statusClass = ch.isEnabled === false
                          ? 'rejected'
                          : ready
                            ? 'approved'
                            : 'pending';
                        const statusText = ch.isEnabled === false
                          ? 'বন্ধ'
                          : ready
                            ? 'যাচাইকৃত ও চালু'
                            : 'লিংক বাকি (লুকানো)';
                        const isHls = ch.streamType === 'hls' || Boolean(ch.streamUrl && !ch.youtubeEmbedUrl);
                        return (
                          <tr key={ch.id}>
                            <td>
                              <b>{ch.emoji} {ch.title}</b>
                              {ch.channelId && (
                                <><br /><small>{ch.channelId}</small></>
                              )}
                              {!ch.channelId && ch.streamUrl && (
                                <><br /><small>HTTPS .m3u8</small></>
                              )}
                            </td>
                            <td>
                              {ch.category}
                              <br />
                              <small>{ready ? (isHls ? 'ফ্রি IPTV' : 'YouTube') : '—'}</small>
                            </td>
                            <td><span className={`status-badge ${statusClass}`}>{statusText}</span></td>
                            <td>
                              <div className="action-row">
                                <button
                                  type="button"
                                  className="table-btn"
                                  onClick={() => {
                                    setEditingTvId(ch.id);
                                    setTvTitle(ch.title);
                                    setTvCategory(ch.category);
                                    setTvEmoji(ch.emoji);
                                    setTvUrl(ch.streamUrl || ch.youtubeEmbedUrl || '');
                                    setTvEnabled(ch.isEnabled !== false);
                                    window.scrollTo({ top: 0, behavior: 'smooth' });
                                  }}
                                >
                                  সম্পাদনা
                                </button>
                                <button
                                  type="button"
                                  className={`table-btn ${ch.isEnabled === false ? 'ok' : 'danger'}`}
                                  disabled={tvBusy}
                                  onClick={() => void handleToggleTv(ch)}
                                >
                                  {ch.isEnabled === false ? 'চালু করুন' : 'বন্ধ করুন'}
                                </button>
                                <button
                                  type="button"
                                  className="table-btn danger"
                                  disabled={tvBusy}
                                  onClick={() => void handleDeleteTv(ch)}
                                  title="কাস্টম রেকর্ড মুছুন"
                                >
                                  <Trash2 size={13} />
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        );
      })()}
    </>
  );
}
