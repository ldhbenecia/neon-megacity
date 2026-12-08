import { clamp, smoothstep } from '../city/math';
import { CLOUD_LAYERS } from './time';

export const WETNESS = {
  dry: 0.55,
  wet: 1,
  riseSeconds: 30,
  fallSeconds: 120,
  rainThreshold: 0.05,
} as const;

function isRaining(rain: number): boolean {
  return rain >= WETNESS.rainThreshold;
}

export function wetnessTarget(rain: number): number {
  return isRaining(rain) ? WETNESS.wet : WETNESS.dry;
}

export function stepWetness(wetness: number, rain: number, dt: number): number {
  const span = WETNESS.wet - WETNESS.dry;
  if (isRaining(rain)) return Math.min(WETNESS.wet, wetness + (span / WETNESS.riseSeconds) * dt);
  if (wetness <= WETNESS.dry) return wetness;
  return Math.max(WETNESS.dry, wetness - (span / WETNESS.fallSeconds) * dt);
}

/** Seconds for `env.rain` to cover ~95% of the gap to `env.rainTarget`. */
const RAIN_EASE_SECONDS = 4;

export function stepRain(rain: number, target: number, dt: number): number {
  const k = 1 - Math.exp((-3 * dt) / RAIN_EASE_SECONDS);
  const next = rain + (target - rain) * k;
  return Math.abs(target - next) < 1e-3 ? target : next;
}

export const RAIN = {
  maxDrops: 12000,
  box: 120,
  lengthMin: 0.6,
  lengthMax: 1.2,
  speedMin: 18,
  speedMax: 24,
  slantMinDeg: 4,
  slantMaxDeg: 8,
  alphaMin: 0.12,
  alphaMax: 0.25,
  neonShare: 0.1,
  fadeAltitude: [CLOUD_LAYERS.lowY - 170, CLOUD_LAYERS.lowY + 110],
} as const;

export function rainDropCount(rain: number, maxDrops: number = RAIN.maxDrops): number {
  if (!isRaining(rain)) return 0;
  return Math.round(maxDrops * (0.25 + 0.75 * clamp(rain, 0, 1)));
}

export function rainAlpha(rain: number): number {
  return RAIN.alphaMin + (RAIN.alphaMax - RAIN.alphaMin) * clamp(rain, 0, 1);
}

export function rainSlantRadians(rain: number): number {
  return (
    ((RAIN.slantMinDeg + (RAIN.slantMaxDeg - RAIN.slantMinDeg) * clamp(rain, 0, 1)) * Math.PI) / 180
  );
}

export function rainAltitudeFade(cameraY: number): number {
  return 1 - smoothstep(RAIN.fadeAltitude[0], RAIN.fadeAltitude[1], cameraY);
}

/** Lens drop amount: none in light and moderate rain, building up only in a downpour. */
export function lensDropsFor(rain: number): number {
  return smoothstep(0.6, 0.95, rain);
}
