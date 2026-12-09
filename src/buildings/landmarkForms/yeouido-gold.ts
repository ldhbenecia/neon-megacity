import { NEON } from '../../core/palette';
import type { Style, V3 } from '../builder';
import { SEOUL_COLORS, frame } from '../seoul';
import { band, glow, plain, rectOutline, type Outline, type P2 } from '../shapes';
import { beacon, loftQuad, prism, type LandmarkCtx } from './kit';

const GOLD = plain(0x8f6a2c).color; // 금빛 반사 유리

// 63빌딩: 금빛 유리 판상형. 서쪽 끝은 거의 곧게, 동쪽 끝은 위로 휘며 좁아지고, 양 끝은 뾰족한 육각 평면
export function yeouidoGold(c: LandmarkCtx): void {
  const { spec, g, lv } = c;
  const H = spec.h;
  const y0 = spec.baseY;
  const T0 = Math.min(spec.d * 0.7, spec.w * 0.36); // 정사각 부지든 긴 부지든 판 비율이 약 1:2.7
  const e0 = T0 * 0.3;
  const L0 = spec.w * 0.96 - 2 * e0;
  const bodyH = H * 0.9;
  const P = frame(spec.x, spec.z, spec.rotY);
  const plan = (t: number): { x: number; z: number }[] => {
    const xl = -L0 / 2 + L0 * 0.05 * t;
    const xr = L0 / 2 - L0 * 0.62 * Math.pow(t, 1.4);
    const T = T0 * (1 - 0.18 * t);
    const e = e0 * (1 - 0.18 * t);
    return [
      { x: xl, z: T / 2 },
      { x: xr, z: T / 2 },
      { x: xr + e, z: 0 },
      { x: xr, z: -T / 2 },
      { x: xl, z: -T / 2 },
      { x: xl - e, z: 0 },
    ];
  };
  const faceU = (i: number, p: { x: number; z: number }, q: { x: number; z: number }) => {
    if (i === 0) return [p.x + L0, q.x + L0] as const;
    if (i === 3) return [L0 - p.x, L0 - q.x] as const;
    return [0, Math.hypot(q.x - p.x, q.z - p.z)] as const;
  };
  const gold = (s: Style, long: boolean): Style =>
    s.winW > 0
      ? { ...s, color: GOLD, winW: s.cellW * (long ? 0.7 : 0.55), winH: s.winH * 0.85 }
      : { ...s, color: GOLD };
  const n = lv === 0 ? 18 : lv === 1 ? 10 : 5;
  const lobby = 1 / 30;
  const ts = [0, lobby];
  for (let k = 1; k <= n; k++) if (k / n > lobby + 1e-6) ts.push(k / n);
  const longStyle = gold(c.wall(L0, 1), true);
  const endStyle = gold(c.wall(e0 * 2, 1), false);
  const lobbyStyle = gold(c.wall(L0, 0), true);
  let lo = plan(0);
  const rings: V3[][] = [lo.map((q) => P(q.x, y0, q.z))];
  for (let k = 1; k < ts.length; k++) {
    const t0 = ts[k - 1] as number;
    const t1 = ts[k] as number;
    const hi = plan(t1);
    const ya = y0 + t0 * bodyH;
    const yb = y0 + t1 * bodyH;
    for (let i = 0; i < 6; i++) {
      const j = (i + 1) % 6;
      const a = lo[i] as P2;
      const b = lo[j] as P2;
      const cc = hi[j] as P2;
      const d = hi[i] as P2;
      const [ua, ub] = faceU(i, a, b);
      const [ud, uc] = faceU(i, d, cc);
      const long = i === 0 || i === 3;
      const st = k === 1 ? lobbyStyle : long ? longStyle : endStyle;
      loftQuad(
        g,
        P(a.x, ya, a.z),
        P(b.x, ya, b.z),
        P(cc.x, yb, cc.z),
        P(d.x, yb, d.z),
        [ua, ub, uc, ud],
        st,
      );
    }
    rings.push(hi.map((q) => P(q.x, yb, q.z)));
    lo = hi;
  }
  const edge = glow(SEOUL_COLORS.sodium, 0.9); // 밤에 금빛 몸통 윤곽이 읽히게, 블룸 문턱 아래
  for (let k = 1; k < rings.length; k++) {
    const a = rings[k - 1] as V3[];
    const b = rings[k] as V3[];
    for (let i = 0; i < 6; i++) g.beam(a[i] as V3, b[i] as V3, 0.5, 0.5, [1, 0, 0], edge);
  }
  const topY = y0 + bodyH;
  const world = (pts: { x: number; z: number }[], k = 1): Outline => {
    const cx = (Math.min(...pts.map((p) => p.x)) + Math.max(...pts.map((p) => p.x))) / 2;
    const w = pts.map((p) => {
      const q: V3 = P(cx + (p.x - cx) * k, 0, p.z * k);
      return { x: q[0], z: q[2] };
    });
    const [ox, , oz] = P(cx, 0, 0);
    return { pts: w, sides: w.map(() => null), curved: false, cx: ox, cz: oz };
  };
  const top = world(lo);
  g.cap(top.pts, topY, c.roof);
  const amber = glow(NEON.neonAmber.hex, 1.15);
  if (lv < 2) band(g, top, topY - 1.2, 0.5, 0.2, amber);
  const crown: [number, number][] = [
    [0.86, H * 0.03],
    [0.62, H * 0.02],
  ];
  const gc: LandmarkCtx = { ...c, wall: (len, tier) => gold(c.wall(len, tier), true) };
  let y = topY;
  for (const [k, h] of crown) {
    const o = world(lo, k);
    prism(gc, o, y, y + h, 1);
    if (lv < 2) band(g, o, y + h - 0.8, 0.4, 0.15, amber);
    y += h;
  }
  g.box(top.cx, y, top.cz, 1.4, y0 + H - y, 1.4, spec.rotY, plain(0x8a8c88, 0.5));
  beacon(c, top.cx, y0 + H, top.cz);
  const podium = rectOutline(spec.x, spec.z, spec.w * 0.98, spec.d * 0.86, spec.rotY, 3);
  prism(c, podium, y0, y0 + Math.min(9, H * 0.025), 0);
  if (lv === 0) band(g, podium, y0 + 0.3, 0.3, 0.1, glow(NEON.windowWarm.hex, 0.8));
}
