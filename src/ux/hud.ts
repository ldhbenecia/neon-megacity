import { type BuildingSpec } from '../city/layout';
import { clockMinutes, formatClock } from '../core/clock';
import { type CardInfo, buildingCard } from './cardInfo';

export type RigMode = 'orbit' | 'fly' | 'cinematic' | 'flight';

export interface Hud {
  setMode(mode: RigMode): void;
  /** Name of the zone the camera looks at, next to the brand ('' hides it). */
  setDistrict(name: string): void;
  /** Called with true when a building card opens, false when it closes. */
  onCard(fn: (open: boolean) => void): () => void;
  /** Called with true when the help sheet opens, false when it closes. */
  onHelp(fn: (open: boolean) => void): () => void;
  showCard(b: BuildingSpec | null): void;
  toast(text: string): void;
  toggle(force?: boolean): boolean;
  toggleHelp(force?: boolean): boolean;
  readonly helpOpen: boolean;
  showHint(): void;
  readonly visible: boolean;
  update(timeOfDay: number): void;
  dispose(): void;
}

const HINT_MS = 7000;

export function createHud(opts: {
  visible: boolean;
  onDeselect?: () => void;
  /** Leaves fly mode or the cinematic (the × next to the mode label on touch screens). */
  onModeExit?: () => void;
}): Hud {
  const root = document.getElementById('hud');
  const clockEl = document.getElementById('clock');
  const modeEl = document.getElementById('hud-mode');
  const modeExit = document.getElementById('hud-mode-exit');
  // Touch screens have no Esc key: a × button leaves the mode instead of the "Esc로 끄기" hint.
  const coarse = window.matchMedia('(pointer: coarse)');
  // Same breakpoint as the title-row rules in style.css: a short mouse label on narrow screens.
  const narrow = window.matchMedia('(max-width: 640px)');
  const onModeExit = (): void => opts.onModeExit?.();
  modeExit?.addEventListener('click', onModeExit);
  // Re-read on pointer or width changes too (a trackpad attached to a tablet, a rotated phone).
  const renderMode = (): void => {
    if (!modeEl) return;
    const fly = coarse.matches
      ? '비행 모드'
      : narrow.matches
        ? '비행 · Esc'
        : '비행 모드 · Esc로 끄기';
    const label = mode === 'fly' ? fly : mode === 'cinematic' ? '시네마틱' : '';
    modeEl.textContent = label;
    modeEl.hidden = label === '';
    if (modeExit) modeExit.hidden = label === '' || !coarse.matches;
  };
  coarse.addEventListener('change', renderMode);
  narrow.addEventListener('change', renderMode);
  const card = document.getElementById('hud-card');
  const toastEl = document.getElementById('hud-toast');
  const hint = document.getElementById('hud-hint');
  const help = document.getElementById('help');
  const helpClose = document.getElementById('help-close');
  const cardClose = document.getElementById('card-close');
  let clockMins = -1;
  let mode: RigMode | null = null;
  let toastTimer = 0;
  let hintTimer = 0;
  let visible = true;
  let helpReturn: HTMLElement | null = null;
  const districtEl = document.getElementById('hud-district');
  let district = '';
  const cardListeners = new Set<(open: boolean) => void>();
  const helpListeners = new Set<(open: boolean) => void>();
  // Overlay layout rules live in style.css, keyed by these attributes on #hud.
  const mark = (name: 'card' | 'help', open: boolean): void => {
    if (root) root.dataset[name] = open ? 'open' : 'closed';
  };

  const field = (name: string, text: string): void => {
    const el = card?.querySelector<HTMLElement>(`[data-field="${name}"]`);
    if (el) el.textContent = text;
  };
  const hideHint = (): void => {
    clearTimeout(hintTimer);
    if (hint) hint.hidden = true;
  };
  const onCardClose = (): void => opts.onDeselect?.();
  const onHelpClose = (): void => {
    hud.toggleHelp(false);
  };
  cardClose?.addEventListener('click', onCardClose);
  helpClose?.addEventListener('click', onHelpClose);

  const hud: Hud = {
    get visible() {
      return visible;
    },
    showHint() {
      if (!hint) return;
      hint.hidden = false;
      clearTimeout(hintTimer);
      hintTimer = window.setTimeout(hideHint, HINT_MS);
    },
    get helpOpen() {
      return help ? help.hidden === false : false;
    },
    setMode(m) {
      if (m === mode) return;
      mode = m;
      if (root) root.dataset.mode = m;
      renderMode();
      if (m !== 'orbit' && m !== 'flight') hideHint();
    },
    setDistrict(name) {
      if (name === district || !districtEl) return;
      district = name;
      districtEl.textContent = name;
    },
    onCard(fn) {
      cardListeners.add(fn);
      return () => cardListeners.delete(fn);
    },
    onHelp(fn) {
      helpListeners.add(fn);
      return () => helpListeners.delete(fn);
    },
    showCard(b) {
      if (!card) return;
      if (b) {
        const info = buildingCard(b);
        for (const k of Object.keys(info) as (keyof CardInfo)[]) field(k, info[k]);
      }
      card.hidden = !b;
      mark('card', !!b);
      for (const fn of cardListeners) fn(!!b);
    },
    toast(text) {
      if (!toastEl) return;
      toastEl.textContent = text;
      toastEl.classList.add('is-in');
      clearTimeout(toastTimer);
      toastTimer = window.setTimeout(() => toastEl.classList.remove('is-in'), 1600);
    },
    toggle(force) {
      visible = force ?? !visible;
      root?.classList.toggle('is-hidden', !visible);
      return visible;
    },
    toggleHelp(force) {
      if (!help) return false;
      const isOpen = help.hidden === false;
      const open = force ?? !isOpen;
      if (open === isOpen) return open;
      help.hidden = !open;
      mark('help', open);
      for (const fn of helpListeners) fn(open);
      if (open) {
        hideHint();
        helpReturn = document.activeElement instanceof HTMLElement ? document.activeElement : null;
        helpClose?.focus({ preventScroll: true });
      } else {
        helpReturn?.focus({ preventScroll: true });
        helpReturn = null;
      }
      return open;
    },
    update(timeOfDay) {
      const mins = clockMinutes(timeOfDay);
      if (clockEl && mins !== clockMins) {
        clockMins = mins;
        clockEl.textContent = formatClock(mins);
      }
    },
    dispose() {
      clearTimeout(toastTimer);
      clearTimeout(hintTimer);
      cardClose?.removeEventListener('click', onCardClose);
      modeExit?.removeEventListener('click', onModeExit);
      coarse.removeEventListener('change', renderMode);
      narrow.removeEventListener('change', renderMode);
      helpClose?.removeEventListener('click', onHelpClose);
      cardListeners.clear();
      helpListeners.clear();
      if (root) {
        delete root.dataset.card;
        delete root.dataset.help;
      }
    },
  };
  hud.toggle(opts.visible);
  hud.setMode('orbit');
  return hud;
}
