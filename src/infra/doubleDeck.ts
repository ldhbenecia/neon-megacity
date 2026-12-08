// A 2088 freight deck stacked on 강변북로: one straight stretch, clear of bridges and other
// roads, carried on portal frames over the existing deck. Pure: writes InfraParts.
import { CITY, type Bridge } from '../city/layout';
import { bridgeFrame, bridgePoint } from './bridgeFrame';
import type { InfraColors } from './colors';
import { deckRings, type DeckRing, type HwPath } from './highways';
import type { Frame, ProfileEdge, V3 } from './mesh';
import type { InfraParts } from './parts';
import { BARRIER, DECK_THICKNESS, barrierEdges, boxEdges, slabEdges, slabLoop } from './profile';

export const DOUBLE_DECK = {
  highway: 'hw-river-north',
  /** Upper deck surface above the lower one, its width and the stretch length (m). */
  rise: 9,
  width: 14,
  length: 360,
  /** Portal frame spacing along the deck (m). */
  bay: 30,
} as const;

const EDGE_PAD = 80;
const MAX_TURN = Math.cos((10 * Math.PI) / 180);
const MAX_DY = 1.5;

/** Horizontal distance from p to segment ab. */
function segDist(p: V3, a: V3, b: V3): number {
  const dx = b[0] - a[0];
  const dz = b[2] - a[2];
  const L2 = dx * dx + dz * dz;
  const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[2] - a[2]) * dz) / L2));
  return Math.hypot(p[0] - a[0] - dx * t, p[2] - a[2] - dz * t);
}

/**
 * Ring index range [i0, i1] of the stacked stretch: about DOUBLE_DECK.length long, nearly straight
 * and level, inside the map, with no bridge or other highway near it. Of the fitting stretches,
 * the one nearest the map center. Null when none fits.
 */
/** Rings where the stacked deck may stand (in map, no bridge or other highway close). */
function okRings(
  path: HwPath,
  rings: readonly DeckRing[],
  others: readonly HwPath[],
  bridges: readonly Bridge[],
): boolean[] {
  const hw = path.hw;
  return rings.map((r) => {
    const p = r.p;
    if (r.hidden || r.overlap) return false;
    if (Math.abs(p[0]) > CITY.halfX - EDGE_PAD || Math.abs(p[2]) > CITY.halfZ - EDGE_PAD)
      return false;
    for (const b of bridges) {
      const f = bridgeFrame(b);
      const a = bridgePoint(f, f.landA, 0, 0);
      const e = bridgePoint(f, f.landB, 0, 0);
      if (segDist(p, a, e) < b.width / 2 + hw.width / 2 + 40) return false;
    }
    for (const o of others) {
      if (o.hw.id === hw.id) continue;
      if (p[0] < o.minX - 60 || p[0] > o.maxX + 60 || p[2] < o.minZ - 60 || p[2] > o.maxZ + 60)
        continue;
      for (const q of o.pts) {
        if (Math.hypot(p[0] - q[0], p[2] - q[2]) < (hw.width + o.hw.width) / 2 + 20) return false;
      }
    }
    return true;
  });
}

export function doubleDeckOk(
  path: HwPath,
  rings: readonly DeckRing[],
  others: readonly HwPath[],
  bridges: readonly Bridge[],
): boolean[] {
  return okRings(path, rings, others, bridges);
}

export function doubleDeckRange(
  path: HwPath,
  rings: readonly DeckRing[],
  others: readonly HwPath[],
  bridges: readonly Bridge[],
): [number, number] | null {
  const ok = okRings(path, rings, others, bridges);
  let best: [number, number] | null = null;
  let bestD = Infinity;
  for (let i0 = 0; i0 < rings.length; i0++) {
    const r0 = rings[i0] as DeckRing;
    let i1 = i0;
    while (i1 + 1 < rings.length && (rings[i1] as DeckRing).s - r0.s < DOUBLE_DECK.length) i1++;
    if ((rings[i1] as DeckRing).s - r0.s < DOUBLE_DECK.length) break;
    let fits = true;
    const h0 = Math.hypot(r0.t[0], r0.t[2]);
    for (let i = i0; i <= i1 && fits; i++) {
      const r = rings[i] as DeckRing;
      const turn = (r.t[0] * r0.t[0] + r.t[2] * r0.t[2]) / (Math.hypot(r.t[0], r.t[2]) * h0);
      fits = (ok[i] as boolean) && turn > MAX_TURN && Math.abs(r.p[1] - r0.p[1]) < MAX_DY;
    }
    if (!fits) continue;
    const mid = rings[(i0 + i1) >> 1] as DeckRing;
    const d = Math.hypot(mid.p[0], mid.p[2]);
    if (d < bestD) {
      bestD = d;
      best = [i0, i1];
    }
  }
  return best;
}

const lift = (edges: readonly ProfileEdge[], dy: number): ProfileEdge[] =>
  edges.map((e) => ({
    ...e,
    a: [e.a[0], e.a[1] + dy] as const,
    b: [e.b[0], e.b[1] + dy] as const,
  }));

function at(f: Frame, l: number, y: number): V3 {
  return [
    f.p[0] + f.lat[0] * l + f.up[0] * y,
    f.p[1] + f.lat[1] * l + f.up[1] * y,
    f.p[2] + f.lat[2] * l + f.up[2] * y,
  ];
}

export function buildDoubleDeck(
  paths: readonly HwPath[],
  bridges: readonly Bridge[],
  parts: InfraParts,
  c: InfraColors,
): void {
  const path = paths.find((p) => p.hw.id === DOUBLE_DECK.highway);
  if (!path) return;
  const rings = deckRings(path, paths);
  const range = doubleDeckRange(path, rings, paths, bridges);
  if (!range) return;
  const win = rings.slice(range[0], range[1] + 1);
  const frames = win.map((r) => r.f);
  const { rise, width } = DOUBLE_DECK;
  const half = width / 2;
  parts.concrete.sweep(frames, lift(slabEdges(width, c), rise));
  const loop = slabLoop(width).map(([l, y]) => [l, y + rise] as const);
  parts.concrete.cap(frames[0] as Frame, loop, c.concrete, -1);
  parts.concrete.cap(frames[frames.length - 1] as Frame, loop, c.concrete, 1);
  for (const side of [-1, 1] as const) {
    parts.concrete.sweep(frames, lift(barrierEdges(side * half, side, c.concrete), rise));
    const l = side * (half + 0.03);
    parts.glow.sweep(frames, boxEdges(l - 0.03, l + 0.03, rise - 0.55, rise - 0.4, c.freightEdge));
  }
  // Portal frames standing on the lower deck's edges.
  const colL = path.hw.width / 2 - 0.5;
  const beamY = rise - DECK_THICKNESS - 0.6;
  const s0 = (win[0] as DeckRing).s;
  let next = s0 + DOUBLE_DECK.bay / 2;
  for (const r of win) {
    if (r.s < next) continue;
    next += DOUBLE_DECK.bay;
    for (const side of [-1, 1] as const) {
      parts.concrete.beam(
        at(r.f, side * colL, 0),
        at(r.f, side * colL, beamY),
        1.2,
        1.6,
        c.concrete,
        r.f.lat,
      );
    }
    parts.concrete.beam(
      at(r.f, -colL - 0.6, beamY),
      at(r.f, colL + 0.6, beamY),
      1.6,
      1.2,
      c.concrete,
      r.t,
    );
    parts.glow.beam(
      at(r.f, -colL, beamY - 0.62),
      at(r.f, colL, beamY - 0.62),
      0.08,
      0.06,
      c.freightEdge,
      r.t,
    );
  }
  // Freight lanes: dashes whose light runs along the deck.
  for (const l of [-half / 2, half / 2]) {
    for (let i = 0; i + 1 < win.length; i += 2) {
      const a = win[i] as DeckRing;
      const b = win[i + 1] as DeckRing;
      parts.glow.withPulse(1 + i * 0.35, () => {
        parts.glow.beam(
          at(a.f, l, rise + 0.04),
          at(b.f, l, rise + 0.04),
          0.25,
          0.04,
          c.freightLane,
          a.f.lat,
        );
      });
    }
  }
  // End gates: lit frames where the freight lifts take over.
  for (const r of [win[0], win[win.length - 1]] as DeckRing[]) {
    const top = rise + BARRIER.h + 3.2;
    for (const side of [-1, 1] as const) {
      parts.steel.beam(
        at(r.f, side * half, rise),
        at(r.f, side * half, top),
        0.5,
        0.5,
        c.steel,
        r.t,
      );
    }
    parts.steel.beam(at(r.f, -half, top), at(r.f, half, top), 0.5, 0.5, c.steel, r.t);
    parts.glow.beam(
      at(r.f, -half + 0.3, top - 0.35),
      at(r.f, half - 0.3, top - 0.35),
      0.1,
      0.12,
      c.freightEdge,
      r.t,
    );
  }
}
