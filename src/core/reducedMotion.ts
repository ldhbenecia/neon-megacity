// prefers-reduced-motion: 움직임을 줄인다(ux 램프와 카메라, neon 스크롤과 깜빡임). 브라우저 밖에서는 false.
export const reducedMotion = (): boolean =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
