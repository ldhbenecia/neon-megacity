import type { WebGLRenderer } from 'three';
import type { Quality } from './types';

export function halfFloatTargets(renderer: WebGLRenderer): boolean {
  const ext = renderer.extensions;
  return ext.has('EXT_color_buffer_float') || ext.has('EXT_color_buffer_half_float');
}

// main도 이 답으로 캔버스 MSAA를 끈다: 후처리 조건은 atmosphere가 아니라 여기에 더한다
export function postEnabled(quality: Quality, renderer: WebGLRenderer): boolean {
  return quality !== 'ci' && halfFloatTargets(renderer);
}
