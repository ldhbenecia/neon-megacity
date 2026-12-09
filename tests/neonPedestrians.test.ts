import { describe, expect, it } from 'vitest';
import { LAYOUT, districtAt } from '../src/city/layout';
import { PED_MAX, pedestrianGeometry } from '../src/neon/pedestrians';
import { CROSS, WALK, WalkerIndex, crowdAt, planWalkers } from '../src/neon/walkers';

describe('보행자', () => {
  const walkers = planWalkers(LAYOUT);

  it('같은 layout은 같은 보행자를 내고 인도 왕복과 횡단보도 무리가 모두 있다', () => {
    expect(planWalkers(LAYOUT)).toEqual(walkers);
    expect(walkers.some((w) => w.kind === WALK)).toBe(true);
    expect(walkers.some((w) => w.kind === CROSS)).toBe(true);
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
});
