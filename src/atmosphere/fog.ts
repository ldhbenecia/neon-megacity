import { type RGB } from '../core/palette';
import { clamp, smoothstep } from '../city/math';

const FOG = {
  rainDensityGain: 0.5,
  rainBrighten: 0.12,
} as const;

/** Map extent (m) the fog densities and the cloud city glow were tuned on (layout v2). */
export const TUNED_EXTENT = 2400;

/**
 * Fog density factor for a map `extent` m across. The square root thins the fog less than the map
 * grows, so the far districts still sink into strong aerial perspective (v2: 1, v3 4000 m: 0.77).
 */
export function mapFogScale(extent: number): number {
  return Math.sqrt(TUNED_EXTENT / Math.max(1, extent));
}

export function fogBrightness(rain: number): number {
  return 1 + FOG.rainBrighten * clamp(rain, 0, 1);
}

export interface FogState {
  density: number;
  color: RGB;
}

export function computeFog(
  base: { fogColor: RGB; fogDensity: number },
  rain: number,
  userScale = 1,
): FogState {
  const k = fogBrightness(rain);
  const [cr, cg, cb] = base.fogColor;
  return {
    density:
      base.fogDensity * (1 + FOG.rainDensityGain * clamp(rain, 0, 1)) * Math.max(0, userScale),
    color: [Math.min(1, cr * k), Math.min(1, cg * k), Math.min(1, cb * k)],
  };
}

export function sunScatterStrength(sunElevation: number): number {
  return smoothstep(-0.1, 0.03, sunElevation);
}
