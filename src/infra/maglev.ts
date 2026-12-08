// Maglev guideways on the rail bridges: a slim beam per track with lit rail lines, glass tube
// stretches over the water and a station per line. Pure: writes BridgeParts.
import { RIVER, type Bridge } from '../city/layout';
import {
  bridgePoint,
  islandRange,
  pierStations,
  type BridgeFrame,
  type BridgeParts,
} from './bridgeFrame';
import type { InfraColors } from './colors';
import type { Frame, ProfileEdge, V3 } from './mesh';
import { boxEdges } from './profile';

/** Guideway top above the deck surface: the rail top neon runs trains on (InfraApi.railTracks). */
export const GUIDE_TOP = 1.4;
const FLANGE = { half: 0.7, depth: 0.25 } as const;
const WEB = { half: 0.3, bottom: 0.55 } as const;
const PEDESTAL_BAY = 9;

/** Tube clear height above the guideway top (trains are 3.4 m tall) and segment rhythm (m). */
const TUBE_RISE = 3.7;
const TUBE_SEG = 42;
const TUBE_GAP = 18;
const TUBE_FACETS = 10;
const RING_BAY = 7;

export const STATION_LEN = 64;
const CANOPY_STRIP = 5;
const CANOPY_GAP = 0.9;
const CANOPY_RISE = 1.8;
const PLATFORM_TOP = GUIDE_TOP - 0.2;

/** Beam, pedestals and lit rail lines of one track along `frames` (deck surface frames). */
export function buildGuideway(
  f: BridgeFrame,
  parts: BridgeParts,
  c: InfraColors,
  frames: readonly Frame[],
  t: number,
  from: number,
  to: number,
  y: (s: number) => number,
): void {
  const top = GUIDE_TOP;
  parts.steel.sweep(
    frames,
    boxEdges(t - FLANGE.half, t + FLANGE.half, top - FLANGE.depth, top, c.guideway),
  );
  parts.steel.sweep(
    frames,
    boxEdges(t - WEB.half, t + WEB.half, WEB.bottom, top - FLANGE.depth, c.guideway),
  );
  for (const sgn of [-1, 1] as const) {
    const l = t + sgn * (FLANGE.half + 0.02);
    parts.glow.sweep(frames, boxEdges(l - 0.025, l + 0.025, top - 0.17, top - 0.06, c.guideLine));
  }
  for (let s = Math.ceil((from + 2) / PEDESTAL_BAY) * PEDESTAL_BAY; s < to - 2; s += PEDESTAL_BAY) {
    const yy = y(s);
    parts.steel.beam(
      bridgePoint(f, s, t, yy),
      bridgePoint(f, s, t, yy + WEB.bottom + 0.05),
      0.9,
      0.5,
      c.concrete,
      f.u,
    );
  }
}

/** Half-round arch over [l - half, l + half], from the deck surface to `rise`. */
function archPoints(l: number, half: number, rise: number): (readonly [number, number])[] {
  return Array.from({ length: TUBE_FACETS + 1 }, (_, k) => {
    const a = (Math.PI * k) / TUBE_FACETS;
    return [l + half * Math.cos(a), 0.2 + (rise - 0.2) * Math.sin(a)] as const;
  });
}

/** Lateral tube centers and half widths for the tracks of a deck. */
export function tubeLanes(
  tracks: readonly number[],
  shared: boolean,
): { l: number; half: number }[] {
  if (tracks.length === 0) return [];
  if (shared) {
    const lo = Math.min(...tracks);
    const hi = Math.max(...tracks);
    return [{ l: (lo + hi) / 2, half: (hi - lo) / 2 + 1.9 }];
  }
  return tracks.map((l) => ({ l, half: 2.4 }));
}

/** Shortest tube piece kept after cutting out an island or a station (m). */
const MIN_TUBE = 12;

/**
 * s ranges of tube segments over the water, clear of both abutments and of `keepOut` (the stop
 * island, a station): trains run open where they stop.
 */
export function tubeSegments(
  f: BridgeFrame,
  keepOut: readonly (readonly [number, number])[] = [],
): [number, number][] {
  const out: [number, number][] = [];
  const end = f.spanHalf - 14;
  const n = Math.max(0, Math.floor((2 * end + TUBE_GAP) / (TUBE_SEG + TUBE_GAP)));
  const used = n * TUBE_SEG + (n - 1) * TUBE_GAP;
  for (let i = 0; i < n; i++) {
    const a = -used / 2 + i * (TUBE_SEG + TUBE_GAP);
    let pieces: [number, number][] = [[a, a + TUBE_SEG]];
    for (const [k0, k1] of keepOut) {
      pieces = pieces.flatMap(([p0, p1]): [number, number][] => {
        if (k1 <= p0 || k0 >= p1) return [[p0, p1]];
        const left: [number, number][] = k0 > p0 ? [[p0, k0]] : [];
        const right: [number, number][] = k1 < p1 ? [[k1, p1]] : [];
        return [...left, ...right];
      });
    }
    out.push(...pieces.filter(([p0, p1]) => p1 - p0 >= MIN_TUBE));
  }
  return out;
}

/** Glass tube shells (own transparent mesh) with lit end rings and fine rings near the camera. */
export function buildTubes(
  f: BridgeFrame,
  parts: BridgeParts,
  c: InfraColors,
  lanes: readonly { l: number; half: number }[],
  segments: readonly (readonly [number, number])[],
  segFrames: (s0: number, s1: number) => Frame[],
  y: (s: number) => number,
): void {
  const rise = GUIDE_TOP + TUBE_RISE;
  for (const [s0, s1] of segments) {
    const frames = segFrames(s0, s1);
    for (const lane of lanes) {
      const pts = archPoints(lane.l, lane.half, rise);
      const shell: ProfileEdge[] = pts
        .slice(0, -1)
        .map((a, i) => ({ a, b: pts[i + 1] as readonly [number, number], color: c.tubeGlass }));
      parts.tube.sweep(frames, shell);
      const n = Math.floor((s1 - s0) / RING_BAY - 0.5);
      const rings = [s0, ...Array.from({ length: n }, (_, k) => s0 + (k + 1) * RING_BAY), s1];
      rings.forEach((at, i) => {
        const edge = i === 0 || i === rings.length - 1;
        const mesh = edge ? parts.glow : parts.detail.glow;
        const yy = y(at);
        for (let k = 0; k < pts.length - 1; k++) {
          const a = pts[k] as readonly [number, number];
          const b = pts[k + 1] as readonly [number, number];
          mesh.beam(
            bridgePoint(f, at, a[0], yy + a[1]),
            bridgePoint(f, at, b[0], yy + b[1]),
            0.12,
            0.12,
            edge ? c.tubeRing : c.tubeRingFine,
            f.u,
          );
        }
      });
    }
  }
}

export interface StationPlan {
  /** Station center along the bridge. */
  s: number;
  platforms: { l: number; half: number }[];
  /** Canopy height above the deck and lateral half width; none under an upper deck. */
  canopy?: { y: number; half: number };
  /** Lift cores (lateral positions) from the water up to the platform level or the canopy. */
  cores: number[];
  /** Core top above the platform deck when something (an upper deck) is overhead. */
  coreTop?: number;
  /** Core footprint (m); smaller between tracks. */
  coreSize?: number;
  /** Core position along the bridge; defaults to the platform end. Mid span keeps it off piers. */
  coreS?: number;
}

/**
 * Where a line's station goes: on the stop island when the bridge crosses one, otherwise in the
 * middle of the river span nearest a third of the way out, so no core lands on a pier.
 */
export function stationS(b: Bridge, f: BridgeFrame): number {
  const isl = islandRange(b, f);
  if (isl) return (isl.s0 + isl.s1) / 2;
  const ends = [-f.spanHalf, ...pierStations(b, f), f.spanHalf];
  const target = f.spanHalf * 0.3;
  let best = 0;
  for (let i = 0; i + 1 < ends.length; i++) {
    const mid = ((ends[i] as number) + (ends[i + 1] as number)) / 2;
    if (Math.abs(mid - target) < Math.abs(best - target)) best = mid;
  }
  return best;
}

export function buildStation(
  f: BridgeFrame,
  parts: BridgeParts,
  c: InfraColors,
  plan: StationPlan,
  deckY: number,
): void {
  const s0 = plan.s - STATION_LEN / 2;
  const s1 = plan.s + STATION_LEN / 2;
  const P = (s: number, l: number, yy: number): V3 => bridgePoint(f, s, l, deckY + yy);
  for (const p of plan.platforms) {
    parts.concrete.beam(
      P(s0, p.l, PLATFORM_TOP / 2),
      P(s1, p.l, PLATFORM_TOP / 2),
      2 * p.half,
      PLATFORM_TOP,
      c.concrete,
      f.v,
    );
    for (const sgn of [-1, 1] as const) {
      const l = p.l + sgn * (p.half - 0.15);
      parts.glow.beam(
        P(s0, l, PLATFORM_TOP + 0.03),
        P(s1, l, PLATFORM_TOP + 0.03),
        0.1,
        0.05,
        c.platformEdge,
        f.v,
      );
    }
  }
  const cv = plan.canopy;
  if (cv) {
    const half = cv.half;
    // Shallow vault of roof strips; the gaps between them are lit skylights.
    const n = Math.max(3, Math.round((2 * half) / (CANOPY_STRIP + CANOPY_GAP)));
    const pitch = (2 * half) / n;
    const vault = (l: number): number => cv.y + CANOPY_RISE * (1 - (l / half) ** 2);
    for (let k = 0; k < n; k++) {
      const l = -half + pitch * (k + 0.5);
      const yy = vault(l);
      parts.steel.beam(P(s0 - 3, l, yy), P(s1 + 3, l, yy), pitch - CANOPY_GAP, 0.35, c.canopy, f.v);
      if (k === 0) continue;
      const g = -half + pitch * k;
      parts.glow.beam(
        P(s0 - 2, g, vault(g) - 0.1),
        P(s1 + 2, g, vault(g) - 0.1),
        0.5,
        0.06,
        c.skylight,
        f.v,
      );
    }
    for (const sgn of [-1, 1] as const) {
      parts.glow.beam(
        P(s0 - 3, sgn * half, cv.y - 0.25),
        P(s1 + 3, sgn * half, cv.y - 0.25),
        0.12,
        0.12,
        c.canopyLine,
        f.v,
      );
      const s = plan.s + sgn * (STATION_LEN / 2 + 3);
      parts.glow.beam(
        P(s, -half, cv.y - 0.25),
        P(s, half, cv.y - 0.25),
        0.12,
        0.12,
        c.canopyLine,
        f.u,
      );
    }
    for (const p of plan.platforms) {
      for (let s = s0 + 6; s < s1; s += 13) {
        parts.steel.beam(P(s, p.l, PLATFORM_TOP), P(s, p.l, cv.y - 0.2), 0.35, 0.35, c.canopy, f.u);
      }
    }
  }
  const top = plan.coreTop ?? (cv ? cv.y : PLATFORM_TOP + 3.2) + 1.6;
  const bottom = RIVER.waterY - 1 - deckY;
  const s = plan.coreS ?? s1 - 4;
  const size = plan.coreSize ?? 3.4;
  const edge = size / 2 + 0.05;
  for (const l of plan.cores) {
    parts.steel.beam(P(s, l, bottom), P(s, l, top), size, size, c.coreGlass, f.v);
    const out = l + (l < 0 ? -edge : edge);
    for (const sgn of [-1, 1] as const) {
      parts.glow.beam(
        P(s + sgn * edge, out, bottom + 2),
        P(s + sgn * edge, out, top),
        0.12,
        0.12,
        c.coreLine,
        f.v,
      );
    }
    const near = plan.platforms.reduce((a, p) => (Math.abs(p.l - l) < Math.abs(a.l - l) ? p : a));
    if (Math.abs(near.l - l) > near.half + 1.7) {
      parts.steel.beam(
        P(s, near.l, PLATFORM_TOP - 0.2),
        P(s, l, PLATFORM_TOP - 0.2),
        2.6,
        0.4,
        c.canopy,
        f.u,
      );
    }
  }
}
