// 옛 서울역사: 가운데 높은 정면 현관(큰 아치 창과 시계), 돔 아래 작은 창, 모서리 탑의 작은 돔. 워시는 landmarks.ts의 stationHall이 맡음
import type { BuildingSpec } from '../../city/types';
import { UNIT_CYL12, UNIT_DOME, type GeoBuilder, type Style, type V3 } from '../builder';
import { glow, plain } from '../shapes';
import { face, frame } from '../seoul';

export function stationFront(
  g: GeoBuilder,
  spec: BuildingSpec,
  brick: Style,
  trim: Style,
  lv: 0 | 1 | 2,
): void {
  const P = frame(spec.x, spec.z, spec.rotY);
  const W = spec.w;
  const D = spec.d;
  const H = spec.h;
  const y0 = spec.baseY;
  const bodyH = H * 0.5;
  const pw = W * 0.3;
  const pd = 3.2;
  const ph = bodyH * 1.28;
  const fz = -D / 2; // 정면은 로컬 -z
  const [cx, , cz] = P(0, 0, fz + pd / 2);
  g.box(cx, y0, cz, pw, ph, pd, spec.rotY, brick);
  g.box(cx, y0 + ph, cz, pw + 0.6, 0.7, pd + 0.6, spec.rotY, trim);
  const gable: V3[] = [
    P(-pw / 2, y0 + ph + 0.7, fz),
    P(pw / 2, y0 + ph + 0.7, fz),
    P(0, y0 + ph + 3.2, fz),
  ];
  face(g, gable, trim, P(0, y0 + ph, fz + 1));
  face(
    g,
    [
      P(-pw / 2, y0 + ph + 0.7, fz + pd),
      P(pw / 2, y0 + ph + 0.7, fz + pd),
      P(0, y0 + ph + 3.2, fz + pd),
    ],
    trim,
    P(0, y0 + ph, fz + 1),
  );
  const roof = plain(0x3a3f44, 0.7);
  for (const sgn of [-1, 1]) {
    const eave = P(sgn * (pw / 2), y0 + ph + 0.7, fz);
    const eave2 = P(sgn * (pw / 2), y0 + ph + 0.7, fz + pd);
    face(
      g,
      [eave, P(0, y0 + ph + 3.2, fz), P(0, y0 + ph + 3.2, fz + pd), eave2],
      roof,
      P(0, y0 + ph, fz + pd / 2),
    );
  }
  if (lv === 2) return;
  const z = fz - 0.05;
  const aw = pw * 0.3;
  const top = y0 + ph * 0.78;
  const spring = top - aw;
  const n = lv === 0 ? 10 : 5;
  const arch: V3[] = [P(-aw, y0, z), P(aw, y0, z)];
  for (let i = 0; i <= n; i++) {
    const a = (i / n) * Math.PI;
    arch.push(P(Math.cos(a) * aw, spring + Math.sin(a) * aw, z));
  }
  face(g, arch, lv === 0 ? glow(0xffd9a0, 0.45) : plain(0x0e0d0c, 0.6), P(0, spring, fz + 1)); // 대합실 불빛이 아치 창으로 비침
  const [kx, , kz] = P(0, 0, fz - 0.1);
  g.place(UNIT_CYL12, kx, top + 0.6, kz, 1.1, 0.15, 1.1, 0, trim);
  const clock: V3[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    clock.push(P(Math.cos(a) * 0.9, top + 1.8 + Math.sin(a) * 0.9, fz - 0.12));
  }
  face(g, clock, glow(0xfff4dc, 0.8), P(0, top + 1.8, fz + 1));
  const r = D * 0.3;
  const yd = y0 + bodyH + H * 0.14 * 0.5;
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + Math.PI / 8;
    const [wx, , wz] = P(Math.cos(a) * (r + 0.05), 0, Math.sin(a) * (r + 0.05));
    g.box(wx, yd - 0.8, wz, 0.9, 1.6, 0.2, spec.rotY - a + Math.PI / 2, glow(0xffd9a0, 0.35));
  }
  for (const sgn of [-1, 1]) {
    const [x, , zz] = P(sgn * W * 0.41, 0, 0);
    g.place(
      UNIT_DOME,
      x,
      y0 + H * 0.6,
      zz,
      W * 0.075,
      H * 0.09,
      D * 0.4,
      spec.rotY,
      plain(0x4a5a52, 0.6),
    ); // 모서리 탑의 길쭉한 돔
  }
}
