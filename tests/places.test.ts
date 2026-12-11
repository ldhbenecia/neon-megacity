import { describe, expect, it } from 'vitest';
import { LAYOUT, placeAt, zoneAt } from '../src/city/layout';
import { buildingCard } from '../src/ux/cardInfo';

const landmark = (id: string) => LAYOUT.landmarks.find((l) => l.id === id)!;

describe('places', () => {
  it('names 숭례문 and 서울역 inside their district', () => {
    for (const [id, name] of [
      ['sungnyemun', '숭례문'],
      ['seoul-station', '서울역'],
    ] as const) {
      const lm = landmark(id);
      expect(placeAt(LAYOUT, lm.x, lm.z)?.name, id).toBe(name);
      expect(zoneAt(lm.x, lm.z).name).not.toBe(name);
    }
    expect(placeAt(LAYOUT, 0, 0)).toBeNull();
  });

  it('shows the place on nearby building cards but keeps the zone on the landmark itself', () => {
    const station = landmark('seoul-station');
    const self = LAYOUT.buildings[station.buildingId!]!;
    expect(buildingCard(self).zone).not.toBe('서울역');
    const near = LAYOUT.buildings.find(
      (b) => !b.tags.landmark && placeAt(LAYOUT, b.x, b.z)?.landmark === 'seoul-station',
    );
    if (near) expect(buildingCard(near).zone).toBe('서울역');
  });

  it('keeps places plain data', () => {
    expect(structuredClone(LAYOUT.places)).toEqual(LAYOUT.places);
  });
});
