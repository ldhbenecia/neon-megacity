import { provideBootChunk } from '../core/prebuilt';
import type { CityModuleInstance, Ctx } from '../core/types';

type NeonCore = typeof import('./neonCore');

let core: NeonCore | null = null;
// 첫 내려받기를 줄이려고 구현은 별도 청크다. 모듈을 평가할 때 바로 받기 시작하고 main이 init 전에 기다린다
const loaded = import('./neonCore')
  .catch(() => import('./neonCore'))
  .then(
    (m) => {
      core = m;
    },
    (err: unknown) => {
      console.warn('neon: chunk failed to load twice, the city boots without neon', err);
    },
  );
provideBootChunk('neon', loaded);

export function init(ctx: Ctx): CityModuleInstance {
  if (!core) return { update() {}, dispose() {} };
  return core.init(ctx);
}
