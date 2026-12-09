import { describe, expect, it } from 'vitest';
import { LAYOUT, buildingsInAabb, districtAt } from '../src/city/layout';
import { GeoBuilder } from '../src/buildings/builder';
import {
  densityOf,
  planStreetProps,
  streetProp,
  type PropKind,
} from '../src/buildings/streetProps';

describe('거리 소품', () => {
  const props = planStreetProps(LAYOUT);

  it('같은 layout은 같은 소품을 내고 여섯 종류가 모두 나온다', () => {
    expect(planStreetProps(LAYOUT)).toEqual(props);
    const kinds = new Set<PropKind>(props.map((p) => p.kind));
    expect([...kinds].sort()).toEqual([
      'bench',
      'kiosk',
      'mobility',
      'robotPod',
      'subway',
      'vending',
    ]);
  });

  it('번화가가 주거지보다 촘촘하다', () => {
    const n = { dense: 0, mid: 0, sparse: 0 };
    for (const p of props) n[densityOf(districtAt(p.x, p.z))]++;
    expect(n.dense).toBeGreaterThan(n.mid);
    expect(n.mid).toBeGreaterThan(n.sparse);
  });

  it('소품은 건물과 겹치지 않고 서로 떨어져 있다', () => {
    for (const p of props)
      expect(buildingsInAabb(LAYOUT, p.x - 0.3, p.z - 0.3, p.x + 0.3, p.z + 0.3)).toEqual([]);
    for (let i = 0; i < props.length; i++) {
      for (let j = i + 1; j < props.length; j++) {
        const a = props[i]!;
        const b = props[j]!;
        expect(Math.hypot(a.x - b.x, a.z - b.z)).toBeGreaterThan(0.5);
      }
    }
  });

  it('지오메트리를 만든다', () => {
    const g = new GeoBuilder(0, 0);
    for (const p of props) streetProp(g, p);
    expect(g.vertexCount).toBeGreaterThan(0);
  });
});
