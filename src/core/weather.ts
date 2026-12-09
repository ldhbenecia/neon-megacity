import type { Weather } from './types';

export const WEATHERS = ['clear', 'overcast', 'rain'] as const satisfies readonly Weather[];

// 흐림이 기본이다: 지금까지의 화면(이슬비 0.35, 맑음 0)과 같다
export const WEATHER: Readonly<Record<Weather, { clear: number; rain: number }>> = {
  clear: { clear: 1, rain: 0 },
  overcast: { clear: 0, rain: 0.35 },
  rain: { clear: 0, rain: 1 },
};

export function isWeather(value: string | null): value is Weather {
  return value !== null && (WEATHERS as readonly string[]).includes(value);
}

// 버튼 표시용: 맑음 목표가 반을 넘으면 맑음, 아니면 비 양으로 흐림과 비를 나눈다
export function weatherOf(clearTarget: number, rainTarget: number): Weather {
  if (clearTarget > 0.5) return 'clear';
  return rainTarget > (WEATHER.overcast.rain + WEATHER.rain.rain) / 2 ? 'rain' : 'overcast';
}

// ?weather가 맑음·흐림을 정하고, ?rain이 오면 비 양은 그 값을 따른다. ?rain만 오면 흐림 하늘에 그 비
export function initialWeather(q: { weather?: Weather; rain?: number }): {
  clear: number;
  rain: number;
} {
  const base = WEATHER[q.weather ?? 'overcast'];
  return { clear: base.clear, rain: q.rain ?? base.rain };
}

const CLEAR_EASE_SECONDS = 6; // s, 목표와의 차이를 약 95% 좁히는 시간

export function stepClear(clear: number, target: number, dt: number): number {
  const k = 1 - Math.exp((-3 * dt) / CLEAR_EASE_SECONDS);
  const next = clear + (target - clear) * k;
  return Math.abs(target - next) < 1e-3 ? target : next;
}
