import {
  WALKING_DAILY_STEP_LIMIT,
  WALKING_MAX_SPEED_KMH,
  WALKING_MILESTONE_STEPS,
  WALKING_STEP_METERS,
} from '../types';

export const MAX_GPS_ACCURACY_METERS = 30;
export const MIN_MOVE_METERS = 2.0;
export const MAX_JUMP_METERS = 80;
export const MIN_DT_SECONDS = 0.5;
export const SUSPICIOUS_FLAG_THRESHOLD = 5;
export const SUSPICIOUS_SPEED_KMH = 12;

export interface GpsPoint {
  lat: number;
  lng: number;
  accuracy: number;
  timestamp: number;
  speedMs: number | null;
}

export type GpsRejectReason =
  | 'weak_gps'
  | 'bad_time'
  | 'too_close'
  | 'jump'
  | 'too_fast';

export interface GpsEvaluation {
  accepted: boolean;
  reason?: GpsRejectReason;
  distanceMeters: number;
  speedKmh: number;
  isAbnormal: boolean;
}

const EARTH_RADIUS_M = 6371000;

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

export function distanceToEstimatedSteps(distanceMeters: number): number {
  if (!Number.isFinite(distanceMeters) || distanceMeters <= 0) return 0;
  return Math.floor(distanceMeters / WALKING_STEP_METERS);
}

export function clampDailySteps(steps: number): number {
  if (!Number.isFinite(steps) || steps <= 0) return 0;
  return Math.min(WALKING_DAILY_STEP_LIMIT, Math.floor(steps));
}

export function eligibleMilestonesFor(totalSteps: number): number {
  if (!Number.isFinite(totalSteps) || totalSteps < WALKING_MILESTONE_STEPS) return 0;
  return Math.floor(totalSteps / WALKING_MILESTONE_STEPS);
}

export function evaluateGpsSample(
  prev: GpsPoint | null,
  next: GpsPoint
): GpsEvaluation {
  if (!Number.isFinite(next.lat) || !Number.isFinite(next.lng)) {
    return { accepted: false, reason: 'weak_gps', distanceMeters: 0, speedKmh: 0, isAbnormal: false };
  }
  if (!Number.isFinite(next.accuracy) || next.accuracy > MAX_GPS_ACCURACY_METERS) {
    return { accepted: false, reason: 'weak_gps', distanceMeters: 0, speedKmh: 0, isAbnormal: false };
  }
  if (typeof next.speedMs === 'number' && Number.isFinite(next.speedMs) && next.speedMs >= 0) {
    const reportedKmh = next.speedMs * 3.6;
    if (reportedKmh > WALKING_MAX_SPEED_KMH) {
      return {
        accepted: false,
        reason: 'too_fast',
        distanceMeters: 0,
        speedKmh: reportedKmh,
        isAbnormal: true,
      };
    }
  }
  if (!prev) {
    return { accepted: true, distanceMeters: 0, speedKmh: 0, isAbnormal: false };
  }
  const dtSec = (next.timestamp - prev.timestamp) / 1000;
  if (!Number.isFinite(dtSec) || dtSec < MIN_DT_SECONDS) {
    return { accepted: false, reason: 'bad_time', distanceMeters: 0, speedKmh: 0, isAbnormal: false };
  }
  const dist = haversineMeters(prev.lat, prev.lng, next.lat, next.lng);
  if (dist < MIN_MOVE_METERS) {
    return { accepted: false, reason: 'too_close', distanceMeters: dist, speedKmh: 0, isAbnormal: false };
  }
  const speedKmh = (dist / dtSec) * 3.6;
  if (dist > MAX_JUMP_METERS) {
    return {
      accepted: false,
      reason: 'jump',
      distanceMeters: dist,
      speedKmh,
      isAbnormal: true,
    };
  }
  if (speedKmh > WALKING_MAX_SPEED_KMH) {
    return {
      accepted: false,
      reason: 'too_fast',
      distanceMeters: dist,
      speedKmh,
      isAbnormal: true,
    };
  }
  return { accepted: true, distanceMeters: dist, speedKmh, isAbnormal: false };
}
