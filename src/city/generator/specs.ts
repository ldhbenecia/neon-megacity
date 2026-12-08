import { FLOOR_H, computeTiers, fictionalName, floorsFor, type Massing } from '../archetypes';
import { TEHERAN, ZONES } from '../districts';
import { closestSegmentT, obbCorners, toLocal } from '../math';
import { riverFrame, terrainHeight } from '../river';
import { GridHash } from '../spatial';
import type { Block, BuildingSpec, DistrictZone, Road, Side, Vec2 } from '../types';
import { zoneRng } from './ground';
import type { Lot } from './lotBook';
import { type Draft, draftsFor } from './drafts';
import { draftObb, applyBlockHeightRules } from './heightRules';
import { landmarkName, TOWER_LANDMARKS } from './landmarks';

/** Local side whose outward normal points most along the world direction (dx, dz). */
function sideToward(dx: number, dz: number, rotY: number): Side {
  const l = toLocal(dx, dz, rotY);
  if (Math.abs(l.x) > Math.abs(l.z)) return l.x > 0 ? 'px' : 'nx';
  return l.z > 0 ? 'pz' : 'nz';
}

/** Side facing the nearest road within `radius`, or null when there is none. */
function nearestRoadSide(
  roads: readonly Road[],
  roadHash: GridHash,
  x: number,
  z: number,
  rotY: number,
  radius: number,
): Side | null {
  let best = Infinity;
  let dir: Vec2 | null = null;
  const p = { x, z };
  const q = { minX: x - radius, minZ: z - radius, maxX: x + radius, maxZ: z + radius };
  for (const id of roadHash.query(q)) {
    const r = roads[id] as Road;
    const t = closestSegmentT(p, r.a, r.b);
    const cx = r.a.x + (r.b.x - r.a.x) * t;
    const cz = r.a.z + (r.b.z - r.a.z) * t;
    const dist = Math.hypot(x - cx, z - cz);
    if (dist < best) {
      best = dist;
      // Direction from the building to the closest point on the road.
      dir = { x: cx - x, z: cz - z };
    }
  }
  return dir ? sideToward(dir.x, dir.z, rotY) : null;
}

/** Street front: pavilions face the river, everything else the nearest real road. */
function frontSide(
  d: Draft,
  roads: readonly Road[],
  roadHash: GridHash,
  x: number,
  z: number,
  rotY: number,
): Side {
  if (d.archetype === 'pavilion') {
    const c = riverFrame(x).p;
    return sideToward(c.x - x, c.z - z, rotY);
  }
  return (
    nearestRoadSide(roads, roadHash, x, z, rotY, 80) ??
    nearestRoadSide(roads, roadHash, x, z, rotY, 600) ??
    'pz'
  );
}

const STOREFRONT_KINDS = new Set<DistrictZone['kind']>(['core', 'megacore', 'midtown', 'corridor']);

/** Apartment slabs per named complex (단지). */
const COMPLEX_SIZE = 4;

export function buildSpecs(
  seed: number,
  lots: Lot[],
  blocks: Block[],
  roads: readonly Road[],
  roadHash: GridHash,
): BuildingSpec[] {
  const drafts: Draft[] = [];
  for (const zone of ZONES) {
    const zl = lots.filter((l) => l.zone === zone);
    drafts.push(...draftsFor(zone, zl, zoneRng(seed, `drafts:${zone.id}`)));
  }
  const rng = zoneRng(seed, 'specs');
  applyBlockHeightRules(drafts, rng);

  const aptState = new Map<string, { run: number; seq: number; n: number; dongs: number }>();
  const campusNo = new Map<string, number>();
  return drafts.map((d, id): BuildingSpec => {
    const { lot } = d;
    const obb = draftObb(d);
    const { x, z, rotY } = obb;
    const baseY = Math.min(
      terrainHeight(x, z),
      ...obbCorners(obb).map((p) => terrainHeight(p.x, p.z)),
    );
    const [floorH, groundFloorH0] = FLOOR_H[d.archetype];
    const piloti = d.archetype === 'apartmentSlab' && rng.chance(0.3);
    const groundFloorH = piloti ? 5 : groundFloorH0;
    // Piloti slabs keep their floor count: a 5 m open ground floor plus 2.8 m floors.
    if (piloti) d.h = 5 + (Math.round(d.h / floorH) - 1) * floorH;
    const m: Massing = { x, z, w: d.w, d: d.d, h: d.h, rotY, baseY, archetype: d.archetype };
    const tr = computeTiers(m, rng, lot.zone.kind);
    const block = blocks[lot.blockId] as Block;
    block.buildingIds.push(id);

    const tags: BuildingSpec['tags'] = {
      storefront:
        d.archetype === 'sangga' ||
        d.archetype === 'pavilion' ||
        d.archetype === 'hanokRow' ||
        d.archetype === 'showroomBox' ||
        (STOREFRONT_KINDS.has(lot.zone.kind) && rng.chance(0.4)) ||
        (d.archetype === 'hillHouse' && rng.chance(0.1)),
      // Every non-palace lot draws its fictional name, so a landmark keeps the shared stream as is.
      name: lot.palace?.name ?? landmarkName(lot, fictionalName(rng, d.archetype, lot.zone)),
      ...(lot.palace ? { palacePart: lot.palace.part, palaceId: lot.palace.id } : {}),
    };
    if (lot.zone.kind === 'campus' && !lot.landmark) {
      // fictionalName의 무작위 번호는 겹치므로 순번으로 바꾼다(난수 소비는 그대로 둬 시드 결과 유지)
      const n = (campusNo.get(lot.zone.id) ?? 0) + 1;
      campusNo.set(lot.zone.id, n);
      tags.name = `${lot.zone.name} ${n}동`;
    }
    if (d.archetype === 'hillHouse' || d.archetype === 'sangga') {
      if (rng.chance(0.07)) tags.cross = true;
    }
    if (d.corp) {
      tags.corp = d.corp;
      tags.name = (d.landmark && TOWER_LANDMARKS[d.landmark]?.name) ?? `${d.corp} 타워`;
    }
    if (d.archetype === 'apartmentSlab') {
      // Neighbouring slabs of one run form complexes of up to COMPLEX_SIZE, numbered per strip:
      // 반포 1단지 101~104동, 반포 2단지 ... A new row or a gap starts a new complex.
      const prev = aptState.get(lot.zone.id);
      const run = lot.aptRun ?? -lot.blockId - 1;
      const seq = lot.aptSeq ?? 0;
      // A slab drawn as something else (a 상가) leaves a gap in the sequence: new complex.
      const fresh = !prev || prev.run !== run || prev.seq !== seq - 1 || prev.dongs >= COMPLEX_SIZE;
      const cur = fresh
        ? { run, seq, n: (prev?.n ?? 0) + 1, dongs: 1 }
        : { run, seq, n: prev.n, dongs: prev.dongs + 1 };
      aptState.set(lot.zone.id, cur);
      const dong = 100 + cur.dongs;
      tags.complex = `${lot.zone.name} ${cur.n}단지`;
      tags.dong = dong;
      tags.name = `${tags.complex} ${dong}동`;
    }

    const spec: BuildingSpec = {
      id,
      x,
      z,
      w: d.w,
      d: d.d,
      h: d.h,
      rotY,
      baseY,
      district: lot.zone.kind,
      zoneId: lot.zone.id,
      blockId: lot.blockId,
      archetype: d.archetype,
      floorH,
      groundFloorH,
      floors: floorsFor(d.h, floorH, groundFloorH),
      tiers: tr.tiers,
      spireH: tr.spireH,
      front: frontSide(d, roads, roadHash, x, z, rotY),
      seed: Math.floor(rng.next() * 1e9),
      tags,
    };
    if (d.archetype === 'mediaSlab') {
      // The screen is the long side facing 테헤란로 itself, not whatever street is nearest.
      const t = closestSegmentT({ x, z }, TEHERAN[0], TEHERAN[1]);
      const qx = TEHERAN[0].x + (TEHERAN[1].x - TEHERAN[0].x) * t;
      const qz = TEHERAN[0].z + (TEHERAN[1].z - TEHERAN[0].z) * t;
      spec.tags.mediaFace = sideToward(qx - x, qz - z, rotY);
    }
    if (d.landmark) spec.tags.landmark = d.landmark;
    if (tr.twin) spec.twin = tr.twin;
    if (tr.skybridge) spec.skybridge = tr.skybridge;
    if (tr.cantilever) spec.cantilever = tr.cantilever;
    return spec;
  });
}
