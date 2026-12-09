import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { GREENBELT_COLORS } from '../core/palette';
import type { Vec2 } from '../city/types';
import { pylonLines, treeSpots, type BeltField } from './greenbelt';
import { groundAxes, groundRadius, groundVertex } from './shape';

const PYLON_H = 46; // m
const ARMS = [
  { y: 0.78, half: 7 },
  { y: 0.9, half: 5 },
] as const;
const SAG = 5; // m, 전선 가운데 처짐

function lowerIndex(axis: readonly number[], v: number): number {
  let lo = 0;
  let hi = axis.length - 2;
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1;
    if ((axis[mid] ?? 0) <= v) lo = mid;
    else hi = mid - 1;
  }
  return Math.max(0, lo);
}

// 지면 격자 네 꼭짓점을 이중선형으로 잇는다. 먼 셀은 수백 m라 groundVertex를 바로 쓰면 뜬다
function groundHeightAt(): (x: number, z: number) => number {
  const { xs, zs } = groundAxes();
  const cache = new Map<number, number>();
  const at = (i: number, j: number): number => {
    const key = j * xs.length + i;
    let y = cache.get(key);
    if (y === undefined) {
      y = groundVertex(xs[i] ?? 0, zs[j] ?? 0).y;
      cache.set(key, y);
    }
    return y;
  };
  return (x, z) => {
    const i = lowerIndex(xs, x);
    const j = lowerIndex(zs, z);
    const x0 = xs[i] ?? 0;
    const z0 = zs[j] ?? 0;
    const fu = Math.min(1, Math.max(0, (x - x0) / ((xs[i + 1] ?? x0 + 1) - x0)));
    const fv = Math.min(1, Math.max(0, (z - z0) / ((zs[j + 1] ?? z0 + 1) - z0)));
    const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fu;
    const bottom = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fu;
    return top + (bottom - top) * fv;
  };
}

function pylonGeometry(): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const mast = new THREE.CylinderGeometry(0.35, 2.8, PYLON_H, 4, 1, true);
  mast.rotateY(Math.PI / 4);
  mast.translate(0, PYLON_H / 2, 0);
  parts.push(mast);
  for (const a of ARMS) {
    const arm = new THREE.BoxGeometry(a.half * 2, 0.6, 0.6);
    arm.translate(0, PYLON_H * a.y, 0);
    parts.push(arm);
  }
  const merged = mergeGeometries(parts.map((g) => g.toNonIndexed()));
  for (const g of parts) g.dispose();
  return merged;
}

function wireGeometry(lines: readonly Vec2[][], height: (x: number, z: number) => number) {
  const parts: THREE.BufferGeometry[] = [];
  const a = new THREE.Vector3();
  const b = new THREE.Vector3();
  const seg = (p: THREE.Vector3, q: THREE.Vector3): void => {
    const len = p.distanceTo(q);
    const g = new THREE.BoxGeometry(0.3, 0.3, len);
    const m = new THREE.Matrix4().lookAt(p, q, new THREE.Vector3(0, 1, 0));
    m.setPosition(p.clone().add(q).multiplyScalar(0.5));
    g.applyMatrix4(m);
    parts.push(g);
  };
  for (const line of lines) {
    for (let k = 0; k < line.length - 1; k++) {
      const p = line[k] as Vec2;
      const q = line[k + 1] as Vec2;
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const len = Math.hypot(dx, dz);
      const nx = -dz / len;
      const nz = dx / len;
      const yp = height(p.x, p.z);
      const yq = height(q.x, q.z);
      for (const arm of ARMS) {
        for (const side of [-1, 1]) {
          const o = arm.half * side;
          a.set(p.x + nx * o, yp + PYLON_H * arm.y - 0.5, p.z + nz * o);
          b.set(q.x + nx * o, yq + PYLON_H * arm.y - 0.5, q.z + nz * o);
          const mid = a.clone().add(b).multiplyScalar(0.5);
          mid.y -= SAG;
          seg(a, mid);
          seg(mid, b);
        }
      }
    }
  }
  if (parts.length === 0) return null;
  const merged = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  return merged;
}

export interface GreenbeltMesh {
  group: THREE.Group;
  dispose(): void;
}

// 나무 무리와 송전탑, 전선은 같은 재질의 인스턴스 메시라 셰이더 프로그램이 하나다
export function createGreenbeltMesh(field: BeltField): GreenbeltMesh {
  const group = new THREE.Group();
  group.name = 'greenbelt';
  const height = groundHeightAt();
  const radius = groundRadius();
  const material = new THREE.MeshStandardMaterial({
    name: 'Greenbelt',
    roughness: 0.92,
    metalness: 0,
  });
  const geos: THREE.BufferGeometry[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const color = new THREE.Color();
  const up = new THREE.Vector3(0, 1, 0);

  const spots = treeSpots(field, radius);
  if (spots.length > 0) {
    const tree = new THREE.ConeGeometry(1, 1, 6, 1, true); // 6삼각형 수관, 밑면은 땅에 묻힌다
    tree.translate(0, 0.5, 0);
    geos.push(tree);
    const trees = new THREE.InstancedMesh(tree, material, spots.length);
    trees.name = 'greenbelt-trees';
    const base = new THREE.Color().setHex(GREENBELT_COLORS.tree);
    spots.forEach((t, i) => {
      q.setFromAxisAngle(up, t.shade * Math.PI);
      s.set(t.r, t.h, t.r * 0.85);
      p.set(t.x, height(t.x, t.z) - 1.5, t.z);
      trees.setMatrixAt(i, m.compose(p, q, s));
      trees.setColorAt(i, color.copy(base).multiplyScalar(0.7 + 0.6 * t.shade));
    });
    trees.computeBoundingSphere();
    group.add(trees);
  }

  const lines = pylonLines(radius);
  const towers = lines.flatMap((line) =>
    line.map((pt, k) => {
      const next = line[Math.min(k + 1, line.length - 1)] as Vec2;
      const prev = line[Math.max(k - 1, 0)] as Vec2;
      return { pt, yaw: Math.atan2(-(next.z - prev.z), next.x - prev.x) + Math.PI / 2 };
    }),
  );
  if (towers.length > 0) {
    const pylon = pylonGeometry();
    geos.push(pylon);
    const mesh = new THREE.InstancedMesh(pylon, material, towers.length);
    mesh.name = 'greenbelt-pylons';
    color.setHex(GREENBELT_COLORS.pylon);
    towers.forEach((t, i) => {
      q.setFromAxisAngle(up, t.yaw);
      p.set(t.pt.x, height(t.pt.x, t.pt.z) - 0.5, t.pt.z);
      mesh.setMatrixAt(i, m.compose(p, q, s.set(1, 1, 1)));
      mesh.setColorAt(i, color);
    });
    mesh.computeBoundingSphere();
    group.add(mesh);
    const wires = wireGeometry(lines, height);
    if (wires) {
      geos.push(wires);
      const w = new THREE.InstancedMesh(wires, material, 1);
      w.name = 'greenbelt-wires';
      w.setMatrixAt(0, m.identity());
      w.setColorAt(0, color.setHex(GREENBELT_COLORS.pylon).multiplyScalar(0.5));
      w.computeBoundingSphere();
      group.add(w);
    }
  }
  return {
    group,
    dispose() {
      for (const g of geos) g.dispose();
      material.dispose();
    },
  };
}
