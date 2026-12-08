import type { Rng } from '../core/random';
import { roadSurfaceY } from '../city/layout';
import { districtSigns, zoneDelay } from './districtRules';
import { firstHit } from './solids';
import { animFor, cellColor, pickCell, signSolid, type Ctx } from './signBase';

const BANNER_MAX = 400;
/** Board width cap (m); the cables span the rest of the street to the walls. */
export const BANNER_MAX_W = 7;
/** No blade sign within this distance along the street, so the two never overlap down the alley. */
export const BANNER_BLADE_CLEAR = 8;
/** Blades this far across from the banner count, on this street or a crossing one. */
export const BANNER_BLADE_REACH = 14;

// Hongdae: banners strung across alleys and narrow streets, 5.5–7.5 m above the road.
export function placeBanners(c: Ctx, rng: Rng): void {
  let placed = 0;
  // Glowing text in a neon frame; flat lightboxes read as plain boards across a dark alley.
  const neonBands = c.cat.byKind.band.filter((i) => c.cat.cells[i]?.style === 2);
  const allBlades = c.out.flats.filter((f) => f.kind === 'blade');
  for (const r of c.L.roads) {
    if (placed >= BANNER_MAX) return;
    if (!districtSigns(r.district).banners) continue;
    if ((r.kind !== 'alley' && r.kind !== 'street') || r.width > 14) continue;
    const len = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
    if (len < 30) continue;
    const dir = { x: (r.b.x - r.a.x) / len, z: (r.b.z - r.a.z) / len };
    const across = { x: -dir.z, z: dir.x };
    const blades = allBlades.filter((f) => {
      const along = (f.x - r.a.x) * dir.x + (f.z - r.a.z) * dir.z;
      const off = Math.abs((f.x - r.a.x) * across.x + (f.z - r.a.z) * across.z);
      return (
        along > -BANNER_BLADE_CLEAR &&
        along < len + BANNER_BLADE_CLEAR &&
        off < r.width / 2 + BANNER_BLADE_REACH
      );
    });
    for (
      let t = 10 + rng.range(0, 6);
      t < len - 10 && placed < BANNER_MAX;
      t += rng.range(22, 34)
    ) {
      const x = r.a.x + dir.x * t;
      const z = r.a.z + dir.z * t;
      const w = Math.min(r.width * 0.9 + 1, BANNER_MAX_W);
      const h = rng.range(0.8, 1.1);
      const y0 = roadSurfaceY(x, z, r) + rng.range(6, 8);
      const nearBlade = blades.some((f) => {
        const along = (f.x - x) * dir.x + (f.z - z) * dir.z;
        const off = (f.x - x) * across.x + (f.z - z) * across.z;
        return (
          Math.abs(along) < BANNER_BLADE_CLEAR &&
          Math.abs(off) <= BANNER_BLADE_REACH &&
          f.y0 < y0 + h + 1 &&
          f.y1 > y0 - 1
        );
      });
      if (nearBlade) continue;
      const vol = signSolid('box', x, z, w / 2, 0.1, Math.atan2(-across.z, across.x), y0, y0 + h);
      if (firstHit(c.L, vol)) continue;
      const cell = neonBands.length ? rng.pick(neonBands) : pickCell(c, 'band', rng);
      c.out.flats.push({
        kind: 'band',
        building: -1,
        face: -1,
        x,
        y: y0 + h / 2,
        z,
        nx: dir.x,
        nz: dir.z,
        w,
        h,
        cell,
        color: cellColor(c, cell, 'neonMagenta'),
        anim: animFor(rng, 0.03),
        zone: zoneDelay(r.district, rng),
        seed: rng.int(0, 1e6),
        doubleSided: true,
        u0: -w / 2,
        u1: w / 2,
        y0,
        y1: y0 + h,
        vol,
      });
      placed++;
    }
  }
}
