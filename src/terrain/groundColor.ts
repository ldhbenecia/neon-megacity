import * as THREE from 'three';
import { clamp } from '../city/math';
import { TERRAIN_COLORS as TC } from '../core/palette';
import { MAP_HALF_X, MAP_HALF_Z, noise2, type ChannelPart } from './shape';

const c = (hex: number): THREE.Color => new THREE.Color().setHex(hex);

export function groundPalette(): Record<
  'urban' | 'hill' | 'wood' | 'forest' | 'rock' | ChannelPart,
  THREE.Color
> {
  return {
    urban: c(TC.groundUrban),
    rock: c(TC.groundRock),
    forest: c(TC.groundForest),
    bank: c(TC.groundUrban),
    hill: c(TC.groundHill),
    wood: c(TC.groundWood),
    park: c(TC.park),
    embankment: c(TC.embankment),
    parkEdge: c(TC.parkEdge),
  };
}

export type Palette = ReturnType<typeof groundPalette>;

// Mountains read as dark forest: canopy mottling at a few metres, lighter only on the bare
// crests and spurs that catch the moon.
export function groundColor(
  x: number,
  y: number,
  z: number,
  canopy: number,
  pal: Palette,
  out: THREE.Color,
): void {
  const hill = Math.min(1, y / 25);
  const outside = Math.min(
    1,
    Math.max(0, Math.max(Math.abs(x) - MAP_HALF_X, Math.abs(z) - MAP_HALF_Z) / 200),
  );
  const n = noise2(x / 90, z / 90) * 0.65 + noise2(x / 23, z / 23) * 0.35;
  const forest = forestAt(y);
  const wood = Math.max(outside, forest, hill * clamp((n - 0.45) * 4, 0, 1));
  out.copy(pal.urban).lerp(pal.hill, hill).lerp(pal.wood, wood).lerp(pal.forest, forest);
  // Crowns (high canopy) lighter, the gaps between stands darker.
  out.multiplyScalar((0.85 + 0.3 * n) * (1 - forest * 0.45 + forest * 0.9 * canopy));
}

/** Forest weight of ground at height y: 0 on the plain and low foothills, 1 from 24 m up. */
export const FOREST_START = 4;

export function forestAt(y: number): number {
  return clamp((y - FOREST_START) / 20, 0, 1);
}

/** Neighbour-averaging rounds for the valley shading: about this many cells of reach. */
const VALLEY_ROUNDS = 6;

/** Darkening per metre a vertex sits below its smoothed neighbourhood (and lift above it). */
const VALLEY_GAIN = 0.12;

// Gullies and ridges the gentle height detail barely shows in the silhouette: a vertex below the
// average of its neighbourhood (smoothed over VALLEY_ROUNDS mesh rings) is in a valley and is
// darkened, one above it on a spur is lightened. One pass over the index per round, no extra
// height queries; only raised ground (forest) is touched.
export function shadeValleys(g: THREE.BufferGeometry, bare: ArrayLike<number>): void {
  const col = g.getAttribute('color');
  const index = g.getIndex();
  if (!index) return;
  const ix = index.array;
  const n = col.count;
  let h = Float32Array.from({ length: n }, (_, i) => bare[i] ?? 0);
  let next = new Float32Array(n);
  const sum = new Float32Array(n);
  const cnt = new Uint16Array(n);
  for (let round = 0; round < VALLEY_ROUNDS; round++) {
    sum.fill(0);
    cnt.fill(0);
    for (let t = 0; t < ix.length; t += 3) {
      const a = ix[t] ?? 0;
      const b = ix[t + 1] ?? 0;
      const c = ix[t + 2] ?? 0;
      const ha = h[a] ?? 0;
      const hb = h[b] ?? 0;
      const hc = h[c] ?? 0;
      sum[a] = (sum[a] ?? 0) + hb + hc;
      sum[b] = (sum[b] ?? 0) + ha + hc;
      sum[c] = (sum[c] ?? 0) + ha + hb;
      cnt[a] = (cnt[a] ?? 0) + 2;
      cnt[b] = (cnt[b] ?? 0) + 2;
      cnt[c] = (cnt[c] ?? 0) + 2;
    }
    for (let i = 0; i < n; i++) {
      const k = cnt[i] ?? 0;
      next[i] = k > 0 ? ((h[i] ?? 0) + (sum[i] ?? 0) / k) * 0.5 : (h[i] ?? 0);
    }
    [h, next] = [next, h];
  }
  for (let i = 0; i < n; i++) {
    const own = bare[i] ?? 0;
    const f = forestAt(own);
    if (f <= 0) continue;
    const k = valleyShade((h[i] ?? 0) - own, f);
    col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
  }
}

/** Color factor for a vertex `below` m under its smoothed neighbourhood, forest weight f. */
export function valleyShade(below: number, f: number): number {
  return 1 - Math.min(0.35, Math.max(-0.25, below * VALLEY_GAIN)) * f;
}

// Steep forest ground (cliffs, crests, gully walls) shows bare rock, a touch lighter so ridge lines
// catch the moon while the wooded slopes stay a dark mass.
export function tintRock(g: THREE.BufferGeometry, pal: Palette): void {
  const pos = g.getAttribute('position');
  const nor = g.getAttribute('normal');
  const col = g.getAttribute('color');
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const f = forestAt(pos.getY(i));
    if (f <= 0) continue;
    const steep = clamp((1 - nor.getY(i) - 0.12) / 0.2, 0, 1);
    if (steep <= 0) continue;
    c.setRGB(col.getX(i), col.getY(i), col.getZ(i)).lerp(pal.rock, steep * f * 0.8);
    col.setXYZ(i, c.r, c.g, c.b);
  }
}
