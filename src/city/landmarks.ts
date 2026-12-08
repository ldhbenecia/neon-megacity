// Seoul landmarks beyond the tower fields (SEOUL.md 4.5): each is placed at its real relative
// spot on this map (anchored to map features, since the plan is compressed 1:6) so a viewer can
// tell where they are. Historic sites carry their real names; modern buildings are silhouettes
// only, under neutral place-based names (no brands, operators or logos). buildings draws each by
// its `kind`; `fallback` is the archetype used until a renderer knows the kind.
import type { Archetype, LandmarkId, LandmarkKind, Vec2 } from './types';

export interface LandmarkDef {
  id: LandmarkId;
  name: string;
  kind: LandmarkKind;
  /** Target centre; building landmarks search outward from it for a free spot. */
  at: Vec2;
  w: number;
  d: number;
  h: number;
  rotY: number;
  /** Archetype of the BuildingSpec (null: not a building, e.g. water features). */
  fallback: Archetype | null;
  /** Zone the landmark must stand in (where the real one is), when the search could leave it. */
  zone?: string;
}

export const LANDMARK_DEFS: readonly LandmarkDef[] = [
  // 여의도: the assembly hall with its dome at the island's west end.
  {
    id: 'yeouido-assembly',
    name: '국회의사당',
    kind: 'domeHall',
    at: { x: -1150, z: 300 },
    w: 70,
    d: 46,
    h: 40,
    rotY: 0,
    fallback: 'officeSlab',
    zone: 'yeouido',
  },
  // 동대문: the long curved silver hall by the old gate.
  {
    id: 'dongdaemun-plaza',
    name: '동대문 곡면 광장',
    kind: 'curvedHall',
    at: { x: 255, z: -712 },
    w: 120,
    d: 70,
    h: 28,
    rotY: 0,
    fallback: 'lowOffice',
  },
  {
    id: 'heunginjimun',
    name: '흥인지문',
    kind: 'cityGate',
    at: { x: 325, z: -665 },
    w: 26,
    d: 26,
    h: 14,
    rotY: Math.PI / 2,
    fallback: 'palaceHall',
  },
  {
    id: 'sungnyemun',
    name: '숭례문',
    kind: 'cityGate',
    at: { x: -395, z: -575 },
    w: 26,
    d: 12,
    h: 14,
    rotY: 0.6,
    fallback: 'palaceHall',
  },
  // The old station hall (brick, central dome) beside the modern station.
  {
    id: 'seoul-station',
    name: '옛 서울역',
    kind: 'stationHall',
    at: { x: -445, z: -525 },
    w: 50,
    d: 24,
    h: 22,
    rotY: 0,
    fallback: 'lowOffice',
  },
  // 종로: the tall office tower whose crown is an open ring.
  {
    id: 'jongno-tower',
    name: '종로 링타워',
    kind: 'ringTower',
    at: { x: -100, z: -650 },
    w: 34,
    d: 34,
    h: 133,
    rotY: 0,
    fallback: 'cylinderTower',
  },
  // 삼성: the low, long convention centre at 테헤란로's east end.
  {
    id: 'yeongdong-hall',
    name: '영동 전시장',
    kind: 'convention',
    at: { x: 990, z: 545 },
    w: 140,
    d: 70,
    h: 30,
    rotY: 0,
    fallback: 'officeSlab',
  },
  // Stadiums: 상암 (west, north bank) and 잠실 (south bank, west of the tower).
  {
    id: 'sangam-stadium',
    name: '상암 경기장',
    kind: 'stadium',
    at: { x: -1350, z: -900 },
    w: 110,
    d: 90,
    h: 40,
    rotY: 0,
    fallback: 'lowOffice',
  },
  {
    id: 'jamsil-stadium',
    name: '잠실 종합운동장',
    kind: 'stadium',
    at: { x: 1180, z: 430 },
    w: 110,
    d: 90,
    h: 40,
    rotY: 0,
    fallback: 'lowOffice',
  },
  // Water features: the floating pavilions by 반포대교, and 석촌호수 south of the 잠실 tower.
  {
    id: 'banpo-floating',
    name: '반포 수상섬',
    kind: 'floatingIslands',
    at: { x: 25, z: 440 },
    w: 80,
    d: 30,
    h: 14,
    rotY: 0,
    fallback: null,
  },
  {
    id: 'seokchon-lake',
    name: '석촌호수',
    kind: 'lake',
    at: { x: 1700, z: 545 },
    w: 170,
    d: 60,
    h: 0,
    rotY: 0,
    fallback: null,
  },
];

/**
 * Footprints reserved before streets are laid out (buildings and the lake; the floating pavilions
 * are on the water): grid streets go around them and only the landmark itself is built inside.
 */
export const LANDMARK_KEEPOUT = LANDMARK_DEFS.filter((d) => d.kind !== 'floatingIslands');
