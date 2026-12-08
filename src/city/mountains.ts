// Mountain ranges and the natural ground height (SEOUL.md 5.1). Pure functions only.
import { CALLS } from './calls';
import { noise2, ridged2 } from './noise';
import { clamp, closestSegmentT, smoothstep } from './math';
import type { Mountain, Vec2 } from './types';

/**
 * Mountain ranges as ridge skeletons: spine nodes (summits, sub-peaks, saddles) with heights,
 * and the half width of the base. 북악 and 인왕 share one range joined by a saddle. Heights are
 * real elevation × 0.375 (SEOUL.md 5.1).
 */
interface RangeNode {
  x: number;
  z: number;
  h: number;
  w?: number;
}

interface Range {
  ids: readonly string[];
  /** Spine nodes; `w` overrides the range's base half width at that node. */
  nodes: readonly RangeNode[];
  /** Base half width (m) where the spine is at its highest. */
  width: number;
}

const RANGES: readonly Range[] = [
  {
    // East-west ridge; the west end stays short so the 용산 tower field keeps low ground.
    ids: ['namsan'],
    nodes: [
      { x: -265, z: -400, h: 66 },
      { x: -176, z: -389, h: 100 },
      { x: -85, z: -380, h: 80 },
      { x: 0, z: -372, h: 58 },
    ],
    width: 330,
  },
  {
    ids: ['inwang', 'bugak'],
    nodes: [
      // 인왕 keeps a narrower base so its foot is low at the palace wall.
      { x: -610, z: -1000, h: 88, w: 400 },
      { x: -530, z: -1050, h: 125, w: 400 },
      { x: -440, z: -1120, h: 94, w: 410 },
      { x: -330, z: -1130, h: 70 },
      { x: -200, z: -1180, h: 128 },
      { x: -90, z: -1215, h: 100 },
      { x: 20, z: -1260, h: 74 },
    ],
    width: 420,
  },
  {
    // A long, low north-south ridge.
    ids: ['achasan'],
    nodes: [
      { x: 1660, z: -1040, h: 75 },
      { x: 1625, z: -920, h: 94 },
      { x: 1615, z: -800, h: 106 },
      { x: 1605, z: -750, h: 74, w: 280 },
    ],
    width: 330,
  },
  {
    // Summit just south of the map edge (z 1300): only the north slope is on the map.
    ids: ['gwanak'],
    nodes: [
      { x: -760, z: 1390, h: 100 },
      { x: -480, z: 1390, h: 150 },
      { x: -260, z: 1400, h: 110 },
    ],
    width: 480,
  },
  {
    ids: ['wausan'],
    nodes: [
      { x: -1060, z: -730, h: 19 },
      { x: -1010, z: -700, h: 25 },
      { x: -950, z: -690, h: 18 },
    ],
    width: 150,
  },
];

const PEAKS: readonly { id: string; name: string; peak: Vec2; height: number }[] = [
  { id: 'namsan', name: '남산', peak: { x: -176, z: -389 }, height: 100 },
  { id: 'bugak', name: '북악산', peak: { x: -200, z: -1180 }, height: 128 },
  { id: 'inwang', name: '인왕산', peak: { x: -530, z: -1050 }, height: 125 },
  { id: 'achasan', name: '아차산', peak: { x: 1615, z: -800 }, height: 106 },
  { id: 'gwanak', name: '관악산', peak: { x: -480, z: 1390 }, height: 150 },
  // North of 강변북로 (which runs ~ z -490 here), under the 홍대 alleys.
  { id: 'wausan', name: '와우산', peak: { x: -1010, z: -700 }, height: 25 },
];

/**
 * Peaks. `radius` bounds the peak's share of its range: the spine nodes nearer to it than to the
 * range's other peak, half a spine segment past them, plus the base half width. The radii of a
 * range's peaks together cover all of its ground (h > 0), and a shared range is not covered
 * twice (북악 and 인왕 split at the saddle).
 */
export const MOUNTAINS: readonly Mountain[] = PEAKS.map((m) => {
  const r = RANGES.find((g) => g.ids.includes(m.id)) as Range;
  const others = PEAKS.filter((q) => q.id !== m.id && r.ids.includes(q.id));
  const d = (n: RangeNode, q: Vec2): number => Math.hypot(n.x - q.x, n.z - q.z);
  const own = r.nodes.filter((n) => others.every((q) => d(n, m.peak) <= d(n, q.peak)));
  // Only a shared range needs the half segment past the split (the saddle stretch).
  let seg = 0;
  for (let i = 0; i < r.nodes.length - 1 && others.length > 0; i++) {
    const a = r.nodes[i] as RangeNode;
    const b = r.nodes[i + 1] as RangeNode;
    seg = Math.max(seg, Math.hypot(b.x - a.x, b.z - a.z));
  }
  const wide = Math.max(...r.nodes.map((n) => n.w ?? r.width));
  const reach = Math.max(...own.map((n) => d(n, m.peak)));
  return { ...m, radius: Math.ceil(reach + seg / 2 + wide) };
});

export const TERRAIN = {
  /** v2 hill edge, kept for terrain's mesh refinement band until it follows MOUNTAINS. */
  hillStartZ: -650,
  /** Relative amplitude of the ridged noise on mountain slopes. */
  detail: 0.1,
  /** Base wavelength (m) of the ridged noise. */
  scale: 180,
  /** Domain-warp strength, in noise wavelengths (~70 m at scale 180). */
  warp: 0.4,
  seed: 3301,
} as const;

/** Raised cosine: 1 at u = 0, 0 for u >= 1, zero slope at both ends. */
function rcos(u: number): number {
  return u >= 1 ? 0 : 0.5 * (1 + Math.cos(Math.PI * u));
}

/**
 * Cross profile at s = distance / base half width: a rounded crest, a steep mid slope ending at
 * 62 % of the width, then a low foot (18 % of the height) that eases into the plain. At the
 * range widths the foot (outer 40 %) stays under ~15 % slope, where hillside houses stand.
 */
function profile(s: number): number {
  return 0.82 * rcos(s / 0.62) + 0.18 * rcos(s);
}

const RANGE_BOX = RANGES.map((r) => {
  const xs = r.nodes.map((n) => n.x);
  const zs = r.nodes.map((n) => n.z);
  const w = Math.max(...r.nodes.map((n) => n.w ?? r.width));
  return {
    x0: Math.min(...xs) - w,
    x1: Math.max(...xs) + w,
    z0: Math.min(...zs) - w,
    z1: Math.max(...zs) + w,
    top: Math.max(...r.nodes.map((n) => n.h)),
  };
});

/**
 * Ground footprint of each mountain range (ids of its peaks, axis-aligned box of the base, peak
 * height). Bake per-range masks over these boxes: a shared range (북악·인왕) is one box.
 */
export const MOUNTAIN_RANGES: readonly {
  ids: readonly string[];
  x0: number;
  x1: number;
  z0: number;
  z1: number;
  top: number;
}[] = RANGES.map((r, k) => ({ ids: r.ids, ...(RANGE_BOX[k] as (typeof RANGE_BOX)[number]) }));

/** Height of one range without noise: the max over spine segments of h(t) · profile. */
function rangeHeight(r: Range, top: number, x: number, z: number): number {
  let h = 0;
  for (let i = 0; i < r.nodes.length - 1; i++) {
    const a = r.nodes[i] as RangeNode;
    const b = r.nodes[i + 1] as RangeNode;
    const t = closestSegmentT({ x, z }, a, b);
    const d = Math.hypot(x - (a.x + (b.x - a.x) * t), z - (a.z + (b.z - a.z) * t));
    const hs = a.h + (b.h - a.h) * t * t * (3 - 2 * t);
    // Lower spine stretches (saddles) are narrower, so cols read as notches.
    const wa = a.w ?? r.width;
    const w = (wa + ((b.w ?? r.width) - wa) * t) * (0.6 + (0.4 * hs) / top);
    if (d >= w) continue;
    h = Math.max(h, hs * profile(d / w));
  }
  return h;
}

/** Namsan's summit stays a level pad for the mast (SEOUL.md 4.5). */
const NAMSAN = PEAKS.find((m) => m.id === 'namsan') as (typeof PEAKS)[number];
// The pad sits a little under the spine top so it meets the ground ringing the summit.
const NAMSAN_PAD = { x: NAMSAN.peak.x, z: NAMSAN.peak.z, r: 35, blend: 30, h: NAMSAN.height - 5 };

/** Walled palace grounds (SEOUL.md 4.5): level ground south of 북악. Shared with the zone. */
export const PALACE_RECT = { x0: -320, x1: -60, z0: -880, z1: -720 } as const;
const PALACE_FADE = 25;
const PALACE_FADE_MAX = 120;

/**
 * Natural ground height (river channel NOT carved): the max of the mountain bumps, 0 on the
 * plain. Continuous everywhere.
 */
export function terrainHeight(x: number, z: number): number {
  return terrainSample(x, z).h;
}

/** Ground height and the peak height of the range that made it (0, 0 on the plain). */
function terrainSample(x: number, z: number): { h: number; top: number } {
  // Counted here so isForest's direct samples count as height evaluations too.
  CALLS.terrainHeight++;
  let h = 0;
  let top = 1;
  for (let k = 0; k < RANGES.length; k++) {
    const bx = RANGE_BOX[k] as (typeof RANGE_BOX)[number];
    if (x < bx.x0 || x > bx.x1 || z < bx.z0 || z > bx.z1) continue;
    const rh = rangeHeight(RANGES[k] as Range, bx.top, x, z);
    if (rh > h) {
      h = rh;
      top = bx.top;
    }
  }
  if (h === 0) return { h: 0, top: 0 };
  // Spurs and gullies: domain-warped ridged noise, growing from the mid slope up.
  const b = h / top;
  const wgt = smoothstep(0.08, 0.45, b);
  if (wgt > 0) {
    const u = x / TERRAIN.scale;
    const v = z / TERRAIN.scale;
    const wu = u + TERRAIN.warp * (noise2(u * 0.5, v * 0.5, TERRAIN.seed + 7) - 0.5);
    const wv = v + TERRAIN.warp * (noise2(u * 0.5 + 31, v * 0.5 + 17, TERRAIN.seed + 9) - 0.5);
    const n = ridged2(wu, wv, TERRAIN.seed, 3);
    h *= 1 + TERRAIN.detail * wgt * (2 * n - 1);
  }
  const pd = Math.hypot(x - NAMSAN_PAD.x, z - NAMSAN_PAD.z);
  if (pd < NAMSAN_PAD.r + NAMSAN_PAD.blend) {
    const f = 1 - smoothstep(NAMSAN_PAD.r, NAMSAN_PAD.r + NAMSAN_PAD.blend, pd);
    h += (NAMSAN_PAD.h - h) * f;
  }
  if (h === 0) return { h: 0, top: 0 };
  // The palace grounds are a level court at the foot of 북악. The fade back to the slope is at
  // least PALACE_FADE m and grows with the ground it meets (2.5 m per m of height, up to
  // PALACE_FADE_MAX), so the cut stays near 60 % slope instead of a cliff.
  const dx = Math.max(PALACE_RECT.x0 - x, 0, x - PALACE_RECT.x1);
  const dz = Math.max(PALACE_RECT.z0 - z, 0, z - PALACE_RECT.z1);
  const out = Math.hypot(dx, dz);
  const fade = clamp(2.5 * h, PALACE_FADE, PALACE_FADE_MAX);
  return { h: out >= fade ? h : h * smoothstep(0, fade, out), top };
}

/** Steepest ground slope (rise / run) at (x, z), from central differences 2 m apart. */
export function terrainSlope(x: number, z: number): number {
  const e = 2;
  const gx = (terrainHeight(x + e, z) - terrainHeight(x - e, z)) / (2 * e);
  const gz = (terrainHeight(x, z + e) - terrainHeight(x, z - e)) / (2 * e);
  return Math.hypot(gx, gz);
}

/** Slope above which the ground stays forest (manager rule: 25 %). */
export const FOREST_SLOPE = 0.25;
/** Share of a mountain's peak height above which its ground stays forest. */
export const FOREST_LINE = 0.55;
/** Highest ground (m) a building over TALL_H may stand on. */
export const TALL_GROUND = 20;
export const TALL_H = 40;

/**
 * True where the mountains stay wooded: slopes over FOREST_SLOPE or ground above FOREST_LINE of
 * the local mountain's height. Nothing is built there (hillside houses stop below it).
 */
export function isForest(x: number, z: number): boolean {
  const { h, top } = terrainSample(x, z);
  if (h <= 0) return false;
  // The forest line is a share of the range that raised this ground, not of any nearby peak.
  return h > FOREST_LINE * top || terrainSlope(x, z) > FOREST_SLOPE;
}
