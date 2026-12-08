import { createRng, type Rng } from '../core/random';
import { NEON } from '../core/palette';
import type { BuildingSpec } from '../city/types';
import { UNIT_CYL8, type GeoBuilder, type Style, type V3 } from './builder';
import { scaleHex, baseArchetype } from './params';
import { edgeNormal, glow, plain, toWorldP } from './shapes';
import { PROP } from './colors';
import { type Targets, type Bld, discards } from './bld';
export function warehouseRoof(g: GeoBuilder, b: Bld): void {
  const { spec } = b;
  const t = spec.tiers[0];
  if (!t) return;
  const longX = t.w >= t.d;
  const span = longX ? t.d : t.w;
  const rise = span * 0.1;
  const y = t.y1;
  const hw = t.w / 2;
  const hd = t.d / 2;
  const P = (lx: number, ly: number, lz: number): V3 => {
    const p = toWorldP(t.x, t.z, spec.rotY, lx, lz);
    return [p.x, ly, p.z];
  };
  const roof = plain(scaleHex(b.wall, 0.85), 0.55);
  if (longX) {
    const n1 = toWorldP(0, 0, spec.rotY, 0, 1);
    const n2 = toWorldP(0, 0, spec.rotY, 0, -1);
    g.quad(
      P(-hw, y, hd),
      P(hw, y, hd),
      P(hw, y + rise, 0),
      P(-hw, y + rise, 0),
      [n1.x * 0.2, 1, n1.z * 0.2],
      [0, 0, 0, 0],
      roof,
    );
    g.quad(
      P(hw, y, -hd),
      P(-hw, y, -hd),
      P(-hw, y + rise, 0),
      P(hw, y + rise, 0),
      [n2.x * 0.2, 1, n2.z * 0.2],
      [0, 0, 0, 0],
      roof,
    );
    gable(g, P(hw, y, hd), P(hw, y, -hd), P(hw, y + rise, 0), roof);
    gable(g, P(-hw, y, -hd), P(-hw, y, hd), P(-hw, y + rise, 0), roof);
  } else {
    const n1 = toWorldP(0, 0, spec.rotY, 1, 0);
    const n2 = toWorldP(0, 0, spec.rotY, -1, 0);
    g.quad(
      P(hw, y, hd),
      P(hw, y, -hd),
      P(0, y + rise, -hd),
      P(0, y + rise, hd),
      [n1.x * 0.2, 1, n1.z * 0.2],
      [0, 0, 0, 0],
      roof,
    );
    g.quad(
      P(-hw, y, -hd),
      P(-hw, y, hd),
      P(0, y + rise, hd),
      P(0, y + rise, -hd),
      [n2.x * 0.2, 1, n2.z * 0.2],
      [0, 0, 0, 0],
      roof,
    );
    gable(g, P(-hw, y, hd), P(hw, y, hd), P(0, y + rise, hd), roof);
    gable(g, P(hw, y, -hd), P(-hw, y, -hd), P(0, y + rise, -hd), roof);
  }
}

export function gable(g: GeoBuilder, a: V3, c: V3, top: V3, s: Style): void {
  const n = edgeNormal({ x: a[0], z: a[2] }, { x: c[0], z: c[2] });
  const N: V3 = [n.x, 0, n.z];
  const len = Math.hypot(c[0] - a[0], c[2] - a[2]) || 1;
  const uTop = ((top[0] - a[0]) * (c[0] - a[0]) + (top[2] - a[2]) * (c[2] - a[2])) / len;
  const i0 = g.vertex(a, N, 0, s);
  const i1 = g.vertex(c, N, len, s);
  const i2 = g.vertex(top, N, uTop, s);
  g.tri(i0, i1, i2);
}

export function warehouseProps(g: GeoBuilder, b: Bld, rng: Rng): void {
  const { spec } = b;
  const t = spec.tiers[0];
  if (!t) return;
  const metal = plain(PROP.greyMetal, 0.5);
  const n = rng.int(2, 6);
  for (let i = 0; i < n; i++) {
    const p = toWorldP(t.x, t.z, spec.rotY, rng.range(-0.4, 0.4) * t.w, rng.range(-0.4, 0.4) * t.d);
    g.place(UNIT_CYL8, p.x, t.y1, p.z, 0.6, rng.range(1.5, 3), 0.6, 0, metal);
  }
}

export function industrialStacks(spec: BuildingSpec, T: Targets): void {
  if (baseArchetype(spec) !== 'warehouse') return;
  const rng = createRng(spec.seed ^ 0x5a5a);
  const t = spec.tiers[0];
  if (!t || !rng.chance(0.3)) return;
  const p = toWorldP(t.x, t.z, spec.rotY, t.w * 0.35, t.d * 0.3);
  const h = rng.range(25, 50);
  const r = rng.range(1.2, 2);
  const body = plain(PROP.chimney, 0.8);
  // Taller than the warehouse itself, so it must stay in LOD2 for the skyline.
  for (const g of [T.l0, T.l1, T.l2]) {
    if (discards(g)) continue;
    g.place(UNIT_CYL8, p.x, t.y0, p.z, r, h, r, 0, body);
    g.place(
      UNIT_CYL8,
      p.x,
      t.y0 + h - 5,
      p.z,
      r * 1.02,
      2,
      r * 1.02,
      0,
      plain(PROP.chimneyBand, 0.7),
    );
    g.box(p.x, t.y0 + h, p.z, 0.6, 0.6, 0.6, 0, glow(NEON.neonRed.hex, 2.5));
  }
}
