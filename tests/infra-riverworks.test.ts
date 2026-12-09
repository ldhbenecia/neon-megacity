import { describe, expect, it } from 'vitest';
import { LAYOUT, onBridge, waterSignedDistance } from '../src/city/layout';
import { infraColors } from '../src/infra/colors';
import { createParts } from '../src/infra/parts';
import { buildRiverworks, riverSites } from '../src/infra/riverworks';

describe('강 위 구조물', () => {
  const sites = riverSites(LAYOUT);

  it('네 종류가 모두 나오고 다리, 세빛섬과 떨어져 물 위에 있다', () => {
    expect(new Set(sites.map((s) => s.kind))).toEqual(new Set(['pier', 'deck', 'stage', 'pool']));
    const sebit = LAYOUT.landmarks.find((l) => l.id === 'banpo-floating');
    for (const s of sites) {
      const p = { x: s.edge[0] + s.out[0] * 30, z: s.edge[2] + s.out[2] * 30 };
      expect(onBridge(LAYOUT.bridges, p, 60)).toBe(false);
      expect(waterSignedDistance(p.x, p.z)).toBeLessThan(0);
      if (sebit) expect(Math.hypot(sebit.x - s.edge[0], sebit.z - s.edge[2])).toBeGreaterThan(200);
    }
  });

  it('지오메트리는 기존 부품 메시에 들어가고 원판은 위를 향한다', () => {
    const parts = createParts();
    buildRiverworks(LAYOUT, parts, infraColors());
    expect(parts.concrete.triangleCount).toBeGreaterThan(0);
    expect(parts.glow.triangleCount).toBeGreaterThan(0);
    const n = parts.concrete.normals;
    const P = parts.concrete.positions;
    const I = parts.concrete.indices;
    for (let k = 0; k < I.length; k += 3) {
      const [a, b, c] = [I[k]!, I[k + 1]!, I[k + 2]!];
      if (n[a * 3 + 1] !== 1 || n[b * 3 + 1] !== 1 || n[c * 3 + 1] !== 1) continue;
      const ux = P[b * 3]! - P[a * 3]!;
      const uz = P[b * 3 + 2]! - P[a * 3 + 2]!;
      const vx = P[c * 3]! - P[a * 3]!;
      const vz = P[c * 3 + 2]! - P[a * 3 + 2]!;
      expect(uz * vx - ux * vz).toBeGreaterThan(-1e-6);
    }
  });
});
