import { NEON } from '../core/palette';
import { buildingContaining } from '../city/layout';
import type { BuildingSpec, Layout, Tier } from '../city/types';
import type { GeoBuilder } from './builder';
import { PROP } from './colors';
import { formSpec } from './futureForm';
import { seeded01 } from './params';
import { band, glow, plain, rectOutline, toWorldP } from './shapes';

// 외벽 부가물: 외골격, 모서리 빛 이음매, 바깥 엘리베이터, 덕트(ART_DIRECTION 4.6). 모두 모서리 쪽에 둬 면 가운데 간판을 피한다
export type KitKind = 'exo' | 'seams' | 'lift' | 'ducts';

export interface Kit {
  kind: KitKind;
  id: number;
  v: number; // 엘리베이터 자리(면 앞뒤 × 좌우), 나머지는 0
}

const TOWERS = new Set(['setbackTower', 'officeSlab', 'cantileverTower']);
const LIFT_OUT = 2.2; // m, 샤프트가 벽 밖으로 나오는 깊이

const boxTiers = (s: BuildingSpec): Tier[] => s.tiers.filter((t) => t.shape !== 'cylinder');
const cut = (t: Tier): number =>
  t.shape === 'chamfer' ? Math.min(t.chamfer, t.w * 0.225, t.d * 0.225) : 0; // rectOutline과 같은 제한

export function planKits(L: Layout, skip: ReadonlySet<number>): Kit[] {
  const out: Kit[] = [];
  for (const raw of L.buildings) {
    if (raw.tags.landmark || raw.tags.palacePart || skip.has(raw.id)) continue;
    const s = formSpec(raw);
    const p = seeded01(s.seed + 611);
    if (TOWERS.has(s.archetype) && s.h >= 90 && boxTiers(s).length > 0) {
      if (p < 0.22) out.push({ kind: 'exo', id: s.id, v: 0 });
      else if (p < 0.5) out.push({ kind: 'seams', id: s.id, v: 0 });
      else if (p < 0.8) {
        const v = [0, 1, 2, 3].find((i) => liftFits(L, s, i));
        if (v !== undefined) out.push({ kind: 'lift', id: s.id, v });
      }
    } else if (s.h >= 24 && s.h < 90 && s.tiers[0]?.shape === 'box' && p < 0.15) {
      out.push({ kind: 'ducts', id: s.id, v: 0 });
    }
  }
  return out;
}

function liftAt(
  s: BuildingSpec,
  v: number,
): { t: Tier; lx: number; lz: number; out: number; y1: number } | null {
  const t = s.tiers[0];
  if (!t || t.shape !== 'box' || t.y1 - t.y0 < 60) return null;
  const side = (seeded01(s.seed + 613) < 0.5 ? 1 : -1) * (v & 1 ? -1 : 1);
  const out = v & 2 ? 1 : -1;
  return { t, lx: t.w * 0.3 * side, lz: out * (t.d / 2 + LIFT_OUT / 2), out, y1: t.y1 };
}

function liftFits(L: Layout, s: BuildingSpec, v: number): boolean {
  const a = liftAt(s, v);
  if (!a) return false;
  for (const ahead of [0, 15, 30]) {
    const c = toWorldP(a.t.x, a.t.z, s.rotY, a.lx, a.lz + a.out * (LIFT_OUT / 2 + ahead)); // 앞이 트여야 보인다
    for (const y of [a.t.y0 + 10, (a.t.y0 + a.y1) / 2, a.y1 - 2]) {
      const hit = buildingContaining(L, c.x, y, c.z);
      if (hit !== null && hit !== s.id) return false;
    }
  }
  return true;
}

const corners = (t: Tier, rotY: number, inset: number): { x: number; z: number }[] =>
  [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ].map(([sx, sz]) =>
    toWorldP(
      t.x,
      t.z,
      rotY,
      (sx as number) * (t.w / 2 - inset - cut(t) / 2),
      (sz as number) * (t.d / 2 - inset - cut(t) / 2),
    ),
  );

const accent = (seed: number): number =>
  [NEON.neonCyan.hex, NEON.neonAmber.hex, NEON.neonMagenta.hex][
    Math.floor(seeded01(seed + 617) * 3)
  ] ?? NEON.neonCyan.hex;

function exo(g: GeoBuilder, s: BuildingSpec): void {
  const steel = plain(PROP.exoSteel, 0.45);
  const seam = glow(accent(s.seed), 1.2);
  const step = (s.floorH || 3.6) * 4;
  for (const t of boxTiers(s)) {
    if (t.y1 - t.y0 < 20) continue;
    for (const c of corners(t, s.rotY, -1))
      g.box(c.x, t.y0, c.z, 2.6, t.y1 - t.y0, 2.6, s.rotY, steel);
    const o = rectOutline(t.x, t.z, t.w, t.d, s.rotY, cut(t));
    let k = 0;
    for (let y = t.y0 + step; y < t.y1 - 2; y += step, k++)
      band(g, o, y, 1.2, 1.6, k % 3 === 2 ? seam : steel);
  }
}

function seams(g: GeoBuilder, s: BuildingSpec): void {
  const lit = glow(accent(s.seed), 2);
  for (const t of boxTiers(s)) {
    for (const c of corners(t, s.rotY, -0.2))
      g.box(c.x, t.y0 + 0.5, c.z, 0.9, t.y1 - t.y0 - 0.5, 0.9, s.rotY, lit);
  }
}

function lift(g: GeoBuilder, s: BuildingSpec, v: number): void {
  const a = liftAt(s, v);
  if (!a) return;
  const shaft = glow(PROP.liftShaft, 1); // 유리 샤프트가 밤에 은은히 비침
  const rail = glow(NEON.neonCyan.hex, 1.8);
  const cab = glow(NEON.windowWarm.hex, 2.6);
  const y0 = a.t.y0 + 2;
  const P = (dx: number, dz: number): { x: number; z: number } =>
    toWorldP(a.t.x, a.t.z, s.rotY, a.lx + dx, a.lz + dz);
  const c = P(0, 0);
  g.box(c.x, y0, c.z, 3.4, a.y1 + 3 - y0, LIFT_OUT, s.rotY, shaft);
  for (const dx of [-1.85, 1.85]) {
    const r = P(dx, a.out * LIFT_OUT * 0.1);
    g.box(r.x, y0, r.z, 0.5, a.y1 + 3 - y0, 0.5, s.rotY, rail);
  }
  const f = P(0, a.out * (LIFT_OUT / 2 + 0.15));
  for (const k of [0, 1]) {
    const y = y0 + (a.y1 - y0) * (0.2 + 0.55 * seeded01(s.seed + 620 + k));
    g.box(f.x, y, f.z, 3, 4, 0.4, s.rotY, cab);
  }
}

function ducts(g: GeoBuilder, s: BuildingSpec): void {
  const t = s.tiers[0];
  if (!t) return;
  const metal = plain(PROP.duct, 0.5);
  const side = seeded01(s.seed + 623) < 0.5 ? 1 : -1;
  const n = 2;
  const top = s.tiers[s.tiers.length - 1]?.y1 ?? t.y1;
  for (let i = 0; i < n; i++) {
    const r = 0.35 + 0.2 * seeded01(s.seed + 627 + i);
    const p = toWorldP(t.x, t.z, s.rotY, side * (t.w / 2 - 1.2 - i * 2.6), t.d / 2 + r + 0.1);
    const y1 = (i === 0 ? top : t.y1) + 1.5;
    g.box(p.x, t.y0 + 3, p.z, r * 2, y1 - t.y0 - 3, r * 2, s.rotY, metal);
    g.box(p.x, y1, p.z, r * 2.8, 0.9, r * 2.8, s.rotY, metal); // 꼭대기 배기 갓
  }
}

export function emitKit(g: GeoBuilder, s: BuildingSpec, k: Kit): void {
  const f = formSpec(s);
  if (k.kind === 'exo') exo(g, f);
  else if (k.kind === 'seams') seams(g, f);
  else if (k.kind === 'lift') lift(g, f, k.v);
  else ducts(g, f);
}
