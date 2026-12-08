// 앱 청크는 워커가 레이아웃을 만드는 동안 평가된다. 평가 중엔 어떤 모듈도 LAYOUT을 읽으면 안 된다.
import { loadCity } from './city/loadLayout';
import { providePrebuilt } from './core/prebuilt';
import { CITY_SEED } from './city/seed';

const app = import('./main'); // modulepreload로 이미 받는 중(vite.config.ts)
const city = loadCity(CITY_SEED);
const layout = city.layout;
providePrebuilt('terrain', city.terrain, city.layout);
providePrebuilt('buildings', city.buildings, city.layout);
app.catch(() => {}); // 워커가 도는 동안의 앱 실패가 unhandled rejection이 되지 않게

layout
  .then(async (l) => {
    const [{ setLayout }, { start }] = await Promise.all([import('./city/layout'), app]);
    setLayout(l);
    start();
  })
  .catch((err: unknown) => {
    console.error('[boot] failed', err);
    document.getElementById('boot')?.classList.add('is-error');
  });
