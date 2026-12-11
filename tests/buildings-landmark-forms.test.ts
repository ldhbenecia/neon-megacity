import { createHash } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { LAYOUT, type BuildingSpec } from '../src/city/layout';
import { toLocal } from '../src/city/math';
import { apiFaces, emitBuilding } from '../src/buildings/archetypes';
import { GeoBuilder } from '../src/buildings/builder';
import { emitPalaceCustom } from '../src/buildings/gyeongbok';
import { roundedSquare } from '../src/buildings/landmarks';
import { banpoIslands } from '../src/buildings/landmarkForms/banpo-floating';
import { coexMediaWrap } from '../src/buildings/landmarkForms/yeongdong-hall';
import { RIVER } from '../src/city/river';
import { shoelace } from '../src/buildings/shapes';
import { targets, windingAgreement } from './buildings-helpers';

const byLandmark = (id: string): BuildingSpec => {
  const spec = LAYOUT.buildings.find((b) => b.tags.landmark === id);
  if (!spec) throw new Error(`no landmark ${id}`);
  return spec;
};

describe('landmark forms (cityGate, stationHall, curvedHall, ringTower)', () => {
  for (const id of [
    'heunginjimun',
    'sungnyemun',
    'seoul-station',
    'dongdaemun-plaza',
    'jongno-tower',
    'sangam-stadium',
    'yeouido-parc1',
  ]) {
    it(`${id} stays inside its footprint and keeps its form at every LOD`, () => {
      const spec = byLandmark(id);
      const T = targets();
      emitBuilding(spec, T, () => true);
      for (const g of [T.l0.build(), T.l1.build(), T.l2.build()]) {
        expect(g, id).not.toBeNull();
        expect(windingAgreement(g!), id).toBeGreaterThan(0.97);
        const p = g!.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const l = toLocal(p.getX(i) - spec.x, p.getZ(i) - spec.z, spec.rotY);
          expect(Math.abs(l.x), id).toBeLessThanOrEqual(spec.w / 2 + 0.3);
          expect(Math.abs(l.z), id).toBeLessThanOrEqual(spec.d / 2 + 0.3);
        }
        g!.computeBoundingBox();
        expect(g!.boundingBox!.max.y, id).toBeGreaterThanOrEqual(spec.baseY + spec.h - 1);
        expect(g!.boundingBox!.max.y, id).toBeLessThanOrEqual(spec.baseY + spec.h + 0.5);
      }
    });
  }

  it('jamsil-blade body faces outward and stays inside its footprint at every LOD', () => {
    const spec = byLandmark('jamsil-blade');
    const T = targets();
    emitBuilding(spec, T, () => true);
    for (const g of [T.l0.build(), T.l1.build(), T.l2.build()]) {
      expect(windingAgreement(g!)).toBeGreaterThan(0.97);
      const p = g!.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const l = toLocal(p.getX(i) - spec.x, p.getZ(i) - spec.z, spec.rotY);
        expect(Math.max(Math.abs(l.x), Math.abs(l.z))).toBeLessThanOrEqual(
          Math.max(spec.w, spec.d) / 2 + 0.3,
        );
      }
    }
  });

  it('yeouido-gold (63빌딩) tapers from a wide base inside its footprint at every LOD', () => {
    const real = byLandmark('yeouido-gold');
    for (const spec of [real, { ...real, w: 54, d: 32, h: 250, rotY: -0.5 }]) {
      const T = targets();
      emitBuilding(spec, T, () => true);
      for (const g of [T.l0.build(), T.l1.build(), T.l2.build()]) {
        expect(windingAgreement(g!)).toBeGreaterThan(0.97);
        const p = g!.getAttribute('position');
        const base = [Infinity, -Infinity];
        const high = [Infinity, -Infinity];
        const grow = (r: number[], x: number): void => {
          r[0] = Math.min(r[0]!, x);
          r[1] = Math.max(r[1]!, x);
        };
        for (let i = 0; i < p.count; i++) {
          const l = toLocal(p.getX(i) - spec.x, p.getZ(i) - spec.z, spec.rotY);
          expect(Math.abs(l.x)).toBeLessThanOrEqual(spec.w / 2 + 0.3);
          expect(Math.abs(l.z)).toBeLessThanOrEqual(spec.d / 2 + 0.3);
          const y = p.getY(i) - spec.baseY;
          if (y > spec.h * 0.025 && y < spec.h * 0.04) grow(base, l.x);
          if (y > spec.h * 0.7 && y < spec.h * 0.89) grow(high, l.x);
        }
        expect(high[1]! - high[0]!).toBeLessThan((base[1]! - base[0]!) * 0.65);
        g!.computeBoundingBox();
        expect(g!.boundingBox!.max.y).toBeGreaterThanOrEqual(spec.baseY + spec.h - 1);
        expect(g!.boundingBox!.max.y).toBeLessThanOrEqual(spec.baseY + spec.h + 1.5); // 꼭대기 표시등 1.2 m
      }
    }
  });

  it('yeouido-assembly (국회의사당) stays inside its site at every LOD, also on a wider site', () => {
    const real = byLandmark('yeouido-assembly');
    for (const spec of [real, { ...real, w: 110, d: 90 }, { ...real, w: 90, d: 70, rotY: -0.5 }]) {
      const T = targets();
      emitBuilding(spec, T, () => true);
      for (const g of [T.l0.build(), T.l1.build(), T.l2.build()]) {
        expect(windingAgreement(g!)).toBeGreaterThan(0.97);
        const p = g!.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          const l = toLocal(p.getX(i) - spec.x, p.getZ(i) - spec.z, spec.rotY);
          expect(Math.abs(l.x)).toBeLessThanOrEqual(spec.w / 2 + 0.3);
          expect(Math.abs(l.z)).toBeLessThanOrEqual(spec.d / 2 + 0.3);
        }
        g!.computeBoundingBox();
        expect(g!.boundingBox!.max.y).toBeGreaterThan(spec.baseY + spec.h * 0.85);
        expect(g!.boundingBox!.max.y).toBeLessThanOrEqual(spec.baseY + spec.h + 0.5);
      }
    }
  });

  it('yeongdong-hall (코엑스) stays low and inside its site, with a media wrap on the front corner', () => {
    const spec = byLandmark('yeongdong-hall');
    const T = targets();
    emitBuilding(spec, T, () => true);
    for (const g of [T.l0.build(), T.l1.build(), T.l2.build()]) {
      expect(windingAgreement(g!)).toBeGreaterThan(0.97);
      const p = g!.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const l = toLocal(p.getX(i) - spec.x, p.getZ(i) - spec.z, spec.rotY);
        expect(Math.abs(l.x)).toBeLessThanOrEqual(spec.w / 2 + 1); // 미디어 파사드가 벽에서 1 m 안쪽으로 뜬다
        expect(Math.abs(l.z)).toBeLessThanOrEqual(spec.d / 2 + 1);
      }
      g!.computeBoundingBox();
      expect(g!.boundingBox!.max.y).toBeLessThanOrEqual(spec.baseY + spec.h + 1);
    }
    const m = coexMediaWrap(spec);
    let len = 0;
    for (let i = 1; i < m.path.length; i++)
      len += Math.hypot(m.path[i]!.x - m.path[i - 1]!.x, m.path[i]!.z - m.path[i - 1]!.z);
    expect(len).toBeGreaterThan(Math.min(spec.w, spec.d) * 0.6);
    expect(m.y1 - m.y0).toBeGreaterThan(spec.h * 0.5);
    const front = toLocal(m.path[0]!.x - spec.x, m.path[0]!.z - spec.z, spec.rotY);
    const side = { px: front.x, nx: -front.x, pz: front.z, nz: -front.z }[spec.front];
    expect(side).toBeGreaterThan(0); // 경로가 정면 쪽에서 시작
  });

  it('jamsil-stadium (잠실종합운동장) roof rim rises along the long sides and dips at the ends', () => {
    const spec = byLandmark('jamsil-stadium');
    const T = targets();
    emitBuilding(spec, T, () => true);
    for (const g of [T.l0.build(), T.l1.build(), T.l2.build()]) {
      expect(windingAgreement(g!)).toBeGreaterThan(0.97);
      const p = g!.getAttribute('position');
      let side = 0;
      let end = 0;
      for (let i = 0; i < p.count; i++) {
        const l = toLocal(p.getX(i) - spec.x, p.getZ(i) - spec.z, spec.rotY);
        expect(Math.abs(l.x)).toBeLessThanOrEqual(spec.w / 2 + 0.6);
        expect(Math.abs(l.z)).toBeLessThanOrEqual(spec.d / 2 + 0.6);
        const y = p.getY(i) - spec.baseY;
        if (Math.abs(l.x) < spec.w * 0.08) side = Math.max(side, y);
        if (Math.abs(l.z) < spec.d * 0.08) end = Math.max(end, y);
      }
      expect(side).toBeGreaterThan(spec.h * 0.9);
      expect(end).toBeLessThan(side - spec.h * 0.25);
    }
  });

  it('roundedSquare winds like rectOutline, with outward normals', () => {
    for (const arc of [2, 4]) {
      const q = roundedSquare(10, 2, arc);
      expect(q).toHaveLength(4 * (arc + 1));
      expect(shoelace(q)).toBeLessThan(0);
      for (const v of q) {
        expect(Math.max(Math.abs(v.x), Math.abs(v.z))).toBeLessThanOrEqual(10 + 1e-9);
        expect(Math.cos(v.a) * v.x + Math.sin(v.a) * v.z).toBeGreaterThan(0);
      }
    }
  });

  it('landmark faces are never usable for signs', () => {
    const landmarks = LAYOUT.buildings.filter((b) => b.tags.landmark);
    expect(landmarks.length).toBeGreaterThan(5);
    for (const b of landmarks)
      for (const f of apiFaces(b)) expect(f.usable, b.tags.landmark).toBe(false);
    const plain = LAYOUT.buildings.find((b) => !b.tags.landmark)!;
    expect(apiFaces(plain).every((f) => f.usable)).toBe(true);
  });

  // Gwanghwamun now goes through gateTower; its geometry must not change (hashes from before).
  it('Gwanghwamun geometry is unchanged', () => {
    const spec = LAYOUT.buildings.find((b) => b.tags.palaceId === 'gwanghwamun')!;
    const want = [
      [714, '5201a6f1b19c2b57dc5e70d41656fea6cb51b72d'],
      [694, 'd9bbba559c8b7c0f6b1fbc862d55766d87cb045d'],
      [332, '3a2f3ea2cc90c188561ecfcc000025df2caa2bad'],
    ] as const;
    for (const lv of [0, 1, 2] as const) {
      const g = new GeoBuilder(0, 0);
      emitPalaceCustom(g, spec, 'gwanghwamun', lv);
      const pos = g.build()!.getAttribute('position');
      const hash = createHash('sha1')
        .update(Buffer.from((pos.array as Float32Array).buffer))
        .digest('hex');
      expect([pos.count, hash]).toEqual(want[lv]);
    }
  });
});

describe('banpo floating islands', () => {
  it('float on the river inside their footprint at every LOD', () => {
    const l = LAYOUT.landmarks.find((m) => m.id === 'banpo-floating')!;
    for (const lv of [0, 1, 2] as const) {
      const b = new GeoBuilder(0, 0);
      banpoIslands(b, l, lv);
      const g = b.build()!;
      expect(windingAgreement(g)).toBeGreaterThan(0.97);
      const p = g.getAttribute('position');
      for (let i = 0; i < p.count; i++) {
        const q = toLocal(p.getX(i) - l.x, p.getZ(i) - l.z, l.rotY);
        expect(Math.abs(q.x)).toBeLessThanOrEqual(l.w / 2 + 0.3);
        expect(Math.abs(q.z)).toBeLessThanOrEqual(l.d / 2 + 0.3);
        expect(p.getY(i)).toBeGreaterThanOrEqual(RIVER.waterY - 0.5);
        expect(p.getY(i)).toBeLessThanOrEqual(RIVER.waterY + 1.2 + l.h + 0.5);
      }
    }
  });
});
