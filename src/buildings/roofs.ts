import { MATERIAL, NEON } from '../core/palette';
import type { BuildingSpec } from '../city/types';
import type { GeoBuilder, V3 } from './builder';
import { FACADE, seeded01, scaleHex } from './params';
import { band, edgeNormal, glow, plain, rectOutline, style, toWorldP, type P2 } from './shapes';
import type { Bld } from './bld';
import { gable } from './industrial';

export type RoofKind = 'flat' | 'wedge' | 'lattice';

const ROOF_ARCHETYPES = new Set(['setbackTower', 'officeSlab', 'bracedTower', 'cantileverTower']);

export function roofTopKind(
  spec: Pick<BuildingSpec, 'archetype' | 'h' | 'spireH' | 'seed' | 'tiers'>,
): RoofKind {
  const top = spec.tiers[spec.tiers.length - 1];
  if (!top || top.shape === 'cylinder' || spec.spireH > 0 || spec.h < 90) return 'flat';
  if (!ROOF_ARCHETYPES.has(spec.archetype)) return 'flat';
  const r = seeded01(spec.seed + 21);
  if (r < 0.3) return top.shape === 'chamfer' ? 'flat' : 'wedge'; // 직사각 경사 지붕이 깎인 모서리 밖으로 나옴
  return r < 0.7 ? 'lattice' : 'flat';
}

export function wedgeRoof(g: GeoBuilder, b: Bld): void {
  const { spec } = b;
  const t = spec.tiers[spec.tiers.length - 1];
  if (!t) return;
  const hw = t.w / 2;
  const hd = t.d / 2;
  const rise = Math.min(18, Math.min(t.w, t.d) * 0.45);
  const y = t.y1;
  const P = (lx: number, ly: number, lz: number): V3 => {
    const p = toWorldP(t.x, t.z, spec.rotY, lx, lz);
    return [p.x, ly, p.z];
  };
  const s = plain(scaleHex(b.wall, 1.1), 0.5);
  const glass = style(FACADE.curtain, b.wall, {
    cellW: 1.5,
    cellH: spec.floorH,
    winW: 1.4,
    winH: 2.4,
    windowY: b.windowY,
    seed: b.seed01 + 0.5,
    lit: b.lit * 0.6,
  });
  const nrm = toWorldP(0, 0, spec.rotY, rise, 0);
  const len = Math.hypot(t.w, rise);
  const n: V3 = [nrm.x / len, t.w / len, nrm.z / len];
  g.quad(
    P(hw, y, hd),
    P(hw, y, -hd),
    P(-hw, y + rise, -hd),
    P(-hw, y + rise, hd),
    n,
    [0, 0, 0, 0],
    s,
  );
  const back = toWorldP(0, 0, spec.rotY, -1, 0);
  const B: V3 = [back.x, 0, back.z];
  const i0 = g.vertex(P(-hw, y, -hd), B, 0, glass);
  const i1 = g.vertex(P(-hw, y, hd), B, t.d, glass);
  const i2 = g.vertex(P(-hw, y + rise, hd), B, t.d, glass);
  const i3 = g.vertex(P(-hw, y + rise, -hd), B, 0, glass);
  g.tri(i0, i1, i2);
  g.tri(i0, i2, i3);
  gable(g, P(-hw, y, hd), P(hw, y, hd), P(-hw, y + rise, hd), glass);
  gable(g, P(hw, y, -hd), P(-hw, y, -hd), P(-hw, y + rise, -hd), glass);
}

export function latticeCrown(g: GeoBuilder, b: Bld, lv: 0 | 1 | 2): void {
  const { spec } = b;
  const t = spec.tiers[spec.tiers.length - 1];
  if (!t) return;
  const h = 8 + seeded01(spec.seed + 23) * 8;
  const steel = plain(MATERIAL.bracing, 0.5);
  const chamfer = t.shape === 'chamfer' ? t.chamfer : 0;
  const o = rectOutline(t.x, t.z, t.w - 0.6, t.d - 0.6, spec.rotY, chamfer);
  const n = o.pts.length;
  for (let i = 0; i < n; i++) {
    const a = o.pts[i] as P2;
    const c = o.pts[(i + 1) % n] as P2;
    const nn = edgeNormal(a, c);
    const N: V3 = [nn.x, 0, nn.z];
    g.beam([a.x, t.y1, a.z], [a.x, t.y1 + h, a.z], 0.9, 0.9, N, steel);
    for (const k of lv === 0 ? [0.5, 1] : [1]) {
      g.beam([a.x, t.y1 + h * k, a.z], [c.x, t.y1 + h * k, c.z], 0.6, 0.6, N, steel);
    }
    if (lv === 0) {
      const len = Math.hypot(c.x - a.x, c.z - a.z);
      const k = Math.floor(len / 3);
      for (let j = 1; j < k; j++) {
        const f = j / k;
        const x = a.x + (c.x - a.x) * f;
        const z = a.z + (c.z - a.z) * f;
        g.beam([x, t.y1 + 1, z], [x, t.y1 + h, z], 0.3, 0.3, N, steel);
      }
    }
  }
  if (b.mega) band(g, o, t.y1 + h - 0.3, 0.3, 0.1, glow(NEON.neonRed.hex, 1.6));
}
