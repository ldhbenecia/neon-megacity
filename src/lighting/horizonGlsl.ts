// 하늘과 먼 능선 공용. clamp 필수: 음수의 pow는 NaN이 되고 블룸이 검은 블록으로 번진다
export const HORIZON_SIDE_GLSL = /* glsl */ `
float horizonSide(vec3 dir, vec3 sunDir) {
  float sl = length(sunDir.xz);
  float dl = length(dir.xz);
  if (sl < 1e-4 || dl < 1e-4) return 0.5;
  return clamp(dot(dir.xz / dl, sunDir.xz / sl) * 0.5 + 0.5, 0.0, 1.0);
}
`;
