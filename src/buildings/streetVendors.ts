import * as THREE from 'three';
import { NEON } from '../core/palette';
import { createRng } from '../core/random';
import { buildingsInAabb, zoneAt, type Layout } from '../city/layout';
import { GeoBuilder } from './builder';
import { PROP_STREET as C } from './colors';
import { SIDEWALK_H } from './roads';
import { glow, plain } from './shapes';
import { Local, SIZE, planStreetProps, streetPlacer, type StreetProp } from './streetProps';

// 첫 프레임 뒤에 불러오는 번화가 손수레 노점 줄. 앞 소품(planStreetProps)의 자리를 먼저 다 차지한 뒤 놓는다

export interface VendorRow {
  x: number;
  y: number;
  z: number;
  yaw: number; // 로컬 +x가 도로 방향, 로컬 -z가 차도 쪽(streetProps와 같다)
  carts: number;
  seed: number;
}

export const VENDOR_ZONES: ReadonlySet<string> = new Set([
  'hongdae',
  'jongno',
  'dongdaemun',
  'seodaemun',
  'itaewon',
]);
const ROW_W = 9; // m, 수레 4대 길이
const ROW_D = 2.6;
const CART_GAP = 2.25;
const BACK = 0.8; // m, 가로등 줄에서 보도 안쪽으로
const GAP = 40; // m, 줄 사이 최소 거리
const CHANCE = 0.5;
const STALL_CLEAR = 7; // m, 네온 포장마차 천막과 떨어뜨림

export function planVendors(L: Layout): VendorRow[] {
  const { nearest, offRoads, free, claim } = streetPlacer(L);
  for (const p of planStreetProps(L)) {
    const [w, d] = SIZE[p.kind];
    claim(p.x, p.z, Math.hypot(w, d) / 2);
  }
  const stalls = L.slots.filter((s) => s.kind === 'pojangmacha');
  const out: VendorRow[] = [];
  for (const s of L.slots) {
    if (s.kind !== 'streetLight' && s.kind !== 'signPole') continue;
    if (!VENDOR_ZONES.has(zoneAt(s.x, s.z).id)) continue;
    const rng = createRng(s.seed ^ 0x1f3a9c55);
    if (!rng.chance(CHANCE)) continue;
    if (out.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < GAP)) continue;
    if (stalls.some((q) => Math.hypot(q.x - s.x, q.z - s.z) < STALL_CLEAR + ROW_W / 2)) continue;
    const near = nearest(s.x, s.z);
    if (!near || near.r.kind === 'stair') continue;
    const { r } = near;
    const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
    if (len < 1) continue;
    const ax = (r.b.x - r.a.x) / len;
    const az = (r.b.z - r.a.z) / len;
    const cx = r.a.x + (r.b.x - r.a.x) * near.t;
    const cz = r.a.z + (r.b.z - r.a.z) * near.t;
    let nx = s.x - cx;
    let nz = s.z - cz;
    const nl = Math.hypot(nx, nz);
    if (nl < 0.5) continue;
    nx /= nl;
    nz /= nl;
    const along = (rng.chance(0.5) ? 1 : -1) * rng.range(ROW_W / 2 + 1.6, ROW_W / 2 + 6);
    const off = nl + BACK + ROW_D / 2;
    const px = cx + ax * along + nx * off;
    const pz = cz + az * along + nz * off;
    const ends = [-1, 0, 1].map((k) => ({
      x: px + (ax * k * ROW_W) / 2,
      z: pz + (az * k * ROW_W) / 2,
    }));
    if (!ends.every((q) => offRoads(q.x, q.z, ROW_D / 2))) continue;
    // 긴 줄은 회전한 사각형의 AABB와 원 세 개로 본다(정사각 반경이면 뒤 건물에 걸린다)
    const hx = (Math.abs(ax) * ROW_W + Math.abs(nx) * ROW_D) / 2;
    const hz = (Math.abs(az) * ROW_W + Math.abs(nz) * ROW_D) / 2;
    if (buildingsInAabb(L, px - hx, pz - hz, px + hx, pz + hz).length > 0) continue;
    const r0 = ROW_D / 2 - 0.1;
    const spots = [-1, 0, 1].map((k) => ({
      x: px + (ax * k * ROW_W) / 3,
      z: pz + (az * k * ROW_W) / 3,
    }));
    if (!spots.every((q) => free(q.x, q.z, r0))) continue;
    for (const q of spots) claim(q.x, q.z, r0);
    out.push({
      x: px,
      y: s.y + SIDEWALK_H,
      z: pz,
      yaw: Math.atan2(nx, nz),
      carts: rng.int(3, 4),
      seed: rng.int(0, 1e9),
    });
  }
  return out;
}

export function emitVendorRow(g: GeoBuilder, row: VendorRow): void {
  const p: StreetProp = { kind: 'bench', x: row.x, y: row.y, z: row.z, yaw: row.yaw, seed: 0 };
  const L = new Local(g, p);
  const rng = createRng(row.seed);
  const metal = plain(C.metal, 0.4);
  const bodies = [C.cartSteel, C.cartRed, C.cartBlue];
  const tarps = [C.tarpOrange, C.tarpOrange, C.tarpRed, C.tarpBlue];
  const n = row.carts;
  for (let k = 0; k < n; k++) {
    const x = (k - (n - 1) / 2) * CART_GAP;
    const body = plain(bodies[rng.int(0, bodies.length - 1)] ?? C.cartSteel, 0.5);
    const tarp = tarps[rng.int(0, tarps.length - 1)] ?? C.tarpOrange;
    L.box(x, 0.12, -0.2, 1.9, 0.86, 1.1, body);
    L.box(x, 0.98, -0.2, 1.95, 0.05, 1.15, metal);
    L.box(x, 1.03, -0.25, 1.5, 0.05, 0.8, glow(NEON.neonOrange.hex, 0.45)); // 철판, 떡볶이 판
    L.box(x, 0.62, 0.36, 1.6, 0.3, 0.02, glow(NEON.neonAmber.hex, 1.1, true)); // 손님 쪽 진열 불빛
    for (const sx of [-0.9, 0.9]) {
      for (const sz of [-0.7, 0.55]) L.box(x + sx, 1.0, sz, 0.05, 1.32, 0.05, metal);
    }
    L.box(x, 2.32, -0.08, 2.2, 0.06, 1.7, plain(tarp, 0.7));
    L.box(x, 2.0, -0.92, 2.2, 0.32, 0.02, glow(tarp, 0.5)); // 차도 쪽 가림막: 안의 불빛이 비친다
    L.box(x, 2.17, -0.1, 0.16, 0.12, 0.16, glow(NEON.neonAmber.hex, 2.2)); // 백열 전구
    for (const sx of [-0.45, 0.45]) {
      if (rng.chance(0.6)) L.box(x + sx, 0, 0.85, 0.3, 0.42, 0.3, plain(C.stool, 0.6));
    }
  }
}

const CELL = 200; // m

export interface StreetVendors {
  update(camera: THREE.Vector3, maxDistance: number): void;
  dispose(): void;
}

export function createStreetVendors(
  L: Layout,
  parent: THREE.Group,
  material: THREE.Material,
): StreetVendors {
  const cells = new Map<string, { x: number; z: number; rows: VendorRow[] }>();
  for (const row of planVendors(L)) {
    const i = Math.floor(row.x / CELL);
    const k = Math.floor(row.z / CELL);
    const key = `${i},${k}`;
    const c = cells.get(key) ?? { x: (i + 0.5) * CELL, z: (k + 0.5) * CELL, rows: [] };
    c.rows.push(row);
    cells.set(key, c);
  }
  const meshes: THREE.Mesh[] = [];
  for (const [key, c] of cells) {
    const g = new GeoBuilder(c.x, c.z);
    for (const row of c.rows) emitVendorRow(g, row);
    const geo = g.build();
    if (!geo) continue;
    const mesh = new THREE.Mesh(geo, material);
    mesh.name = `street-vendors ${key}`;
    mesh.position.set(c.x, 0, c.z);
    mesh.receiveShadow = true;
    mesh.visible = false;
    parent.add(mesh);
    meshes.push(mesh);
  }
  const reach = CELL * Math.SQRT1_2;
  return {
    update(cam, maxDistance) {
      for (const m of meshes) {
        const d = Math.hypot(m.position.x - cam.x, m.position.z - cam.z);
        m.visible = maxDistance > 0 && d < maxDistance + reach; // 품질의 LOD0 거리, low는 0이라 숨김
      }
    },
    dispose() {
      for (const m of meshes) {
        parent.remove(m);
        m.geometry.dispose();
      }
    },
  };
}
