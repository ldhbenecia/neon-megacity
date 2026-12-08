import type { PeakForm } from '../city/types';

interface Rock {
  /** Center, in peak half widths from the peak's bearing. */
  c: number;
  /** Height as a share of the peak height. */
  a: number;
  /** Half width at the base, in peak half widths. */
  w: number;
  /** Side profile: 1 is a straight cone, above 1 sheer concave faces and a sharp tip. */
  p: number;
}

interface Form {
  /** Height share and width scale of the forested massif the summits stand on. */
  massif: number;
  spread: number;
  rocks: readonly Rock[];
}

/**
 * Silhouettes of the named northern mountains, read from the city: 북한산 as three bare granite
 * summits (인수봉 sheer on the right, 백운대 highest, 만경대 left), 도봉산 as a long saw of rock
 * teeth with 자운봉 on top, 수락산 as a broad dome with a rocky spine.
 */
const FORMS: Record<PeakForm, Form> = {
  bukhan: {
    massif: 0.6,
    spread: 1.15,
    rocks: [
      { c: 0, a: 1, w: 0.34, p: 1.5 },
      { c: 0.3, a: 0.93, w: 0.2, p: 1.1 },
      { c: -0.27, a: 0.88, w: 0.28, p: 1.4 },
    ],
  },
  dobong: {
    massif: 0.6,
    spread: 1.2,
    rocks: [-0.62, -0.44, -0.26, -0.1, 0.06, 0.22, 0.4, 0.58].map((c, i) => ({
      c,
      a: (i === 4 ? 1 : 0.86 + 0.07 * Math.cos(i * 2.3)) * Math.exp(-c * c * 0.5),
      w: 0.12,
      p: 1.25,
    })),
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

/** Beyond this many half widths a formed peak adds nothing. */
export const FORM_REACH = 2.4;

/**
 * Height of a formed peak as a share of its height, `t` half widths from its bearing. The massif
 * is a Gaussian; each rock is a cone-like cap with sides bent by `p`, and the highest part wins.
 */
export function peakFormShare(form: PeakForm, t: number): number {
  const f = FORMS[form];
  const m = t / f.spread;
  let h = f.massif * Math.exp(-m * m);
  for (const r of f.rocks) {
    const x = Math.abs(t - r.c) / r.w;
    if (x < 1) h = Math.max(h, r.a * Math.pow(1 - x, r.p));
  }
  return h;
}
