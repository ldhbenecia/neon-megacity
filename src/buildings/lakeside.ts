// 석촌호수 물가: 매직아일랜드의 성 실루엣, 섬 다리, 벚나무 줄, 산책로 가로등. 첫 프레임 뒤 동적 import (초기 묶음 밖)
// 성은 원뿔 지붕 탑을 두른 일반 실루엣이고 실제 시설의 로고, 캐릭터, 간판은 넣지 않는다 (SEOUL.md 4.5)
import * as THREE from 'three';
import { createRng } from '../core/random';
import { terrainHeight } from '../city/layout';
import type { Lake, Layout, Vec2 } from '../city/types';
import { LAKE_ISLAND_LIFT, LAKE_LIFT, offsetPolygon } from '../terrain/lake';
import { GeoBuilder, UNIT_CONE8, UNIT_CYL12, UNIT_CYL8, UNIT_ICO, type Style } from './builder';
import { FACADE } from './params';
import { band, glow, plain, rectOutline, style } from './shapes';

const STONE = 0x9e968a; // 성벽. 밤에는 wash 투광으로 밝힌다
const ROOF = 0x2d4c70; // 푸른 원뿔 지붕
const BLOSSOM = 0xc98197; // 벚꽃 수관
const WOOD = 0x2a1c16;
const STEEL = 0x2c3034;
const TUNGSTEN = 0xffcf8a;
const UPLIGHT = 0xfff0d8;
const TREE_STEP = 8; // m, 벚나무 간격
const LAMP_STEP = 14; // m, 가로등 간격

export interface LakesidePlan {
  castle: { x: number; z: number; y: number } | null;
  bridge: { a: Vec2; b: Vec2; y: number } | null;
  trees: { x: number; z: number; y: number; s: number }[];
  lamps: { x: number; z: number; y: number }[];
}

// gyeongbok.ts의 wash와 같은 문화재 투광. seoul/gyeongbok을 가져오면 번들러가 공유 청크를 새로 떼어 초기 JS가 는다
const wash = (hex: number, y0: number, gain: number, reach: number): Style =>
  style(FACADE.emissive, hex, { param: -gain, windowY: y0, cellH: reach });

const groundY = terrainHeight; // 지도 안이라 terrain의 groundVertex(구릉 없음)와 같다

function along(ring: readonly Vec2[], step: number, phase: number): Vec2[] {
  const out: Vec2[] = [];
  let carry = step * phase;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i] as Vec2;
    const b = ring[(i + 1) % ring.length] as Vec2;
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    let t = carry;
    while (t < len) {
      out.push({ x: a.x + ((b.x - a.x) * t) / len, z: a.z + ((b.z - a.z) * t) / len });
      t += step;
    }
    carry = t - len;
  }
  return out;
}

// 섬에서 북서쪽(롯데월드 쪽) 물가로 가장 짧게 건너는 다리
function bridgeFor(lake: Lake, island: readonly Vec2[]): { a: Vec2; b: Vec2 } {
  const cx = island.reduce((s, p) => s + p.x, 0) / island.length;
  const cz = island.reduce((s, p) => s + p.z, 0) / island.length;
  const nw = lake.poly.filter((p) => p.x <= cx && p.z <= cz);
  const pool = nw.length > 0 ? nw : lake.poly;
  let b = pool[0] as Vec2;
  for (const p of pool) if (Math.hypot(p.x - cx, p.z - cz) < Math.hypot(b.x - cx, b.z - cz)) b = p;
  let a = island[0] as Vec2;
  for (const p of island)
    if (Math.hypot(p.x - b.x, p.z - b.z) < Math.hypot(a.x - b.x, a.z - b.z)) a = p;
  return { a, b };
}

export function planLakeside(lakes: readonly Lake[], seed: number): LakesidePlan {
  const rng = createRng(seed ^ 0x5e0c);
  const plan: LakesidePlan = { castle: null, bridge: null, trees: [], lamps: [] };
  for (const lake of lakes) {
    const trees = along(offsetPolygon(lake.poly, lake.shoreW - 2.5), TREE_STEP, rng.next());
    for (const t of trees)
      plan.trees.push({ ...t, y: groundY(t.x, t.z), s: rng.range(0.85, 1.15) });
    const lamps = along(offsetPolygon(lake.poly, 1.2), LAMP_STEP, 0.5);
    for (const l of lamps) plan.lamps.push({ ...l, y: groundY(l.x, l.z) + LAKE_LIFT });
    const isl = lake.island;
    if (!isl || isl.length < 3) continue;
    const cx = isl.reduce((s, p) => s + p.x, 0) / isl.length;
    const cz = isl.reduce((s, p) => s + p.z, 0) / isl.length;
    plan.castle = { x: cx, z: cz, y: groundY(cx, cz) + LAKE_ISLAND_LIFT };
    const { a, b } = bridgeFor(lake, isl);
    plan.bridge = { a, b, y: groundY(b.x, b.z) + LAKE_LIFT };
  }
  return plan;
}

function castle(g: GeoBuilder, c: { x: number; z: number; y: number }): void {
  const stone = wash(STONE, c.y, 3.2, 8);
  const roof = plain(ROOF, 0.5);
  const warm = glow(TUNGSTEN, 0.9);
  const { x, z, y } = c;
  g.box(x, y, z, 12, 6, 8, 0, stone);
  band(g, rectOutline(x, z, 12, 8, 0), y + 6, 0.8, 0.25, stone);
  g.box(x, y + 6, z, 7, 4, 5, 0, stone);
  g.place(UNIT_CYL12, x, y, z, 2.6, 20, 2.6, 0, stone);
  g.place(UNIT_CONE8, x, y + 20, z, 3.3, 9, 3.3, 0, roof);
  g.box(x, y + 28.8, z, 0.3, 1.6, 0.3, 0, plain(STEEL, 0.4));
  for (const [dx, dz, h] of [
    [-5.4, -3.4, 12],
    [5.4, -3.4, 13],
    [-5.4, 3.4, 11],
    [5.4, 3.4, 12],
  ] as const) {
    g.place(UNIT_CYL8, x + dx, y, z + dz, 1.4, h, 1.4, 0, stone);
    g.place(UNIT_CONE8, x + dx, y + h, z + dz, 1.9, 5, 1.9, 0, roof);
    g.place(UNIT_CYL8, x + dx, y + h - 2.6, z + dz, 1.45, 0.9, 1.45, 0, warm);
  }
  g.place(UNIT_CYL12, x, y + 15.5, z, 2.65, 1.2, 2.65, 0, warm);
  g.box(x, y + 1.2, z - 4.05, 2.4, 3.2, 0.1, 0, warm); // 정문
  band(g, rectOutline(x, z, 12, 8, 0), y + 0.1, 0.25, 0.1, glow(UPLIGHT, 0.6));
}

function bridge(g: GeoBuilder, br: { a: Vec2; b: Vec2; y: number }): void {
  const { a, b, y } = br;
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const dist = Math.hypot(dx, dz) || 1;
  const len = dist + 1.5; // 양 끝을 섬과 산책로에 조금 묻는다
  const ux = dx / dist;
  const uz = dz / dist;
  const rot = Math.atan2(-dz, dx);
  const mx = (a.x + b.x) / 2;
  const mz = (a.z + b.z) / 2;
  const nx = -uz;
  const nz = ux;
  g.box(mx, y - 0.4, mz, len, 0.5, 3, rot, plain(0x6a625a, 0.8));
  for (const s of [-1, 1]) {
    g.box(mx + nx * s * 1.4, y + 0.1, mz + nz * s * 1.4, len, 1, 0.15, rot, plain(WOOD, 0.8));
    const n = Math.max(2, Math.floor(len / 4));
    for (let k = 0; k <= n; k++) {
      const t = k / n - 0.5;
      const px = mx + ux * dist * t + nx * s * 1.4;
      const pz = mz + uz * dist * t + nz * s * 1.4;
      g.box(px, y + 1.1, pz, 0.3, 0.3, 0.3, 0, glow(TUNGSTEN, 1.0));
    }
  }
}

export function emitLakeside(g: GeoBuilder, plan: LakesidePlan): void {
  if (plan.castle) castle(g, plan.castle);
  if (plan.bridge) bridge(g, plan.bridge);
  const trunk = plain(WOOD, 0.9);
  const blossom = plain(BLOSSOM, 0.9);
  plan.trees.forEach((t, i) => {
    g.place(UNIT_CYL8, t.x, t.y, t.z, 0.25 * t.s, 2.4 * t.s, 0.25 * t.s, 0, trunk);
    g.place(UNIT_ICO, t.x, t.y + 3.4 * t.s, t.z, 2.6 * t.s, 1.8 * t.s, 2.6 * t.s, i * 0.7, blossom);
  });
  const pole = plain(STEEL, 0.5);
  const head = glow(TUNGSTEN, 1.2);
  for (const l of plan.lamps) {
    g.place(UNIT_CYL8, l.x, l.y, l.z, 0.08, 4, 0.08, 0, pole);
    g.box(l.x, l.y + 4, l.z, 0.45, 0.35, 0.45, 0, head);
  }
}

export function createLakeside(
  L: Pick<Layout, 'lakes' | 'seed'>,
  parent: THREE.Group,
  material: THREE.Material,
): { dispose(): void } | null {
  const plan = planLakeside(L.lakes, L.seed);
  const c = plan.castle ?? plan.trees[0];
  if (!c) return null;
  const g = new GeoBuilder(c.x, c.z);
  emitLakeside(g, plan);
  const geo = g.build();
  if (!geo) return null;
  const mesh = new THREE.Mesh(geo, material);
  mesh.name = 'lakeside';
  mesh.position.set(c.x, 0, c.z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.updateMatrix();
  mesh.matrixAutoUpdate = false;
  parent.add(mesh);
  return {
    dispose(): void {
      mesh.removeFromParent();
      geo.dispose();
    },
  };
}
