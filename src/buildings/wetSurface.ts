import * as THREE from 'three';
import { createRng } from '../core/random';

/** Extra environment reflection in a fully wet puddle at night (1 + this). */
export const PUDDLE_REFLECTION = 2;

/**
 * Puddles by day: a dark wet surface with a soft sky sheen, never a white blot. Night keeps the
 * neon mirror (#157). Blended by env.nightFactor.
 */
export const PUDDLE_DAY = { reflection: 0.6, roughness: 0.15, albedo: 0.25 } as const;

// Lattice indices wrap with `period`; each octave must span a whole number of periods per tile
// or the 32 m / 3 m texture repeat shows seams.
function periodicNoise(grid: Float32Array, x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const wrap = (i: number): number => (((i % period) + period) % period) & 255;
  const x0 = wrap(xi);
  const x1 = wrap(xi + 1);
  const r0 = wrap(yi) * 256;
  const r1 = wrap(yi + 1) * 256;
  const g00 = grid[r0 + x0] ?? 0;
  const g10 = grid[r0 + x1] ?? 0;
  const g01 = grid[r1 + x0] ?? 0;
  const g11 = grid[r1 + x1] ?? 0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = g00 + (g10 - g00) * sx;
  const b = g01 + (g11 - g01) * sx;
  return a + (b - a) * sy;
}

export function puddleData(seed: number, N: number): Uint8Array {
  const rng = createRng(seed);
  const grid = Float32Array.from({ length: 256 * 256 }, () => rng.next());
  const data = new Uint8Array(N * N * 4);
  const octaves: [number, number][] = [
    [12, 0.45],
    [24, 0.27],
    [48, 0.17],
    [96, 0.11],
  ];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let n = 0;
      for (const [f, w] of octaves) n += periodicNoise(grid, (x / N) * f, (y / N) * f, f) * w;
      const p = Math.min(1, Math.max(0, (n - 0.6) / 0.05));
      const grain =
        periodicNoise(grid, (x / N) * 128, (y / N) * 128, 128) * 0.5 +
        periodicNoise(grid, (x / N) * 256 + 17, (y / N) * 256 + 31, 256) * 0.5;
      const k = (y * N + x) * 4;
      data[k] = Math.round(p * 255);
      data[k + 1] = Math.round(grain * 255);
      data[k + 2] = 0;
      data[k + 3] = 255;
    }
  }
  return data;
}

/** 512² keeps the build cost down and still gives 16 px/m. */
export const PUDDLE_SIZE = 512;

/** `data` is puddleData(seed, PUDDLE_SIZE) when the city worker already made it. */
export function puddleTexture(
  seed = 2077,
  data = puddleData(seed, PUDDLE_SIZE),
): THREE.DataTexture {
  const N = PUDDLE_SIZE;
  const tex = new THREE.DataTexture(data, N, N, THREE.RGBAFormat);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.NoColorSpace;
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  return tex;
}

export interface WetUniforms {
  uWet: { value: number };
  /** env.nightFactor: the neon-mirror boost is a night look. */
  uNight: { value: number };
  uPuddle: { value: THREE.Texture };
}

export function createWetMaterial(
  name: string,
  puddle: THREE.Texture,
  wet: WetUniforms['uWet'],
  night: WetUniforms['uNight'],
  dryRough: number,
): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: dryRough,
    metalness: 0,
  });
  m.name = name;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uWet = wet;
    shader.uniforms.uNight = night;
    shader.uniforms.uPuddle = { value: puddle };
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vWXZ;')
      .replace(
        '#include <begin_vertex>',
        '#include <begin_vertex>\nvWXZ = (modelMatrix * vec4(transformed, 1.0)).xz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        '#include <common>\nvarying vec2 vWXZ;\nuniform float uWet;\nuniform float uNight;\nuniform sampler2D uPuddle;\nfloat wPud; float wGrain;',
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // Puddle mask averaged along the view direction: puddles stretch toward the camera like
        // real wet-road reflections and their edges soften instead of reading as paint blots.
        vec2 toCam = cameraPosition.xz - vWXZ;
        vec2 vdir = toCam / max(length(toCam), 1e-3);
        float pm = 0.0;
        for (int k = -2; k <= 2; k++) pm += texture2D(uPuddle, (vWXZ + vdir * float(k) * 0.9) / 32.0).r;
        wPud = smoothstep(0.2, 0.85, pm / 5.0) * smoothstep(0.15, 0.6, uWet);
        wGrain = texture2D(uPuddle, vWXZ / 3.0).g;
        diffuseColor.rgb *= (0.85 + 0.3 * wGrain) * mix(1.0, mix(${PUDDLE_DAY.albedo.toFixed(2)}, 0.45, uNight), wPud);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float dryR = ${dryRough.toFixed(2)} + 0.15 * (wGrain - 0.5);
        float wetR = mix(dryR * 0.75, mix(${PUDDLE_DAY.roughness.toFixed(2)}, 0.1, uNight), wPud);
        roughnessFactor = mix(dryR, wetR, uWet);`,
      )
      // Puddles act as dark mirrors (ART_DIRECTION 6.1): lift only the image-based specular there,
      // half desaturated so the environment's colour panels read as reflections, not paint.
      .replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
        float rLum = dot(radiance, vec3(0.299, 0.587, 0.114));
        radiance = mix(radiance, mix(vec3(rLum), radiance, 0.5), wPud);
        float pGain = mix(${PUDDLE_DAY.reflection.toFixed(2)}, 1.0 + ${PUDDLE_REFLECTION.toFixed(2)} * uWet, uNight);
        radiance *= mix(1.0, pGain, wPud);`,
      );
  };
  m.customProgramCacheKey = () => `hangang-wet-v4-${name}`;
  return m;
}
