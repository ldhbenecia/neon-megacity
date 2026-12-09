import { describe, expect, it } from 'vitest';
import { zoneAt } from '../src/city/districts';
import { LAYOUT } from '../src/city/layout';
import { LANDMARK_DEFS } from '../src/city/landmarks';
import { toLocal, toWorld } from '../src/city/math';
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

  it('sets the 잠실 tower at 555 m and keeps the 국회의사당 on the west end of 여의도', () => {
    expect(mark('jamsil-blade').h).toBe(555);
    expect(mark('jamsil-blade').kind).toBe('supertall');
    const assembly = LAYOUT.buildings.find((b) => b.id === mark('yeouido-assembly').buildingId);
    expect(assembly?.zoneId).toBe('yeouido-west');
    expect(assembly!.x).toBeLessThan(mark('yeouido-gold').x - 300);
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
    // Lake rectangle grown by the road's half width: sample each road every 5 m.
    for (const r of LAYOUT.roads) {
      const n = Math.ceil(Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z) / 5);
      for (let i = 0; i <= n; i++) {
        const x = r.a.x + ((r.b.x - r.a.x) * i) / n;
        const z = r.a.z + ((r.b.z - r.a.z) * i) / n;
        expect(inLake(x, z, r.width / 2), `road ${r.id}`).toBe(false);
      }
    }
    for (const s of LAYOUT.slots) {
      expect(inLake(s.x, s.z, 1), `slot ${s.kind}`).toBe(false);
    }
  });

  it('keeps the 반포 islands clear of every bridge deck', () => {
    const l = mark('banpo-floating');
    for (const br of LAYOUT.bridges) {
      const n = Math.ceil(Math.hypot(br.b.x - br.a.x, br.b.z - br.a.z) / 4);
      for (let i = 0; i <= n; i++) {
        const p = {
          x: br.a.x + ((br.b.x - br.a.x) * i) / n,
          z: br.a.z + ((br.b.z - br.a.z) * i) / n,
        };
        const q = toLocal(p.x - l.x, p.z - l.z, l.rotY);
        const out = Math.max(Math.abs(q.x) - l.w / 2, Math.abs(q.z) - l.d / 2);
        expect(out, br.id).toBeGreaterThan(br.width / 2 + 5);
      }
    }
  });

  it('keeps open ground around the 잠실 and 여의도 towers so they stand alone', () => {
    const around = (id: string, r: number) => {
      const l = mark(id);
      return LAYOUT.buildings.filter(
        (b) => b.tags.landmark !== id && Math.hypot(b.x - l.x, b.z - l.z) < r,
      );
    };
    const jamsil = mark('jamsil-blade');
    for (const b of around('jamsil-blade', 280)) {
      expect(b.h, `building ${b.id}`).toBeLessThanOrEqual(250);
      // 석촌호수 side (south of the tower) stays low.
      if (b.z > jamsil.z) expect(b.h, `building ${b.id}`).toBeLessThanOrEqual(110);
    }
    for (const b of around('yeouido-gold', 75)) {
      expect(b.h, `building ${b.id}`).toBeLessThanOrEqual(60);
    }
    for (const id of ['yeouido-assembly', 'sangam-stadium', 'jamsil-stadium']) {
      expect(around(id, 100), id).toEqual([]);
    }
  });

  it('shows the real neighbourhood in the HUD for each landmark', () => {
    const want: Record<string, string> = {
      'dongdaemun-plaza': '동대문',
      heunginjimun: '동대문',
      'jongno-tower': '종로·광화문',
      'sangam-stadium': '상암',
      'yeouido-gold': '여의도',
      'jamsil-blade': '잠실',
      'namsan-mast': '남산',
    };
    for (const [id, name] of Object.entries(want)) {
      const l = mark(id);
      expect(zoneAt(l.x, l.z).name, id).toBe(name);
    }
  });

  it('uses the real names without hanja', () => {
    for (const l of LAYOUT.landmarks) expect(l.name, l.id).not.toMatch(/\p{Script=Han}/u);
    const name = (id: string) => LAYOUT.landmarks.find((l) => l.id === id)?.name;
    expect(name('jongno-tower')).toBe('종로타워');
    expect(name('seoul-station')).toBe('서울역');
    expect(name('banpo-floating')).toBe('세빛섬');
    expect(name('sangam-stadium')).toBe('서울월드컵경기장');
  });
});
