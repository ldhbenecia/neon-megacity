// lil-gui는 ?debug에서만 동적 import한다. 그 밖에는 모듈들이 체인 호출하는 빈 스텁을 받는다.
import type GUI from 'lil-gui';

const LISTS = new Set<PropertyKey>(['children', 'controllers', 'folders']); // 순회할 수 있는 목록은 빈 배열
const LIST_METHODS = new Set<PropertyKey>(['controllersRecursive', 'foldersRecursive']);

// 모든 읽기와 호출이 스텁 자신을 돌려준다. then은 undefined여야 thenable로 오인되지 않는다.
export function stubGui(): GUI {
  const stub: object = new Proxy(function stub() {}, {
    get: (_target, key) => {
      if (key === 'then') return undefined;
      if (key === 'toString' || key === Symbol.toPrimitive) return () => '[gui stub]';
      if (typeof key === 'symbol') return undefined;
      if (LISTS.has(key)) return [];
      if (LIST_METHODS.has(key)) return () => [];
      return stub;
    },
    apply: () => stub,
  });
  return stub as GUI; // 모듈은 반환값을 읽지 않는다
}

export async function createGui(enabled: boolean): Promise<GUI> {
  if (!enabled) return stubGui();
  try {
    const { default: LilGui } = await import('lil-gui');
    return new LilGui({ title: 'City Controls' });
  } catch (err) {
    console.warn('[debug] lil-gui failed to load; continuing without the panel', err);
    return stubGui();
  }
}
