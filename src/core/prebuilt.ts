import type { BuildingsPrebuilt, TerrainPrebuilt } from '../city/loadLayout';
import type { Layout } from '../city/types';

export interface Prebuilt {
  terrain: TerrainPrebuilt;
  buildings: BuildingsPrebuilt;
}

const pending = new Map<string, Promise<unknown>>();
const ready = new Map<string, { value: unknown; layout: Layout }>();

export function providePrebuilt<K extends keyof Prebuilt>(
  module: K,
  data: Promise<Prebuilt[K] | null>,
  layout: Promise<Layout>,
): void {
  pending.set(
    module,
    Promise.all([data, layout]).then(
      ([value, l]) => {
        if (value != null) ready.set(module, { value, layout: l });
      },
      () => {},
    ),
  );
}

export function awaitPrebuilt(module: string): Promise<unknown> {
  return pending.get(module) ?? Promise.resolve();
}

// 항목은 한 번만, 그 항목을 만든 레이아웃에만 준다. 두 번째 init은 직접 만든다
export function takePrebuilt<K extends keyof Prebuilt>(
  module: K,
  layout: Layout,
): Prebuilt[K] | null {
  const e = ready.get(module);
  ready.delete(module);
  return e && e.layout === layout ? (e.value as Prebuilt[K]) : null;
}

// 부팅 때 병렬로 받는 모듈 청크: main은 그 모듈 init 전에 awaitPrebuilt로 기다린다
export function provideBootChunk(module: string, loaded: Promise<unknown>): void {
  pending.set(
    module,
    loaded.catch(() => {}),
  );
}
