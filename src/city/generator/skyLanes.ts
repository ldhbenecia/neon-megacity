import { CatmullRomCurve3, Vector3 } from 'three';
import { TEHERAN } from '../districts';
import { SKYLINE_PEAK } from '../constants';
import { footprintObb, obbBounds, pointSegmentDistance } from '../math';
import { HALF_X, HALF_Z, RIVER } from '../river';
import { GridHash, segmentBounds } from '../spatial';
import type { BuildingSpec, SkyLane, Vec2 } from '../types';
import { MEGA } from './megaPlan';

/** Horizontal reach (m) and vertical margin (m) a sky lane keeps from buildings. */
export const SKY_LANE_CLEAR = 60;
export const SKY_LANE_MARGIN = 30;
const SKY_LANE_STEP = 10;

/**
 * Flying-traffic routes (SEOUL.md 7.5): rings around the 용산, 여의도 and 테헤란로 towers and a
 * long route over the river. Each band starts above every building within SKY_LANE_CLEAR m of
 * the lane, so drones never fly through a tower.
 */
export function makeSkyLanes(buildings: readonly BuildingSpec[], hash: GridHash): SkyLane[] {
  const ring = (c: Vec2, r: number, n = 16): Vec2[] =>
    Array.from({ length: n }, (_, i) => {
      const a = (i / n) * Math.PI * 2;
      return { x: c.x + Math.cos(a) * r, z: c.z + Math.sin(a) * r };
    });
  const yeouido = MEGA.yeouido?.peak ?? { x: -1090, z: 200 };
  const [ta, tb] = TEHERAN;
  const tmid = { x: (ta.x + tb.x) / 2, z: (ta.z + tb.z) / 2 };
  const river = RIVER.samples.filter(
    (p, i) => i % 20 === 0 && Math.abs(p.x) < HALF_X - 60 && Math.abs(p.z) < HALF_Z - 60,
  );
  const defs: { id: string; points: Vec2[]; closed: boolean; floor: number }[] = [
    { id: 'sky-yongsan-ring', points: ring(SKYLINE_PEAK, 430), closed: true, floor: 140 },
    { id: 'sky-yeouido-ring', points: ring(yeouido, 320), closed: true, floor: 140 },
    { id: 'sky-gangnam-loop', points: ring(tmid, 330, 12), closed: true, floor: 120 },
    { id: 'sky-river', points: river, closed: false, floor: 110 },
  ];
  return defs.map((d) => {
    const samples = laneSamples(d.points, d.closed);
    let top = 0;
    // Neighbouring samples query overlapping boxes; a building already counted is skipped.
    const counted = new Set<number>();
    for (let i = 0; i < samples.length - 1; i++) {
      const a = samples[i] as Vec2;
      const b = samples[i + 1] as Vec2;
      for (const id of hash.query(segmentBounds(a, b, SKY_LANE_CLEAR + 60))) {
        if (counted.has(id)) continue;
        const bd = buildings[id] as BuildingSpec;
        const reach = SKY_LANE_CLEAR + Math.hypot(bd.w, bd.d) / 2;
        if (pointSegmentDistance(bd, a, b) > reach) continue;
        counted.add(id);
        top = Math.max(top, bd.baseY + bd.h + bd.spireH);
      }
    }
    const lo = Math.max(d.floor, Math.ceil(top + SKY_LANE_MARGIN));
    return { id: d.id, points: d.points, samples, closed: d.closed, altitude: [lo, lo + 60] };
  });
}

/** The flown path: centripetal Catmull-Rom through the control points, ~SKY_LANE_STEP m apart. */
function laneSamples(points: readonly Vec2[], closed: boolean): Vec2[] {
  const curve = new CatmullRomCurve3(
    points.map((p) => new Vector3(p.x, 0, p.z)),
    closed,
    'centripetal',
  );
  const n = Math.max(8, Math.ceil(curve.getLength() / SKY_LANE_STEP));
  // getSpacedPoints repeats the first point at the end of a closed curve.
  return curve.getSpacedPoints(n).map((v) => ({ x: v.x, z: v.z }));
}

export function buildingHash(buildings: readonly BuildingSpec[]): GridHash {
  const h = new GridHash();
  buildings.forEach((b, id) => h.insert(id, obbBounds(footprintObb(b))));
  return h;
}
