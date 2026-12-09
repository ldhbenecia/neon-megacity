import { describe, expect, it } from 'vitest';
import { LAYOUT, districtAt } from '../src/city/layout';
import { PED_MAX, pedestrianGeometry } from '../src/neon/pedestrians';
import { WAIT, WALK, WalkerIndex, crowdAt, planWalkers } from '../src/neon/walkers';

describe('보행자', () => {
  const walkers = planWalkers(LAYOUT);

  it('같은 layout은 같은 보행자를 내고 인도 왕복과 횡단보도 끝 대기 무리가 모두 있다', () => {
    expect(planWalkers(LAYOUT)).toEqual(walkers);
    expect(walkers.some((w) => w.kind === WALK)).toBe(true);
    expect(walkers.some((w) => w.kind === WAIT)).toBe(true);
  });

  it('번화가가 주거지보다 촘촘하다', () => {
    const at = (w: (typeof walkers)[number]): string => districtAt(w.a[0], w.a[2]);
    const sangga = walkers.filter((w) => at(w) === 'sangga').length;
    const hillside = walkers.filter((w) => at(w) === 'hillside').length;
    expect(sangga).toBeGreaterThan(hillside * 3);
  });

  it('저녁이 가장 붐비고 새벽이 가장 한산하다', () => {
    expect(crowdAt(20 / 24)).toBeCloseTo(1);
    expect(crowdAt(3 / 24)).toBeLessThan(crowdAt(12 / 24));
    for (let t = 0; t < 1; t += 0.01) {
      expect(crowdAt(t)).toBeGreaterThan(0);
      expect(crowdAt(t)).toBeLessThanOrEqual(1);
    }
  });

  it('한 장면에 최대 PED_MAX명, 한 명은 20삼각형이라 2만 삼각형 안쪽이다', () => {
    expect(pedestrianGeometry().getAttribute('position').count / 3).toBe(20);
    expect(PED_MAX * 20).toBeLessThanOrEqual(20000);
    const index = new WalkerIndex(walkers);
    const w = walkers.find((q) => districtAt(q.a[0], q.a[2]) === 'sangga');
    if (!w) throw new Error('상가 보행자 없음');
    const near = index.near(w.a[0], w.a[2], 170, PED_MAX);
    expect(near.length).toBeGreaterThan(0);
    expect(near.length).toBeLessThanOrEqual(PED_MAX);
  });

  it('보행자는 어느 차로(골목 포함)에도 들어가지 않는다', () => {
    const roads = LAYOUT.roads.filter((r) => r.kind !== 'stair');
    const gap = (
      x: number,
      z: number,
      a: { x: number; z: number },
      b: { x: number; z: number },
    ): number => {
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const t = Math.max(
        0,
        Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz || 1)),
      );
      return Math.hypot(x - a.x - dx * t, z - a.z - dz * t);
    };
    const bad: string[] = [];
    for (const w of walkers.filter((_, i) => i % 25 === 0)) {
      const near = roads.filter(
        (r) => Math.min(Math.abs(w.a[0] - r.a.x), Math.abs(w.a[0] - r.b.x)) < 300,
      );
      const n = w.kind === WAIT ? 0 : Math.ceil(Math.hypot(w.b[0] - w.a[0], w.b[2] - w.a[2]) / 2);
      for (let k = 0; k <= n; k++) {
        const t = n ? k / n : 0;
        const x = w.a[0] + (w.b[0] - w.a[0]) * t;
        const z = w.a[2] + (w.b[2] - w.a[2]) * t;
        for (const r of near)
          if (gap(x, z, r.a, r.b) < r.width / 2) bad.push(`${x.toFixed(0)},${z.toFixed(0)}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
