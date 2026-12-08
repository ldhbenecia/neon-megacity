import type { Rng } from '../../core/random';
import { toLocal, toWorld } from '../math';
import type { Block, DistrictZone } from '../types';
import type { Lot } from './lotBook';

export const SANGGA_ALLEY = 5;

interface LotCell {
  /** Grid index inside the block. */
  i: number;
  j: number;
  /** Center and size in the block's local frame. */
  u: number;
  v: number;
  w: number;
  d: number;
}

/** Local lot rectangles (center u, v and size) inside a block centered at 0. */
export function lotGrid(
  kind: DistrictZone['kind'] | 'coreDense',
  bw: number,
  bd: number,
  rng: Rng,
): LotCell[] {
  const cells = (nu: number, nv: number, gapV = 0) => {
    const out: LotCell[] = [];
    const lw = bw / nu;
    const ld = (bd - gapV) / nv;
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const v = -bd / 2 + ld * (j + 0.5) + (j >= nv / 2 ? gapV : 0);
        out.push({ i, j, u: -bw / 2 + lw * (i + 0.5), v, w: lw, d: ld });
      }
    }
    return out;
  };
  switch (kind) {
    case 'coreDense':
      return cells(3, 3);
    case 'corridor':
    case 'oldtown':
    case 'brick':
    case 'palace':
      return cells(3, 2);
    case 'nightlife':
      return cells(3, 2, SANGGA_ALLEY);
    case 'showroom':
      return cells(2, 2);
    case 'midtown':
      return rng.chance(0.5) ? cells(2, 2) : cells(3, 2);
    case 'sangga':
      return cells(3, 2, SANGGA_ALLEY);
    case 'apartment':
      // One slab row per ~90 m of depth so rows keep 0.8–1.0 × height apart (ART_DIRECTION 4.2).
      return cells(Math.max(1, Math.floor(bw / 85)), Math.max(1, Math.floor(bd / 90)));
    case 'hillside':
      // 별계단동 is the densest quarter: 4 × 4 lots of ~11 m per 45 m block.
      return cells(4, 4);
    default: // core / megacore (megatower lots), industrial
      return cells(2, 2);
  }
}

export interface LocalRect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/**
 * Largest index rectangle of accepted cells whose covering rectangle passes `ok`
 * (ties: first found, i.e. lowest indices). Returns its cells.
 */
export function bestLotRect(
  grid: readonly LotCell[],
  accepted: ReadonlyMap<string, unknown>,
  ok: (r: LocalRect) => boolean,
): LotCell[] {
  const at = new Map(grid.map((g) => [`${g.i},${g.j}`, g]));
  const ni = Math.max(...grid.map((g) => g.i)) + 1;
  const nj = Math.max(...grid.map((g) => g.j)) + 1;
  let best: LotCell[] = [];
  for (let i0 = 0; i0 < ni; i0++) {
    for (let i1 = i0; i1 < ni; i1++) {
      for (let j0 = 0; j0 < nj; j0++) {
        for (let j1 = j0; j1 < nj; j1++) {
          const n = (i1 - i0 + 1) * (j1 - j0 + 1);
          if (n <= best.length) continue;
          const cells: LotCell[] = [];
          for (let i = i0; i <= i1; i++) {
            for (let j = j0; j <= j1; j++) {
              const k = `${i},${j}`;
              const g = at.get(k);
              if (g && accepted.has(k)) cells.push(g);
            }
          }
          if (cells.length !== n) continue;
          const r: LocalRect = { u0: Infinity, u1: -Infinity, v0: Infinity, v1: -Infinity };
          for (const g of cells) {
            r.u0 = Math.min(r.u0, g.u - g.w / 2);
            r.u1 = Math.max(r.u1, g.u + g.w / 2);
            r.v0 = Math.min(r.v0, g.v - g.d / 2);
            r.v1 = Math.max(r.v1, g.v + g.d / 2);
          }
          if (n === 1 || ok(r)) best = cells;
        }
      }
    }
  }
  return best;
}

/** Set a block's rectangle to the union of its lots (all share the block rotation). */
export function fitBlockToLots(block: Block, own: readonly Lot[]): void {
  let u0 = Infinity;
  let u1 = -Infinity;
  let v0 = Infinity;
  let v1 = -Infinity;
  for (const l of own) {
    const c = toLocal(l.obb.x - block.x, l.obb.z - block.z, block.rotY);
    u0 = Math.min(u0, c.x - l.obb.hw);
    u1 = Math.max(u1, c.x + l.obb.hw);
    v0 = Math.min(v0, c.z - l.obb.hd);
    v1 = Math.max(v1, c.z + l.obb.hd);
  }
  const mid = toWorld((u0 + u1) / 2, (v0 + v1) / 2, block.rotY);
  block.x += mid.x;
  block.z += mid.z;
  block.w = u1 - u0;
  block.d = v1 - v0;
}
