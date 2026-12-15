// Βάζει τα αρχεία του Android πάνω στη μηχανή του Papyros για Android (φάκελος engine/), ώστε να χτιστεί το APK.
// Η μηχανή του Android είναι δική του, ξεχωριστή από των Windows (bmpapad81/papyros).
// Χρήση: node scripts/assemble.mjs <φάκελος της μηχανής>   (στο GitHub Actions: engine)
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const engine = path.resolve(process.argv[2] || 'engine');
if (!fs.existsSync(path.join(engine, 'src', 'app.js'))) throw new Error(`Δεν βρέθηκε η μηχανή του Papyros στο ${engine}`);

const copy = (from, to) => {
  const src = path.join(root, from), dst = path.join(engine, to);
  fs.rmSync(dst, { recursive: true, force: true });
  fs.mkdirSync(path.dirname(dst), { recursive: true });
  fs.cpSync(src, dst, { recursive: true });
};
for (const f of ['mobile.js', 'mobile-scan.js', 'mobile-update.js', 'mobile-flow.js', 'mobile.css', 'platform-android.js']) copy(`src/${f}`, `src/${f}`);
copy('scripts/android-web.mjs', 'scripts/android-web.mjs');
copy('capacitor.config.json', 'capacitor.config.json');
copy('android', 'android');

// Capacitor: σταθερές εκδόσεις από το package.json αυτού του αποθετηρίου
const caps = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).capacitor;
const list = Object.entries(caps).map(([n, v]) => `${n}@${v}`).join(' ');
execSync(`npm install --no-save --no-audit --no-fund ${list}`, { cwd: engine, stdio: 'inherit' });
console.log('android assembled on', engine);
