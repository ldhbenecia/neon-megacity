// GLSL 문자열에 넣는 실수 리터럴(정수도 소수점이 붙는다).
export const glslFloat = (n: number, digits = 4): string => n.toFixed(digits);

export const HASH12_GLSL = /* glsl */ `
float hash12( vec2 p ) {
  vec3 p3 = fract( vec3( p.xyx ) * 0.1031 );
  p3 += dot( p3, p3.yzx + 33.33 );
  return fract( ( p3.x + p3.y ) * p3.z );
}
`;

// hash12와 그 위의 값 노이즈 vnoise(격자 모서리 hash12를 smoothstep으로 섞음).
export const VALUE_NOISE_GLSL = /* glsl */ `
${HASH12_GLSL}
float vnoise( vec2 p ) {
  vec2 i = floor( p );
  vec2 f = fract( p );
  f = f * f * ( 3.0 - 2.0 * f );
  return mix( mix( hash12( i ), hash12( i + vec2( 1.0, 0.0 ) ), f.x ),
              mix( hash12( i + vec2( 0.0, 1.0 ) ), hash12( i + vec2( 1.0, 1.0 ) ), f.x ), f.y );
}
`;
