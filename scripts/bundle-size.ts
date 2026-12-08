// 사용법: npm run build 뒤 npm run size. 첫 로드 JS gzip 목표 350 KB(경고), 상한 400 KB(실패).
// 지연 청크는 보고만 하고 세지 않는다. 외부 에셋 예산(scripts/assets.ts)도 검사한다.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ASSET_LIMIT_MB, ASSET_TARGET_MB, checkAssets, firstLoadText } from './assets';
import { bundleGzip } from './bundle';

const TARGET_KB = 350;
const LIMIT_KB = 400;
// 워커(약 54 KB)는 three-lite 별칭이 깨져도 약 8 KB만 커져 크기 상한으로는 못 가른다.
const WORKER_LIMIT_KB = 60;
const THREE_CORE_MARKER = '__THREE__'; // three 진입 모듈(Three.Core.js)에만 있고 트리 셰이킹에도 남는 표식

let files;
try {
  files = bundleGzip();
} catch (err) {
  console.error(String(err));
  process.exit(1);
}
const kb = (b: number): string => (b / 1024).toFixed(1);
for (const f of files)
  console.log(`${f.initial ? 'initial' : 'lazy   '}  ${f.file}  ${kb(f.gzip)} KB gzip`);
const initial = files.filter((f) => f.initial).reduce((a, f) => a + f.gzip, 0) / 1024;
const all = files.reduce((a, f) => a + f.gzip, 0) / 1024;
console.log(
  `initial ${initial.toFixed(1)} KB gzip, all ${all.toFixed(1)} KB (target ${TARGET_KB}, ceiling ${LIMIT_KB})`,
);
if (initial === 0) {
  console.error('no script referenced from dist/index.html');
  process.exit(1);
}
if (initial > LIMIT_KB) {
  console.error(`initial JS over the ${LIMIT_KB} KB gzip ceiling`);
  process.exit(1);
}
const worker = files.find((f) => f.file.includes('layout.worker'));
if (!worker) {
  console.error('no city worker chunk (layout.worker) in dist/assets');
  process.exit(1);
}
if (readFileSync(join('dist', worker.file), 'utf8').includes(THREE_CORE_MARKER)) {
  console.error(
    `city worker contains three's entry module (${THREE_CORE_MARKER}): the three-lite alias stopped working (vite.config.ts threeLite)`,
  );
  process.exit(1);
}
if (worker.gzip / 1024 > WORKER_LIMIT_KB) {
  console.error(`city worker ${kb(worker.gzip)} KB gzip is over ${WORKER_LIMIT_KB} KB`);
  process.exit(1);
}
if (initial > TARGET_KB) {
  console.warn(
    `::warning::initial JS ${initial.toFixed(1)} KB gzip is over the ${TARGET_KB} KB target`,
  );
}

const assets = checkAssets('public/assets', firstLoadText());
for (const a of assets.files) console.log(`asset    assets/${a.file}  ${kb(a.bytes)} KB`);
console.log(
  `assets ${(assets.totalBytes / 1024 / 1024).toFixed(2)} MB in ${assets.files.length} files, none before the first frame (target ${ASSET_TARGET_MB} MB, ceiling ${ASSET_LIMIT_MB} MB)`,
);
for (const w of assets.warnings) console.warn(`::warning::${w}`);
if (assets.errors.length) {
  for (const e of assets.errors) console.error(e);
  process.exit(1);
}
