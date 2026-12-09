import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../src/city/layout';
import { swarmAnchor, DRONE_MAX_W } from '../src/neon/droneSwarm';
import { SKY_HOLO_ZONES, skyHoloSpots } from '../src/neon/skyHolo';

describe('sky holograms', () => {
  const spots = skyHoloSpots(LAYOUT);

  it('puts one or two per megatower district', () => {
    for (const z of SKY_HOLO_ZONES) {
      const n = spots.filter((s) => s.zoneId === z.zoneId).length;
      expect(n).toBeGreaterThanOrEqual(1);
      expect(n).toBeLessThanOrEqual(2);
    }
  });

  it('keeps columns clear of every building that reaches their height', () => {
    for (const s of spots.filter((x) => x.kind === 'column')) {
      for (const b of LAYOUT.buildings) {
        if (b.baseY + b.h < s.y) continue;
        const gap = Math.hypot(b.x - s.x, b.z - s.z) - Math.hypot(b.w, b.d) / 2;
        expect(gap).toBeGreaterThan(s.r + 10);
      }
    }
  });

  it('wraps bands around the tower and stays below its roof', () => {
    for (const s of spots.filter((x) => x.kind === 'band')) {
      const top = LAYOUT.buildings.find((b) => b.x === s.x && b.z === s.z);
      expect(top).toBeDefined();
      if (!top) continue;
      expect(s.r).toBeGreaterThan(Math.hypot(top.w, top.d) / 2);
      expect(s.y + s.rise + s.h).toBeLessThan(top.baseY + top.h);
    }
  });

  it('keeps every hologram clear of landmarks, with room for their shapes to outgrow the spec', () => {
    const SPARE = 30; // m, 랜드마크 형태가 스펙 발자국보다 커져도 닿지 않게
    for (const s of spots) {
      for (const m of LAYOUT.landmarks) {
        if (s.kind === 'band' && m.buildingId !== null && LAYOUT.buildings[m.buildingId]?.x === s.x)
          continue; // 띠는 자기 타워를 감싼다
        if (m.h + 20 < s.y) continue; // 홀로그램 높이에 닿지 않는 낮은 랜드마크(호수, 경기장)
        const reach = Math.max(Math.hypot(m.w, m.d) / 2, 10);
        expect(Math.hypot(s.x - m.x, s.z - m.z) - reach - s.r).toBeGreaterThan(SPARE);
      }
    }
  });

  it('stays away from the drone show over the river', () => {
    const a = swarmAnchor(LAYOUT);
    for (const s of spots) expect(Math.hypot(s.x - a.x, s.z - a.z)).toBeGreaterThan(DRONE_MAX_W);
  });

  it('writes column text in Hangul', () => {
    for (const s of spots.filter((x) => x.kind === 'column')) expect(s.text).toMatch(/^[가-힣]+$/);
  });
});
