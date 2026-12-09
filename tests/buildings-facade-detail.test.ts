import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DETAIL_FADE_S, DETAIL_URL, detailWanted, easeDetail } from '../src/buildings/facadeDetail';

describe('facade detail textures', () => {
  it('loads only on the high and medium tiers', () => {
    expect(detailWanted('high')).toBe(true);
    expect(detailWanted('medium')).toBe(true);
    expect(detailWanted('low')).toBe(false);
    expect(detailWanted('ci')).toBe(false);
  });

  it('fades in and out over DETAIL_FADE_S without overshoot', () => {
    let mix = 0;
    for (let i = 0; i < 10; i++) mix = easeDetail(mix, 1, DETAIL_FADE_S / 4);
    expect(mix).toBe(1);
    expect(easeDetail(0, 1, DETAIL_FADE_S / 2)).toBeCloseTo(0.5);
    expect(easeDetail(0.5, 0, DETAIL_FADE_S)).toBe(0);
    expect(easeDetail(0.3, 1, -1)).toBe(0.3);
  });

  it('ships the texture with a license entry', () => {
    const file = DETAIL_URL.replace(/^assets\//, '');
    expect(existsSync(`public/${DETAIL_URL}`)).toBe(true);
    expect(readFileSync('public/assets/LICENSES.md', 'utf8')).toContain(file);
  });
});
