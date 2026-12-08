import * as THREE from 'three';
import type { Ctx } from '../core/types';
import { shadowFrameFor, shadowKnobs, shouldRefreshShadow, type ShadowFrame } from './shadowPolicy';

export const LIGHT_DISTANCE = 2500;
const ORIGIN_FRAME = { cx: 0, cz: 0 } as const;

export interface SunShadow {
  /** The quality tier allows sun shadows. */
  readonly allowed: boolean;
  /** Shows or hides the map, refits the frustum and returns the light target center. */
  update(dt: number, on: boolean, warmup: boolean): { cx: number; cz: number };
  dispose(): void;
}

export function createSunShadow(ctx: Ctx, key: THREE.DirectionalLight, ci: boolean): SunShadow {
  const { renderer, camera, controls, env } = ctx;
  renderer.shadowMap.enabled = !ci;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;

  // castShadow never toggles at runtime: flipping it changes every lit material's program variant
  // (0.6–1.3 s stall with buildings on a day/night scrub). When sun shadows are off (setting,
  // sunset, night) shadow.intensity goes to 0 and the map stops refreshing instead. Trade-off: lit
  // materials keep sampling the map; pre-compiling both variants would exceed 50 programs.
  key.castShadow = !ci;
  key.shadow.intensity = 0;
  let knobs = shadowKnobs(env.quality);
  key.shadow.mapSize.set(knobs.mapSize, knobs.mapSize);
  key.shadow.bias = -0.0004;
  key.shadow.radius = 1.5;
  key.shadow.camera.near = 1;
  key.shadow.camera.far = LIGHT_DISTANCE * 2;

  const lastSun = new THREE.Vector3(0, -1, 0);
  let lastFrame: ShadowFrame | null = null;
  // Set when the map size changes: the next shadow update refits the bias and redraws the map
  // while the frustum (and the light target) stays where it is.
  let resized = false;
  let secondsSince = 0;
  let on = false;

  // A new map size takes a dispose and reallocation of the map (same program); the frustum fit
  // and normal bias follow on the next shadow update.
  const offQuality = ctx.onQuality((q) => {
    if (ci) return;
    const next = shadowKnobs(q);
    if (next.mapSize !== knobs.mapSize) {
      key.shadow.map?.dispose();
      key.shadow.map = null;
      key.shadow.mapSize.set(next.mapSize, next.mapSize);
      resized = true;
    }
    knobs = next;
    if (resized || on) renderer.shadowMap.needsUpdate = true;
  });

  const defaultRequest = ctx.requestShadowUpdate;
  // 다른 모듈은 lighting 뒤에 update하므로 같은 프레임에 바로 다시 그린다. 그림자가 꺼져 있으면
  // 다시 켜질 때 어차피 다시 그린다.
  ctx.requestShadowUpdate = () => {
    if (on) renderer.shadowMap.needsUpdate = true;
  };

  function fitFrustum(dt: number, warmup: boolean): void {
    const dist = camera.position.distanceTo(controls.target);
    const f = shadowFrameFor(controls.target.x, controls.target.z, dist);
    const changed =
      resized ||
      !lastFrame ||
      f.cx !== lastFrame.cx ||
      f.cz !== lastFrame.cz ||
      f.half !== lastFrame.half;
    if (changed) {
      const sc = key.shadow.camera;
      sc.left = -f.half;
      sc.right = f.half;
      sc.top = f.half;
      sc.bottom = -f.half;
      sc.updateProjectionMatrix();
      // ~0.7 texel of normal offset kills acne on large flat roofs without peter-panning.
      key.shadow.normalBias = ((2 * f.half) / knobs.mapSize) * 0.7;
      lastFrame = f;
      resized = false;
    }
    secondsSince += dt;
    const sunAngle = lastSun.angleTo(env.sunDirection);
    if (shouldRefreshShadow(changed, sunAngle, secondsSince, warmup, knobs.minInterval)) {
      renderer.shadowMap.needsUpdate = true;
      lastSun.copy(env.sunDirection);
      secondsSince = 0;
    }
  }

  return {
    get allowed() {
      return knobs.sunShadows;
    },
    update(dt, show, warmup) {
      const intensity = show ? 1 : 0;
      if (intensity !== key.shadow.intensity) {
        key.shadow.intensity = intensity;
        if (show) renderer.shadowMap.needsUpdate = true;
      }
      on = show;
      if (show) fitFrustum(dt, warmup);
      return lastFrame ?? ORIGIN_FRAME;
    },
    dispose() {
      ctx.requestShadowUpdate = defaultRequest;
      offQuality();
      renderer.shadowMap.autoUpdate = true;
    },
  };
}
