import { SKYLINE_PEAK } from '../constants';
import { YEOUIDO_PEAK } from '../districts';
import type { Landmark, Vec2 } from '../types';

interface TowerTier {
  count: number;
  h: readonly [number, number];
  size: readonly [number, number];
}

export interface MegaPlan {
  peak: Vec2;
  tiers: readonly TowerTier[];
  landmark: Landmark['id'];
  // 랜드마크 반경 r 안에서 maxH 초과 금지, low.dir 쪽 반평면은 low.maxH 초과 금지
  clearing?: { r: number; maxH: number; low?: { dir: Vec2; maxH: number } };
}

export const MAX_SLENDER = 10; // 높이 / √(w·d) 상한

export const MEGA: Record<string, MegaPlan> = {
  yongsan: {
    peak: SKYLINE_PEAK,
    tiers: [
      { count: 1, h: [600, 600], size: [80, 88] },
      { count: 6, h: [280, 450], size: [46, 54] },
      { count: 16, h: [120, 250], size: [26, 32] },
      { count: 18, h: [40, 110], size: [26, 40] },
    ],
    landmark: 'yongsan-apex',
  },
  yeouido: {
    peak: YEOUIDO_PEAK,
    tiers: [
      { count: 1, h: [380, 380], size: [60, 66] }, // 파크원. 63빌딩(250 m)은 동쪽 끝 랜드마크로 따로 선다
      { count: 3, h: [280, 340], size: [40, 44] }, // 동쪽 절반에만 서서 넷은 안 들어가는 시드가 있다
      { count: 16, h: [120, 220], size: [22, 28] },
      { count: 12, h: [40, 100], size: [24, 36] },
    ],
    landmark: 'yeouido-parc1',
    clearing: { r: 160, maxH: 260 },
  },
  jamsil: {
    peak: { x: 1650, z: 330 },
    tiers: [
      { count: 1, h: [555, 555], size: [70, 78] },
      { count: 10, h: [150, 300], size: [34, 44] },
      { count: 16, h: [40, 110], size: [26, 40] },
    ],
    landmark: 'jamsil-blade',
    clearing: { r: 280, maxH: 250, low: { dir: { x: 0, z: 1 }, maxH: 110 } }, // 남쪽 석촌호수 쪽은 낮게
  },
};

export function crowdsLandmark(
  plan: MegaPlan,
  apex: Vec2,
  x: number,
  z: number,
  h: number,
): boolean {
  const c = plan.clearing;
  if (!c) return false;
  const dx = x - apex.x;
  const dz = z - apex.z;
  if (Math.hypot(dx, dz) >= c.r) return false;
  if (h > c.maxH) return true;
  return c.low !== undefined && h > c.low.maxH && dx * c.low.dir.x + dz * c.low.dir.z > 0;
}

export const TOWER_GAP = 8; // m
