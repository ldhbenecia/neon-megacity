import * as THREE from 'three';
import { PUDDLE_SIZE, puddleData } from './puddle';

export const PUDDLE_REFLECTION = 2; // 밤에 완전히 젖은 웅덩이의 환경 반사 배율은 1 + 이 값

// 낮 웅덩이는 하늘을 비춰 아스팔트보다 은은히 밝게: 알베도를 깎으면 위에서 볼 때 프레넬이 작아 검은 반점이 된다
export const PUDDLE_DAY = { reflection: 2.2, roughness: 0.08, albedo: 0.8, grain: 0.1 } as const;
const DAY_WET_GATE = [0.62, 0.95] as const; // 맑은 날도 wetness가 0.55(WETNESS.dry)라 낮 웅덩이는 실제 비에서만

// data는 도시 워커가 미리 만든 puddleData를 넘겨받는 자리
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
        vec2 toCam = cameraPosition.xz - vWXZ;
        vec2 vdir = toCam / max(length(toCam), 1e-3);
        float pm = 0.0;
        for (int k = -2; k <= 2; k++) pm += texture2D(uPuddle, (vWXZ + vdir * float(k) * 0.9) / 32.0).r;
        float gate = mix(smoothstep(${DAY_WET_GATE[0].toFixed(2)}, ${DAY_WET_GATE[1].toFixed(2)}, uWet), smoothstep(0.15, 0.6, uWet), uNight);
        vec2 rw = mat2(0.8, -0.6, 0.6, 0.8) * vWXZ / 61.0;
        float patchy = smoothstep(0.02, 0.15, texture2D(uPuddle, rw, 4.0).r); // 32 m 반복을 깨는 낮 전용 덩이
        wPud = smoothstep(0.2, 0.85, pm / 5.0) * gate * mix(patchy, 1.0, uNight);
        wGrain = texture2D(uPuddle, vWXZ / 3.0).g;
        float gAmp = mix(${PUDDLE_DAY.grain.toFixed(2)}, 0.3, uNight);
        diffuseColor.rgb *= (1.0 - 0.5 * gAmp + gAmp * wGrain) * mix(1.0, mix(${PUDDLE_DAY.albedo.toFixed(2)}, 0.45, uNight), wPud);`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
        float dryR = ${dryRough.toFixed(2)} + 0.15 * (wGrain - 0.5);
        float wetR = mix(dryR * 0.75, mix(${PUDDLE_DAY.roughness.toFixed(2)}, 0.1, uNight), wPud);
        roughnessFactor = mix(dryR, wetR, uWet);`,
      )
      .replace(
        '#include <lights_fragment_maps>',
        `#include <lights_fragment_maps>
        float rLum = dot(radiance, vec3(0.299, 0.587, 0.114));
        radiance = mix(radiance, mix(vec3(rLum), radiance, 0.5), wPud * uNight);
        float pGain = mix(${PUDDLE_DAY.reflection.toFixed(2)}, 1.0 + ${PUDDLE_REFLECTION.toFixed(2)} * uWet, uNight);
        radiance *= mix(1.0, pGain, wPud);`,
      );
  };
  m.customProgramCacheKey = () => `hangang-wet-v5-${name}`;
  return m;
}
