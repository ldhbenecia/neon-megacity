import { DEG } from './sun';

export interface ShadowFrame {
  cx: number;
  cz: number;
  half: number;
}

export const SHADOW_SNAP = { grid: 64, ratio: 1.25, minHalf: 220, maxHalf: 1400 } as const;

export function shadowFrameFor(
  targetX: number,
  targetZ: number,
  cameraDistance: number,
): ShadowFrame {
  const { grid, ratio, minHalf, maxHalf } = SHADOW_SNAP;
  const want = Math.min(maxHalf, Math.max(minHalf, cameraDistance * 1.1));
  const k = Math.ceil(Math.log(want / minHalf) / Math.log(ratio) - 1e-9);
  return {
    cx: Math.round(targetX / grid) * grid + 0,
    cz: Math.round(targetZ / grid) * grid + 0,
    half: Math.min(maxHalf, minHalf * Math.pow(ratio, k)),
  };
}

/**
 * Sun shadow per user quality tier (docs/PERF.md). Only the map size, the refresh interval and
 * whether sun shadows show change: castShadow stays, so no program variant changes at runtime.
 * Low keeps the map allocated at intensity 0 and redraws it only when the map size changes.
 */
export function shadowKnobs(quality: string): {
  mapSize: number;
  minInterval: number;
  sunShadows: boolean;
} {
  if (quality === 'medium') return { mapSize: 1024, minInterval: 2, sunShadows: true };
  if (quality === 'low') return { mapSize: 1024, minInterval: 2, sunShadows: false };
  return { mapSize: 2048, minInterval: SHADOW_REFRESH.minInterval, sunShadows: true };
}

export const SHADOW_REFRESH = {
  sunEps: 0.5 * DEG,
  minInterval: 1,
  maxInterval: 4,
} as const;

// A moved frustum must refresh at once: the light target follows it, so a stale map clips shadows.
export function shouldRefreshShadow(
  frameChanged: boolean,
  sunAngleSinceLast: number,
  secondsSinceLast: number,
  warmup: boolean,
  minInterval: number = SHADOW_REFRESH.minInterval,
): boolean {
  if (frameChanged || warmup) return true;
  if (secondsSinceLast >= Math.max(SHADOW_REFRESH.maxInterval, minInterval)) return true;
  return sunAngleSinceLast >= SHADOW_REFRESH.sunEps && secondsSinceLast >= minInterval;
}
