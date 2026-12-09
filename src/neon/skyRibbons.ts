import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { NEON } from '../core/palette';
import { GlowMode, glowMaterial } from './glow';
import type { NeonUniforms } from './glsl';
import type { Path } from './lanes';
import { ribbonData } from './skyRibbon';

// 비행 항로를 따라 흐르는 옅은 빛의 띠. 항로마다 고도 범위 가운데에 한 장
export function buildSkyRibbons(shared: NeonUniforms, paths: readonly Path[]): THREE.Mesh | null {
  const parts: THREE.BufferGeometry[] = [];
  for (const p of paths) {
    if (p.kind !== 'flying' || p.points.length < 2) continue;
    const [lo, hi] = p.altitude ?? [80, 260];
    const d = ribbonData(p.points, p.closed, (lo + hi) / 2);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
    g.setAttribute('uv', new THREE.BufferAttribute(d.uv, 2));
    g.setIndex(new THREE.BufferAttribute(d.index, 1));
    parts.push(g);
  }
  if (parts.length === 0) return null;
  const geo = mergeGeometries(parts);
  for (const g of parts) g.dispose();
  const mat = glowMaterial(shared, GlowMode.lane, {
    uniforms: {
      uGlowA: { value: new THREE.Color(NEON.neonCyan.hex) },
      uGlowB: { value: new THREE.Color(NEON.neonMagenta.hex) },
    },
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'neon-sky-ribbons';
  mesh.frustumCulled = false;
  mesh.renderOrder = 2;
  return mesh;
}
