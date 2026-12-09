export type On = <K extends keyof HTMLElementEventMap>(
  el: EventTarget | null,
  type: K,
  fn: (e: HTMLElementEventMap[K]) => void,
  opts?: AddEventListenerOptions,
) => void;

export function listen(cleanup: (() => void)[]): On {
  return (el, type, fn, opts) => {
    if (!el) return;
    el.addEventListener(type, fn as EventListener, opts);
    cleanup.push(() => el.removeEventListener(type, fn as EventListener, opts));
  };
}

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
