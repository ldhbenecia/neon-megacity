import type { Rng } from '../core/random';
import { districtAt, type StreetSlot } from '../city/layout';
import { firstHit } from './solids';
import { signSolid, type Ctx } from './signBase';

export const STREET_HOLO_MAX = 48;
export const STREET_HOLO_LIFT = 2.4; // m, 보행자 머리 위
const STREET_HOLO_KINDS: ReadonlySet<string> = new Set([
  'nightlife',
  'corridor',
  'megacore',
  'showroom',
]);
const ANCHORS: ReadonlySet<string> = new Set(['signPole', 'streetLight', 'tree']);
const CLEAR = 2.2; // m, 다른 거리 소품과 떨어뜨릴 거리
const CELL = 8;

// 번화가 인도의 기둥·가로등·가로수 옆, 눈높이에 떠 있는 작은 회전 로고
export function placeStreetHolos(
  c: Ctx,
  rng: Rng,
  sidewalkH: number,
  logos: readonly number[],
): void {
  if (logos.length === 0) return;
  const grid = new Map<string, StreetSlot[]>();
  const key = (x: number, z: number): string => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`;
  for (const s of c.L.slots) {
    const k = key(s.x, s.z);
    const list = grid.get(k);
    if (list) list.push(s);
    else grid.set(k, [s]);
  }
  const crowded = (x: number, z: number): boolean => {
    const i = Math.floor(x / CELL);
    const k = Math.floor(z / CELL);
    for (let di = -1; di <= 1; di++) {
      for (let dk = -1; dk <= 1; dk++) {
        for (const s of grid.get(`${i + di},${k + dk}`) ?? []) {
          if (Math.hypot(s.x - x, s.z - z) < CLEAR) return true;
        }
      }
    }
    return false;
  };
  const poles = c.L.slots
    .filter((s) => ANCHORS.has(s.kind) && STREET_HOLO_KINDS.has(districtAt(s.x, s.z)))
    .sort((a, z) => a.seed - z.seed);
  let placed = 0;
  for (const s of poles) {
    if (placed >= STREET_HOLO_MAX) break;
    if (!rng.chance(0.3)) continue;
    const size = rng.range(2.2, 3.4);
    const dir = rng.chance(0.5) ? 1 : -1;
    const x = s.x + Math.cos(s.rotY) * 2.8 * dir;
    const z = s.z - Math.sin(s.rotY) * 2.8 * dir;
    if (!STREET_HOLO_KINDS.has(districtAt(x, z))) continue; // 기둥 옆 2.8 m가 구역 경계를 넘을 수 있다
    if (crowded(x, z)) continue;
    const y = s.y + sidewalkH + STREET_HOLO_LIFT + size / 2;
    const vol = signSolid('cyl', x, z, size / 2, size / 2, 0, y - size / 2, y + size / 2);
    if (firstHit(c.L, vol)) continue;
    c.out.holos.push({
      x,
      y,
      z,
      size,
      cell: rng.pick(logos),
      spin: rng.range(0.25, 0.45) * dir,
      alpha: rng.range(0.4, 0.55),
      seed: rng.int(0, 1e6),
      zone: rng.range(0.3, 0.5),
    });
    placed++;
  }
}
