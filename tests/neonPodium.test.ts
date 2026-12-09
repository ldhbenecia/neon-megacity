import { describe, expect, it } from 'vitest';
import { LAYOUT, buildingFaces } from '../src/city/layout';
import { planPodiums } from '../src/buildings/megaworks';
import { buildCatalog } from '../src/neon/catalog';
import { placeSigns, podiumDecks } from '../src/neon/placement';
import { planStreet } from '../src/neon/streetPlan';

describe('neon around sky podiums', () => {
  const pods = planPodiums(LAYOUT);
  const decks = podiumDecks(pods);
  const cat = buildCatalog(LAYOUT);
  const street = planStreet(LAYOUT, cat, 0.15);
  const faces = LAYOUT.buildings.map((b) => buildingFaces(b));
  const P = placeSigns(LAYOUT, faces, cat, { reserved: street.flats.length, decks });

  it('maps every podium member to its deck', () => {
    expect(pods.length).toBeGreaterThan(0);
    for (const p of pods)
      for (const id of p.members) expect(decks.get(id)).toContainEqual([p.y0, p.y1]);
  });

  it('keeps tower rings out of the deck they pierce', () => {
    for (const r of P.rings) {
      for (const [y0, y1] of decks.get(r.building) ?? []) {
        expect(r.y + r.h / 2 <= y0 || r.y - r.h / 2 >= y1).toBe(true);
      }
    }
  });
});
