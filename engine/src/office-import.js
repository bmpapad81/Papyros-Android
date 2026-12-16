// Άνοιγμα αρχείων Excel (.xlsx) και PowerPoint (.pptx): μετατροπή σε PDF μέσα στη συσκευή.
// Excel: κάθε φύλλο γίνεται πίνακας (τιμές, έντονα, χρώματα, στοίχιση, συγχωνευμένα κελιά, πλάτη στηλών).
// PowerPoint: κάθε διαφάνεια γίνεται σελίδα (φόντο, πλαίσια κειμένου, σχήματα, εικόνες, απλοί πίνακες).
// Γραφήματα, SmartArt, κινήσεις και τύποι που δεν έχουν αποθηκευμένη τιμή δεν εμφανίζονται.
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument, rgb, degrees } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { subsetFont } from './subset.js';

export const isXlsxName = n => /\.xlsx$/i.test(n || '');
export const isPptxName = n => /\.pptx$/i.test(n || '');
export const isOldOfficeName = n => /\.(xls|ppt)$/i.test(n || '');
// τι είναι ένα zip χωρίς σωστή κατάληξη
export function officeKind(data) {
  if (!data || data[0] !== 0x50 || data[1] !== 0x4b) return null;
  const s = strFromU8(data.subarray(0, Math.min(data.length, 6000)), true);
  if (s.includes('xl/')) return 'xlsx';
  if (s.includes('ppt/')) return 'pptx';
  if (s.includes('word/')) return 'docx';
  return null;
}

// ---------- κοινά ----------
const EMU = 12700;
const kids = (el, n) => el ? [...el.children].filter(c => !n || c.localName === n) : [];
const kid = (el, n) => el ? [...el.children].find(c => c.localName === n) || null : null;
const rid = el => { if (!el) return null; for (const a of el.attributes) if (a.localName === 'id' && /relationships/.test(a.namespaceURI || '')) return a.value; return attr(el, 'id'); };
const attr = (el, n) => { if (!el) return null; for (const a of el.attributes) if (a.localName === n) return a.value; return null; };
const desc = (el, n) => el ? [...el.getElementsByTagName('*')].filter(e => e.localName === n) : [];
const xml = s => new DOMParser().parseFromString(s, 'application/xml');
const hexOk = h => /^[0-9a-f]{6}$/i.test(h || '');
const toRgb = h => { const n = parseInt(h, 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };
function relsOf(files, path) {
  const dir = path.slice(0, path.lastIndexOf('/') + 1), base = path.slice(path.lastIndexOf('/') + 1);
  const f = files[dir + '_rels/' + base + '.rels'];
  const m = {};
  if (!f) return m;
  for (const r of kids(xml(strFromU8(f)).documentElement, 'Relationship')) {
    let t = attr(r, 'Target');
    if (attr(r, 'TargetMode') === 'External') continue;
    if (t.startsWith('/')) t = t.slice(1);
    else { const parts = (dir + t).split('/'); const out = []; for (const p of parts) { if (p === '..') out.pop(); else if (p !== '.') out.push(p); } t = out.join('/'); }
    m[attr(r, 'Id')] = { target: t, type: attr(r, 'Type') || '' };
  }
  return m;
}
async function toPngBytes(bytes) {
  const url = URL.createObjectURL(new Blob([bytes]));
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
    c.getContext('2d').drawImage(img, 0, 0);
    const blob = await new Promise(r => c.toBlob(r, 'image/png'));
    return new Uint8Array(await blob.arrayBuffer());
  } finally { URL.revokeObjectURL(url); }
}
async function embedImage(doc, b, cache, key) {
  if (cache.has(key)) return cache.get(key);
  let out = null;
  try {
    if (b[0] === 0xff && b[1] === 0xd8) out = await doc.embedJpg(b);
    else if (b[0] === 0x89 && b[1] === 0x50) out = await doc.embedPng(b);
    else out = await doc.embedPng(await toPngBytes(b));
  } catch { out = null; }
  cache.set(key, out);
  return out;
}
// γραμματοσειρές: ίδιες με του Word (sans/serif/mono), υποσύνολο με τους χαρακτήρες που χρειάζονται
const MONO = /courier|consolas|mono|menlo|lucida console/i;
const SERIF = /times|cambria|georgia|garamond|book|palatino|serif|didot|minion|baskerville|century|constantia|bodoni/i;
const familyOf = n => !n ? 'sans' : MONO.test(n) ? 'mono' : SERIF.test(n) ? 'serif' : 'sans';
const fontFile = (fam, b, i) => fam === 'mono' ? (b ? 'mono-b.ttf' : 'mono-r.ttf') : `${fam}-${b && i ? 'bi' : b ? 'b' : i ? 'i' : 'r'}.ttf`;
class Fonts {
  constructor() { this.chars = {}; this.f = {}; }
  use(name, b, i, text) { const k = fontFile(familyOf(name), !!b, !!i); (this.chars[k] ||= new Set()); for (const c of text || '') this.chars[k].add(c); return k; }
  async embed(doc) {
    const need = new Set([...Object.keys(this.chars), 'sans-r.ttf']);
    for (const k of need) {
      const raw = new Uint8Array(await (await fetch('./fonts/' + k)).arrayBuffer());
      const sub = await subsetFont(raw, [...(this.chars[k] || [])].join('') + ' …•–0123456789');
      this.f[k] = await doc.embedFont(sub || raw, { subset: !sub });
    }
  }
  get(name, b, i) { return this.f[fontFile(familyOf(name), !!b, !!i)] || this.f['sans-r.ttf']; }
}
async function newDoc(title) {
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setProducer('Papyros για Android'); doc.setCreator('Papyros για Android');
  if (title) doc.setTitle(title);
  return doc;
}
// σπάσιμο κειμένου σε γραμμές μέσα σε πλάτος
function wrapText(text, font, size, width) {
  const out = [];
  for (const para of String(text).split('\n')) {
    let line = '';
    for (const w of para.split(/(\s+)/)) {
      if (!w) continue;
      const t = line + w;
      if (font.widthOfTextAtSize(t, size) <= width || !line.trim()) {
        if (font.widthOfTextAtSize(t, size) > width && !line) {
          // πολύ μεγάλη λέξη
          let s = '';
          for (const ch of w) { if (font.widthOfTextAtSize(s + ch, size) > width && s) { out.push(s); s = ch; } else s += ch; }
          line = s;
        } else line = t;
      } else { out.push(line.trimEnd()); line = w.trimStart(); }
    }
    out.push(line.trimEnd());
  }
  return out;
}

// =====================================================================
// EXCEL
// =====================================================================
const BUILTIN_FMT = { 0: 'General', 1: '0', 2: '0.00', 3: '#,##0', 4: '#,##0.00', 9: '0%', 10: '0.00%', 11: '0.00E+00', 14: 'dd/mm/yyyy', 15: 'd-mmm-yy', 16: 'd-mmm', 17: 'mmm-yy', 18: 'h:mm AM/PM', 19: 'h:mm:ss AM/PM', 20: 'h:mm', 21: 'h:mm:ss', 22: 'dd/mm/yyyy h:mm', 37: '#,##0 ;(#,##0)', 38: '#,##0 ;[Red](#,##0)', 39: '#,##0.00;(#,##0.00)', 40: '#,##0.00;[Red](#,##0.00)', 49: '@' };
const colIndex = ref => { let n = 0; for (const ch of ref.replace(/\d+/g, '')) n = n * 26 + (ch.charCodeAt(0) - 64); return n - 1; };
const rowIndex = ref => parseInt(ref.replace(/[A-Z]+/gi, ''), 10) - 1;
const elNum = (v, d) => v.toLocaleString('el-GR', { minimumFractionDigits: d, maximumFractionDigits: d });
function fmtValue(v, fmt) {
  if (typeof v !== 'number') return v;
  const f = (fmt || 'General').replace(/\[[^\]]*\]/g, '').split(';')[0];
  if (/[dmyhs]/i.test(f) && !/0/.test(f.replace(/[dmyhs.:\/\- ]/gi, ''))) {
    const ms = Math.round((v - 25569) * 86400000);
    const d = new Date(ms);
    const p = n => String(n).padStart(2, '0');
    const date = `${p(d.getUTCDate())}/${p(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
    const time = `${p(d.getUTCHours())}:${p(d.getUTCMinutes())}`;
    if (/h/i.test(f) && /[dy]/i.test(f)) return `${date} ${time}`;
    if (/h/i.test(f)) return time;
    return date;
  }
  if (f.includes('%')) { const dec = (f.split('.')[1] || '').replace(/[^0]/g, '').length; return elNum(v * 100, dec) + '%'; }
  if (/E\+/i.test(f)) return v.toExponential(2);
  if (/0/.test(f)) {
    const dec = (f.split('.')[1] || '').replace(/[^0#]/g, '').length;
    const s = f.includes(',') ? elNum(v, dec) : v.toFixed(dec).replace('.', ',');
    const cur = (f.match(/€|\$|£/) || [''])[0];
    return cur ? (f.indexOf(cur) < f.indexOf('0') ? cur + s : s + ' ' + cur) : s;
  }
  // Γενική μορφή: έως 10 σημαντικά ψηφία
  if (Number.isInteger(v)) return String(v);
  return String(parseFloat(v.toPrecision(10))).replace('.', ',');
}

function readXlsx(files) {
  const wbPath = 'xl/workbook.xml';
  const wb = xml(strFromU8(files[wbPath]));
  const rels = relsOf(files, wbPath);
  const ss = [];
  if (files['xl/sharedStrings.xml']) for (const si of kids(xml(strFromU8(files['xl/sharedStrings.xml'])).documentElement, 'si')) ss.push(desc(si, 't').filter(t => t.parentElement.localName !== 'rPh').map(t => t.textContent).join(''));
  // στυλ
  const st = { xfs: [], fonts: [], fills: [], fmts: { ...BUILTIN_FMT } };
  if (files['xl/styles.xml']) {
    const S = xml(strFromU8(files['xl/styles.xml'])).documentElement;
    for (const f of kids(kid(S, 'numFmts'), 'numFmt')) st.fmts[attr(f, 'numFmtId')] = attr(f, 'formatCode');
    for (const f of kids(kid(S, 'fonts'), 'font')) {
      const c = kid(f, 'color');
      st.fonts.push({ b: !!kid(f, 'b') && attr(kid(f, 'b'), 'val') !== '0', i: !!kid(f, 'i') && attr(kid(f, 'i'), 'val') !== '0', u: !!kid(f, 'u'), sz: parseFloat(attr(kid(f, 'sz'), 'val')) || 11, name: attr(kid(f, 'name'), 'val'), color: hexOk((attr(c, 'rgb') || '').slice(-6)) ? attr(c, 'rgb').slice(-6) : null });
    }
    for (const f of kids(kid(S, 'fills'), 'fill')) {
      const pf = kid(f, 'patternFill'); const fg = kid(pf, 'fgColor');
      const c = (attr(fg, 'rgb') || '').slice(-6);
      st.fills.push(attr(pf, 'patternType') === 'solid' && hexOk(c) ? c : null);
    }
    for (const x of kids(kid(S, 'cellXfs'), 'xf')) {
      const al = kid(x, 'alignment');
      st.xfs.push({ font: +attr(x, 'fontId') || 0, fill: +attr(x, 'fillId') || 0, fmt: attr(x, 'numFmtId') || '0', h: attr(al, 'horizontal'), v: attr(al, 'vertical'), wrap: attr(al, 'wrapText') === '1', border: +attr(x, 'borderId') || 0 });
    }
  }
  const sheets = [];
  for (const s of kids(kid(wb.documentElement, 'sheets'), 'sheet')) {
    if (attr(s, 'state') === 'hidden' || attr(s, 'state') === 'veryHidden') continue;
    const r = rels[rid(s)]; if (!r || !files[r.target]) continue;
    const sx = xml(strFromU8(files[r.target])).documentElement;
    const cells = new Map(); let maxR = -1, maxC = -1;
    for (const row of kids(kid(sx, 'sheetData'), 'row')) {
      for (const c of kids(row, 'c')) {
        const ref = attr(c, 'r'); if (!ref) continue;
        const t = attr(c, 't'), vEl = kid(c, 'v');
        let v = vEl ? vEl.textContent : null;
        if (t === 's') v = ss[+v] ?? '';
        else if (t === 'inlineStr') v = desc(c, 't').map(x => x.textContent).join('');
        else if (t === 'b') v = v === '1' ? 'TRUE' : 'FALSE';
        else if (t === 'e' || t === 'str') v = v ?? '';
        else if (v != null && v !== '') v = parseFloat(v);
        const xf = st.xfs[+attr(c, 's') || 0] || {};
        const font = st.fonts[xf.font] || st.fonts[0] || { sz: 11 };
        const text = v == null ? '' : String(fmtValue(v, st.fmts[xf.fmt]));
        const fill = st.fills[xf.fill] || null;
        if (!text && !fill) continue;
        const rr = rowIndex(ref), cc = colIndex(ref);
        cells.set(rr + ':' + cc, { text, num: typeof v === 'number', font, fill, h: xf.h, wrap: xf.wrap, border: xf.border });
        if (text) { maxR = Math.max(maxR, rr); maxC = Math.max(maxC, cc); }
      }
    }
    if (maxR < 0) continue;
    const widths = [];
    const defW = parseFloat(attr(kid(sx, 'sheetFormatPr'), 'defaultColWidth')) || 8.43;
    for (const col of kids(kid(sx, 'cols'), 'col')) {
      const w = parseFloat(attr(col, 'width')); const hid = attr(col, 'hidden') === '1';
      for (let i = +attr(col, 'min') - 1; i <= +attr(col, 'max') - 1 && i < 400; i++) widths[i] = hid ? 0 : w;
    }
    const heights = [];
    for (const row of kids(kid(sx, 'sheetData'), 'row')) if (attr(row, 'ht')) heights[+attr(row, 'r') - 1] = attr(row, 'hidden') === '1' ? 0 : parseFloat(attr(row, 'ht'));
    const merges = kids(kid(sx, 'mergeCells'), 'mergeCell').map(m => { const [a, b] = attr(m, 'ref').split(':'); return { r1: rowIndex(a), c1: colIndex(a), r2: rowIndex(b || a), c2: colIndex(b || a) }; });
    const colPt = [];
    for (let c = 0; c <= maxC; c++) colPt[c] = (widths[c] ?? defW) * 5.6 + (widths[c] === 0 ? 0 : 3);
    const rowPt = [];
    for (let r = 0; r <= maxR; r++) rowPt[r] = heights[r] ?? 15;
    sheets.push({ name: attr(s, 'name'), cells, maxR, maxC, colPt, rowPt, merges });
  }
  return sheets;
}

export async function xlsxToPdf(data, { title } = {}) {
  let files;
  try { files = unzipSync(data); } catch { throw new Error('Το αρχείο δεν είναι έγκυρο Excel (.xlsx)'); }
  if (!files['xl/workbook.xml']) throw new Error('Το αρχείο δεν είναι έγκυρο Excel (.xlsx)');
  const sheets = readXlsx(files);
  if (!sheets.length) throw new Error('Το βιβλίο εργασίας δεν έχει δεδομένα');
  const doc = await newDoc(title);
  const F = new Fonts();
  for (const sh of sheets) { F.use(null, true, false, sh.name); for (const c of sh.cells.values()) F.use(c.font.name, c.font.b, c.font.i, c.text); }
  await F.embed(doc);
  const M = 30;
  for (const sh of sheets) {
    const totalW = sh.colPt.reduce((a, b) => a + b, 0);
    const land = totalW > 595 - 2 * M;
    const PW = land ? 842 : 595, PH = land ? 595 : 842;
    const avail = PW - 2 * M;
    const k = Math.max(0.55, Math.min(1, avail / totalW));
    // ομάδες στηλών που χωράνε στη σελίδα
    const groups = []; let g = [], w = 0;
    for (let c = 0; c <= sh.maxC; c++) {
      const cw = sh.colPt[c] * k;
      if (g.length && w + cw > avail) { groups.push(g); g = []; w = 0; }
      g.push(c); w += cw;
    }
    if (g.length) groups.push(g);
    const covered = new Set(), mergeAt = new Map();
    for (const m of sh.merges) { mergeAt.set(m.r1 + ':' + m.c1, m); for (let r = m.r1; r <= m.r2; r++) for (let c = m.c1; c <= m.c2; c++) if (r !== m.r1 || c !== m.c1) covered.add(r + ':' + c); }
    let first = true;
    for (const cols of groups) {
      const x0 = {}; let x = M; for (const c of cols) { x0[c] = x; x += sh.colPt[c] * k; }
      const right = x;
      let page = null, y = 0;
      const newPage = () => {
        page = doc.addPage([PW, PH]); y = PH - M;
        if (sheets.length > 1 || groups.length > 1) {
          const t = sh.name + (groups.length > 1 ? `  (στήλες ${cols[0] + 1}–${cols[cols.length - 1] + 1})` : '');
          page.drawText(t, { x: M, y: y - 10, size: 9, font: F.get(null, true), color: rgb(0.4, 0.45, 0.5) }); y -= 18;
        }
      };
      newPage(); void first; first = false;
      for (let r = 0; r <= sh.maxR; r++) {
        const rh = sh.rowPt[r] * k; if (!rh) continue;
        if (y - rh < M) newPage();
        // πλέγμα
        page.drawLine({ start: { x: M, y: y - rh }, end: { x: right, y: y - rh }, thickness: 0.4, color: rgb(0.82, 0.84, 0.85) });
        for (const c of cols) {
          const key = r + ':' + c;
          if (covered.has(key)) continue;
          const cell = sh.cells.get(key);
          const m = mergeAt.get(key);
          let cw = sh.colPt[c] * k, ch = rh;
          if (m) { cw = 0; for (let cc = m.c1; cc <= m.c2; cc++) if (x0[cc] != null) cw += sh.colPt[cc] * k; ch = 0; for (let rr = m.r1; rr <= m.r2; rr++) ch += sh.rowPt[rr] * k; }
          if (cell?.fill) page.drawRectangle({ x: x0[c], y: y - ch, width: cw, height: ch, color: toRgb(cell.fill) });
          page.drawLine({ start: { x: x0[c], y }, end: { x: x0[c], y: y - ch }, thickness: 0.4, color: rgb(0.82, 0.84, 0.85) });
          if (!cell || !cell.text) continue;
          const f = cell.font, size = Math.max(5, (f.sz || 11) * k), font = F.get(f.name, f.b, f.i), color = f.color ? toRgb(f.color) : rgb(0, 0, 0);
          let tw = cw - 4;
          // το κείμενο «ξεχειλώνει» στα άδεια κελιά δεξιά, όπως στο Excel
          if (!cell.num && !cell.wrap && (!cell.h || cell.h === 'left' || cell.h === 'general')) {
            let cc = c + 1;
            while (font.widthOfTextAtSize(cell.text, size) > tw && x0[cc] != null && !sh.cells.get(r + ':' + cc)?.text && !covered.has(r + ':' + cc)) { tw += sh.colPt[cc] * k; cc++; }
          }
          let lines = cell.wrap ? wrapText(cell.text, font, size, cw - 4) : [cell.text];
          lines = lines.map(l => { if (font.widthOfTextAtSize(l, size) <= tw) return l; if (cell.num) return '#'.repeat(Math.max(1, Math.floor(tw / font.widthOfTextAtSize('#', size)))); let s = l; while (s && font.widthOfTextAtSize(s + '…', size) > tw) s = s.slice(0, -1); return s + '…'; });
          const lh = size * 1.18;
          const maxLines = Math.max(1, Math.floor((ch - 2) / lh));
          lines = lines.slice(0, maxLines);
          let ty = y - ch + 3 + (lines.length - 1) * lh + (size * 0.22);
          if (lines.length === 1 && ch > lh + 2) ty = y - ch + (ch - size) / 2 + size * 0.22;
          for (const l of lines) {
            const lw = font.widthOfTextAtSize(l, size);
            const al = cell.h === 'center' || cell.h === 'centerContinuous' ? 'c' : cell.h === 'right' || (cell.num && (!cell.h || cell.h === 'general')) ? 'r' : 'l';
            const tx = al === 'c' ? x0[c] + (cw - lw) / 2 : al === 'r' ? x0[c] + cw - 2 - lw : x0[c] + 2;
            page.drawText(l, { x: tx, y: ty, size, font, color });
            if (f.u) page.drawLine({ start: { x: tx, y: ty - 1 }, end: { x: tx + lw, y: ty - 1 }, thickness: 0.5, color });
            ty -= lh;
          }
        }
        page.drawLine({ start: { x: right, y }, end: { x: right, y: y - rh }, thickness: 0.4, color: rgb(0.82, 0.84, 0.85) });
        if (r === 0) page.drawLine({ start: { x: M, y }, end: { x: right, y }, thickness: 0.4, color: rgb(0.82, 0.84, 0.85) });
        y -= rh;
      }
    }
  }
  return await doc.save();
}

// =====================================================================
// POWERPOINT
// =====================================================================
function themeColors(files, masterPath) {
  const out = {};
  const rels = relsOf(files, masterPath);
  const th = Object.values(rels).find(r => /theme/.test(r.type));
  if (!th || !files[th.target]) return out;
  const cs = desc(xml(strFromU8(files[th.target])).documentElement, 'clrScheme')[0];
  for (const c of kids(cs)) {
    const s = kid(c, 'srgbClr'), sys = kid(c, 'sysClr');
    out[c.localName] = s ? attr(s, 'val') : sys ? (attr(sys, 'lastClr') || (attr(sys, 'val') === 'window' ? 'FFFFFF' : '000000')) : null;
  }
  return out;
}
function makeColor(theme, clrMap) {
  const MAP = { tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' };
  return el => {
    if (!el) return null;
    const c = kid(el, 'srgbClr') || kid(el, 'schemeClr') || kid(el, 'sysClr') || kid(el, 'prstClr');
    if (!c) return null;
    let h = null;
    if (c.localName === 'srgbClr') h = attr(c, 'val');
    else if (c.localName === 'sysClr') h = attr(c, 'lastClr') || '000000';
    else if (c.localName === 'prstClr') h = { black: '000000', white: 'FFFFFF', red: 'FF0000', blue: '0000FF', green: '008000', gray: '808080' }[attr(c, 'val')] || '000000';
    else { let n = attr(c, 'val'); n = clrMap[n] || MAP[n] || n; h = theme[n] || null; }
    if (!hexOk(h)) return null;
    // φωτεινότητα (lumMod / lumOff / tint / shade)
    let r = parseInt(h.slice(0, 2), 16), g = parseInt(h.slice(2, 4), 16), b = parseInt(h.slice(4, 6), 16);
    const mod = kid(c, 'lumMod'), off = kid(c, 'lumOff'), shade = kid(c, 'shade'), tint = kid(c, 'tint');
    if (mod || off) { const m = mod ? +attr(mod, 'val') / 100000 : 1, o = off ? +attr(off, 'val') / 100000 : 0; [r, g, b] = [r, g, b].map(v => Math.min(255, Math.max(0, v * m + 255 * o))); }
    if (shade) { const s = +attr(shade, 'val') / 100000; [r, g, b] = [r, g, b].map(v => v * s); }
    if (tint) { const t = +attr(tint, 'val') / 100000; [r, g, b] = [r, g, b].map(v => v + (255 - v) * (1 - t)); }
    const alpha = kid(c, 'alpha');
    return { c: rgb(r / 255, g / 255, b / 255), a: alpha ? +attr(alpha, 'val') / 100000 : 1 };
  };
}
const h2el = n => new DOMParser().parseFromString(`<f xmlns:a="a"><a:schemeClr val="${n}"/></f>`, 'application/xml').documentElement;
const xfrmOf = sp => {
  const x = desc(sp, 'xfrm')[0]; if (!x) return null;
  const off = kid(x, 'off'), ext = kid(x, 'ext'); if (!off || !ext) return null;
  return { x: +attr(off, 'x') / EMU, y: +attr(off, 'y') / EMU, w: +attr(ext, 'cx') / EMU, h: +attr(ext, 'cy') / EMU, rot: (+attr(x, 'rot') || 0) / 60000, flipH: attr(x, 'flipH') === '1' };
};
const phOf = sp => { const ph = desc(sp, 'ph')[0]; return ph ? { type: attr(ph, 'type') || 'body', idx: attr(ph, 'idx') } : null; };
function findPh(tree, ph) {
  if (!tree || !ph) return null;
  const sps = desc(tree, 'sp');
  return sps.find(s => { const p = phOf(s); return p && ph.idx != null && p.idx === ph.idx; })
    || sps.find(s => { const p = phOf(s); return p && (p.type === ph.type || (ph.type === 'ctrTitle' && p.type === 'title') || (ph.type === 'subTitle' && p.type === 'body')); }) || null;
}

export async function pptxToPdf(data, { title } = {}) {
  let files;
  try { files = unzipSync(data); } catch { throw new Error('Το αρχείο δεν είναι έγκυρο PowerPoint (.pptx)'); }
  const presPath = 'ppt/presentation.xml';
  if (!files[presPath]) throw new Error('Το αρχείο δεν είναι έγκυρο PowerPoint (.pptx)');
  const pres = xml(strFromU8(files[presPath])).documentElement;
  const sz = kid(pres, 'sldSz');
  const PW = (+attr(sz, 'cx') || 9144000) / EMU, PH = (+attr(sz, 'cy') || 6858000) / EMU;
  const prels = relsOf(files, presPath);
  const slides = kids(kid(pres, 'sldIdLst'), 'sldId').map(s => prels[rid(s)]?.target).filter(t => t && files[t]);
  if (!slides.length) throw new Error('Η παρουσίαση δεν έχει διαφάνειες');
  const doc = await newDoc(title);
  const F = new Fonts();
  // συλλογή χαρακτήρων
  for (const sp of slides) for (const t of desc(xml(strFromU8(files[sp])).documentElement, 't')) { F.use(null, false, false, t.textContent); F.use(null, true, false, t.textContent); F.use(null, false, true, t.textContent); }
  F.use(null, false, false, '•–▪◦'); F.use(null, true, false, '•–');
  await F.embed(doc);
  const imgCache = new Map();

  for (const slidePath of slides) {
    const slide = xml(strFromU8(files[slidePath])).documentElement;
    const srels = relsOf(files, slidePath);
    const layoutPath = Object.values(srels).find(r => /slideLayout/.test(r.type))?.target;
    const layout = layoutPath && files[layoutPath] ? xml(strFromU8(files[layoutPath])).documentElement : null;
    const lrels = layoutPath ? relsOf(files, layoutPath) : {};
    const masterPath = Object.values(lrels).find(r => /slideMaster/.test(r.type))?.target;
    const master = masterPath && files[masterPath] ? xml(strFromU8(files[masterPath])).documentElement : null;
    const mrels = masterPath ? relsOf(files, masterPath) : {};
    const theme = masterPath ? themeColors(files, masterPath) : {};
    const clrMap = {}; const cm = kid(master, 'clrMap'); if (cm) for (const a of cm.attributes) clrMap[a.localName] = a.value;
    const col = makeColor(theme, clrMap);
    const page = doc.addPage([PW, PH]);
    const Y = y => PH - y;

    // φόντο: διαφάνεια → διάταξη → πρότυπο
    let drawnBg = false;
    for (const [root, rels] of [[slide, srels], [layout, lrels], [master, mrels]]) {
      const bg = desc(kid(root, 'cSld'), 'bg')[0]; if (!bg) continue;
      const bgPr = kid(bg, 'bgPr'), ref = kid(bg, 'bgRef');
      const fill = bgPr ? kid(bgPr, 'solidFill') : ref;
      const blip = bgPr ? desc(bgPr, 'blip')[0] : null;
      if (blip) { const r = rels[attr(blip, 'embed')]; if (r && files[r.target]) { const im = await embedImage(doc, files[r.target], imgCache, r.target); if (im) { page.drawImage(im, { x: 0, y: 0, width: PW, height: PH }); drawnBg = true; break; } } }
      const grad = bgPr ? kid(bgPr, 'gradFill') : null;
      const c = col(fill) || (grad ? col(desc(grad, 'gs')[0]) : null);
      if (c) { page.drawRectangle({ x: 0, y: 0, width: PW, height: PH, color: c.c }); drawnBg = true; break; }
    }
    if (!drawnBg) page.drawRectangle({ x: 0, y: 0, width: PW, height: PH, color: rgb(1, 1, 1) });

    // σχήματα του προτύπου και της διάταξης που δεν είναι θέσεις κειμένου (λογότυπα, γραμμές)
    const drawTree = async (tree, rels, isSlide, grp) => {
      for (const el of kids(tree)) {
        const n = el.localName;
        if (n === 'grpSp') {
          const gx = desc(kid(el, 'grpSpPr'), 'xfrm')[0];
          let g2 = grp;
          if (gx) {
            const o = kid(gx, 'off'), e = kid(gx, 'ext'), co = kid(gx, 'chOff'), ce = kid(gx, 'chExt');
            if (o && e && co && ce) {
              const sx = (+attr(e, 'cx') || 1) / (+attr(ce, 'cx') || 1), sy = (+attr(e, 'cy') || 1) / (+attr(ce, 'cy') || 1);
              const inner = { ox: +attr(o, 'x') / EMU - (+attr(co, 'x') / EMU) * sx, oy: +attr(o, 'y') / EMU - (+attr(co, 'y') / EMU) * sy, sx, sy };
              g2 = grp ? { ox: grp.ox + inner.ox * grp.sx, oy: grp.oy + inner.oy * grp.sy, sx: grp.sx * sx, sy: grp.sy * sy } : inner;
            }
          }
          await drawTree(el, rels, isSlide, g2);
          continue;
        }
        if (n !== 'sp' && n !== 'pic' && n !== 'cxnSp' && n !== 'graphicFrame') continue;
        const ph = phOf(el);
        if (!isSlide && ph) continue;                 // οι θέσεις κειμένου του προτύπου δεν σχεδιάζονται
        let xf = xfrmOf(n === 'graphicFrame' ? kid(el, 'xfrm') ? el : el : el);
        if (n === 'graphicFrame') { const x = kid(el, 'xfrm'); if (x) { const o = kid(x, 'off'), e = kid(x, 'ext'); xf = { x: +attr(o, 'x') / EMU, y: +attr(o, 'y') / EMU, w: +attr(e, 'cx') / EMU, h: +attr(e, 'cy') / EMU, rot: 0 }; } }
        let inh = null;
        if (ph) inh = findPh(kid(layout, 'cSld'), ph) || findPh(kid(master, 'cSld'), ph);
        if (!xf && inh) xf = xfrmOf(inh) || (findPh(kid(master, 'cSld'), ph) ? xfrmOf(findPh(kid(master, 'cSld'), ph)) : null);
        if (!xf) continue;
        if (grp) xf = { ...xf, x: grp.ox + xf.x * grp.sx, y: grp.oy + xf.y * grp.sy, w: xf.w * grp.sx, h: xf.h * grp.sy };
        if (n === 'pic') {
          const blip = desc(el, 'blip')[0]; const r = blip && rels[attr(blip, 'embed')];
          if (r && files[r.target]) { const im = await embedImage(doc, files[r.target], imgCache, r.target); if (im) page.drawImage(im, { x: xf.x, y: Y(xf.y + xf.h), width: xf.w, height: xf.h }); }
          continue;
        }
        if (n === 'graphicFrame') { drawTable(el, xf); continue; }
        const spPr = kid(el, 'spPr');
        const geom = attr(desc(spPr, 'prstGeom')[0], 'prst') || 'rect';
        const fill = col(kid(spPr, 'solidFill')) || (kid(spPr, 'noFill') ? null : col(kid(kid(el, 'style'), 'fillRef')));
        const ln = kid(spPr, 'ln');
        const lnC = ln && !kid(ln, 'noFill') ? col(kid(ln, 'solidFill')) : (n === 'cxnSp' ? col(kid(kid(el, 'style'), 'lnRef')) : null);
        const lnW = ln ? Math.max(0.5, (+attr(ln, 'w') || 9525) / EMU) : 1;
        const blipFill = kid(el, 'blipFill') || desc(spPr, 'blipFill')[0];
        if (n === 'cxnSp' || geom === 'line' || geom.startsWith('straightConnector')) {
          if (lnC) page.drawLine({ start: { x: xf.x, y: Y(xf.y) }, end: { x: xf.x + xf.w, y: Y(xf.y + xf.h) }, thickness: lnW, color: lnC.c, opacity: lnC.a });
          continue;
        }
        if (blipFill) {
          const blip = desc(blipFill, 'blip')[0]; const r = blip && rels[attr(blip, 'embed')];
          if (r && files[r.target]) { const im = await embedImage(doc, files[r.target], imgCache, r.target); if (im) page.drawImage(im, { x: xf.x, y: Y(xf.y + xf.h), width: xf.w, height: xf.h }); }
        } else if (fill || lnC) {
          const o = { color: fill?.c, opacity: fill?.a ?? 1, borderColor: lnC?.c, borderWidth: lnC ? lnW : 0, borderOpacity: lnC?.a ?? 1 };
          if (!fill) delete o.color;
          if (geom === 'ellipse') page.drawEllipse({ x: xf.x + xf.w / 2, y: Y(xf.y + xf.h / 2), xScale: xf.w / 2, yScale: xf.h / 2, ...o });
          else page.drawRectangle({ x: xf.x, y: Y(xf.y + xf.h), width: xf.w, height: xf.h, rotate: xf.rot ? degrees(-xf.rot) : undefined, ...o });
        }
        const tx = kid(el, 'txBody');
        const isTxBox = attr(desc(el, 'cNvSpPr')[0], 'txBox') === '1';
        if (tx) drawText(tx, xf, ph, inh, !ph && !isTxBox && !!desc(el, 'prstGeom')[0]);
      }
    };
    // κείμενο μέσα σε πλαίσιο
    const defaultSize = (ph, lvl) => {
      const ts = kid(master, 'txStyles');
      const style = ph && (ph.type === 'title' || ph.type === 'ctrTitle') ? kid(ts, 'titleStyle') : ph ? kid(ts, 'bodyStyle') : kid(ts, 'otherStyle');
      const lp = kid(style, `lvl${lvl + 1}pPr`), dr = kid(lp, 'defRPr');
      const sz = +attr(dr, 'sz');
      return sz ? sz / 100 : (ph && (ph.type === 'title' || ph.type === 'ctrTitle') ? 40 : ph ? 24 : 18);
    };
    const defaultColor = (ph, lvl) => {
      const ts = kid(master, 'txStyles');
      const style = ph && (ph.type === 'title' || ph.type === 'ctrTitle') ? kid(ts, 'titleStyle') : ph ? kid(ts, 'bodyStyle') : kid(ts, 'otherStyle');
      return col(kid(kid(kid(style, `lvl${lvl + 1}pPr`), 'defRPr'), 'solidFill'));
    };
    const inhSz = (inh, lvl) => { const lst = kid(kid(inh, 'txBody'), 'lstStyle'); const dr = kid(kid(lst, `lvl${lvl + 1}pPr`), 'defRPr'); const s = +attr(dr, 'sz'); return s ? s / 100 : null; };
    function drawText(tx, xf, ph, inh, shapeCtr = false) {
      const bp = kid(tx, 'bodyPr');
      const ibp = kid(kid(inh, 'txBody'), 'bodyPr');
      const L = (+(attr(bp, 'lIns') ?? attr(ibp, 'lIns') ?? 91440)) / EMU, R = (+(attr(bp, 'rIns') ?? attr(ibp, 'rIns') ?? 91440)) / EMU;
      const T = (+(attr(bp, 'tIns') ?? attr(ibp, 'tIns') ?? 45720)) / EMU, B = (+(attr(bp, 'bIns') ?? attr(ibp, 'bIns') ?? 45720)) / EMU;
      const anchor = attr(bp, 'anchor') || attr(ibp, 'anchor') || (ph && (ph.type === 'ctrTitle' || ph.type === 'title') ? 'ctr' : 't');
      const auto = desc(bp, 'normAutofit')[0];
      const scale = auto && attr(auto, 'fontScale') ? +attr(auto, 'fontScale') / 100000 : 1;
      const W = Math.max(10, xf.w - L - R);
      const lines = [];
      const isBody = ph && ph.type !== 'title' && ph.type !== 'ctrTitle' && ph.type !== 'subTitle' && ph.type !== 'sldNum' && ph.type !== 'dt' && ph.type !== 'ftr';
      for (const p of kids(tx, 'p')) {
        const pPr = kid(p, 'pPr');
        const lvl = +attr(pPr, 'lvl') || 0;
        const algn = attr(pPr, 'algn') || (shapeCtr || (ph && (ph.type === 'ctrTitle' || ph.type === 'subTitle')) ? 'ctr' : 'l');
        const runs = [];
        for (const r of kids(p)) {
          if (r.localName !== 'r' && r.localName !== 'fld' && r.localName !== 'br') continue;
          if (r.localName === 'br') { runs.push({ br: true }); continue; }
          const rPr = kid(r, 'rPr');
          const size = ((+attr(rPr, 'sz') || 0) / 100 || inhSz(inh, lvl) || defaultSize(ph, lvl)) * scale;
          const c = col(kid(rPr, 'solidFill')) || defaultColor(ph, lvl);
          const latin = attr(kid(rPr, 'latin'), 'typeface');
          const b = attr(rPr, 'b') === '1', i = attr(rPr, 'i') === '1';
          runs.push({ text: kid(r, 't')?.textContent || '', size, color: c, font: F.get(latin, b, i), u: attr(rPr, 'u') && attr(rPr, 'u') !== 'none' });
        }
        const endSz = ((+attr(kid(p, 'endParaRPr'), 'sz') || 0) / 100 || inhSz(inh, lvl) || defaultSize(ph, lvl)) * scale;
        const hasText = runs.some(r => r.text && r.text.trim());
        const buNone = kid(pPr, 'buNone');
        const buChar = attr(kid(pPr, 'buChar'), 'char');
        const bullet = hasText && !buNone && (buChar || (isBody && !attr(pPr, 'indent'))) ? (buChar && buChar.charCodeAt(0) < 0xf000 ? buChar : '•') : null;
        // εσοχή: από την παράγραφο, το πλαίσιο, ή το πρότυπο (marL = αρχή κειμένου, indent = θέση κουκκίδας)
        const ts = kid(master, 'txStyles');
        const sty = kid(ph && (ph.type === 'title' || ph.type === 'ctrTitle') ? kid(ts, 'titleStyle') : ph ? kid(ts, 'bodyStyle') : kid(ts, 'otherStyle'), `lvl${lvl + 1}pPr`);
        const ilv = kid(kid(kid(inh, 'txBody'), 'lstStyle'), `lvl${lvl + 1}pPr`);
        const pick = n => attr(pPr, n) ?? attr(ilv, n) ?? attr(sty, n);
        const marL = pick('marL') != null ? +pick('marL') / EMU : (bullet ? (lvl + 1) * 18 : lvl * 18);
        const ind = pick('indent') != null ? +pick('indent') / EMU : (bullet ? -18 : 0);
        const indent = Math.max(0, marL);
        const bx = Math.max(0, marL + Math.min(0, ind));
        // λέξεις
        const words = [];
        for (const r of runs) {
          if (r.br) { words.push({ br: true }); continue; }
          for (const w of r.text.split(/(\s+)/)) if (w) words.push({ ...r, text: w, w: r.font.widthOfTextAtSize(w, r.size) });
        }
        const pl = [];
        let cur = [], x = 0;
        const flush = () => { pl.push(cur); cur = []; x = 0; };
        for (const w of words) {
          if (w.br) { flush(); continue; }
          if (x + w.w > W - indent && cur.some(c => c.text.trim())) { while (cur.length && !cur[cur.length - 1].text.trim()) cur.pop(); flush(); if (!w.text.trim()) continue; }
          cur.push(w); x += w.w;
        }
        flush();
        pl.forEach((ws, k) => {
          const size = Math.max(endSz, ...ws.map(w => w.size), 1);
          lines.push({ ws, size, algn, indent, bx, bullet: k === 0 ? bullet : null, bsize: size, bcolor: ws[0]?.color });
        });
      }
      const totalH = lines.reduce((s, l) => s + l.size * 1.2, 0);
      let y = xf.y + T + (anchor === 'ctr' ? Math.max(0, (xf.h - T - B - totalH) / 2) : anchor === 'b' ? Math.max(0, xf.h - T - B - totalH) : 0);
      for (const l of lines) {
        const lh = l.size * 1.2;
        const base = y + l.size * 0.95;
        const used = l.ws.reduce((s, w) => s + w.w, 0);
        let x = xf.x + L + l.indent;
        if (l.algn === 'ctr') x = xf.x + L + l.indent + (W - l.indent - used) / 2;
        else if (l.algn === 'r') x = xf.x + xf.w - R - used;
        if (l.bullet) page.drawText(l.bullet, { x: xf.x + L + l.bx, y: Y(base), size: l.size, font: F.get(null), color: l.bcolor?.c || rgb(0, 0, 0) });
        for (const w of l.ws) {
          const c = w.color?.c || rgb(0, 0, 0);
          if (w.text.trim()) page.drawText(w.text, { x, y: Y(base), size: w.size, font: w.font, color: c, opacity: w.color?.a ?? 1 });
          if (w.u) page.drawLine({ start: { x, y: Y(base + w.size * 0.12) }, end: { x: x + w.w, y: Y(base + w.size * 0.12) }, thickness: Math.max(0.5, w.size / 18), color: c });
          x += w.w;
        }
        y += lh;
      }
    }
    // απλοί πίνακες
    function drawTable(gf, xf) {
      const tbl = desc(gf, 'tbl')[0]; if (!tbl) return;
      const cols = kids(kid(tbl, 'tblGrid'), 'gridCol').map(g => +attr(g, 'w') / EMU);
      const tp = kid(tbl, 'tblPr');
      // προεπιλεγμένο στυλ πίνακα του PowerPoint (μεσαίο, χρώμα 1): κεφαλίδα στο χρώμα, εναλλάξ ανοιχτές γραμμές
      const styled = !!kid(tp, 'tableStyleId');
      const firstRow = attr(tp, 'firstRow') === '1', band = attr(tp, 'bandRow') === '1';
      const acc = col(h2el('accent1')), mix = (k) => { const c = acc?.c; return c ? rgb(c.red + (1 - c.red) * k, c.green + (1 - c.green) * k, c.blue + (1 - c.blue) * k) : rgb(0.9, 0.92, 0.95); };
      let y = xf.y;
      kids(tbl, 'tr').forEach((tr, ri) => {
        const h = +attr(tr, 'h') / EMU || 20;
        let x = xf.x, ci = 0;
        let rowH = h;
        const cells = [];
        const head = styled && firstRow && ri === 0;
        for (const tc of kids(tr, 'tc')) {
          const span = +attr(tc, 'gridSpan') || 1;
          const w = cols.slice(ci, ci + span).reduce((a, b) => a + b, 0); ci += span;
          if (attr(tc, 'hMerge') === '1' || attr(tc, 'vMerge') === '1') { x += w; continue; }
          const tcPr = kid(tc, 'tcPr');
          let fill = col(kid(tcPr, 'solidFill'));
          if (!fill && styled && !kid(tcPr, 'noFill')) fill = { c: head ? (acc?.c || rgb(0.27, 0.45, 0.77)) : mix(band && (ri - (firstRow ? 1 : 0)) % 2 === 0 ? 0.6 : 0.8) };
          const text = kids(kid(tc, 'txBody'), 'p').map(p => desc(p, 't').map(t => t.textContent).join('')).join('\n');
          const r0 = desc(tc, 'rPr')[0];
          const size = (+attr(r0, 'sz') || 1800) / 100, b = attr(r0, 'b') === '1' || head;
          const color = col(kid(r0, 'solidFill')) || (head ? { c: rgb(1, 1, 1) } : null);
          const font = F.get(null, b);
          const L = (+(attr(tcPr, 'marL') ?? 91440)) / EMU, T = (+(attr(tcPr, 'marT') ?? 45720)) / EMU;
          const lines = wrapText(text, font, size, w - 2 * L);
          rowH = Math.max(rowH, lines.length * size * 1.2 + 2 * T);
          cells.push({ x, w, fill, lines, size, font, color, L, T });
          x += w;
        }
        for (const c of cells) {
          if (c.fill) page.drawRectangle({ x: c.x, y: Y(y + rowH), width: c.w, height: rowH, color: c.fill.c });
          page.drawRectangle({ x: c.x, y: Y(y + rowH), width: c.w, height: rowH, borderColor: styled ? rgb(1, 1, 1) : rgb(0.75, 0.78, 0.8), borderWidth: styled ? 1 : 0.6 });
          let ty = y + c.T + c.size * 0.95;
          for (const l of c.lines) { page.drawText(l, { x: c.x + c.L, y: Y(ty), size: c.size, font: c.font, color: c.color?.c || rgb(0, 0, 0) }); ty += c.size * 1.2; }
        }
        y += rowH;
      });
    }
    // πρώτα το πρότυπο και η διάταξη (αν η διαφάνεια δεν τα κρύβει), μετά η διαφάνεια
    const showMaster = attr(slide, 'showMasterSp') !== '0' && attr(layout, 'showMasterSp') !== '0';
    if (showMaster && master) await drawTree(kid(kid(master, 'cSld'), 'spTree'), mrels, false, null);
    if (attr(slide, 'showMasterSp') !== '0' && layout) await drawTree(kid(kid(layout, 'cSld'), 'spTree'), lrels, false, null);
    await drawTree(kid(kid(slide, 'cSld'), 'spTree'), srels, true, null);
  }
  return await doc.save();
}
