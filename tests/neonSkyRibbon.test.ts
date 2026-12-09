import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../src/city/layout';
import { skyPaths } from '../src/neon/lanes';
import { RIBBON_WIDTH, ribbonData } from '../src/neon/skyRibbon';

describe('sky lane ribbons', () => {
  it('builds a flat strip of the given width along the path', () => {
    const d = ribbonData(
      [
        { x: 0, z: 0 },
        { x: 100, z: 0 },
        { x: 200, z: 0 },
      ],
      false,
      150,
    );
    expect(d.position.length).toBe(3 * 2 * 3);
    expect(d.index.length).toBe(2 * 6);
    for (let k = 0; k < 6; k++) expect(d.position[k * 3 + 1]).toBe(150);
    expect(Math.abs(d.position[2]! - d.position[5]!)).toBeCloseTo(RIBBON_WIDTH, 5);
    expect(d.uv[11]).toBeCloseTo(200, 5);
  });

  it('closes a loop once, and not twice when the path already repeats its start', () => {
    const sq = [
      { x: 0, z: 0 },
      { x: 10, z: 0 },
      { x: 10, z: 10 },
    ];
    expect(ribbonData(sq, true, 0).index.length).toBe(3 * 6);
    expect(ribbonData([...sq, sq[0]!], true, 0).index.length).toBe(3 * 6);
  });

  it('covers every sky lane of the city', () => {
    const paths = skyPaths(LAYOUT.skyLanes);
    expect(paths.length).toBeGreaterThan(0);
    for (const p of paths) {
      const d = ribbonData(p.points, p.closed, 200);
      expect(d.index.length).toBeGreaterThan(0);
      for (const v of d.position) expect(Number.isFinite(v)).toBe(true);
    }
  });
});
