import * as THREE from 'three';
import { MOUNTAIN_RANGES, terrainHeight } from '../city/layout';
import { groundRadius, groundAxes, groundVertex, groundWaterDistance, noise2 } from './shape';
import { FOREST_START, groundColor, groundPalette, shadeValleys, tintRock } from './groundColor';
import { canopyLift, forestMask, mastAt } from './forest';

// Cells dropped here must stay within bankReach(), or gaps open along the banks.
const KEEP_DISTANCE = 6;

/** Largest cell edge on the in-map mountains (m); the base grid is split until it is below. */
const MOUNTAIN_CELL = 8;

/** A cell is split once one corner rises this far (m); flat ground inside a radius stays coarse. */
const MOUNTAIN_RISE = 2;

/** Inside a mountain range box and risen more than MOUNTAIN_RISE (terrainHeight is their max). */
function raised(x: number, z: number): boolean {
  for (const r of MOUNTAIN_RANGES) {
    if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1)
      return terrainHeight(x, z) > MOUNTAIN_RISE;
  }
  return false;
}

/**
 * Which base cells split into MOUNTAIN_CELL cells (row-major, 1 = split): decided for all first, so
 * a shared edge knows both sides. Sampled at corners, centre and edge midpoints so a small rise
 * between corners still splits.
 */
export function mountainSplit(xs: readonly number[], zs: readonly number[]): Uint8Array {
  const cw = xs.length - 1;
  const split = new Uint8Array(cw * (zs.length - 1));
  for (let j = 0; j < zs.length - 1; j++) {
    for (let i = 0; i < cw; i++) {
      const x0 = xs[i] ?? 0;
      const x1 = xs[i + 1] ?? 0;
      const z0 = zs[j] ?? 0;
      const z1 = zs[j + 1] ?? 0;
      let hit = false;
      for (const fx of [0, 0.5, 1]) {
        for (const fz of [0, 0.5, 1]) {
          if (!hit && raised(x0 + (x1 - x0) * fx, z0 + (z1 - z0) * fz)) hit = true;
        }
      }
      split[j * cw + i] = hit ? 1 : 0;
    }
  }
  return split;
}

export function buildGround(): THREE.BufferGeometry {
  const { xs, zs } = groundAxes();
  const nx = xs.length;
  const nz = zs.length;
  const pal = groundPalette();
  const pos: number[] = [];
  const col: number[] = [];
  const dist: number[] = [];
  /** Height before the canopy lift: the valley shading follows the terrain, not the crowns. */
  const bare: number[] = [];
  const rim: number[] = [];
  const tmp = new THREE.Color();
  const mask = forestMask();
  const mast = mastAt();
  const vertex = (x: number, z: number): number => {
    const v = groundVertex(x, z);
    const forested = v.y > FOREST_START;
    const stands = forested ? noise2(v.x / 14 + 31, v.z / 14 + 7) : 0;
    const canopy = forested ? stands * 0.7 + noise2(v.x / 5 + 3, v.z / 5 + 11) * 0.3 : 0;
    groundColor(x, v.y, z, canopy, pal, tmp);
    // The lift follows the stand-scale term only: the 5 m term on 8 m cells tilts steep slopes.
    pos.push(v.x, v.y + canopyLift(v.x, v.y, v.z, stands, mask, mast), v.z);
    col.push(tmp.r, tmp.g, tmp.b);
    dist.push(groundWaterDistance(v.x, v.z));
    bare.push(v.y);
    rim.push(Math.hypot(x, z) > groundRadius() ? 1 : 0);
    return dist.length - 1;
  };
  for (let j = 0; j < nz; j++) {
    for (let i = 0; i < nx; i++) vertex(xs[i] ?? 0, zs[j] ?? 0);
  }
  const idx: number[] = [];
  const quad = (a: number, b: number, d: number, e: number): void => {
    const near = Math.min(dist[a] ?? 0, dist[b] ?? 0, dist[d] ?? 0, dist[e] ?? 0);
    if (near < KEEP_DISTANCE) return;
    if ((rim[a] ?? 0) + (rim[b] ?? 0) + (rim[d] ?? 0) + (rim[e] ?? 0) === 4) return;
    idx.push(a, d, b, b, d, e);
  };
  const cw = nx - 1;
  const split = mountainSplit(xs, zs);
  const isSplit = (i: number, j: number): boolean =>
    i >= 0 && j >= 0 && i < cw && j < nz - 1 && split[j * cw + i] === 1;
  // On an edge shared with an unsplit cell the extra vertex sits on the straight line between the
  // two corners, so the coarse quad's edge and the fine ones coincide: no cracks.
  const between = (k0: number, k1: number, t: number): number => {
    for (let c = 0; c < 3; c++) {
      const p0 = pos[k0 * 3 + c] ?? 0;
      const c0 = col[k0 * 3 + c] ?? 0;
      pos.push(p0 + ((pos[k1 * 3 + c] ?? 0) - p0) * t);
      col.push(c0 + ((col[k1 * 3 + c] ?? 0) - c0) * t);
    }
    const b0 = bare[k0] ?? 0;
    bare.push(b0 + ((bare[k1] ?? 0) - b0) * t);
    const d0 = dist[k0] ?? 0;
    dist.push(d0 + ((dist[k1] ?? 0) - d0) * t);
    rim.push(Math.max(rim[k0] ?? 0, rim[k1] ?? 0));
    return dist.length - 1;
  };
  // Fine vertices on a base cell edge are shared with the neighbouring cell through this key:
  // (i, a, j, b) with a and b normalised onto the lower cell so both sides agree.
  const fine = new Map<string, number>();
  const fineVertex = (
    i: number,
    a: number,
    sx: number,
    j: number,
    b: number,
    sz: number,
  ): number => {
    if (a === sx) {
      i++;
      a = 0;
    }
    if (b === sz) {
      j++;
      b = 0;
    }
    if (a === 0 && b === 0) return j * nx + i;
    const key =
      a === 0 ? `x${i},${j},${b}/${sz}` : b === 0 ? `z${i},${a}/${sx},${j}` : `${i},${j},${a},${b}`;
    const hit = fine.get(key);
    if (hit !== undefined) return hit;
    let k: number;
    if (a === 0 && !(isSplit(i - 1, j) && isSplit(i, j))) {
      k = between(j * nx + i, (j + 1) * nx + i, b / sz);
    } else if (b === 0 && !(isSplit(i, j - 1) && isSplit(i, j))) {
      k = between(j * nx + i, j * nx + i + 1, a / sx);
    } else {
      const x0 = xs[i] ?? 0;
      const z0 = zs[j] ?? 0;
      k = vertex(
        x0 + (((xs[i + 1] ?? x0) - x0) * a) / sx,
        z0 + (((zs[j + 1] ?? z0) - z0) * b) / sz,
      );
    }
    fine.set(key, k);
    return k;
  };
  for (let j = 0; j < nz - 1; j++) {
    for (let i = 0; i < cw; i++) {
      const a = j * nx + i;
      if (!isSplit(i, j)) {
        quad(a, a + 1, a + nx, a + nx + 1);
        continue;
      }
      const x0 = xs[i] ?? 0;
      const z0 = zs[j] ?? 0;
      const sx = Math.ceil(((xs[i + 1] ?? x0) - x0) / MOUNTAIN_CELL - 1e-6);
      const sz = Math.ceil(((zs[j + 1] ?? z0) - z0) / MOUNTAIN_CELL - 1e-6);
      for (let v = 0; v < sz; v++) {
        for (let u = 0; u < sx; u++) {
          quad(
            fineVertex(i, u, sx, j, v, sz),
            fineVertex(i, u + 1, sx, j, v, sz),
            fineVertex(i, u, sx, j, v + 1, sz),
            fineVertex(i, u + 1, sx, j, v + 1, sz),
          );
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  shadeValleys(g, bare);
  tintRock(g, pal);
  g.computeBoundingSphere();
  return g;
}

export { buildChannel } from './channel';
