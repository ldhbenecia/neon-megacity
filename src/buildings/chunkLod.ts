import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { GeoBuilder } from './builder';
import type { Chunk } from './chunks';
import {
  LOD0_KEEP,
  LOD0_RELEASE_FACTOR,
  lod0Job,
  pickLevel,
  type Level,
  type Lod0Job,
} from './lod';
import { lodDistancesFor, LOD_HYSTERESIS } from './params';

interface ChunkLod {
  o: Chunk['o'];
  lod0: Chunk['lod0']; // 다 만든 LOD1/2 빌더를 붙잡지 않도록 Chunk 전체는 들고 있지 않음
  group: THREE.Group;
  pos: THREE.Vector3;
  l1: THREE.Object3D;
  l2: THREE.Object3D;
  l0: THREE.Object3D | null; // null: 아직 안 만듦, 지오메트리 없는 Object3D: 만들었지만 빈 청크
  level: Level;
}

export interface ChunkLods {
  /** Levels, visibility, LOD0 release and at most one time-sliced LOD0 job per frame. */
  update(budgetMs: number): void;
  /** 1 while a chunk in LOD0 range still shows LOD1 (screenshots wait for 0). */
  pending: () => number;
  lod0Count: () => number;
  triangles: { l1: number; l2: number };
  dispose(): void;
}

export function createChunkLods(
  ctx: Ctx,
  parent: THREE.Group,
  chunks: readonly Chunk[],
  facade: THREE.Material,
  facadeNear: THREE.Material,
  ci: boolean,
): ChunkLods {
  const geometries: THREE.BufferGeometry[] = [];
  const triangles = [0, 0];
  const makeMesh = (g: THREE.BufferGeometry | null, level: Level): THREE.Object3D => {
    if (!g) return new THREE.Object3D();
    const mesh = new THREE.Mesh(g, level === 0 ? facadeNear : facade);
    mesh.castShadow = true;
    mesh.receiveShadow = level < 2;
    mesh.matrixAutoUpdate = false;
    return mesh;
  };
  let distances = lodDistancesFor(ctx.env.quality);
  const lods: ChunkLod[] = chunks.map((chunk) => {
    const group = new THREE.Group();
    group.name = `chunk ${chunk.i},${chunk.j}`;
    group.position.set(chunk.o.x, 0, chunk.o.z);
    const built = [chunk.l1.build(), chunk.l2.build()];
    built.forEach((g, k) => {
      if (!g) return;
      geometries.push(g);
      triangles[k] = (triangles[k] ?? 0) + (g.index ? g.index.count / 3 : 0);
    });
    const l1 = makeMesh(built[0] ?? null, 1);
    const l2 = makeMesh(built[1] ?? null, 2);
    l2.visible = false;
    group.add(l1, l2);
    group.updateMatrix();
    group.matrixAutoUpdate = false;
    group.traverse((o2) => o2.updateMatrix());
    group.updateMatrixWorld(true);
    const { o, lod0 } = chunk;
    return { o, lod0, group, pos: group.position.clone(), l1, l2, l0: null, level: 1 };
  });
  for (const c of lods) parent.add(c.group);

  let lod0Count = 0;
  // Casters that appear or vanish ask lighting to redraw the shadow map.
  const shadowsChanged = (): void => ctx.requestShadowUpdate();
  const attachLod0 = (c: ChunkLod, g: THREE.BufferGeometry | null): void => {
    const obj = makeMesh(g, 0);
    obj.visible = false;
    c.group.add(obj);
    obj.updateMatrixWorld(true);
    c.l0 = obj;
    lod0Count++;
    shadowsChanged();
  };
  const releaseLod0 = (c: ChunkLod): void => {
    if (!c.l0) return;
    c.group.remove(c.l0);
    if (c.l0 instanceof THREE.Mesh) (c.l0.geometry as THREE.BufferGeometry).dispose();
    c.l0 = null;
    lod0Count--;
    shadowsChanged();
  };
  // Tier changes come from the frame-time controller; dropping to a tier without LOD0 releases
  // every LOD0 at once so the shadow map is redrawn once, not once per frame.
  const offQuality = ctx.onQuality((q) => {
    distances = lodDistancesFor(q);
    if (distances[1] === 0) {
      job = null;
      for (const c of lods) releaseLod0(c);
    }
  });
  const newJob = (c: ChunkLod): Lod0Job => lod0Job(new GeoBuilder(c.o.x, c.o.z), c.lod0);
  let job: { c: ChunkLod; job: Lod0Job } | null = null;
  let warm: ChunkLod | null = null; // 부팅 컴파일용으로만 만든 LOD0, 먼 LOD0처럼 해제
  let pending = 0;

  const camPos = new THREE.Vector3();
  const update = (budgetMs: number): void => {
    ctx.camera.getWorldPosition(camPos);
    let nearest: ChunkLod | null = null;
    let nearestD = Infinity;
    let farthest: ChunkLod | null = null;
    const noLod0 = distances[1] === 0;
    let farthestD = noLod0 ? -1 : distances[1] * LOD0_RELEASE_FACTOR;
    for (const c of lods) {
      // Same metric as THREE.LOD: distance over zoom (the rig keeps zoom at 1; fov changes instead).
      const d = camPos.distanceTo(c.pos) / ctx.camera.zoom;
      c.level = pickLevel(d, c.level, distances, LOD_HYSTERESIS);
      if (c.l0 && d > farthestD) {
        farthest = c;
        farthestD = d;
      }
      if (c.level === 0 && !c.l0 && d < nearestD) {
        nearest = c;
        nearestD = d;
      }
      const shown = c.level === 0 && !c.l0 ? 1 : c.level;
      if (c.l0) c.l0.visible = shown === 0;
      c.l1.visible = shown === 1;
      c.l2.visible = shown === 2;
    }
    // Tiers without LOD0 release every built one (one per frame); otherwise keep a small cache.
    if (farthest && (noLod0 || lod0Count > LOD0_KEEP)) releaseLod0(farthest);
    // The boot-compile LOD0 has done its job once the first frame runs (after the compile stage).
    if (warm) {
      if (warm.level !== 0) releaseLod0(warm);
      warm = null;
    }
    pending = job || nearest ? 1 : 0;
    if (job && job.c.level !== 0) job = null;
    if (!job && nearest) job = { c: nearest, job: newJob(nearest) };
    if (!job) return;
    const g = job.job.step(performance.now() + budgetMs);
    if (g === undefined) return;
    attachLod0(job.c, g);
    job = null;
  };
  // Boot: LOD0 for the chunks around the starting camera at once, so the first view is final and
  // the near (interior-mapped) facade program is compiled with the rest during the boot stage.
  for (let k = 0; k < lods.length && !ci; k++) {
    update(Infinity);
    if (!lods.some((c) => c.level === 0 && !c.l0)) break;
  }
  update(0);
  // A far start pose has no LOD0 yet: build the nearest chunk's anyway and leave it visible for
  // the boot compile; the first update hides it again.
  if (!ci && lod0Count === 0) {
    let first: ChunkLod | null = null;
    for (const c of lods) {
      if (!first || camPos.distanceTo(c.pos) < camPos.distanceTo(first.pos)) first = c;
    }
    if (first) {
      attachLod0(first, newJob(first).step(Infinity) ?? null);
      if (first.l0) first.l0.visible = true;
      warm = first;
    }
  }

  return {
    update,
    pending: () => pending,
    lod0Count: () => lod0Count,
    triangles: { l1: triangles[0] ?? 0, l2: triangles[1] ?? 0 },
    dispose() {
      offQuality();
      for (const g of geometries) g.dispose();
      for (const c of lods) releaseLod0(c);
    },
  };
}
