import { LAYOUT, type BuildingSpec, type Layout } from '../city/layout';

// String keys: newer layouts may add archetypes or kinds before ux learns them.
export const ARCHETYPE_KO: Readonly<Record<string, string>> = {
  setbackTower: '셋백 타워',
  cylinderTower: '원통 타워',
  bracedTower: '브레이싱 타워',
  cantileverTower: '캔틸레버 타워',
  twinTower: '쌍둥이 타워',
  officeSlab: '업무 빌딩',
  sangga: '상가 건물',
  apartmentSlab: '판상형 아파트',
  hillHouse: '산동네 주택',
  warehouse: '창고',
  pavilion: '강변 매점',
  taperTower: '테이퍼 타워',
  mediaSlab: '미디어 슬래브',
  lowOffice: '저층 업무',
  hanokRow: '기와 상가',
  palaceHall: '전각',
  brickWarehouse: '벽돌 창고',
  showroomBox: '쇼룸',
};

export const DISTRICT_KO: Readonly<Record<string, string>> = {
  core: '도심',
  midtown: '업무지구',
  sangga: '상가',
  hillside: '산동네',
  apartment: '아파트 단지',
  industrial: '공업지역',
  riverside: '강변',
  megacore: '고층 중심',
  corridor: '간선 업무축',
  oldtown: '옛 도심',
  palace: '궁궐',
  brick: '벽돌 창고가',
  nightlife: '유흥가',
  showroom: '쇼룸 거리',
  campus: '대학 캠퍼스',
  park: '공원',
};

export const ARCHETYPE_FALLBACK = '건물';

export const DISTRICT_FALLBACK = '구역';

const own = (table: Readonly<Record<string, string>>, key: string): string | undefined =>
  Object.hasOwn(table, key) ? table[key] : undefined;

export function archetypeLabel(archetype: string): string {
  return own(ARCHETYPE_KO, archetype) ?? ARCHETYPE_FALLBACK;
}

/** Palace buildings name their part (gate, pavilion) rather than the generic 전각. */
const PALACE_PART_KO: Readonly<Record<string, string>> = { gate: '문', pavilion: '정자' };

export function buildingKindLabel(b: Pick<BuildingSpec, 'archetype' | 'tags'>): string {
  const part = b.tags.palacePart;
  return (part && own(PALACE_PART_KO, part)) || archetypeLabel(b.archetype);
}

export function zoneLabel(L: Pick<Layout, 'districts'>, zoneId: string, kind: string): string {
  const name = L.districts.find((z) => z.id === zoneId)?.name;
  return name || own(DISTRICT_KO, kind) || DISTRICT_FALLBACK;
}

export interface CardInfo {
  zone: string;
  name: string;
  sub: string;
  height: string;
  floors: string;
  archetype: string;
}

export function buildingCard(b: BuildingSpec, L: Pick<Layout, 'districts'> = LAYOUT): CardInfo {
  const zone = zoneLabel(L, b.zoneId, b.district);
  const sub: string[] = [];
  if (b.tags.corp) sub.push(b.tags.corp);
  if (b.tags.complex) sub.push(b.tags.dong ? `${b.tags.complex} ${b.tags.dong}동` : b.tags.complex);
  else if (b.tags.dong) sub.push(`${b.tags.dong}동`);
  if (b.tags.cross) sub.push('옥상 십자가');
  return {
    zone: zone.toUpperCase(),
    name: b.tags.name,
    sub: sub.join(' · '),
    height: `${Math.round(b.h + b.spireH)} m`,
    floors: `${b.floors}층`,
    archetype: buildingKindLabel(b),
  };
}
