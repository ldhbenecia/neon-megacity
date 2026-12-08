import { SKYLINE_PEAK } from '../constants';
import { riverOffset, riverWidthAt } from '../river';
import type { Landmark, Vec2 } from '../types';

interface TowerTier {
  count: number;
  /** Height range (m); the towers nearest the peak get the top of the range. */
  h: readonly [number, number];
  /** Footprint side range (m); always at least h / MAX_SLENDER. */
  size: readonly [number, number];
}

export interface MegaPlan {
  peak: Vec2;
  /** Tiers placed outward from the peak, tallest first. The first tier is the landmark. */
  tiers: readonly TowerTier[];
  landmark: Landmark['id'];
  /**
   * Open ground around the landmark so it stands alone: within `r` of it no other tower is taller
   * than `maxH`, and on the `low` side (a unit direction from the landmark) none taller than
   * `low.maxH`.
   */
  clearing?: { r: number; maxH: number; low?: { dir: Vec2; maxH: number } };
}

/** Tallest allowed height / footprint width (√(w·d)) for any building. */
export const MAX_SLENDER = 10;

/** Tower clusters per megacore zone: one apex, then stepped tiers (SEOUL.md 4.5, 7.5). */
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
    peak: riverOffset(-1090, riverWidthAt(-1090) / 2 + 170),
    tiers: [
      { count: 1, h: [430, 430], size: [56, 62] },
      { count: 4, h: [300, 360], size: [40, 44] },
      { count: 18, h: [120, 220], size: [22, 28] },
      { count: 12, h: [40, 100], size: [24, 36] },
    ],
    landmark: 'yeouido-gold',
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
    // 석촌호수 lies south of the tower: that side stays low.
    clearing: { r: 280, maxH: 250, low: { dir: { x: 0, z: 1 }, maxH: 110 } },
  },
};

/** True when a tower of height h at (x, z) would crowd the plan's landmark at `apex`. */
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

/** Clear gap kept between megacore towers (m). */
export const TOWER_GAP = 8;
