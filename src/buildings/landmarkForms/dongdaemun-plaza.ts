// DDP: 모서리 없이 벽이 지붕으로 말려 올라가는 은빛 덩어리. 로고와 실제 패널 패턴은 넣지 않음 (SEOUL.md 4.5)
import type { BuildingSpec } from '../../city/types';
import type { GeoBuilder, Style, V3 } from '../builder';
import { glow, plain } from '../shapes';
import { SEOUL_COLORS, frame } from '../seoul';

interface Row {
  s: number; // 외곽선 축척
  e: number; // 그 자리 지붕 높이에 대한 비율
}

const ROWS: readonly Row[] = [
  { s: 0.92, e: 0 },
  { s: 0.95, e: 0.1 },
  { s: 0.995, e: 0.18 },
  { s: 1, e: 0.5 },
  { s: 0.995, e: 0.78 },
  { s: 0.975, e: 0.9 },
  { s: 0.935, e: 0.97 },
  { s: 0.87, e: 1 },
  { s: 0.6, e: 1 },
  { s: 0, e: 1 },
];
const FAR_ROWS = [0, 1, 3, 5, 6, 7, 9];
const SEAMS = [2, 3, 4, 6];

export function dongdaemunPlaza(g: GeoBuilder, spec: BuildingSpec, lv: 0 | 1 | 2): void {
  const H = spec.h;
  const y0 = spec.baseY;
  const a = spec.w / 2 - 1;
  const b = spec.d / 2 - 1;
  const n = lv === 0 ? 72 : lv === 1 ? 36 : 24; // 점광이 두 LOD에서 같은 각도에 오도록 72와 36
  const rows = lv === 2 ? FAR_ROWS.map((r) => ROWS[r] as Row) : ROWS;
  const P = frame(spec.x, spec.z, spec.rotY);

  const ring: { x: number; z: number; h: number }[] = [];
  for (let i = 0; i < n; i++) {
    const t = (i / n) * Math.PI * 2;
    const c = Math.cos(t);
    const s = Math.sin(t);
    const k = 3;
    const r = 1 / Math.pow(Math.pow(Math.abs(c), k) + Math.pow(Math.abs(s), k), 1 / k);
    const dent =
      1 - 0.2 * gauss(angle(t - Math.PI * 0.55), 0.42) - 0.1 * gauss(angle(t + 1.9), 0.32); // 북쪽 오목한 마당, 남서쪽 작은 굴곡
    const x = a * c * r * dent;
    const tail = smooth(a * 0.15, a, x); // 동쪽 끝은 좁고 낮은 꼬리로 내려감
    const z = b * s * r * dent * (1 - 0.38 * tail);
    ring.push({ x, z, h: H * (0.3 + 0.7 * smooth(a * 0.85, -a * 0.2, x)) });
  }
  const hc = H * 0.92;
  const at = (i: number, r: number): V3 => {
    const q = ring[((i % n) + n) % n] as (typeof ring)[number];
    const row = rows[r] as Row;
    const h = hc + (q.h - hc) * row.s;
    return P(q.x * row.s, y0 + row.e * h, q.z * row.s);
  };
  const grid: V3[][] = rows.map((_, r) => Array.from({ length: n }, (_, i) => at(i, r)));
  const ref: V3 = P(0, y0 + H * 0.2, 0);
  const normal = (i: number, r: number): V3 => {
    const row = grid[r] as V3[];
    if ((rows[r] as Row).s === 0) return [0, 1, 0];
    const dt = sub(row[(i + 1) % n] as V3, row[(i - 1 + n) % n] as V3);
    const lo = (grid[Math.max(0, r - 1)] as V3[])[i] as V3;
    const hi = (grid[Math.min(rows.length - 1, r + 1)] as V3[])[i] as V3;
    let nv = unit(cross(sub(hi, lo), dt));
    if (dot(nv, sub(row[i] as V3, ref)) < 0) nv = [-nv[0], -nv[1], -nv[2]];
    return nv;
  };
  const N: V3[][] = rows.map((_, r) => Array.from({ length: n }, (_, i) => normal(i, r)));

  const silver = plain(0x5c6268, 0.5);
  const roof = plain(0x50565b, 0.6);
  const lobby = glow(SEOUL_COLORS.tungsten, 0.45);
  for (let r = 0; r < rows.length - 1; r++) {
    const st =
      r === 0
        ? lv === 2
          ? plain(0x1c2226, 0.2)
          : lobby
        : (rows[r] as Row).s < 0.8
          ? roof
          : silver;
    strip(g, grid[r] as V3[], grid[r + 1] as V3[], N[r] as V3[], N[r + 1] as V3[], st);
  }
  if (lv === 2) return;

  const seam = glow(0xdcecff, 0.8);
  const led = glow(0xe6f2ff, 1.8);
  const off = 0.08;
  for (const r of SEAMS) {
    const lo = grid[r - 1] as V3[];
    const hi = grid[r + 1] as V3[];
    const mid = grid[r] as V3[];
    const nr = N[r] as V3[];
    const A: V3[] = [];
    const B: V3[] = [];
    for (let i = 0; i < n; i++) {
      const d = unit(sub(hi[i] as V3, lo[i] as V3));
      const o = add(mid[i] as V3, scale(nr[i] as V3, off));
      A.push(add(o, scale(d, -0.16)));
      B.push(add(o, scale(d, 0.16)));
    }
    strip(g, A, B, nr, nr, seam);
  }
  const step = lv === 0 ? 2 : 1;
  for (let r = 1; r <= 7; r++) {
    const row = grid[r] as V3[];
    const lo = grid[r - 1] as V3[];
    const hi = grid[r + 1] as V3[];
    for (let i = (r % 2) * step; i < n; i += 2 * step) {
      const nv = (N[r] as V3[])[i] as V3;
      const side = unit(sub(row[(i + 1) % n] as V3, row[(i - 1 + n) % n] as V3));
      const up = unit(sub(hi[i] as V3, lo[i] as V3));
      const o = add(row[i] as V3, scale(nv, off));
      const q = (sx: number, sy: number): V3 => add(add(o, scale(side, sx)), scale(up, sy));
      const k = 0.28;
      const id = [q(-k, -k), q(k, -k), q(k, k), q(-k, k)].map((p) => g.vertex(p, nv, 0.75, led)); // u 0.75: 발광 점선의 켜진 구간 한가운데
      const pa = [q(-k, -k), q(k, -k), q(k, k)];
      tri(g, [id[0] as number, id[1] as number, id[2] as number], pa, nv);
      tri(
        g,
        [id[0] as number, id[2] as number, id[3] as number],
        [pa[0] as V3, pa[2] as V3, q(-k, k)],
        nv,
      );
    }
  }
}

// 두 링 사이를 잇고, 각 삼각형의 감김을 정점 법선 쪽에 맞춤. u는 링을 따라 잰 길이
function strip(g: GeoBuilder, lo: V3[], hi: V3[], nl: V3[], nh: V3[], s: Style): void {
  const n = lo.length;
  let ul = 0;
  let uh = 0;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dl = dist(lo[i] as V3, lo[j] as V3);
    const dh = dist(hi[i] as V3, hi[j] as V3);
    const a = g.vertex(lo[i] as V3, nl[i] as V3, ul, s);
    const b = g.vertex(lo[j] as V3, nl[j] as V3, ul + dl, s);
    const c = g.vertex(hi[j] as V3, nh[j] as V3, uh + dh, s);
    const d = g.vertex(hi[i] as V3, nh[i] as V3, uh, s);
    const up = add(add(nl[i] as V3, nl[j] as V3), add(nh[i] as V3, nh[j] as V3));
    tri(g, [a, b, c], [lo[i], lo[j], hi[j]] as V3[], up);
    tri(g, [a, c, d], [lo[i], hi[j], hi[i]] as V3[], up);
    ul += dl;
    uh += dh;
  }
}

function tri(g: GeoBuilder, id: [number, number, number], p: V3[], up: V3): void {
  const n = cross(sub(p[1] as V3, p[0] as V3), sub(p[2] as V3, p[0] as V3));
  if (dot(n, up) >= 0) g.tri(id[0], id[1], id[2]);
  else g.tri(id[0], id[2], id[1]);
}

const gauss = (x: number, w: number): number => Math.exp(-(x * x) / (w * w));
const angle = (t: number): number => Math.atan2(Math.sin(t), Math.cos(t));
const smooth = (e0: number, e1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
  return t * t * (3 - 2 * t);
};
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];
const unit = (a: V3): V3 => {
  const l = Math.hypot(a[0], a[1], a[2]) || 1;
  return [a[0] / l, a[1] / l, a[2] / l];
};
