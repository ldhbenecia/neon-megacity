import type { PeakForm } from '../city/types';

interface Rock {
  c: number; // 중심, 봉우리 반폭 단위의 방위 오프셋
  a: number; // 봉우리 높이에 대한 비율
  w: number; // 밑동 반폭, 봉우리 반폭 단위
  p: number; // 1 미만이면 옆면이 가파른 화강암 돔, 1이면 포물선
}

interface Form {
  massif: number; // 바위가 올라앉은 숲 덩어리의 높이 비율
  spread: number; // 그 덩어리의 폭 배율
  rocks: readonly Rock[];
}

// 도시에서 본 실루엣. 북한산은 만경대(왼쪽), 백운대(가운데, 가장 높음), 인수봉(오른쪽 둥근 바위) 셋, 도봉산은 자운봉을 얹은 암봉 줄, 수락산은 바위 등줄기를 가진 넓은 돔
const FORMS: Record<PeakForm, Form> = {
  bukhan: {
    massif: 0.78,
    spread: 1.15,
    rocks: [
      { c: -0.3, a: 0.9, w: 0.26, p: 0.7 },
      { c: 0, a: 1, w: 0.3, p: 0.6 },
      { c: 0.3, a: 0.95, w: 0.17, p: 0.45 },
    ],
  },
  dobong: {
    massif: 0.8,
    spread: 1.2,
    rocks: [
      { c: -0.66, a: 0.78, w: 0.07, p: 0.8 }, // 오봉: 작은 바위가 성기게
      { c: -0.55, a: 0.83, w: 0.09, p: 0.7 },
      { c: -0.43, a: 0.8, w: 0.06, p: 0.9 },
      { c: -0.35, a: 0.85, w: 0.1, p: 0.7 },
      { c: -0.15, a: 0.9, w: 0.15, p: 0.65 }, // 우이암 쪽 넓은 덩이
      { c: 0.02, a: 0.94, w: 0.08, p: 0.5 }, // 선인봉 절벽
      { c: 0.12, a: 1, w: 0.13, p: 0.6 }, // 자운봉
      { c: 0.24, a: 0.95, w: 0.08, p: 0.5 }, // 만장봉
      { c: 0.42, a: 0.87, w: 0.17, p: 0.75 }, // 신선대 쪽 완만한 덩이
      { c: 0.61, a: 0.79, w: 0.07, p: 0.8 },
    ],
  },
  surak: {
    massif: 0.9,
    spread: 0.95,
    rocks: [
      { c: -0.12, a: 1, w: 0.3, p: 0.8 },
      { c: 0.2, a: 0.97, w: 0.22, p: 0.9 },
    ],
  },
};

export const FORM_REACH = 2.4; // 반폭 단위, 이보다 멀면 형태가 없다

// t: 봉우리 방위에서 반폭 단위로 잰 거리. 덩어리(가우스)와 바위 캡 중 높은 쪽
export function peakFormShare(form: PeakForm, t: number): number {
  const f = FORMS[form];
  const m = t / f.spread;
  let h = f.massif * Math.exp(-m * m);
  for (const r of f.rocks) {
    const x = (t - r.c) / r.w;
    if (x * x < 1) h = Math.max(h, r.a * Math.pow(1 - x * x, r.p));
  }
  return h;
}
