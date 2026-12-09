import { describe, expect, it } from 'vitest';
import { LAYOUT, buildingContaining } from '../src/city/layout';
import { MAX_SPANS, SPAN_GAP, WALK_Y, emitSpan, planSkyworks } from '../src/buildings/skyworks';
import { GeoBuilder } from '../src/buildings/builder';

const spans = planSkyworks(LAYOUT);
const zoneOf = (id: number): string => LAYOUT.buildings[id]!.zoneId;

describe('skyworks', () => {
  it('spreads walks, decks and gates over several districts, deterministically', () => {
    expect(spans.length).toBeGreaterThanOrEqual(20);
    expect(spans.length).toBeLessThanOrEqual(MAX_SPANS);
    expect(new Set(spans.map((s) => zoneOf(s.a))).size).toBeGreaterThanOrEqual(4);
    expect(new Set(spans.map((s) => s.kind))).toEqual(new Set(['walk', 'deck', 'gate']));
    const gateZones = spans.filter((s) => s.kind === 'gate').map((s) => zoneOf(s.a));
    expect(new Set(gateZones).size).toBe(gateZones.length);
    expect(planSkyworks(LAYOUT)).toEqual(spans);
  });

  it('stays below both tower tops with a sane span, walks and decks at 100–300 m', () => {
    for (const s of spans) {
      const A = LAYOUT.buildings[s.a]!;
      const B = LAYOUT.buildings[s.b]!;
      expect(s.y1).toBeLessThan(Math.min(A.baseY + A.h, B.baseY + B.h));
      const len = Math.hypot(s.bx - s.ax, s.bz - s.az);
      expect(len).toBeGreaterThan(SPAN_GAP[0]);
      expect(len).toBeLessThan(SPAN_GAP[1] + 2);
      if (s.kind !== 'gate') {
        expect(s.y0 - Math.max(A.baseY, B.baseY)).toBeGreaterThanOrEqual(WALK_Y[0] - 1e-6);
      }
    }
  });

  it('never runs through a third building', () => {
    for (const s of spans) {
      for (let f = 0.1; f < 0.95; f += 0.1) {
        const x = s.ax + (s.bx - s.ax) * f;
        const z = s.az + (s.bz - s.az) * f;
        const hit = buildingContaining(LAYOUT, x, (s.y0 + s.y1) / 2, z);
        expect(hit === null || hit === s.a || hit === s.b, `${s.a}-${s.b}`).toBe(true);
      }
    }
  });

  it('emits geometry for every kind', () => {
    for (const kind of ['walk', 'deck', 'gate'] as const) {
      const s = spans.find((x) => x.kind === kind)!;
      const g = new GeoBuilder(s.ax, s.az);
      emitSpan(g, s);
      expect(g.vertexCount).toBeGreaterThan(0);
    }
  });
});
