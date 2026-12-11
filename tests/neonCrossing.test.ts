import { describe, expect, it } from 'vitest';
import { LAYOUT, deckHeightAt, highwaySamples, surfaceHeight } from '../src/city/layout';
import { crossingHalf } from '../src/buildings/roads';
import {
  CROSSING_CLEAR_M,
  crossingOpenAt,
  crossingSchedule,
  crossingTable,
  platoonCrossings,
  roadCrossings,
} from '../src/neon/crossing';
import {
  bridgePaths,
  groundPaths,
  highwayPath,
  pathLoop,
  vehicleStreams,
  type Path,
  type Vehicle,
} from '../src/neon/lanes';
import { carPosition } from '../src/neon/vehicleLod';

const road = (length: number, hidden?: number): Path => ({
  id: 'road-1',
  points: [
    { x: 0, y: 0, z: 0 },
    { x: length, y: 0, z: 0 },
  ],
  length,
  closed: false,
  kind: 'ground',
  fade: 0,
  hidden,
});
const car = (u0: number, speed: number, dir: 1 | -1 = 1): Vehicle => ({
  path: 0,
  u0,
  speed,
  dir,
  lane: 0,
  lift: 0,
  seed: 1,
});

// 시간을 촘촘히 훑어 횡단보도 반경 안에 보이는 차가 있는지 직접 본다
function carNear(p: Path, cars: readonly Vehicle[], s: number, t: number): boolean {
  return cars.some((v) => {
    const u = ((((v.u0 + v.speed * t) % 1) + 1) % 1) * pathLoop(p);
    if (u > 1) return false;
    const x = carPosition(v, p, t).x;
    return Math.abs(x - s) < CROSSING_CLEAR_M;
  });
}

describe('crossing schedule', () => {
  it('opens only while no car is within the clearance, repeating every lap', () => {
    const p = road(500);
    const cars = [car(0.1, 0.02), car(0.6, 0.02), car(0.3, 0.02, -1)];
    const w = crossingSchedule(p, cars, 200);
    expect(w.period).toBeCloseTo(50);
    expect(w.open[1] - w.open[0]).toBeGreaterThan(5);
    for (let t = 0; t < 150; t += 0.05) {
      if (crossingOpenAt(w, t)) expect(carNear(p, cars, 200, t)).toBe(false);
    }
  });

  it('is always open on a road without cars or without a path', () => {
    expect(crossingSchedule(road(200), [], 50).period).toBe(0);
    expect(crossingOpenAt(crossingSchedule(road(200), [], 50), 12.3)).toBe(true);
    expect(crossingTable([], [])(42, 10).period).toBe(0);
  });

  it('counts the hidden run past the road end as empty time', () => {
    const p = road(60, 540);
    const cars = [car(0.05, 1 / 60)];
    const w = crossingSchedule(p, cars, 30);
    expect(w.period).toBeCloseTo(60);
    expect(w.open[1] - w.open[0]).toBeGreaterThan(50);
    for (let t = 0; t < 120; t += 0.05) {
      if (crossingOpenAt(w, t)) expect(carNear(p, cars, 30, t)).toBe(false);
    }
  });
});

describe('platoon gaps on the city roads', () => {
  const paths: Path[] = [
    ...groundPaths(LAYOUT.roads, (x, z) => surfaceHeight(x, z)),
    ...bridgePaths(LAYOUT.bridges, (x, z) => deckHeightAt(LAYOUT, x, z) ?? 0),
    ...LAYOUT.highways.map((h) => highwayPath(h.id, highwaySamples(h, 6), h.closed)),
  ];
  const raw = vehicleStreams(paths, LAYOUT.highways);
  const crossings = roadCrossings(LAYOUT.roads, paths, crossingHalf);
  const out = platoonCrossings(paths, raw, crossings);

  it('gives every crosswalk a gap long enough to walk across', () => {
    expect(crossings.length).toBeGreaterThan(1000);
    const byPath = new Map<number, Vehicle[]>();
    for (const v of out.vehicles) byPath.set(v.path, [...(byPath.get(v.path) ?? []), v]);
    for (const c of crossings) {
      const w = crossingSchedule(out.paths[c.path] as Path, byPath.get(c.path) ?? [], c.s);
      if (w.period > 0) expect(w.open[1] - w.open[0]).toBeGreaterThanOrEqual(c.need);
    }
  });

  it('keeps one speed per ground path, the visible speed, and leaves other paths alone', () => {
    const speeds = new Map<number, number>();
    out.vehicles.forEach((v, i) => {
      const p = out.paths[v.path] as Path;
      const r = raw[i] as Vehicle;
      if (p.kind !== 'ground') {
        expect(v).toBe(r);
        return;
      }
      const seen = speeds.get(v.path);
      if (seen === undefined) speeds.set(v.path, v.speed);
      else expect(v.speed).toBeCloseTo(seen, 12);
      const before = paths[v.path] as Path;
      expect(v.speed * p.length * pathLoop(p)).toBeCloseTo(r.speed * before.length, 6); // m/s
    });
    expect(out.paths.filter((p) => p.hidden).every((p) => p.kind === 'ground')).toBe(true);
  });
});
