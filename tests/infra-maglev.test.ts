import { describe, expect, it } from 'vitest';
import { LAYOUT, type Bridge } from '../src/city/layout';
import {
  bridgeFrame,
  islandRange,
  lowerUse,
  pierStations,
  stationPlan,
  trackCenters,
  tubeKeepOut,
} from '../src/infra/bridges';
import { STATION_LEN, stationS, tubeLanes, tubeSegments } from '../src/infra/maglev';

/** neon's train body half width (traffic.ts carBodyGeometry, 3.1 m). */
const TRAIN_HALF = 1.55;

const bridge = (id: string): Bridge => LAYOUT.bridges.find((b) => b.id === id)!;

describe('infra: maglev tubes and stations', () => {
  it('tube segments stay over the water and clear of every keep-out range', () => {
    for (const b of LAYOUT.bridges.filter((x) => x.rail)) {
      const f = bridgeFrame(b);
      const keep = tubeKeepOut(b, f);
      for (const [s0, s1] of tubeSegments(f, keep)) {
        expect(s1 - s0).toBeGreaterThanOrEqual(12);
        expect(s0).toBeGreaterThanOrEqual(-f.spanHalf + 14 - 1e-9);
        expect(s1).toBeLessThanOrEqual(f.spanHalf - 14 + 1e-9);
        for (const [k0, k1] of keep)
          expect(s1 <= k0 || s0 >= k1, `${b.id} ${s0}..${s1}`).toBe(true);
      }
    }
    const hr = bridge('br-hangang-rail');
    const f = bridgeFrame(hr);
    const isl = islandRange(hr, f)!;
    const st = stationPlan(hr, f)!.plan;
    const keep = tubeKeepOut(hr, f);
    expect(keep).toContainEqual([isl.s0, isl.s1]);
    expect(keep).toContainEqual([st.s - STATION_LEN / 2 - 3, st.s + STATION_LEN / 2 + 3]);
  });

  it('cuts a segment around a keep-out range and drops short pieces', () => {
    const f = bridgeFrame(bridge('br-dongho'));
    const all = tubeSegments(f);
    const [a0, a1] = all[0]!;
    const cut = tubeSegments(f, [[a0 + 20, a0 + 25]]);
    expect(cut).toContainEqual([a0, a0 + 20]);
    expect(cut).toContainEqual([a0 + 25, a1]);
    expect(tubeSegments(f, [[a0 + 5, a1]]).some(([s0]) => s0 === a0)).toBe(false);
  });

  it('tube lanes hold a train with room to spare and never overlap', () => {
    const own = tubeLanes([-18, -6, 6, 18], false);
    for (const lane of own) expect(lane.half).toBeGreaterThan(TRAIN_HALF + 0.5);
    for (let i = 1; i < own.length; i++) {
      expect(own[i]!.l - own[i]!.half).toBeGreaterThan(own[i - 1]!.l + own[i - 1]!.half);
    }
    const [shared] = tubeLanes([-2, 2], true);
    expect(shared!.l).toBe(0);
    expect(shared!.half - 2).toBeGreaterThan(TRAIN_HALF);
    expect(tubeLanes([], true)).toEqual([]);
  });

  it('platforms and lift cores stay clear of the trains', () => {
    for (const id of ['br-hangang-rail', 'br-cheongdam']) {
      const b = bridge(id);
      const st = stationPlan(b, bridgeFrame(b))!.plan;
      const tracks =
        id === 'br-cheongdam'
          ? trackCenters(lowerUse(b))
          : [-18, -6, 6, 18].map((t) => (t * b.width) / 48);
      for (const t of tracks) {
        for (const p of st.platforms)
          expect(Math.abs(p.l - t) - p.half, id).toBeGreaterThan(TRAIN_HALF);
        for (const c of st.cores) {
          expect(Math.abs(c - t) - (st.coreSize ?? 3.4) / 2, id).toBeGreaterThan(TRAIN_HALF);
        }
      }
    }
    expect(stationPlan(bridge('br-dongho'), bridgeFrame(bridge('br-dongho')))).toBeUndefined();
  });

  it('a station sits on the stop island, or mid span clear of the piers', () => {
    const hr = bridge('br-hangang-rail');
    const fh = bridgeFrame(hr);
    const isl = islandRange(hr, fh)!;
    expect(stationS(hr, fh)).toBeCloseTo((isl.s0 + isl.s1) / 2, 9);
    const cd = bridge('br-cheongdam');
    const fc = bridgeFrame(cd);
    const st = stationPlan(cd, fc)!.plan;
    expect(st.s).toBe(stationS(cd, fc));
    // Its core stands in the river under the deck: keep it a pier's half depth plus room away.
    const coreS = st.coreS ?? st.s + STATION_LEN / 2 - 4;
    for (const p of pierStations(cd, fc)) {
      expect(Math.abs(coreS - p) - (st.coreSize ?? 3.4) / 2).toBeGreaterThan(6);
    }
  });
});
