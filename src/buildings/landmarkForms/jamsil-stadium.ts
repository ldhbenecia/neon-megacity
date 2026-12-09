// 잠실종합운동장 주경기장: 타원 관중석을 감싼 지붕 테가 긴 변 가운데에서 솟고 양 끝에서 내려앉는 물결 곡선을 그린다
import type { BuildingSpec } from '../../city/types';
import type { GeoBuilder, V3 } from '../builder';
import { glow, plain } from '../shapes';
import { frame } from '../seoul';
import { neg, strip, unit } from './surface';

export function jamsilStadium(g: GeoBuilder, spec: BuildingSpec, lv: 0 | 1 | 2): void {
  const W = spec.w;
  const D = spec.d;
  const H = spec.h;
  const y0 = spec.baseY;
  const P = frame(spec.x, spec.z, spec.rotY);
  const n = lv === 0 ? 72 : lv === 1 ? 44 : 24;
  const ts = Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2);
  const K = 2.3; // 타원과 직사각형 사이(트랙을 품은 관중석)
  const sup = (t: number, a: number, b: number): [number, number] => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const r = 1 / Math.pow(Math.pow(Math.abs(c), K) + Math.pow(Math.abs(s), K), 1 / K);
    return [a * c * r, b * s * r];
  };
  const ring = (a: number, b: number, y: (t: number) => number): V3[] =>
    ts.map((t) => {
      const [x, z] = sup(t, a, b);
      return P(x, y(t), z);
    });
  const flat = (y: number) => () => y;
  const out = (a: number, b: number): V3[] =>
    ts.map((t) => {
      const [x, z] = sup(t, a, b);
      const [lx, , lz] = P(x / (a * a), 0, z / (b * b));
      const [ox, , oz] = P(0, 0, 0);
      return unit([lx - ox, 0, lz - oz]);
    });
  const up: V3[] = ts.map(() => [0, 1, 0]);
  const down = up.map(neg);

  const oa = W / 2 - 1;
  const ob = D / 2 - 1;
  const wave = (t: number): number => 0.5 - 0.5 * Math.cos(2 * t); // 긴 변 가운데(t = ±π/2)에서 1, 양 끝에서 0
  const rimLo = y0 + H * 0.62;
  const rimHi = y0 + H * 0.99;
  const rimY = (t: number): number => rimLo + (rimHi - rimLo) * wave(t);
  const wallTop = (t: number): number => rimY(t) - H * 0.12;
  const wallN = out(oa, ob);
  const concrete = plain(0x9c9a94, 0.75);
  strip(g, ring(oa, ob, flat(y0)), ring(oa, ob, wallTop), wallN, wallN, concrete);
  const piers = lv === 0 ? 36 : lv === 1 ? 24 : 0;
  for (let k = 0; k < piers; k++) {
    const t = ((k + 0.5) / piers) * Math.PI * 2;
    const [x, z] = sup(t, oa + 0.5, ob + 0.5);
    const [px, , pz] = P(x, 0, z);
    const yaw = spec.rotY - Math.atan2(z * oa * oa, x * ob * ob);
    g.box(px, y0, pz, 1.4, wallTop(t) - y0, 1.2, yaw, plain(0xb4b2aa, 0.7));
  }

  const fa = W * 0.27;
  const fb = D * 0.25;
  const ta = W * 0.33;
  const tb = D * 0.31;
  const field = ring(fa, fb, flat(y0 + 0.6));
  const track = ring(ta, tb, flat(y0 + 0.55));
  g.cap(
    field.map((p) => ({ x: p[0], z: p[2] })).reverse(), // cap은 rectOutline처럼 반대 방향 감김을 기대함
    y0 + 0.6,
    lv === 2 ? plain(0x2f5a34, 0.95) : glow(0x2f6a38, 0.45), // 밤에 조명 받은 잔디
  );
  strip(g, field, track, up, up, plain(0x8a3c2c, 0.9)); // 붉은 트랙
  const standTop = ring(oa - 1.5, ob - 1.5, (t) => wallTop(t) - 1);
  strip(g, track, standTop, up, up, plain(0x34465a, 0.8));

  const ia = W * 0.36;
  const ib = D * 0.34;
  const outer = ring(oa + 0.6, ob + 0.6, rimY);
  const inner = ring(ia, ib, (t) => rimY(t) - H * 0.05);
  strip(g, outer, inner, up, up, plain(0x868c90, 0.7));
  strip(g, outer, inner, down, down, lv === 2 ? plain(0x8c9498, 0.6) : glow(0xd8e2ea, 0.4)); // 지붕 밑면이 밤에 비침
  const lipN = out(oa + 0.6, ob + 0.6);
  const lip = ring(oa + 0.6, ob + 0.6, (t) => rimY(t) - 1.6);
  strip(g, lip, outer, lipN, lipN, plain(0xa4a8a8, 0.6));
  if (lv === 2) return;
  const flood = glow(0xffffff, 1.4);
  strip(
    g,
    ring(ia, ib, (t) => rimY(t) - H * 0.05 - 0.6),
    ring(ia * 1.03, ib * 1.03, (t) => rimY(t) - H * 0.05 - 0.4),
    down,
    down,
    flood,
  );
  strip(
    g,
    ring(ia, ib, (t) => rimY(t) - H * 0.05 + 0.15),
    ring(ia * 1.04, ib * 1.04, (t) => rimY(t) - H * 0.05 + 0.4),
    up,
    up,
    flood,
  ); // 안쪽 테 조명이 위에서도 물결 곡선을 그린다
  const band = glow(0xffe2b0, 0.65); // 1층 콘코스 불빛
  const lit = out(oa + 0.05, ob + 0.05);
  strip(
    g,
    ring(oa + 0.05, ob + 0.05, flat(y0 + 1.2)),
    ring(oa + 0.05, ob + 0.05, flat(y0 + 3.4)),
    lit,
    lit,
    band,
  );
}
