// Loaded with import() after the first frame (see initUx): the control panel, its mini-map and the
// zone labels are not needed to draw the city, so they stay out of the first-load bundle. The
// panel frame, toggle and timeline are static in index.html; the preset and zone chips and the
// zone label buttons are built here, inside the closed panel or above 600 m only.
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
  let zoneLabels: ReturnType<typeof createZoneLabels> | null = null;
  try {
    zoneLabels = labelsRoot
      ? createZoneLabels(labelsRoot, ctx.renderer.domElement, (id) => rig.goDistrict(id))
      : null;
  } catch (err) {
    // Half-wired is worse than none: drop the controls' listeners before reporting the failure.
    controls.dispose();
    throw err;
  }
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
