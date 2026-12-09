import { createRng } from '../core/random';

// 도시 워커가 쓰는 순수 계산이라 three를 가져오지 않는다(워커는 three-lite 별칭)
// 옥타브마다 타일당 period가 정수 번 들어가야 32 m / 3 m 반복에서 이음매가 안 보임
function periodicNoise(grid: Float32Array, x: number, y: number, period: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const fx = x - xi;
  const fy = y - yi;
  const wrap = (i: number): number => (((i % period) + period) % period) & 255;
  const x0 = wrap(xi);
  const x1 = wrap(xi + 1);
  const r0 = wrap(yi) * 256;
  const r1 = wrap(yi + 1) * 256;
  const g00 = grid[r0 + x0] ?? 0;
  const g10 = grid[r0 + x1] ?? 0;
  const g01 = grid[r1 + x0] ?? 0;
  const g11 = grid[r1 + x1] ?? 0;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const a = g00 + (g10 - g00) * sx;
  const b = g01 + (g11 - g01) * sx;
  return a + (b - a) * sy;
}

export function puddleData(seed: number, N: number): Uint8Array {
  const rng = createRng(seed);
  const grid = Float32Array.from({ length: 256 * 256 }, () => rng.next());
  const data = new Uint8Array(N * N * 4);
  const octaves: [number, number][] = [
    [12, 0.45],
    [24, 0.27],
    [48, 0.17],
    [96, 0.11],
  ];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      let n = 0;
      for (const [f, w] of octaves) n += periodicNoise(grid, (x / N) * f, (y / N) * f, f) * w;
      const p = Math.min(1, Math.max(0, (n - 0.6) / 0.05));
      const grain =
        periodicNoise(grid, (x / N) * 128, (y / N) * 128, 128) * 0.5 +
        periodicNoise(grid, (x / N) * 256 + 17, (y / N) * 256 + 31, 256) * 0.5;
      const k = (y * N + x) * 4;
      data[k] = Math.round(p * 255);
      data[k + 1] = Math.round(grain * 255);
      data[k + 2] = 0;
      data[k + 3] = 255;
    }
  }
  return data;
}

export const PUDDLE_SIZE = 512; // 빌드 비용을 줄이면서 16 px/m 유지
