import * as THREE from 'three';
import type { Vec3 } from '../city/layout';
import { easeInOutCubic, type Pose } from './motion';
import { CINEMATIC_ORDER, cinematicKeys, rigPresets } from './presets';

const CINEMATIC_LOOP_S = 180;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

export interface RigCinematic {
  readonly target: THREE.Vector3;
  // 카메라에서 가장 가까운 경로 지점에서, from 자세로부터 섞어 들어가며 시작한다.
  start(from: Pose): void;
  // 카메라를 옮기고 이번 프레임의 목표 시야각을 돌려준다.
  step(dt: number, elapsed: number): number;
}

function buildPath(): { pos: THREE.CatmullRomCurve3; tgt: THREE.CatmullRomCurve3 } {
  const presets = rigPresets();
  const pts = CINEMATIC_ORDER.map((k) => presets[k - 1]).filter((p) => p !== undefined);
  const { positions, targets } = cinematicKeys(pts);
  const curve = (v: Vec3[]): THREE.CatmullRomCurve3 =>
    new THREE.CatmullRomCurve3(
      v.map((p) => new THREE.Vector3(p.x, p.y, p.z)),
      true,
      'centripetal',
    );
  return { pos: curve(positions), tgt: curve(targets) };
}

export function createRigCinematic(camera: THREE.Camera): RigCinematic {
  let path: ReturnType<typeof buildPath> | null = null;
  let u = 0;
  let blend = 0;
  const from: Pose = { position: { x: 0, y: 0, z: 0 }, target: { x: 0, y: 0, z: 0 } };
  const target = new THREE.Vector3();

  return {
    target,
    start(pose) {
      path ??= buildPath();
      let best = Infinity;
      for (let i = 0; i < 200; i++) {
        const d = path.pos.getPointAt(i / 200, _v).distanceToSquared(camera.position);
        if (d < best) {
          best = d;
          u = i / 200;
        }
      }
      Object.assign(from, pose);
      blend = 0;
    },
    step(dt, elapsed) {
      if (path) {
        u = (u + dt / CINEMATIC_LOOP_S) % 1;
        const t = path.pos.getUtoTmapping(u, 0);
        path.pos.getPoint(t, _v);
        path.tgt.getPoint(t, target);
        if (blend < 1) {
          blend = Math.min(1, blend + dt / 2.5);
          const e = easeInOutCubic(blend);
          _w.set(from.position.x, from.position.y, from.position.z);
          _v.lerpVectors(_w, _v, e);
          _w.set(from.target.x, from.target.y, from.target.z);
          target.lerpVectors(_w, target, e);
        }
        camera.position.copy(_v);
      }
      return 54 + 4 * Math.sin((elapsed * Math.PI * 2) / 23);
    },
  };
}
