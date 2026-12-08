import * as THREE from 'three';
import { unpackGeometry } from '../core/packedGeometry';
import { takePrebuilt } from '../core/prebuilt';
import { NIGHT_FILL_AMBIENT } from '../core/palette';
import type { Ctx, CityModuleInstance } from '../core/types';
import { buildChannel, buildGround } from './ground';
import { createGroundDetail } from './groundDetail';
import { createRidges, type RidgeEnv } from './ridges';
import { createRim } from './rim';
import { nearRidge } from './shape';
import { createWater } from './water';

export function init(ctx: Ctx): CityModuleInstance {
  const { scene, renderer, env, LAYOUT } = ctx;
  const group = new THREE.Group();
  group.name = 'terrain';

  // Roads, sidewalks and plazas laid at the same height must win over the ground. Units only:
  // a slope factor grows to tens of metres at grazing angles and lets buried geometry show through.
  const rim = createRim(nearRidge());
  const detail = createGroundDetail();
  const pre = takePrebuilt('terrain', LAYOUT);
  const groundGeo = pre ? unpackGeometry(pre.ground) : buildGround();
  const groundMat = new THREE.MeshStandardMaterial({
    name: 'TerrainGround',
    vertexColors: true,
    roughness: 0.93,
    metalness: 0,
    polygonOffset: true,
    polygonOffsetFactor: 0,
    polygonOffsetUnits: 4,
  });
  rim.patch(groundMat);
  detail.patch(groundMat);
  const ground = new THREE.Mesh(groundGeo, groundMat);
  ground.name = 'ground';
  ground.receiveShadow = true;
  ground.matrixAutoUpdate = false;
  group.add(ground);

  const channelGeo = pre ? unpackGeometry(pre.channel) : buildChannel();
  const channelMat = new THREE.MeshStandardMaterial({
    name: 'RiverChannel',
    vertexColors: true,
    roughness: 0.85,
    metalness: 0,
    // Ahead of the ground it overlaps (units 4), behind roads and sidewalks at y = 0 (0).
    polygonOffset: true,
    polygonOffsetFactor: 0,
    polygonOffsetUnits: 2,
  });
  rim.patch(channelMat);
  detail.patch(channelMat);
  const channel = new THREE.Mesh(channelGeo, channelMat);
  channel.name = 'river-channel';
  channel.receiveShadow = true;
  channel.matrixAutoUpdate = false;
  group.add(channel);

  const water = createWater(env.quality !== 'ci', rim);
  water.mesh.matrixAutoUpdate = false;
  group.add(water.mesh);

  const ridges = createRidges(LAYOUT.ridges);
  group.add(ridges.group);

  scene.add(group);

  const ridgeEnv: RidgeEnv = {
    horizon: env.horizonColor,
    horizonAnti: env.horizonAntiColor ?? env.horizonColor,
    sunDirection: env.sunDirection,
    dayFactor: env.dayFactor,
    rain: env.rain,
    fogColor: env.fogColor,
  };

  return {
    update(_dt, elapsed) {
      // Before lighting has published the fill (or without lighting), fall back to the night floor
      // as buildings do, so ground and walls never disagree.
      if (env.fillColor) groundMat.emissive.copy(env.fillColor);
      else {
        const [r, g, b] = NIGHT_FILL_AMBIENT;
        const k = env.nightFactor;
        groundMat.emissive.setRGB(r * k, g * k, b * k);
      }
      channelMat.emissive.copy(groundMat.emissive);
      detail.update(env.skyFill);
      ridgeEnv.dayFactor = env.dayFactor;
      ridgeEnv.rain = env.rain;
      water.update(elapsed, env.nightFactor, env.skyColor, env.horizonColor);
      ridges.update(elapsed, ridgeEnv, renderer.getPixelRatio());
      rim.update(ridgeEnv);
    },
    dispose() {
      rim.dispose();
      scene.remove(group);
      groundGeo.dispose();
      groundMat.dispose();
      channelGeo.dispose();
      channelMat.dispose();
      water.dispose();
      ridges.dispose();
    },
  };
}
