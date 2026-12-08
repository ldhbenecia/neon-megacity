import { clamp } from '../city/math';

// Safari's non-standard GestureEvent (not in lib.dom).
interface GestureLike {
  scale?: number;
  clientX?: number;
  clientY?: number;
}
const WHEEL_GAIN = 0.0022; // 휠 1픽셀당 로그 줌: 마우스 한 칸(100 px)이 약 1.27배
const PINCH_GAIN = 0.012;

// 캔버스 위 휠과 트랙패드 핀치를 zoomBy로 보낸다. begin은 입력 시작(시네마틱/비행 중단 등). 해제 함수를 돌려준다.
export function attachWheelZoom(
  canvas: HTMLCanvasElement,
  zoomSpeed: () => number,
  begin: () => void,
  zoomBy: (amount: number, clientX: number, clientY: number) => void,
): () => void {
  // Safari reports trackpad pinch as gesture* events (scale since gesturestart). Page zoom is
  // blocked everywhere in the app; only a pinch that starts on the canvas zooms the camera.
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
    // Capture phase on window: OrbitControls' own (undamped) wheel zoom never sees it.
    e.preventDefault();
    e.stopPropagation();
    begin();
    const px = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1;
    // Trackpad pinch arrives as ctrlKey wheel with deltaY of 1-5 per event, so it needs a far
    // higher gain than a mouse notch (deltaY ~100) or two-finger scroll to feel like a pinch.
    // Ctrl + a real mouse wheel (line mode or a ~100 px notch) keeps the wheel gain.
    const pinch = e.ctrlKey && e.deltaMode === 0 && Math.abs(e.deltaY) < 50;
    // Some Safari versions send ctrl+wheel alongside gesture* for one pinch: count it once.
    if (pinch && gestureActive) return;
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
