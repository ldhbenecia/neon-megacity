import { clamp } from '../city/math';
import { LAYOUT, MOUNTAIN_RANGES, isForest, terrainHeight, type Vec2 } from '../city/layout';
import { FOREST_START, forestAt } from './groundColor';

/** Height of tree crowns over forest ground (m); visual only, never negative. */
const CANOPY = 2.5;

/** Radius of the level summit kept around 남산's mast (m). */
const SUMMIT_FLAT = 50;

/** Cell of the baked forest mask (m). */
const FOREST_CELL = 16;

/** Clearance kept free of canopy around every building footprint (m). */
const BUILDING_CLEAR = 8;

/**
 * layout's isForest baked once on a FOREST_CELL grid over each mountain and read bilinearly (the
 * query costs ~20 µs, too much for every vertex). A node counts as forest only off every building
 * footprint (plus BUILDING_CLEAR), so a lift reaching half a cell past the forest edge never
 * buries a hillside house. Nodes below forestAt's start are skipped: no canopy there anyway.
 */
export function forestMask(): (x: number, z: number) => number {
  const BUCKET = 32;
  const near = new Map<string, { x: number; z: number; r: number }[]>();
  for (const bld of LAYOUT.buildings) {
    const r = Math.hypot(bld.w, bld.d) / 2 + BUILDING_CLEAR;
    const bx = Math.floor(bld.x / BUCKET);
    const bz = Math.floor(bld.z / BUCKET);
    const key = `${bx},${bz}`;
    const list = near.get(key) ?? [];
    list.push({ x: bld.x, z: bld.z, r });
    near.set(key, list);
  }
  const reach = Math.ceil(
    (Math.max(0, ...LAYOUT.buildings.map((b) => Math.hypot(b.w, b.d) / 2)) + BUILDING_CLEAR) /
      BUCKET,
  );
  const onBuilding = (x: number, z: number): boolean => {
    const bx = Math.floor(x / BUCKET);
    const bz = Math.floor(z / BUCKET);
    for (let dz = -reach; dz <= reach; dz++) {
      for (let dx = -reach; dx <= reach; dx++) {
        for (const q of near.get(`${bx + dx},${bz + dz}`) ?? []) {
          if (Math.hypot(x - q.x, z - q.z) < q.r) return true;
        }
      }
    }
    return false;
  };
  // One grid per mountain range box: ranges that join (북악 and 인왕) are baked once.
  const grids = MOUNTAIN_RANGES.map((r) => {
    const x0 = r.x0;
    const z0 = r.z0;
    const nx = Math.ceil((r.x1 - r.x0) / FOREST_CELL) + 1;
    const nz = Math.ceil((r.z1 - r.z0) / FOREST_CELL) + 1;
    const v = new Float32Array(nx * nz);
    for (let j = 0; j < nz; j++) {
      for (let i = 0; i < nx; i++) {
        const x = x0 + i * FOREST_CELL;
        const z = z0 + j * FOREST_CELL;
        if (terrainHeight(x, z) <= FOREST_START) continue;
        v[j * nx + i] = isForest(x, z) && !onBuilding(x, z) ? 1 : 0;
      }
    }
    return { x0, z0, nx, nz, v };
  });
  return (x, z) => {
    let best = 0;
    for (const g of grids) {
      const u = (x - g.x0) / FOREST_CELL;
      const w = (z - g.z0) / FOREST_CELL;
      if (u < 0 || w < 0 || u >= g.nx - 1 || w >= g.nz - 1) continue;
      const i = Math.floor(u);
      const j = Math.floor(w);
      const fu = u - i;
      const fw = w - j;
      const at = (a: number, b: number): number => g.v[(j + b) * g.nx + i + a] ?? 0;
      const top = at(0, 0) + (at(1, 0) - at(0, 0)) * fu;
      const bottom = at(0, 1) + (at(1, 1) - at(0, 1)) * fu;
      best = Math.max(best, top + (bottom - top) * fw);
    }
    return best;
  };
}

/** 남산's mast (buildings) stands on a level summit: no canopy within SUMMIT_FLAT of it. */
export function mastAt(): Vec2 | null {
  const l = LAYOUT.landmarks.find((m) => m.id === 'namsan-mast');
  const n = LAYOUT.mountains.find((m) => m.id === 'namsan');
  return l ? { x: l.x, z: l.z } : n ? { x: n.peak.x, z: n.peak.z } : null;
}

// Only ever raises the ground, so a tree placed on surfaceHeight sinks a little rather than
// floats, and only where the layout keeps forest: the mask must be over 0.5 (inside the baked
// forest edge), so hillside houses below the forest line stand on bare ground.
export function canopyLift(
  x: number,
  y: number,
  z: number,
  canopy: number,
  mask: (x: number, z: number) => number,
  mast: Vec2 | null,
): number {
  const f = forestAt(y);
  if (f <= 0) return 0;
  const inside = clamp((mask(x, z) - 0.5) * 2, 0, 1);
  if (inside <= 0) return 0;
  const keep = mast ? clamp((Math.hypot(x - mast.x, z - mast.z) - SUMMIT_FLAT) / 20, 0, 1) : 1;
  return CANOPY * f * inside * keep * canopy;
}
