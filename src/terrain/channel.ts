import * as THREE from 'three';
import { LAYOUT, RIVER, type Vec2 } from '../city/layout';
import {
  SIDE_REACH,
  SIDE_STRIPS,
  channelDistance,
  channelProfile,
  bankReach,
  centroid,
  grow,
  channelParkWidth,
  channelRows,
  channelSlices,
  inPolygon,
  islandMoats,
  sideDistance,
  sideProfile,
  sideSlices,
  sideStripDistance,
  type ChannelSlices,
  type ProfilePoint,
} from './shape';
import { type Palette, groundPalette } from './groundColor';

// Signed area in x-z of triangle (a, b, c) as wound for an up-facing face; 0 counts as up.
function facesUp(a: Vec2, b: Vec2, c: Vec2): boolean {
  return (b.x - a.x) * (c.z - a.z) - (c.x - a.x) * (b.z - a.z) <= 1e-9;
}

interface StripOut {
  pos: number[];
  col: number[];
  idx: number[];
}

/**
 * Appends one bank strip (both sides) to `out`: `profiles[s]` across each slice, rows at those
 * depths from `channelRows`. Quads whose centre fails `keep` are left out.
 */
function appendStrip(
  out: StripOut,
  c: ChannelSlices,
  profiles: readonly (readonly ProfilePoint[])[],
  dist: (x: number, z: number) => number,
  /** Called with the quad's four corners; false leaves the quad out. */
  keep: (corners: readonly Vec2[]) => boolean,
  pal: Palette,
): void {
  const profLen = profiles[0]?.length ?? 0;
  const perSlice = profLen * 2;
  const base = out.pos.length / 3;
  const depths = Array.from({ length: profLen }, (_, j) => profiles.map((p) => p[j]?.d ?? 0));
  const rows = [...channelRows(c, depths, -1, dist), ...channelRows(c, depths, 1, dist)];
  for (let s = 0; s < c.slices.length; s++) {
    const profile = profiles[s] ?? [];
    for (let side = 0; side < 2; side++) {
      for (let j = 0; j < profLen; j++) {
        const p = profile[j];
        const q = rows[side * profLen + j]?.[s];
        if (!p || !q) throw new Error('terrain: channel row out of range');
        out.pos.push(q.x, p.y, q.z);
        const cc = pal[p.part];
        out.col.push(cc.r, cc.g, cc.b);
      }
    }
  }
  const at = (k: number): Vec2 => ({ x: out.pos[k * 3] ?? 0, z: out.pos[k * 3 + 2] ?? 0 });
  for (let s = 0; s < c.slices.length - 1; s++) {
    for (let side = 0; side < 2; side++) {
      for (let p = 0; p < profLen; p += 2) {
        const a = base + s * perSlice + side * profLen + p;
        const b = a + 1;
        const a2 = a + perSlice;
        const b2 = b + perSlice;
        const pa = at(a);
        if (!keep([pa, at(b), at(a2), at(b2)])) continue;
        // Where a bend is tighter than two rows deep both rows fold; the few quads left turned
        // over inside the fold are dropped rather than drawn upside down.
        if (side === 0 ? !facesUp(pa, at(b), at(a2)) : !facesUp(pa, at(a2), at(b))) continue;
        // Side -1 runs toward +south of the walking direction, so its winding is flipped to face up.
        if (side === 0) out.idx.push(a, b, a2, b, b2, a2);
        else out.idx.push(a, a2, b, b, a2, b2);
      }
    }
  }
}

// Island tops sit at their own height; a 45° stone skirt runs from the rim down below the water.
function appendIslands(out: StripOut, pal: Palette): void {
  const below = RIVER.waterY - 0.8;
  const marsh = pal.wood.clone().multiplyScalar(0.8);
  for (const isl of LAYOUT.islands) {
    if (isl.kind === 'land') continue;
    const top = isl.kind === 'marsh' ? marsh : isl.kind === 'park' ? pal.park : pal.urban;
    const skirt = isl.kind === 'marsh' ? marsh : pal.embankment;
    const rim = isl.polygon;
    const foot = grow(rim, Math.max(1, isl.y - below));
    const n = rim.length;
    let area = 0;
    for (let i = 0; i < n; i++) {
      const a = rim[i] as Vec2;
      const b = rim[(i + 1) % n] as Vec2;
      area += a.x * b.z - b.x * a.z;
    }
    const flip = area > 0;
    const base = out.pos.length / 3;
    const mid = centroid(rim);
    out.pos.push(mid.x, isl.y, mid.z);
    out.col.push(top.r, top.g, top.b);
    for (const p of rim) {
      out.pos.push(p.x, isl.y, p.z);
      out.col.push(top.r, top.g, top.b);
    }
    for (let i = 0; i < n; i++) {
      const p = rim[i] as Vec2;
      const q = foot[i] as Vec2;
      out.pos.push(p.x, isl.y, p.z, q.x, below, q.z);
      out.col.push(skirt.r, skirt.g, skirt.b, skirt.r, skirt.g, skirt.b);
    }
    const ring = base + 1 + n;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      const a = base + 1 + i;
      const b = base + 1 + j;
      if (flip) out.idx.push(base, b, a);
      else out.idx.push(base, a, b);
      const r0 = ring + i * 2;
      const r1 = ring + j * 2;
      if (flip) out.idx.push(r0, r1, r0 + 1, r1, r1 + 1, r0 + 1);
      else out.idx.push(r0, r0 + 1, r1, r1, r0 + 1, r1 + 1);
    }
  }
}

export function buildChannel(): THREE.BufferGeometry {
  const pal = groundPalette();
  const out: StripOut = { pos: [], col: [], idx: [] };
  const moats = islandMoats();
  const main = channelSlices();
  appendStrip(
    out,
    main,
    main.xs.map((x) => channelProfile(bankReach(x), channelParkWidth(x))),
    channelDistance,
    // The side channels' mouths and the island moats open the park to the water below: a quad
    // goes once any corner is in them, and the water runs on under it (SIDE_WATER_UNDER).
    (q) => q.every((p) => sideDistance(p.x, p.z) > 0 && !moats.some((m) => inPolygon(p.x, p.z, m))),
    pal,
  );
  SIDE_STRIPS.forEach((_, i) => {
    const c = sideSlices(i);
    appendStrip(
      out,
      c,
      c.slices.map(() => sideProfile(SIDE_REACH)),
      (x, z) => sideStripDistance(i, x, z),
      // Inside the main channel the main strip and water take over.
      (q) => {
        const cx = q.reduce((t, p) => t + p.x, 0) / q.length;
        const cz = q.reduce((t, p) => t + p.z, 0) / q.length;
        return channelDistance(cx, cz) > 0;
      },
      pal,
    );
  });
  appendIslands(out, pal);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(out.pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(out.col, 3));
  g.setIndex(out.idx);
  g.computeVertexNormals();
  g.computeBoundingSphere();
  return g;
}
