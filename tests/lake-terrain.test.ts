import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../src/city/layout';
import { buildGround } from '../src/terrain/ground';
import { buildGreenbeltData, TREE_STRIDE } from '../src/terrain/greenbelt';
import { buildLakeShore, lakeDistance, polygonSignedDistance } from '../src/terrain/lake';
import { buildWaterGeometry } from '../src/terrain/waterGeometry';

const square = [
  { x: 0, z: 0 },
  { x: 10, z: 0 },
  { x: 10, z: 10 },
  { x: 0, z: 10 },
];

describe('석촌호수 지형', () => {
  it('signed distance is negative inside, positive outside, either winding', () => {
    expect(polygonSignedDistance(square, 5, 5)).toBeCloseTo(-5);
    expect(polygonSignedDistance(square, 13, 5)).toBeCloseTo(3);
    expect(polygonSignedDistance([...square].reverse(), 5, 2)).toBeCloseTo(-2);
  });

  it('the shore walkway lies outside the water, about shoreW wide, for both windings', () => {
    for (const poly of [square, [...square].reverse()]) {
      const lake = { id: 'seokchon-west' as const, name: 't', poly, waterY: -1.2, shoreW: 4 };
      const s = buildLakeShore([lake], () => 0);
      let far = 0;
      for (let i = 0; i < s.pos.length; i += 3) {
        const d = polygonSignedDistance(poly, s.pos[i]!, s.pos[i + 2]!);
        expect(d).toBeGreaterThan(-1e-6);
        far = Math.max(far, d);
      }
      expect(far).toBeGreaterThan(3.9);
      for (let q = 0; q < s.pos.length / 3; q += 4) {
        if (s.nrm[q * 3 + 1]! > 0.5) continue; // 4점 면만 있다(섬 없음): 벽의 중심과 법선
        let x = 0;
        let z = 0;
        for (let k = 0; k < 4; k++) {
          x += s.pos[(q + k) * 3]! / 4;
          z += s.pos[(q + k) * 3 + 2]! / 4;
        }
        const d = polygonSignedDistance(poly, x, z);
        const ahead = polygonSignedDistance(
          poly,
          x + s.nrm[q * 3]! * 0.5,
          z + s.nrm[q * 3 + 2]! * 0.5,
        );
        if (d < 0.1)
          expect(ahead).toBeLessThan(d); // 호안 벽은 물 쪽을 본다
        else expect(ahead).toBeGreaterThan(d); // 바깥 턱은 바깥을 본다
      }
    }
  });

  it('has two lakes and the ground leaves the water open', () => {
    const lakes = LAYOUT.lakes;
    expect(lakes.length).toBe(2);
    const g = buildGround();
    const pos = g.getAttribute('position');
    const index = g.getIndex()!;
    const island = lakes.find((l) => l.island)!.island!;
    for (let i = 0; i < index.count; i += 3) {
      let x = 0;
      let y = -Infinity;
      let z = 0;
      for (let k = 0; k < 3; k++) {
        const v = index.getX(i + k);
        x += pos.getX(v) / 3;
        z += pos.getZ(v) / 3;
        y = Math.max(y, pos.getY(v));
      }
      if (lakeDistance(lakes, x, z) > -0.5) continue;
      if (polygonSignedDistance(island, x, z) < 0.5) continue;
      expect(y).toBeLessThanOrEqual(lakes[0]!.waterY);
    }
  }, 30_000);

  it('water covers each lake at its own level', () => {
    const p = buildWaterGeometry().getAttribute('position');
    for (const l of LAYOUT.lakes) {
      let n = 0;
      for (let i = 0; i < p.count; i++) {
        if (Math.abs(p.getY(i) - l.waterY) < 1e-4 && lakeDistance([l], p.getX(i), p.getZ(i)) < 1)
          n++;
      }
      expect(n).toBeGreaterThan(l.poly.length);
    }
  });

  it('greenbelt trees keep off the lakes and their walkways', () => {
    const d = buildGreenbeltData(LAYOUT);
    for (let i = 0; i < d.trees.length; i += TREE_STRIDE) {
      const x = d.trees[i]!;
      const z = d.trees[i + 2]!;
      const r = d.trees[i + 3]!;
      for (const l of LAYOUT.lakes) expect(lakeDistance([l], x, z)).toBeGreaterThan(l.shoreW + r);
    }
  });
});
