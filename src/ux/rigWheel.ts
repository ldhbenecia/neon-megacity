import { clamp } from '../city/math';

// Safari 비표준 GestureEvent(lib.dom에 없음)
interface GestureLike {
  scale?: number;
  clientX?: number;
  clientY?: number;
}
const WHEEL_GAIN = 0.0022; // 1 px당 로그 줌: 마우스 한 칸(100 px)이 약 1.25배
const PINCH_GAIN = 0.012;

export function attachWheelZoom(
  canvas: HTMLCanvasElement,
  zoomSpeed: () => number,
  begin: () => void,
  zoomBy: (amount: number, clientX: number, clientY: number) => void,
): () => void {
  // Safari는 트랙패드 핀치를 gesture*로 보낸다(scale은 gesturestart 기준). 페이지 줌은 막고 캔버스에서 시작한 핀치만 줌.
  let gestureScale = 1;
  let gestureActive = false;
  let gestureOnCanvas = false;
  let gestureAt = { x: 0, y: 0 };
  const onGestureStart = (e: Event): void => {
    e.preventDefault();
    gestureActive = true;
    gestureOnCanvas = e.target === canvas;
    gestureScale = 1;
    if (!gestureOnCanvas) return;
    const g = e as GestureLike;
    gestureAt = { x: g.clientX ?? canvas.clientWidth / 2, y: g.clientY ?? canvas.clientHeight / 2 };
    begin();
  };
  const onGestureChange = (e: Event): void => {
    e.preventDefault();
    const scale = (e as GestureLike).scale ?? 1;
    if (!gestureOnCanvas || !(scale > 0)) return;
    zoomBy(clamp(Math.log(scale / gestureScale), -0.6, 0.6), gestureAt.x, gestureAt.y);
    gestureScale = scale;
  };
  const onGestureEnd = (e: Event): void => {
    e.preventDefault();
    gestureActive = false;
    gestureOnCanvas = false;
  };

  const onWheel = (e: WheelEvent): void => {
    if (e.target !== canvas) return;
    // window capture 단계라 OrbitControls의 감쇠 없는 휠 줌보다 먼저 가로챈다.
    e.preventDefault();
    e.stopPropagation();
    begin();
    const px = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    // 트랙패드 핀치는 deltaY 1~5의 ctrl+wheel로 온다. Ctrl+실제 휠(줄 단위, ~100 px)은 휠 이득 유지.
    const pinch = e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) < 50;
    if (pinch && gestureActive) return; // 일부 Safari는 gesture*와 ctrl+wheel을 함께 보낸다
    const gain = pinch ? PINCH_GAIN : WHEEL_GAIN;
    const amount = clamp(-e.deltaY * px * gain * zoomSpeed(), -0.6, 0.6);
    zoomBy(amount, e.clientX, e.clientY);
  };

  window.addEventListener('wheel', onWheel, { capture: true, passive: false });
  document.addEventListener('gesturestart', onGestureStart, { passive: false });
  document.addEventListener('gesturechange', onGestureChange, { passive: false });
  document.addEventListener('gestureend', onGestureEnd, { passive: false });
  return () => {
    window.removeEventListener('wheel', onWheel, { capture: true });
    document.removeEventListener('gesturestart', onGestureStart);
    document.removeEventListener('gesturechange', onGestureChange);
    document.removeEventListener('gestureend', onGestureEnd);
  };
}
