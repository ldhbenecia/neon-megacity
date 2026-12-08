import type { Rng } from '../core/random';
import {
  baseKindOf,
  isUnbuilt,
  type BaseKind,
  type BuildingSpec,
  type DistrictKind,
} from '../city/layout';
import { baseArchetype, type BaseArchetype } from '../buildings/params';

export interface DistrictSigns {
  /** Power-on delay range (boot fade-in sweeps the city by district). */
  zone: [number, number];
  /** Street-level shop signs (bands, blades) on shop buildings at all. */
  street: boolean;
  /** Office slabs get street-level shop signs like sangga blocks. */
  shops: boolean;
  tubes: boolean;
  vtext: boolean;
  holos: boolean;
  /** Multiplier on shop band and blade chances (1 = the v2 density). */
  shopScale: number;
  /** Extra multiplier on blades only (brick keeps signs flat and small). */
  bladeScale?: number;
  /** Vertical signs: minimum sign height, buildings from this height, signs per building. */
  vtextMinH?: number;
  vtextFromH?: number;
  vtextCount?: number;
  /** Street-facing media screens on mid-rise towers (Teheran-ro canyon). */
  media?: boolean;
  /** Banners strung across alleys. */
  banners?: boolean;
  /** Blade signs every few meters along shop faces, staggered over floors 2–9 (Hongdae alleys). */
  alleyBlades?: boolean;
  /** Big warm lettering on warehouse walls, lit by gooseneck lamps (Seongsu). */
  paint?: boolean;
}

const MIDTOWN: DistrictSigns = {
  zone: [0.3, 0.45],
  street: true,
  shops: false,
  tubes: true,
  vtext: true,
  holos: true,
  shopScale: 1,
};

const SANGGA: DistrictSigns = {
  zone: [0.4, 0.62],
  street: true,
  shops: true,
  tubes: false,
  vtext: true,
  holos: false,
  shopScale: 1,
};

const DARK: DistrictSigns = {
  zone: [0.62, 0.8],
  street: false,
  shops: false,
  tubes: false,
  vtext: false,
  holos: false,
  shopScale: 0,
};

// Keyed by the v2 base kind (src/city/kinds.ts); unbuilt kinds (palace, park) get DARK.
const DISTRICT_SIGNS: Readonly<Record<Exclude<BaseKind, 'palace' | 'park'>, DistrictSigns>> = {
  riverside: {
    zone: [0, 0.12],
    street: true,
    shops: false,
    tubes: false,
    vtext: true,
    holos: false,
    shopScale: 1,
  },
  core: { ...MIDTOWN, zone: [0.12, 0.35] },
  midtown: MIDTOWN,
  sangga: SANGGA,
  industrial: {
    zone: [0.5, 0.65],
    street: true,
    shops: false,
    tubes: false,
    vtext: true,
    holos: false,
    shopScale: 1,
  },
  hillside: DARK,
  apartment: {
    zone: [0.8, 0.95],
    street: true,
    shops: false,
    tubes: false,
    vtext: false,
    holos: false,
    shopScale: 1,
  },
};

// v3 kinds that share a base kind but not its mood (SEOUL.md 4.4): old Jongno stays quiet,
// Hongdae carries the densest street signage.
const KIND_OVERRIDES: ReadonlyMap<string, Partial<DistrictSigns>> = new Map([
  ['oldtown', { shopScale: 0.3, vtext: false }],
  [
    'nightlife',
    {
      shopScale: 1.3,
      tubes: true,
      holos: true,
      vtextMinH: 8,
      vtextFromH: 9,
      vtextCount: 2,
      banners: true,
      alleyBlades: true,
    },
  ],
  ['brick', { shopScale: 0.68, bladeScale: 0.15, paint: true }],
  ['corridor', { media: true }],
]);

const signsByDistrict = new Map<DistrictKind, DistrictSigns>();

export function districtSigns(district: DistrictKind): DistrictSigns {
  let rules = signsByDistrict.get(district);
  if (!rules) signsByDistrict.set(district, (rules = resolveDistrictSigns(district)));
  return rules;
}

function resolveDistrictSigns(district: DistrictKind): DistrictSigns {
  if (isUnbuilt(district)) return DARK;
  const base = baseKindOf(district);
  // Kinds newer than the shared table fall back to midtown so they never go dark.
  const rules =
    base !== undefined && Object.hasOwn(DISTRICT_SIGNS, base)
      ? DISTRICT_SIGNS[base as keyof typeof DISTRICT_SIGNS]
      : MIDTOWN;
  const over = KIND_OVERRIDES.get(district);
  return over ? { ...rules, ...over } : rules;
}

export function zoneDelay(district: DistrictKind, rng: Rng): number {
  const [a, b] = districtSigns(district).zone;
  return rng.range(a, b);
}

// Sign rules only know the v2 forms; newer buildings archetypes sign like their closest one.
// (Window and blank-wall checks keep buildings' own baseArchetype.)
const SIGN_FORM: ReadonlyMap<string, BaseArchetype> = new Map<string, BaseArchetype>([
  ['taperTower', 'setbackTower'],
  ['mediaSlab', 'officeSlab'],
  ['lowOffice', 'officeSlab'],
  ['hanokRow', 'sangga'],
  ['palaceHall', 'pavilion'],
  ['brickWarehouse', 'sangga'],
  ['showroomBox', 'sangga'],
]);

export function signForm(b: BuildingSpec): BaseArchetype {
  const base = baseArchetype(b);
  return SIGN_FORM.get(base) ?? base;
}

export const TOWERS: ReadonlySet<BaseArchetype> = new Set([
  'setbackTower',
  'bracedTower',
  'cantileverTower',
  'twinTower',
]);
