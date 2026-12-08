import { wrap01 } from '../city/math';
export function clockMinutes(timeOfDay: number): number {
  const t = wrap01(timeOfDay);
  return Math.floor(t * 24 * 60 + 1e-6) % 1440; // m / 1440 × 1440이 m 바로 아래로 떨어질 수 있다
}

export function formatClock(minutes: number): string {
  const pad2 = (n: number): string => String(n).padStart(2, '0');
  return `${pad2(Math.floor(minutes / 60))}:${pad2(minutes % 60)}`;
}
