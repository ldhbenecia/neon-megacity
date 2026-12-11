import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../src/city/layout';
import { toLocal } from '../src/city/math';
import { tierEdges } from '../src/neon/selection';

describe('selection outline', () => {
  it('draws a landmark as one footprint ring at its base', () => {
    for (const b of LAYOUT.buildings.filter((x) => x.tags.landmark)) {
      const segs = tierEdges(b);
      expect(segs, b.tags.landmark).toHaveLength(4);
      for (const s of segs) {
        for (const p of [s.a, s.b]) {
          expect(p[1]).toBeCloseTo(b.baseY + 0.3, 5);
          const l = toLocal(p[0] - b.x, p[2] - b.z, b.rotY);
          expect(
            Math.abs(Math.abs(l.x) - b.w / 2) < 1e-6 || Math.abs(Math.abs(l.z) - b.d / 2) < 1e-6,
          ).toBe(true);
        }
      }
    }
  });

  it('keeps tier boxes for ordinary buildings', () => {
    const b = LAYOUT.buildings.find((x) => !x.tags.landmark && x.tiers.length > 0)!;
    expect(tierEdges(b).some((s) => s.a[1] !== s.b[1])).toBe(true);
  });
});
