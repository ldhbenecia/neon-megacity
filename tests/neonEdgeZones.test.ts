import { describe, expect, it } from 'vitest';
import { LAYOUT, buildingFaces } from '../src/city/layout';
import { buildCatalog } from '../src/neon/catalog';
import { MAGOK_CAMPUS, campusKey } from '../src/neon/content';
import { placeSigns } from '../src/neon/placement';
import { planStreet } from '../src/neon/streetPlan';

describe('neon in the west and east edge zones', () => {
  const cat = buildCatalog(LAYOUT);
  const street = planStreet(LAYOUT, cat, 0.15);
  const P = placeSigns(
    LAYOUT,
    LAYOUT.buildings.map((b) => buildingFaces(b)),
    cat,
    { reserved: street.flats.length },
  );
  const zoneOf = (id: number): string => LAYOUT.buildings[id]?.zoneId ?? '';
  const inZone = <T extends { building: number }>(list: readonly T[], z: string): T[] =>
    list.filter((s) => zoneOf(s.building) === z);
  const key = (cell: number): string => cat.cells[cell]?.key ?? '';

  it('keeps apartment zones to their Hangul complex crowns', () => {
    for (const z of ['gangseo', 'gangdong']) {
      expect(inZone(P.tubes, z)).toEqual([]);
      expect(inZone(P.screens, z)).toEqual([]);
      for (const f of inZone(P.flats, z)) {
        if (f.kind === 'crown') expect(key(f.cell)).toMatch(/^[가-힣a-zA-Z ]+\d+단지$/);
        else expect(f.y).toBeLessThan(12); // 단지 상가의 눈높이 간판만
      }
    }
  });

  it('gives Magok a few research campus crowns and almost no tubes', () => {
    const campus = new Set(MAGOK_CAMPUS.map((c) => campusKey(c.name)));
    const flats = inZone(P.flats, 'magok');
    const crowns = flats.filter((f) => campus.has(key(f.cell)));
    expect(crowns.length).toBeGreaterThanOrEqual(1);
    expect(crowns.length).toBeLessThanOrEqual(8);
    expect(inZone(P.tubes, 'magok').length).toBeLessThanOrEqual(3);
  });

  it('keeps campus crowns out of the random crown pool and other zones', () => {
    const campusCells = cat.cells.flatMap((c, i) => (c.key.startsWith('campus:') ? [i] : []));
    expect(campusCells).toHaveLength(MAGOK_CAMPUS.length);
    for (const i of campusCells) expect(cat.byKind.crown).not.toContain(i);
    for (const f of P.flats)
      if (key(f.cell).startsWith('campus:')) expect(zoneOf(f.building)).toBe('magok');
  });
});
