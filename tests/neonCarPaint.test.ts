import { describe, expect, it } from 'vitest';
import { CAR_PAINT } from '../src/core/palette';
import { createRng } from '../src/core/random';
import { carPaint } from '../src/neon/traffic';

describe('ground car paint', () => {
  const rng = createRng(11);
  const seeds = Array.from({ length: 4000 }, () => rng.int(0, 1e6));
  const counts = new Map<number, number>();
  for (const s of seeds) counts.set(carPaint(s), (counts.get(carPaint(s)) ?? 0) + 1);
  const total = CAR_PAINT.reduce((a, [, w]) => a + w, 0);

  it('uses every paint, each near its weight', () => {
    for (const [color, w] of CAR_PAINT) {
      const share = (counts.get(color) ?? 0) / seeds.length;
      expect(Math.abs(share - w / total)).toBeLessThan(0.03);
    }
  });

  it('is fixed per seed', () => {
    expect(seeds.slice(0, 50).map(carPaint)).toEqual(seeds.slice(0, 50).map(carPaint));
  });
});
