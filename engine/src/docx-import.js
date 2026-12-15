// Άνοιγμα αρχείων Word (.docx): μετατροπή σε PDF μέσα στη συσκευή.
// Υποστηρίζει κείμενο (έντονα, πλάγια, υπογράμμιση, μέγεθος, χρώμα, επισήμανση), στυλ και επικεφαλίδες,
// στοίχιση, εσοχές, διάστιχο, λίστες (κουκκίδες και αρίθμηση), πίνακες, εικόνες, αλλαγές σελίδας,
// μέγεθος σελίδας και περιθώρια. Σύνθετες διατάξεις (πλαίσια κειμένου, στήλες, κεφαλίδες/υποσέλιδα) κατά προσέγγιση.
import { unzipSync, strFromU8 } from 'fflate';
import { PDFDocument, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { subsetFont } from './subset.js';

const TW = 20;              // twips ανά στιγμή (pt)
const EMU = 12700;          // EMU ανά στιγμή

export const isDocxName = name => /\.docx$/i.test(name || '');
export const isDocName = name => /\.doc$/i.test(name || '');
// .docx χωρίς σωστή κατάληξη: zip που έχει μέσα word/document.xml
export function looksDocx(data) {
  if (!data || data[0] !== 0x50 || data[1] !== 0x4b) return false;
  const s = strFromU8(data.subarray(0, Math.min(data.length, 4000)), true);
  return s.includes('word/') || s.includes('[Content_Types].xml');
}

// ---------- XML ----------
const kids = (el, name) => el ? [...el.children].filter(c => !name || c.localName === name) : [];
const kid = (el, name) => el ? [...el.children].find(c => c.localName === name) || null : null;
const attr = (el, name) => {
  if (!el) return null;
  for (const a of el.attributes) if (a.localName === name) return a.value;
  return null;
};
const onOff = el => { if (!el) return undefined; const v = attr(el, 'val'); return !(v === '0' || v === 'false' || v === 'off' || v === 'none'); };
const num = (v, d = 0) => { const n = parseFloat(v); return Number.isFinite(n) ? n : d; };
const parseXml = s => new DOMParser().parseFromString(s, 'application/xml');

// ---------- Ιδιότητες χαρακτήρων / παραγράφου ----------
function readRPr(rp) {
  const o = {};
  if (!rp) return o;
  const b = kid(rp, 'b'); if (b) o.b = onOff(b);
  const i = kid(rp, 'i'); if (i) o.i = onOff(i);
  const u = kid(rp, 'u'); if (u) o.u = attr(u, 'val') !== 'none';
  const st = kid(rp, 'strike') || kid(rp, 'dstrike'); if (st) o.strike = onOff(st);
  const caps = kid(rp, 'caps'); if (caps) o.caps = onOff(caps);
  const vanish = kid(rp, 'vanish'); if (vanish) o.hidden = onOff(vanish);
  const sz = kid(rp, 'sz'); if (sz) o.size = num(attr(sz, 'val'), 22) / 2;
  const c = kid(rp, 'color'); if (c) { const v = attr(c, 'val'); if (v && v !== 'auto' && /^[0-9a-f]{6}$/i.test(v)) o.color = v; else if (v === 'auto') o.color = null; }
  const h = kid(rp, 'highlight'); if (h) o.hl = HL[attr(h, 'val')] || null;
  const shd = kid(rp, 'shd'); if (shd) { const f = attr(shd, 'fill'); if (f && /^[0-9a-f]{6}$/i.test(f) && f.toLowerCase() !== 'ffffff') o.hl = f; }
  const va = kid(rp, 'vertAlign'); if (va) o.va = attr(va, 'val');
  const f = kid(rp, 'rFonts'); if (f) { const n = attr(f, 'ascii') || attr(f, 'hAnsi') || attr(f, 'cs'); if (n) o.font = n; }
  const rs = kid(rp, 'rStyle'); if (rs) o.rStyle = attr(rs, 'val');
  return o;
}
const HL = { yellow: 'ffff00', green: '00ff00', cyan: '00ffff', magenta: 'ff00ff', blue: '0000ff', red: 'ff0000', darkBlue: '000080', darkCyan: '008080',
  darkGreen: '008000', darkMagenta: '800080', darkRed: '800000', darkYellow: '808000', darkGray: '808080', lightGray: 'c0c0c0', black: '000000' };

function readPPr(pp) {
  const o = {};
  if (!pp) return o;
  const jc = kid(pp, 'jc'); if (jc) o.jc = attr(jc, 'val');
  const sp = kid(pp, 'spacing');
  if (sp) {
    if (attr(sp, 'before') != null) o.before = num(attr(sp, 'before')) / TW;
    if (attr(sp, 'after') != null) o.after = num(attr(sp, 'after')) / TW;
    if (attr(sp, 'beforeAutospacing') === '1') o.before = 14;
    if (attr(sp, 'afterAutospacing') === '1') o.after = 14;
    if (attr(sp, 'line') != null) { o.line = num(attr(sp, 'line'), 240); o.lineRule = attr(sp, 'lineRule') || 'auto'; }
  }
  const ind = kid(pp, 'ind');
  if (ind) {
    const L = attr(ind, 'left') ?? attr(ind, 'start'), R = attr(ind, 'right') ?? attr(ind, 'end');
    if (L != null) o.left = num(L) / TW;
    if (R != null) o.right = num(R) / TW;
    if (attr(ind, 'firstLine') != null) o.first = num(attr(ind, 'firstLine')) / TW;
    if (attr(ind, 'hanging') != null) o.first = -num(attr(ind, 'hanging')) / TW;
  }
  const np = kid(pp, 'numPr');
  if (np) { const id = attr(kid(np, 'numId'), 'val'), lvl = attr(kid(np, 'ilvl'), 'val'); if (id != null) o.numId = id; if (lvl != null) o.ilvl = +lvl; }
  const pb = kid(pp, 'pageBreakBefore'); if (pb) o.pageBreakBefore = onOff(pb);
  const cs = kid(pp, 'contextualSpacing'); if (cs) o.contextual = onOff(cs);
  const ps = kid(pp, 'pStyle'); if (ps) o.pStyle = attr(ps, 'val');
  const shd = kid(pp, 'shd'); if (shd) { const f = attr(shd, 'fill'); if (f && /^[0-9a-f]{6}$/i.test(f) && f.toLowerCase() !== 'ffffff') o.shade = f; }
  const bdr = kid(pp, 'pBdr'); if (bdr) o.bdr = tableBorders(bdr);
  o.rPr = readRPr(kid(pp, 'rPr'));
  return o;
}

// ---------- Στυλ ----------
function readStyles(xml) {
  const st = { para: {}, char: {}, table: {}, defP: {}, defR: {}, defaultPara: null, defaultTable: null };
  if (!xml) return st;
  const root = xml.documentElement;
  const dd = kid(root, 'docDefaults');
  if (dd) {
    st.defR = readRPr(kid(kid(dd, 'rPrDefault'), 'rPr'));
    st.defP = readPPr(kid(kid(dd, 'pPrDefault'), 'pPr'));
  }
  for (const s of kids(root, 'style')) {
    const type = attr(s, 'type'), id = attr(s, 'styleId');
    const o = { based: attr(kid(s, 'basedOn'), 'val'), p: readPPr(kid(s, 'pPr')), r: readRPr(kid(s, 'rPr')), name: attr(kid(s, 'name'), 'val') || '' };
    if (type === 'table') {
      o.borders = tableBorders(kid(kid(s, 'tblPr'), 'tblBorders'));
      o.cellMar = cellMargins(kid(kid(s, 'tblPr'), 'tblCellMar'));
    }
    if (type === 'paragraph') { st.para[id] = o; if (attr(s, 'default') === '1') st.defaultPara = id; }
    else if (type === 'character') st.char[id] = o;
    else if (type === 'table') { st.table[id] = o; if (attr(s, 'default') === '1') st.defaultTable = id; }
  }
  return st;
}
function chain(map, id) {
  const out = [], seen = new Set();
  while (id && map[id] && !seen.has(id)) { seen.add(id); out.unshift(map[id]); id = map[id].based; }
  return out;
}
function mergeR(...list) {
  const o = {};
  for (const r of list) if (r) for (const k in r) if (r[k] !== undefined && k !== 'rStyle') o[k] = r[k];
  return o;
}
function mergeP(...list) {
  const o = {};
  for (const p of list) if (p) for (const k in p) if (p[k] !== undefined && k !== 'rPr') o[k] = p[k];
  return o;
}

// ---------- Αρίθμηση ----------
function readNumbering(xml) {
  const abs = {}, nums = {};
  if (!xml) return { abs, nums };
  const root = xml.documentElement;
  for (const a of kids(root, 'abstractNum')) {
    const lv = {};
    for (const l of kids(a, 'lvl')) {
      lv[+attr(l, 'ilvl')] = {
        start: num(attr(kid(l, 'start'), 'val'), 1),
        fmt: attr(kid(l, 'numFmt'), 'val') || 'decimal',
        text: attr(kid(l, 'lvlText'), 'val') ?? '',
        p: readPPr(kid(l, 'pPr')),
        r: readRPr(kid(l, 'rPr')),
      };
    }
    abs[attr(a, 'abstractNumId')] = lv;
  }
  for (const n of kids(root, 'num')) {
    const o = { abs: attr(kid(n, 'abstractNumId'), 'val'), start: {} };
    for (const ov of kids(n, 'lvlOverride')) {
      const s = kid(ov, 'startOverride');
      if (s) o.start[+attr(ov, 'ilvl')] = num(attr(s, 'val'), 1);
    }
    nums[attr(n, 'numId')] = o;
  }
  return { abs, nums };
}
const roman = n => { const t = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']]; let s = ''; for (const [v, r] of t) while (n >= v) { s += r; n -= v; } return s; };
const letters = n => { let s = ''; n = Math.max(1, n); while (n > 0) { n--; s = String.fromCharCode(97 + (n % 26)) + s; n = Math.floor(n / 26); } return s; };
const GREEK = 'αβγδεζηθικλμνξοπρστυφχψω';
function fmtNum(n, fmt) {
  switch (fmt) {
    case 'lowerLetter': return letters(n);
    case 'upperLetter': return letters(n).toUpperCase();
    case 'lowerRoman': return roman(n);
    case 'upperRoman': return roman(n).toUpperCase();
    case 'decimalZero': return String(n).padStart(2, '0');
    case 'none': return '';
    case 'bullet': return '';
    default: if (/greek/i.test(fmt)) return GREEK[(n - 1) % 24]; return String(n);
  }
}
// σύμβολα κουκκίδων από τις γραμματοσειρές Symbol/Wingdings
const BULLET = { '': '•', '': '▪', '': '➢', '': '✓', '': '❖', '': '◦', o: '◦', '': '◦', '': '➔', '': '■', '': '◦', '-': '–' };

// ---------- Περίγραμμα πινάκων ----------
function tableBorders(el) {
  if (!el) return null;
  const o = {};
  for (const side of ['top', 'left', 'bottom', 'right', 'insideH', 'insideV', 'start', 'end']) {
    const b = kid(el, side);
    if (b) {
      const v = attr(b, 'val');
      const key = side === 'start' ? 'left' : side === 'end' ? 'right' : side;
      o[key] = v && v !== 'nil' && v !== 'none' ? { w: Math.max(0.25, num(attr(b, 'sz'), 4) / 8), color: /^[0-9a-f]{6}$/i.test(attr(b, 'color') || '') ? attr(b, 'color') : '000000' } : null;
    }
  }
  return o;
}
function cellMargins(el) {
  if (!el) return null;
  const o = {};
  for (const side of ['top', 'left', 'bottom', 'right', 'start', 'end']) {
    const b = kid(el, side);
    if (b) o[side === 'start' ? 'left' : side === 'end' ? 'right' : side] = num(attr(b, 'w')) / TW;
  }
  return o;
}

// ---------- Γραμματοσειρές ----------
const MONO = /courier|consolas|mono|menlo|lucida console/i;
const SERIF = /times|cambria|georgia|garamond|book|palatino|serif|didot|minion|baskerville|century|constantia|bodoni/i;
function familyOf(name) { if (!name) return 'sans'; if (MONO.test(name)) return 'mono'; if (SERIF.test(name)) return 'serif'; return 'sans'; }
function fontFileOf(fam, b, i) {
  if (fam === 'mono') return b ? 'mono-b.ttf' : 'mono-r.ttf';
  return `${fam}-${b && i ? 'bi' : b ? 'b' : i ? 'i' : 'r'}.ttf`;
}

// ---------- Ανάγνωση του εγγράφου σε «μπλοκ» ----------
function readRels(xml) {
  const m = {};
  if (!xml) return m;
  for (const r of kids(xml.documentElement, 'Relationship')) m[attr(r, 'Id')] = { target: attr(r, 'Target'), mode: attr(r, 'TargetMode') };
  return m;
}

class Reader {
  constructor(files) {
    this.files = files;
    const x = p => files[p] ? parseXml(strFromU8(files[p])) : null;
    this.doc = x('word/document.xml');
    if (!this.doc) throw new Error('Δεν βρέθηκε το περιεχόμενο του εγγράφου (word/document.xml)');
    this.styles = readStyles(x('word/styles.xml'));
    this.numbering = readNumbering(x('word/numbering.xml'));
    this.rels = readRels(x('word/_rels/document.xml.rels'));
    this.counters = {};      // numId → [μετρητές ανά επίπεδο]
    this.chars = {};         // αρχείο γραμματοσειράς → χαρακτήρες
  }
  useChars(file, text) { (this.chars[file] ||= new Set()); for (const c of text) this.chars[file].add(c); }

  section() {
    const body = kid(this.doc.documentElement, 'body');
    const s = kid(body, 'sectPr');
    const sz = kid(s, 'pgSz'), mar = kid(s, 'pgMar');
    let W = num(attr(sz, 'w'), 11906) / TW, H = num(attr(sz, 'h'), 16838) / TW;
    if (attr(sz, 'orient') === 'landscape' && W < H) [W, H] = [H, W];
    const m = k => num(attr(mar, k), 1440) / TW;
    return { W, H, top: Math.max(18, m('top')), bottom: Math.max(18, m('bottom')), left: m('left'), right: m('right') };
  }

  blocks() { return this.readBlocks(kid(this.doc.documentElement, 'body')); }

  readBlocks(el) {
    const out = [];
    for (const c of kids(el)) {
      if (c.localName === 'p') out.push(this.para(c));
      else if (c.localName === 'tbl') out.push(this.table(c));
      else if (c.localName === 'sdt') out.push(...this.readBlocks(kid(c, 'sdtContent')));
      else if (c.localName === 'customXml' || c.localName === 'ins' || c.localName === 'smartTag') out.push(...this.readBlocks(c));
    }
    return out;
  }

  para(p, tableStyle) {
    const own = readPPr(kid(p, 'pPr'));
    const S = this.styles;
    const sid = own.pStyle || S.defaultPara;
    const sc = chain(S.para, sid);
    let pp = mergeP(S.defP, ...sc.map(s => s.p), own);
    let baseR = mergeR(S.defR, tableStyle?.r, ...sc.map(s => s.r));
    // λίστα
    let marker = null;
    const numId = own.numId ?? pp.numId, ilvl = own.ilvl ?? pp.ilvl ?? 0;
    if (numId && numId !== '0' && this.numbering.nums[numId]) {
      const N = this.numbering.nums[numId], A = this.numbering.abs[N.abs] || {}, L = A[ilvl];
      if (L) {
        pp = mergeP(S.defP, ...sc.map(s => s.p), L.p, own);
        const key = N.abs;     // οι λίστες με το ίδιο abstractNum συνεχίζουν την αρίθμηση
        const cnt = (this.counters[key] ||= []);
        if (cnt[ilvl] == null) cnt[ilvl] = (N.start[ilvl] ?? L.start) - 1;
        cnt[ilvl]++;
        cnt.length = ilvl + 1;
        let text;
        if (L.fmt === 'bullet') text = [...L.text].map(ch => BULLET[ch] || (ch.charCodeAt(0) >= 0xf000 ? '•' : ch)).join('') || '•';
        else text = L.text.replace(/%(\d)/g, (_, d) => { const k = +d - 1; const lv = A[k]; return fmtNum(cnt[k] ?? (lv ? lv.start : 1), (lv || L).fmt); });
        marker = { text, r: mergeR(baseR, L.r) };
      }
    }
    // κείμενο
    const runs = [];
    let field = 0;       // μέσα σε κώδικα πεδίου (μέχρι το «separate»)
    const walk = (el, inheritR) => {
      for (const c of kids(el)) {
        const n = c.localName;
        if (n === 'r') {
          const rp = readRPr(kid(c, 'rPr'));
          const cs = rp.rStyle ? chain(S.char, rp.rStyle).map(s => s.r) : [];
          const r = mergeR(baseR, inheritR, ...cs, rp);
          for (const t of kids(c)) {
            const tn = t.localName;
            if (tn === 'fldChar') { const ty = attr(t, 'fldCharType'); if (ty === 'begin') field++; else if (ty === 'separate' || ty === 'end') field = Math.max(0, field - 1); continue; }
            if (field) continue;
            if (tn === 't') runs.push({ text: t.textContent, r });
            else if (tn === 'tab' || tn === 'ptab') runs.push({ tab: true, r });
            else if (tn === 'br' || tn === 'cr') runs.push(attr(t, 'type') === 'page' ? { page: true } : { br: true, r });
            else if (tn === 'sym') { const ch = attr(t, 'char'); runs.push({ text: BULLET[String.fromCharCode(0xf000 + (parseInt(ch, 16) & 0xff))] || '•', r }); }
            else if (tn === 'noBreakHyphen') runs.push({ text: '‑', r });
            else if (tn === 'drawing' || tn === 'pict' || tn === 'object' || tn === 'AlternateContent') this.drawing(t, r, runs, tableStyle);
          }
        } else if (n === 'hyperlink' || n === 'ins' || n === 'smartTag' || n === 'customXml' || n === 'fldSimple' || n === 'bdo' || n === 'dir') walk(c, inheritR);
        else if (n === 'sdt') walk(kid(c, 'sdtContent'), inheritR);
        else if (n === 'AlternateContent') walk(kid(c, 'Choice') || kid(c, 'Fallback'), inheritR);
        else if (n === 'oMath' || n === 'oMathPara') runs.push({ text: c.textContent, r: mergeR(baseR, inheritR, { i: true }) });
      }
    };
    walk(p, null);
    // κενή παράγραφος: ύψος από το μέγεθος του σημαδιού παραγράφου
    const markR = mergeR(baseR, own.rPr);
    return { type: 'p', pp, runs, marker, markR, sectBreak: !!kid(kid(p, 'pPr'), 'sectPr') };
  }

  // εικόνα, ή κείμενο από πλαίσιο κειμένου (μπαίνει στη ροή, κατά προσέγγιση)
  drawing(el, r, runs, tableStyle) {
    const im = this.image(el);
    if (im) { runs.push({ img: im, r }); return; }
    const box = [...el.getElementsByTagName('*')].find(e => e.localName === 'txbxContent');
    if (!box) return;
    for (const p of [...box.children].filter(c => c.localName === 'p')) {
      const inner = this.para(p, tableStyle);
      if (runs.length) runs.push({ br: true, r });
      runs.push(...inner.runs.filter(x => !x.page));
    }
  }

  image(el) {
    // αναζητά a:blip (r:embed) ή v:imagedata (r:id)
    let rid = null, ext = null;
    const all = el.getElementsByTagName('*');
    for (const e of all) {
      if (!rid && e.localName === 'blip') rid = attr(e, 'embed') || attr(e, 'link');
      if (!rid && e.localName === 'imagedata') rid = attr(e, 'id');
      if (!ext && e.localName === 'extent') ext = { w: num(attr(e, 'cx')) / EMU, h: num(attr(e, 'cy')) / EMU };
    }
    if (!ext) {
      const shape = [...all].find(e => e.localName === 'shape') || el;
      const style = attr(shape, 'style') || '';
      const g = k => { const m = style.match(new RegExp(k + '\\s*:\\s*([\\d.]+)(pt|in|px)?')); if (!m) return 0; const v = +m[1]; return m[2] === 'in' ? v * 72 : m[2] === 'px' ? v * 0.75 : v; };
      if (g('width')) ext = { w: g('width'), h: g('height') };
    }
    if (!rid || !this.rels[rid] || this.rels[rid].mode === 'External') return null;
    let t = this.rels[rid].target.replace(/^\//, '');
    const path = t.startsWith('word/') ? t : 'word/' + t.replace(/^\.\//, '');
    const bytes = this.files[path];
    if (!bytes) return null;
    return { bytes, name: path, w: ext?.w || 0, h: ext?.h || 0 };
  }

  table(t, outerStyle) {
    const S = this.styles;
    const tp = kid(t, 'tblPr');
    const sid = attr(kid(tp, 'tblStyle'), 'val') || S.defaultTable;
    const sc = chain(S.table, sid);
    let borders = null, mar = { top: 0, bottom: 0, left: 5.4, right: 5.4 };
    for (const s of sc) { if (s.borders) borders = { ...borders, ...s.borders }; if (s.cellMar) mar = { ...mar, ...s.cellMar }; }
    const own = tableBorders(kid(tp, 'tblBorders')); if (own) borders = { ...borders, ...own };
    const om = cellMargins(kid(tp, 'tblCellMar')); if (om) mar = { ...mar, ...om };
    const styleR = { r: mergeR(...sc.map(s => s.r)), p: mergeP(...sc.map(s => s.p)) };
    const grid = kids(kid(t, 'tblGrid'), 'gridCol').map(g => num(attr(g, 'w')) / TW);
    const ind = num(attr(kid(tp, 'tblInd'), 'w')) / TW;
    const jc = attr(kid(tp, 'jc'), 'val');
    const rows = [];
    for (const tr of kids(t, 'tr')) {
      const trp = kid(tr, 'trPr');
      const hRule = kid(trp, 'trHeight');
      const row = { cells: [], minH: hRule ? num(attr(hRule, 'val')) / TW : 0, exactH: hRule && attr(hRule, 'hRule') === 'exact', header: !!kid(trp, 'tblHeader') };
      const before = num(attr(kid(trp, 'gridBefore'), 'val'), 0);
      if (before) row.cells.push({ span: before, blocks: [], ghost: true });
      for (const tc of kids(tr).filter(c => c.localName === 'tc' || c.localName === 'sdt')) {
        const cell = tc.localName === 'sdt' ? kid(kid(tc, 'sdtContent'), 'tc') : tc;
        if (!cell) continue;
        const cp = kid(cell, 'tcPr');
        const vm = kid(cp, 'vMerge');
        const shd = kid(cp, 'shd'); const fill = attr(shd, 'fill');
        const cb = tableBorders(kid(cp, 'tcBorders'));
        const blocks = [];
        for (const c of kids(cell)) {
          if (c.localName === 'p') blocks.push(this.para(c, styleR));
          else if (c.localName === 'tbl') blocks.push(this.table(c, styleR));
          else if (c.localName === 'sdt') blocks.push(...this.readBlocks(kid(c, 'sdtContent')));
        }
        row.cells.push({
          span: num(attr(kid(cp, 'gridSpan'), 'val'), 1), blocks,
          vmerge: vm ? (attr(vm, 'val') === 'restart' ? 'start' : 'cont') : null,
          fill: fill && /^[0-9a-f]{6}$/i.test(fill) ? fill : null, borders: cb,
          valign: attr(kid(cp, 'vAlign'), 'val') || 'top',
        });
      }
      rows.push(row);
    }
    return { type: 'tbl', grid, rows, borders: borders || {}, mar, ind, jc };
  }
}

// ---------- Στοιχειοθεσία ----------
class Typesetter {
  constructor(reader, fonts) { this.R = reader; this.fonts = fonts; }
  fontFor(r) {
    const file = fontFileOf(familyOf(r.font), !!r.b, !!r.i);
    return { file, font: this.fonts[file] || this.fonts['sans-r.ttf'] };
  }
  // παράγραφος → γραμμές { h, ops } με x από την αριστερή άκρη του πλαισίου
  paragraph(b, width) {
    const pp = b.pp;
    const left = Math.max(-20, pp.left || 0), right = pp.right || 0;
    let first = pp.first || 0;
    const avail = Math.max(20, width - left - right);
    // λέξεις
    const items = [];         // {w, text, r, font, size, space, tab, br, img}
    const pushText = (text, r) => {
      if (r.hidden) return;
      text = text.replace(/\u00ad/g, '');
      if (r.caps) text = text.toUpperCase();
      const size = (r.size || 11) * (r.va === 'superscript' || r.va === 'subscript' ? 0.65 : 1);
      const { font } = this.fontFor(r);
      for (const part of text.split(/( )/)) {
        if (!part) continue;
        if (part === ' ') items.push({ space: true, w: font.widthOfTextAtSize(' ', size), r, font, size });
        else items.push({ text: part, w: font.widthOfTextAtSize(part, size), r, font, size });
      }
    };
    if (b.marker && b.marker.text) {
      const r = b.marker.r;
      const { font } = this.fontFor(r);
      const size = r.size || 11;
      const mw = font.widthOfTextAtSize(b.marker.text, size);
      items.push({ text: b.marker.text, w: mw, r, font, size, marker: true });
      items.push({ tab: true, r, size, font });
    }
    for (const run of b.runs) {
      if (run.page) { items.push({ page: true }); continue; }
      if (run.br) { items.push({ br: true }); continue; }
      if (run.tab) { items.push({ tab: true, r: run.r, size: run.r.size || 11, font: this.fontFor(run.r).font }); continue; }
      if (run.img) {
        let w = run.img.w || 200, h = run.img.h || 150;
        if (w > avail) { h *= avail / w; w = avail; }
        items.push({ img: run.img, w, h, r: run.r });
        continue;
      }
      pushText(run.text, run.r);
    }
    // σε γραμμές
    const lines = [];
    let cur = [], x = first;           // x: θέση από την αριστερή εσοχή
    const flush = last => {
      lines.push({ items: cur, last, x0: lines.length === 0 ? first : 0 });
      cur = []; x = 0;
    };
    for (let k = 0; k < items.length; k++) {
      const it = items[k];
      if (it.page) { flush(true); lines[lines.length - 1].pageAfter = true; continue; }
      if (it.br) { flush(true); continue; }
      if (it.tab) {
        // επόμενη στάση κάθε 36 pt· για λίστες, η αριστερή εσοχή (τέλος της κρεμαστής εσοχής)
        const stop = cur.some(c => c.marker) && x < 0 ? 0 : (Math.floor(x / 36 + 1e-6) + 1) * 36;
        it.w = Math.max(2, stop - x);
        cur.push(it); x += it.w; continue;
      }
      const lim = avail;
      if (!it.space && x + it.w > lim && cur.some(c => !c.space && !c.marker && !c.tab)) {
        while (cur.length && cur[cur.length - 1].space) cur.pop();
        flush(false);
      }
      if (it.space && cur.length === 0 && lines.length) continue;
      // πολύ μεγάλη λέξη: σπάει σε χαρακτήρες
      if (it.text && it.w > lim - Math.min(0, x)) {
        let s = '';
        for (const ch of it.text) {
          const w2 = it.font.widthOfTextAtSize(s + ch, it.size);
          if (x + w2 > avail && s) {
            cur.push({ ...it, text: s, w: it.font.widthOfTextAtSize(s, it.size) }); flush(false); s = ch;
          } else s += ch;
        }
        if (s) { const w2 = it.font.widthOfTextAtSize(s, it.size); cur.push({ ...it, text: s, w: w2 }); x += w2; }
        continue;
      }
      cur.push(it); x += it.w;
    }
    flush(true);
    // ύψος γραμμών
    const out = [];
    const markSize = b.markR?.size || 11;
    lines.forEach((ln, li) => {
      let maxSize = 0, imgH = 0;
      for (const it of ln.items) { if (it.img) imgH = Math.max(imgH, it.h); else if (it.size) maxSize = Math.max(maxSize, it.size / ((it.r?.va === 'superscript' || it.r?.va === 'subscript') ? 0.65 : 1)); }
      if (!maxSize) maxSize = markSize;
      const natural = maxSize * 1.17;
      let lh = natural;
      if (pp.line) {
        if (pp.lineRule === 'exact') lh = pp.line / TW;
        else if (pp.lineRule === 'atLeast') lh = Math.max(natural, pp.line / TW);
        else lh = natural * (pp.line / 240);
      }
      const asc = maxSize * 0.93 + Math.max(0, lh - natural) * 0.8;
      const h = Math.max(lh, imgH + maxSize * 0.25);
      const base = Math.max(asc, imgH);
      // στοίχιση
      const used = ln.items.reduce((s, it) => s + it.w, 0);
      const lineAvail = avail - ln.x0;
      let off = ln.x0, extra = 0;
      const jc = pp.jc;
      if (jc === 'center') off += Math.max(0, (lineAvail - used) / 2);
      else if (jc === 'right' || jc === 'end') off += Math.max(0, lineAvail - used);
      else if ((jc === 'both' || jc === 'distribute') && !ln.last) {
        const spaces = ln.items.filter(it => it.space).length;
        if (spaces) extra = Math.max(0, lineAvail - used) / spaces;
      }
      const ops = [];
      let cx = left + off;
      for (const it of ln.items) {
        if (it.img) ops.push({ t: 'img', x: cx, y: base - it.h, w: it.w, h: it.h, img: it.img });
        else if (it.text) {
          const r = it.r;
          const dy = r.va === 'superscript' ? -maxSize * 0.35 : r.va === 'subscript' ? maxSize * 0.12 : 0;
          if (r.hl) ops.push({ t: 'rect', x: cx, y: base - it.size * 0.95 + dy, w: it.w, h: it.size * 1.2, fill: r.hl });
          ops.push({ t: 'text', x: cx, y: base + dy, text: it.text, font: it.font, size: it.size, color: r.color || null, u: r.u, s: r.strike });
        } else if (it.space && (it.r.u || it.r.strike || it.r.hl)) {
          const r = it.r, w = it.w + extra;
          if (r.hl) ops.push({ t: 'rect', x: cx, y: base - it.size * 0.95, w, h: it.size * 1.2, fill: r.hl });
          if (r.u) ops.push({ t: 'line', x: cx, y: base + it.size * 0.12, w, size: it.size, color: r.color });
        }
        cx += it.w + (it.space ? extra : 0);
      }
      out.push({ h, ops, pageAfter: ln.pageAfter });
    });
    return out;
  }

  // μπλοκ → σειρά από στοιχεία (γραμμές, κενά, γραμμές πίνακα) για τη σελιδοποίηση
  flow(blocks, width) {
    const out = [];
    let prev = null;
    for (const b of blocks) {
      if (b.type === 'p') {
        const pp = b.pp;
        if (pp.pageBreakBefore) out.push({ page: true });
        const same = prev && prev.type === 'p' && pp.contextual && prev.pp.pStyle === pp.pStyle;
        const before = same ? 0 : (pp.before || 0);
        if (before) out.push({ gap: before });
        const lines = this.paragraph(b, width);
        if (pp.bdr && lines.length) {
          const x = pp.left || 0, w = width - x - (pp.right || 0);
          if (pp.bdr.top) lines[0].ops.push({ t: 'hline', x, y: 0, w, b: pp.bdr.top });
          if (pp.bdr.bottom) { const l = lines[lines.length - 1]; l.ops.push({ t: 'hline', x, y: l.h + 2, w, b: pp.bdr.bottom }); l.h += 4; }
        }
        if (pp.shade) { for (const l of lines) l.ops.unshift({ t: 'rect', x: pp.left || 0, y: 0, w: width - (pp.left || 0) - (pp.right || 0), h: l.h, fill: pp.shade }); }
        for (const l of lines) { out.push(l); if (l.pageAfter) out.push({ page: true }); }
        const after = pp.contextual ? 0 : (pp.after || 0);
        if (after) out.push({ gap: after });
        prev = b;
      } else if (b.type === 'tbl') {
        out.push(...this.table(b, width));
        prev = b;
      }
    }
    return out;
  }

  table(t, width) {
    // πλάτη στηλών
    let cols = t.grid.length ? t.grid.slice() : [width];
    const total = cols.reduce((a, b) => a + b, 0) || width;
    const maxW = width - Math.max(0, t.ind);
    if (total > maxW) cols = cols.map(c => c * maxW / total);
    const tw = cols.reduce((a, b) => a + b, 0);
    const x0 = t.jc === 'center' ? (width - tw) / 2 : t.jc === 'right' ? width - tw : Math.max(-20, t.ind);
    const B = t.borders, M = t.mar;
    const rowsOut = [];
    const nRows = t.rows.length;
    t.rows.forEach((row, ri) => {
      let col = 0;
      const cells = [];
      for (const c of row.cells) {
        const span = Math.max(1, c.span);
        const x = x0 + cols.slice(0, col).reduce((a, b) => a + b, 0);
        const w = cols.slice(col, col + span).reduce((a, b) => a + b, 0) || 20;
        col += span;
        const inner = Math.max(10, w - M.left - M.right);
        const items = c.vmerge === 'cont' || c.ghost ? [] : this.flow(c.blocks, inner).filter(it => !it.page);
        // αφαίρεση κενού μετά την τελευταία παράγραφο του κελιού
        while (items.length && items[items.length - 1].gap != null) items.pop();
        const h = items.reduce((s, it) => s + (it.gap ?? it.h ?? 0), 0);
        cells.push({ c, x, w, items, h });
      }
      let rh = Math.max(row.minH, ...cells.map(c => c.h + M.top + M.bottom), 6);
      if (row.exactH && row.minH) rh = row.minH;
      const ops = [];
      for (const cl of cells) {
        if (cl.c.ghost) continue;
        if (cl.c.fill) ops.push({ t: 'rect', x: cl.x, y: 0, w: cl.w, h: rh, fill: cl.c.fill });
        let y = M.top + (cl.c.valign === 'center' ? (rh - M.top - M.bottom - cl.h) / 2 : cl.c.valign === 'bottom' ? rh - M.top - M.bottom - cl.h : 0);
        for (const it of cl.items) {
          if (it.gap != null) { y += it.gap; continue; }
          for (const o of it.ops) ops.push({ ...o, x: o.x + cl.x + M.left, y: o.y + y });
          y += it.h;
        }
        // περιγράμματα: του κελιού, αλλιώς του πίνακα (εξωτερικά / εσωτερικά)
        const cb = cl.c.borders || {};
        const firstCol = cl.x <= x0 + 0.5, lastCol = cl.x + cl.w >= x0 + tw - 0.5;
        const pick = (side, outer, innerKey) => (side in cb ? cb[side] : (outer ? B[side] : B[innerKey]));
        const top = cl.c.vmerge === 'cont' ? null : pick('top', ri === 0, 'insideH');
        const bottom = pick('bottom', ri === nRows - 1, 'insideH');
        const leftB = pick('left', firstCol, 'insideV'), rightB = pick('right', lastCol, 'insideV');
        if (top) ops.push({ t: 'hline', x: cl.x, y: 0, w: cl.w, b: top });
        if (bottom && !(t.rows[ri + 1]?.cells?.find(n => n.vmerge === 'cont') && nextCont(t, ri, cl.x, x0, cols))) ops.push({ t: 'hline', x: cl.x, y: rh, w: cl.w, b: bottom });
        if (leftB) ops.push({ t: 'vline', x: cl.x, y: 0, h: rh, b: leftB });
        if (rightB) ops.push({ t: 'vline', x: cl.x + cl.w, y: 0, h: rh, b: rightB });
      }
      rowsOut.push({ h: rh, ops, row: true });
    });
    return rowsOut;
  }
}
// αν το κελί από κάτω (στην ίδια θέση) συνεχίζει κάθετη συγχώνευση
function nextCont(t, ri, x, x0, cols) {
  const row = t.rows[ri + 1]; if (!row) return false;
  let col = 0;
  for (const c of row.cells) {
    const cx = x0 + cols.slice(0, col).reduce((a, b) => a + b, 0);
    if (Math.abs(cx - x) < 0.5) return c.vmerge === 'cont';
    col += Math.max(1, c.span);
  }
  return false;
}

const hex = h => { const n = parseInt(h || '000000', 16); return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255); };

// εικόνες που δεν δέχεται απευθείας το PDF (gif, bmp, webp, tiff) → PNG μέσω canvas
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

// ---------- Κύρια συνάρτηση ----------
export async function docxToPdf(data, { title } = {}) {
  let files;
  try { files = unzipSync(data); } catch { throw new Error('Το αρχείο δεν είναι έγκυρο έγγραφο Word (.docx)'); }
  const R = new Reader(files);
  const sec = R.section();
  const blocks = R.blocks();

  // χαρακτήρες ανά γραμματοσειρά (για υποσύνολο)
  const collect = bl => {
    for (const b of bl) {
      if (b.type === 'p') {
        const add = (r, text) => { if (!text) return; const f = fontFileOf(familyOf(r.font), !!r.b, !!r.i); R.useChars(f, r.caps ? text.toUpperCase() + text : text); };
        if (b.marker) add(b.marker.r, b.marker.text);
        for (const run of b.runs) if (run.text) add(run.r, run.text); else if (run.tab || run.br) add(run.r || {}, ' ');
        add(b.markR || {}, ' ');
      } else if (b.type === 'tbl') for (const row of b.rows) for (const c of row.cells) collect(c.blocks);
    }
  };
  collect(blocks);

  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setProducer('Papyros για Android');
  doc.setCreator('Papyros για Android');
  if (title) doc.setTitle(title);
  const fonts = {};
  const need = new Set(Object.keys(R.chars)); need.add('sans-r.ttf');
  for (const f of need) {
    const raw = new Uint8Array(await (await fetch('./fonts/' + f)).arrayBuffer());
    const chars = [...(R.chars[f] || [])].join('') + ' ';
    const sub = await subsetFont(raw, chars);
    fonts[f] = await doc.embedFont(sub || raw, { subset: !sub });
  }

  const T = new Typesetter(R, fonts);
  const width = sec.W - sec.left - sec.right;
  const flow = T.flow(blocks, width);

  // σελιδοποίηση
  const pageH = sec.H - sec.top - sec.bottom;
  const pages = [[]];
  let y = 0;
  for (const it of flow) {
    if (it.page) { if (pages[pages.length - 1].length || y > 0) { pages.push([]); y = 0; } continue; }
    if (it.gap != null) { if (y > 0) y += it.gap; continue; }
    if (y + it.h > pageH + 0.5 && y > 0) { pages.push([]); y = 0; }
    pages[pages.length - 1].push({ y, it });
    y += it.h;
  }

  const imgCache = new Map();
  const embedImg = async im => {
    if (imgCache.has(im.name)) return imgCache.get(im.name);
    let out = null;
    const b = im.bytes;
    try {
      if (b[0] === 0xff && b[1] === 0xd8) out = await doc.embedJpg(b);
      else if (b[0] === 0x89 && b[1] === 0x50) out = await doc.embedPng(b);
      else out = await doc.embedPng(await toPngBytes(b));
    } catch { out = null; }        // π.χ. EMF/WMF: δεν εμφανίζονται
    imgCache.set(im.name, out);
    return out;
  };

  for (const items of pages) {
    const page = doc.addPage([sec.W, sec.H]);
    for (const { y: top, it } of items) {
      const Y = v => sec.H - sec.top - top - v;
      const X = v => sec.left + v;
      for (const o of it.ops) {
        if (o.t === 'text') {
          const color = o.color ? hex(o.color) : rgb(0, 0, 0);
          page.drawText(o.text, { x: X(o.x), y: Y(o.y), size: o.size, font: o.font, color });
          const w = o.font.widthOfTextAtSize(o.text, o.size);
          if (o.u) page.drawLine({ start: { x: X(o.x), y: Y(o.y + o.size * 0.12) }, end: { x: X(o.x + w), y: Y(o.y + o.size * 0.12) }, thickness: Math.max(0.5, o.size / 18), color });
          if (o.s) page.drawLine({ start: { x: X(o.x), y: Y(o.y - o.size * 0.3) }, end: { x: X(o.x + w), y: Y(o.y - o.size * 0.3) }, thickness: Math.max(0.5, o.size / 18), color });
        } else if (o.t === 'line') {
          page.drawLine({ start: { x: X(o.x), y: Y(o.y) }, end: { x: X(o.x + o.w), y: Y(o.y) }, thickness: Math.max(0.5, o.size / 18), color: o.color ? hex(o.color) : rgb(0, 0, 0) });
        } else if (o.t === 'rect') {
          page.drawRectangle({ x: X(o.x), y: Y(o.y + o.h), width: o.w, height: o.h, color: hex(o.fill) });
        } else if (o.t === 'hline') {
          page.drawLine({ start: { x: X(o.x), y: Y(o.y) }, end: { x: X(o.x + o.w), y: Y(o.y) }, thickness: o.b.w, color: hex(o.b.color) });
        } else if (o.t === 'vline') {
          page.drawLine({ start: { x: X(o.x), y: Y(o.y) }, end: { x: X(o.x), y: Y(o.y + o.h) }, thickness: o.b.w, color: hex(o.b.color) });
        } else if (o.t === 'img') {
          const im = await embedImg(o.img);
          if (im) page.drawImage(im, { x: X(o.x), y: Y(o.y + o.h), width: o.w, height: o.h });
          else page.drawRectangle({ x: X(o.x), y: Y(o.y + o.h), width: o.w, height: o.h, borderColor: rgb(0.75, 0.75, 0.75), borderWidth: 0.5 });
        }
      }
    }
  }
  return await doc.save();
}
