// Γραμματοσειρές: του Papyros (ενσωματωμένες) και του υπολογιστή (Windows), για νέο κείμενο και ενσωμάτωση στο PDF.
import { isDesktop, kv, Sys } from './platform.js';

export const BUILTIN = [
  { key: 'sans', name: 'Papyros Sans', css: 'PapyrosSans', greek: true },
  { key: 'serif', name: 'Papyros Serif', css: 'PapyrosSerif', greek: true },
  { key: 'mono', name: 'Papyros Mono', css: 'PapyrosMono', greek: true },
];
let sys = null;          // [{ key, name, css, greek, files: { r, b, i, bi } }]
let loading = null;

export function cssFamily(key) {
  const b = BUILTIN.find(f => f.key === key);
  if (b) return b.css;
  if (key && key.startsWith('sys:')) return key.slice(4);
  return 'PapyrosSans';
}
export function fontLabel(key) {
  const b = BUILTIN.find(f => f.key === key);
  return b ? b.name : key?.startsWith('sys:') ? key.slice(4) : 'Papyros Sans';
}
export const isSysFont = key => !!key && key.startsWith('sys:');
export function systemFonts() { return sys || []; }
export function recentFonts() { return kv.getJSON('recentFonts', []); }
export function addRecentFont(key) { kv.setJSON('recentFonts', [key, ...recentFonts().filter(k => k !== key)].slice(0, 6)); }

// ---------- ανάγνωση ονομάτων από τα αρχεία TTF/OTF ----------
const u16 = (b, o) => (b[o] << 8) | b[o + 1];
const u32 = (b, o) => ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3];
async function fontInfo(path) {
  const head = await Sys.readRange(path, 0, 12);
  const tag = String.fromCharCode(...head.slice(0, 4));
  if (!(u32(head, 0) === 0x00010000 || tag === 'OTTO' || tag === 'true')) return null; // .ttc κ.λπ. παραλείπονται
  const n = u16(head, 4);
  const dir = await Sys.readRange(path, 12, n * 16);
  const t = {};
  for (let i = 0; i < n; i++) { const o = i * 16; t[String.fromCharCode(...dir.slice(o, o + 4))] = { off: u32(dir, o + 8), len: u32(dir, o + 12) }; }
  if (!t.name || t.fvar) return null; // μεταβλητές γραμματοσειρές παραλείπονται
  const nb = await Sys.readRange(path, t.name.off, Math.min(t.name.len, 65536));
  const cnt = u16(nb, 2), so = u16(nb, 4);
  const names = {};
  for (let i = 0; i < cnt; i++) {
    const o = 6 + i * 12;
    const plat = u16(nb, o), lang = u16(nb, o + 4), id = u16(nb, o + 6), len = u16(nb, o + 8), off = u16(nb, o + 10);
    if (plat !== 3 || ![1, 2].includes(id)) continue;
    if (names[id] && lang !== 0x409) continue;
    let s = '';
    for (let k = 0; k < len; k += 2) s += String.fromCharCode(u16(nb, so + off + k));
    names[id] = s;
  }
  if (!names[1]) return null;
  let greek = false, bold = /bold/i.test(names[2] || ''), italic = /italic|oblique/i.test(names[2] || '');
  if (t['OS/2'] && t['OS/2'].len >= 86) {
    const os2 = await Sys.readRange(path, t['OS/2'].off, 86);
    const cp1 = u32(os2, 78);
    greek = !!(cp1 & (1 << 3));
    const sel = u16(os2, 62);
    if (sel & 1) italic = true;
    if (sel & 32) bold = true;
  }
  return { family: names[1], style: (bold ? 'b' : '') + (italic ? 'i' : '') || 'r', greek };
}

// Διαβάζει (μία φορά) τις γραμματοσειρές του υπολογιστή· κρατά λίστα στη μνήμη ρυθμίσεων
export function loadSystemFonts(force = false) {
  if (!isDesktop) return Promise.resolve([]);
  if (loading && !force) return loading;
  loading = (async () => {
    const win = (await Sys.env('WINDIR')) || 'C:\\Windows';
    const local = await Sys.env('LOCALAPPDATA');
    const dirs = [win + '\\Fonts', local ? local + '\\Microsoft\\Windows\\Fonts' : null].filter(Boolean);
    const files = [];
    for (const d of dirs) for (const e of await Sys.listDir(d)) {
      if (e.type === 'FILE' && /\.(ttf|otf)$/i.test(e.entry)) files.push(d + '\\' + e.entry);
    }
    const sig = files.length + ':' + files.slice(0, 5).join('|');
    const cached = kv.getJSON('sysFonts', null);
    if (!force && cached && cached.sig === sig) { sys = cached.list; return sys; }
    const fam = new Map();
    for (const f of files) {
      let info = null;
      try { info = await fontInfo(f); } catch { }
      if (!info) continue;
      const k = info.family;
      if (!fam.has(k)) fam.set(k, { key: 'sys:' + k, name: k, css: k, greek: false, files: {} });
      const g = fam.get(k);
      g.greek ||= info.greek;
      if (!g.files[info.style]) g.files[info.style] = f;
    }
    sys = [...fam.values()].filter(g => g.files.r || g.files.b).sort((a, b) => (b.greek - a.greek) || a.name.localeCompare(b.name));
    kv.setJSON('sysFonts', { sig, list: sys });
    return sys;
  })();
  return loading;
}

// Bytes της κατάλληλης παραλλαγής (κανονικά/έντονα/πλάγια) για ενσωμάτωση στο PDF
export async function sysFontFile(key, bold, italic) {
  await loadSystemFonts();
  const f = (sys || []).find(x => x.key === key);
  if (!f) return null;
  const st = (bold ? 'b' : '') + (italic ? 'i' : '') || 'r';
  const order = { r: ['r'], b: ['b', 'r'], i: ['i', 'r'], bi: ['bi', 'b', 'i', 'r'] }[st];
  for (const s of order) if (f.files[s]) return { path: f.files[s], exact: s === st, style: s };
  return null;
}
export async function sysFontBytes(key, bold, italic) {
  const f = await sysFontFile(key, bold, italic);
  if (!f) return null;
  return { bytes: await Sys.readAll(f.path), exact: f.exact };
}
