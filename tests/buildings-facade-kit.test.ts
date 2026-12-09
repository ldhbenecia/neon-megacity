import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../src/city/layout';
import { emitKit, planKits } from '../src/buildings/facadeKit';
import { GeoBuilder } from '../src/buildings/builder';
import { windingAgreement } from './buildings-helpers';

const kits = planKits(LAYOUT, new Set());

describe('facade kit', () => {
  it('spreads every kind deterministically and skips landmarks', () => {
    for (const kind of ['exo', 'seams', 'lift', 'ducts'] as const)
      expect(kits.some((k) => k.kind === kind)).toBe(true);
    expect(planKits(LAYOUT, new Set())).toEqual(kits);
    for (const k of kits) expect(LAYOUT.buildings[k.id]!.tags.landmark).toBeUndefined();
  });

  it('honours the skip set', () => {
    const skip = new Set(kits.slice(0, 5).map((k) => k.id));
    expect(planKits(LAYOUT, skip).some((k) => skip.has(k.id))).toBe(false);
  });

  it('emits outward-facing geometry', () => {
    for (const k of kits.filter((_, i) => i % 7 === 0)) {
      const b = LAYOUT.buildings[k.id]!;
      const g = new GeoBuilder(b.x, b.z);
      emitKit(g, b, k);
      expect(windingAgreement(g.build()!), k.kind).toBeGreaterThan(0.99);
    }
  });
});
