// Loaded with import() after the first frame (see initUx): the control panel, its mini-map and the
// zone labels are not needed to draw the city, so they stay out of the first-load bundle. Their
// markup is static in index.html, so nothing shifts when they attach.
import type { Ctx } from '../core/types';
import type { CameraRig } from './cameraRig';
import { createControls } from './controls';
import type { Hud } from './hud';
import type { Perf } from './perf';
import { createZoneLabels } from './zoneLabels';

export interface Ui {
  update(): void;
  markDistrict(id: string): void;
  dispose(): void;
}

export function createUi(ctx: Ctx, rig: CameraRig, hud: Hud, perf: Perf): Ui {
  const controls = createControls(ctx, rig, hud, perf);
  const labelsRoot = document.getElementById('zone-labels');
  const hudRoot = document.getElementById('hud');
  const zoneLabels = labelsRoot
    ? createZoneLabels(labelsRoot, ctx.renderer.domElement, (id) => rig.goDistrict(id))
    : null;
  return {
    update() {
      controls.update();
      if (zoneLabels) {
        const mode = hudRoot?.dataset.mode;
        const shown =
          !hudRoot?.classList.contains('is-hidden') && mode !== 'fly' && mode !== 'cinematic';
        zoneLabels.update(ctx.camera, shown);
      }
    },
    markDistrict(id) {
      controls.markDistrict(id);
    },
    dispose() {
      zoneLabels?.dispose();
      controls.dispose();
    },
  };
}
