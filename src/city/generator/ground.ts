import { createRng, type Rng } from '../../core/random';
import { hashString, obbBounds, obbSegmentDistance, toLocal, toWorld, type Obb } from '../math';
import { PALACE_RECT, isForest, MOUNTAIN_RANGES, terrainHeight } from '../river';
import { GridHash, segmentBounds } from '../spatial';
import type { DistrictZone, Vec2 } from '../types';

export const zoneRng = (seed: number, key: string): Rng =>
  createRng((seed ^ hashString(key)) >>> 0);

/** Obstacle capsule (segment + half width) that lots must not touch. */
interface Capsule {
  a: Vec2;
  b: Vec2;
  half: number;
}

export class Obstacles {
  readonly list: Capsule[] = [];
  readonly hash = new GridHash();
  add(a: Vec2, b: Vec2, half: number): void {
    this.hash.insert(this.list.length, segmentBounds(a, b, half));
    this.list.push({ a, b, half });
  }
  blocked(o: Obb): boolean {
    for (const i of this.hash.query(obbBounds(o))) {
      const c = this.list[i] as Capsule;
      if (obbSegmentDistance(o, c.a, c.b) < c.half) return true;
    }
    return false;
  }
}

/** Local (u, v) in a zone's grid frame → world. */
export function gridToWorld(zone: DistrictZone, u: number, v: number): Vec2 {
  const o = toWorld(u, v, zone.gridAngle);
  return { x: zone.origin.x + o.x, z: zone.origin.z + o.z };
}

export function gridRange(zone: DistrictZone): { u0: number; u1: number; v0: number; v1: number } {
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const p of zone.polygon) {
    const l = toLocal(p.x - zone.origin.x, p.z - zone.origin.z, zone.gridAngle);
    u0 = Math.min(u0, l.x);
    u1 = Math.max(u1, l.x);
    v0 = Math.min(v0, l.z);
    v1 = Math.max(v1, l.z);
  }
  return { u0, u1, v0, v1 };
}

/** Highest ground (m) a zone other than the hillside village builds or lays streets on. */
export const FLAT_GROUND = 6;

/**
 * Ground a zone may build on or run a street across: never forest, and above FLAT_GROUND only in
 * the hillside village (이태원·해방촌). The mountain feet stay green and empty (the terrain paints
 * forest from about this height), and no streetlight or car ends up on a slope.
 */
/** Inside some mountain range's box (elsewhere the ground is the flat plain). */
export const onRange = (x: number, z: number): boolean =>
  MOUNTAIN_RANGES.some((r) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1);

export function buildableGround(zone: DistrictZone, x: number, z: number): boolean {
  // Off every mountain range the ground is the plain: no terrain samples needed.
  if (!onRange(x, z)) return true;
  const h = terrainHeight(x, z);
  // isForest is false on flat ground (h 0): skip its slope samples there.
  if (h <= 0) return true;
  if (zone.kind !== 'hillside' && h > FLAT_GROUND) return false;
  return !isForest(x, z);
}

/** Depth (m) of the open band south of the palace wall: 광화문's forecourt along 세종대로. */
export const PALACE_FRONT_DEPTH = 40;
export const inKeepout = (keepout: readonly Obb[], x: number, z: number, pad: number): boolean =>
  keepout.some((k) => {
    const l = toLocal(x - k.x, z - k.z, k.rotY);
    return Math.abs(l.x) <= k.hw + pad && Math.abs(l.z) <= k.hd + pad;
  });

/**
 * Side midpoints of a lot are low enough (height only; corners and centre cover forest): a long
 * lot along a mountain foot can rise between its corners.
 */
export function sidesFlat(corners: readonly Vec2[], zone: DistrictZone): boolean {
  if (zone.kind === 'hillside') return true;
  for (let i = 0; i < 4; i++) {
    const a = corners[i] as Vec2;
    const b = corners[(i + 1) % 4] as Vec2;
    const mx = (a.x + b.x) / 2;
    const mz = (a.z + b.z) / 2;
    if (onRange(mx, mz) && terrainHeight(mx, mz) > FLAT_GROUND) return false;
  }
  return true;
}

export const PALACE_FRONT: Obb = {
  x: (PALACE_RECT.x0 + PALACE_RECT.x1) / 2,
  z: PALACE_RECT.z1 + PALACE_FRONT_DEPTH / 2,
  hw: (PALACE_RECT.x1 - PALACE_RECT.x0) / 2,
  hd: PALACE_FRONT_DEPTH / 2,
  rotY: 0,
};

/** Zones that get a road grid and lots. */
export function hasGrid(zone: DistrictZone): boolean {
  return zone.kind !== 'riverside' && zone.kind !== 'park' && zone.roadPitch > 0;
}
