import * as THREE from 'three';
import {
  DAY_SKY_FILL,
  NIGHT_FILL_AMBIENT,
  paletteAt,
  type PaletteSample,
  type RGB,
} from '../core/palette';
import type { Ctx, CityModuleInstance } from '../core/types';
import { createEnvMaps } from './envMap';
import { createSky } from './sky';
import {
  advanceTime,
  dayFactorAt,
  fillColorAt,
  fillFactorAt,
  envKeyAt,
  keyLightAt,
  moonDirectionAt,
  skyFillAt,
  sunDirectionAt,
  type EnvKey,
} from './sun';
import { LIGHT_DISTANCE, createSunShadow } from './sunShadow';

const TIME_PRESETS: readonly (readonly [label: string, timeOfDay: number])[] = [
  ['Midnight 00:00', 0],
  ['Dawn 06:00', 0.25],
  ['Noon 12:00', 0.5],
  ['Sunset 18:43', 0.78],
];

function setSrgb(color: THREE.Color, rgb: RGB, scale = 1): THREE.Color {
  return color.setRGB(rgb[0], rgb[1], rgb[2], THREE.SRGBColorSpace).multiplyScalar(scale);
}

export function init(ctx: Ctx): CityModuleInstance {
  const { scene, renderer, gui, env } = ctx;
  const ci = env.quality === 'ci';

  const settings = {
    dayMinutes: 8,
    paused: false,
    shadows: !ci,
    exposureTrim: 1,
  };

  const key = new THREE.DirectionalLight(0xffffff, 0);
  key.name = 'keyLight';
  const sunShadow = createSunShadow(ctx, key, ci);
  scene.add(key, key.target);

  const hemi = new THREE.HemisphereLight(0xffffff, 0x000000, 0);
  hemi.name = 'hemiLight';
  scene.add(hemi);

  const sky = createSky();
  scene.add(sky.mesh);
  const envMaps = createEnvMaps(renderer, ci ? 64 : 256);
  let envKey: EnvKey | null = null;

  const moonDir = new THREE.Vector3();
  const horizonAnti = new THREE.Color();
  env.horizonAntiColor = horizonAnti;
  const fillColor = new THREE.Color(0, 0, 0);
  const fillRgb: [number, number, number] = [0, 0, 0];
  env.fillColor = fillColor;
  env.fillFactor = 0;
  const skyFill = new THREE.Color(0, 0, 0);
  const skyFillRgb: [number, number, number] = [0, 0, 0];
  const zenithRgb: [number, number, number] = [0, 0, 0];
  env.skyFill = skyFill;
  let frame = 0;
  let pal: PaletteSample = paletteAt(env.timeOfDay);
  let palTime = env.timeOfDay;

  function apply(dt: number, warmup: boolean): void {
    const t = env.timeOfDay;
    // paletteAt allocates; only resample when the time actually moved (never while locked).
    if (t !== palTime) {
      pal = paletteAt(t);
      palTime = t;
    }

    sunDirectionAt(t, env.sunDirection);
    env.sunElevation = env.sunDirection.y;
    moonDirectionAt(t, moonDir);
    env.dayFactor = dayFactorAt(env.sunElevation);
    env.nightFactor = 1 - env.dayFactor;
    env.fillFactor = fillFactorAt(env.sunElevation);

    setSrgb(env.horizonColor, pal.horizonColor);
    setSrgb(env.skyColor, pal.skyColor);
    setSrgb(horizonAnti, pal.horizonAntiSun);
    env.skyColor.toArray(zenithRgb);
    fillColor.fromArray(fillColorAt(env.sunElevation, zenithRgb, NIGHT_FILL_AMBIENT, fillRgb));
    skyFill.fromArray(skyFillAt(env.sunElevation, zenithRgb, DAY_SKY_FILL, skyFillRgb));
    env.neonGain = pal.neonGain;
    env.windowLitRatio = pal.windowLitRatio;

    const kl = keyLightAt(env.sunElevation, moonDir.y);
    const showShadow =
      settings.shadows &&
      sunShadow.allowed &&
      kl.body === 'sun' &&
      pal.shadows > 0.5 &&
      env.sunElevation > 0.02;
    // Shadow frustum first, so the light target below already sits on this frame's frustum.
    const center = sunShadow.update(dt, showShadow, warmup);
    const dir = kl.body === 'sun' ? env.sunDirection : moonDir;
    key.target.position.set(center.cx, 0, center.cz);
    key.position.copy(dir).multiplyScalar(LIGHT_DISTANCE).add(key.target.position);
    key.target.updateMatrixWorld();
    setSrgb(key.color, pal.sunColor);
    key.intensity = pal.sunIntensity * kl.weight;

    setSrgb(hemi.color, pal.hemiSky);
    setSrgb(hemi.groundColor, pal.hemiGround);
    hemi.intensity = pal.hemiIntensity;

    renderer.toneMappingExposure = pal.toneMappingExposure * settings.exposureTrim * env.powerOn;

    const u = sky.uniforms;
    u.uZenith.value.copy(env.skyColor);
    u.uHorizon.value.copy(env.horizonColor);
    u.uHorizonAnti.value.copy(horizonAnti);
    setSrgb(u.uGlow.value, pal.cityGlow, pal.cityGlowIntensity);
    setSrgb(u.uGround.value, pal.fogColor);
    u.uSunDir.value.copy(env.sunDirection);
    u.uSunColor.value.copy(key.color);
    u.uSunVis.value = THREE.MathUtils.clamp((env.sunElevation + 0.03) / 0.06, 0, 1);
    u.uMoonDir.value.copy(moonDir);
    u.uMoonColor.value.copy(key.color);
    u.uMoonVis.value = env.nightFactor * THREE.MathUtils.clamp(moonDir.y / 0.05, 0, 1);

    const k = envKeyAt(t);
    if (k !== envKey) {
      envKey = k;
      scene.environment = envMaps.get(k);
    }
    scene.environmentIntensity = pal.envMapIntensity;
  }

  const folder = gui.addFolder('Time & Sun');
  folder.add(env, 'timeOfDay', 0, 1, 0.001).name('time of day').listen();
  folder.add(settings, 'dayMinutes', 1, 30, 0.5).name('day length (min)');
  folder.add(settings, 'paused').name('pause cycle');
  const shadowToggle = folder.add(settings, 'shadows').name('sun shadows');
  if (ci) shadowToggle.disable();
  folder.add(settings, 'exposureTrim', 0.5, 1.5, 0.01).name('exposure trim');
  for (const [label, time] of TIME_PRESETS) {
    folder.add({ go: () => (env.timeOfDay = time) }, 'go').name(label);
  }
  folder.close();

  // Baking mid-session stalls a frame, so every key is baked at boot (the ci tier bakes lazily).
  if (!ci) envMaps.bakeAll();
  // Other modules read env during their own init.
  apply(0, true);

  return {
    update(dt) {
      env.timeOfDay = advanceTime(
        env.timeOfDay,
        dt,
        settings.dayMinutes * 60,
        env.timeLocked || settings.paused,
      );
      apply(dt, frame < 3);
      frame++;
    },
    dispose() {
      sunShadow.dispose();
      folder.destroy();
      scene.remove(key, key.target, hemi, sky.mesh);
      key.dispose();
      hemi.dispose();
      sky.dispose();
      scene.environment = null;
      envMaps.dispose();
    },
  };
}
