import { describe, expect, it, vi } from 'vitest';
import type { BuildingsPrebuilt, TerrainPrebuilt } from '../src/city/loadLayout';
import type { Layout } from '../src/city/types';
import {
  awaitPrebuilt,
  providePrebuilt,
  takePrebuilt,
  type PrebuiltFallbacks,
} from '../src/core/prebuilt';

const layout = { seed: 1 } as unknown as Layout;
const WORKER = { ground: 'worker' } as unknown as TerrainPrebuilt;
const MAIN = { ground: 'main' } as unknown as TerrainPrebuilt;

function fallbacks(): PrebuiltFallbacks & { terrain: ReturnType<typeof vi.fn> } {
  return {
    terrain: vi.fn(() => Promise.resolve(MAIN)),
    buildings: vi.fn(() => Promise.resolve({} as BuildingsPrebuilt)),
  };
}

describe('prebuilt', () => {
  it("uses the worker's entry and never loads the fallback", async () => {
    const f = fallbacks();
    providePrebuilt('terrain', Promise.resolve(WORKER), Promise.resolve(layout));
    await awaitPrebuilt('terrain', f);
    expect(takePrebuilt('terrain', layout)).toBe(WORKER);
    expect(f.terrain).not.toHaveBeenCalled();
  });

  it('builds on the main thread when the worker gave none or failed', async () => {
    for (const data of [Promise.resolve(null), Promise.reject(new Error('worker'))]) {
      const f = fallbacks();
      providePrebuilt('terrain', data, Promise.resolve(layout));
      await awaitPrebuilt('terrain', f);
      expect(f.terrain).toHaveBeenCalledWith(layout);
      expect(takePrebuilt('terrain', layout)).toBe(MAIN);
    }
  });

  it('is taken once and only for its layout; modules without an entry resolve at once', async () => {
    providePrebuilt('terrain', Promise.resolve(WORKER), Promise.resolve(layout));
    await awaitPrebuilt('terrain', fallbacks());
    expect(() => takePrebuilt('terrain', { seed: 2 } as unknown as Layout)).toThrow(/terrain/);
    expect(() => takePrebuilt('terrain', layout)).toThrow(/terrain/);
    await expect(awaitPrebuilt('neon', fallbacks())).resolves.toBeUndefined();
  });
});
