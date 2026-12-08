import * as THREE from 'three';
import type { Ridge } from '../city/layout';
import { RIDGE_COLORS } from '../core/palette';
import { FOG_UNIFORMS } from '../core/shaders/emissiveFog';
import { MAP_HALF_X, MAP_HALF_Z } from './shape';
import type { RidgeEnv } from './ridges';

/** Widest band (m) before the near ridge over which ground and water take its base color. */
export const RIM_BAND = 1800;
/** Clearance (m) between the map's corners and the start of the band. */
const RIM_CLEAR = 100;

/**
 * Fog the near ridge's bottom carries (ridges.ts: its `fog` plus the 0.22 mist at the base), so
 * ground and water end in the very color the wall starts with.
 */
export function rimWallFog(ridge: Pick<Ridge, 'fog'>): number {
  return ridge.fog + (1 - ridge.fog) * 0.22;
}

/**
 * Radii (m) where the band starts and ends: it ends at the near ridge and starts outside the
 * map's corners, so ground and river under the city's roads and buildings never darken.
 */
export function rimBand(ridge: Pick<Ridge, 'radius'>): { start: number; end: number } {
  const corner = Math.hypot(MAP_HALF_X, MAP_HALF_Z) + RIM_CLEAR;
  return { start: Math.max(ridge.radius - RIM_BAND, corner), end: ridge.radius };
}

/** 0 inside, 1 at the near ridge: smoothstep over rimBand, as the shader does. */
export function rimWeight(r: number, band: { start: number; end: number }): number {
  const t = Math.min(1, Math.max(0, (r - band.start) / (band.end - band.start)));
  return t * t * (3 - 2 * t);
}

export interface Rim {
  /** Patches a built-in material's shader (fog chunk present); also sets its program cache key. */
  patch(material: THREE.Material): void;
  /** Patches an onBeforeCompile shader that already exists (the water). */
  patchShader(shader: THREE.WebGLProgramParametersWithUniforms): void;
  update(env: RidgeEnv): void;
  dispose(): void;
}

/**
 * The near ridge's foot color seen toward `horizon` (linear), as the ridge shader colors it: its
 * base color (day: a dark share of the horizon) under the fog it carries, which rain thickens.
 */
export function rimWallColor(
  horizon: THREE.Color,
  env: Pick<RidgeEnv, 'dayFactor' | 'rain' | 'fogColor'>,
  base: THREE.Color,
  wallFog: number,
  out: THREE.Color,
): THREE.Color {
  const fog = 1 - (1 - wallFog) * (1 - 0.75 * env.rain);
  const r = env.rain;
  const day = env.dayFactor;
  const ch = (b: number, h: number, f: number): number =>
    (b + (h * 0.28 - b) * day) * (1 - fog) + (h + (f - h) * r) * fog;
  return out.setRGB(
    ch(base.r, horizon.r, env.fogColor.r),
    ch(base.g, horizon.g, env.fogColor.g),
    ch(base.b, horizon.b, env.fogColor.b),
  );
}

/**
 * Ground, river channel and water fade into the near ridge's foot color toward the map edge, and
 * (by day) everything fogged fades into it with distance (fogChunks: cityFogFarHaze), so the
 * disc's rim never shows. The colors go to FOG_UNIFORMS, which every fogged material shares.
 */
export function createRim(ridge: Ridge): Rim {
  const base = new THREE.Color().setHex(RIDGE_COLORS[ridge.id]);
  const f = (v: number): string => v.toFixed(3);
  const band = rimBand(ridge);
  const fog = rimWallFog(ridge);
  const sun = new THREE.Color();
  const anti = new THREE.Color();
  const far = FOG_UNIFORMS.cityFogFar.value;
  const farSun = FOG_UNIFORMS.cityFogFarSun.value;
  const farAnti = FOG_UNIFORMS.cityFogFarAnti.value;
  const tail = /* glsl */ `
#ifdef CITY_FOG
  gl_FragColor.rgb = mix( gl_FragColor.rgb, cityFogFarColor(), smoothstep( ${f(band.start)}, ${f(band.end)}, length( vRimWorld.xz ) ) );
#endif
`;
  const patchShader = (shader: THREE.WebGLProgramParametersWithUniforms): void => {
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRimWorld;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvRimWorld = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRimWorld;')
      .replace('#include <fog_fragment>', `#include <fog_fragment>\n${tail}`);
  };
  return {
    patch(material) {
      material.onBeforeCompile = patchShader;
      material.customProgramCacheKey = () => `terrain-rim:${f(band.start)}:${f(band.end)}`;
    },
    patchShader,
    update(env) {
      rimWallColor(env.horizon, env, base, fog, sun);
      rimWallColor(env.horizonAnti, env, base, fog, anti);
      farSun[0] = sun.r;
      farSun[1] = sun.g;
      farSun[2] = sun.b;
      farAnti[0] = anti.r;
      farAnti[1] = anti.g;
      farAnti[2] = anti.b;
      far[2] = env.dayFactor;
    },
    dispose() {
      far[2] = 0;
    },
  };
}
