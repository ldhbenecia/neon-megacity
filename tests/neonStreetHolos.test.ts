import { describe, expect, it } from 'vitest';
import { LAYOUT, buildingFaces, districtAt, surfaceHeight } from '../src/city/layout';
import { buildCatalog } from '../src/neon/catalog';
import { placeSigns } from '../src/neon/placement';
import { STREET_HOLO_LIFT, STREET_HOLO_MAX } from '../src/neon/streetHolos';
import { planStreet } from '../src/neon/streetPlan';

const faces = LAYOUT.buildings.map((b) => buildingFaces(b));
const cat = buildCatalog(LAYOUT);
const street = planStreet(LAYOUT, cat, 0.15);
const P = placeSigns(LAYOUT, faces, cat, { reserved: street.flats.length, sidewalkH: 0.15 });
const low = P.holos.filter((h) => h.size < 5);

describe('street holograms', () => {
  it('float at eye level in busy districts only', () => {
    expect(low.length).toBeGreaterThan(10);
    expect(low.length).toBeLessThanOrEqual(STREET_HOLO_MAX);
    const busy = new Set(['nightlife', 'corridor', 'megacore', 'showroom']);
    for (const h of low) {
      expect(busy.has(districtAt(h.x, h.z))).toBe(true);
      const bottom = h.y - h.size / 2 - surfaceHeight(h.x, h.z);
      expect(bottom).toBeGreaterThan(STREET_HOLO_LIFT - 0.5);
      expect(bottom).toBeLessThan(STREET_HOLO_LIFT + 1.5);
    }
  });

  it('cover more than one district', () => {
    expect(new Set(low.map((h) => districtAt(h.x, h.z))).size).toBeGreaterThanOrEqual(3);
  });
});
