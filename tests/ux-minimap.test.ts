import { describe, expect, it } from 'vitest';
import { mapRect, mapTransform } from '../src/ux/minimap';

describe('minimap transform', () => {
  const t = mapTransform({ minX: -2000, maxX: 2000, minZ: -1300, maxZ: 1300 }, 400, 260);

  it('puts the map corners on the canvas corners, north up', () => {
    expect(t.toMap(-2000, -1300)).toEqual({ px: 0, py: 0 });
    expect(t.toMap(2000, 1300)).toEqual({ px: 400, py: 260 });
    expect(t.toMap(0, 0)).toEqual({ px: 200, py: 130 });
  });

  it('maps a canvas point back to the same world point', () => {
    for (const [x, z] of [
      [-1234, 567],
      [1800, -1200],
      [0, 0],
    ] as const) {
      const p = t.toMap(x, z);
      const w = t.toWorld(p.px, p.py);
      expect(w.x).toBeCloseTo(x, 6);
      expect(w.z).toBeCloseTo(z, 6);
    }
  });

  it('maps an off-centre rect: the west strip past the old edge lands on the left border', () => {
    const r = mapRect({ minX: -2412, maxX: 2100, minZ: -1760, maxZ: 1200 }, 2200, 1300);
    expect(r).toEqual({ minX: -2412, maxX: 2200, minZ: -1760, maxZ: 1300 });
    const m = mapTransform(r, 4612, 3060);
    expect(m.toMap(-2412, -1760)).toEqual({ px: 0, py: 0 });
    expect(m.toMap(2200, 1300)).toEqual({ px: 4612, py: 3060 });
  });
});
