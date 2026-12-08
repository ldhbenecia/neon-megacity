import type { Layout } from '../city/layout';
import type { Ctx, FlatSign, Placement } from './signBase';

/** Hard ceiling on all sign instances (ART_DIRECTION 5.1); smaller maps get a share by area. */
export const SIGN_CAP = 16000;
const SIGNS_PER_KM2 = 1540;
// Hot streets keep every sign when the budget forces thinning (SEOUL.md 4.4).
const HOT_KINDS: ReadonlySet<string> = new Set(['nightlife', 'corridor', 'megacore']);
const MAIN_ROAD_GAP = 20;

export function signBudget(L: Pick<Layout, 'extentX' | 'extentZ'>): number {
  return Math.min(SIGN_CAP, Math.round(((L.extentX * L.extentZ) / 1e6) * SIGNS_PER_KM2));
}

export function signCount(P: Placement): number {
  return (
    P.flats.length +
    P.tubes.length +
    P.crosses.length +
    P.screens.length +
    P.rings.length +
    P.holos.length
  );
}

// Over budget, drop signs in tiers: side-street shop signs outside hot districts first, then
// hot-district shop signs, then any other wall sign. A no-op when the map fits (v2).
export function thinToBudget(
  c: Ctx,
  budget: number,
  mainGapIndex: () => (x: number, z: number) => number,
): void {
  const excess = signCount(c.out) - budget;
  if (excess <= 0) return;
  const mainGap = mainGapIndex();
  const tier = (s: FlatSign): number => {
    const shop = s.kind === 'band' || s.kind === 'blade';
    if (s.wash) return 6;
    if (!shop) return s.kind === 'crown' ? 6 : 4;
    return s.building < 0 || HOT_KINDS.has(c.L.buildings[s.building]?.district ?? '') ? 2 : 0;
  };
  const order = c.out.flats
    .map((s, i) => ({
      i,
      key: tier(s) + (mainGap(s.x, s.z) < MAIN_ROAD_GAP ? 1 : 0) + (s.seed % 9973) / 9973 / 2,
    }))
    .sort((a, z) => a.key - z.key || a.i - z.i);
  const drop = new Set(order.slice(0, excess).map((k) => k.i));
  c.out.flats = c.out.flats.filter((_, i) => !drop.has(i));
  if (signCount(c.out) > budget) {
    console.warn(`neon: ${signCount(c.out)} signs exceed the budget of ${budget}`);
  }
}
