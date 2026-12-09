import { describe, expect, it } from 'vitest';
import { LAYOUT } from '../src/city/layout';
import { createRng } from '../src/core/random';
import {
  DRONE_MAX_H,
  DRONE_MAX_W,
  placeFormation,
  sampleMask,
  scatterCloud,
  swarmAnchor,
} from '../src/neon/droneSwarm';

const W = 20;
const H = 10;
const mask = new Uint8Array(W * H);
for (let y = 2; y < 8; y++) for (let x = 4; x < 16; x++) mask[y * W + x] = 255;

describe('drone swarm', () => {
  it('samples only filled pixels, centered and one unit tall', () => {
    const uv = sampleMask(mask, W, H, 50, createRng(1));
    let minV = Infinity;
    let maxV = -Infinity;
    for (let k = 0; k < uv.length; k += 2) {
      expect(Math.abs(uv[k]!)).toBeLessThanOrEqual(1.01);
      minV = Math.min(minV, uv[k + 1]!);
      maxV = Math.max(maxV, uv[k + 1]!);
    }
    expect(maxV - minV).toBeLessThanOrEqual(1);
    expect(Math.abs(maxV + minV)).toBeLessThan(0.2);
  });

  it('is deterministic for a seed and handles an empty mask', () => {
    expect(sampleMask(mask, W, H, 30, createRng(7))).toEqual(
      sampleMask(mask, W, H, 30, createRng(7)),
    );
    expect(Array.from(sampleMask(new Uint8Array(4), 2, 2, 3, createRng(1)))).toEqual([
      0, 0, 0, 0, 0, 0,
    ]);
  });

  it('hangs the formation over the river within the size limits', () => {
    const a = swarmAnchor(LAYOUT);
    expect(a.y).toBeGreaterThan(LAYOUT.river.waterY + 50);
    expect(Math.hypot(a.tx, a.tz)).toBeCloseTo(1, 5);
    const pts = placeFormation(sampleMask(mask, W, H, 80, createRng(2)), a);
    for (let i = 0; i < pts.length; i += 3) {
      expect(Math.hypot(pts[i]! - a.x, pts[i + 2]! - a.z)).toBeLessThanOrEqual(
        DRONE_MAX_W / 2 + 1e-6,
      );
      expect(Math.abs(pts[i + 1]! - a.y)).toBeLessThanOrEqual(DRONE_MAX_H / 2 + 1e-6);
      expect(pts[i + 1]!).toBeGreaterThan(LAYOUT.river.waterY + 20);
    }
    const cloud = scatterCloud(100, a, createRng(3));
    for (let i = 0; i < cloud.length; i += 3)
      expect(cloud[i + 1]!).toBeGreaterThan(LAYOUT.river.waterY + 20);
  });
});
