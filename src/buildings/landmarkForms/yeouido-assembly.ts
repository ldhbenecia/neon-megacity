import { NEON, TERRAIN_COLORS } from '../../core/palette';
import { UNIT_CYL12, UNIT_CYL8, UNIT_DOME, UNIT_DOME_FINE } from '../builder';
import { wash } from '../gyeongbok';
import { frame } from '../seoul';
import { band, glow, plain, rectOutline } from '../shapes';
import type { LandmarkCtx } from './kit';

const GRANITE = 0x77736b;
const PATINA = 0x36695f; // 청동 돔의 녹청

// 국회의사당: 낮고 넓은 화강암 몸체를 네모 기둥 열주가 두르고, 납작한 청록 돔이 지붕 위로 솟는다.
// 부지 뒤쪽(로컬 +z)에 몸체를 두고 정면(-z)에는 계단과 잔디 앞마당을 둔다
export function yeouidoAssembly(c: LandmarkCtx): void {
  const { spec, g, lv } = c;
  const W = spec.w;
  const D = spec.d;
  const H = spec.h;
  const y0 = spec.baseY;
  const stone = plain(GRANITE, 0.8);
  const bW = Math.min(W * 0.96, 76);
  const bD = Math.min(bW * 0.62, D - 12); // 부지가 넓으면 남는 앞쪽이 앞마당
  const cz = D / 2 - bD / 2 - 3;
  const F = frame(spec.x, spec.z, spec.rotY);
  const P = (lx: number, lz: number): [number, number] => {
    const p = F(lx, 0, lz + cz);
    return [p[0], p[2]];
  };
  const [ox, oz] = P(0, 0);
  const box = (lx: number, lz: number, w: number, h: number, d: number, y: number, s = stone) => {
    const [x, z] = P(lx, lz);
    g.box(x, y, z, w, h, d, spec.rotY, s);
  };
  g.box(spec.x, y0, spec.z, W, 0.3, D, spec.rotY, plain(0x4a4842, 0.9));
  const front = -D / 2 - cz; // 부지 앞 끝(몸체 기준 로컬 z)
  const lawnD = D - bD - 16;
  if (lawnD > 4) {
    const lawn = plain(TERRAIN_COLORS.park, 0.95);
    const lw = (W - 14) / 2;
    for (const sgn of [-1, 1])
      box(sgn * (lw / 2 + 5), front + 3 + lawnD / 2, lw, 0.45, lawnD, y0, lawn);
  }
  const baseH = H * 0.08;
  const slabH = H * 0.06;
  const r = bD * 0.42;
  const drumH = H * 0.07;
  const rise = r * 0.62;
  const colTop = Math.max(y0 + H * 0.45, y0 + H - 1.2 - rise - drumH - slabH); // 돔 꼭대기 장식이 스펙 높이에 닿게
  const roofY = colTop + slabH;
  g.box(ox, y0, oz, bW, baseH, bD, spec.rotY, wash(0x5e5a54, y0, 2.4, baseH), true);
  const steps = lv === 2 ? 2 : 5;
  const stairD = Math.min(10, D - bD - 3.5);
  for (let k = 0; k < steps; k++) {
    const d = stairD * (1 - k / steps);
    box(0, -bD / 2 - d / 2, bW * 0.5, (baseH * (k + 1)) / steps, d, y0);
  }
  const iW = bW * 0.84;
  const iD = bD * 0.74;
  const wall = c.wall(iW, 1);
  const bodyStyle = wall.winW > 0 ? { ...wall, color: stone.color } : stone;
  g.box(ox, y0 + baseH, oz, iW, colTop - y0 - baseH, iD, spec.rotY, bodyStyle);
  const sx = (bW - 3) / 2;
  const sz = (bD - 3) / 2;
  const colW = lv === 2 ? 2.2 : 1.8;
  const colStyle = wash(0x9c988c, y0 + baseH, 3, (colTop - y0) * 0.5);
  const nx = lv === 2 ? 5 : 8;
  const nz = lv === 2 ? 3 : 6;
  const column = (lx: number, lz: number): void =>
    box(lx, lz, colW, colTop - y0 - baseH, colW, y0 + baseH, colStyle);
  for (let i = 0; i < nx; i++) {
    const lx = -sx + (2 * sx * i) / (nx - 1);
    column(lx, -sz);
    column(lx, sz);
  }
  for (let i = 1; i < nz - 1; i++) {
    const lz = -sz + (2 * sz * i) / (nz - 1);
    column(-sx, lz);
    column(sx, lz);
  }
  g.box(ox, colTop, oz, bW, slabH, bD, spec.rotY, stone, true);
  const slab = rectOutline(ox, oz, bW, bD, spec.rotY);
  band(g, slab, roofY - slabH * 0.35, slabH * 0.2, 0.15, plain(0x4e4c46, 0.85));
  const segs = lv === 2 ? UNIT_CYL8 : UNIT_CYL12;
  g.place(segs, ox, roofY, oz, r * 1.08, drumH * 0.4, r * 1.08, 0, stone);
  g.place(segs, ox, roofY + drumH * 0.4, oz, r, drumH * 0.6, r, 0, stone);
  const domeY = roofY + drumH;
  const dome = lv === 0 ? UNIT_DOME_FINE : UNIT_DOME;
  g.place(dome, ox, domeY, oz, r, rise, r, 0, wash(PATINA, domeY, 1.6, rise * 0.5));
  g.place(
    UNIT_CYL8,
    ox,
    domeY + rise - 0.3,
    oz,
    r * 0.1,
    y0 + H - domeY - rise + 0.3,
    r * 0.1,
    0,
    stone,
  );
  if (lv === 2) return;
  const ring = glow(NEON.neonCyan.hex, 0.8); // 돔 테두리 야간 띠, 블룸 문턱 아래
  g.place(segs, ox, domeY - 0.4, oz, r * 1.01, 0.4, r * 1.01, 0, ring);
  if (lv === 0) {
    const body = rectOutline(ox, oz, iW, iD, spec.rotY);
    band(g, body, y0 + baseH + 0.2, 0.25, 0.1, glow(NEON.windowWarm.hex, 0.7));
  }
}
