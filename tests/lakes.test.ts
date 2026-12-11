import { describe, expect, it } from 'vitest';
import { LAYOUT, terrainHeight } from '../src/city/layout';
import { footprintObb, obbCorners, pointInPolygon, pointSegmentDistance } from '../src/city/math';
import type { Vec2 } from '../src/city/types';

const area = (poly: readonly Vec2[]): number => {
  let s = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    s += (poly[j]!.x - poly[i]!.x) * (poly[j]!.z + poly[i]!.z);
  }
  return -s / 2; // 위에서 볼 때(북쪽 -Z가 위) 반시계면 양수
};

const edgeDistance = (p: Vec2, poly: readonly Vec2[]): number => {
  let best = Infinity;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    best = Math.min(best, pointSegmentDistance(p, poly[j]!, poly[i]!));
  }
  return best;
};

const near = (p: Vec2, poly: readonly Vec2[], pad: number): boolean =>
  pointInPolygon(p, poly) || edgeDistance(p, poly) < pad;

describe('석촌호수', () => {
  const [west, east] = LAYOUT.lakes;
  const tower = LAYOUT.landmarks.find((l) => l.id === 'jamsil-blade')!;

  it('has 서호 and 동호 south of 롯데월드타워, split by a north-south road', () => {
    expect(LAYOUT.lakes.map((l) => l.id)).toEqual(['seokchon-west', 'seokchon-east']);
    const cx = (poly: readonly Vec2[]) => poly.reduce((s, p) => s + p.x, 0) / poly.length;
    expect(cx(west!.poly)).toBeLessThan(cx(east!.poly));
    for (const lake of LAYOUT.lakes) {
      expect(area(lake.poly), lake.id).toBeGreaterThan(2500);
      expect(Math.min(...lake.poly.map((p) => p.z))).toBeGreaterThan(tower.z + tower.d / 2);
      const c = lake.poly[0]!;
      expect(lake.waterY).toBeCloseTo(terrainHeight(c.x, c.z) - 1.2, 0);
    }
    const westEdge = Math.max(...west!.poly.map((p) => p.x)) + west!.shoreW;
    const eastEdge = Math.min(...east!.poly.map((p) => p.x)) - east!.shoreW;
    const midZ =
      (Math.min(...west!.poly.map((p) => p.z)) + Math.max(...west!.poly.map((p) => p.z))) / 2;
    const between = LAYOUT.roads.filter(
      (r) =>
        Math.min(r.a.z, r.b.z) < midZ &&
        Math.max(r.a.z, r.b.z) > midZ &&
        Math.min(r.a.x, r.b.x) - r.width / 2 > westEdge &&
        Math.max(r.a.x, r.b.x) + r.width / 2 < eastEdge,
    );
    expect(between.length).toBeGreaterThan(0);
  });

  it('keeps roads, buildings and slots out of the water and the shore path', () => {
    for (const lake of LAYOUT.lakes) {
      const pad = lake.shoreW;
      for (const b of LAYOUT.buildings) {
        for (const q of obbCorners(footprintObb(b)))
          expect(near(q, lake.poly, pad), b.tags.name).toBe(false);
      }
      for (const s of LAYOUT.slots) expect(near(s, lake.poly, pad), s.kind).toBe(false);
      for (const r of LAYOUT.roads) {
        for (const p of lake.poly) {
          expect(pointSegmentDistance(p, r.a, r.b) - r.width / 2, `road ${r.id}`).toBeGreaterThan(
            pad,
          );
        }
      }
    }
  });

  it('puts 매직아일랜드 inside 서호 with open water around it', () => {
    const island = west!.island!;
    expect(east!.island).toBeUndefined();
    for (const p of island) {
      expect(pointInPolygon(p, west!.poly)).toBe(true);
      expect(edgeDistance(p, west!.poly)).toBeGreaterThan(15);
    }
    expect(area(island)).toBeGreaterThan(0);
  });

  it('stays plain data', () => {
    expect(structuredClone(LAYOUT.lakes)).toEqual(LAYOUT.lakes);
  });
});
