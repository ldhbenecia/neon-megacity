import type { CameraRig } from './cameraRig';
import type { On } from './dom';
import { MAJOR_KINDS, districtViews, rigPresets } from './presets';

export function buildPresetChips(
  root: HTMLElement | null,
  rig: CameraRig,
  on: On,
): { update(): void; dispose(): void } {
  const chips: HTMLButtonElement[] = [];
  if (root) {
    for (const p of rigPresets()) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.preset = String(p.key);
      const key = document.createElement('span');
      key.className = 'chip-key';
      key.textContent = String(p.key);
      key.setAttribute('aria-hidden', 'true');
      b.append(key, p.name);
      b.setAttribute('aria-label', `${p.name} (${p.key})`);
      on(b, 'click', () => rig.goPreset(p.key));
      root.append(b);
      chips.push(b);
    }
  }
  let last: number | null | undefined;
  return {
    update() {
      if (rig.preset === last) return;
      last = rig.preset;
      for (const c of chips) {
        c.setAttribute('aria-current', String(Number(c.dataset.preset) === rig.preset));
      }
    },
    dispose() {
      for (const c of chips) c.remove();
    },
  };
}

export function buildDistrictChips(
  root: HTMLElement | null,
  pick: (id: string) => void,
  on: On,
): { mark(id: string): void; dispose(): void } {
  let current = '';
  if (root) {
    const views = districtViews();
    for (const [north, label] of [
      [true, '강북'],
      [false, '강남'],
    ] as const) {
      const row = document.createElement('div');
      row.className = 'district-row';
      const head = document.createElement('span');
      head.className = 'district-side';
      head.textContent = label;
      row.append(head);
      for (const d of views.filter((v) => v.north === north)) {
        const b = document.createElement('button');
        b.type = 'button';
        b.dataset.district = d.id;
        if (MAJOR_KINDS.has(d.kind)) b.dataset.major = '';
        b.textContent = d.name;
        on(b, 'click', () => pick(d.id));
        row.append(b);
      }
      root.append(row);
    }
  }
  return {
    mark(id) {
      if (id === current || !root) return;
      current = id;
      for (const b of root.querySelectorAll<HTMLButtonElement>('button[data-district]')) {
        b.setAttribute('aria-current', String(b.dataset.district === id));
      }
    },
    dispose() {
      root?.replaceChildren();
    },
  };
}
