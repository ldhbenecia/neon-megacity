import * as THREE from 'three';
import { surfaceHeight } from '../city/layout';
import { dampFactor, moveSpeed } from './motion';

const MOVE_TAU = 0.25;

// KeyboardEvent.code 기준이라 자판 배치(한글 IME 포함)와 무관하다.
export const MOVE_KEYS = new Set([
  'KeyW',
  'KeyA',
  'KeyS',
  'KeyD',
  'KeyQ',
  'KeyE',
  'ArrowUp',
  'ArrowDown',
  'ArrowLeft',
  'ArrowRight',
]);

const _move = new THREE.Vector3();
const _step = new THREE.Vector3();

export function isHudButton(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && target.closest('#hud button') !== null;
}

export function isTyping(target: EventTarget | null): boolean {
  return (
    target instanceof HTMLElement &&
    target.closest('input, textarea, select, [contenteditable="true"], .lil-gui') !== null
  );
}

const keyAxis = (
  pressed: ReadonlySet<string>,
  pos: string,
  alt: string,
  neg: string,
  alt2: string,
): number =>
  (pressed.has(pos) || pressed.has(alt) ? 1 : 0) - (pressed.has(neg) || pressed.has(alt2) ? 1 : 0);

// 눌린 키로 vel을 감쇠 갱신하고 이번 프레임 이동량을 돌려준다(돌려준 벡터는 다음 호출 때 재사용).
export function keyboardStep(
  pressed: ReadonlySet<string>,
  vel: THREE.Vector3,
  dt: number,
  position: THREE.Vector3,
  forward: THREE.Vector3,
  right: THREE.Vector3,
): THREE.Vector3 {
  const f = keyAxis(pressed, 'KeyW', 'ArrowUp', 'KeyS', 'ArrowDown');
  const s = keyAxis(pressed, 'KeyD', 'ArrowRight', 'KeyA', 'ArrowLeft');
  const u = keyAxis(pressed, 'KeyE', 'KeyE', 'KeyQ', 'KeyQ');
  const height = position.y - surfaceHeight(position.x, position.z);
  const speed = moveSpeed(height, pressed.has('ShiftLeft') || pressed.has('ShiftRight'));
  _move.set(0, 0, 0).addScaledVector(forward, f).addScaledVector(right, s);
  if (_move.lengthSq() > 1) _move.normalize();
  _move.multiplyScalar(speed);
  _move.y += u * speed * 0.6;
  vel.lerp(_move, dampFactor(dt, MOVE_TAU));
  if (vel.lengthSq() < 1e-4) vel.set(0, 0, 0);
  return _step.copy(vel).multiplyScalar(dt);
}
