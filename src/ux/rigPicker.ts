import * as THREE from 'three';
import { LAYOUT, type Vec3 } from '../city/layout';
import { pick, type Pick } from './collision';

const _ndc = new THREE.Vector2();

export const toV3 = (v: THREE.Vector3): Vec3 => ({ x: v.x, y: v.y, z: v.z });

export interface RigPicker {
  readonly ray: THREE.Ray;
  setRay(clientX: number, clientY: number): void;
  pickRay(): Pick | null;
  pickAt(clientX: number, clientY: number): Pick | null;
  buildingPoint(): { x: number; y: number; id: number } | null;
}

export function createRigPicker(canvas: HTMLCanvasElement, camera: THREE.Camera): RigPicker {
  const raycaster = new THREE.Raycaster();
  const setRay = (clientX: number, clientY: number): void => {
    const r = canvas.getBoundingClientRect();
    _ndc.set(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1);
    raycaster.setFromCamera(_ndc, camera);
  };
  const pickRay = (): Pick | null =>
    pick(LAYOUT, toV3(raycaster.ray.origin), toV3(raycaster.ray.direction));
  const pickAt = (clientX: number, clientY: number): Pick | null => {
    setRay(clientX, clientY);
    return pickRay();
  };
  return {
    ray: raycaster.ray,
    setRay,
    pickRay,
    pickAt,
    buildingPoint() {
      // Central area only, clear of the HUD card (right) and the time bar (bottom).
      const r = canvas.getBoundingClientRect();
      const pts: { x: number; y: number }[] = [];
      for (let i = 0; i <= 12; i++) {
        for (let j = 0; j <= 8; j++) {
          pts.push({
            x: r.left + r.width * (0.25 + 0.04 * i),
            y: r.top + r.height * (0.2 + 0.06 * j),
          });
        }
      }
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      pts.sort((a, b) => Math.hypot(a.x - cx, a.y - cy) - Math.hypot(b.x - cx, b.y - cy));
      for (const p of pts) {
        if (document.elementFromPoint(p.x, p.y) !== canvas) continue;
        const hit = pickAt(p.x, p.y);
        if (hit?.kind === 'building') return { ...p, id: hit.id };
      }
      return null;
    },
  };
}
