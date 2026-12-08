// env.rain eases toward ux-owned env.rainTarget. main seeds both from ?rain, so a ?rain boot
// holds that exact value until the user picks another weather.
import { Color } from 'three';
import { NIGHT, paletteAt, type PaletteSample } from '../core/palette';
import type { CityModuleInstance, CompileHook, Ctx } from '../core/types';
import { createClouds } from './clouds';
import { mapFogScale } from './fog';
import { createFogDriver, setSrgb } from './fogDriver';
import { rainAltitudeFade, lensDropsFor, stepRain, stepWetness, wetnessTarget } from './weather';
import { searchlightLevelAt } from './searchlightPath';
import { rainPoolFor, skyExtrasFor, userTier } from './tiers';
import { createPost } from './post';
import { createRain } from './rain';
import { createSearchlights } from './searchlights';
import { createStars } from './stars';

const PALETTE_EPSILON = 1e-4;

export function init(ctx: Ctx): CityModuleInstance {
  const { scene, camera, gui, env } = ctx;
  const mapFog = mapFogScale(Math.max(ctx.LAYOUT.extentX, ctx.LAYOUT.extentZ));
  // Low tier (CI SwiftShader): no post chain, rain, clouds or searchlights. Fog and stars stay.
  const low = env.quality === 'ci';

  const settings = {
    fogScale: 1,
    heightFog: true,
    bloomScale: 1,
    lens: true,
    lensDrops: true,
    clouds: !low,
    searchlights: !low,
    stars: true,
  };

  const fog = createFogDriver(scene, env, mapFog);

  env.wetness = Math.max(env.wetness, wetnessTarget(env.rain));

  const searchlights = createSearchlights(ctx);
  const stars = createStars(ctx);
  const clouds = createClouds(ctx, searchlights.spots, searchlights.colors);
  const rain = low ? null : createRain(ctx);
  const post = createPost(ctx);
  // ux alone decides the tier (env.quality, ctx.onQuality); atmosphere only applies its knobs.
  let tier = low ? 0 : userTier(env.quality);
  const applyClouds = (): void => clouds.setVisible(settings.clouds && skyExtrasFor(tier));
  const applyTier = (): void => {
    applyClouds();
    post?.setTier(tier);
    rain?.setTier(tier);
  };
  const offQuality = ctx.onQuality((q) => {
    if (low) return;
    tier = userTier(q);
    applyTier();
  });
  const previousRender = ctx.render;
  if (post) ctx.render = () => post.render();
  // main's compile stage calls this instead of renderer.compile: the HDR target needs
  // different program variants than the canvas.
  // Contract with main (ux): compile may return a Promise, which the boot awaits.
  const userData = scene.userData as { compile?: CompileHook };
  const warmup = async (): Promise<void> => {
    await post?.warmup();
  };
  if (post) userData.compile = warmup;

  applyTier();

  const folder = gui.addFolder('Atmosphere');
  folder.add(env, 'rain', 0, 1, 0.01).name('Rain').listen().disable();
  folder.add(settings, 'fogScale', 0, 3, 0.01).name('Fog density ×');
  folder.add(settings, 'heightFog').name('Height fog');
  folder.add(settings, 'bloomScale', 0, 3, 0.01).name('Bloom ×');
  folder.add(settings, 'lens').name('Lens FX');
  folder.add(settings, 'lensDrops').name('Lens drops');
  folder.add(settings, 'clouds').name('Clouds').onChange(applyClouds);
  folder.add(settings, 'searchlights').name('Searchlights');
  folder.add(settings, 'stars').name('Stars');
  folder.close();

  let palette: PaletteSample = paletteAt(env.timeOfDay);
  let paletteTime = env.timeOfDay;
  const dayLow = new Color();
  const dayHigh = new Color();
  const tmp = new Color();
  const sunColor = new Color();
  const postSettings = { strength: 0, radius: 0, threshold: 0, lens: true, drops: 0 };
  const applyPalette = (): void => {
    setSrgb(dayLow, palette.hemiSky).lerp(setSrgb(tmp, palette.horizonColor), 0.5);
    setSrgb(dayHigh, palette.horizonColor, 1.08);
    setSrgb(sunColor, palette.fogSunColor);
  };
  applyPalette();
  const cloudInputs = {
    rain: 0,
    night: 1,
    horizon: env.horizonColor,
    sunDir: fog.sunDir,
    sunColor,
    sunset: 0,
    dayLow,
    dayHigh,
    fogK: 0,
  };

  return {
    update(dt, elapsed) {
      if (Math.abs(env.timeOfDay - paletteTime) > PALETTE_EPSILON) {
        palette = paletteAt(env.timeOfDay);
        paletteTime = env.timeOfDay;
        applyPalette();
      }
      env.rain = stepRain(env.rain, env.rainTarget, dt);
      const r = env.rain;

      const f = fog.update(palette, r, settings.fogScale * mapFog, settings.heightFog);

      env.wetness = stepWetness(env.wetness, r, dt);

      const below = rainAltitudeFade(camera.position.y);
      rain?.update(elapsed, r, env.fogColor, below);

      stars.update(elapsed, settings.stars ? palette.stars * (1 - 0.6 * Math.min(1, r)) : 0);

      // Relative to the map-scaled night fog, so a wider map keeps the same beam halo.
      const fogK = Math.min(2, Math.max(0.5, f.density / (NIGHT.fogDensity * mapFog)));
      searchlights.update(
        elapsed,
        settings.searchlights && skyExtrasFor(tier) ? searchlightLevelAt(env.timeOfDay) : 0,
        fogK,
      );

      cloudInputs.rain = r;
      cloudInputs.night = env.nightFactor;
      cloudInputs.sunset = fog.scatter * 0.8;
      cloudInputs.fogK = f.density * 0.35;
      clouds.update(elapsed, cloudInputs);

      postSettings.strength = palette.bloomStrength * settings.bloomScale;
      postSettings.radius = palette.bloomRadius;
      postSettings.threshold = palette.bloomThreshold;
      postSettings.lens = settings.lens;
      postSettings.drops =
        settings.lensDrops && rainPoolFor(tier) > 0 ? lensDropsFor(r) * below : 0;
      post?.update(elapsed, postSettings);
    },
    dispose() {
      offQuality();
      if (userData.compile === warmup) delete userData.compile;
      ctx.render = previousRender;
      post?.dispose();
      rain?.dispose();
      clouds.dispose();
      stars.dispose();
      searchlights.dispose();
      fog.dispose();
      folder.destroy();
    },
  };
}
