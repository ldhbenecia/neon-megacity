import type { Rng } from '../../core/random';
import { CORPS, weighted } from '../archetypes';
import { TEHERAN } from '../districts';
import { MEGA_MIN_H } from '../constants';
import { clamp, pointSegmentDistance } from '../math';
import { TALL_GROUND, TALL_H, terrainHeight } from '../river';
import type { Archetype, DistrictZone, Landmark, LandmarkId } from '../types';
import { MAX_SLENDER, MEGA } from './megaPlan';
import type { Lot } from './lotBook';

/** Hillside lot occupancy: low slope + ridge floor (see draftsFor). */
const HILL_OCCUPANCY_LOW = 0.8;
const HILL_OCCUPANCY_TOP = 0.05;

export interface Draft {
  lot: Lot;
  archetype: Archetype;
  w: number;
  d: number;
  h: number;
  /** Local offset of the footprint center inside the lot. */
  ox: number;
  oz: number;
  /** Extra rotation (sangga / hillside jitter). */
  jitter: number;
  /** Set only on megatowers. */
  corp?: string;
  landmark?: Landmark['id'];
}

/** Archetype of each landmark tower. */
const LANDMARK_ARCHETYPE: Partial<Record<LandmarkId, Archetype>> = {
  'yongsan-apex': 'setbackTower',
  'jamsil-blade': 'taperTower',
  'yeouido-gold': 'setbackTower',
  'namsan-mast': 'cylinderTower',
  palace: 'palaceHall',
};

/** Height limit from MAX_SLENDER (with 2 % headroom) for a w × d footprint. */
export function slenderCap(w: number, d: number): number {
  return MAX_SLENDER * 0.98 * Math.sqrt(w * d);
}

/** Lots this close to 테헤란로's centerline (m) front the avenue. */
const AVENUE_REACH = 110;
/** Hillside occupancy reaches its ridge floor at this terrain height (m). */
const HILL_TOP = 120;

const HIGHRISE_MIX: readonly (readonly [Archetype, number])[] = [
  ['setbackTower', 30],
  ['officeSlab', 20],
  ['bracedTower', 15],
  ['cantileverTower', 10],
  ['cylinderTower', 15],
  ['taperTower', 10],
];

/** Low and mid-rise blocks between the megacore towers. */
const PODIUM_MIX: readonly (readonly [Archetype, number])[] = [
  ['officeSlab', 40],
  ['setbackTower', 25],
  ['bracedTower', 15],
  ['cantileverTower', 10],
  ['twinTower', 5],
  ['cylinderTower', 5],
];

const MEGA_BAG: Archetype[] = [
  'setbackTower',
  'setbackTower',
  'setbackTower',
  'cylinderTower',
  'cylinderTower',
  'cylinderTower',
  'bracedTower',
  'bracedTower',
  'cantileverTower',
  'taperTower',
];

function shuffle<T>(rng: Rng, arr: T[]): T[] {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(rng.next() * (i + 1));
    const t = arr[i] as T;
    arr[i] = arr[j] as T;
    arr[j] = t;
  }
  return arr;
}

/** Footprint for an archetype inside a lot of size lw × ld. */
function footprint(rng: Rng, a: Archetype, lw: number, ld: number): { w: number; d: number } {
  const f = rng.range(0.78, 0.92);
  switch (a) {
    case 'cylinderTower': {
      const dia = Math.min(lw, ld) * f;
      return { w: dia, d: dia };
    }
    case 'officeSlab': {
      const ratio = rng.range(2, 3);
      if (lw >= ld) {
        const w = lw * f;
        return { w, d: Math.min(w / ratio, ld * f) };
      }
      const d = ld * f;
      return { w: Math.min(d / ratio, lw * f), d };
    }
    case 'sangga':
      return { w: clamp(lw * 0.92, 8, 25), d: clamp(ld * 0.92, 8, 25) };
    case 'hillHouse': {
      const s = rng.range(6, 10);
      // 6–10 m houses; lots are ~11 m, so neighbours keep a 2–3 m+ alley between them.
      return { w: Math.min(s * rng.range(0.9, 1.1), lw * 0.8), d: Math.min(s, ld * 0.8) };
    }
    case 'warehouse':
      return { w: lw * rng.range(0.6, 0.9), d: ld * rng.range(0.6, 0.9) };
    case 'apartmentSlab':
      return { w: Math.min(rng.range(55, 90), lw * 0.95), d: rng.range(12, 14) };
    case 'pavilion':
      return { w: lw, d: ld };
    case 'hanokRow':
      return { w: lw * 0.9, d: clamp(ld * 0.55, 6, 14) };
    case 'palaceHall':
      return { w: lw * rng.range(0.4, 0.6), d: ld * rng.range(0.3, 0.45) };
    case 'brickWarehouse':
      return { w: lw * rng.range(0.7, 0.92), d: ld * rng.range(0.7, 0.92) };
    case 'showroomBox':
      return { w: lw * rng.range(0.6, 0.85), d: ld * rng.range(0.6, 0.85) };
    default:
      return { w: lw * f, d: ld * f };
  }
}

/** Gap kept between a footprint and its lot edge (m). */
const LOT_MARGIN = 0.05;

/**
 * Scale (≤ 1) that makes a w × d rectangle rotated by `rot` and offset by (ox, oz) fit inside
 * a lw × ld lot with LOT_MARGIN on every side.
 */
export function fitScale(
  w: number,
  d: number,
  rot: number,
  ox: number,
  oz: number,
  lw: number,
  ld: number,
): number {
  const c = Math.abs(Math.cos(rot));
  const sn = Math.abs(Math.sin(rot));
  const ex = w * c + d * sn;
  const ez = w * sn + d * c;
  const ax = lw - 2 * Math.abs(ox) - 2 * LOT_MARGIN;
  const az = ld - 2 * Math.abs(oz) - 2 * LOT_MARGIN;
  return Math.max(0, Math.min(1, ax / ex, az / ez));
}

export function draftsFor(zone: DistrictZone, zoneLots: Lot[], rng: Rng): Draft[] {
  const drafts: Draft[] = [];
  // Landmarks keep their own footprint and height whatever the zone builds around them.
  for (const lot of zoneLots) {
    const def = lot.landmark;
    if (!def?.fallback) continue;
    drafts.push({
      lot,
      archetype: def.fallback,
      w: def.w * 0.98,
      d: def.d * 0.98,
      h: def.h,
      ox: 0,
      oz: 0,
      jitter: 0,
      landmark: def.id,
    });
  }
  const lots = zoneLots.filter((l) => !l.landmark);
  const H = zone.heights;
  const jitterable =
    zone.kind === 'sangga' ||
    zone.kind === 'hillside' ||
    zone.kind === 'nightlife' ||
    zone.kind === 'oldtown';
  const make = (lot: Lot, archetype: Archetype, h: number, extra: Partial<Draft> = {}): Draft => {
    const lw = lot.obb.hw * 2;
    const ld = lot.obb.hd * 2;
    let { w, d } = footprint(rng, archetype, lw, ld);
    const ox = jitterable ? rng.range(-1, 1) * Math.max(0, (lw - w) / 2 - 1) * 0.6 : 0;
    const oz = jitterable ? rng.range(-1, 1) * Math.max(0, (ld - d) / 2 - 1) * 0.6 : 0;
    const jitter = jitterable ? rng.range(-4, 4) * (Math.PI / 180) : 0;
    // Shrink so the rotated, offset footprint stays strictly inside its lot.
    const s = fitScale(w, d, jitter, ox, oz, lw, ld);
    w *= s;
    d *= s;
    let hh = extra.corp ? h : Math.min(h, slenderCap(w, d));
    // Tall buildings stand only on low ground (manager rule).
    if (hh > TALL_H && terrainHeight(lot.obb.x, lot.obb.z) > TALL_GROUND) hh = TALL_H;
    return { lot, archetype, w, d, h: hh, ox, oz, jitter, ...extra };
  };

  const drafter = DRAFTERS[zone.kind];
  if (!drafter) throw new Error(`layout generator does not support zone kind ${zone.kind}`);
  drafter({ zone, lots, rng, H, drafts, make });

  return drafts;
}

function sanggaHeight(rng: Rng): number {
  return 4.2 + 3.3 * (rng.int(4, 9) - 1);
}

interface DraftCtx {
  zone: DistrictZone;
  lots: Lot[];
  rng: Rng;
  H: DistrictZone['heights'];
  drafts: Draft[];
  make: (lot: Lot, archetype: Archetype, h: number, extra?: Partial<Draft>) => Draft;
}

function megacoreDrafts({ zone, lots, rng, drafts, make }: DraftCtx): void {
  const plan = MEGA[zone.id];
  const peak = plan?.peak ?? zone.origin;
  const bag = shuffle(rng, [...MEGA_BAG]);
  let corp = 0;
  for (const lot of lots) {
    const tw = lot.tower;
    if (!tw) continue;
    const mega = tw.h >= MEGA_MIN_H;
    const a: Archetype =
      tw.tier === 0 && plan
        ? (LANDMARK_ARCHETYPE[plan.landmark] ?? 'setbackTower')
        : mega
          ? (bag[corp % bag.length] as Archetype)
          : tw.h < 120
            ? weighted<Archetype>(rng, PODIUM_MIX)
            : weighted<Archetype>(rng, HIGHRISE_MIX);
    const extra: Partial<Draft> = {};
    if (mega) extra.corp = CORPS[corp++ % CORPS.length];
    if (tw.tier === 0 && plan) extra.landmark = plan.landmark;
    // Tower lots are sized for their tower: the footprint fills the lot.
    const w = lot.obb.hw * 2 * 0.96;
    const d = lot.obb.hd * 2 * 0.96;
    drafts.push({ lot, archetype: a, w, d, h: tw.h, ox: 0, oz: 0, jitter: 0, ...extra });
  }
  for (const lot of lots) {
    if (lot.tower) continue;
    // Plazas and sunken squares between the towers.
    if (rng.chance(0.3)) continue;
    const a = weighted<Archetype>(rng, PODIUM_MIX);
    // Podium and mid-rise blocks, lower away from the peak.
    const dist = Math.hypot(lot.obb.x - peak.x, lot.obb.z - peak.z);
    const fall = 1 - 0.5 * clamp(dist / 700, 0, 1);
    drafts.push(make(lot, a, rng.range(40, 110) * fall));
  }
}

function corridorDrafts({ lots, rng, H, drafts, make }: DraftCtx): void {
  const [ta, tb] = TEHERAN;
  const onAvenue = (l: Lot): boolean => pointSegmentDistance(l.obb, ta, tb) < AVENUE_REACH;
  for (const lot of lots) {
    if (lot.media) {
      // The lot is the slab: keep its full length so the screen spans it.
      const h = Math.min(rng.range(120, H.tallMax), slenderCap(lot.obb.hw * 2, lot.obb.hd * 2));
      drafts.push({
        lot,
        archetype: 'mediaSlab',
        w: lot.obb.hw * 1.96,
        d: lot.obb.hd * 1.96,
        h,
        ox: 0,
        oz: 0,
        jitter: 0,
      });
      continue;
    }
    if (rng.chance(0.06)) continue;
    if (onAvenue(lot)) {
      const a = weighted<Archetype>(rng, [
        ['officeSlab', 40],
        ['setbackTower', 30],
        ['bracedTower', 15],
        ['cantileverTower', 15],
      ]);
      drafts.push(make(lot, a, rng.range(120, H.tallMax)));
    } else {
      const a = weighted<Archetype>(rng, [
        ['sangga', 70],
        ['officeSlab', 30],
      ]);
      drafts.push(make(lot, a, a === 'sangga' ? sanggaHeight(rng) : rng.range(H.min, H.max)));
    }
  }
}

function oldtownDrafts({ lots, rng, H, drafts, make }: DraftCtx): void {
  const tallBlocks = new Set<number>();
  for (const lot of lots) {
    if (rng.chance(0.1)) continue;
    const a = weighted<Archetype>(rng, [
      ['lowOffice', 50],
      ['sangga', 30],
      ['hanokRow', 20],
    ]);
    let h =
      a === 'hanokRow'
        ? rng.range(4, 8)
        : a === 'sangga'
          ? Math.min(H.max, sanggaHeight(rng))
          : rng.range(18, H.max);
    // At most one old 40–70 m office per block.
    if (a === 'lowOffice' && !tallBlocks.has(lot.blockId) && rng.chance(H.tallShare)) {
      tallBlocks.add(lot.blockId);
      h = rng.range(40, H.tallMax);
    }
    drafts.push(make(lot, a, h));
  }
}

function palaceDrafts({ lots, H, drafts }: DraftCtx): void {
  for (const lot of lots) {
    // Hall lots are sized for their hall.
    const w = lot.obb.hw * 2 * 0.98;
    const d = lot.obb.hd * 2 * 0.98;
    const h = lot.tower?.h ?? H.min;
    drafts.push({ lot, archetype: 'palaceHall', w, d, h, ox: 0, oz: 0, jitter: 0 });
  }
}

function brickDrafts({ lots, rng, H, drafts, make }: DraftCtx): void {
  for (const lot of lots) {
    if (rng.chance(0.1)) continue;
    const a = weighted<Archetype>(rng, [
      ['brickWarehouse', 70],
      ['sangga', 15],
      ['officeSlab', 15],
    ]);
    const h =
      a === 'brickWarehouse'
        ? rng.range(H.min, H.max)
        : a === 'sangga'
          ? Math.min(H.max, sanggaHeight(rng))
          : rng.range(40, H.tallMax);
    drafts.push(make(lot, a, h));
  }
}

function showroomDrafts({ lots, rng, H, drafts, make }: DraftCtx): void {
  for (const lot of lots) {
    if (rng.chance(0.1)) continue;
    const a = weighted<Archetype>(rng, [
      ['showroomBox', 50],
      ['officeSlab', 30],
      ['setbackTower', 20],
    ]);
    drafts.push(
      make(lot, a, a === 'showroomBox' ? rng.range(H.min, H.max) : rng.range(30, H.tallMax)),
    );
  }
}

function midtownDrafts({ lots, rng, H, drafts, make }: DraftCtx): void {
  for (const lot of lots) {
    if (rng.chance(0.08)) continue;
    const a = weighted<Archetype>(rng, [
      ['officeSlab', 50],
      ['setbackTower', 30],
      ['bracedTower', 10],
      ['sangga', 10],
    ]);
    let h = a === 'sangga' ? sanggaHeight(rng) : rng.range(H.min, H.max);
    if (a !== 'sangga' && rng.chance(H.tallShare)) h = Math.min(h * 1.5, H.tallMax);
    drafts.push(make(lot, a, h));
  }
}

function sanggaDrafts({ zone, lots, rng, H, drafts, make }: DraftCtx): void {
  for (const lot of lots) {
    if (rng.chance(zone.kind === 'nightlife' ? 0.05 : 0.15)) continue;
    const a = weighted<Archetype>(rng, [
      ['sangga', 85],
      ['officeSlab', 10],
      ['cylinderTower', 5],
    ]);
    const h =
      a === 'officeSlab'
        ? rng.range(Math.max(40, H.max), H.tallMax)
        : a === 'cylinderTower'
          ? rng.range(15, 30)
          : Math.min(H.max, sanggaHeight(rng));
    drafts.push(make(lot, a, h));
  }
}

function apartmentDrafts({ lots, rng, H, drafts, make }: DraftCtx): void {
  const fMin = Math.ceil(H.min / 2.8);
  const fMax = Math.floor(H.max / 2.8);
  for (const lot of lots) {
    if (rng.chance(0.1)) {
      drafts.push(make(lot, 'sangga', 4.2 + 3.3 * rng.int(1, 2)));
      continue;
    }
    // Taller zones get taller slabs (SEOUL.md 4.2), but rows stay ≥ 0.8 × height apart:
    // the lot depth minus the slab depth (≈ 13 m) is the gap to the next row.
    const gap = lot.rowGap ?? lot.obb.hd * 2 - 13;
    const fGap = Math.floor(gap / 0.8 / 2.8);
    const fTop = Math.min(Math.floor(H.tallMax / 2.8), fGap);
    const want = rng.chance(H.tallShare)
      ? Math.round(rng.int(fMin, fMax) * 1.2)
      : rng.int(fMin, fMax);
    // Too shallow for a 5-storey slab at 0.8 × height: a low shopping block instead.
    if (fTop < 5) {
      drafts.push(make(lot, 'sangga', 4.2 + 3.3 * rng.int(1, 2)));
      continue;
    }
    const floors = Math.min(fTop, want);
    drafts.push(make(lot, 'apartmentSlab', floors * 2.8));
  }
}

function campusDrafts({ lots, rng, H, drafts, make }: DraftCtx): void {
  // Low teaching blocks with lawns between them: about a third of the lots stay open.
  for (const lot of lots) {
    if (rng.chance(0.3)) continue;
    drafts.push(
      make(
        lot,
        'lowOffice',
        rng.chance(H.tallShare) ? rng.range(H.max, H.tallMax) : rng.range(H.min, H.max),
      ),
    );
  }
}

function industrialDrafts({ lots, rng, drafts, make }: DraftCtx): void {
  for (const lot of lots) {
    if (rng.chance(0.1)) continue;
    drafts.push(make(lot, 'warehouse', rng.range(10, 30)));
  }
}

function hillsideDrafts({ lots, rng, drafts, make }: DraftCtx): void {
  for (const lot of lots) {
    // Packed at the foot of the slope (~85 % of lots built), thinning toward the ridge.
    const up = clamp(terrainHeight(lot.obb.x, lot.obb.z) / HILL_TOP, 0, 1);
    if (!rng.chance(HILL_OCCUPANCY_LOW * Math.pow(1 - up, 2.2) + HILL_OCCUPANCY_TOP)) continue;
    drafts.push(make(lot, 'hillHouse', 2.7 * rng.int(2, 4)));
  }
}

function riversideDrafts({ lots, rng, drafts, make }: DraftCtx): void {
  for (const lot of lots) drafts.push(make(lot, 'pavilion', rng.range(3, 8)));
}

const DRAFTERS: Partial<Record<DistrictZone['kind'], (c: DraftCtx) => void>> = {
  megacore: megacoreDrafts,
  corridor: corridorDrafts,
  oldtown: oldtownDrafts,
  palace: palaceDrafts,
  brick: brickDrafts,
  showroom: showroomDrafts,
  midtown: midtownDrafts,
  sangga: sanggaDrafts,
  nightlife: sanggaDrafts,
  apartment: apartmentDrafts,
  campus: campusDrafts,
  industrial: industrialDrafts,
  hillside: hillsideDrafts,
  riverside: riversideDrafts,
  park: () => {},
};
