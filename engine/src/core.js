import { cssFamily } from './fonts.js';
// Κεντρική κατάσταση εφαρμογής, πηγές PDF, ιστορικό αναιρέσεων, γεωμετρία.
import * as pdfjsLib from 'pdfjs-dist/build/pdf.mjs';
import { PDFDocument, PageSizes } from 'pdf-lib';

pdfjsLib.GlobalWorkerOptions.workerSrc = './pdf.worker.min.mjs';
export { pdfjsLib };


let _id = 1;
export const uid = (p = 'i') => p + (_id++).toString(36) + Math.random().toString(36).slice(2, 6);

export const S = {
  sources: [],          // {id, name, bytes, pdf, proxies[], encrypted, libOk}
  pages: [],            // {id, src, idx, rot, anns:[]}
  formValues: {},
  filePath: null,
  fileName: null,
  dirty: false,
  zoom: 1,
  fit: 'width',         // 'width' | 'page' | null
  tool: 'select',
  sel: null,            // {pageId, annId}
  selPages: new Set(),
  current: 0,           // τρέχουσα σελίδα (index)
  history: [],
  future: [],
  clipboard: null,
  marks: { pageNumbers: null, header: null, watermark: null, bates: null },
  meta: null,           // {title, author, subject, keywords}
  security: null,       // {userPassword, ownerPassword, permissions}
  sanitize: false,
  spread: false,
  props: {
    color: '#e53935', width: 2, size: 14, bold: false, italic: false, font: 'sans', fill: null, opacity: 1,
    textColor: '#111111', hlColor: '#ffeb3b', noteColor: '#fff59d',
  },
  listeners: new Set(),
};

// ---------- Καρτέλες: κάθε καρτέλα κρατά τη δική της κατάσταση εγγράφου ----------
export const DOC_KEYS = ['sources', 'pages', 'formValues', 'filePath', 'fileName', 'dirty', 'zoom', 'fit', 'sel', 'selPages', 'current',
  'history', 'future', 'marks', 'meta', 'security', 'sanitize', 'search', 'outline', 'attachments', 'background', 'scroll'];
export function freshDocState() {
  return {
    sources: [], pages: [], formValues: {}, filePath: null, fileName: null, dirty: false, zoom: 1, fit: 'width', sel: null,
    selPages: new Set(), current: 0, history: [], future: [], marks: { pageNumbers: null, header: null, watermark: null, bates: null, background: null },
    meta: null, security: null, sanitize: false, search: null, outline: null, attachments: null, background: null, scroll: 0,
  };
}
export const tabs = [];       // {id, doc} — η ενεργή καρτέλα έχει την κατάστασή της στο S
export const tabState = { active: null };
export function stashActive() {
  const t = tabs.find(t => t.id === tabState.active);
  if (t) t.doc = Object.fromEntries(DOC_KEYS.map(k => [k, S[k]]));
}
export function activateTab(id) {
  const t = tabs.find(t => t.id === id);
  if (!t) return;
  Object.assign(S, t.doc || freshDocState());
  tabState.active = id;
}

export function emit(what) { for (const fn of S.listeners) fn(what); }
export function on(fn) { S.listeners.add(fn); }

export function setDirty(v = true) {
  S.dirty = v;
  emit('dirty');
}

// ---------- Ιστορικό ----------
export function snapshot() {
  return JSON.stringify({ pages: S.pages, formValues: S.formValues, marks: S.marks, meta: S.meta, outline: S.outline, attachments: S.attachments });
}
export function pushHistory(snap) {
  S.history.push(snap || snapshot());
  if (S.history.length > 150) S.history.shift();
  S.future = [];
  setDirty(true);
}
function restore(snap) {
  const o = JSON.parse(snap);
  S.pages = o.pages;
  S.formValues = o.formValues || {};
  if (o.marks) S.marks = o.marks;
  S.meta = o.meta || null;
  S.outline = o.outline ?? null;
  S.attachments = o.attachments ?? null;
  S.sel = null;
  S.selPages = new Set([...S.selPages].filter(id => S.pages.some(p => p.id === id)));
}
export function undo() {
  if (!S.history.length) return false;
  S.future.push(snapshot());
  restore(S.history.pop());
  setDirty(true);
  emit('pages');
  return true;
}
export function redo() {
  if (!S.future.length) return false;
  S.history.push(snapshot());
  restore(S.future.pop());
  setDirty(true);
  emit('pages');
  return true;
}

// ---------- Πηγές ----------
export async function loadSource(bytes, name, askPassword) {
  bytes = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const task = pdfjsLib.getDocument({
    data: bytes.slice(),
    isEvalSupported: false,
    cMapUrl: './cmaps/',
    cMapPacked: true,
    standardFontDataUrl: './standard_fonts/',
    wasmUrl: './wasm/',
  });
  let password, cancelled = false;
  task.onPassword = async (update, reason) => {
    const pw = askPassword ? await askPassword(name, reason === pdfjsLib.PasswordResponses.INCORRECT_PASSWORD) : null;
    if (pw == null) { cancelled = true; task.destroy(); return; }
    password = pw;
    update(pw);
  };
  const pdf = await task.promise.catch(e => {
    if (cancelled) { const c = new Error('Ακυρώθηκε'); c.cancelled = true; throw c; }
    throw e;
  });
  const proxies = [];
  for (let i = 1; i <= pdf.numPages; i++) proxies.push(await pdf.getPage(i));
  let libOk = true, encrypted = false;
  try { await PDFDocument.load(bytes, { updateMetadata: false }); }
  catch (e) {
    encrypted = true;
    try { await PDFDocument.load(bytes, { updateMetadata: false, password: password ?? '' }); }
    catch (e2) { console.warn('pdf-lib', e2); libOk = false; }
  }
  const src = { id: S.sources.length, key: uid('s'), name, bytes, pdf, proxies, encrypted, libOk, password: password ?? (encrypted ? '' : undefined) };
  S.sources.push(src);
  return src;
}

export function pagesFromSource(src) {
  return src.proxies.map((_, i) => ({ id: uid('p'), src: src.id, idx: i, rot: 0, anns: [] }));
}

export function proxyOf(page) { return S.sources[page.src].proxies[page.idx]; }
export function totalRot(page) { return ((proxyOf(page).rotate + page.rot) % 360 + 360) % 360; }
export function viewportOf(page, scale, rotation = totalRot(page)) {
  const proxy = proxyOf(page);
  const vp = proxy.getViewport({ scale, rotation });
  if (!page.crop) return vp;
  const c = page.crop;
  return new vp.constructor({ viewBox: [c.x1, c.y1, c.x2, c.y2], userUnit: proxy.userUnit || 1, scale, rotation, offsetX: 0, offsetY: 0 });
}
export function loadLib(src, bytes) {
  // bytes: εκδοχή του αρχείου που άλλαξε ήδη η μηχανή PDFium (χωρίς κρυπτογράφηση)
  if (bytes) return PDFDocument.load(bytes, { updateMetadata: false });
  return PDFDocument.load(src.bytes, { updateMetadata: false, password: src.password });
}

export async function makeBlankPdf(w = PageSizes.A4[0], h = PageSizes.A4[1], count = 1) {
  const d = await PDFDocument.create();
  for (let i = 0; i < count; i++) d.addPage([w, h]);
  return await d.save();
}

export async function imagesToPdf(files) {
  const d = await PDFDocument.create();
  for (const f of files) {
    let bytes = f.data;
    let type = (f.name.split('.').pop() || '').toLowerCase();
    if (!['jpg', 'jpeg', 'png'].includes(type)) {
      // Μετατροπή άλλων μορφών (webp, bmp, gif) σε PNG μέσω canvas
      const bmp = await createImageBitmap(new Blob([bytes]));
      const c = document.createElement('canvas');
      c.width = bmp.width; c.height = bmp.height;
      c.getContext('2d').drawImage(bmp, 0, 0);
      const blob = await new Promise(r => c.toBlob(r, 'image/png'));
      bytes = new Uint8Array(await blob.arrayBuffer());
      type = 'png';
    }
    const img = type === 'png' ? await d.embedPng(bytes) : await d.embedJpg(bytes);
    // 96 dpi → σημεία, με όριο ώστε να χωρά περίπου σε A4
    let w = img.width * 0.75, h = img.height * 0.75;
    const max = 842;
    const k = Math.min(1, max / Math.max(w, h));
    w *= k; h *= k;
    const p = d.addPage([w, h]);
    p.drawImage(img, { x: 0, y: 0, width: w, height: h });
  }
  return await d.save();
}

// ---------- Γεωμετρία ----------
// Για κάθε περιστροφή σελίδας: R = «δεξιά» και D = «κάτω» όπως τα βλέπει ο χρήστης, σε συντεταγμένες PDF.
export const DIRS = {
  0: { R: [1, 0], D: [0, -1] },
  90: { R: [0, 1], D: [1, 0] },
  180: { R: [-1, 0], D: [0, 1] },
  270: { R: [0, -1], D: [-1, 0] },
};
export const BOX_TYPES = new Set(['text', 'whiteout', 'rect', 'ellipse', 'highlight', 'underline', 'strike', 'image', 'stamp', 'redact', 'imgcover', 'link', 'field']);

// Ετικέτα μέτρησης (απόσταση) για γραμμή μέτρησης
const fmtLen = mm => mm >= 1000 ? (mm / 1000).toFixed(2).replace('.', ',') + ' m' : mm >= 100 ? (mm / 10).toFixed(1).replace('.', ',') + ' cm' : mm.toFixed(1).replace('.', ',') + ' mm';
const fmtArea = mm2 => mm2 >= 1e6 ? (mm2 / 1e6).toFixed(3).replace('.', ',') + ' m²' : mm2 >= 100 ? (mm2 / 100).toFixed(1).replace('.', ',') + ' cm²' : mm2.toFixed(1).replace('.', ',') + ' mm²';
export function measureValue(a) {
  const k = 25.4 / 72 * (a.scale || 1);
  const P = a.points;
  if (a.type === 'area') {
    let s = 0;
    for (let i = 0; i < P.length; i++) { const p = P[i], q = P[(i + 1) % P.length]; s += p[0] * q[1] - q[0] * p[1]; }
    return fmtArea(Math.abs(s) / 2 * k * k);
  }
  let L = 0;
  for (let i = 1; i < P.length; i++) L += Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1]);
  return fmtLen(L * k);
}
export function measureLabel(a) {
  const P = a.points;
  const txt = measureValue(a);
  const t = { id: a.id + '-l', type: 'text', text: txt, size: 9, color: a.color, bold: true, bg: '#ffffff', rot: a.rot || 0, x: 0, y: 0 };
  fitTextBox(t);
  const { R, D } = DIRS[t.rot];
  let mx, my;
  if (a.type === 'measure') { mx = (P[0][0] + P[1][0]) / 2; my = (P[0][1] + P[1][1]) / 2; }
  else { mx = P.reduce((s, p) => s + p[0], 0) / P.length; my = P.reduce((s, p) => s + p[1], 0) / P.length; }
  t.x = mx - (t.w / 2) * R[0] - (t.h / 2) * D[0];
  t.y = my - (t.w / 2) * R[1] - (t.h / 2) * D[1];
  return t;
}

export function annFrame(a) { return DIRS[a.rot || 0]; }
// τοπικές (x δεξιά, y κάτω) → χώρος PDF
export function localToUser(a, lx, ly) {
  const { R, D } = annFrame(a);
  return [a.x + lx * R[0] + ly * D[0], a.y + lx * R[1] + ly * D[1]];
}
export function userToLocal(a, ux, uy) {
  const { R, D } = annFrame(a);
  const dx = ux - a.x, dy = uy - a.y;
  return [dx * R[0] + dy * R[1], dx * D[0] + dy * D[1]];
}
// Δημιουργεί πλαίσιο από δύο σημεία χώρου PDF με προσανατολισμό rot
export function boxFromPoints(rot, p1, p2) {
  const { R, D } = DIRS[rot];
  const l1 = [p1[0] * R[0] + p1[1] * R[1], p1[0] * D[0] + p1[1] * D[1]];
  const l2 = [p2[0] * R[0] + p2[1] * R[1], p2[0] * D[0] + p2[1] * D[1]];
  const mx = Math.min(l1[0], l2[0]), my = Math.min(l1[1], l2[1]);
  return {
    x: mx * R[0] + my * D[0], y: mx * R[1] + my * D[1],
    w: Math.abs(l1[0] - l2[0]), h: Math.abs(l1[1] - l2[1]), rot,
  };
}
export function annBBox(a) {
  if (BOX_TYPES.has(a.type)) {
    const pts = [[0, 0], [a.w, 0], [0, a.h], [a.w, a.h]].map(([x, y]) => localToUser(a, x, y));
    return bboxOf(pts);
  }
  const b = bboxOf(a.points);
  const pad = (a.width || 1) / 2 + (a.type === 'arrow' ? (a.width || 1) * 3 : 0);
  return { x1: b.x1 - pad, y1: b.y1 - pad, x2: b.x2 + pad, y2: b.y2 + pad };
}
function bboxOf(pts) {
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const [x, y] of pts) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
  return { x1, y1, x2, y2 };
}
export function distToSeg(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const l2 = dx * dx + dy * dy;
  let t = l2 ? ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
}

// Μετρικές κειμένου (ίδιες στην οθόνη και στην αποθήκευση)
export const TEXT = { pad: 2, asc: 0.93, desc: 0.27, lh: 1.25 };
let _mctx;
export const FONT_FAMILY = { sans: 'PapyrosSans', serif: 'PapyrosSerif', mono: 'PapyrosMono' };
export function fontFile(font = 'sans', bold, italic) {
  if (font === 'mono') return `mono-${bold ? 'b' : 'r'}.ttf`;
  return `${font}-${bold && italic ? 'bi' : bold ? 'b' : italic ? 'i' : 'r'}.ttf`;
}
const _fontWait = new Set();
export function measureText(str, size, bold, font = 'sans', italic = false) {
  _mctx = _mctx || document.createElement('canvas').getContext('2d');
  const f = `${italic ? 'italic ' : ''}${bold ? 'bold ' : ''}${size}px "${cssFamily(font)}"`;
  _mctx.font = f;
  // η γραμματοσειρά μπορεί να μην έχει φορτωθεί ακόμη: φόρτωσέ τη και ξαναμέτρησε μόλις είναι έτοιμη
  try {
    if (document.fonts && !document.fonts.check(f, str || 'A')) {
      const key = f.replace(/[\d.]+px /, '');
      if (!_fontWait.has(key)) { _fontWait.add(key); document.fonts.load(f, str || 'A').then(() => emit('font-loaded')).catch(() => { }); }
    }
  } catch { }
  return _mctx.measureText(str).width;
}
export function fitTextBox(a) {
  const lines = (a.text || '').split('\n');
  const w = Math.max(10, ...lines.map(l => measureText(l, a.size, a.bold, a.font, a.italic)));
  a.w = w + TEXT.pad * 2 + (a.bg ? 6 : 0);
  a.h = TEXT.pad * 2 + a.size * (TEXT.asc + TEXT.desc) + (lines.length - 1) * a.size * TEXT.lh + (a.bg ? 6 : 0);
}

export function hexToRgb01(hex) {
  const h = hex.replace('#', '');
  const n = parseInt(h.length === 3 ? h.split('').map(c => c + c).join('') : h, 16);
  return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255];
}
export function rgbToHex(r, g, b) {
  return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

export function fmtBytes(n) {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return (n / 1024).toFixed(0) + ' KB';
  return (n / 1024 / 1024).toFixed(2) + ' MB';
}

export function escapeXml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

// Κανονικοποίηση για αναζήτηση: πεζά, χωρίς τόνους
export function normalizeSearch(s) {
  return s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/ς/g, 'σ');
}

// ---------- Κείμενο σελίδων (cache) ----------
const textCache = new Map();
async function baseTextItems(page) {
  const key = S.sources[page.src].key + ':' + page.idx;
  if (textCache.has(key)) return textCache.get(key);
  const proxy = proxyOf(page);
  const tc = await proxy.getTextContent();
  const items = [];
  for (const it of tc.items) {
    if (!it.str) continue;
    const t = it.transform;
    const size = Math.hypot(t[2], t[3]) || Math.hypot(t[0], t[1]);
    const len = Math.hypot(t[0], t[1]) || 1;
    const dir = [t[0] / len, t[1] / len];
    items.push({ str: it.str, x: t[4], y: t[5], w: it.width, size, dir, fontName: it.fontName, hasEOL: it.hasEOL, style: tc.styles[it.fontName] });
  }
  textCache.set(key, items);
  return items;
}
export async function getTextItems(page) {
  const base = await baseTextItems(page);
  if (!page.ocr || !page.ocr.length) return base;
  return base.concat(page.ocr.map(w => ({ str: w.t, x: w.x1, y: w.base, w: w.x2 - w.x1, size: Math.max(4, (w.y2 - w.y1) * 0.95), dir: [1, 0], ocr: true })));
}
export function rotFromDir(dir) {
  const a = Math.round(Math.atan2(dir[1], dir[0]) / (Math.PI / 2));
  return ({ 0: 0, 1: 90, 2: 180, '-2': 180, '-1': 270 })[a] ?? 0;
}
// Τετράπλευρο (σε χώρο PDF) για τμήμα κειμένου [from,to) ενός στοιχείου
export function itemQuad(it, from = 0, to = it.str.length) {
  const n = it.str.length || 1;
  const rot = rotFromDir(it.dir);
  const { R, D } = DIRS[rot];
  const x0 = it.w * from / n, x1 = it.w * to / n;
  const top = -it.size * 0.95, bot = it.size * 0.28;
  // P = αρχή γραμμής βάσης + x0*R + top*D
  return {
    x: it.x + x0 * R[0] + top * D[0], y: it.y + x0 * R[1] + top * D[1],
    w: Math.max(1, x1 - x0), h: bot - top, rot,
  };
}

// Γράμμα συντόμευσης ανεξάρτητο από τη γλώσσα του πληκτρολογίου (π.χ. Ctrl+Z με ελληνικά δίνει «ζ»)
export function keyOf(e) {
  const k = (e.key || '').toLowerCase();
  const m = /^Key([A-Z])$/.exec(e.code || '');
  if (m && !/^[\x20-\x7e]$/.test(e.key || '')) return m[1].toLowerCase();
  return k;
}
