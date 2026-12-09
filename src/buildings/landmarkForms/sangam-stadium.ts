// 서울월드컵경기장: 타원 관중석 위에 가운데가 둥글게 뚫린 사각 막 지붕(방패연)을 돛대와 케이블이 매단다
import type { BuildingSpec } from '../../city/types';
import { UNIT_CYL8, type GeoBuilder, type V3 } from '../builder';
import { glow, plain } from '../shapes';
import { frame } from '../seoul';
import { neg, strip, unit } from './surface';

export function sangamStadium(g: GeoBuilder, spec: BuildingSpec, lv: 0 | 1 | 2): void {
  const W = spec.w;
  const D = spec.d;
  const H = spec.h;
  const y0 = spec.baseY;
  const P = frame(spec.x, spec.z, spec.rotY);
  const n = lv === 0 ? 64 : lv === 1 ? 40 : 24;
  const ts = Array.from({ length: n }, (_, i) => (i / n) * Math.PI * 2);
  const sup = (t: number, a: number, b: number, k: number): [number, number] => {
    const c = Math.cos(t);
    const s = Math.sin(t);
    const r = 1 / Math.pow(Math.pow(Math.abs(c), k) + Math.pow(Math.abs(s), k), 1 / k);
    return [a * c * r, b * s * r];
  };
  const ring = (a: number, b: number, k: number, y: number): V3[] =>
    ts.map((t) => {
      const [x, z] = sup(t, a, b, k);
      return P(x, y, z);
    });
  const out = (a: number, b: number, k: number): V3[] =>
    ts.map((t) => {
      const [x, z] = sup(t, a, b, k);
      const [lx, , lz] = P(x / (a * a), 0, z / (b * b));
      const [ox, , oz] = P(0, 0, 0);
      return unit([lx - ox, 0, lz - oz]);
    });
  const up: V3[] = ts.map(() => [0, 1, 0]);
  const down = up.map(neg);

  const ba = W * 0.43;
  const bb = D * 0.43;
  const yW = y0 + H * 0.36;
  const wallN = out(ba, bb, 2.4);
  const concrete = plain(0xa3a8ac, 0.7);
  strip(g, ring(ba * 0.96, bb * 0.96, 2.4, y0), ring(ba, bb, 2.4, yW), wallN, wallN, concrete);
  const fa = W * 0.25;
  const fb = D * 0.24;
  const rim = ring(fa, fb, 2.4, y0 + 0.8);
  strip(g, rim, ring(ba, bb, 2.4, yW), up, up, plain(0x2a3c52, 0.8));
  g.cap(
    rim.map((p) => ({ x: p[0], z: p[2] })).reverse(), // cap은 rectOutline처럼 반대 방향 감김을 기대함
    y0 + 0.8,
    lv === 2 ? plain(0x2f5a34, 0.95) : glow(0x2f6a38, 0.5), // 밤에 조명 받은 잔디가 지붕 구멍으로 보임
  );
  if (lv !== 2) {
    const lit = glow(0xffe2b0, 0.7);
    strip(
      g,
      ring(ba * 0.962, bb * 0.962, 2.4, y0 + 1.2),
      ring(ba * 0.97, bb * 0.97, 2.4, y0 + 3.4),
      wallN,
      wallN,
      lit,
    ); // 1층 콘코스 불빛
  }

  const ra = W / 2 - 1.2;
  const rb = D / 2 - 1.2;
  const ha = W * 0.27;
  const hb = D * 0.24;
  const yRo = y0 + H * 0.5;
  const yRi = y0 + H * 0.57;
  const roofOut = ring(ra, rb, 7, yRo);
  const roofIn = ring(ha, hb, 2, yRi);
  strip(g, roofOut, roofIn, up, up, plain(0xb4babd, 0.65));
  strip(g, roofOut, roofIn, down, down, lv === 2 ? plain(0x9aa2a8, 0.6) : glow(0xdce8f2, 0.45)); // 반투명 막이 밤에 밑에서 비침
  if (lv !== 2) {
    const flood = glow(0xffffff, 1.5);
    const lift = ring(ha, hb, 2, yRi + 0.12);
    strip(g, lift, ring(ha * 1.05, hb * 1.05, 2, yRi + 0.12), up, up, flood);
  }

  const masts = lv === 2 ? 8 : 16;
  const steel = plain(0x9ca2a6, 0.55);
  const cable = plain(0xb0b6ba, 0.5);
  for (let k = 0; k < masts; k++) {
    const t = ((k + 0.5) / masts) * Math.PI * 2;
    const [x, z] = sup(t, ra - 0.8, rb - 0.8, 7);
    const [mx, , mz] = P(x, 0, z);
    g.place(UNIT_CYL8, mx, y0, mz, 0.7, H, 0.7, 0, steel);
    if (lv === 2) continue;
    const top: V3 = [mx, y0 + H - 0.5, mz];
    const [ix, iz] = sup(t, ha, hb, 2);
    const inner = P(ix, yRi, iz);
    const [ox, oz] = sup(t, ra, rb, 7);
    const outer = P(ox, yRo, oz);
    g.beam(top, inner, 0.18, 0.18, [0, 1, 0], cable);
    if (lv === 0) g.beam(top, outer, 0.15, 0.15, [0, 1, 0], cable);
    if (k % 2 === 0) g.box(mx, y0 + H - 0.9, mz, 0.9, 0.9, 0.9, 0, glow(0xff3b3b, 1.3));
  }
}
