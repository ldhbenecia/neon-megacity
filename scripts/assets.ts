// External asset budget (docs/PERF.md "Asset budget"), checked by scripts/bundle-size.ts.
// Assets are the files under public/assets/ (Vite copies them to dist/assets/, next to the hashed
// JS chunks, so they are told apart by their source folder).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { extname, join, relative } from 'node:path';

export const ASSET_TARGET_MB = 3;
export const ASSET_LIMIT_MB = 6;
/** One file above this is worth splitting (by LOD or area) so a view loads only what it shows. */
export const ASSET_FILE_TARGET_MB = 1;
/** Compressed formats (CLAUDE.md): glTF binary with meshopt or Draco, KTX2 or WebP/AVIF, WOFF2. */
export const ASSET_FORMATS = ['.glb', '.ktx2', '.webp', '.avif', '.woff2'];
export const LICENSES_FILE = 'LICENSES.md';

export interface AssetReport {
  files: { file: string; bytes: number }[];
  totalBytes: number;
  /** Fail the build. */
  errors: string[];
  /** CI warnings. */
  warnings: string[];
}

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? walk(join(dir, e.name)) : [join(dir, e.name)],
  );
}

const MB = 1024 * 1024;

/**
 * `assetsDir` is public/assets; `firstLoad` is the text of dist/index.html and the stylesheets it
 * links, which must not reference any asset (nothing is fetched before the first frame).
 */
export function checkAssets(assetsDir: string, firstLoad: string): AssetReport {
  const report: AssetReport = { files: [], totalBytes: 0, errors: [], warnings: [] };
  if (!existsSync(assetsDir)) return report;
  const licensesPath = join(assetsDir, LICENSES_FILE);
  // Whole tokens (table cells, list items, code spans): "tree.glb" must not match "palmtree.glb".
  const licenses = new Set(
    (existsSync(licensesPath) ? readFileSync(licensesPath, 'utf8') : '').split(/[\s|`()[\],]+/),
  );
  for (const path of walk(assetsDir)) {
    const file = relative(assetsDir, path).split('\\').join('/');
    if (file === LICENSES_FILE || file.split('/').some((p) => p.startsWith('.'))) continue;
    const bytes = statSync(path).size;
    report.files.push({ file, bytes });
    report.totalBytes += bytes;
    if (!licenses.has(file)) {
      report.errors.push(`${file}: not listed in public/assets/${LICENSES_FILE}`);
    }
    if (firstLoad.includes(`assets/${file}`)) {
      report.errors.push(
        `${file}: referenced by index.html or its CSS (loaded before the first frame)`,
      );
    }
    const ext = extname(file).toLowerCase() || '(no extension)';
    if (!ASSET_FORMATS.includes(ext)) {
      report.warnings.push(
        `${file}: ${ext} is not a compressed format (${ASSET_FORMATS.join(', ')})`,
      );
    }
    if (bytes > ASSET_FILE_TARGET_MB * MB) {
      report.warnings.push(
        `${file}: ${(bytes / MB).toFixed(2)} MB, over ${ASSET_FILE_TARGET_MB} MB for one file`,
      );
    }
  }
  const total = report.totalBytes / MB;
  if (total > ASSET_LIMIT_MB) {
    report.errors.push(`assets ${total.toFixed(2)} MB, over the ${ASSET_LIMIT_MB} MB ceiling`);
  } else if (total > ASSET_TARGET_MB) {
    report.warnings.push(`assets ${total.toFixed(2)} MB, over the ${ASSET_TARGET_MB} MB target`);
  }
  return report;
}

/** dist/index.html plus the stylesheets it links. */
export function firstLoadText(distDir = 'dist'): string {
  const html = readFileSync(join(distDir, 'index.html'), 'utf8');
  // Any base path (BASE_PATH=/neon-megacity/) is dropped: stylesheets live in dist/assets/.
  const css = [...html.matchAll(/href="[^"]*?(assets\/[^"]+\.css)"/g)]
    .map((m) => join(distDir, m[1] ?? ''))
    .filter((p) => existsSync(p))
    .map((p) => readFileSync(p, 'utf8'));
  return [html, ...css].join('\n');
}
