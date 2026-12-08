import { createRng, type Rng } from '../core/random';
import { MATERIAL, NEON } from '../core/palette';
import { buildingFaces } from '../city/layout';
import type { BuildingFace, BuildingSpec, Side, Tier } from '../city/types';
import type { GeoBuilder, Style } from './builder';
import {
  bandLevels,
  cylinderSegments,
  districtLitFactor,
  seeded01,
  keepInLod2,
  mixHex,
  scaleHex,
  isBlankStyle,
  windowStyle,
  withBaseArchetype,
  zoneLitScale,
  type BaseSpec,
} from './params';
import { emitLandmark } from './landmarks';
import { emitPalaceCustom, isCustomForm, palaceBody, palaceForm } from './gyeongbok';
import {
  SEOUL_COLORS,
  brickProps,
  brickWarehouseRoof,
  cornice,
  hanokRoof,
  showroomSlab,
  taperSeams,
} from './seoul';
import {
  band,
  glow,
  parapet,
  plain,
  rectOutline,
  tierOutline,
  toWorldP,
  type Outline,
} from './shapes';
import { FACADE_TINT } from './colors';
import { type Targets, type Bld, type StreetTest, ALL_SIDES, tierStacks, discards } from './bld';
import { roleOf, faceStyle, shell, lowBox } from './facade';
import { spire, bracing, cantilever, skybridge, fins, roofMechanical, helipad } from './towerProps';
import { sanggaProps, storefront, apartment, hillHouse } from './lowRise';
import { warehouseProps, warehouseRoof } from './industrial';
import { roofTopKind, wedgeRoof, latticeCrown } from './roofs';

export { MAX_HALF_INT } from './lowRise';
export { industrialStacks } from './industrial';
export { roofTopKind, type RoofKind } from './roofs';
export type { StreetTest, Targets } from './bld';

const TOWERS = new Set([
  'setbackTower',
  'cylinderTower',
  'bracedTower',
  'cantileverTower',
  'twinTower',
  'taperTower',
]);

const SHOP_ARCHETYPES = new Set([
  'sangga',
  'officeSlab',
  'pavilion',
  'mediaSlab',
  'lowOffice',
  'hanokRow',
  'brickWarehouse',
]);

// `raw` is the layout archetype: fallback forms must not inherit pavilion's forced shop front.
function shopSides(spec: BaseSpec, raw: string, onStreet?: StreetTest): Set<Side> {
  const out = new Set<Side>();
  if (!spec.tags.storefront && raw !== 'pavilion') return out;
  out.add(spec.front);
  if (!onStreet || !SHOP_ARCHETYPES.has(spec.archetype)) return out;
  for (const side of ALL_SIDES) {
    const alongX = side === 'px' || side === 'nx';
    const sgn = side === 'px' || side === 'pz' ? 1 : -1;
    const off = (alongX ? spec.w : spec.d) / 2 + 3;
    const p = alongX
      ? toWorldP(spec.x, spec.z, spec.rotY, sgn * off, 0)
      : toWorldP(spec.x, spec.z, spec.rotY, 0, sgn * off);
    if (onStreet(p.x, p.z)) out.add(side);
  }
  return out;
}

function facadeHex(spec: BuildingSpec, rng: Rng): number {
  const t = rng.next();
  switch (spec.archetype) {
    case 'apartmentSlab':
      return mixHex(MATERIAL.facadeLight, FACADE_TINT.apartment, 0.35 + 0.3 * t);
    case 'hillHouse':
      return mixHex(MATERIAL.facadeLight, rng.pick(FACADE_TINT.hillHouse), 0.4 + 0.4 * t);
    case 'sangga':
      return mixHex(MATERIAL.facadeDark, rng.pick(FACADE_TINT.sangga), 0.4 + 0.6 * t);
    case 'warehouse':
      return mixHex(MATERIAL.facadeLight, rng.pick(FACADE_TINT.warehouse), 0.5 * t + 0.3);
    case 'brickWarehouse':
      return mixHex(rng.pick(SEOUL_COLORS.brick), 0x2a1a16, 0.15 * t);
    case 'lowOffice':
      return mixHex(rng.pick(SEOUL_COLORS.stone), MATERIAL.facadeDark, 0.2 + 0.3 * t);
    case 'hanokRow':
      return mixHex(rng.pick(SEOUL_COLORS.plaster), MATERIAL.facadeDark, 0.3 * t);
    case 'palaceHall':
      return SEOUL_COLORS.wood;
    default:
      return mixHex(MATERIAL.facadeDark, MATERIAL.facadeLight, t);
  }
}

/**
 * Whether a wall side has no windows and no shop front, by the same rule the facade renderer
 * uses (faceStyle). Neon reads it from `BuildingsApi.faces[].blank` to place painted signs.
 */
/**
 * BuildingsApi.faces for one building. Landmarks are drawn by landmarks.ts, not the tier boxes
 * buildingFaces sees, so their faces are never usable for signs.
 */
export function apiFaces(
  spec: BuildingSpec,
  onStreet?: StreetTest,
): (BuildingFace & { blank: boolean; usable: boolean })[] {
  return buildingFaces(spec).map((f) => ({
    ...f,
    blank: faceBlank(spec, f.side, onStreet),
    usable: !spec.tags.landmark,
  }));
}

export function faceBlank(raw: BuildingSpec, side: Side, onStreet?: StreetTest): boolean {
  const spec = withBaseArchetype(raw);
  const shops = shopSides(spec, raw.archetype, onStreet);
  // A media face is the giant screen's place (neon reads tags.mediaFace), not a sign wall.
  if (side === spec.tags.mediaFace) return false;
  if (spec.archetype === 'showroomBox' || shops.has(side)) return false;
  return isBlankStyle(windowStyle(spec.archetype, roleOf(spec, side, shops), spec.seed));
}

// Coloured, just above the palette bloom threshold: white crowns burned out the skyline.
function crownStyle(b: Bld): Style {
  const pick = seeded01(b.spec.seed + 7);
  const hex =
    pick < 0.5 ? NEON.neonCyan.hex : pick < 0.8 ? NEON.neonAmber.hex : NEON.neonOrange.hex;
  return glow(hex, 1.3 + 0.3 * seeded01(b.spec.seed + 8));
}

export function emitBuilding(raw: BuildingSpec, T: Targets, onStreet?: StreetTest): void {
  const spec = withBaseArchetype(raw);
  const rng = createRng(spec.seed);
  const wall = facadeHex(spec, rng);
  const b: Bld = {
    spec,
    rng,
    seed01: seeded01(spec.seed),
    lit: districtLitFactor(spec.district) * zoneLitScale(spec.zoneId),
    wall,
    roof: scaleHex(wall, spec.archetype === 'apartmentSlab' ? 0.7 : 0.9),
    windowY: spec.baseY + spec.groundFloorH,
    // Landmarks keep their own form at every distance instead of popping to a fallback box.
    inL2: keepInLod2(spec) || spec.tags.landmark !== undefined,
    tower: TOWERS.has(spec.archetype),
    mega: spec.h >= 200,
    shopSides: shopSides(spec, raw.archetype, onStreet),
  };
  // Discarded levels are skipped. Only LOD0 detail draws from `rng` after facadeHex, so the far
  // and near passes consume it identically.
  const levels: [GeoBuilder, 0 | 1 | 2][] = [
    [T.l0, 0],
    [T.l1, 1],
  ];
  if (spec.archetype === 'hillHouse') return hillHouse(b, T);
  if (b.inL2) levels.push([T.l2, 2]);
  else if (!discards(T.l2)) lowBox(b, T.l2);

  if (spec.archetype === 'palaceHall') {
    const form = palaceForm(spec.tags.palaceId, spec.tags.palacePart);
    if (isCustomForm(form)) {
      for (const [g, lv] of levels) if (!discards(g)) emitPalaceCustom(g, spec, form, lv);
      return;
    }
  }

  const landmark = spec.tags.landmark;
  if (landmark) {
    const roof = plain(b.roof, 0.92);
    const wallFor = (len: number, tier: number): Style => faceStyle(b, null, len, tier);
    if (levels.every(([g, lv]) => emitLandmark(landmark, g, spec, wallFor, roof, lv))) return;
  }

  const roofKind = roofTopKind(spec);

  const stacks = tierStacks(spec);
  for (const [g, lv] of levels) {
    if (discards(g)) continue;
    for (const tiers of stacks) {
      tiers.forEach((t, i) => shell(g, b, t, shellOutline(t, spec.rotY, lv), i));
      const topTier = tiers[tiers.length - 1];
      if (topTier && b.mega) {
        const o = shellOutline(topTier, spec.rotY, lv);
        band(g, o, topTier.y1 - 2.6, 1.2, 0.35, crownStyle(b));
      }
    }
    if (spec.spireH > 0) spire(g, b);
    if (roofKind === 'wedge') wedgeRoof(g, b);
    if (roofKind === 'lattice' && (lv !== 2 || b.mega)) latticeCrown(g, b, lv);
    if (lv !== 2) {
      if (spec.archetype === 'bracedTower') bracing(g, b, lv);
      if (spec.cantilever) cantilever(g, b);
      if (spec.skybridge && spec.twin) skybridge(g, b);
    }
    if (lv === 1 && spec.archetype === 'warehouse') warehouseRoof(g, b);
    seoulExtras(g, b, lv);
  }
  if (!discards(T.l0)) detail(b, T.l0);
}

function shellOutline(t: Tier, rotY: number, lv: 0 | 1 | 2): Outline {
  if (lv === 2 && t.shape === 'chamfer') return rectOutline(t.x, t.z, t.w, t.d, rotY);
  return tierOutline(t, rotY, cylinderSegments(lv));
}

function seoulExtras(g: GeoBuilder, b: Bld, lv: 0 | 1 | 2): void {
  const { spec } = b;
  switch (spec.archetype) {
    case 'brickWarehouse':
      brickWarehouseRoof(g, spec, seeded01(spec.seed + 31), lv);
      break;
    case 'palaceHall':
      palaceBody(g, spec, palaceForm(spec.tags.palaceId, spec.tags.palacePart), lv);
      break;
    case 'hanokRow':
      hanokRoof(g, spec, spec.front, lv);
      break;
    case 'showroomBox':
      showroomSlab(g, spec);
      break;
    case 'taperTower':
      if (lv < 2) {
        const hex = seeded01(spec.seed + 41) < 0.6 ? NEON.neonCyan.hex : NEON.neonAmber.hex;
        taperSeams(g, spec, hex, spec.tiers);
      }
      break;
    default:
      break;
  }
}

const NO_PARAPET = new Set(['warehouse', 'pavilion', 'hanokRow', 'palaceHall', 'showroomBox']);

function detail(b: Bld, g: GeoBuilder): void {
  const { spec, rng } = b;
  const stacks = tierStacks(spec);
  const parapetH =
    spec.archetype === 'sangga' ? 1.0 : spec.archetype === 'apartmentSlab' ? 1.5 : 1.2;
  const bandStyle = plain(scaleHex(b.wall, 1.35), 0.7);
  for (const tiers of stacks) {
    tiers.forEach((t, i) => {
      const o = tierOutline(t, spec.rotY, cylinderSegments(0));
      if (!NO_PARAPET.has(spec.archetype)) {
        parapet(g, o, t.y1, parapetH, plain(scaleHex(b.wall, 1.15), 0.85));
      }
      if (b.tower || spec.archetype === 'officeSlab') {
        const every = 4 + Math.floor(seeded01(spec.seed + i) * 5);
        for (const y of bandLevels(t.y0, t.y1, b.windowY, spec.floorH, every)) {
          band(g, o, y - 0.25, 0.5, 0.4, bandStyle);
        }
      }
      if (i === 0 && b.tower && t.shape !== 'cylinder') {
        band(g, o, t.y0 + spec.groundFloorH - 0.6, 0.6, 0.6, bandStyle);
      }
    });
  }
  // Rooftop plant sits on a flat y1 and would poke through the sloped wedge glazing.
  const flatRoof = roofTopKind(spec) !== 'wedge';
  switch (spec.archetype) {
    case 'officeSlab':
      fins(g, b);
      if (flatRoof) roofMechanical(g, b, rng);
      break;
    case 'setbackTower':
    case 'cylinderTower':
    case 'bracedTower':
    case 'cantileverTower':
    case 'twinTower':
      if (flatRoof) roofMechanical(g, b, rng);
      if (spec.archetype === 'cylinderTower') helipad(g, b);
      break;
    case 'sangga':
      sanggaProps(g, b, rng);
      break;
    case 'apartmentSlab':
      apartment(g, b, rng);
      break;
    case 'warehouse':
      warehouseRoof(g, b);
      warehouseProps(g, b, rng);
      break;
    case 'mediaSlab':
      if (flatRoof) roofMechanical(g, b, rng);
      break;
    case 'brickWarehouse':
      brickProps(g, spec, rng);
      break;
    case 'lowOffice': {
      const t = spec.tiers[spec.tiers.length - 1];
      if (t) cornice(g, tierOutline(t, spec.rotY, 8), t.y1, plain(scaleHex(b.wall, 1.2), 0.8));
      break;
    }
    case 'taperTower':
      if (flatRoof) roofMechanical(g, b, rng);
      break;
    default:
      break;
  }
  for (const side of b.shopSides) storefront(g, b, rng, side);
}
