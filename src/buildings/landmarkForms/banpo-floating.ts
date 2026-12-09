// 세빛섬: 강 위 부유 섬 셋(가빛·채빛·솔빛)과 꽃봉오리 같은 유리 외피, 섬마다 다른 색 LED 이음매
import { RIVER } from '../../city/river';
import type { Landmark } from '../../city/types';
import { UNIT_CYL12, UNIT_CYL8, type GeoBuilder, type Style, type V3 } from '../builder';
import { FACADE } from '../params';
import { glow, plain, style } from '../shapes';
import { frame } from '../seoul';
import { cross, dot, strip, sub, unit } from './surface';

interface Isle {
  x: number; // 부지 폭에 대한 비율
  z: number;
  r: number; // 부지 깊이에 대한 반지름 비율
  h: number; // 부지 높이에 대한 비율
  lean: number;
  lobes: number; // 꽃잎 수
  hex: number;
}

const ISLES: readonly Isle[] = [
  { x: -0.3, z: 0.02, r: 0.4, h: 1, lean: 0.18, lobes: 5, hex: 0xff4fb8 },
  { x: 0.08, z: -0.05, r: 0.34, h: 0.8, lean: -0.12, lobes: 4, hex: 0x4fd8ff },
  { x: 0.37, z: 0.06, r: 0.24, h: 0.6, lean: 0.1, lobes: 3, hex: 0xffb44f },
];

const PROFILE: readonly [number, number][] = [
  [0.72, 0],
  [0.92, 0.12],
  [1, 0.32],
  [0.96, 0.52],
  [0.82, 0.7],
  [0.6, 0.85],
  [0.34, 0.95],
  [0, 1],
];
const FAR = [0, 2, 4, 6, 7];

export function banpoIslands(g: GeoBuilder, l: Landmark, lv: 0 | 1 | 2): void {
  const P = frame(l.x, l.z, l.rotY);
  const wy = RIVER.waterY;
  const n = lv === 0 ? 40 : lv === 1 ? 24 : 12;
  const prof = lv === 2 ? FAR.map((i) => PROFILE[i] as [number, number]) : PROFILE;
  const deck = plain(0x1c2024, 0.6);
  const centers: V3[] = [];
  ISLES.forEach((s, k) => {
    const cx = s.x * l.w;
    const cz = s.z * l.d;
    const R = s.r * l.d;
    const H = s.h * l.h;
    const phase = k / ISLES.length; // 섬마다 색상환의 다른 자리에서 출발
    const shell = cycle(0xffffff, 0.3, phase); // 밤에 외피 전체가 은은하게 빛나고 띠와 갈빗대가 그 위를 강조
    const y0 = wy + 1.2;
    centers.push(P(cx, y0, cz));
    const ell = (t: number, rr: number): [number, number] => [
      cx + Math.cos(t) * rr * 1.25,
      cz + Math.sin(t) * rr,
    ];
    const pon = Array.from({ length: n }, (_, i) => ell((i / n) * Math.PI * 2, R)).reverse(); // cap은 반대 방향 감김을 기대함
    const ponPts = pon.map(([x, z]) => {
      const p = P(x, 0, z);
      return { x: p[0], z: p[2] };
    });
    g.cap(ponPts, y0, deck);
    const lo = ponPts.map((p) => [p.x, wy - 0.4, p.z] as V3);
    const hi = ponPts.map((p) => [p.x, y0, p.z] as V3);
    const c0 = P(cx, 0, cz);
    const nrm = hi.map((p) => unit([p[0] - c0[0], 0, p[2] - c0[2]]));
    strip(g, lo, hi, nrm, nrm, deck);

    const grid: V3[][] = prof.map(([sc, e]) =>
      Array.from({ length: n }, (_, i) => {
        const t = (i / n) * Math.PI * 2;
        const petal = 1 + 0.16 * Math.cos(s.lobes * (t + e * 0.9)) * Math.min(1, e * 4); // 위로 갈수록 꽃잎이 비틀림
        const [x, z] = ell(t, R * 0.82 * sc * petal);
        return P(x + s.lean * R * e * e, y0 + e * H, z);
      }),
    );
    const ref = P(cx, y0 + H * 0.3, cz);
    const N = grid.map((row, r) =>
      row.map((p, i) => {
        if ((prof[r] as [number, number])[0] === 0) return [0, 1, 0] as V3;
        const dt = sub(row[(i + 1) % n] as V3, row[(i - 1 + n) % n] as V3);
        const a = (grid[Math.max(0, r - 1)] as V3[])[i] as V3;
        const b = (grid[Math.min(grid.length - 1, r + 1)] as V3[])[i] as V3;
        let v = unit(cross(sub(b, a), dt));
        if (dot(v, sub(p, ref)) < 0) v = [-v[0], -v[1], -v[2]];
        return v;
      }),
    );
    for (let r = 0; r < grid.length - 1; r++) {
      strip(g, grid[r] as V3[], grid[r + 1] as V3[], N[r] as V3[], N[r + 1] as V3[], shell);
    }
    const led = cycle(s.hex, lv === 2 ? 0.9 : 1.3, phase + 0.06);
    const rows = lv === 2 ? [1, 3] : [1, 3, 5];
    for (const r of rows) {
      const row = grid[r] as V3[];
      const nr = N[r] as V3[];
      const lift = (d: number): V3[] =>
        row.map((p, i) => {
          const v = nr[i] as V3;
          return [p[0] + v[0] * 0.06, p[1] + d, p[2] + v[2] * 0.06] as V3;
        });
      strip(g, lift(-0.12), lift(0.12), nr, nr, led);
    }
    if (lv !== 2) {
      const rib = cycle(s.hex, 1.0, phase + 0.06);
      for (let q = 0; q < s.lobes; q++) {
        let prev: V3 | null = null;
        for (let r = 1; r < grid.length - 1; r++) {
          const e = (prof[r] as [number, number])[1];
          const t = ((q * 2 * Math.PI) / s.lobes - e * 0.9 + 4 * Math.PI) % (2 * Math.PI);
          const i = Math.round((t / (2 * Math.PI)) * n) % n;
          const p = (grid[r] as V3[])[i] as V3;
          const v = (N[r] as V3[])[i] as V3;
          const cur: V3 = [p[0] + v[0] * 0.08, p[1] + v[1] * 0.08, p[2] + v[2] * 0.08];
          if (prev) g.beam(prev, cur, 0.22, 0.22, v, rib);
          prev = cur;
        }
      }
      const top = (grid[grid.length - 1] as V3[])[0] as V3;
      g.place(UNIT_CYL8, top[0], top[1] - 0.2, top[2], 0.5, 0.6, 0.5, 0, cycle(s.hex, 1.6, phase));
    }
    if (k === 0 && lv !== 2) {
      const [mx, , mz] = P(cx - R * 1.1, 0, cz);
      g.place(UNIT_CYL12, mx, wy - 0.4, mz, 1.6, 3, 1.6, 0, deck); // 계류 돌핀
    }
  });
  if (lv === 2) return;
  const walk = plain(0x3a4148, 0.5);
  const rail = glow(0xe6f2ff, 0.9);
  for (let k = 0; k < centers.length - 1; k++) {
    const a = centers[k] as V3;
    const b = centers[k + 1] as V3;
    g.beam([a[0], a[1] + 0.2, a[2]], [b[0], b[1] + 0.2, b[2]], 2.2, 0.4, [0, 1, 0], walk);
    g.beam([a[0], a[1] + 0.75, a[2]], [b[0], b[1] + 0.75, b[2]], 0.12, 0.12, [0, 1, 0], rail);
  }
}

// 발광 면 중 cellW < 0은 facade 셰이더에서 시간에 따라 색이 도는 면. 밝기는 hex의 최댓값
function cycle(hex: number, hdr: number, phase: number): Style {
  return style(FACADE.emissive, hex, { param: hdr, cellW: -1, cellH: phase % 1 });
}
