// Data a module needs at init, made off the main thread at boot (src/boot.ts). main.ts awaits a
// module's entry right before its init; when the worker failed, `awaitPrebuilt` builds it on the
// main thread with main.ts's fallback, whose code loads on demand. An entry is used only with the
// layout it was built from.
import type { BuildingsPrebuilt, TerrainPrebuilt } from '../city/loadLayout';
import type { Layout } from '../city/types';

/** What the city worker builds, by module name. */
export interface Prebuilt {
  terrain: TerrainPrebuilt;
  buildings: BuildingsPrebuilt;
}

interface Entry {
  data: Promise<unknown>;
  layout: Promise<Layout>;
}

/** Main-thread builders, run after setLayout (they read LAYOUT). */
export type PrebuiltFallbacks = { [K in keyof Prebuilt]: (layout: Layout) => Promise<Prebuilt[K]> };

const entries = new Map<string, Entry>();
const ready = new Map<string, { value: unknown; layout: Layout }>();

export function providePrebuilt<K extends keyof Prebuilt>(
  module: K,
  data: Promise<Prebuilt[K] | null>,
  layout: Promise<Layout>,
): void {
  entries.set(module, { data: data.catch(() => null), layout });
}

function isPrebuilt(module: string): module is keyof Prebuilt {
  return module === 'terrain' || module === 'buildings';
}

/**
 * Resolves once the module's entry is ready, built with `fallbacks` if the worker gave none;
 * modules without one resolve at once.
 */
export async function awaitPrebuilt(module: string, fallbacks: PrebuiltFallbacks): Promise<void> {
  const e = entries.get(module);
  if (!e || !isPrebuilt(module)) return;
  entries.delete(module);
  const [value, layout] = await Promise.all([e.data, e.layout]);
  ready.set(module, { value: value ?? (await fallbacks[module](layout)), layout });
}

/** The module's entry, once and only for `layout`. */
export function takePrebuilt<K extends keyof Prebuilt>(module: K, layout: Layout): Prebuilt[K] {
  const e = ready.get(module);
  ready.delete(module);
  if (!e || e.layout !== layout) {
    throw new Error(`${module}: no prebuilt data for this layout (awaitPrebuilt before init)`);
  }
  return e.value as Prebuilt[K];
}
