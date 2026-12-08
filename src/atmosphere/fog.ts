import { type RGB } from '../core/palette';
import { clamp, smoothstep } from '../city/math';

const FOG = {
  rainDensityGain: 0.5,
  rainBrighten: 0.12,
} as const;

export const TUNED_EXTENT = 2400; // m, 안개 밀도와 구름 도시광을 맞춘 맵 크기(v2)

// 제곱근이라 맵이 커져도 안개가 덜 옅어져 먼 구역이 여전히 잠긴다(v2: 1, 4000 m: 0.77)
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
