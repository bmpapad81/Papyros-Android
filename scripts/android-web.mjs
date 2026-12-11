// Χτίσιμο της σελίδας για Android: ίδια «μηχανή» με τα Windows, άλλο επίπεδο πλατφόρμας (platform-android.js)
// και το κέλυφος για κινητό (mobile.js, mobile.css). Αποτέλεσμα στο www-android/, που το Capacitor βάζει στο APK.
// Χρήση: node build.mjs && node scripts/android-web.mjs
import * as esbuild from 'esbuild';
import fs from 'fs';
import path from 'path';

const out = 'www-android';
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
const gradle = fs.readFileSync('android/app/build.gradle', 'utf8');
const apkVersion = (gradle.match(/versionName\s+"([^"]+)"/) || [])[1] || '0.0.0';

if (!fs.existsSync('renderer/pdf.worker.min.mjs')) throw new Error('Τρέξε πρώτα: node build.mjs');
fs.rmSync(out, { recursive: true, force: true });
fs.cpSync('renderer', out, { recursive: true, filter: src => !/[\\/]app\.js$/.test(src) });

// το platform.js αντικαθίσταται από το platform-android.js
const androidPlatform = {
  name: 'android-platform',
  setup(b) {
    b.onResolve({ filter: /^\.\/platform\.js$/ }, args => ({ path: path.resolve(args.resolveDir, 'platform-android.js') }));
  },
};
await esbuild.build({
  entryPoints: ['src/app.js'], bundle: true, format: 'esm', outfile: path.join(out, 'app.js'),
  target: 'chrome120', minify: true, sourcemap: false, legalComments: 'none',
  define: {
    'process.env.NODE_ENV': '"production"', __APP_VERSION__: JSON.stringify(pkg.version), __UPDATE_REPO__: '""', __STORE__: 'false',
    __ANDROID__: 'true', __APK_VERSION__: JSON.stringify(apkVersion),
  },
  logLevel: 'warning',
  loader: { '.txt': 'text' },
  alias: { 'pdf-lib': '@cantoo/pdf-lib' },
  plugins: [androidPlatform],
});
fs.copyFileSync('src/mobile.css', path.join(out, 'mobile.css'));

// index.html: χωρίς Neutralino, προβολή για κινητό, CSP που επιτρέπει τη γέφυρα του Capacitor
let html = fs.readFileSync(path.join(out, 'index.html'), 'utf8');
html = html.replace(/<script src="\/__neutralino_globals\.js"><\/script>\s*/, '');
html = html.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/,
  `<meta http-equiv="Content-Security-Policy" content="default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; font-src 'self' data:; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; worker-src 'self' blob:; connect-src 'self' data: blob:">`);
html = html.replace('<meta charset="utf-8">', '<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no">');
html = html.replace('<link rel="stylesheet" href="styles.css">', '<link rel="stylesheet" href="styles.css">\n<link rel="stylesheet" href="mobile.css">');
fs.writeFileSync(path.join(out, 'index.html'), html);
console.log('android web built', apkVersion);
