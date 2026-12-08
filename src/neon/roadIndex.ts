import type { Layout } from '../city/layout';
import { pointSegmentDistance } from '../city/math';

type Road = Layout['roads'][number];

// 가장 가까운 도로와 가장자리까지 거리(차도 위는 음수). pad m 밖은 Infinity일 수 있음
export function nearestRoadIndex(
  L: Pick<Layout, 'roads'>,
  pad = 0,
): (x: number, z: number) => { road: Road | null; gap: number } {
  const cell = 64;
  const grid = new Map<string, Road[]>();
  for (const r of L.roads) {
    if (r.kind === 'stair') continue;
    const m = r.width + pad;
    const x0 = Math.floor((Math.min(r.a.x, r.b.x) - m) / cell);
    const x1 = Math.floor((Math.max(r.a.x, r.b.x) + m) / cell);
    const z0 = Math.floor((Math.min(r.a.z, r.b.z) - m) / cell);
    const z1 = Math.floor((Math.max(r.a.z, r.b.z) + m) / cell);
    for (let i = x0; i <= x1; i++) {
      for (let j = z0; j <= z1; j++) {
        const k = `${i},${j}`;
        const list = grid.get(k) ?? [];
        list.push(r);
        grid.set(k, list);
      }
    }
  }
  return (x, z) => {
    let road: Road | null = null;
    let gap = Infinity;
    for (const r of grid.get(`${Math.floor(x / cell)},${Math.floor(z / cell)}`) ?? []) {
      const g = pointSegmentDistance({ x, z }, r.a, r.b) - r.width / 2;
      if (g < gap) {
        gap = g;
        road = r;
      }
    }
    return { road, gap };
  };
}

export function roadGapIndex(L: Pick<Layout, 'roads'>, pad = 0): (x: number, z: number) => number {
  const nearest = nearestRoadIndex(L, pad);
  return (x, z) => nearest(x, z).gap;
}
