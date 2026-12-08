export type On = <K extends keyof HTMLElementEventMap>(
  el: EventTarget | null,
  type: K,
  fn: (e: HTMLElementEventMap[K]) => void,
  opts?: AddEventListenerOptions,
) => void;

// 붙인 리스너의 해제 함수를 cleanup에 모으는 on()을 만든다. el이 null이면 아무것도 하지 않는다.
export function listen(cleanup: (() => void)[]): On {
  return (el, type, fn, opts) => {
    if (!el) return;
    el.addEventListener(type, fn as EventListener, opts);
    cleanup.push(() => el.removeEventListener(type, fn as EventListener, opts));
  };
}

// 라디오 같은 버튼 묶음에서 ←/→로 이웃 버튼을 누르고 초점을 옮긴다.
export function segmentedArrows(
  on: On,
  group: Element | null,
  buttons: readonly HTMLButtonElement[],
  current: () => number,
): void {
  on(group, 'keydown', (e) => {
    if (e.code !== 'ArrowLeft' && e.code !== 'ArrowRight') return;
    e.preventDefault();
    e.stopPropagation();
    const next = Math.min(
      buttons.length - 1,
      Math.max(0, current() + (e.code === 'ArrowRight' ? 1 : -1)),
    );
    buttons[next]?.click();
    buttons[next]?.focus();
  });
}
