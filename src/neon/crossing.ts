import type { Road } from '../city/types';
import { pathLoop, type Path, type Vehicle } from './lanes';

export interface CrossingWindow {
  period: number; // s, 경로의 차들이 한 바퀴 도는 시간. 0이면 차가 없어 늘 열려 있다
  open: readonly [t0: number, t1: number]; // s, uTime 기준. (uTime - t0) mod period < t1 - t0이면 차가 없다
}

export interface Crossing {
  path: number;
  s: number; // m, 경로 시작점(road.a)에서
  need: number; // s, 건너는 데 드는 시간
}

export const CROSSING_CLEAR_M = 9; // 횡단보도 중심에서 차 중심까지: 버스 반 길이 5.5 + 보행자가 서는 폭 3 + 여유
export const CROSSING_WALK_MS = 1.2; // 보행자 속도 1.1~1.5 m/s의 아래쪽
const PLATOON_GAP_M = 14; // 무리 안 같은 차선 차 사이
const OFFSETS = 32;
const MAX_GROUPS = 6; // 경로 한 바퀴에 둘 무리 수 상한(신호 주기처럼 여러 번 지나감)

function countBy(cars: readonly Vehicle[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const v of cars) m.set(`${v.dir}:${v.lane}`, (m.get(`${v.dir}:${v.lane}`) ?? 0) + 1);
  return m;
}

const ALWAYS: CrossingWindow = { period: 0, open: [0, 0] };

// 지상 경로의 차는 경로마다 속도가 같아(lanes.ts의 vehicleStreams) 빈틈이 period마다 같은 자리로 돌아온다
export function crossingSchedule(
  path: Path,
  cars: readonly Vehicle[],
  s: number,
  clear = CROSSING_CLEAR_M,
): CrossingWindow {
  const L = Math.max(path.length, 1e-6);
  const first = cars.find((v) => v.speed > 0);
  if (!first) return ALWAYS;
  const period = 1 / first.speed;
  const loop = pathLoop(path);
  const lo = (s - clear) / L;
  const hi = (s + clear) / L;
  const busy: [number, number][] = [];
  for (const v of cars) {
    if (v.speed <= 0) continue;
    const [a, b] = (v.dir > 0 ? [lo, hi] : [1 - hi, 1 - lo]).map((x) => x / loop) as [
      number,
      number,
    ];
    const t0 = ((((a - v.u0) % 1) + 1) % 1) * period;
    const t1 = t0 + (b - a) * period;
    if (t1 >= period * 2) return { period, open: [0, 0] };
    if (t1 > period) busy.push([t0, period], [0, t1 - period]);
    else busy.push([t0, t1]);
  }
  busy.sort((p, q) => p[0] - q[0]);
  const start = (busy[0] as [number, number])[0];
  let best: [number, number] = [0, 0];
  let end = start;
  for (const [b0, b1] of busy) {
    if (b0 - end > best[1] - best[0]) best = [end, b0];
    end = Math.max(end, b1);
  }
  if (start + period - end > best[1] - best[0]) best = [end, start + period]; // 마지막 차 뒤에서 다음 바퀴 첫 차까지
  return { period, open: best };
}

export function crossingOpenAt(w: CrossingWindow, t: number): boolean {
  if (w.period <= 0) return true;
  const x = (((t - w.open[0]) % w.period) + w.period) % w.period;
  return x < w.open[1] - w.open[0];
}

const gapOf = (w: CrossingWindow): number => (w.period > 0 ? w.open[1] - w.open[0] : Infinity);

// 지상 경로가 다른 도로와 만나는 교차로 양쪽의 횡단보도(walkers.ts가 보행자를 세우는 자리)
export function roadCrossings(
  roads: readonly Road[],
  paths: readonly Path[],
  halfAt: (r: Road, o: Road) => number,
): Crossing[] {
  const index = new Map(paths.map((p, i) => [p.id, i]));
  const live = roads.filter((r) => r.kind === 'arterial' || r.kind === 'street');
  const out: Crossing[] = [];
  for (const r of live) {
    const pi = index.get(`road-${r.id}`);
    if (pi === undefined) continue;
    const rx = r.b.x - r.a.x;
    const rz = r.b.z - r.a.z;
    const len = Math.hypot(rx, rz);
    for (const o of roads) {
      if (o === r || o.kind === 'stair') continue;
      const sx = o.b.x - o.a.x;
      const sz = o.b.z - o.a.z;
      const den = rx * sz - rz * sx;
      if (Math.abs(den) < 1e-9) continue;
      const t = ((o.a.x - r.a.x) * sz - (o.a.z - r.a.z) * sx) / den;
      const u = ((o.a.x - r.a.x) * rz - (o.a.z - r.a.z) * rx) / den;
      if (t < -0.02 || t > 1.02 || u < -0.02 || u > 1.02) continue;
      const h = halfAt(r, o);
      const need = (r.width + 2) / CROSSING_WALK_MS;
      for (const s of [t * len - h, t * len + h])
        if (s > 0 && s < len) out.push({ path: pi, s, need });
    }
  }
  return out;
}

// 빈틈이 모자란 지상 경로만 방향마다 차를 한 무리로 모으고, 역방향 무리의 위상을 그 경로 횡단보도들의 최소 여유가 가장 큰 값으로 고른다
export function platoonCrossings(
  paths: readonly Path[],
  vehicles: readonly Vehicle[],
  crossings: readonly Crossing[],
): { paths: Path[]; vehicles: Vehicle[] } {
  const byPath = new Map<number, number[]>();
  vehicles.forEach((v, i) => {
    if (paths[v.path]?.kind !== 'ground') return;
    const g = byPath.get(v.path);
    if (g) g.push(i);
    else byPath.set(v.path, [i]);
  });
  const atPath = new Map<number, Crossing[]>();
  for (const c of crossings) {
    const g = atPath.get(c.path);
    if (g) g.push(c);
    else atPath.set(c.path, [c]);
  }
  const out = vehicles.slice();
  const outPaths = paths.slice();
  for (const [pi, idx] of byPath) {
    const orig = paths[pi] as Path;
    const cs = atPath.get(pi);
    if (!cs) continue;
    const slackOn = (path: Path, list: readonly Vehicle[]): number =>
      Math.min(...cs.map((c) => gapOf(crossingSchedule(path, list, c.s)) / c.need));
    const raw = idx.map((i) => vehicles[i] as Vehicle);
    const rawSlack = slackOn(orig, raw);
    if (rawSlack >= 1) continue;
    // 한 바퀴가 가장 긴 횡단 시간보다 짧으면 끝 뒤에 숨는 구간을 붙여 늘린다(보이는 속도는 그대로)
    const vel = (raw[0] as Vehicle).speed * orig.length * pathLoop(orig); // m/s
    const needMax = Math.max(...cs.map((c) => c.need));
    const lapMin = (needMax + (2 * CROSSING_CLEAR_M) / vel) * 2.2 * vel; // m, 두 방향 무리가 차지하고도 need가 남는 길이
    const hidden = Math.max(orig.hidden ?? 0, lapMin - orig.length);
    const path: Path = hidden > 0 ? { ...orig, hidden } : orig;
    const loopLen = path.length * pathLoop(path);
    const cars = raw.map((v) => ({ ...v, speed: vel / loopLen }));
    const slack = (list: readonly Vehicle[]): number => slackOn(path, list);
    const step = PLATOON_GAP_M / Math.max(loopLen, 1);
    const base = (cars[0] as Vehicle).u0;
    // 차선마다 k번째 차는 무리 k % groups의 floor(k / groups)번째 자리. 무리는 한 바퀴에 고르게, 역방향만 off만큼 민다
    const placed = (groups: number, off: number): Vehicle[] => {
      const rank = new Map<string, number>();
      return cars.map((v) => {
        const key = `${v.dir}:${v.lane}`;
        const k = rank.get(key) ?? 0;
        rank.set(key, k + 1);
        const u =
          base + (v.dir > 0 ? 0 : off) + (k % groups) / groups + Math.floor(k / groups) * step;
        return { ...v, u0: ((u % 1) + 1) % 1 };
      });
    };
    let best = cars;
    let bestSlack = -Infinity;
    const perLane = Math.max(...[...countBy(cars).values()]);
    for (let groups = Math.min(MAX_GROUPS, perLane); groups >= 1 && bestSlack < 1; groups--) {
      for (let k = 0; k < OFFSETS && bestSlack < 1.5; k++) {
        const cand = placed(groups, k / OFFSETS / groups);
        const sl = slack(cand);
        if (sl > bestSlack) {
          best = cand;
          bestSlack = sl;
        }
      }
    }
    if (bestSlack <= rawSlack) continue;
    outPaths[pi] = path;
    idx.forEach((i, k) => (out[i] = best[k] as Vehicle));
  }
  return { paths: outPaths, vehicles: out };
}

// 보행자는 횡단보도마다 한 번 불러 창을 받아 두고 셰이더에서 주기로 판단한다
export function crossingTable(
  paths: readonly Path[],
  vehicles: readonly Vehicle[],
): (roadId: number, s: number) => CrossingWindow {
  const index = new Map(paths.map((p, i) => [p.id, i]));
  const byPath = new Map<number, Vehicle[]>();
  for (const v of vehicles) {
    const g = byPath.get(v.path);
    if (g) g.push(v);
    else byPath.set(v.path, [v]);
  }
  return (roadId, s) => {
    const pi = index.get(`road-${roadId}`);
    const path = pi === undefined ? undefined : paths[pi];
    if (pi === undefined || !path) return ALWAYS;
    return crossingSchedule(path, byPath.get(pi) ?? [], s);
  };
}
