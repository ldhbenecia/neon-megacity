import { describe, expect, it } from 'vitest';
import {
  CAR_MODELS,
  FLYER_HULLS,
  carModel,
  carModelGlsl,
  hullGeometry,
  type HullSpec,
} from '../src/neon/vehicleModels';

function faces(specs: readonly HullSpec[]) {
  const g = hullGeometry(specs);
  const p = g.getAttribute('position');
  const n = g.getAttribute('normal');
  const glass = g.getAttribute('aGlass');
  const out: { c: [number, number, number]; n: [number, number, number]; glass: number }[] = [];
  for (let i = 0; i < p.count; i += 3) {
    const c: [number, number, number] = [0, 0, 0];
    for (let k = 0; k < 3; k++) {
      c[0] += p.getX(i + k) / 3;
      c[1] += p.getY(i + k) / 3;
      c[2] += p.getZ(i + k) / 3;
    }
    out.push({ c, n: [n.getX(i), n.getY(i), n.getZ(i)], glass: glass.getX(i) });
  }
  g.dispose();
  return out;
}

describe('2088 vehicle models', () => {
  it('splits the 100 share buckets between the car models in the planned ratio', () => {
    expect(CAR_MODELS.reduce((a, m) => a + m.share, 0)).toBe(100);
    const hits = CAR_MODELS.map(() => 0);
    for (let seed = 0; seed < 100_000; seed++) {
      const m = carModel(seed);
      hits[m] = (hits[m] ?? 0) + 1;
    }
    CAR_MODELS.forEach((m, i) => expect((hits[i] ?? 0) / 1000).toBeCloseTo(m.share, 0));
  });

  it('picks the same model in the shader as in JS (the shader only sees seed % 1000)', () => {
    const src = carModelGlsl();
    const steps = [...src.matchAll(/if \(b < ([\d.]+)\) return ([\d.]+);/g)].map((m) => [
      Number(m[1]),
      Number(m[2]),
    ]);
    const last = Number(/return ([\d.]+); }$/.exec(src)?.[1]);
    expect(steps.length).toBe(CAR_MODELS.length - 1);
    const glsl = (seed: number): number => {
      const b = seed % 100;
      for (const [limit, model] of steps) if (b < (limit as number)) return model as number;
      return last;
    };
    for (let seed = 0; seed < 5000; seed += 7) expect(glsl(seed % 1000)).toBe(carModel(seed));
  });

  it('builds closed hulls whose faces point outward, with paint and glass on every car', () => {
    for (const specs of [...CAR_MODELS.map((m) => m.hulls), FLYER_HULLS]) {
      for (const s of specs) {
        const f = faces([s]);
        const mid = s.base + s.hgt / 2;
        for (const { c, n } of f) {
          const out = c[0] * n[0] * 0.2 + (c[1] - mid) * n[1] + (c[2] - (s.z ?? 0)) * n[2];
          expect(out).toBeGreaterThan(0);
        }
      }
    }
    for (const m of CAR_MODELS) {
      const f = faces(m.hulls);
      expect(f.some((x) => x.glass > 0)).toBe(true);
      expect(f.filter((x) => x.glass === 0 && x.n[1] > 0.5).length).toBeGreaterThan(0); // 위에서 차체 색이 보인다
    }
  });

  it('stays within a small triangle budget per vehicle', () => {
    for (const m of CAR_MODELS) expect(faces(m.hulls).length).toBeLessThanOrEqual(96);
    expect(faces(FLYER_HULLS).length).toBeLessThanOrEqual(200);
  });
});
