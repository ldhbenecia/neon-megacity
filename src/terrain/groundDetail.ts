import * as THREE from 'three';

/** Albedo spread of the ground's world-space noise: the darkest and brightest factors. */
export const GROUND_GRAIN = { min: 0.72, max: 1.3 } as const;

export interface GroundDetail {
  /** Runs after the material's own onBeforeCompile (the rim patch). */
  patch(material: THREE.Material): void;
  /** env.skyFill (linear, 0 at dusk and night); multiplied by albedo as on the facades. */
  update(skyFill: THREE.Color | undefined): void;
}

/**
 * Ground and river channel read as lawn, soil and stone by day: a world-space value noise varies
 * the vertex-color albedo in patches and grain, and the day sky fill lights shade by albedo.
 */
export function createGroundDetail(): GroundDetail {
  const uSkyFill = { value: new THREE.Color(0, 0, 0) };
  const lo = GROUND_GRAIN.min.toFixed(3);
  const span = (GROUND_GRAIN.max - GROUND_GRAIN.min).toFixed(3);
  const pars = /* glsl */ `
uniform vec3 uGroundSkyFill;
varying vec2 vGroundXZ;
float groundHash( vec2 p ) {
  return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 );
}
float groundNoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  vec2 u = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( groundHash( i ), groundHash( i + vec2( 1.0, 0.0 ) ), u.x ),
    mix( groundHash( i + vec2( 0.0, 1.0 ) ), groundHash( i + vec2( 1.0, 1.0 ) ), u.x ), u.y );
}
`;
  const grain = /* glsl */ `
#include <color_fragment>
{
  // Hash precision drops far from the origin; the map stays within a few km.
  float gn = 0.55 * groundNoise( vGroundXZ / 37.0 ) + 0.3 * groundNoise( vGroundXZ / 9.0 )
    + 0.15 * groundNoise( vGroundXZ / 2.3 );
  diffuseColor.rgb *= ${lo} + ${span} * smoothstep( 0.25, 0.75, gn );
}
`;
  const fill = /* glsl */ `
#include <emissivemap_fragment>
totalEmissiveRadiance += diffuseColor.rgb * uGroundSkyFill;
`;
  const apply = (shader: THREE.WebGLProgramParametersWithUniforms): void => {
    shader.uniforms.uGroundSkyFill = uSkyFill;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec2 vGroundXZ;')
      .replace(
        '#include <project_vertex>',
        '#include <project_vertex>\nvGroundXZ = ( modelMatrix * vec4( transformed, 1.0 ) ).xz;',
      );
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n${pars}`)
      .replace('#include <color_fragment>', grain)
      .replace('#include <emissivemap_fragment>', fill);
  };
  return {
    patch(material) {
      const prev = material.onBeforeCompile.bind(material);
      const prevKey = material.customProgramCacheKey.bind(material);
      material.onBeforeCompile = (shader, renderer) => {
        prev(shader, renderer);
        apply(shader);
      };
      material.customProgramCacheKey = () => `${prevKey()}:ground-detail`;
    },
    update(skyFill) {
      if (skyFill) uSkyFill.value.copy(skyFill);
      else uSkyFill.value.setRGB(0, 0, 0);
    },
  };
}
