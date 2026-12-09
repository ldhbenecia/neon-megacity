import type { CameraRig } from './cameraRig';
import type { On } from './dom';
import { MAJOR_KINDS, districtViews, landmarkViews, rigPresets } from './presets';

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

function sideRows<T extends { north: boolean }>(
  root: HTMLElement,
  items: readonly T[],
  button: (item: T) => HTMLButtonElement,
): void {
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
    for (const item of items) if (item.north === north) row.append(button(item));
    root.append(row);
  }
}

export function buildDistrictChips(
  root: HTMLElement | null,
  pick: (id: string) => void,
  on: On,
): { mark(id: string): void; dispose(): void } {
  let current = '';
  if (root) {
    sideRows(root, districtViews(), (d) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.district = d.id;
      if (MAJOR_KINDS.has(d.kind)) b.dataset.major = '';
      b.textContent = d.name;
      on(b, 'click', () => pick(d.id));
      return b;
    });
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

export function buildLandmarkChips(
  root: HTMLElement | null,
  pick: (id: string) => void,
  on: On,
): { dispose(): void } {
  if (root) {
    sideRows(root, landmarkViews(), (l) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.landmark = l.id;
      b.textContent = l.name;
      on(b, 'click', () => pick(l.id));
      return b;
    });
  }
  return {
    dispose() {
      root?.replaceChildren();
    },
  };
}
