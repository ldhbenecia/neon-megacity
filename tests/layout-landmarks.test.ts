import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../src/city/layout';
import { LANDMARK_DEFS } from '../src/city/landmarks';
import { pointSegmentDistance, toLocal, toWorld } from '../src/city/math';
import { waterSignedDistance } from '../src/city/river';
import type { Landmark } from '../src/city/types';

const mark = (id: string): Landmark => {
  const l = LAYOUT.landmarks.find((m) => m.id === id);
  if (!l) throw new Error(`missing landmark ${id}`);
  return l;
};

const corners = (l: Landmark): { x: number; z: number }[] =>
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx = 0, sz = 0]) => {
    const o = toWorld((sx * l.w) / 2, (sz * l.d) / 2, l.rotY);
    return { x: l.x + o.x, z: l.z + o.z };
  });

describe('Seoul landmarks (SEOUL.md 4.5)', () => {
  it('places every landmark once, with its name, kind and footprint', () => {
    for (const d of LANDMARK_DEFS) {
      expect(
        LAYOUT.landmarks.filter((m) => m.id === d.id),
        d.id,
      ).toHaveLength(1);
      const l = mark(d.id);
      expect(l.name).toBe(d.name);
      expect(l.kind).toBe(d.kind);
      expect([l.w, l.d]).toEqual([expect.closeTo(d.w, -1), expect.closeTo(d.d, -1)]);
    }
  });

  it('builds the building landmarks near their real relative spot, at full height', () => {
    for (const d of LANDMARK_DEFS.filter((x) => x.fallback !== null)) {
      const l = mark(d.id);
      const b = LAYOUT.buildings.find((x) => x.id === l.buildingId);
      expect(b?.tags.landmark, d.id).toBe(d.id);
      expect(b?.archetype).toBe(d.fallback);
      expect(b?.h).toBe(d.h);
      expect(Math.hypot(l.x - d.at.x, l.z - d.at.z), d.id).toBeLessThan(150);
      if (d.zone) expect(b?.zoneId).toBe(d.zone);
    }
  });

  it('sets the 잠실 tower at 555 m and keeps the 국회의사당 on 여의도', () => {
    expect(mark('jamsil-blade').h).toBe(555);
    expect(mark('jamsil-blade').kind).toBe('supertall');
    const assembly = LAYOUT.buildings.find((b) => b.id === mark('yeouido-assembly').buildingId);
    expect(assembly?.zoneId).toBe('yeouido');
  });

  it('floats the 반포 islands on the river and keeps the 석촌호수 clear of buildings and streets', () => {
    for (const c of corners(mark('banpo-floating'))) {
      expect(waterSignedDistance(c.x, c.z)).toBeLessThan(0);
    }
    const lake = mark('seokchon-lake');
    const inLake = (x: number, z: number, m: number): boolean => {
      const p = toLocal(x - lake.x, z - lake.z, lake.rotY);
      return Math.abs(p.x) < lake.w / 2 + m && Math.abs(p.z) < lake.d / 2 + m;
    };
    for (const b of LAYOUT.buildings) {
      expect(inLake(b.x, b.z, Math.max(b.w, b.d) / 2), `building ${b.id}`).toBe(false);
    }
    for (const r of LAYOUT.roads) {
      const d = pointSegmentDistance(lake, r.a, r.b);
      expect(d, `road ${r.id}`).toBeGreaterThan(Math.min(lake.w, lake.d) / 2);
    }
  });

  it('uses Hangul or neutral names: no hanja, no brands', () => {
    for (const l of LAYOUT.landmarks) {
      expect(l.name, l.id).not.toMatch(/\p{Script=Han}/u);
      expect(l.name, l.id).not.toMatch(/롯데|코엑스|세빛|두타|LOTTE|COEX/iu);
    }
  });
});
