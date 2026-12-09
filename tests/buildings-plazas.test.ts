import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../src/city/layout';
import { emitPlaza, planPlazas } from '../src/buildings/plazas';
import { GeoBuilder } from '../src/buildings/builder';
import { buildSidewalks } from '../src/buildings/roads';
import { windingAgreement } from './buildings-helpers';

const plazas = planPlazas(LAYOUT);

describe('open-lot plazas', () => {
  it('fills every open block with a plaza that fits its district', () => {
    const open = LAYOUT.blocks.filter((b) => b.open && Math.min(b.w, b.d) >= 8);
    expect(plazas.map((p) => p.block)).toEqual(open.map((b) => b.id));
    expect(planPlazas(LAYOUT)).toEqual(plazas);
    for (const p of plazas) {
      const d = LAYOUT.blocks[p.block]!.district;
      if (d === 'apartment') expect(p.kind).toBe('park');
      if (d === 'midtown') expect(['sunken', 'media']).toContain(p.kind);
    }
    expect(new Set(plazas.map((p) => p.kind)).size).toBeGreaterThanOrEqual(3);
  });

  it('emits outward-facing geometry within a vertex budget', () => {
    let total = 0;
    for (const p of plazas) {
      const b = LAYOUT.blocks[p.block]!;
      const g = new GeoBuilder(b.x, b.z);
      emitPlaza(g, b, p);
      total += g.vertexCount;
      const geo = g.build();
      if (geo) expect(windingAgreement(geo), p.kind).toBeGreaterThan(0.99);
    }
    expect(total).toBeLessThan(250_000);
  });

  it('paves open blocks with the sidewalk slab', () => {
    const geo = buildSidewalks(LAYOUT);
    const pos = geo.getAttribute('position');
    const b = LAYOUT.blocks.find((x) => x.open && x.district === 'midtown')!;
    const c = Math.cos(b.rotY);
    const sn = Math.sin(b.rotY);
    const corner = {
      x: b.x + (c * b.w) / 2 + (sn * b.d) / 2,
      z: b.z - (sn * b.w) / 2 + (c * b.d) / 2,
    };
    let hit = false;
    for (let i = 0; i < pos.count && !hit; i++)
      hit = Math.hypot(pos.getX(i) - corner.x, pos.getZ(i) - corner.z) < 0.05;
    expect(hit).toBe(true);
  });
});
