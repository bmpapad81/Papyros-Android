// Επίπεδο πλατφόρμας για Android (Capacitor). Αντικαθιστά το platform.js μόνο στο χτίσιμο για Android
// (scripts/android-web.mjs), οπότε η έκδοση για Windows δεν αλλάζει σε τίποτα.
// Εκτός κινητού (δοκιμή σε browser) πέφτει στις λειτουργίες του browser.
import { Capacitor, registerPlugin } from '@capacitor/core';
import { App } from '@capacitor/app';

export const isDesktop = false;
export const isAndroid = true;
export const native = Capacitor.isNativePlatform();
const plugin = registerPlugin('Papyros');
// Όσο ο χρήστης είναι σε άλλη οθόνη που άνοιξε το Papyros (επιλογή αρχείου, σαρωτής, κοινοποίηση,
// εκτύπωση), η εφαρμογή δεν θεωρείται «κλειστή»: η αυτόματη ενημέρωση δεν εγκαθίσταται τότε.
let outside = 0, graceUntil = 0;
const WAITS = new Set(['openDocument', 'createDocument', 'pickFolder', 'scanDocument', 'takePhoto']);
const QUICK = new Set(['share', 'print', 'openUrl']);
export const P = new Proxy(plugin, {
  get(t, k) {
    const v = t[k];
    if (typeof k !== 'string' || typeof v !== 'function') return v;
    if (WAITS.has(k)) return (...a) => { outside++; return Promise.resolve(v.apply(t, a)).finally(() => { outside = Math.max(0, outside - 1); graceUntil = Date.now() + 5000; }); };
    if (QUICK.has(k)) return (...a) => { graceUntil = Date.now() + 10 * 60 * 1000; return v.apply(t, a); };
    return v.bind(t);
  },
});
export const inOtherScreen = () => outside > 0 || Date.now() < graceUntil;

// ---------- Ρυθμίσεις (localStorage του WebView: μένει ανάμεσα στις εκκινήσεις) ----------
const PREFIX = 'papyros.';
const norm = key => key.replace(PREFIX, '').replace(/[^a-zA-Z0-9_-]/g, '_');
export const kv = {
  async init() { },
  get(key, def = null) { try { const v = localStorage.getItem(PREFIX + norm(key)); return v == null ? def : v; } catch { return def; } },
  set(key, value) { try { localStorage.setItem(PREFIX + norm(key), value); } catch { } },
  async setNow(key, value) { kv.set(key, value); },
  getJSON(key, def) { try { const v = kv.get(key); return v == null ? def : JSON.parse(v); } catch { return def; } },
  setJSON(key, v) { kv.set(key, JSON.stringify(v)); },
};

// ---------- Βοηθητικά ----------
export function toBase64(bytes) {
  const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let s = '';
  const CH = 0x8000;
  for (let i = 0; i < u.length; i += CH) s += String.fromCharCode.apply(null, u.subarray(i, i + CH));
  return btoa(s);
}
// τα αρχεία που φέρνει το Android μπαίνουν στην προσωρινή μνήμη και η σελίδα τα διαβάζει απευθείας
export async function readCache(path) {
  const r = await fetch(Capacitor.convertFileSrc(path));
  if (!r.ok) throw new Error('Το αρχείο δεν διαβάστηκε');
  return new Uint8Array(await r.arrayBuffer());
}
const names = new Map();            // uri → όνομα αρχείου
const writable = new Map();         // uri → αν επιτρέπεται εγγραφή στο ίδιο αρχείο
export function rememberFile(f) { names.set(f.uri, f.name); writable.set(f.uri, !!f.writable); }
export function canWrite(uri) { return writable.get(uri) === true; }
const MIME = { dxf: 'image/vnd.dxf', pdf: 'application/pdf', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', webp: 'image/webp', txt: 'text/plain',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation', zip: 'application/zip' };
export const mimeOf = name => MIME[(name.split('.').pop() || '').toLowerCase()] || 'application/octet-stream';
function ensureExt(name, filters) {
  const exts = (filters && filters[0] && filters[0].extensions) || [];
  if (!exts.length || exts.includes('*')) return name;
  return exts.some(e => name.toLowerCase().endsWith('.' + e)) ? name : name + '.' + exts[0];
}
function typeOf(filters) {
  const ex = (filters || []).flatMap(f => f.extensions || []);
  const pdf = ex.includes('pdf'), img = ex.some(e => ['png', 'jpg', 'jpeg', 'webp'].includes(e)), off = ex.some(e => ['docx', 'xlsx', 'pptx'].includes(e));
  const dxf = ex.includes('dxf');
  if (dxf && !pdf && !img && !off) return 'dxf';
  return off && !pdf && !img ? 'office' : (pdf && (img || off || dxf)) ? 'any' : img ? 'images' : 'pdf';
}

// browser (δοκιμή εκτός κινητού)
const web = {
  open(opts = {}) {
    return new Promise(resolve => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.multiple = !!opts.multi;
      inp.accept = (opts.filters || []).flatMap(f => f.extensions.map(e => '.' + e)).join(',');
      inp.onchange = async () => resolve(await Promise.all([...inp.files].map(async f => ({ name: f.name, path: null, data: new Uint8Array(await f.arrayBuffer()) }))));
      inp.click();
    });
  },
  async write(name, bytes) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes]));
    a.download = String(name).split(/[\\/]/).pop();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  },
};

// ---------- Αρχεία ----------
// Η «διαδρομή» ενός αρχείου είναι η διεύθυνση content:// του Android. Τα αρχεία μέσα σε φάκελο
// (π.χ. εξαγωγή εικόνων) γράφονται ως «φάκελος::όνομα».
export const IO = {
  async open(opts = {}) {
    if (!native) return web.open(opts);
    const { files } = await P.openDocument({ multiple: !!opts.multi, type: typeOf(opts.filters), initial: opts.initial || '' });
    const out = [];
    for (const f of files || []) {
      rememberFile(f);
      out.push({ name: f.name, path: f.uri, data: await readCache(f.path) });
    }
    return out;
  },
  async readPath(uri) {
    if (!native || !uri) return null;
    const f = await P.readUri({ uri });
    names.set(uri, f.name);
    return { name: f.name, path: uri, data: await readCache(f.path) };
  },
  async saveAs(defaultName, filters) {
    const name = ensureExt(String(defaultName || 'έγγραφο.pdf').split(/[\\/]/).pop(), filters);
    if (!native) return name;
    const r = await P.createDocument({ name, mime: mimeOf(name) });
    if (!r || !r.uri) return null;
    names.set(r.uri, r.name || name); writable.set(r.uri, true);
    return r.uri;
  },
  async write(path, bytes) {
    if (!native) return web.write(path, bytes);
    const data = toBase64(bytes);
    const i = String(path).indexOf('::');
    if (i > 0) { const tree = path.slice(0, i), name = path.slice(i + 2); await P.writeInFolder({ tree, name, mime: mimeOf(name), data }); return true; }
    await P.writeUri({ uri: path, data });
    writable.set(path, true);
    return true;
  },
  async chooseFolder() {
    if (!native) return '';
    const r = await P.pickFolder();
    return r && r.uri ? r.uri : null;
  },
  join(dir, name) { return native && dir ? dir + '::' + name : name; },
  nameOf(path) { return names.get(path) || String(path).split(/[\\/]/).pop(); },
  canWrite(path) { return canWrite(path); },
};

// κοινοποίηση: τα αρχεία γράφονται προσωρινά και ανοίγει η λίστα εφαρμογών του Android
// extra: { email, subject, text, emailOnly } για αποστολή με email (ανοίγει η εφαρμογή email με όλα έτοιμα)
export async function shareFiles(files, title = 'Κοινοποίηση', extra = {}) {
  if (!native) { for (const f of files) await web.write(f.name, f.bytes); return; }
  const paths = [];
  for (const f of files) paths.push((await P.writeCache({ name: f.name, data: toBase64(f.bytes) })).path);
  const mime = files.every(f => mimeOf(f.name) === mimeOf(files[0].name)) ? mimeOf(files[0].name) : '*/*';
  await P.share({ paths, mime, title, ...extra });
}
// χρώματα από την ταπετσαρία (Android 12 και νεότερα): { light, dark } ή null
export async function dynamicColors() {
  if (!native) return { light: '#6750A4', dark: '#D0BCFF', demo: true };
  try { const r = await P.dynamicColors(); return r && r.light ? r : null; } catch { return null; }
}
export async function printPdf(bytes, name) {
  if (!native) { const u = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' })); window.open(u); return; }
  const { path } = await P.writeCache({ name, data: toBase64(bytes) });
  await P.print({ path, name });
}
export function keepAwake(on) { if (native) P.keepAwake({ on: !!on }).catch(() => { }); }

// ---------- Εισερχόμενα αρχεία (κάρτα «Νέο αρχείο» στην αρχική) ----------
function addInbox(f) {
  const list = kv.getJSON('mInbox', []).filter(x => x.path !== f.path);
  list.unshift({ name: f.name, path: f.path, size: f.size || 0, from: f.from || '', t: Date.now() });
  kv.setJSON('mInbox', list.slice(0, 10));
  window.dispatchEvent(new Event('papyros-inbox'));
}
export async function readInbox(item) { return { name: item.name, path: null, data: await readCache(item.path) }; }

// ---------- Παράθυρο / εφαρμογή ----------
export const Win = {
  async init({ onFiles }) {
    if (!native) return;
    installSpeech();
    const take = async () => {
      try {
        const { files } = await P.takePendingFiles();
        if (!files || !files.length) return;
        const out = [];
        for (const f of files) {
          rememberFile(f);
          // «Κοινοποίηση προς Papyros»: δεν ανοίγει αμέσως· μπαίνει ως κάρτα «Νέο αρχείο» στην αρχική
          if (f.via === 'share') { addInbox(f); continue; }
          out.push({ name: f.name, path: null, data: await readCache(f.path) });
        }
        if (out.length) onFiles(out);
      } catch (e) { console.warn(e); }
    };
    P.addListener('filesOpened', () => take());
    await take();
  },
  setTitle() { },
  exit() { if (native) App.exitApp(); else window.close(); },
  async newWindow() { },
  async fullscreen() { },
  async isFullscreen() { return false; },
  openUrl(u) { if (native) P.openUrl({ url: u }).catch(() => window.open(u, '_blank')); else window.open(u, '_blank'); },
};
export function onBackButton(fn) { if (native) App.addListener('backButton', fn); }
export function moveToBack() { if (native) P.moveToBack().catch(() => { }); }

export const Sys = {
  async env() { return ''; },
  async listDir() { return []; },
  async readRange() { return new Uint8Array(); },
  async readAll() { return new Uint8Array(); },
  async clipText(t) { try { await navigator.clipboard.writeText(t); return true; } catch { return false; } },
};

// ---------- Ανάγνωση φωναχτά ----------
// Το WebView του Android δεν έχει speechSynthesis: το φτιάχνουμε πάνω στη μηχανή ομιλίας του κινητού,
// ώστε η υπάρχουσα «Ανάγνωση φωναχτά» να δουλεύει χωρίς αλλαγές.
function installSpeech() {
  if (window.speechSynthesis && window.SpeechSynthesisUtterance) return;
  class Utterance {
    constructor(text) { this.text = text; this.lang = 'el-GR'; this.rate = 1; this.voice = null; this.onend = null; this.onerror = null; }
  }
  const voices = [{ name: 'Ελληνικά', lang: 'el-GR' }, { name: 'English', lang: 'en-US' }];
  window.SpeechSynthesisUtterance = Utterance;
  window.speechSynthesis = {
    speaking: false,
    getVoices: () => voices,
    onvoiceschanged: null,
    speak(u) {
      this.speaking = true;
      P.speak({ text: u.text, lang: (u.voice && u.voice.lang) || u.lang || 'el-GR', rate: u.rate || 1 })
        .then(r => { this.speaking = false; (r && r.ok === false ? u.onerror : u.onend)?.({}); })
        .catch(e => { this.speaking = false; u.onerror?.(e); });
    },
    cancel() { this.speaking = false; P.stopSpeaking().catch(() => { }); },
    pause() { }, resume() { },
  };
}
