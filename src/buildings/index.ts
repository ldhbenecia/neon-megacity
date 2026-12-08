import * as THREE from 'three';
import { unpackGeometry } from '../core/packedGeometry';
import { takePrebuilt } from '../core/prebuilt';
import { buildingTop } from '../city/layout';
import { NIGHT_FILL_AMBIENT } from '../core/palette';
import type { BuildingsApi, CityModuleInstance, Ctx } from '../core/types';
import { LOD0_BUDGET_MS } from './lod';
import { apiFaces } from './archetypes';
import { createFacadeMaterial, createFacadeUniforms } from './facadeMaterial';
import { chunkGrid } from './params';
import { ROAD_Y, SIDEWALK_H, buildRoads, buildSidewalks } from './roads';
import { createWetMaterial, puddleTexture } from './wetSurface';
import { streetTest, collectChunks } from './chunks';
import { createChunkLods } from './chunkLod';

function streetSurfaces(LAYOUT: Ctx['LAYOUT']) {
  const pre = takePrebuilt('buildings', LAYOUT);
  const puddle = puddleTexture(LAYOUT.seed, pre?.puddle);
  const wet = { value: 0.55 };
  const puddleNight = { value: 1 };
  const roadMat = createWetMaterial('road', puddle, wet, puddleNight, 0.6);
  const walkMat = createWetMaterial('sidewalk', puddle, wet, puddleNight, 0.7);
  const roadGeo = pre ? unpackGeometry(pre.roads) : buildRoads(LAYOUT);
  const walkGeo = pre ? unpackGeometry(pre.walks) : buildSidewalks(LAYOUT);
  const roads = new THREE.Mesh(roadGeo, roadMat);
  roads.name = 'roads';
  roads.receiveShadow = true;
  const walks = new THREE.Mesh(walkGeo, walkMat);
  walks.name = 'sidewalks';
  walks.receiveShadow = true;
  return {
    meshes: [roads, walks] as const,
    roadMat,
    walkMat,
    wet,
    puddleNight,
    dispose(): void {
      roadGeo.dispose();
      walkGeo.dispose();
      roadMat.dispose();
      walkMat.dispose();
      puddle.dispose();
    },
  };
}

export function init(ctx: Ctx): CityModuleInstance {
  const { scene, LAYOUT, CITY, env, gui } = ctx;
  const group = new THREE.Group();
  group.name = 'buildings';
  scene.add(group);

  const onStreet = streetTest(LAYOUT.roads);
  const chunks = collectChunks(LAYOUT, chunkGrid(LAYOUT, CITY.chunkSize), onStreet);
  // CI tier (SwiftShader, fixed at boot): no LOD0 detail and no interior-mapped facade program.
  const ci = env.quality === 'ci';

  const uniforms = createFacadeUniforms();
  const facade = createFacadeMaterial(uniforms, false);
  const facadeNear = ci ? facade : createFacadeMaterial(uniforms, true);
  const lods = createChunkLods(ctx, group, chunks, facade, facadeNear, ci);
  const info = {
    chunks: chunks.length,
    'tris LOD1': lods.triangles.l1,
    'tris LOD2': lods.triangles.l2,
    'LOD0 chunks': 0,
  };

  const street = streetSurfaces(LAYOUT);
  group.add(...street.meshes);

  const specs = LAYOUT.buildings;
  const api: BuildingsApi = {
    group,
    specs,
    faces: specs.map((s) => apiFaces(s, onStreet)),
    maxHeight: specs.reduce((m, s) => Math.max(m, buildingTop(s)), 0),
    roadY: ROAD_Y,
    sidewalkHeight: SIDEWALK_H,
    materials: { facade, facadeNear, road: street.roadMat, sidewalk: street.walkMat },
    lod0Pending: lods.pending,
  };
  ctx.buildings = api;

  const params = { litScale: 1 };
  const folder = gui.addFolder('Buildings');
  folder.add(params, 'litScale', 0, 3, 0.05).name('Lit windows ×');
  for (const k of Object.keys(info) as (keyof typeof info)[])
    folder.add(info, k).listen().disable();
  folder.close();

  return {
    update(_dt, elapsed) {
      uniforms.uLitRatio.value = env.windowLitRatio * params.litScale;
      uniforms.uNight.value = env.nightFactor;
      // Lighting owns the fill curve; before it sets one, fall back to the night teal floor.
      if (env.fillColor) uniforms.uFillColor.value.copy(env.fillColor);
      else uniforms.uFillColor.value.fromArray(NIGHT_FILL_AMBIENT).multiplyScalar(env.nightFactor);
      if (env.skyFill) uniforms.uSkyFill.value.copy(env.skyFill);
      else uniforms.uSkyFill.value.setRGB(0, 0, 0);
      uniforms.uPower.value = env.powerOn;
      uniforms.uTime.value = elapsed;
      street.wet.value = Math.max(env.wetness, 0.55 * env.nightFactor);
      street.puddleNight.value = env.nightFactor;
      lods.update(ci ? 0 : LOD0_BUDGET_MS);
      info['LOD0 chunks'] = lods.lod0Count();
    },
    dispose() {
      scene.remove(group);
      lods.dispose();
      street.dispose();
      facade.dispose();
      if (facadeNear !== facade) facadeNear.dispose();
      uniforms.uDigits.value.dispose();
      folder.destroy();
      if (ctx.buildings === api) delete ctx.buildings;
    },
  };
}
