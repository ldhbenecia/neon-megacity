import * as THREE from 'three';
import { MARK_CELL, markCellOrigin } from './roads';

export const MARK_NEAR = 300; // m, 이보다 가까운 칸만 점선과 횡단보도 줄을 그리고 먼 칸은 띠 하나로 대신함
const MARK_HYSTERESIS = 1.15;

export interface MarkCell {
  x: number;
  z: number;
  near: [start: number, count: number];
  far: [start: number, count: number];
}

export interface MarkPlan {
  base: [start: number, count: number];
  cells: MarkCell[];
}

export function markPlan(
  groups: readonly { start: number; count: number; materialIndex?: number }[],
): MarkPlan {
  let base: [number, number] = [0, 0];
  const byCell = new Map<number, MarkCell>();
  for (const g of groups) {
    const m = g.materialIndex ?? 0;
    if (m === 0) {
      base = [g.start, g.count];
      continue;
    }
    const cell = Math.floor((m - 1) / 2);
    let c = byCell.get(cell);
    if (!c) {
      const o = markCellOrigin(cell);
      c = { x: o.x, z: o.z, near: [0, 0], far: [0, 0] };
      byCell.set(cell, c);
    }
    if ((m - 1) % 2 === 1) c.far = [g.start, g.count];
    else c.near = [g.start, g.count];
  }
  return { base, cells: [...byCell.values()] };
}

// 칸 사각형에서 카메라까지 가장 가까운 거리(지면 높이 0 기준)
export function cellDistance(c: MarkCell, x: number, y: number, z: number): number {
  const dx = Math.max(c.x - x, 0, x - c.x - MARK_CELL);
  const dz = Math.max(c.z - z, 0, z - c.z - MARK_CELL);
  return Math.hypot(dx, y, dz);
}

export function pickNear(
  plan: MarkPlan,
  x: number,
  y: number,
  z: number,
  prev: readonly boolean[],
  near = MARK_NEAR,
): boolean[] {
  return plan.cells.map(
    (c, i) => cellDistance(c, x, y, z) < (prev[i] ? near * MARK_HYSTERESIS : near),
  );
}

export function fillIndex(
  plan: MarkPlan,
  src: ArrayLike<number>,
  out: { [i: number]: number },
  near: readonly boolean[],
): number {
  let n = 0;
  const copy = ([start, count]: [number, number]): void => {
    for (let i = 0; i < count; i++) out[n++] = src[start + i] ?? 0;
  };
  copy(plan.base);
  plan.cells.forEach((c, i) => copy(near[i] ? c.near : c.far));
  return n;
}

export interface RoadMarks {
  update(camera: THREE.Camera & { zoom: number }): void;
}

// 도로 메시 하나, 드로콜 하나를 유지한 채 가까운 칸이 바뀔 때만 인덱스를 다시 채운다.
export function createRoadMarks(geo: THREE.BufferGeometry): RoadMarks {
  const index = geo.getIndex();
  const plan = markPlan(geo.groups);
  geo.clearGroups();
  if (!index || plan.cells.length === 0) return { update() {} };
  const src = (index.array as Uint32Array | Uint16Array).slice();
  let near: boolean[] = plan.cells.map(() => false);
  const apply = (): void => {
    const n = fillIndex(plan, src, index.array, near);
    geo.setDrawRange(0, n);
    index.clearUpdateRanges();
    index.addUpdateRange(0, n);
    index.needsUpdate = true;
  };
  apply();
  const cam = new THREE.Vector3();
  return {
    update(camera) {
      camera.getWorldPosition(cam);
      const z = Math.max(camera.zoom, 1e-3); // 청크 LOD와 같은 기준
      const next = pickNear(plan, cam.x, cam.y, cam.z, near, MARK_NEAR * z);
      if (next.every((v, i) => v === near[i])) return;
      near = next;
      apply();
    },
  };
}
