// Elevated highway decks, ramps, barriers, sound walls, lane paint, median lamps and their
// static glow lines (ART_DIRECTION 2.5). Pure: reads the layout, writes InfraParts.
import type { CatmullRomCurve3 } from 'three';
import { CITY, highwayCurve, type Highway } from '../city/layout';
import { clamp } from '../city/math';
import { frameAt, norm, type Frame, type V3 } from './mesh';
import { BARRIER } from './profile';

/** Deck ring spacing along the curve (m). */
export const RING_STEP = 6;

/** At-grade road slab: surface y comes from the layout, slab goes this far down. */
export const AT_GRADE_THICKNESS = 0.6;

/** Two decks closer than this in height count as the same level (ramp junctions). */
export const SAME_LEVEL = 4;

/** Ramps sink this far below the parent deck where they overlap, to avoid z-fighting. */
const OVERLAP_SINK = 0.06;

export interface DeckRing {
  /** Deck surface point (y possibly sunk under a parent deck). */
  p: V3;
  t: V3;
  /** Sweep frame at (p, t), computed once and shared by every sweep over this ring. */
  f: Frame;
  /** Arc length from the curve start (m). */
  s: number;
  /** Ramp ring fully inside another deck: not drawn. */
  hidden: boolean;
  /** Ramp ring overlapping another deck: no paint, lamps. */
  overlap: boolean;
  /** Barrier / sound wall allowed on the left (l < 0) and right side. */
  barrierL: boolean;
  barrierR: boolean;
}

/** Path samples of a highway for nearest-point queries. */
export interface HwPath {
  hw: Highway;
  readonly curve: CatmullRomCurve3;
  readonly pts: readonly V3[];
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
  /**
   * Index range of `pts` that is drawn: the longest run inside the map edge pad (every sample of a
   * closed road). Decks, traffic curves and tunnel portals all end at it.
   */
  drawn: readonly [number, number];
}

const pathCache = new WeakMap<Highway, HwPath>();

/** Longest run of `pts` inside the map edge pad, as an inclusive index range ([0, -1] if none). */
function drawnRange(pts: readonly V3[]): [number, number] {
  let best: [number, number] = [0, -1];
  let start = -1;
  pts.forEach((p, i) => {
    if (!inMap(p)) {
      start = -1;
      return;
    }
    if (start < 0) start = i;
    if (i - start > best[1] - best[0]) best = [start, i];
  });
  return best;
}

/** Path samples of `hw` every `step` m. Shared per Highway object: do not mutate a highway after the first call. */
export function hwPath(hw: Highway, step = RING_STEP): HwPath {
  if (step !== RING_STEP) return makePath(hw, step);
  let path = pathCache.get(hw);
  if (!path) {
    path = makePath(hw, step);
    pathCache.set(hw, path);
  }
  return path;
}

function makePath(hw: Highway, step: number): HwPath {
  const curve = highwayCurve(hw);
  const n = Math.max(2, Math.ceil(curve.getLength() / step));
  const pts = curve.getSpacedPoints(n).map((v): V3 => [v.x, v.y, v.z]);
  let minX = Infinity;
  let maxX = -Infinity;
  let minZ = Infinity;
  let maxZ = -Infinity;
  for (const p of pts) {
    minX = Math.min(minX, p[0]);
    maxX = Math.max(maxX, p[0]);
    minZ = Math.min(minZ, p[2]);
    maxZ = Math.max(maxZ, p[2]);
  }
  const drawn: [number, number] = hw.closed ? [0, pts.length - 1] : drawnRange(pts);
  return { hw, curve, pts, minX, maxX, minZ, maxZ, drawn };
}

/** Horizontal distance from (x, z) to a highway centerline polyline, and the deck y there. */
export function nearestOnPath(path: HwPath, x: number, z: number): { d: number; y: number } {
  const pad = path.hw.width;
  if (x < path.minX - pad || x > path.maxX + pad || z < path.minZ - pad || z > path.maxZ + pad) {
    return { d: Infinity, y: 0 };
  }
  // Compare squared distances; one sqrt for the winner.
  let best2 = Infinity;
  let y = 0;
  const pts = path.pts;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i] as V3;
    const b = pts[i + 1] as V3;
    const abx = b[0] - a[0];
    const abz = b[2] - a[2];
    const l2 = abx * abx + abz * abz || 1;
    const t = clamp(((x - a[0]) * abx + (z - a[2]) * abz) / l2, 0, 1);
    const dx = x - (a[0] + abx * t);
    const dz = z - (a[2] + abz * t);
    const d2 = dx * dx + dz * dz;
    if (d2 < best2) {
      best2 = d2;
      y = a[1] + (b[1] - a[1]) * t;
    }
  }
  return { d: Math.sqrt(best2), y };
}

export const isRaised = (hw: Highway): boolean => hw.kind !== 'atGrade';

/** Decks are drawn this far past the map edge (m); beyond it there is no ground to stand on. */
const EDGE_PAD = 10;

const inMap = (p: V3): boolean =>
  Math.abs(p[0]) <= CITY.halfX + EDGE_PAD && Math.abs(p[2]) <= CITY.halfZ + EDGE_PAD;

const sameFlags = (a: DeckRing, b: DeckRing): boolean =>
  a.hidden === b.hidden &&
  a.overlap === b.overlap &&
  a.barrierL === b.barrierL &&
  a.barrierR === b.barrierR;

/** Skipped rings may sit this far off the chord between kept rings (m)... */
const SPARSE_TOL = 0.12;

/** ...and turn at most this much from the ring before them (cos of 1.5°). */
const SPARSE_COS = Math.cos((1.5 * Math.PI) / 180);

/**
 * ...and stay this close to it vertically: dashes are painted on the true curve PAINT_Y above it,
 * so a chord sagging above the curve by more would bury them in the slab.
 */
const SPARSE_TOL_Y = 0.01;

/** Longest run of skipped rings. */
const SPARSE_MAX = 6;

function straightBetween(rings: readonly DeckRing[], k: number, m: number): boolean {
  const a = (rings[k] as DeckRing).p;
  const b = (rings[m] as DeckRing).p;
  const ab: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const l2 = ab[0] * ab[0] + ab[1] * ab[1] + ab[2] * ab[2] || 1;
  const tk = (rings[k] as DeckRing).t;
  for (let i = k + 1; i <= m; i++) {
    const r = rings[i] as DeckRing;
    const t = r.t;
    if (t[0] * tk[0] + t[1] * tk[1] + t[2] * tk[2] < SPARSE_COS) return false;
    if (i === m) break;
    const ap: V3 = [r.p[0] - a[0], r.p[1] - a[1], r.p[2] - a[2]];
    const u = clamp((ap[0] * ab[0] + ap[1] * ab[1] + ap[2] * ab[2]) / l2, 0, 1);
    const dy = ap[1] - ab[1] * u;
    if (Math.abs(dy) > SPARSE_TOL_Y) return false;
    if (Math.hypot(ap[0] - ab[0] * u, dy, ap[2] - ab[2] * u) > SPARSE_TOL) return false;
  }
  return true;
}

/**
 * Rings for the long sweeps (slab, barriers, walls, solid paint): straight stretches keep one
 * ring every few, and every ring where a flag changes stays, so runs() splits the same way.
 */
export function sparseRings(rings: readonly DeckRing[]): DeckRing[] {
  if (rings.length <= 2) return rings.slice();
  const out = [rings[0] as DeckRing];
  let k = 0;
  for (let j = 1; j < rings.length - 1; j++) {
    const r = rings[j] as DeckRing;
    const next = rings[j + 1] as DeckRing;
    const keep =
      !sameFlags(r, rings[k] as DeckRing) ||
      !sameFlags(r, next) ||
      j + 1 - k > SPARSE_MAX ||
      !straightBetween(rings, k, j + 1);
    if (keep) {
      out.push(r);
      k = j;
    }
  }
  out.push(rings[rings.length - 1] as DeckRing);
  return out;
}

/**
 * Deck rings for one highway, with ramp junction handling against the other raised decks:
 * ramp rings fully inside a parent deck are hidden, overlapping rings sink just below the
 * parent surface, and barriers are cut wherever they would cross another deck at the same level.
 */
export function deckRings(path: HwPath, others: readonly HwPath[]): DeckRing[] {
  const { hw, curve } = path;
  const half = hw.width / 2;
  const n = path.pts.length - 1;
  const length = curve.getLength();
  const level = others.filter((o) => o.hw.id !== hw.id && isRaised(o.hw) && isRaised(hw));
  return path.pts.map((p0, i) => {
    const u = i / n;
    const tv = curve.getTangentAt(Math.min(1, u));
    const t: V3 = [tv.x, tv.y, tv.z];
    let p: V3 = p0;
    let hidden = false;
    let overlap = false;
    for (const o of level) {
      const q = nearestOnPath(o, p0[0], p0[2]);
      if (Math.abs(q.y - p0[1]) > SAME_LEVEL) continue;
      const oh = o.hw.width / 2;
      if (hw.kind === 'ramp' && q.d < oh + half) {
        overlap = true;
        if (q.d < oh - half) hidden = true;
        p = [p[0], Math.min(p[1], q.y - OVERLAP_SINK), p[2]];
      }
    }
    const f = frameAt(p, t);
    const side = (sgn: 1 | -1): boolean => {
      const l = sgn * (half - BARRIER.base / 2);
      const bx = p[0] + f.lat[0] * l;
      const bz = p[2] + f.lat[2] * l;
      for (const o of level) {
        const q = nearestOnPath(o, bx, bz);
        if (Math.abs(q.y - p[1]) > SAME_LEVEL) continue;
        if (q.d < o.hw.width / 2 + 0.2) return false;
      }
      return true;
    };
    return {
      p,
      t,
      f,
      s: u * length,
      hidden,
      overlap,
      barrierL: !hidden && side(-1),
      barrierR: !hidden && side(1),
    };
  });
}

/** Contiguous index runs where `keep(i)` holds (each run ≥ 2 rings). */
export function runs<T>(items: readonly T[], keep: (item: T, i: number) => boolean): T[][] {
  const out: T[][] = [];
  let cur: T[] = [];
  items.forEach((it, i) => {
    if (keep(it, i)) {
      cur.push(it);
    } else {
      if (cur.length >= 2) out.push(cur);
      cur = [];
    }
  });
  if (cur.length >= 2) out.push(cur);
  return out;
}

/** Every ring touched by the arc-length interval [s0, s1] (both neighbours of each end included). */
export function ringsCovering(
  rings: readonly DeckRing[],
  s0: number,
  s1: number,
  length: number,
): DeckRing[] {
  const n = rings.length - 1;
  const i0 = Math.max(0, Math.floor((s0 / length) * n));
  const i1 = Math.min(n, Math.ceil((s1 / length) * n));
  return rings.slice(i0, i1 + 1);
}

/** Traffic runs this far into a tunnel portal block (which hides it) before its curve ends (m). */
const PORTAL_TRAFFIC = 6;

/** A raised deck leaving the map over the north edge ends in a tunnel portal. */
export const portalEnd = (hw: Highway, outside: V3): boolean =>
  isRaised(hw) && outside[2] < -CITY.halfZ - EDGE_PAD;

/**
 * Control points of the drawn part of a highway, for InfraApi.curves (neon traffic): the longest
 * run of path samples inside the map edge pad, extended PORTAL_TRAFFIC m into a tunnel portal.
 */
export function visiblePoints(path: HwPath): V3[] {
  const { hw, pts } = path;
  if (hw.closed) return pts.slice();
  const [i0, i1] = path.drawn;
  if (i1 < i0) return [];
  const out = pts.slice(i0, i1 + 1);
  const extend = (inside: V3, outside: V3): V3 | null => {
    if (!portalEnd(hw, outside)) return null;
    const d = norm([outside[0] - inside[0], 0, outside[2] - inside[2]]);
    return [inside[0] + d[0] * PORTAL_TRAFFIC, inside[1], inside[2] + d[2] * PORTAL_TRAFFIC];
  };
  const before = pts[i0 - 1];
  const after = pts[i1 + 1];
  const head = before ? extend(pts[i0] as V3, before) : null;
  const tail = after ? extend(pts[i1] as V3, after) : null;
  return [...(head ? [head] : []), ...out, ...(tail ? [tail] : [])];
}
