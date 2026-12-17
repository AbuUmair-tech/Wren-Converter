// Bundles third-party codecs into small ES modules under src/assets/vendor/.
// They are loaded on demand, only when a file actually needs them.
import { build } from 'esbuild';
import { copyFileSync, cpSync, mkdirSync, existsSync, statSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const out = join(root, 'src/assets/vendor');
mkdirSync(out, { recursive: true });

const entries = ['heic', 'utif', 'psd', 'gif', 'pdf', 'zip', 'pako', 'avif', 'webp', 'jpeg', 'oxipng', 'resize', 'quant', 'xlsx', 'fonts'];
const stamp = join(out, '.built');
const lock = statSync(join(root, 'package-lock.json')).mtimeMs;
if (existsSync(stamp) && statSync(stamp).mtimeMs > lock && process.argv[2] !== '--force') {
  process.exit(0);
}

await build({
  entryPoints: Object.fromEntries(entries.map((e) => [e, join(root, 'scripts/vendor', `${e}.js`)])),
  outdir: out,
  bundle: true,
  format: 'esm',
  minify: true,
  target: 'es2020',
  platform: 'browser',
  legalComments: 'external',
  logLevel: 'warning',
  define: { 'process.env.NODE_ENV': '"production"' },
  // Emscripten glue references node modules behind runtime checks
  external: ['module', 'fs', 'path', 'url', 'worker_threads', 'crypto'],
});

copyFileSync(join(root, 'node_modules/@jsquash/avif/codec/enc/avif_enc.wasm'), join(out, 'avif_enc.wasm'));
copyFileSync(join(root, 'node_modules/@jsquash/webp/codec/enc/webp_enc.wasm'), join(out, 'webp_enc.wasm'));
copyFileSync(join(root, 'node_modules/fonteditor-core/woff2/woff2.wasm'), join(out, 'woff2.wasm'));
copyFileSync(join(root, 'node_modules/@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm'), join(out, 'mozjpeg_enc.wasm'));
copyFileSync(join(root, 'node_modules/@jsquash/oxipng/codec/pkg/squoosh_oxipng_bg.wasm'), join(out, 'squoosh_oxipng_bg.wasm'));
copyFileSync(join(root, 'node_modules/@jsquash/resize/lib/resize/pkg/squoosh_resize_bg.wasm'), join(out, 'squoosh_resize_bg.wasm'));
// ffmpeg.wasm ships as browser-ready ES modules plus a worker; copy them as they are
mkdirSync(join(out, 'ffmpeg/core'), { recursive: true });
for (const f of ['classes.js', 'const.js', 'errors.js', 'index.js', 'types.js', 'utils.js', 'worker.js']) {
  copyFileSync(join(root, 'node_modules/@ffmpeg/ffmpeg/dist/esm', f), join(out, 'ffmpeg', f));
}
for (const f of ['ffmpeg-core.js', 'ffmpeg-core.wasm']) {
  copyFileSync(join(root, 'node_modules/@ffmpeg/core/dist/esm', f), join(out, 'ffmpeg/core', f));
}
// pdf.js ships as ready-made ES modules (legacy build, for older browsers) plus font data
mkdirSync(join(out, 'pdfjs'), { recursive: true });
for (const f of ['pdf.min.mjs', 'pdf.worker.min.mjs']) {
  copyFileSync(join(root, 'node_modules/pdfjs-dist/legacy/build', f), join(out, 'pdfjs', f));
}
for (const d of ['cmaps', 'standard_fonts']) {
  cpSync(join(root, 'node_modules/pdfjs-dist', d), join(out, 'pdfjs', d), { recursive: true });
}
import('node:fs').then((fs) => fs.writeFileSync(stamp, new Date().toISOString()));
console.log('vendor: built', entries.length, 'modules');
