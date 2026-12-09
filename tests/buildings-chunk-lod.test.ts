import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import type { Ctx } from '../src/core/types';
import { GeoBuilder } from '../src/buildings/builder';
import { createChunkLods } from '../src/buildings/chunkLod';
import { plain } from '../src/buildings/shapes';
import type { Chunk } from '../src/buildings/chunks';

const chunk = (x: number): Chunk => ({
  i: x,
  j: 0,
  o: { x, z: 0 },
  l1: new GeoBuilder(x, 0),
  l2: new GeoBuilder(x, 0),
  lod0: [(b) => b.box(x, 0, 0, 2, 2, 2, 0, plain(0x808080, 0.5))],
});

function setup(): { lods: ReturnType<typeof createChunkLods>; group: THREE.Group } {
  const camera = new THREE.PerspectiveCamera();
  camera.position.set(0, 10, 0);
  camera.updateMatrixWorld();
  const ctx = {
    camera,
    env: { quality: 'high' },
    onQuality: () => () => undefined,
    requestShadowUpdate: () => undefined,
  } as unknown as Ctx; // createChunkLods가 쓰는 필드만 채운 시험용 ctx
  const group = new THREE.Group();
  const m = new THREE.MeshBasicMaterial();
  const lods = createChunkLods(ctx, group, [chunk(0), chunk(5000)], m, m, false, 100);
  return { lods, group };
}

describe('late LOD0 detail', () => {
  it('adds a part to the nearest chunk and rebuilds its LOD0', () => {
    const { lods } = setup();
    expect(lods.lod0Count()).toBe(1);
    let drawn = 0;
    expect(lods.addLod0(10, 0, () => drawn++)).toBe(true);
    expect(lods.lod0Count()).toBe(0);
    lods.update(Infinity);
    expect(lods.lod0Count()).toBe(1);
    expect(drawn).toBe(1);
  });

  it('refuses points far from every chunk', () => {
    const { lods } = setup();
    expect(lods.addLod0(2500, 0, () => undefined)).toBe(false);
  });
});
