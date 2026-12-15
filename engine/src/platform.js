// Επίπεδο πλατφόρμας: εφαρμογή επιφάνειας εργασίας (Neutralino / WebView2) ή browser.
import * as N from '@neutralinojs/lib';

export const isDesktop = typeof window.NL_PORT !== 'undefined' || typeof window.NL_TOKEN !== 'undefined';

// ---------- Μόνιμη αποθήκευση ρυθμίσεων (σύγχρονη διεπαφή, ασύγχρονη εγγραφή) ----------
const mem = new Map();
const PREFIX = 'papyros.';
export const kv = {
  async init() {
    if (!isDesktop) return;
    try {
      const keys = await N.storage.getKeys();
      for (const k of keys) { try { mem.set(k, await N.storage.getData(k)); } catch { } }
    } catch { }
  },
  get(key, def = null) {
    const k = key.replace(PREFIX, '').replace(/[^a-zA-Z0-9_-]/g, '_');
    if (isDesktop) return mem.has(k) ? mem.get(k) : def;
    try { const v = localStorage.getItem(PREFIX + k); return v == null ? def : v; } catch { return def; }
  },
  set(key, value) {
    const k = key.replace(PREFIX, '').replace(/[^a-zA-Z0-9_-]/g, '_');
    if (isDesktop) { mem.set(k, value); N.storage.setData(k, value).catch(() => { }); return; }
    try { localStorage.setItem(PREFIX + k, value); } catch { }
  },
  // αποθήκευση που περιμένει να γραφτεί στον δίσκο (π.χ. πριν κλείσει το πρόγραμμα για ενημέρωση)
  async setNow(key, value) {
    const k = key.replace(PREFIX, '').replace(/[^a-zA-Z0-9_-]/g, '_');
    if (isDesktop) { mem.set(k, value); try { await N.storage.setData(k, value); } catch { } return; }
    kv.set(key, value);
  },
  getJSON(key, def) { try { const v = kv.get(key); return v == null ? def : JSON.parse(v); } catch { return def; } },
  setJSON(key, v) { kv.set(key, JSON.stringify(v)); },
};

function ensureExt(path, filters) {
  const exts = (filters && filters[0] && filters[0].extensions) || [];
  if (!exts.length || exts.includes('*')) return path;
  const low = path.toLowerCase();
  return exts.some(e => low.endsWith('.' + e)) ? path : path + '.' + exts[0];
}
const baseOf = p => p.split(/[\\/]/).pop();

export const IO = isDesktop ? {
  async open(opts = {}) {
    const paths = await N.os.showOpenDialog(opts.title || 'Άνοιγμα', { multiSelections: !!opts.multi, filters: opts.filters });
    if (!paths || !paths.length) return [];
    const out = [];
    for (const p of paths) out.push(await IO.readPath(p));
    return out;
  },
  async readPath(p) {
    const buf = await N.filesystem.readBinaryFile(p);
    return { name: baseOf(p), path: p, data: new Uint8Array(buf) };
  },
  async saveAs(defaultName, filters) {
    const p = await N.os.showSaveDialog('Αποθήκευση', { defaultPath: defaultName, filters });
    return p ? ensureExt(p, filters) : null;
  },
  async write(path, bytes) {
    const u = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
    await N.filesystem.writeBinaryFile(path, u.buffer.slice(u.byteOffset, u.byteOffset + u.byteLength));
    return true;
  },
  async chooseFolder() { const p = await N.os.showFolderDialog('Επιλογή φακέλου'); return p || null; },
  join(dir, name) { return dir.replace(/[\\/]+$/, '') + (dir.includes('\\') ? '\\' : '/') + name; },
} : {
  open(opts = {}) {
    return new Promise(resolve => {
      const inp = document.createElement('input');
      inp.type = 'file'; inp.multiple = !!opts.multi;
      inp.accept = (opts.filters || []).flatMap(f => f.extensions.map(e => '.' + e)).join(',');
      inp.onchange = async () => resolve(await Promise.all([...inp.files].map(async f => ({ name: f.name, path: null, data: new Uint8Array(await f.arrayBuffer()) }))));
      inp.click();
    });
  },
  async readPath() { return null; },
  async saveAs(defaultName) { return defaultName; },
  async write(name, bytes) {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([bytes]));
    a.download = name.split(/[\\/]/).pop();
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    return true;
  },
  async chooseFolder() { return ''; },
  join(dir, name) { return name; },
};

export const Win = {
  async init({ onClose, onFiles }) {
    if (!isDesktop) return;
    N.init();
    await kv.init();
    N.events.on('windowClose', () => onClose());
    // αρχεία από τη γραμμή εντολών (διπλό κλικ σε PDF)
    const args = (window.NL_ARGS || []).slice(1).filter(a => !a.startsWith('--') && /\.(pdf|png|jpe?g|webp|bmp|gif)$/i.test(a));
    if (args.length) {
      const files = [];
      for (const a of args) { try { files.push(await IO.readPath(a)); } catch { } }
      if (files.length) onFiles(files);
    }
  },
  setTitle(t) { if (isDesktop) N.window.setTitle(t).catch(() => { }); },
  exit() { if (isDesktop) N.app.exit(); else window.close(); },
  async newWindow() {
    if (!isDesktop) return window.open(location.href);
    try { await N.os.spawnProcess(`"${exePath()}"`); } catch (e) { console.warn(e); }
  },
  async fullscreen(on) {
    if (isDesktop) { try { on ? await N.window.setFullScreen() : await N.window.exitFullScreen(); return; } catch { } }
    try { on ? await document.documentElement.requestFullscreen() : await document.exitFullscreen(); } catch { }
  },
  async isFullscreen() {
    if (isDesktop) { try { return await N.window.isFullScreen(); } catch { } }
    return !!document.fullscreenElement;
  },
  openUrl(u) { if (isDesktop) N.os.open(u); else window.open(u, '_blank'); },
};
function exePath() { return (window.NL_ARGS || [])[0] || ''; }

// ---------- Χαμηλού επιπέδου πρόσβαση (γραμματοσειρές, πρόχειρο) ----------
export const Sys = {
  async env(k) { if (!isDesktop) return ''; try { return await N.os.getEnv(k); } catch { return ''; } },
  async listDir(dir) { if (!isDesktop) return []; try { return await N.filesystem.readDirectory(dir); } catch { return []; } },
  async readRange(path, pos, size) { return new Uint8Array(await N.filesystem.readBinaryFile(path, { pos, size })); },
  async readAll(path) { return new Uint8Array(await N.filesystem.readBinaryFile(path)); },
  async clipText(t) { if (isDesktop) { try { await N.clipboard.writeText(t); return true; } catch { } } try { await navigator.clipboard.writeText(t); return true; } catch { return false; } },
};
