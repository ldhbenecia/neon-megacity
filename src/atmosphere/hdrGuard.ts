const HDR_CAP = 64;

// NaN 한 픽셀이 bloom mip에서 검은 블록으로 번진다. fast math(ANGLE/Metal)가 v != v를 없애서 크기 비교로 거른다
export const HDR_SAFE_GLSL = /* glsl */ `
float finiteHdr1( float v ) {
  if ( abs( v ) < 65000.0 ) return clamp( v, 0.0, ${HDR_CAP.toFixed(1)} );
  return v > 0.0 ? ${HDR_CAP.toFixed(1)} : 0.0;
}
vec3 finiteHdr( vec3 v ) {
  return vec3( finiteHdr1( v.x ), finiteHdr1( v.y ), finiteHdr1( v.z ) );
}
bool nonFinite( vec3 v ) {
  return !all( lessThan( abs( v ), vec3( 65000.0 ) ) );
}
`;

const HIGH_PASS_READ = 'vec4 texel = texture2D( tDiffuse, vUv );';

export function guardHighPass(fragmentShader: string): string {
  if (!fragmentShader.includes(HIGH_PASS_READ) || !fragmentShader.includes('void main()')) {
    throw new Error('post: bloom high-pass shader changed, NaN guard not applied');
  }
  return fragmentShader
    .replace('void main()', `${HDR_SAFE_GLSL}\nvoid main()`)
    .replace(
      HIGH_PASS_READ,
      'vec4 texel = vec4( finiteHdr( texture2D( tDiffuse, vUv ).rgb ), 1.0 );',
    );
}
