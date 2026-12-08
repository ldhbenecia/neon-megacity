// Ownership (ARCHITECTURE env table): `timeLocked` and `rainTarget` are ux-owned. A user scrub
// writes `timeOfDay` only while `timeLocked` is true (the documented exception: lighting does
// not advance it while locked). Weather buttons set `rainTarget`; atmosphere eases `rain` to it.
import { Vector3 } from 'three';
import type { Ctx } from '../core/types';
import type { CameraRig } from './cameraRig';
import {
  analyticsConfigured,
  privacySignal,
  readOptOut,
  setAnalyticsOptOut,
  storage,
} from './analytics';
import type { Hud } from './hud';
import { createMinimap } from './minimap';
import type { Perf } from './perf';
import { districtViewById } from './presets';
import { listen } from './dom';
import { buildDistrictChips, buildPresetChips } from './panelChips';
import { wireQuality } from './panelQuality';
import { wireTimeline } from './panelTimeline';
import { wireWeather } from './panelWeather';

export { RAIN_STEPS, rainStep } from './panelWeather';

export interface Controls {
  update(): void;
  /** Marks the chip of the zone the camera looks at ('' for none). */
  markDistrict(id: string): void;
  dispose(): void;
}

export function createControls(ctx: Ctx, rig: CameraRig, hud: Hud, perf: Perf): Controls {
  const { env } = ctx;
  const toggle = document.getElementById('panel-toggle');
  const panel = document.getElementById('panel');
  const chipsRoot = document.getElementById('preset-chips');
  const swCine = document.getElementById('sw-cinematic');
  const swFly = document.getElementById('sw-fly');
  const openHelp = document.getElementById('open-help');
  const cleanup: (() => void)[] = [];
  const on = listen(cleanup);

  const hudRoot = document.getElementById('hud');
  // Same breakpoint as the compact rules in style.css: the panel and the card take turns there.
  const compact = window.matchMedia('(max-width: 640px), (max-height: 520px)');
  const setPanel = (open: boolean, focus = false): void => {
    if (!panel || !toggle) return;
    // The help sheet and the panel never share the screen.
    if (open) hud.toggleHelp(false);
    panel.hidden = !open;
    if (hudRoot) hudRoot.dataset.panel = open ? 'open' : 'closed';
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? '도시 설정 닫기' : '도시 설정 열기');
    if (open && focus) panel.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  };
  on(toggle, 'click', (e) => setPanel(panel ? panel.hidden !== false : false, e.detail === 0));
  // Esc closes the panel first (capture: before the rig's Esc deselects or leaves fly mode).
  on(
    window,
    'keydown',
    (e) => {
      if (e.code !== 'Escape' || !panel || panel.hidden !== false) return;
      e.stopImmediatePropagation();
      setPanel(false);
      toggle?.focus({ preventScroll: true });
    },
    { capture: true },
  );
  on(ctx.renderer.domElement, 'pointerdown', () => setPanel(false));
  cleanup.push(
    hud.onCard((open) => {
      // Not while the user works in the panel: the card waits behind it (style.css) instead.
      if (open && compact.matches && !panel?.contains(document.activeElement)) setPanel(false);
    }),
    hud.onHelp((open) => {
      if (open) setPanel(false);
    }),
    () => {
      if (hudRoot) delete hudRoot.dataset.panel;
    },
  );
  on(openHelp, 'click', () => {
    setPanel(false);
    hud.toggleHelp(true);
  });

  wireWeather(env, on, panel);
  const presetChips = buildPresetChips(chipsRoot, rig, on);
  const goDistrict = (id: string): void => {
    rig.goDistrict(id);
    if (compact.matches) setPanel(false);
  };

  const viewDir = new Vector3();
  const minimapCanvas = document.getElementById('minimap');
  const minimap =
    minimapCanvas instanceof HTMLCanvasElement
      ? createMinimap(minimapCanvas, goDistrict, (id) => districtViewById(id) !== undefined)
      : null;
  if (minimap) cleanup.push(() => minimap.dispose());
  const districtRoot = document.getElementById('district-chips');
  const districtGroup = document.getElementById('district-group');
  // On a phone the long list would hide the whole city behind the panel: start folded there.
  if (districtGroup instanceof HTMLDetailsElement && compact.matches) districtGroup.open = false;
  const districtChips = buildDistrictChips(districtRoot, goDistrict, on);
  cleanup.push(() => districtChips.dispose());

  // Visit statistics opt-out: shown only in builds that carry a measurement id.
  const swAnalytics = document.getElementById('sw-analytics');
  // Hidden for Do Not Track / GPC visitors: nothing is sent, so there is nothing to switch.
  if (swAnalytics && analyticsConfigured() && !privacySignal()) {
    swAnalytics.hidden = false;
    let sending = !readOptOut(storage());
    swAnalytics.setAttribute('aria-checked', String(sending));
    on(swAnalytics, 'click', () => {
      sending = !sending;
      setAnalyticsOptOut(!sending);
      swAnalytics.setAttribute('aria-checked', String(sending));
    });
  }

  on(swCine, 'click', () => {
    rig.setCinematic(rig.mode !== 'cinematic');
    if (rig.mode === 'cinematic') setPanel(false);
  });
  on(swFly, 'click', () => {
    rig.setFly(rig.mode !== 'fly');
    if (rig.mode === 'fly') setPanel(false);
  });

  const timeline = wireTimeline(env, on);
  let lastMode = '';
  const quality = wireQuality(perf, on);

  return {
    markDistrict(id) {
      districtChips.mark(id);
    },
    update() {
      if (minimap && panel?.hidden === false) {
        ctx.camera.getWorldDirection(viewDir);
        minimap.update(ctx.camera.position.x, ctx.camera.position.z, viewDir.x, viewDir.z);
      }
      timeline.update();
      if (rig.mode !== lastMode) {
        lastMode = rig.mode;
        swCine?.setAttribute('aria-checked', String(rig.mode === 'cinematic'));
        swFly?.setAttribute('aria-checked', String(rig.mode === 'fly'));
      }
      presetChips.update();
      quality.render();
    },
    dispose() {
      for (const fn of cleanup) fn();
      presetChips.dispose();
    },
  };
}
