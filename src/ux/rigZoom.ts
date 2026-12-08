import * as THREE from 'three';
import type { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { CAMERA_LIMITS } from '../core/query';
import { dampFactor } from './motion';
import type { RigPicker } from './rigPicker';

const ZOOM_TAU = 0.12;
const MIN_DISTANCE = CAMERA_LIMITS.minDistance;

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();

export interface RigZoom {
  // amount > 0 zooms in (log scale), toward the scene point under (clientX, clientY).
  request(amount: number, clientX: number, clientY: number, elapsed: number): void;
  step(dt: number): void;
  reset(): void;
}

export function createRigZoom(
  camera: THREE.PerspectiveCamera,
  controls: OrbitControls,
  picker: RigPicker,
  ring: number,
): RigZoom {
  let pending = 0;
  const anchor = new THREE.Vector3();
  let lastAnchorAt = -1;
  const lastAnchorPx = { x: -1e9, y: -1e9 };

  return {
    request(amount, clientX, clientY, elapsed) {
      // Keep one anchor through a continuous scroll (re-picking every event would jitter), but
      // re-pick when the cursor moved, the gesture paused, the camera has nearly reached the
      // anchor, or the anchor drifted off the cursor ray (pan / rotate between wheel events).
      picker.setRay(clientX, clientY);
      const ray = picker.ray;
      const moved = Math.hypot(clientX - lastAnchorPx.x, clientY - lastAnchorPx.y);
      const toAnchor = _w.copy(anchor).sub(ray.origin);
      const near = toAnchor.length() < MIN_DISTANCE;
      const offRay = toAnchor.normalize().dot(ray.direction) < Math.cos(0.04);
      if (moved > 8 || elapsed - lastAnchorAt > 0.25 || near || offRay) {
        const hit = picker.pickRay();
        if (hit) anchor.set(hit.point.x, hit.point.y, hit.point.z);
        else
          anchor
            .copy(ray.direction)
            .multiplyScalar(camera.position.distanceTo(controls.target))
            .add(camera.position);
        lastAnchorPx.x = clientX;
        lastAnchorPx.y = clientY;
      }
      lastAnchorAt = elapsed;
      pending += amount;
    },
    reset() {
      pending = 0;
    },
    step(dt) {
      if (pending === 0) return;
      const step = pending * dampFactor(dt, ZOOM_TAU);
      pending -= step;
      if (Math.abs(pending) < 1e-4) pending = 0;
      let s = Math.exp(-step);
      const orbit = camera.position.distanceTo(controls.target);
      const toAnchor = camera.position.distanceTo(anchor);
      if (s > 1 && orbit * s > CAMERA_LIMITS.maxDistance) {
        s = Math.max(1, CAMERA_LIMITS.maxDistance / orbit);
        // At the limit: drop the pending zoom-out so a later zoom-in reacts at once.
        pending = Math.max(pending, 0);
      }
      if (s < 1 && toAnchor * s < 6) s = Math.min(1, 6 / Math.max(toAnchor, 1e-6));
      if (s > 1) {
        // Out: around the orbit target, not the cursor, so the city stays in frame; and only as
        // far as the ridge ring (a low view stops at the ring, a high one reaches maxDistance).
        const out = (k: number): THREE.Vector3 =>
          _w.copy(camera.position).sub(controls.target).multiplyScalar(k).add(controls.target);
        if (Math.hypot(out(s).x, _w.z) > ring) {
          // Go as far as the ring this frame (bisection on the scale), then stop the gesture.
          let lo = 1;
          let hi = s;
          for (let i = 0; i < 16; i++) {
            const mid = (lo + hi) / 2;
            if (Math.hypot(out(mid).x, _w.z) > ring) hi = mid;
            else lo = mid;
          }
          out(lo);
          pending = Math.max(pending, 0);
        }
        camera.position.copy(_w);
        return;
      }
      camera.position.sub(anchor).multiplyScalar(s).add(anchor);
      controls.target.sub(anchor).multiplyScalar(s).add(anchor);
      const d = camera.position.distanceTo(controls.target);
      if (d < MIN_DISTANCE) {
        _v.copy(controls.target).sub(camera.position).normalize();
        controls.target.copy(camera.position).addScaledVector(_v, MIN_DISTANCE);
      }
    },
  };
}
