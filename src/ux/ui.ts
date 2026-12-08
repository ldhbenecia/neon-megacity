// initUx가 첫 프레임 뒤 import()로 불러온다. 도시를 그리는 데 필요 없어 첫 로드 번들에서 뺀다.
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
  let zoneLabels: ReturnType<typeof createZoneLabels> | null = null;
  try {
    zoneLabels = labelsRoot
      ? createZoneLabels(labelsRoot, ctx.renderer.domElement, (id) => rig.goDistrict(id))
      : null;
  } catch (err) {
    controls.dispose(); // 반쯤 연결된 채로 두지 않는다
    throw err;
  }
  return {
    update() {
      controls.update();
      if (zoneLabels) {
        const shown = hud.visible && rig.mode !== 'fly' && rig.mode !== 'cinematic';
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
