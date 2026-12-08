import * as THREE from 'three';
import { TERRAIN_COLORS } from '../core/palette';
import type { Rim } from './rim';
import { buildWaterGeometry } from './waterGeometry';

const WATER_PARS = /* glsl */ `
uniform float uTime;
varying vec2 vWaterXZ;
float wHash(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
float wNoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(wHash(i), wHash(i + vec2(1.0, 0.0)), u.x),
             mix(wHash(i + vec2(0.0, 1.0)), wHash(i + vec2(1.0, 1.0)), u.x), u.y);
}
vec2 wGrad(vec2 p) {
  float e = 0.15;
  float c = wNoise(p);
  return vec2(wNoise(p + vec2(e, 0.0)) - c, wNoise(p + vec2(0.0, e)) - c) / e;
}
`;

const WATER_NORMAL = /* glsl */ `
#include <normal_fragment_maps>
{
  vec2 p = vWaterXZ * vec2(0.6, 1.0);
  float t = uTime;
  vec2 g = wGrad(p * 0.045 + vec2(t * 0.020, t * 0.006))
         + wGrad(p * 0.13 - vec2(t * 0.031, -t * 0.012)) * 0.55
         + wGrad(p * 0.41 + vec2(t * 0.050, t * 0.035)) * 0.3;
  // Back from the stretched noise space to world slopes.
  g *= vec2(0.6, 1.0);
  vec2 toCam = vWaterXZ - cameraPosition.xz;
  float dist = length(toCam);
  // Tilts toward the viewer stretch reflected lights into long vertical streaks. Under the camera
  // the direction to it spins around the nadir point, so the stretch fades out there and when the
  // camera looks almost straight down (no horizontal view direction to stretch along).
  vec2 fwd = toCam / max(dist, 1e-3);
  vec2 across = vec2(-fwd.y, fwd.x);
  vec2 look = -vec2(viewMatrix[0][2], viewMatrix[2][2]);
  float aniso = smoothstep(20.0, 120.0, dist) * smoothstep(0.15, 0.45, length(look));
  g = mix(g, fwd * dot(g, fwd) * 1.6 + across * dot(g, across) * 0.3, aniso);
  float strength = 0.22 / (1.0 + dist / 450.0);
  vec3 nW = normalize(vec3(-g.x * strength, 1.0, -g.y * strength));
  normal = normalize((viewMatrix * vec4(nW, 0.0)).xyz);
}
`;

// At night the moon's highlight broke into white glints on the ripples; the brightest thing on the
// water must be the colored city light in the environment map. Both changes fade in with uNight,
// and the cap scales the highlight by its brightest channel so its hue stays.
/** Share of the horizon color the river's body gives back by day (linear). */
const WATER_DAY_BODY = 0.05;

const WATER_LIGHT = /* glsl */ `
#include <lights_fragment_end>
{
  vec3 ds = reflectedLight.directSpecular * mix(1.0, 0.2, uNight);
  float peak = max(max(ds.r, ds.g), max(ds.b, 1e-4));
  reflectedLight.directSpecular = ds * mix(1.0, min(1.0, 0.03 / peak), uNight);
  reflectedLight.indirectSpecular *= mix(1.0, 2.0, uNight);
  {
    // By day the water mirrors the sky, not the environment map's neon panels, and its silty body
    // takes a little of the horizon haze.
    float day = 1.0 - uNight;
    vec3 rd = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix);
    vec3 skyR = mix(uWaterHorizon, uWaterZenith, 1.0 - exp(-max(rd.y, 0.0) * 3.2));
    float nv = clamp(dot(geometryNormal, geometryViewDir), 0.0, 1.0);
    float fr = 0.02 + 0.98 * pow(max(1.0 - nv, 0.0), 5.0);
    reflectedLight.indirectSpecular = mix(reflectedLight.indirectSpecular, skyR * fr, day);
    reflectedLight.indirectDiffuse += uWaterHorizon * ${WATER_DAY_BODY.toFixed(3)} * day;
  }
  #ifdef ENVMAP_TYPE_PMREM
  {
    // Night city light seen from above: the mirror ray, laid down to the panels' elevation.
    vec3 rv = transformDirectionByInverseViewMatrix(reflect(-geometryViewDir, geometryNormal), viewMatrix);
    vec3 look = transformDirectionByInverseViewMatrix(-geometryViewDir, viewMatrix);
    // Elevation pinned at most 0.22 rad (sin) and the heading rebuilt, so a ray straight up works.
    float h = clamp(rv.y, 0.0, 0.22);
    float lh = length(rv.xz);
    vec2 d = lh > 1e-4 ? rv.xz / lh : vec2(1.0, 0.0);
    vec3 flatRay = vec3(d.x * sqrt(1.0 - h * h), h, d.y * sqrt(1.0 - h * h));
    // Blurred: ripples scatter the ray, a sharp sample mostly hits sky between panels.
    vec3 city = textureLod(envMap, envMapRotation * flatRay, roughnessToMip(0.3)).rgb * envMapIntensity;
    // Only for cameras looking steeply down from well above the water.
    float steep = smoothstep(0.3, 0.85, -look.y) * smoothstep(60.0, 250.0, cameraPosition.y);
    // Faded with horizontal distance, where calm far ripples would lock the ray onto one panel.
    float near = 1.0 - smoothstep(1400.0, 2600.0, length(look.xz) * length(vViewPosition));
    // Schlick Fresnel for water (F0 0.02), lifted so the streaks read from above.
    float fres = 0.02 + 0.98 * pow(max(1.0 - clamp(-look.y, 0.0, 1.0), 0.0), 5.0);
    reflectedLight.indirectSpecular += city * steep * near * uNight * (0.6 + 8.0 * fres);
  }
  #endif
}
`;

export interface Water {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  /** `night`: env.nightFactor; `zenith`, `horizon`: env.skyColor, env.horizonColor (linear). */
  update(elapsed: number, night: number, zenith: THREE.Color, horizon: THREE.Color): void;
  dispose(): void;
}

/** `ripples: false` (ci quality tier) keeps the flat glossy surface without the noise normals. */
export function createWater(ripples = true, rim?: Rim): Water {
  const geometry = buildWaterGeometry();

  const uTime: THREE.IUniform<number> = { value: 0 };
  const uNight: THREE.IUniform<number> = { value: 1 };
  const uZenith = { value: new THREE.Color() };
  const uHorizon = { value: new THREE.Color() };
  const material = new THREE.MeshStandardMaterial({
    name: 'RiverWater',
    color: new THREE.Color().setHex(TERRAIN_COLORS.water),
    roughness: 0.08,
    metalness: 0,
  });
  material.onBeforeCompile = (shader) => {
    shader.uniforms.uNight = uNight;
    shader.uniforms.uWaterZenith = uZenith;
    shader.uniforms.uWaterHorizon = uHorizon;
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <common>',
      '#include <common>\nuniform float uNight;\nuniform vec3 uWaterZenith;\nuniform vec3 uWaterHorizon;',
    );
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <lights_fragment_end>',
      WATER_LIGHT,
    );
    rim?.patchShader(shader);
    if (ripples) {
      shader.uniforms.uTime = uTime;
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vWaterXZ;')
        .replace(
          '#include <project_vertex>',
          '#include <project_vertex>\nvWaterXZ = (modelMatrix * vec4(transformed, 1.0)).xz;',
        );
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', `#include <common>\n${WATER_PARS}`)
        .replace('#include <normal_fragment_maps>', WATER_NORMAL);
    }
  };
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'river-water';
  mesh.receiveShadow = true;
  return {
    mesh,
    update(elapsed, night, zenith, horizon) {
      uNight.value = night;
      uZenith.value.copy(zenith);
      uHorizon.value.copy(horizon);
      if (ripples) uTime.value = elapsed;
    },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}
