import {
  roadSurfaceY,
  surfaceHeight,
  type BuildingFace,
  type BuildingSpec,
  type Layout,
  type Vec3,
} from '../city/layout';
import { MATERIAL, NEON, type NeonName } from '../core/palette';
import { hdrColor } from './geom';
import type { LightCandidate } from './lights';
import type { nearestRoadIndex } from './roadIndex';
import type { FlatSign, Placement } from './signBase';
import { signColor, type DecalInstance, type HaloInstance } from './signs';
import { poolColor } from './street';
import type { StreetPlan } from './streetPlan';
import { stringPoint, wallHit, type BulbString } from './strings';

const MAX_DECALS = 1500;
/** Decals on the carriageway (up to this far past its edge, m) sit on that road's surface. */
export const DECAL_ROAD_GAP = 0.5;
const SHOP_POOL_MAX = 400;
const SHOP_POOL_R = 3.5;
const shopPool = hdrColor(NEON.windowWarm.hex, 0.8);

const SCREEN_HUES: readonly NeonName[] = ['neonCyan', 'neonOrange', 'neonMagenta'];

export function haloList(P: Placement): HaloInstance[] {
  const out: HaloInstance[] = [];
  for (const s of P.screens) {
    out.push({
      x: s.x,
      y: s.y,
      z: s.z,
      size: Math.sqrt(s.w * s.h) * 0.3,
      color: signColor(SCREEN_HUES[s.hue] ?? 'neonCyan', 0.9),
      zone: s.zone,
    });
  }
  for (const r of P.rings) {
    out.push({
      x: r.x,
      y: r.y,
      z: r.z,
      size: r.radius * 0.9,
      color: signColor(r.color, 0.8),
      zone: r.zone,
    });
  }
  for (const f of P.flats) {
    if (f.kind !== 'vtext') continue;
    out.push({
      x: f.x,
      y: f.y,
      z: f.z,
      size: Math.sqrt(f.w * f.h) * 0.45,
      color: signColor(f.color, 0.7),
      zone: f.zone,
    });
  }
  for (const c of P.crosses) {
    out.push({
      x: c.x,
      y: c.roofY + c.poleH + c.h * 0.6,
      z: c.z,
      size: c.h * 0.35,
      color: signColor('neonRed', 0.7),
      zone: c.zone,
    });
  }
  for (const t of P.tubes) {
    out.push({
      x: t.x,
      y: (t.y0 + t.y1) / 2,
      z: t.z,
      size: Math.sqrt(t.y1 - t.y0) * 0.9,
      color: signColor(t.color, 0.6),
      zone: t.zone,
    });
  }
  return out;
}

export function decalList(
  P: Placement,
  street: StreetPlan,
  faces: readonly (readonly BuildingFace[])[],
  roadY: number,
  nearestRoad: ReturnType<typeof nearestRoadIndex>,
  buildings: readonly BuildingSpec[],
): DecalInstance[] {
  const out: (DecalInstance & { h: number })[] = [];
  const pools: DecalInstance[] = [];
  const roadGap = (x: number, z: number): number => nearestRoad(x, z).gap;
  // On the carriageway the road surface (hillside roads sit higher); off it the bare ground. The
  // switch is at the road edge, where the curb changes the height anyway: roads near the river
  // channel have ground (surfaceHeight) a few meters off that differs from the terrain under the road.
  const ground = (x: number, z: number): number => {
    const { road, gap } = nearestRoad(x, z);
    return (
      (road && gap < DECAL_ROAD_GAP ? roadSurfaceY(x, z, road) : surfaceHeight(x, z) + roadY) + 0.04
    );
  };
  // Start wall-sign reflections at the carriageway edge: on the sidewalk slab they are hidden.
  const outFromWall = (x: number, z: number): number => {
    const gap = roadGap(x, z);
    return Number.isFinite(gap) ? Math.min(8, Math.max(3, gap + 0.3)) : 3;
  };
  for (const s of [...P.flats, ...street.flats]) {
    // Painted walls are lit by their lamps, not glowing: no reflection on the road.
    if (s.kind === 'crown' || s.wash) continue;
    const f = s.face >= 0 ? faces[s.building]?.[s.face] : undefined;
    const nx = f ? f.normal.x : s.nx;
    const nz = f ? f.normal.z : s.nz;
    const out3 = f ? outFromWall(s.x, s.z) : 0.5;
    const x = s.x + nx * out3;
    const z = s.z + nz * out3;
    const y = ground(x, z);
    // Heights above the street, so signs on hillside buildings keep their reflections.
    const baseAbove = s.y0 - y;
    if (baseAbove > 30) continue;
    const hAbove = Math.max(0, s.y - y);
    out.push({
      x,
      y,
      z,
      width: Math.max(0.5, Math.min(s.kind === 'blade' ? s.h * 0.15 : s.w, 14) * 0.6),
      length: Math.min(25, 6 + hAbove * 0.9),
      color: signColor(s.color, s.kind === 'panel' ? 0.6 : 1.1),
      h: baseAbove,
    });
  }
  for (const s of P.screens) {
    const x = s.x + s.nx * 6;
    const z = s.z + s.nz * 6;
    out.push({
      x,
      y: ground(x, z),
      z,
      width: s.w * 0.6,
      length: 25,
      color: signColor(SCREEN_HUES[s.hue] ?? 'neonCyan', 0.8),
      h: 0,
    });
  }
  // Warm shopfront spill on the ground in front of every lit ground-floor band in nightlife.
  for (const s of P.flats) {
    if (s.kind !== 'band' || s.building < 0) continue;
    const b = buildings[s.building];
    if (!b || b.district !== 'nightlife' || s.y0 > b.baseY + b.groundFloorH + 1) continue;
    const f = faces[s.building]?.[s.face];
    if (!f) continue;
    // Past the sidewalk edge like the sign reflections: on the sidewalk slab the pool is hidden.
    const off = outFromWall(s.x, s.z) + SHOP_POOL_R * 0.5;
    const x = s.x + f.normal.x * off;
    const z = s.z + f.normal.z * off;
    if (pools.length < SHOP_POOL_MAX) {
      pools.push({ x, y: ground(x, z), z, width: SHOP_POOL_R, length: -1, color: shopPool });
    }
  }
  for (const p of street.pools) {
    out.push({ x: p.x, y: p.y, z: p.z, width: p.radius, length: -1, color: poolColor(p), h: 0 });
  }
  for (const st of street.stalls) {
    out.push({
      x: st.x,
      y: st.y + 0.04,
      z: st.z,
      width: 2.4,
      length: 10,
      color: signColor('neonOrange', 1),
      h: 0,
    });
  }
  out.sort((a, b) => a.h - b.h);
  // Shopfront pools have their own cap, so they never push sign reflections out of the list.
  return [...out.slice(0, MAX_DECALS), ...pools];
}

export function lightCandidates(P: Placement, street: StreetPlan): LightCandidate[] {
  const out: LightCandidate[] = [];
  for (const l of street.lamps) {
    if (l.scale < 1) continue;
    out.push({
      group: 'street',
      x: l.hx,
      y: l.hy - 0.5,
      z: l.hz,
      color: hdrColor(l.kind === 'core' ? MATERIAL.streetLightCore : MATERIAL.streetLightSodium, 1),
      intensity: 120,
      distance: 38,
    });
  }
  for (const s of P.screens) {
    out.push({
      group: 'screen',
      x: s.x + s.nx * 18,
      y: s.y - s.h * 0.25,
      z: s.z + s.nz * 18,
      color: screenLightColor(NEON[SCREEN_HUES[s.hue] ?? 'neonCyan'].hex),
      intensity: SCREEN_LIGHT_INTENSITY,
      distance: 140,
    });
  }
  for (const st of street.stalls) {
    out.push({
      group: st.river ? 'river' : 'stall',
      x: st.x,
      y: st.y + 1.6,
      z: st.z,
      color: hdrColor(NEON.neonOrange.hex, 1),
      intensity: 70,
      distance: 18,
    });
  }
  return out;
}

const CABLE_MAX_REACH = 8;
const CABLE_STEP = 0.25;
const CABLE_RISE = 1;

/** Each string as short straight pieces along its sag, for the shared cable mesh. */
export function stringWires(strings: readonly BulbString[]): { a: Vec3; b: Vec3 }[] {
  const out: { a: Vec3; b: Vec3 }[] = [];
  for (const st of strings) {
    for (let i = 0; i < STRING_PIECES; i++) {
      out.push({
        a: stringPoint(st, i / STRING_PIECES),
        b: stringPoint(st, (i + 1) / STRING_PIECES),
      });
    }
  }
  return out;
}

const STRING_PIECES = 4;

// A banner cable runs from the banner end across the road until it meets a facade; without a
// wall within reach there is no cable (nothing to tie it to).
export function bannerWires(flats: readonly FlatSign[], L: Layout): { a: Vec3; b: Vec3 }[] {
  const out: { a: Vec3; b: Vec3 }[] = [];
  for (const s of flats) {
    if (s.building >= 0) continue;
    const tx = -s.nz;
    const tz = s.nx;
    const y = s.y1 + CABLE_RISE;
    for (const side of [-1, 1]) {
      const ex = s.x + (tx * side * s.w) / 2;
      const ez = s.z + (tz * side * s.w) / 2;
      const d = wallHit(L, ex, y, ez, tx * side, tz * side, CABLE_MAX_REACH, CABLE_STEP);
      if (d === null) continue;
      const x = ex + tx * side * d;
      const z = ez + tz * side * d;
      const anchor = { x: x - tx * side * CABLE_STEP, y, z: z - tz * side * CABLE_STEP };
      out.push({ a: { x: ex, y: s.y1, z: ez }, b: anchor });
    }
  }
  return out;
}

/**
 * Media-screen spill on the street: half white, so white and yellow road markings keep their own
 * color under a weak tint instead of turning the screen's hue.
 */
const SCREEN_LIGHT_INTENSITY = 3500;
const SCREEN_LIGHT_WHITE = 0.5;

function screenLightColor(hex: number): [number, number, number] {
  const [r, g, b] = hdrColor(hex, 1);
  const w = SCREEN_LIGHT_WHITE;
  return [r + (1 - r) * w, g + (1 - g) * w, b + (1 - b) * w];
}
