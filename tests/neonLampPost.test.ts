import { describe, expect, it } from 'vitest';
import { lampBodyGeometry } from '../src/neon/street';
import { LAMP } from '../src/neon/streetPlan';

describe('street light body', () => {
  it('stays within 24 triangles with every face pointing outward', () => {
    const g = lampBodyGeometry();
    const p = g.getAttribute('position');
    const n = g.getAttribute('normal');
    expect(g.index).toBeNull();
    expect(p.count / 3).toBeLessThanOrEqual(24);
    for (let i = 0; i < p.count; i += 3) {
      let cx = 0;
      let cy = 0;
      let cz = 0;
      let nx = 0;
      let ny = 0;
      let nz = 0;
      for (let k = 0; k < 3; k++) {
        cx += p.getX(i + k) / 3;
        cy += p.getY(i + k) / 3;
        cz += p.getZ(i + k) / 3;
        nx += n.getX(i + k);
        ny += n.getY(i + k);
        nz += n.getZ(i + k);
      }
      const x1 = LAMP.arm + 0.55;
      const cap = [0, 1, 2].every((k) => Math.abs(p.getX(i + k) - x1) < 1e-4);
      const axisY = LAMP.height - 0.1 - (0.12 * Math.min(cx, x1)) / x1; // 팔 단면 중심 높이
      const out = cx < 0.2 ? nx * cx + nz * cz : cap ? nx : ny * (cy - axisY) + nz * cz;
      expect(out).toBeGreaterThan(0);
    }
    g.dispose();
  });
});
