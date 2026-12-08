export const CLOUD_LAYERS = { lowY: 650, highY: 1400 } as const;

// Bounded shader time keeps float32 precise. Clouds wrap at 1e5 s because every
// drift rate times 1e5 is a whole texture tile, so that wrap is seamless. Star twinkle rates and
// lens drop periods are snapped in their shaders to whole cycles per wrap, so those wraps are
// seamless too. Rain cannot be: a slanted drop never returns to a lattice point, so its wrap
// reshuffles the streaks for one frame; at 1e4 s (2.8 h) that is rare, and float32 still
// resolves 1 ms of time and 2 cm of rain travel (24 m/s × 1e4 s).
export const TIME_WRAP = { rain: 10000, lens: 10000, stars: 10000, clouds: 100000 } as const;

export function wrapTime(t: number, period: number): number {
  return ((t % period) + period) % period;
}
