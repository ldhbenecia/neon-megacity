import { ZONES, zoneAt, zoneBank } from '../districts';
import { MAX_DECK_THICKNESS, MIN_ROAD_CLEARANCE, bridgeDeckY } from '../highways';
import { toLocal, type Obb } from '../math';
import { terrainHeight, waterClear } from '../river';
import type { Bridge, DistrictZone, NamedRoad, Road, RoadKind, Vec2 } from '../types';
import {
  zoneRng,
  gridToWorld,
  gridRange,
  onRange,
  buildableGround,
  inKeepout,
  hasGrid,
} from './ground';

const ROAD_STEP = 4;

/** Clip a grid line (local u or v = `fixed`, t0..t1 along the other axis) to the zone. */
function clipLine(
  zone: DistrictZone,
  fixed: number,
  along: 'u' | 'v',
  t0: number,
  t1: number,
  bridges: readonly Bridge[],
  keepout: readonly Obb[],
): { a: Vec2; b: Vec2 }[] {
  const runs: { a: Vec2; b: Vec2 }[] = [];
  const half = zone.roadWidth / 2 + 1;
  let start: number | null = null;
  const at = (t: number): Vec2 =>
    along === 'v' ? gridToWorld(zone, fixed, t) : gridToWorld(zone, t, fixed);
  const n = Math.ceil((t1 - t0) / ROAD_STEP);
  // Across-road offset to the two edges (the grid line's normal, half the road plus 1 m).
  const d0 = at(t0);
  const d1 = at(t0 + 1);
  const side = { x: -(d1.z - d0.z) * half, z: (d1.x - d0.x) * half };
  // Edges are checked only where the centerline already stands on raised ground: on the plain
  // (feet at most 15 % steep) a road half width away cannot reach forest or 6 m.
  const edgesOk = (p: Vec2): boolean =>
    buildableGround(zone, p.x, p.z) &&
    (!onRange(p.x, p.z) ||
      terrainHeight(p.x, p.z) <= 0.5 ||
      (buildableGround(zone, p.x + side.x, p.z + side.z) &&
        buildableGround(zone, p.x - side.x, p.z - side.z)));
  for (let i = 0; i <= n + 1; i++) {
    const t = t0 + i * ROAD_STEP;
    const p = at(t);
    const inside =
      i <= n &&
      zoneAt(p.x, p.z).id === zone.id &&
      edgesOk(p) &&
      !inKeepout(keepout, p.x, p.z, half) &&
      waterClear(p.x, p.z, half) &&
      !underLowDeck(bridges, p.x, p.z, half);
    if (inside && start === null) start = t;
    if (!inside && start !== null) {
      const end = t - ROAD_STEP;
      if (end - start >= 8) runs.push({ a: at(start), b: at(end) });
      start = null;
    }
  }
  return runs;
}

/**
 * True where a road of half width `half` at (x, z) would pass under a bridge approach with less
 * than MIN_ROAD_CLEARANCE (assuming the thickest allowed deck). Roads stop short of those spots.
 */
function underLowDeck(bridges: readonly Bridge[], x: number, z: number, half: number): boolean {
  for (const br of bridges) {
    const reach = br.width / 2 + 2 * half;
    if (
      x < Math.min(br.landA.x, br.landB.x) - reach ||
      x > Math.max(br.landA.x, br.landB.x) + reach
    ) {
      continue;
    }
    if (
      z < Math.min(br.landA.z, br.landB.z) - reach ||
      z > Math.max(br.landA.z, br.landB.z) + reach
    ) {
      continue;
    }
    // The road strip spans ±half around (x, z); check its centre and both edges along the
    // bridge axis, where the approach deck is lowest on the landing side.
    const ax = br.landB.x - br.landA.x;
    const az = br.landB.z - br.landA.z;
    const len = Math.hypot(ax, az);
    for (const k of [0, -half, half]) {
      const y = bridgeDeckY(br, x + (ax / len) * k, z + (az / len) * k, half);
      if (y !== null && y - MAX_DECK_THICKNESS < MIN_ROAD_CLEARANCE) return true;
    }
  }
  return false;
}

export function buildRoads(
  seed: number,
  bridges: readonly Bridge[],
  named: readonly NamedRoad[],
  keepout: readonly Obb[],
): Road[] {
  const roads: Road[] = [];
  const push = (kind: RoadKind, a: Vec2, b: Vec2, width: number, zone: DistrictZone): void => {
    roads.push({ id: roads.length, kind, a, b, width, district: zone.kind, zoneId: zone.id });
  };
  /**
   * Arterial a→b, cut where it would pass under a low approach of a bridge other than `own`
   * (named roads and avenues that start at a landing continue that bridge's deck).
   */
  const clipped = (a: Vec2, b: Vec2, width: number, own: (br: Bridge) => boolean): void => {
    const others = bridges.filter((br) => !own(br));
    const half = width / 2 + 1;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.ceil(len / ROAD_STEP);
    const at = (t: number): Vec2 => ({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    let start: number | null = null;
    for (let k = 0; k <= n + 1; k++) {
      const p = at(Math.min(1, k / n));
      const ok = k <= n && waterClear(p.x, p.z, half) && !underLowDeck(others, p.x, p.z, half);
      if (ok && start === null) start = Math.min(1, k / n);
      if (!ok && start !== null) {
        const end = Math.max(start, (k - 1) / n);
        if ((end - start) * len >= 8) {
          const ra = at(start);
          const rb = at(end);
          push('arterial', ra, rb, width, zoneAt((ra.x + rb.x) / 2, (ra.z + rb.z) / 2));
        }
        start = null;
      }
    }
  };
  for (const nr of named) {
    for (let i = 0; i < nr.points.length - 1; i++) {
      const a = nr.points[i] as Vec2;
      const b = nr.points[i + 1] as Vec2;
      // Only the segment that starts or ends at a landing continues that bridge's deck.
      const own = (br: Bridge): boolean =>
        [a, b].some((e) => [br.landA, br.landB].some((l) => Math.hypot(l.x - e.x, l.z - e.z) < 1));
      clipped(a, b, nr.width, own);
    }
  }
  for (const zone of ZONES) {
    if (!hasGrid(zone)) continue;
    // Riverside apartment strips are laid out as slab rows along the bank (bankRows), and the
    // palace court as halls on its axis (palaceHalls), not as grids.
    if (zone.kind === 'apartment' && zoneBank(zone.id)) continue;
    if (zone.kind === 'palace') continue;
    const rng = zoneRng(seed, `roads:${zone.id}`);
    const { u0, u1, v0, v1 } = gridRange(zone);
    const P = zone.roadPitch;
    const Q = zone.roadPitchV;
    const hill = zone.kind === 'hillside';
    // Lines of constant u run along v (for hillside: uphill, roughly north-south).
    for (let i = Math.floor(u0 / P); i <= Math.ceil(u1 / P); i++) {
      for (const { a, b } of clipLine(zone, i * P, 'v', v0, v1, bridges, keepout)) {
        if (!hill) {
          push(zone.roadKind, a, b, zone.roadWidth, zone);
          continue;
        }
        // Split uphill alleys per block; ~9% become stairs (계단).
        const la = toLocal(a.x - zone.origin.x, a.z - zone.origin.z, zone.gridAngle).z;
        const lb = toLocal(b.x - zone.origin.x, b.z - zone.origin.z, zone.gridAngle).z;
        const lo = Math.min(la, lb);
        const hi = Math.max(la, lb);
        let s = lo;
        while (s < hi - 1) {
          const e = Math.min(hi, (Math.floor(s / Q + 1e-6) + 1) * Q);
          if (e - s >= 8) {
            const stair = rng.chance(0.09);
            push(
              stair ? 'stair' : 'alley',
              gridToWorld(zone, i * P, s),
              gridToWorld(zone, i * P, e),
              stair ? 2.5 : zone.roadWidth,
              zone,
            );
          }
          s = e;
        }
      }
    }
    for (let j = Math.floor(v0 / Q); j <= Math.ceil(v1 / Q); j++) {
      for (const { a, b } of clipLine(zone, j * Q, 'u', u0, u1, bridges, keepout)) {
        push(zone.roadKind, a, b, zone.roadWidth, zone);
      }
    }
  }
  // Road bridge approach avenues continue 90 m into the districts on both banks.
  for (const br of bridges) {
    if (br.motif === 'railTruss') continue; // rail only: no road continues
    for (const [land, abut] of [
      [br.landA, br.a],
      [br.landB, br.b],
    ] as const) {
      const dx = land.x - abut.x;
      const dz = land.z - abut.z;
      const len = Math.hypot(dx, dz);
      const end = { x: land.x + (dx / len) * 90, z: land.z + (dz / len) * 90 };
      clipped(land, end, br.width, (o) => o === br);
    }
  }
  return roads;
}
