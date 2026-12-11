import { EDGE_ZONE_IDS, zoneAt } from '../districts';
import { RIVER_CLEARANCE } from '../constants';
import { highwaySamples } from '../highways';
import { obbSegmentDistance } from '../math';
import { HALF_Z, isNorthOfRiver, waterClear } from '../river';
import type { Block, BuildingSpec, Highway, Vec2 } from '../types';

const ROW = 50; // m
const PAD = 6; // m, 건물에서 띄우는 거리
const MIN_W = 24; // m
const MAX_W = 120; // m, 더 넓은 틈(잠실 운동장 쪽)은 끝 구역 쪽 120 m만

// 옛 지도 끝 필지와 확장한 끝 구역 사이에 남는 빈 띠를 줄마다 빈터 블록(선형 공원)으로 남긴다
export function seamBlocks(
  buildings: readonly BuildingSpec[],
  highways: readonly Highway[],
  firstId: number,
): Block[] {
  const out: Block[] = [];
  const corridors = highways.map((hw) => ({ half: hw.corridorHalf, s: highwaySamples(hw, 8) }));
  for (const side of [-1, 1] as const) {
    const near = buildings.filter((b) => b.x * side > 1500);
    for (let z0 = -HALF_Z; z0 < HALF_Z; z0 += ROW) {
      const inRow = near.filter(
        (b) => Math.abs(b.z - (z0 + ROW / 2)) < ROW / 2 + Math.max(b.w, b.d) / 2,
      );
      const outer = inRow
        .filter((b) => EDGE_ZONE_IDS.has(b.zoneId))
        .map((b) => (b.x - (side * Math.max(b.w, b.d)) / 2) * side);
      const inner = inRow
        .filter((b) => !EDGE_ZONE_IDS.has(b.zoneId))
        .map((b) => (b.x + (side * Math.max(b.w, b.d)) / 2) * side);
      if (outer.length === 0 || inner.length === 0) continue;
      const c = Math.min(...outer) - PAD;
      const a = Math.max(Math.max(...inner) + PAD, c - MAX_W); // 지도 끝 쪽을 양수로 본 거리
      if (c - a < MIN_W) continue;
      const x = ((a + c) / 2) * side;
      const z = z0 + ROW / 2;
      const corners = [
        [a * side, z0],
        [c * side, z0],
        [a * side, z0 + ROW],
        [c * side, z0 + ROW],
      ] as const;
      if (corners.some(([px, pz]) => !waterClear(px, pz, 10) || isNorthOfRiver(px, pz))) continue;
      const o = { x: ((a + c) / 2) * side, z: z0 + ROW / 2, hw: (c - a) / 2, hd: ROW / 2, rotY: 0 };
      const nearHighway = corridors.some(({ half, s: pts }) =>
        pts.some((p, i) => i > 0 && obbSegmentDistance(o, pts[i - 1] as Vec2, p) < half + 1),
      );
      if (nearHighway || !waterClear(o.x, o.z, o.hw + RIVER_CLEARANCE + 30)) continue;
      const zone = zoneAt(x, z);
      out.push({
        id: firstId + out.length,
        zoneId: zone.id,
        district: zone.kind,
        x,
        z,
        w: c - a,
        d: ROW,
        rotY: 0,
        buildingIds: [],
        open: true,
      });
    }
  }
  return out;
}
