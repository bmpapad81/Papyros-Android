import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const out = 'renderer';
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
// Αποθετήριο ενημερώσεων: στο GitHub Actions μπαίνει αυτόματα (GITHUB_REPOSITORY), αλλιώς από PAPYROS_REPO
const repo = process.env.PAPYROS_REPO || process.env.GITHUB_REPOSITORY || '';
await esbuild.build({
  entryPoints: ['src/app.js'], bundle: true, format: 'esm', outfile: path.join(out, 'app.js'),
  target: 'chrome120', minify: true, sourcemap: false, legalComments: 'none',
  define: { 'process.env.NODE_ENV': '"production"', __APP_VERSION__: JSON.stringify(pkg.version), __UPDATE_REPO__: JSON.stringify(repo), __STORE__: JSON.stringify(process.env.PAPYROS_STORE === '1'), __ANDROID__: 'false' },
  logLevel: 'warning',
  loader: { '.txt': 'text' },
  alias: { 'pdf-lib': '@cantoo/pdf-lib' },
});
const pdfjs = 'node_modules/pdfjs-dist';
fs.copyFileSync(path.join(pdfjs, 'build/pdf.worker.min.mjs'), path.join(out, 'pdf.worker.min.mjs'));
for (const d of ['cmaps', 'standard_fonts']) fs.cpSync(path.join(pdfjs, d), path.join(out, d), { recursive: true });
fs.mkdirSync(path.join(out, 'ocr'), { recursive: true });
fs.copyFileSync('node_modules/tesseract.js/dist/worker.min.js', path.join(out, 'ocr/worker.min.js'));
fs.copyFileSync('node_modules/tesseract.js-core/tesseract-core-simd-lstm.wasm.js', path.join(out, 'ocr/tesseract-core-simd-lstm.wasm.js'));
fs.copyFileSync('node_modules/@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz', path.join(out, 'ocr/eng.traineddata.gz'));
fs.copyFileSync('node_modules/@tesseract.js-data/ell/4.0.0_best_int/ell.traineddata.gz', path.join(out, 'ocr/ell.traineddata.gz'));
fs.mkdirSync(path.join(out, 'pdfium'), { recursive: true });
fs.copyFileSync('node_modules/@embedpdf/pdfium/dist/pdfium.wasm', path.join(out, 'pdfium/pdfium.wasm'));
fs.mkdirSync(path.join(out, 'hb'), { recursive: true });
fs.copyFileSync('node_modules/harfbuzzjs/dist/harfbuzz-subset.wasm', path.join(out, 'hb/hb-subset.wasm'));
console.log('renderer built');
