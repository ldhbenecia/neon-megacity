import { describe, expect, it, vi } from 'vitest';
import type { BuildingsPrebuilt } from '../src/city/loadLayout';
import type { Layout } from '../src/city/types';

const layout = { seed: 1 } as unknown as Layout;
const other = { seed: 2 } as unknown as Layout;
const data = { puddle: new Uint8Array(1) } as unknown as BuildingsPrebuilt;

async function fresh(): Promise<typeof import('../src/core/prebuilt')> {
  vi.resetModules();
  return import('../src/core/prebuilt');
}

describe('awaitPrebuilt fallback', () => {
  it('uses the worker data and never calls the fallback when it arrived', async () => {
    const p = await fresh();
    const build = vi.fn(() => Promise.resolve(data));
    p.providePrebuilt('buildings', Promise.resolve(data), Promise.resolve(layout));
    p.provideFallback('buildings', build);
    await p.awaitPrebuilt('buildings', layout);
    expect(build).not.toHaveBeenCalled();
    expect(p.takePrebuilt('buildings', layout)).toBe(data);
  });

  it('builds on the main thread when the worker gave nothing', async () => {
    const p = await fresh();
    const build = vi.fn(() => Promise.resolve(data));
    p.providePrebuilt('buildings', Promise.resolve(null), Promise.resolve(layout));
    p.provideFallback('buildings', build);
    await p.awaitPrebuilt('buildings', layout);
    expect(build).toHaveBeenCalledWith(layout);
    expect(p.takePrebuilt('buildings', layout)).toBe(data);
  });

  it('rebuilds for a layout other than the one the worker built for', async () => {
    const p = await fresh();
    const build = vi.fn(() => Promise.resolve(data));
    p.providePrebuilt('buildings', Promise.resolve(data), Promise.resolve(other));
    p.provideFallback('buildings', build);
    await p.awaitPrebuilt('buildings', layout);
    expect(build).toHaveBeenCalledOnce();
  });

  it('rejects when the fallback chunk fails, so the boot shows its error screen', async () => {
    const p = await fresh();
    p.providePrebuilt('buildings', Promise.resolve(null), Promise.resolve(layout));
    p.provideFallback('buildings', () => Promise.reject(new Error('offline')));
    await expect(p.awaitPrebuilt('buildings', layout)).rejects.toThrow('offline');
  });

  it('only waits when no layout is given', async () => {
    const p = await fresh();
    const build = vi.fn(() => Promise.resolve(data));
    p.providePrebuilt('buildings', Promise.resolve(null), Promise.resolve(layout));
    p.provideFallback('buildings', build);
    await p.awaitPrebuilt('buildings');
    expect(build).not.toHaveBeenCalled();
  });
});
