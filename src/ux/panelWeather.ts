import type { Env } from '../core/types';
import { WEATHER, WEATHERS, isWeather, weatherOf } from '../core/weather';
import { segmentedArrows, type On } from './dom';

export function weatherStep(env: Pick<Env, 'clearTarget' | 'rainTarget'>): number {
  return WEATHERS.indexOf(weatherOf(env.clearTarget, env.rainTarget));
}

// 날씨 버튼은 ux 소유인 env.clearTarget과 rainTarget만 쓴다. lighting과 atmosphere가 clear와 rain을 그쪽으로 옮긴다
export function wireWeather(env: Env, on: On, panel: HTMLElement | null): void {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-weather]'));
  const render = (): void => {
    const step = weatherStep(env);
    buttons.forEach((b, i) => b.setAttribute('aria-checked', String(i === step)));
  };
  for (const b of buttons) {
    on(b, 'click', () => {
      const w = b.dataset.weather ?? null;
      if (!isWeather(w)) return;
      env.clearTarget = WEATHER[w].clear;
      env.rainTarget = WEATHER[w].rain;
      render();
    });
  }
  segmentedArrows(on, panel?.querySelector('.segmented') ?? null, buttons, () => weatherStep(env));
  render();
}
