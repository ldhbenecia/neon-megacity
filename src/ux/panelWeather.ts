import type { Env } from '../core/types';
import { segmentedArrows, type On } from './dom';

export const RAIN_STEPS = [0, 0.35, 1] as const;

export function rainStep(rain: number): number {
  let best = 0;
  RAIN_STEPS.forEach((v, i) => {
    if (Math.abs(v - rain) < Math.abs((RAIN_STEPS[best] ?? 0) - rain)) best = i;
  });
  return best;
}

// 날씨 버튼은 env.rainTarget(ux 소유)만 쓰고, atmosphere가 env.rain을 그쪽으로 옮긴다.
export function wireWeather(env: Env, on: On, panel: HTMLElement | null): void {
  const buttons = Array.from(document.querySelectorAll<HTMLButtonElement>('[data-rain]'));
  const render = (): void => {
    const step = rainStep(env.rainTarget);
    buttons.forEach((b, i) => b.setAttribute('aria-checked', String(i === step)));
  };
  for (const b of buttons) {
    on(b, 'click', () => {
      env.rainTarget = Number(b.dataset.rain ?? 0);
      render();
    });
  }
  segmentedArrows(on, panel?.querySelector('.segmented') ?? null, buttons, () =>
    rainStep(env.rainTarget),
  );
  render();
}
