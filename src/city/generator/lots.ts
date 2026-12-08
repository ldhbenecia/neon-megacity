import type { Rng } from '../../core/random';
import { TEHERAN, ZONES, zoneAt, zoneBank, zoneById, zoneSide } from '../districts';
import { LANDMARK_DEFS, type LandmarkDef } from '../landmarks';
import { RIVER_CLEARANCE, SIDEWALK } from '../constants';
import { onBridge } from '../highways';
import { clamp, obbBounds, obbCorners, obbOverlap, toLocal, toWorld, type Obb } from '../math';
import {
  HALF_X,
  TALL_GROUND,
  TALL_H,
  bankPoint,
  RIVER,
  riverFrame,
  riverSignedDistance,
  terrainHeight,
  waterClear,
} from '../river';
import { PALACE_BUILDINGS, palaceCenter } from '../palace';
import { GridHash } from '../spatial';
import type { PalaceBuilding } from '../palace';
import type { Block, Bridge, DistrictZone, LandmarkId, Vec2 } from '../types';
import { type MegaPlan, MAX_SLENDER, MEGA, crowdsLandmark, TOWER_GAP } from './megaPlan';
import {
  zoneRng,
  Obstacles,
  gridToWorld,
  gridRange,
  buildableGround,
  sidesFlat,
  PALACE_FRONT,
  hasGrid,
} from './ground';

export interface Lot {
  obb: Obb;
  zone: DistrictZone;
  blockId: number;
  /** Set on tower-field lots of a megacore: fixed height and tier (0 = landmark). */
  tower?: { h: number; tier: number };
  /** Set on 테헤란로 media-slab lots. */
  media?: boolean;
  /** Set on bank-row apartment lots: clear gap (m) to the next row toward the land. */
  rowGap?: number;
  /**
   * Set on bank-row apartment lots: unbroken run of neighbouring slabs (new per row, and again
   * after a rejected slab), so a named complex never spans a row change or a gap.
   */
  aptRun?: number;
  /** Set on bank-row apartment lots: order within the run (a skipped number is a gap). */
  aptSeq?: number;
  /** Set on palace lots: which 경복궁 building (its name and form follow). */
  palace?: PalaceBuilding;
  /** Set on landmark lots (landmarks.ts): the landmark this building is. */
  landmark?: LandmarkDef;
}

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
function lotGrid(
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

interface LocalRect {
  u0: number;
  u1: number;
  v0: number;
  v1: number;
}

/**
 * Largest index rectangle of accepted cells whose covering rectangle passes `ok`
 * (ties: first found, i.e. lowest indices). Returns its cells.
 */
function bestLotRect(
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
function fitBlockToLots(block: Block, own: readonly Lot[]): void {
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

export interface LotsResult {
  lots: Lot[];
  blocks: Block[];
  alleys: { a: Vec2; b: Vec2; zone: DistrictZone }[];
}

export function buildLots(
  seed: number,
  obstacles: Obstacles,
  bridges: readonly Bridge[],
  sites: ReadonlyMap<LandmarkId, Obb>,
): LotsResult {
  const KEEPOUT = [...sites.values()];
  const lots: Lot[] = [];
  const blocks: Block[] = [];
  const alleys: LotsResult['alleys'] = [];
  const lotHash = new GridHash();
  const accept = (o: Obb, zone: DistrictZone, own?: Obb): boolean => {
    const corners = obbCorners(o);
    for (const p of [...corners, { x: o.x, z: o.z }]) {
      if (zoneAt(p.x, p.z).id !== zone.id) return false;
      if (!waterClear(p.x, p.z, RIVER_CLEARANCE)) return false;
      if (!buildableGround(zone, p.x, p.z)) return false;
    }
    if (!sidesFlat(corners, zone)) return false;
    if (obbOverlap(o, PALACE_FRONT, -1e-6)) return false;
    if (KEEPOUT.some((k) => k !== own && obbOverlap(o, k, 4))) return false;
    if (obstacles.blocked(o)) return false;
    for (const id of lotHash.query(obbBounds(o))) {
      if (obbOverlap((lots[id] as Lot).obb, o, -1e-6)) return false; // touching lots are fine
    }
    return true;
  };

  /** Local rectangle (u0..u1, v0..v1) around block center c is free of obstacles. */
  const clear = (c: Vec2, r: LocalRect, rotY: number): boolean => {
    const mid = toWorld((r.u0 + r.u1) / 2, (r.v0 + r.v1) / 2, rotY);
    const o: Obb = {
      x: c.x + mid.x,
      z: c.z + mid.z,
      hw: (r.u1 - r.u0) / 2,
      hd: (r.v1 - r.v0) / 2,
      rotY,
    };
    // A block's alleys run inside this rectangle, so it must not reach a landmark site either.
    return !obstacles.blocked(o) && !KEEPOUT.some((k) => obbOverlap(o, k, 0));
  };

  placeLandmarks();
  for (const zone of ZONES) {
    if (!hasGrid(zone)) continue;
    const rng = zoneRng(seed, `lots:${zone.id}`);
    const mega = MEGA[zone.id];
    if (mega) {
      // The tower field lays out the whole cluster (towers first, then podiums between them).
      towerField(zone, mega, zoneRng(seed, `towers:${zone.id}`));
      continue;
    }
    if (zone.kind === 'palace') {
      palaceHalls(zone);
      continue;
    }
    if (zone.kind === 'corridor') mediaRow(zone, rng);
    const bank = zoneBank(zone.id);
    if (bank && zone.kind === 'apartment') {
      bankRows(zone, bank, rng);
      continue;
    }
    const { u0, u1, v0, v1 } = gridRange(zone);
    const P = zone.roadPitch;
    const Q = zone.roadPitchV;
    const walk = SIDEWALK[zone.kind] ?? 3;
    const bw = P - zone.roadWidth;
    const bd = Q - zone.roadWidth;
    for (let i = Math.floor(u0 / P); i < Math.ceil(u1 / P); i++) {
      for (let j = Math.floor(v0 / Q); j < Math.ceil(v1 / Q); j++) {
        const c = gridToWorld(zone, (i + 0.5) * P, (j + 0.5) * Q);
        if (zoneAt(c.x, c.z).id !== zone.id) continue;
        const block: Block = {
          id: blocks.length,
          zoneId: zone.id,
          district: zone.kind,
          x: c.x,
          z: c.z,
          w: bw,
          d: bd,
          rotY: zone.gridAngle,
          buildingIds: [],
        };
        const before = lots.length;
        // Megacore: the tower field took the big sites; the grid fills in with podium lots.
        const dense = zone.kind === 'megacore';
        const grid = lotGrid(dense ? 'coreDense' : zone.kind, bw - 2 * walk, bd - 2 * walk, rng);
        const cand = new Map<string, Obb>();
        for (const g of grid) {
          const off = toWorld(g.u, g.v, zone.gridAngle);
          const obb: Obb = {
            x: c.x + off.x,
            z: c.z + off.z,
            hw: g.w / 2,
            hd: g.d / 2,
            rotY: zone.gridAngle,
          };
          if (accept(obb, zone)) cand.set(`${g.i},${g.j}`, obb);
        }
        // Keep the largest rectangle of surviving lots whose bounding rectangle is itself clear,
        // so the block never spans a corridor or the river where lots were removed.
        for (const g of bestLotRect(grid, cand, (r) => clear(c, r, zone.gridAngle))) {
          const obb = cand.get(`${g.i},${g.j}`) as Obb;
          lotHash.insert(lots.length, obbBounds(obb));
          lots.push({ obb, zone, blockId: block.id });
        }
        if (lots.length > before) {
          // Shrink the block to the lots that survived (corridors / river may have removed some).
          fitBlockToLots(block, lots.slice(before));
          blocks.push(block);
          // Mid-block alley, only along the lots that survived and only between two rows.
          const fit = toLocal(block.x - c.x, block.z - c.z, zone.gridAngle);
          const alleyed = zone.kind === 'sangga' || zone.kind === 'nightlife';
          if (alleyed && Math.abs(fit.z) + SANGGA_ALLEY / 2 < block.d / 2) {
            const a = toWorld(fit.x - block.w / 2, 0, zone.gridAngle);
            const b = toWorld(fit.x + block.w / 2, 0, zone.gridAngle);
            alleys.push({
              a: { x: c.x + a.x, z: c.z + a.z },
              b: { x: c.x + b.x, z: c.z + b.z },
              zone,
            });
          }
        }
      }
    }
  }

  /**
   * Megacore towers: candidate sites every 10 m, nearest the peak first; each tier claims the
   * closest sites where a footprint of its size fits (zone, water, obstacles, ≥ 8 m from other
   * towers). Every tower is a one-lot block.
   */
  function towerField(zone: DistrictZone, plan: MegaPlan, rng: Rng): void {
    let x0 = Infinity;
    let x1 = -Infinity;
    let z0 = Infinity;
    let z1 = -Infinity;
    for (const p of zone.polygon) {
      x0 = Math.min(x0, p.x);
      x1 = Math.max(x1, p.x);
      z0 = Math.min(z0, p.z);
      z1 = Math.max(z1, p.z);
    }
    const sites: (Vec2 & { r: number })[] = [];
    for (let x = x0; x <= x1; x += 10) {
      for (let z = z0; z <= z1; z += 10) {
        if (zoneAt(x, z).id !== zone.id) continue;
        sites.push({ x, z, r: Math.hypot(x - plan.peak.x, z - plan.peak.z) + rng.range(0, 6) });
      }
    }
    sites.sort((a, b) => a.r - b.r);
    const placed: Obb[] = [];
    // A site whose centre is under a placed tower can never host another; a site that rejected a
    // footprint (accept) rejects any footprint containing it (same centre and rotation, both half
    // extents at least as large), so those are skipped without testing.
    const dead = new Uint8Array(sites.length);
    const failW = new Float64Array(sites.length).fill(Infinity);
    const failD = new Float64Array(sites.length).fill(Infinity);
    let apex: Obb | undefined; // 놓인 랜드마크(tier 0). 못 놓이면 주변을 비우지 않는다
    plan.tiers.forEach((tier, t) => {
      const hs = Array.from({ length: tier.count }, () => rng.range(tier.h[0], tier.h[1])).sort(
        (a, b) => b - a,
      );
      // Each height takes the nearest site where its footprint fits; a height that fits nowhere
      // is skipped so the smaller ones after it still get their chance.
      for (const h of hs) {
        // The draft insets the lot by 4 % and the depth may be 15 % short: size for that.
        const side = Math.max(rng.range(tier.size[0], tier.size[1]), h / (MAX_SLENDER * 0.8));
        const depth = side * (t === 0 ? rng.range(0.95, 1) : rng.range(0.85, 1));
        for (let si = 0; si < sites.length; si++) {
          if (dead[si]) continue;
          if (side / 2 >= (failW[si] as number) && depth / 2 >= (failD[si] as number)) continue;
          const site = sites[si] as Vec2;
          const o: Obb = {
            x: site.x,
            z: site.z,
            hw: side / 2,
            hd: depth / 2,
            rotY: zone.gridAngle,
          };
          if (placed.some((q) => obbOverlap(q, o, TOWER_GAP))) continue;
          if (t > 0 && apex && crowdsLandmark(plan, apex, o.x, o.z, h)) continue;
          if (h > TALL_H && obbCorners(o).some((c) => terrainHeight(c.x, c.z) > TALL_GROUND))
            continue;
          if (!accept(o, zone)) {
            failW[si] = o.hw;
            failD[si] = o.hd;
            continue;
          }
          placed.push(o);
          if (t === 0) apex ??= o;
          sites.forEach((q, qi) => {
            const l = toLocal(q.x - o.x, q.z - o.z, o.rotY);
            if (Math.abs(l.x) < o.hw && Math.abs(l.z) < o.hd) dead[qi] = 1;
          });
          const blockId = blocks.length;
          blocks.push({
            id: blockId,
            zoneId: zone.id,
            district: zone.kind,
            x: o.x,
            z: o.z,
            w: o.hw * 2,
            d: o.hd * 2,
            rotY: o.rotY,
            buildingIds: [],
          });
          lotHash.insert(lots.length, obbBounds(o));
          lots.push({ obb: o, zone, blockId, tower: { h, tier: t } });
          break;
        }
      }
    });
  }

  /**
   * Riverside apartment walls (SEOUL.md 4.2): slab rows parallel to the bank at true bank
   * distances, from just outside the riverside band inland. Rows are ROW_PITCH apart, so a slab
   * may be as tall as the clear gap / 0.8 (ART_DIRECTION 4.2). Every slab is a one-lot block.
   */
  function bankRows(
    zone: DistrictZone,
    bank: { x0: number; x1: number; o0: number; o1: number },
    rng: Rng,
  ): void {
    const side = zoneSide(zone.id) === 'north' ? -1 : 1;
    const first = Math.max(bank.o0, RIVER.bandWidth) + 4 + SLAB_DEPTH / 2;
    let run = 0;
    let seq: number;
    for (let o = first; o + SLAB_DEPTH / 2 <= bank.o1; o += ROW_PITCH) {
      run++;
      seq = 0;
      // Seed on the row as close to the middle of the strip (world x) as the normal offsets
      // reach (they bunch up or spread out on bends), then trace both ways.
      const mid = (bank.x0 + bank.x1) / 2;
      let seed: Vec2 | null = null;
      for (let x = bank.x0; x <= bank.x1; x += 10) {
        const p = bankPoint(x, side, o);
        if (p.x < bank.x0 || p.x > bank.x1) continue;
        if (!seed || Math.abs(p.x - mid) < Math.abs(seed.x - mid)) seed = p;
      }
      if (!seed) continue;
      const row = bankContour(seed, o, bank.x0, bank.x1);
      // Place slabs by arc length along the row: slab, gap, slab, …
      let s0 = rng.range(0, SLAB_GAP);
      const arc = [0];
      for (let i = 1; i < row.length; i++) {
        const a = row[i - 1] as Vec2;
        const b = row[i] as Vec2;
        arc.push((arc[i - 1] as number) + Math.hypot(b.x - a.x, b.z - a.z));
      }
      const at = (sx: number): Vec2 => {
        let i = 1;
        while (i < row.length - 1 && (arc[i] as number) < sx) i++;
        const a = row[i - 1] as Vec2;
        const b = row[i] as Vec2;
        const t = clamp(
          (sx - (arc[i - 1] as number)) / ((arc[i] as number) - (arc[i - 1] as number) || 1),
          0,
          1,
        );
        return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t };
      };
      const total = arc[arc.length - 1] as number;
      while (s0 < total) {
        const want = rng.range(45, 70);
        if (s0 + want > total) break;
        const a = at(s0);
        const b = at(s0 + want);
        s0 += want + SLAB_GAP;
        const c = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
        const len = Math.hypot(b.x - a.x, b.z - a.z);
        const rotY = Math.atan2(-(b.z - a.z), b.x - a.x);
        const obb: Obb = { x: c.x, z: c.z, hw: len / 2, hd: SLAB_DEPTH / 2, rotY };
        if (!accept(obb, zone)) {
          run++;
          continue;
        }
        const blockId = blocks.length;
        blocks.push({
          id: blockId,
          zoneId: zone.id,
          district: zone.kind,
          x: obb.x,
          z: obb.z,
          w: obb.hw * 2,
          d: obb.hd * 2,
          rotY,
          buildingIds: [],
        });
        lotHash.insert(lots.length, obbBounds(obb));
        lots.push({
          obb,
          zone,
          blockId,
          rowGap: ROW_PITCH - SLAB_DEPTH,
          aptRun: run,
          aptSeq: seq++,
        });
      }
    }
  }

  /**
   * Landmark buildings (landmarks.ts) at the sites chosen before the streets (landmarkSites),
   * before any zone fills in. One-lot blocks.
   */
  function placeLandmarks(): void {
    for (const def of LANDMARK_DEFS) {
      const obb = sites.get(def.id);
      if (!def.fallback || !obb) continue;
      const zone = zoneAt(obb.x, obb.z);
      if (!accept(obb, zone, obb))
        throw new Error(`landmark ${def.id}: site rejected by the lot pass`);
      const blockId = blocks.length;
      blocks.push({
        id: blockId,
        zoneId: zone.id,
        district: zone.kind,
        x: obb.x,
        z: obb.z,
        w: def.w,
        d: def.d,
        rotY: def.rotY,
        buildingIds: [],
      });
      lotHash.insert(lots.length, obbBounds(obb));
      lots.push({ obb, zone, blockId, landmark: def });
    }
  }

  /** 경복궁's buildings at their places in the plan (palace.ts); each is a one-lot block. */
  function palaceHalls(zone: DistrictZone): void {
    for (const b of PALACE_BUILDINGS) {
      const c = palaceCenter(b);
      const obb: Obb = { x: c.x, z: c.z, hw: b.w / 2, hd: b.d / 2, rotY: 0 };
      if (!accept(obb, zone)) continue;
      const blockId = blocks.length;
      blocks.push({
        id: blockId,
        zoneId: zone.id,
        district: zone.kind,
        x: obb.x,
        z: obb.z,
        w: b.w,
        d: b.d,
        rotY: 0,
        buildingIds: [],
      });
      lotHash.insert(lots.length, obbBounds(obb));
      lots.push({ obb, zone, blockId, tower: { h: b.h, tier: 0 }, palace: b });
    }
  }

  /**
   * 테헤란로's screen canyon (SEOUL.md 4.3): media slabs on both sides of the avenue, long side
   * along it, alternating sides west to east. Placed before the grid lots, which fill around them.
   */
  function mediaRow(zone: DistrictZone, rng: Rng): void {
    const [ta, tb] = TEHERAN;
    const len = Math.hypot(tb.x - ta.x, tb.z - ta.z);
    const ux = (tb.x - ta.x) / len;
    const uz = (tb.z - ta.z) / len;
    const rotY = Math.atan2(-uz, ux);
    const depth = 24;
    // Road half width (25 m) + sidewalk + half the slab depth.
    const off = 25 + 6 + depth / 2;
    let prefer = 1;
    let placed = 0;
    // Along-avenue end of the last slab on each side; a new slab starts 12 m past it.
    const lastEnd = { [-1]: -Infinity, [1]: -Infinity } as Record<number, number>;
    for (let s0 = 30; s0 < len - 30 && placed < MEDIA_SLABS; s0 += 8) {
      const w = rng.range(MEDIA_MIN_FACE + 2, 56);
      // Prefer the other side from the last slab (screens face each other across the avenue);
      // fall back to the same side when that one is blocked here.
      let obb: Obb | null = null;
      let side = prefer;
      for (const sd of [prefer, -prefer]) {
        if (s0 - w / 2 < (lastEnd[sd] as number) + 12) continue;
        const c = { x: ta.x + ux * s0 - uz * off * sd, z: ta.z + uz * s0 + ux * off * sd };
        const o: Obb = { x: c.x, z: c.z, hw: w / 2, hd: depth / 2, rotY };
        if (accept(o, zone)) {
          obb = o;
          side = sd;
          break;
        }
      }
      if (!obb) continue;
      const blockId = blocks.length;
      blocks.push({
        id: blockId,
        zoneId: zone.id,
        district: zone.kind,
        x: obb.x,
        z: obb.z,
        w,
        d: depth,
        rotY,
        buildingIds: [],
      });
      lotHash.insert(lots.length, obbBounds(obb));
      lots.push({ obb, zone, blockId, media: true });
      placed++;
      lastEnd[side] = s0 + w / 2;
      prefer = -side;
    }
  }

  // Riverside pavilions (매점, 펌프장): a thin row between the embankment and the highway corridor.
  const rng = zoneRng(seed, 'lots:riverside');
  const riverside = zoneById('riverside');
  for (const side of [-1, 1] as const) {
    for (let x = -HALF_X + 50; x <= HALF_X - 50; x += 90) {
      if (!rng.chance(0.55)) continue;
      const f = riverFrame(x);
      // Just outside the embankment, inside the band and short of the riverside highways.
      const p = bankPoint(x, side, 9.5);
      if (onBridge(bridges, p, 30)) continue;
      const rotY = Math.atan2(-f.along.z, f.along.x);
      const obb: Obb = { x: p.x, z: p.z, hw: rng.range(3, 6), hd: rng.range(2, 3.5), rotY };
      if (!accept(obb, riverside)) continue;
      // Each pavilion is its own one-lot block.
      const blockId = blocks.length;
      blocks.push({
        id: blockId,
        zoneId: riverside.id,
        district: 'riverside',
        x: obb.x,
        z: obb.z,
        w: obb.hw * 2,
        d: obb.hd * 2,
        rotY,
        buildingIds: [],
      });
      lotHash.insert(lots.length, obbBounds(obb));
      lots.push({ obb, zone: riverside, blockId });
    }
  }
  return { lots, blocks, alleys };
}

/**
 * Points every 4 m along the line `o` m beyond the bank, west to east, covering world x in
 * [x0, x1]. Steps follow the level set of riverSignedDistance (along the tangent, then a Newton
 * nudge back onto it), so the row stays even on the inside of a bend where normal offsets bunch
 * up. It is traced both ways from a seed in the middle of the range.
 */
function bankContour(seed: Vec2, o: number, x0: number, x1: number): Vec2[] {
  const f = (x: number, z: number): number => riverSignedDistance(x, z);
  const trace = (east: boolean): Vec2[] => {
    const out: Vec2[] = [];
    let p = seed;
    let dir: Vec2 | null = null;
    for (let k = 0; k < 1500; k++) {
      const gx = (f(p.x + 1, p.z) - f(p.x - 1, p.z)) / 2;
      const gz = (f(p.x, p.z + 1) - f(p.x, p.z - 1)) / 2;
      const gl = Math.hypot(gx, gz) || 1;
      let t = { x: -gz / gl, z: gx / gl };
      const flip = dir ? t.x * dir.x + t.z * dir.z < 0 : east ? t.x < 0 : t.x > 0;
      if (flip) t = { x: -t.x, z: -t.z };
      dir = t;
      const q = { x: p.x + t.x * 4, z: p.z + t.z * 4 };
      const err = o - f(q.x, q.z);
      p = { x: q.x + (gx / gl) * err, z: q.z + (gz / gl) * err };
      if (p.x < x0 || p.x > x1) break;
      out.push(p);
    }
    return out;
  };
  return [...trace(false).reverse(), seed, ...trace(true)];
}

/** Media slabs down 테헤란로, and their shortest screen (long side) in m. */
export const MEDIA_SLABS = 8;
const MEDIA_MIN_FACE = 40;

/** Apartment slab depth, gap between slabs in a row, and distance between rows (m). */
const SLAB_DEPTH = 14;
const SLAB_GAP = 16;
const ROW_PITCH = 72;
