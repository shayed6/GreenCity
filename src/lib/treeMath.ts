export type TreeStage = 'seed' | 'sprout' | 'sapling' | 'mature';

export interface TreeComputeInput {
  plantedAt: string;
  matureAt: string | null;
  lastWateredAt: string | null;
  waterCount: number;
  requiredWaters: number;
  growthDurationSeconds: number;
  waterCooldownSeconds: number;
  totalSpentCents: number;
  dbStatus: 'growing' | 'mature' | 'harvested';
  harvestRewardCents: number;
  maxBonusPerTreeCents: number;
  remainingDailyBonusCents: number;
}

export interface TreeComputeResult {
  stage: TreeStage;
  stageLabelBn: string;
  stageEmoji: string;
  effectiveStatus: 'growing' | 'mature' | 'harvested';
  growthPct: number;
  timeProgressPct: number;
  waterProgressPct: number;
  timeReady: boolean;
  waterReady: boolean;
  remainingSeconds: number;
  waterCooldownRemainingSec: number;
  canWater: boolean;
  canHarvest: boolean;
  matureAtIso: string;
  nextWaterAtIso: string | null;
  expectedHarvestCents: number;
  expectedBonusCents: number;
}

export function parseUtcMs(ts: string | null | undefined): number {
  if (!ts) return Date.now();
  const normalized = ts.includes('T')
    ? (ts.endsWith('Z') || /[+-]\d{2}:\d{2}$/.test(ts) ? ts : `${ts}Z`)
    : `${ts.replace(' ', 'T')}Z`;
  const ms = Date.parse(normalized);
  return Number.isFinite(ms) ? ms : Date.now();
}

export function computeTreeState(input: TreeComputeInput, nowMs = Date.now()): TreeComputeResult {
  const plantedMs = parseUtcMs(input.plantedAt);
  const durationSec = Math.max(60, Math.floor(input.growthDurationSeconds || 86400));
  const matureMs = input.matureAt ? parseUtcMs(input.matureAt) : plantedMs + durationSec * 1000;
  const elapsedSec = Math.max(0, (nowMs - plantedMs) / 1000);
  const timeProgressPct = Math.min(100, Math.round((elapsedSec / durationSec) * 100));
  const remainingSeconds = Math.max(0, Math.ceil((matureMs - nowMs) / 1000));
  const timeReady = nowMs >= matureMs;

  const reqWaters = Math.max(1, Math.floor(input.requiredWaters || 1));
  const waterProgressPct = Math.min(100, Math.round((Math.max(0, input.waterCount) / reqWaters) * 100));
  const waterReady = input.waterCount >= reqWaters;

  const lastWaterMs = input.lastWateredAt ? parseUtcMs(input.lastWateredAt) : 0;
  const cooldownSec = Math.max(0, Math.floor(input.waterCooldownSeconds || 0));
  const nextWaterMs = lastWaterMs > 0 && cooldownSec > 0 ? lastWaterMs + cooldownSec * 1000 : 0;
  const waterCooldownRemainingSec = nextWaterMs > nowMs ? Math.ceil((nextWaterMs - nowMs) / 1000) : 0;

  let growthPct = Math.min(100, Math.round((timeProgressPct + waterProgressPct) / 2));
  if (input.dbStatus === 'harvested') {
    growthPct = 100;
  } else if (timeReady && waterReady) {
    growthPct = 100;
  } else if (growthPct >= 100) {
    growthPct = 99;
  }

  let effectiveStatus: 'growing' | 'mature' | 'harvested' = 'growing';
  if (input.dbStatus === 'harvested') {
    effectiveStatus = 'harvested';
  } else if (timeReady && waterReady) {
    effectiveStatus = 'mature';
  }

  let stage: TreeStage = 'seed';
  let stageLabelBn = 'বীজ';
  let stageEmoji = '🌰';
  if (effectiveStatus === 'mature' || effectiveStatus === 'harvested') {
    stage = 'mature';
    stageLabelBn = 'বড় গাছ';
    stageEmoji = '🌳';
  } else if (growthPct >= 55) {
    stage = 'sapling';
    stageLabelBn = 'ছোট গাছ';
    stageEmoji = '🌿';
  } else if (growthPct >= 25) {
    stage = 'sprout';
    stageLabelBn = 'চারা';
    stageEmoji = '🌱';
  }

  const spent = Math.max(0, Math.floor(input.totalSpentCents || 0));
  const maxPerTree = Math.max(0, Math.floor(input.maxBonusPerTreeCents || 0));
  const remDaily = Math.max(0, Math.floor(input.remainingDailyBonusCents || 0));
  const expectedBonusCents = input.dbStatus === 'harvested'
    ? Math.max(0, input.harvestRewardCents - spent)
    : Math.min(spent, maxPerTree, remDaily);
  const expectedHarvestCents = input.dbStatus === 'harvested'
    ? input.harvestRewardCents
    : spent + expectedBonusCents;

  return {
    stage,
    stageLabelBn,
    stageEmoji,
    effectiveStatus,
    growthPct,
    timeProgressPct,
    waterProgressPct,
    timeReady,
    waterReady,
    remainingSeconds: effectiveStatus === 'harvested' ? 0 : remainingSeconds,
    waterCooldownRemainingSec: effectiveStatus === 'harvested' || waterReady ? 0 : waterCooldownRemainingSec,
    canWater: effectiveStatus !== 'harvested' && !waterReady && waterCooldownRemainingSec === 0,
    canHarvest: effectiveStatus === 'mature',
    matureAtIso: new Date(matureMs).toISOString(),
    nextWaterAtIso: nextWaterMs > 0 ? new Date(nextWaterMs).toISOString() : null,
    expectedHarvestCents,
    expectedBonusCents,
  };
}
