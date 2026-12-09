// 종로타워: 세 기둥이 받친 고리형 최상층과 그 아래 뚫린 공간. 실루엣과 비례만 (SEOUL.md 4.5)
import type { BuildingSpec } from '../../city/types';
import { UNIT_CYL12, UNIT_CYL8, type GeoBuilder, type Style } from '../builder';
import { band, glow, plain, rectOutline, ring, walls, type Outline } from '../shapes';
import { SEOUL_COLORS, frame } from '../seoul';

export function jongnoTower(
  g: GeoBuilder,
  spec: BuildingSpec,
  wall: (len: number, tier: number) => Style,
  roof: Style,
  lv: 0 | 1 | 2,
): void {
  const S = Math.min(spec.w, spec.d);
  const H = spec.h;
  const y0 = spec.baseY;
  const P = frame(spec.x, spec.z, spec.rotY);
  const segs = lv === 2 ? UNIT_CYL8 : UNIT_CYL12;
  const yBody = y0 + H * 0.66;
  const yCrown = y0 + H * 0.8;
  const yCrownTop = y0 + H * 0.95;
  const top = y0 + H;
  const steel = plain(SEOUL_COLORS.steel, 0.35);
  const pier = plain(0x3a4046, 0.55);

  const body = rectOutline(spec.x, spec.z, S * 0.76, S * 0.76, spec.rotY, S * 0.16);
  walls(g, body, y0, yBody, (_i, len) => wall(len, 0));
  g.cap(body.pts, yBody, roof);

  const core = S * 0.08;
  g.place(segs, spec.x, yBody, spec.z, core, yCrown - yBody, core, 0, steel);

  const outer = rectOutline(spec.x, spec.z, S * 0.96, S * 0.96, spec.rotY, S * 0.2);
  const inner = rectOutline(spec.x, spec.z, S * 0.5, S * 0.5, spec.rotY, S * 0.1);
  walls(g, outer, yCrown, yCrownTop, (_i, len) => wall(len, 1));
  walls(g, flip(inner), yCrown, yCrownTop, () => steel);
  ring(g, inner, outer, yCrownTop, roof);
  ring(g, inner, outer, yCrown, lv === 2 ? steel : glow(SEOUL_COLORS.tungsten, 0.9), true); // 밑면 조명이 빈 공간을 밝혀 멀리서도 뚫린 층이 읽힘

  for (let k = 0; k < 3; k++) {
    const a = Math.PI / 2 + (k * Math.PI * 2) / 3;
    const [x, , z] = P(Math.cos(a) * S * 0.36, 0, Math.sin(a) * S * 0.36);
    const rot = spec.rotY - a;
    g.box(x, y0, z, S * 0.22, yCrownTop + 0.6 - y0, S * 0.13, rot, pier);
    if (lv !== 2) g.box(x, yBody, z, S * 0.23, 0.4, S * 0.14, rot, glow(0x8fd8ff, 1.1));
  }
  g.place(segs, spec.x, yCrownTop, spec.z, S * 0.05, top - 1.2 - yCrownTop, S * 0.05, 0, steel);
  g.box(spec.x, top - 1.2, spec.z, 1.2, 1.2, 1.2, 0, glow(0xff3b3b, 1.4));
  if (lv === 2) return;
  const cyan = glow(0x8fd8ff, 0.9);
  band(g, outer, yCrownTop - 0.6, 0.35, 0.08, cyan);
  band(g, body, yBody - 0.5, 0.3, 0.08, cyan);
  if (lv !== 0) return;
  for (let k = 1; k < 6; k++) band(g, body, y0 + ((yBody - y0) * k) / 6, 0.2, 0.06, steel);
}

function flip(o: Outline): Outline {
  return { ...o, pts: [...o.pts].reverse(), sides: [...o.sides].reverse(), curved: false };
}
