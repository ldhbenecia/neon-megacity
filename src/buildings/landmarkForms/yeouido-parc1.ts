// 파크원: 유리 슬래브 네 모서리를 타고 오르는 붉은 메가 기둥과 지붕 위로 뚫린 기둥 틀. 실루엣과 비례만 (SEOUL.md 4.5)
import { NEON } from '../../core/palette';
import { frame, SEOUL_COLORS } from '../seoul';
import { band, glow, plain, rectOutline } from '../shapes';
import { prism, type LandmarkCtx } from './kit';

const PAINT = 0x9c2a1e; // 낮에 칠한 강재로 보이는 붉은색

export function yeouidoParc1(c: LandmarkCtx): void {
  const { g, spec, lv } = c;
  const y0 = spec.baseY;
  const H = spec.h;
  const top = y0 + H;
  const P = frame(spec.x, spec.z, spec.rotY);
  const W = spec.w * 0.8;
  const D = spec.d * 0.58;
  const cw = Math.min(W, D) * 0.14;
  const podiumY = y0 + H * 0.065;
  const roofY = top - H * 0.06; // 기둥만 지붕 위로 약 20 m 더 올라가 빈 틀을 만든다
  const red = plain(PAINT, 0.5);
  const line = glow(NEON.neonRed.hex, 1.8);

  prism(c, rectOutline(spec.x, spec.z, spec.w * 0.96, spec.d * 0.9, spec.rotY, 3), y0, podiumY, 0);
  prism(c, rectOutline(spec.x, spec.z, W - cw, D - cw, spec.rotY), podiumY, roofY, 1);
  g.box(
    spec.x,
    roofY,
    spec.z,
    (W - cw) * 0.5,
    H * 0.025,
    (D - cw) * 0.45,
    spec.rotY,
    plain(SEOUL_COLORS.steel, 0.5),
  );

  const ox = W / 2 - cw / 2 - 0.2; // 기둥 바깥면을 0.2 m 안으로 들여 발광 띠와 면이 겹치지 않게
  const oz = D / 2 - cw / 2 - 0.2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      const [x, , z] = P(sx * ox, 0, sz * oz);
      g.box(x, y0, z, cw, H, cw, spec.rotY, red);
      const [lx, , lz] = P(sx * (W / 2 - 0.5), 0, sz * (D / 2 - 0.5));
      g.box(lx, podiumY, lz, 1, top - podiumY - 0.05, 1, spec.rotY, line); // 윗면이 기둥 윗면과 겹치지 않게
    }
  }
  const beamY = top - cw;
  const beamH = cw - 0.1;
  for (const s of [-1, 1]) {
    const [ax, , az] = P(0, 0, s * oz);
    g.box(ax, beamY, az, W - 0.4, beamH, cw * 0.8, spec.rotY, red);
    const [bx, , bz] = P(s * ox, 0, 0);
    g.box(bx, beamY, bz, cw * 0.8, beamH, D - 0.4, spec.rotY, red);
  }
  if (lv === 2) return;
  for (const s of [-1, 1]) {
    const [ax, , az] = P(0, 0, s * (D / 2 - 0.35));
    g.box(ax, top - 0.75, az, W - 0.7, 0.7, 0.7, spec.rotY, line);
    const [bx, , bz] = P(s * (W / 2 - 0.35), 0, 0);
    g.box(bx, top - 0.75, bz, 0.7, 0.7, D - 0.7, spec.rotY, line);
  }
  if (lv !== 0) return;
  const podium = rectOutline(spec.x, spec.z, spec.w * 0.96, spec.d * 0.9, spec.rotY, 3);
  band(g, podium, podiumY - 0.6, 0.3, 0.1, glow(SEOUL_COLORS.uplight, 0.7));
}
