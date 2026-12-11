import * as THREE from 'three';
import { LAYOUT, RIVER } from '../city/layout';
import type { Vec2 } from '../city/layout';
import {
  SIDE_STRIPS,
  SIDE_REACH,
  SIDE_WATER_UNDER,
  MOAT_WATER_UNDER,
  grow,
  bankReach,
  centroid,
  channelRows,
  channelSlices,
  islandMoats,
  sideSlices,
  sideStripDistance,
  waterEdgeD,
  type ChannelSlices,
} from './shape';

const LAKE_WATER_UNDER = 0.4; // m, 수면 가장자리를 호안 벽 밑으로 밀어 넣어 틈이 보이지 않게

function appendBand(
  pos: number[],
  idx: number[],
  c: ChannelSlices,
  outer: readonly number[],
  edge: readonly number[],
  dist?: (x: number, z: number) => number,
): void {
  const depths = [outer, edge];
  const north = channelRows(c, depths, -1, dist)[1] ?? [];
  const south = channelRows(c, depths, 1, dist)[1] ?? [];
  const base = pos.length / 3;
  for (let i = 0; i < c.slices.length; i++) {
    const n = north[i];
    const s = south[i];
    if (!n || !s) throw new Error('terrain: water row out of range');
    pos.push(n.x, RIVER.waterY, n.z, s.x, RIVER.waterY, s.z);
    if (i > 0) {
      const a = base + (i - 1) * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
}

// 중심에서 모든 변이 보이는 다각형(볼록, 석촌호수 윤곽)만 받는다.
function appendFan(pos: number[], idx: number[], poly: readonly Vec2[], y = RIVER.waterY): void {
  const c = centroid(poly);
  const base = pos.length / 3;
  pos.push(c.x, y, c.z);
  for (const p of poly) pos.push(p.x, y, p.z);
  let area = 0;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i] as Vec2;
    const b = poly[(i + 1) % poly.length] as Vec2;
    area += a.x * b.z - b.x * a.z;
  }
  for (let i = 0; i < poly.length; i++) {
    const a = base + 1 + i;
    const b = base + 1 + ((i + 1) % poly.length);
    if (area > 0) idx.push(base, b, a);
    else idx.push(base, a, b);
  }
}

export function buildWaterGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const c = channelSlices();
  appendBand(pos, idx, c, c.xs.map(bankReach), c.xs.map(waterEdgeD));
  SIDE_STRIPS.forEach((_, i) => {
    const s = sideSlices(i);
    appendBand(
      pos,
      idx,
      s,
      s.slices.map(() => SIDE_REACH),
      s.slices.map(() => SIDE_WATER_UNDER),
      (x, z) => sideStripDistance(i, x, z),
    );
  });
  for (const m of islandMoats()) appendFan(pos, idx, grow(m, MOAT_WATER_UNDER));
  const river = pos.length / 3;
  for (const l of LAYOUT.lakes) appendFan(pos, idx, grow(l.poly, LAKE_WATER_UNDER), l.waterY);
  const lake = new Uint8Array(pos.length / 3).fill(255, river); // 1 = 석촌호수: water.ts가 반사와 물결을 줄인다
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geometry.setAttribute('aLake', new THREE.BufferAttribute(lake, 1, true));
  geometry.setIndex(idx);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
