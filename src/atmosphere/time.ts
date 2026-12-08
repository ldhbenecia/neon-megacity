export const CLOUD_LAYERS = { lowY: 650, highY: 1400 } as const;

// float32 정밀도용 래핑(s). 구름·별·렌즈는 정수 주기로 맞춰 이음매가 없고, 비만 래핑 때 한 프레임 섞인다
export const TIME_WRAP = { rain: 10000, lens: 10000, stars: 10000, clouds: 100000 } as const;

export function wrapTime(t: number, period: number): number {
  return ((t % period) + period) % period;
}
