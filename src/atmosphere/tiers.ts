import { RAIN } from './weather';

export const LENS = { aberration: 0.0012, vignette: 0.38, grain: 0.025 } as const;

export function msaaSamplesFor(pixelRatio: number): number {
  if (pixelRatio <= 1.01) return 4;
  if (pixelRatio < 1.5) return 2;
  return 0;
}

// UnrealBloomPass가 내부에서 다시 절반으로 줄인다
export function bloomScaleFor(pixelRatio: number, tier: number): number {
  return Math.min(pixelRatio, 1) * (tier >= 1 ? 0.5 : 1);
}

export function userTier(quality: string): number {
  return quality === 'medium' ? 1 : quality === 'low' ? 2 : 0;
}

export function rainPoolFor(tier: number): number {
  return tier >= 2 ? 0 : tier >= 1 ? RAIN.maxDrops / 2 : RAIN.maxDrops;
}

export function bloomMipsFor(tier: number): number {
  return tier >= 2 ? 3 : tier >= 1 ? 4 : 5;
}

export function skyExtrasFor(tier: number): boolean {
  return tier < 2;
}
