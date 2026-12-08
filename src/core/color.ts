import { Color } from 'three';
import { NIGHT_FILL_AMBIENT } from './palette';
import type { Env } from './types';

const tmp = new Color();

// sRGB 16진 색 → linear RGB × mul(HDR 발광은 1을 넘는다). setHex가 ColorManagement로 변환한다.
export function linearRgb(hex: number, mul = 1): [number, number, number] {
  tmp.setHex(hex);
  return [tmp.r * mul, tmp.g * mul, tmp.b * mul];
}

// 16진 색을 채널별(sRGB 값)로 섞는다.
export function mixHex(a: number, b: number, t: number): number {
  const ch = (s: number): number => {
    const x = (a >> s) & 255;
    const y = (b >> s) & 255;
    return Math.round(x + (y - x) * t) & 255;
  };
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

export function scaleHex(a: number, k: number): number {
  const ch = (s: number): number => Math.min(255, Math.round(((a >> s) & 255) * k));
  return (ch(16) << 16) | (ch(8) << 8) | ch(0);
}

// env.fillColor(lighting 소유). lighting이 아직 쓰지 않았으면 밤 바닥값 × nightFactor.
export function fillColorOrNight(env: Pick<Env, 'fillColor' | 'nightFactor'>, out: Color): Color {
  if (env.fillColor) return out.copy(env.fillColor);
  return out.fromArray(NIGHT_FILL_AMBIENT).multiplyScalar(env.nightFactor);
}
