import { DEG } from '../city/math';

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

// 품질 티어별 해 그림자(docs/PERF.md). castShadow는 건드리지 않아 프로그램 변형이 바뀌지 않는다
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
  minInterval: 1, // 초
  maxInterval: 4, // 초
} as const;

// 절두체가 움직이면 즉시 갱신: 광원 타깃이 따라가므로 이전 맵은 그림자를 자른다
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
