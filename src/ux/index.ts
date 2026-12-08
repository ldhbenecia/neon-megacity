import { smoothstep } from '../city/math';
import type { CameraPreset } from '../core/query';
import type { Ctx, Quality } from '../core/types';
import { createCameraRig, type CameraRig, type RigDebug } from './cameraRig';
import { createHud, type Hud } from './hud';
import { nextFrame, reducedMotion } from './loader';
import type { UserTier } from './quality';
import { estimateMemory } from './memory';
import { createPerf, type FrameStats, type Perf } from './perf';
import {
  LAYOUT,
  buildingContaining,
  riverSignedDistance,
  riversideHalfAt,
  zoneAt,
} from '../city/layout';
import {
  camPose,
  DEFAULT_PRESET,
  districtViewById,
  rigPreset,
  rigPresets,
  safePose,
} from './presets';
import { parseUxQuery, poseInLimits } from './query';
import type { Ui } from './ui';

export { createLoader, nextFrame } from './loader';
export { parseUxQuery } from './query';

export interface Ux {
  rig: CameraRig;
  hud: Hud;
  perf: Perf;
  beforeUpdate(dt: number, elapsed: number): void;
  afterUpdate(dt: number, elapsed: number): void;
  frameStart(): void;
  frameEnd(dt: number): void;
  powerOn(): void;
  readonly powered: boolean;
  readonly uiState: 'loading' | 'ready' | 'failed';
  dispose(): void;
}

export interface UxOptions {
  cam?: CameraPreset;
  resize: () => void;
  /** env.quality came from ?quality= or a stored pick: the controller leaves it alone. */
  manualQuality: boolean;
  /** The renderer-based tier guess, used when the user switches back to automatic quality. */
  autoTier: UserTier;
  /** Runs the ctx.onQuality handlers after a runtime tier change. */
  emitQuality: (q: Quality) => void;
}

const POWER_S = 1.2;

export function initUx(ctx: Ctx, opts: UxOptions): Ux {
  const q = parseUxQuery(window.location.search);
  const reduceMotion = reducedMotion();
  // safePose may lower the target onto the camera (e.g. a target straight above it).
  const pose = q.pose ? safePose(LAYOUT, q.pose) : undefined;
  const custom = pose && poseInLimits(pose) ? pose : undefined;
  const startDistrict = q.district ? districtViewById(q.district) : undefined;
  const deterministic =
    custom !== undefined ||
    startDistrict !== undefined ||
    opts.cam !== undefined ||
    q.preset !== undefined;
  const hud = createHud({
    visible: q.hud,
    onDeselect: () => rig.select(null),
    onModeExit: () => {
      if (rig.mode === 'fly') rig.setFly(false);
      else if (rig.mode === 'cinematic') rig.setCinematic(false);
    },
  });
  const initial = custom
    ? custom
    : startDistrict
      ? startDistrict
      : opts.cam
        ? camPose(opts.cam)
        : rigPreset(q.preset ?? DEFAULT_PRESET);
  const rig = createCameraRig(ctx, {
    initial,
    dollyIn: !deterministic,
    idleCinematic: !deterministic,
    hud,
  });
  const perf = createPerf(ctx, {
    overlay: q.stats,
    resize: opts.resize,
    manual: opts.manualQuality,
    autoTier: opts.autoTier,
    emitQuality: opts.emitQuality,
  });
  // Panel, mini-map and zone labels arrive in their own chunk once the first frame is out; the
  // city counts as powered only after they are attached, so tests and scripts see the full UI.
  let ui: Ui | null = null;
  let uiState: 'loading' | 'ready' | 'failed' = 'loading';
  let disposed = false;
  const hudRoot = document.getElementById('hud');
  const setUiState = (state: typeof uiState): void => {
    uiState = state;
    // style.css dims the static controls while loading and hides them if the chunk never comes,
    // so no button sits on screen without a handler.
    if (hudRoot) hudRoot.dataset.ui = state;
    const toggle = document.getElementById('panel-toggle');
    toggle?.toggleAttribute('aria-disabled', state !== 'ready');
    // pointer-events만으로는 키보드 포커스와 입력이 막히지 않는다.
    toggle?.toggleAttribute('inert', state !== 'ready');
    document.getElementById('timeline')?.toggleAttribute('inert', state !== 'ready');
  };
  setUiState('loading');
  // One retry: a flaky network, or a tab left open across a deploy, can miss the hashed chunk once.
  const loadUi = (): Promise<typeof import('./ui')> => import('./ui').catch(() => import('./ui'));
  void nextFrame()
    .then(loadUi)
    .then((m) => {
      if (disposed) return;
      ui = m.createUi(ctx, rig, hud, perf);
      setUiState('ready');
    })
    .catch((err: unknown) => {
      console.error('UI chunk failed to load', err);
      setUiState('failed');
    });

  // ?stats only: frames rendered with the camera inside a building volume (tells a collision
  // miss apart from a rendering fault when the screen goes black).
  const inside: { frames: number; last: number | null; at: number[] | null; mode: string | null } =
    {
      frames: 0,
      last: null,
      at: null,
      mode: null,
    };
  if (q.stats) {
    window.__hangang = {
      stats: (): FrameStats => perf.stats(),
      camera: (): RigDebug => rig.debug(),
      memory: () => estimateMemory(ctx),
      preset: (key: number) => {
        if (!Number.isInteger(key) || key < 1 || key > rigPresets().length) {
          throw new RangeError(`no rig preset ${key}`);
        }
        const { position, target } = rigPreset(key);
        return { position: { ...position }, target: { ...target } };
      },
      buildingPoint: () => rig.buildingPoint(),
      inside: () => ({ ...inside, at: inside.at && [...inside.at] }),
      resetInside: () => {
        inside.frames = 0;
        inside.last = null;
        inside.at = null;
        inside.mode = null;
      },
    };
  }

  let districtFor = 0;
  let power: { t: number } | null = null;
  let powered = false;
  return {
    rig,
    hud,
    perf,
    get powered() {
      return powered && uiState === 'ready';
    },
    get uiState() {
      return uiState;
    },
    powerOn() {
      ctx.env.powerOn = 0;
      power = { t: 0 };
    },
    beforeUpdate(dt, t) {
      if (power) {
        power.t += dt;
        const dur = reduceMotion ? 0.4 : POWER_S;
        ctx.env.powerOn = smoothstep(0, dur, power.t);
        if (power.t >= dur) {
          power = null;
          powered = true;
          // The hint's 7 s start once the city is lit: on a slow device the ramp itself can take
          // seconds, and the user would otherwise never see the hint.
          if (!deterministic) hud.showHint();
        }
      }
      rig.update(dt, t);
    },
    afterUpdate(dt) {
      hud.update(ctx.env.timeOfDay);
      ui?.update();
      districtFor -= dt;
      if (districtFor <= 0) {
        districtFor = 0.5;
        const t = rig.debug().target;
        const zone = zoneAt(t.x, t.z);
        // zoneAt falls back to the riverside band off every polygon (hills, map edge): only call
        // it 한강 when the point really is on the river band.
        const onRiver =
          zone.kind === 'riverside' &&
          Math.abs(riverSignedDistance(t.x, t.z)) <= riversideHalfAt(t.x);
        hud.setDistrict(zone.kind !== 'riverside' ? zone.name : onRiver ? '한강' : '');
        ui?.markDistrict(zone.kind === 'riverside' ? '' : zone.id);
      }
      if (q.stats) {
        const p = ctx.camera.position;
        const id = buildingContaining(LAYOUT, p.x, p.y, p.z);
        if (id !== null) {
          inside.frames++;
          inside.last = id;
          inside.at = [p.x, p.y, p.z];
          inside.mode = rig.mode;
        }
      }
    },
    frameStart() {
      perf.frameStart();
    },
    frameEnd(dt) {
      perf.frameEnd(dt);
    },
    dispose() {
      disposed = true;
      ui?.dispose();
      rig.dispose();
      hud.dispose();
      perf.dispose();
      delete window.__hangang;
    },
  };
}
