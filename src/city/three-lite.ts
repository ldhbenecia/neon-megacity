// 워커용 three: vite.config.ts가 워커의 src/city, src/terrain, src/core에서 'three'를 여기로 바꿔 three.core를 묶지 않는다
export { BufferAttribute, Float32BufferAttribute } from 'three/src/core/BufferAttribute.js';
export { BufferGeometry } from 'three/src/core/BufferGeometry.js';
export { CatmullRomCurve3 } from 'three/src/extras/curves/CatmullRomCurve3.js';
export { Color } from 'three/src/math/Color.js';
export { Vector3 } from 'three/src/math/Vector3.js';
