// Δημιουργία του τελικού PDF: σελίδες, περιστροφές, σχόλια, φόρμες, συμπίεση, εξαγωγές.
import {
  PDFDocument, rgb, degrees, StandardFonts, BlendMode, LineCapStyle,
  pushGraphicsState, popGraphicsState, concatTransformationMatrix,
  PDFName, PDFRawStream, PDFNumber, PDFDict, PDFArray, PDFRef, PDFNull,
  PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList,
} from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { S, DIRS, TEXT, BOX_TYPES, hexToRgb01, proxyOf, totalRot, pdfjsLib, loadLib, fontFile, measureLabel, getTextItems, itemQuad, rotFromDir } from './core.js';
import { marksFor } from './marks.js';
import { removeImagesFromPage } from './images.js';
import { writeExtras, carryAttachments } from './extras.js';
import { loadPdfium, applyNative } from './native.js';
import { isSysFont, sysFontBytes } from './fonts.js';
import { subsetFont } from './subset.js';

const fontBytesCache = {};
async function fontBytes(name) {
  if (!fontBytesCache[name]) {
    const r = await fetch('./fonts/' + name);
    fontBytesCache[name] = new Uint8Array(await r.arrayBuffer());
  }
  return fontBytesCache[name];
}

function col(hex) { const [r, g, b] = hexToRgb01(hex); return rgb(r, g, b); }

function dataUrlToBytes(url) {
  const [head, b64] = url.split(',');
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return { bytes: out, mime: head.slice(5).split(';')[0] };
}

class Ctx {
  constructor(doc) { this.doc = doc; this.fonts = {}; this.images = new Map(); }
  async font(bold, family = 'sans', italic = false, full = false) {
    if (isSysFont(family)) {
      const sk = family + '|' + !!bold + '|' + !!italic;
      if (!this.fonts[sk]) {
        try {
          const f = await sysFontBytes(family, bold, italic);
          if (!f) throw new Error('missing');
          this.doc.registerFontkit(fontkit);
          const sub = await subsetFont(f.bytes, this.chars(family));
          this.fonts[sk] = await this.doc.embedFont(sub || f.bytes, { subset: false });
        } catch (e) { console.warn('sys font', family, e); this.fonts[sk] = await this.font(bold, 'sans', italic); }
      }
      return this.fonts[sk];
    }
    if (!['sans', 'serif', 'mono'].includes(family)) family = 'sans';
    const f0 = fontFile(family, bold, italic), k = f0 + (full ? ':full' : '');
    if (!this.fonts[k]) {
      this.doc.registerFontkit(fontkit);
      const raw = await fontBytes(f0);
      const sub = full ? null : await subsetFont(raw, this.chars(null));
      this.fonts[k] = await this.doc.embedFont(sub || raw, { subset: false });
    }
    return this.fonts[k];
  }
  // χαρακτήρες που θα γραφτούν (για υποσύνολο γραμματοσειράς)· null = όλα τα κείμενα
  chars(family) {
    if (!this.charCache) {
      this.charCache = new Map();
      const add = (k, t) => { if (!this.charCache.has(k)) this.charCache.set(k, new Set()); for (const ch of t || '') this.charCache.get(k).add(ch); };
      for (const p of S.pages) for (const a of p.anns) { if (a.text) { add(a.font || 'sans', a.text); add('*', a.text); } if (a.name) add('*', a.name); if (a.url) add('*', a.url); }
      for (const v of Object.values(S.formValues || {})) add('*', String(v));
      const M = S.marks || {};
      for (const m of Object.values(M)) if (m) for (const v of Object.values(m)) if (typeof v === 'string') add('*', v);
      add('*', 'ΑΒΓΔΕΖΗΘΙΚΛΜΝΞΟΠΡΣΤΥΦΧΨΩαβγδεζηθικλμνξοπρστυφχψωάέήίόύώςABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 -/:()€%,.Σσ' + new Date().toLocaleDateString('el-GR') + (S.fileName || ''));
    }
    return family ? (this.charCache.get(family) || new Set()) : this.charCache.get('*');
  }
  async image(src) {
    if (!this.images.has(src)) {
      const { bytes, mime } = dataUrlToBytes(src);
      this.images.set(src, mime === 'image/png' ? await this.doc.embedPng(bytes) : await this.doc.embedJpg(bytes));
    }
    return this.images.get(src);
  }
}

// Σχεδιάζει τα σχόλια μιας σελίδας στο pdf-lib page
async function drawAnns(page, anns, ctx) {
  for (const a of anns) {
    if (BOX_TYPES.has(a.type)) {
      const { R, D } = DIRS[a.rot || 0];
      const Q = [a.x + a.h * D[0], a.y + a.h * D[1]];
      page.pushOperators(pushGraphicsState(), concatTransformationMatrix(R[0], R[1], -D[0], -D[1], Q[0], Q[1]));
      if (a.angle) {
        const t = a.angle * Math.PI / 180, c = Math.cos(t), sn = Math.sin(t), cx = a.w / 2, cy = a.h / 2;
        page.pushOperators(concatTransformationMatrix(c, sn, -sn, c, cx - c * cx + sn * cy, cy - sn * cx - c * cy));
      }
      await drawBox(page, a, ctx);
      page.pushOperators(popGraphicsState());
    } else if (a.type === 'ink' && a.points.length) {
      const pts = a.points.length === 1 ? [a.points[0], [a.points[0][0] + 0.01, a.points[0][1]]] : a.points;
      const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + (-p[1]).toFixed(2)).join(' ');
      page.drawSvgPath(d, { x: 0, y: 0, borderColor: col(a.color), borderWidth: a.width, borderOpacity: a.opacity ?? 1, borderLineCap: LineCapStyle.Round });
    } else if (a.type === 'measure') {
      const [p1, p2] = a.points;
      const ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) + Math.PI / 2, t = 5;
      const ln = (s, e) => page.drawLine({ start: { x: s[0], y: s[1] }, end: { x: e[0], y: e[1] }, thickness: a.width, color: col(a.color) });
      ln(p1, p2);
      for (const p of [p1, p2]) ln([p[0] - Math.cos(ang) * t, p[1] - Math.sin(ang) * t], [p[0] + Math.cos(ang) * t, p[1] + Math.sin(ang) * t]);
      await drawAnns(page, [measureLabel(a)], ctx);
    } else if ((a.type === 'perimeter' || a.type === 'area') && a.points.length > 1) {
      const pts = a.points;
      const d = pts.map((p, i) => (i ? 'L' : 'M') + p[0].toFixed(2) + ' ' + (-p[1]).toFixed(2)).join(' ') + (a.type === 'area' ? ' Z' : '');
      page.drawSvgPath(d, { x: 0, y: 0, borderColor: col(a.color), borderWidth: a.width || 1, ...(a.type === 'area' ? { color: col(a.color), opacity: 0.12 } : {}), borderOpacity: 1 });
      await drawAnns(page, [measureLabel(a)], ctx);
    } else if (a.type === 'line' || a.type === 'arrow') {
      const [p1, p2] = a.points;
      page.drawLine({ start: { x: p1[0], y: p1[1] }, end: { x: p2[0], y: p2[1] }, thickness: a.width, color: col(a.color), opacity: a.opacity ?? 1, lineCap: LineCapStyle.Round });
      if (a.type === 'arrow') {
        const h = arrowHead(p1, p2, a.width);
        const d = `M${h[0][0]} ${-h[0][1]} L${h[1][0]} ${-h[1][1]} L${h[2][0]} ${-h[2][1]} Z`;
        page.drawSvgPath(d, { x: 0, y: 0, color: col(a.color), opacity: a.opacity ?? 1, borderWidth: 0 });
      }
    }
  }
}

export function arrowHead(p1, p2, w) {
  const ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]);
  const L = Math.max(8, w * 4), spread = 0.45;
  return [p2,
    [p2[0] - L * Math.cos(ang - spread), p2[1] - L * Math.sin(ang - spread)],
    [p2[0] - L * Math.cos(ang + spread), p2[1] - L * Math.sin(ang + spread)]];
}

async function drawBox(page, a, ctx) {
  const { w, h } = a;
  switch (a.type) {
    case 'whiteout':
    case 'imgcover':
      if (a.type === 'imgcover' && a.removed) break;
      page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: col(a.fill || '#ffffff') });
      break;
    case 'underline':
      page.drawLine({ start: { x: 0, y: h * 0.1 }, end: { x: w, y: h * 0.1 }, thickness: Math.max(0.8, h * 0.07), color: col(a.color) });
      break;
    case 'strike':
      page.drawLine({ start: { x: 0, y: h * 0.45 }, end: { x: w, y: h * 0.45 }, thickness: Math.max(0.8, h * 0.07), color: col(a.color) });
      break;
    case 'link': case 'field':
      break;
    case 'redact':
      page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: rgb(0, 0, 0) });
      break;
    case 'highlight':
      page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: col(a.color), opacity: a.opacity ?? 0.4, blendMode: BlendMode.Multiply });
      break;
    case 'rect':
      page.drawRectangle({
        x: 0, y: 0, width: w, height: h,
        color: a.fill ? col(a.fill) : undefined, opacity: a.opacity ?? 1,
        borderColor: a.width > 0 ? col(a.color) : undefined, borderWidth: a.width, borderOpacity: a.opacity ?? 1,
      });
      break;
    case 'ellipse':
      page.drawEllipse({
        x: w / 2, y: h / 2, xScale: w / 2, yScale: h / 2,
        color: a.fill ? col(a.fill) : undefined, opacity: a.opacity ?? 1,
        borderColor: a.width > 0 ? col(a.color) : undefined, borderWidth: a.width, borderOpacity: a.opacity ?? 1,
      });
      break;
    case 'image': {
      const img = await ctx.image(a.src);
      page.drawImage(img, { x: 0, y: 0, width: w, height: h, opacity: a.opacity ?? 1 });
      break;
    }
    case 'stamp': {
      const font = await ctx.font(true);
      const bw = Math.max(1.5, h * 0.06);
      page.drawRectangle({ x: bw / 2, y: bw / 2, width: w - bw, height: h - bw, borderColor: col(a.color), borderWidth: bw, opacity: 0, borderOpacity: 0.9 });
      const size = stampFontSize(a);
      const tw = font.widthOfTextAtSize(a.text, size);
      page.drawText(a.text, { x: (w - tw) / 2, y: h / 2 - size * 0.35, size, font, color: col(a.color), opacity: 0.9 });
      break;
    }
    case 'text': {
      if (a.bg) {
        page.drawRectangle({ x: 0, y: 0, width: w, height: h, color: col(a.bg), borderColor: col(shade(a.bg)), borderWidth: 0.75 });
      }
      const font = await ctx.font(a.bold, a.font, a.italic);
      const off = a.bg ? 3 : 0;
      const lines = (a.text || '').split('\n');
      lines.forEach((line, i) => {
        if (!line) return;
        const base = TEXT.pad + off + a.size * TEXT.asc + i * a.size * TEXT.lh;
        page.drawText(line, { x: TEXT.pad + off, y: h - base, size: a.size, font, color: col(a.color), opacity: a.opacity ?? 1 });
      });
      break;
    }
  }
}
export function stampFontSize(a) { return Math.min(a.h * 0.55, (a.w * 0.85) / Math.max(1, a.text.length * 0.68)); }
export function shade(hex) {
  const [r, g, b] = hexToRgb01(hex).map(v => v * 255 * 0.8);
  return '#' + [r, g, b].map(v => Math.round(v).toString(16).padStart(2, '0')).join('');
}

// Συμπλήρωση πεδίων φόρμας
async function applyForm(doc, values, ctx, flatten) {
  let form;
  try { form = doc.getForm(); } catch { return; }
  const fields = form.getFields();
  if (!fields.length) return;
  for (const [name, val] of Object.entries(values || {})) {
    let f; try { f = form.getField(name); } catch { continue; }
    try {
      if (f instanceof PDFTextField) f.setText(String(val ?? ''));
      else if (f instanceof PDFCheckBox) val ? f.check() : f.uncheck();
      else if (f instanceof PDFDropdown) f.select(val);
      else if (f instanceof PDFOptionList) f.select(val);
      else if (f instanceof PDFRadioGroup) { if (val) f.select(val); }
    } catch (e) { console.warn('form field', name, e); }
  }
  try { form.updateFieldAppearances(await ctx.font(false, 'sans', false, true)); } catch (e) { console.warn('appearances', e); }
  if (flatten) { try { form.flatten({ updateFieldAppearances: false }); } catch (e) { console.warn('flatten', e); } }
}

// Μετά την απόκρυψη η σελίδα είναι εικόνα· ξαναβάζουμε αόρατο όλο το κείμενο εκτός από τα κρυμμένα σημεία,
// ώστε η σελίδα να μένει αναζητήσιμη και αντιγράψιμη.
async function keepTextExcept(pg, page, redacts, ctx) {
  const bb = a => {
    const { R, D } = DIRS[a.rot || 0];
    const pts = [[0, 0], [a.w, 0], [0, a.h], [a.w, a.h]].map(([lx, ly]) => [a.x + lx * R[0] + ly * D[0], a.y + lx * R[1] + ly * D[1]]);
    return [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
  };
  const boxes = redacts.map(bb);
  const hits = q => { const b = bb(q); return boxes.some(r => !(b[2] <= r[0] || b[0] >= r[2] || b[3] <= r[1] || b[1] >= r[3])); };
  const font = await ctx.font(false, 'sans', false, true);
  for (const it of await getTextItems(page)) {
    const n = it.str.length;
    if (!n) continue;
    const rot = rotFromDir(it.dir);
    const runs = [];
    let start = null;
    for (let c = 0; c <= n; c++) {
      const ok = c < n && !hits(itemQuad(it, c, c + 1));
      if (ok && start === null) start = c;
      if (!ok && start !== null) { runs.push([start, c]); start = null; }
    }
    for (const [a, b] of runs) {
      const sub = it.str.slice(a, b);
      if (!sub.trim()) continue;
      const off = it.w * a / n;
      const target = it.w * (b - a) / n;
      const size = Math.max(2, Math.min(it.size * 1.1, target / (font.widthOfTextAtSize(sub, 1) || 1)));
      try { pg.drawText(sub, { x: it.x + off * it.dir[0], y: it.y + off * it.dir[1], size, font, opacity: 0, rotate: degrees(rot) }); } catch { }
    }
  }
}

// Αποδίδει μια σελίδα ως εικόνα (για κλειδωμένα αρχεία ή απόκρυψη). redacts: πλαίσια σε χώρο PDF.
async function renderPageImage(page, redacts = [], scale = 2.6) {
  const proxy = proxyOf(page);
  const vp = proxy.getViewport({ scale, rotation: 0 });
  const c = document.createElement('canvas');
  c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await proxy.render({ canvasContext: g, viewport: vp }).promise;
  g.fillStyle = '#000';
  for (const r of redacts) {
    const pts = [[0, 0], [r.w, 0], [0, r.h], [r.w, r.h]].map(([lx, ly]) => {
      const { R, D } = DIRS[r.rot || 0];
      return vp.convertToViewportPoint(r.x + lx * R[0] + ly * D[0], r.y + lx * R[1] + ly * D[1]);
    });
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    g.fillRect(Math.min(...xs) - 1, Math.min(...ys) - 1, Math.max(...xs) - Math.min(...xs) + 2, Math.max(...ys) - Math.min(...ys) + 2);
  }
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.9));
  c.width = c.height = 0;
  return new Uint8Array(await blob.arrayBuffer());
}
async function rasterPage(page, doc, index, redacts) {
  const proxy = proxyOf(page);
  const img = await doc.embedJpg(await renderPageImage(page, redacts));
  const [x0, y0, x1, y1] = proxy.view;
  const p = doc.insertPage(index, [x1 - x0, y1 - y0]);
  p.setMediaBox(x0, y0, x1 - x0, y1 - y0);
  p.drawImage(img, { x: x0, y: y0, width: x1 - x0, height: y1 - y0 });
  return p;
}

function setMeta(doc, meta) {
  if (!meta) return;
  if (meta.title != null) doc.setTitle(meta.title);
  if (meta.author != null) doc.setAuthor(meta.author);
  if (meta.subject != null) doc.setSubject(meta.subject);
  if (meta.keywords != null) doc.setKeywords(meta.keywords.split(/[,;]/).map(s => s.trim()).filter(Boolean));
}

// Αφαίρεση μεταδεδομένων, συνημμένων και σεναρίων
function sanitizeDoc(doc) {
  const ctx = doc.context;
  const cat = doc.catalog;
  for (const k of ['Metadata', 'OpenAction', 'AA', 'PieceInfo', 'Threads', 'SpiderInfo']) cat.delete(PDFName.of(k));
  const names = ctx.lookup(cat.get(PDFName.of('Names')));
  if (names instanceof PDFDict) for (const k of ['EmbeddedFiles', 'JavaScript']) names.delete(PDFName.of(k));
  for (const p of doc.getPages()) {
    p.node.delete(PDFName.of('PieceInfo'));
    p.node.delete(PDFName.of('AA'));
    const annots = p.node.Annots();
    if (annots) {
      for (let i = annots.size() - 1; i >= 0; i--) {
        const an = ctx.lookup(annots.get(i));
        const st = an?.get?.(PDFName.of('Subtype'))?.toString();
        if (st === '/FileAttachment' || st === '/Sound' || st === '/Movie' || st === '/RichMedia') annots.remove(i);
      }
    }
  }
  const info = ctx.lookup(ctx.trailerInfo.Info);
  if (info instanceof PDFDict) for (const k of [...info.keys()]) info.delete(k);
  doc.setProducer('');
  doc.setCreator('');
}

/**
 * Φτιάχνει τα bytes του τελικού PDF.
 * opts.pages: υποσύνολο σελίδων (εξαγωγή) · opts.compress · opts.forceNew · opts.noSecurity
 */
// Ορθογώνιο (σε χώρο PDF) που καλύπτει ένα πλαίσιο σχολίου
function annBBox(a) {
  const { R, D } = DIRS[a.rot || 0];
  const pts = [[0, 0], [a.w, 0], [0, a.h], [a.w, a.h]].map(([lx, ly]) => [a.x + lx * R[0] + ly * D[0], a.y + lx * R[1] + ly * D[1]]);
  return [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
}
const near = (a, b) => Math.abs(a - b) < 0.05;

// Πρώτο πέρασμα με τη μηχανή PDFium: αλλάζει το κείμενο και κάνει απόκρυψη μέσα στο ίδιο το περιεχόμενο.
// Επιστρέφει { bytes: Map(srcId → νέα bytes), results: Map(κλειδί → αποτέλεσμα) }
async function nativePrepass(pages) {
  const out = { bytes: new Map(), results: new Map() };
  if (S.nativeEngine === false) return out;
  const uses = new Map();
  for (const p of pages) uses.set(p.src + ':' + p.idx, (uses.get(p.src + ':' + p.idx) || 0) + 1);
  const bySrc = new Map();
  for (const p of pages) {
    const src = S.sources[p.src];
    if (!src.libOk || uses.get(p.src + ':' + p.idx) !== 1) continue;
    const edits = [];
    for (const c of p.anns) {
      if (c.type !== 'whiteout' || !c.nativeFor || !c.native) continue;
      const a = p.anns.find(x => x.id === c.nativeFor && x.type === 'text');
      const st = c.native.style;
      const keepStyle = !!a && !a.bg && !a.angle && (a.opacity ?? 1) === 1 && a.size === st.size && a.color === st.color
        && !!a.bold === !!st.bold && !!a.italic === !!st.italic && a.font === st.font && (a.rot || 0) === (st.rot || 0) && near(a.x, st.x) && near(a.y, st.y);
      edits.push({ key: 'E:' + c.id, bbox: c.native.bbox, band: c.native.band, str: c.native.str, text: a ? a.text : null, keepStyle });
    }
    const redacts = p.anns.filter(a => a.type === 'redact').map(a => ({ key: 'R:' + a.id, rect: annBBox(a) }));
    if (!edits.length && !redacts.length) continue;
    if (!bySrc.has(p.src)) bySrc.set(p.src, []);
    bySrc.get(p.src).push({ index: p.idx, edits, redacts });
  }
  if (!bySrc.size) return out;
  let m;
  try { m = await loadPdfium(); } catch (e) { console.warn('pdfium', e); return out; }
  for (const [sid, jobs] of bySrc) {
    const src = S.sources[sid];
    try {
      let bytes = src.bytes, password = src.password;
      const rIdx = jobs.filter(j => j.redacts.length).map(j => j.index);
      if (rIdx.length) { bytes = await isolateImages(src, rIdx); password = undefined; }
      const r = await applyNative(m, bytes, password, jobs, encodeJpeg);
      if (!r.bytes) continue;
      await PDFDocument.load(r.bytes, { updateMetadata: false }); // έλεγχος ότι το pdf-lib το διαβάζει
      out.bytes.set(Number(sid), r.bytes);
      for (const [k, v] of r.results) out.results.set(k, v);
    } catch (e) { console.warn('native', e); }
  }
  return out;
}

// Η απόκρυψη αλλάζει τα εικονοστοιχεία των εικόνων· αν μια εικόνα χρησιμοποιείται και σε άλλες σελίδες,
// η σελίδα παίρνει δικό της αντίγραφο ώστε οι άλλες σελίδες να μείνουν ανέπαφες.
async function isolateImages(src, idxs) {
  const d = await loadLib(src);
  const ctx = d.context;
  const XO = PDFName.of('XObject'), RES = PDFName.of('Resources');
  const cloneX = (res, depth) => {
    const xo = res.lookup(XO);
    if (!(xo instanceof PDFDict)) return;
    const nx = xo.clone(ctx);
    for (const [k, v] of xo.entries()) {
      const obj = ctx.lookup(v);
      if (!obj || !obj.dict) continue;
      const c = obj.clone(ctx);
      if (c.dict.lookup(PDFName.of('Subtype')) === PDFName.of('Form') && depth < 4) {
        const r = c.dict.lookup(RES);
        if (r instanceof PDFDict) { const nr = r.clone(ctx); cloneX(nr, depth + 1); c.dict.set(RES, nr); }
      }
      nx.set(k, ctx.register(c));
    }
    res.set(XO, nx);
  };
  const pgs = d.getPages();
  for (const i of idxs) {
    const node = pgs[i]?.node;
    const res = node?.Resources();
    if (!res) continue;
    const nr = res.clone(ctx);
    cloneX(nr, 0);
    node.set(RES, nr);
  }
  return d.save({ useObjectStreams: false, updateFieldAppearances: false });
}
async function encodeJpeg(rgba, w, h) {
  const c = new OffscreenCanvas(w, h);
  c.getContext('2d').putImageData(new ImageData(rgba, w, h), 0, 0);
  const blob = await c.convertToBlob({ type: 'image/jpeg', quality: 0.9 });
  return new Uint8Array(await blob.arrayBuffer());
}

// Νέα σειρά σελίδων: ξαναγράφει το δέντρο σελίδων (επίπεδο), κρατώντας τις κληρονομούμενες ιδιότητες
function setPageOrder(doc, pages) {
  const C = doc.context;
  const N = k => PDFName.of(k);
  for (const pg of pages) {
    const leaf = pg.node;
    for (const k of ['Resources', 'MediaBox', 'CropBox', 'Rotate']) {
      if (leaf.get(N(k))) continue;
      const v = leaf.getInheritableAttribute(N(k));
      if (v) leaf.set(N(k), v);
    }
  }
  const pagesRef = doc.catalog.get(N('Pages'));
  const root = doc.catalog.Pages();
  root.set(N('Kids'), C.obj(pages.map(p => p.ref)));
  root.set(N('Count'), C.obj(pages.length));
  for (const pg of pages) pg.node.set(N('Parent'), pagesRef);
  doc.pageCache.invalidate();
}

export async function buildPdf(opts = {}) {
  const pages = opts.pages || S.pages;
  if (!pages.length) throw new Error('Δεν υπάρχουν σελίδες');
  const nat = await nativePrepass(pages);
  const first = S.sources[pages[0].src];
  const singleSrc = pages.every(p => p.src === pages[0].src) && first.libOk;
  const usedAll = singleSrc && new Set(pages.map(p => p.idx)).size === first.proxies.length;
  let doc, ctx;
  const outPages = [];

  if (usedAll && !opts.forceNew) {
    // Επεξεργασία «επί τόπου»: κρατά σελιδοδείκτες, φόρμες, μεταδεδομένα
    doc = await loadLib(first, nat.bytes.get(first.id));
    ctx = new Ctx(doc);
    if (first.id === 0) await applyForm(doc, S.formValues, ctx, false);
    const orig = doc.getPages();
    const seen = new Set();
    const identity = pages.length === orig.length && pages.every((p, i) => p.idx === i);
    for (const p of pages) {
      if (!seen.has(p.idx)) { seen.add(p.idx); outPages.push(orig[p.idx]); }
      else { const [cp] = await doc.copyPages(doc, [p.idx]); outPages.push(cp); }
    }
    if (!identity) setPageOrder(doc, outPages);
  } else {
    doc = await PDFDocument.create();
    ctx = new Ctx(doc);
    const libDocs = {};
    for (const p of pages) {
      const src = S.sources[p.src];
      if (src.libOk && !libDocs[p.src]) {
        const d = await loadLib(src, nat.bytes.get(src.id));
        await applyForm(d, src.id === 0 ? S.formValues : {}, new Ctx(d), true);
        libDocs[p.src] = d;
        if (src.id === first.id) {
          try {
            const t = d.getTitle(); if (t) doc.setTitle(t);
            const au = d.getAuthor(); if (au) doc.setAuthor(au);
          } catch { }
        }
      }
    }
    const copied = new Map();
    for (const [sid, d] of Object.entries(libDocs)) {
      const idxs = [...new Set(pages.filter(p => p.src == sid).map(p => p.idx))];
      const cps = await doc.copyPages(d, idxs);
      idxs.forEach((ix, k) => copied.set(sid + ':' + ix, cps[k]));
    }
    const usedOnce = new Set();
    for (const p of pages) {
      const key = p.src + ':' + p.idx;
      let pg;
      if (!S.sources[p.src].libOk) { pg = await rasterPage(p, doc, doc.getPageCount(), []); outPages.push(pg); continue; }
      if (!usedOnce.has(key)) { pg = copied.get(key); usedOnce.add(key); }
      else { [pg] = await doc.copyPages(libDocs[p.src], [p.idx]); }
      doc.addPage(pg);
      outPages.push(pg);
    }
  }

  const total = pages.length;
  for (let i = 0; i < pages.length; i++) {
    const p = pages[i];
    let pg = outPages[i];
    // πραγματική απόκρυψη: η σελίδα ξαναφτιάχνεται ως εικόνα χωρίς το κρυμμένο περιεχόμενο
    const redacts = p.anns.filter(a => a.type === 'redact');
    const nativeRedact = redacts.length > 0 && redacts.every(a => nat.results.get('R:' + a.id) === 'redacted');
    if (redacts.length && !nativeRedact) {
      const np = await rasterPage(p, doc, i, redacts);
      doc.removePage(i + 1);
      pg = outPages[i] = np;
      await keepTextExcept(pg, p, redacts, ctx);
    }
    // αφαίρεση εικόνων που μετακινήθηκαν/διαγράφηκαν
    const covers = p.anns.filter(a => a.type === 'imgcover' && a.removal && !a.removal.inForm);
    // κείμενο που άλλαξε μέσα στο PDF: δεν χρειάζεται κάλυμμα (και ούτε νέο κείμενο όταν γράφτηκε με την ίδια γραμματοσειρά)
    let anns = p.anns.filter(a => {
      if (redacts.length && !nativeRedact) return true; // η σελίδα έγινε εικόνα από το αρχικό: χρειάζονται τα καλύμματα
      if (a.type === 'whiteout' && a.nativeFor && nat.results.has('E:' + a.id)) return false;
      if (a.type === 'text') {
        const c = p.anns.find(x => x.nativeFor === a.id);
        if (c && nat.results.get('E:' + c.id) === 'full') return false;
      }
      return true;
    });
    if (covers.length && (!redacts.length || nativeRedact)) {
      const ok = removeImagesFromPage(pg, covers.map(c => c.removal));
      anns = anns.map(a => { const k = covers.indexOf(a); return k >= 0 && ok[k] ? { ...a, removed: true } : a; });
    }
    pg.setRotation(degrees(totalRot(p)));
    if (p.crop) {
      const c = p.crop;
      pg.setCropBox(c.x1, c.y1, c.x2 - c.x1, c.y2 - c.y1);
    }
    if (p.ocr && p.ocr.length) {
      const font = await ctx.font(false, 'sans', false, true);
      const rb = redacts.map(annBBox);
      for (const w of p.ocr) {
        if (rb.some(r => !(w.x2 <= r[0] || w.x1 >= r[2] || w.y2 <= r[1] || w.y1 >= r[3]))) continue;
        const wpt = font.widthOfTextAtSize(w.t, 1) || 1;
        const size = Math.max(2, Math.min((w.y2 - w.y1) * 1.15, (w.x2 - w.x1) / wpt));
        try { pg.drawText(w.t, { x: w.x1, y: w.base, size, font, opacity: 0 }); } catch { }
      }
    }
    const mk = marksFor(p, i, total);
    const all = [...mk.filter(m => m.isBg), ...anns.filter(a => a.type !== 'redact' || nativeRedact), ...mk.filter(m => !m.isBg)];
    if (all.length) await drawAnns(pg, all, ctx);
  }
  if (!opts.forceNew && !(usedAll && !opts.forceNew) && first.libOk) await carryAttachments(doc, first);
  await writeExtras(doc, pages, outPages, ctx);
  setMeta(doc, S.meta);
  doc.setProducer('Papyros');
  doc.setModificationDate(new Date());
  if (S.sanitize && !opts.keepMeta) sanitizeDoc(doc);
  if (opts.compress) await compressImages(doc, opts.compress);
  await doc.flush();
  try { compactRefs(doc); } catch (e) { console.warn('compact', e); }
  if (S.security && !opts.noSecurity && (S.security.userPassword || S.security.ownerPassword)) {
    const sec = S.security;
    doc.encrypt({
      userPassword: sec.userPassword || '',
      ownerPassword: sec.ownerPassword || sec.userPassword || Math.random().toString(36).slice(2) + Date.now(),
      permissions: sec.permissions,
    });
  }
  return await doc.save({ useObjectStreams: true, updateFieldAppearances: false });
}

// Κρατά μόνο τα αντικείμενα που χρησιμοποιούνται και τα αριθμεί ξανά χωρίς κενά
function compactRefs(doc) {
  const ctx = doc.context;
  const all = new Map(ctx.enumerateIndirectObjects().map(([ref, obj]) => [ref.tag, [ref, obj]]));
  const reach = new Set();
  const visit = o => {
    const stack = [o];
    const seenObj = new Set();
    while (stack.length) {
      const x = stack.pop();
      if (x instanceof PDFRef) {
        if (reach.has(x.tag) || !all.has(x.tag)) continue;
        reach.add(x.tag);
        stack.push(all.get(x.tag)[1]);
        continue;
      }
      if (!x || typeof x !== 'object' || seenObj.has(x)) continue;
      seenObj.add(x);
      if (x instanceof PDFDict) for (const [, v] of x.entries()) stack.push(v);
      else if (x instanceof PDFArray) for (let i = 0; i < x.size(); i++) stack.push(x.get(i));
      else if (x.dict instanceof PDFDict) stack.push(x.dict);
    }
  };
  const t = ctx.trailerInfo;
  for (const k of ['Root', 'Info', 'Encrypt']) if (t[k]) visit(t[k]);
  const entries = [...all.values()].filter(([ref]) => reach.has(ref.tag));
  const map = new Map();
  entries.forEach(([ref], i) => map.set(ref.tag, PDFRef.of(i + 1, 0)));
  const seen = new Set();
  const fix = o => {
    if (o instanceof PDFRef) return map.get(o.tag) || PDFNull;
    if (!o || typeof o !== 'object' || seen.has(o)) return o;
    seen.add(o);
    if (o instanceof PDFDict) { for (const [k, v] of o.entries()) o.set(k, fix(v)); }
    else if (o instanceof PDFArray) { for (let i = 0; i < o.size(); i++) o.set(i, fix(o.get(i))); }
    else if (o.dict instanceof PDFDict) fix(o.dict);
    return o;
  };
  const fixed = entries.map(([ref, obj]) => [map.get(ref.tag), fix(obj)]);
  ctx.indirectObjects = new Map();
  for (const [ref, obj] of fixed) ctx.assign(ref, obj);
  ctx.largestObjectNumber = fixed.length;
  for (const k of ['Root', 'Info', 'Encrypt']) if (t[k] instanceof PDFRef) t[k] = map.get(t[k].tag);
}

// ---------- Συμπίεση ----------
export const COMPRESS_LEVELS = {
  light: { label: 'Ελαφριά – χωρίς απώλειες', images: false },
  medium: { label: 'Μέτρια – εικόνες καλής ποιότητας', images: true, maxPx: 2000, q: 0.72 },
  strong: { label: 'Ισχυρή – μικρότερο αρχείο', images: true, maxPx: 1300, q: 0.55 },
  max: { label: 'Μέγιστη – σελίδες ως εικόνες (χάνεται το επιλέξιμο κείμενο)', raster: true, dpi: 110, q: 0.6 },
};

function nameOf(o) { return o instanceof PDFName ? o.asString() : null; }

async function compressImages(doc, level) {
  const L = COMPRESS_LEVELS[level];
  if (!L || !L.images) return;
  const ctxObj = doc.context;
  for (const [ref, obj] of ctxObj.enumerateIndirectObjects()) {
    if (!(obj instanceof PDFRawStream)) continue;
    const dict = obj.dict;
    if (nameOf(dict.get(PDFName.of('Subtype'))) !== '/Image') continue;
    let filter = dict.get(PDFName.of('Filter'));
    if (filter instanceof PDFArray) { if (filter.size() !== 1) continue; filter = filter.get(0); }
    if (nameOf(filter) !== '/DCTDecode') continue;
    if (dict.get(PDFName.of('ImageMask'))) continue;
    let cs = dict.get(PDFName.of('ColorSpace'));
    cs = ctxObj.lookup(cs);
    let ok = false;
    const csn = nameOf(cs);
    if (csn === '/DeviceRGB' || csn === '/DeviceGray') ok = true;
    else if (cs instanceof PDFArray && nameOf(cs.get(0)) === '/ICCBased') {
      const icc = ctxObj.lookup(cs.get(1));
      const n = icc?.dict?.get(PDFName.of('N'));
      if (n instanceof PDFNumber && (n.asNumber() === 3 || n.asNumber() === 1)) ok = true;
    }
    if (!ok) continue;
    const bytes = obj.contents;
    if (bytes.length < 30000) continue;
    try {
      const bmp = await createImageBitmap(new Blob([bytes], { type: 'image/jpeg' }));
      const k = Math.min(1, L.maxPx / Math.max(bmp.width, bmp.height));
      const w = Math.max(1, Math.round(bmp.width * k)), h = Math.max(1, Math.round(bmp.height * k));
      const c = document.createElement('canvas');
      c.width = w; c.height = h;
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, w, h);
      g.drawImage(bmp, 0, 0, w, h);
      bmp.close?.();
      const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', L.q));
      const nb = new Uint8Array(await blob.arrayBuffer());
      if (nb.length >= bytes.length * 0.95) continue;
      const nd = PDFDict.withContext(ctxObj);
      for (const [k2, v] of dict.entries()) nd.set(k2, v);
      nd.set(PDFName.of('Width'), PDFNumber.of(w));
      nd.set(PDFName.of('Height'), PDFNumber.of(h));
      nd.set(PDFName.of('BitsPerComponent'), PDFNumber.of(8));
      nd.set(PDFName.of('ColorSpace'), PDFName.of('DeviceRGB'));
      nd.set(PDFName.of('Filter'), PDFName.of('DCTDecode'));
      nd.set(PDFName.of('Length'), PDFNumber.of(nb.length));
      nd.delete(PDFName.of('DecodeParms'));
      nd.delete(PDFName.of('Decode'));
      ctxObj.assign(ref, PDFRawStream.of(nd, nb));
    } catch (e) { console.warn('compress image', e); }
  }
}

// Μέγιστη συμπίεση: κάθε σελίδα γίνεται εικόνα JPEG
export async function rasterizePdf(bytes, dpi, q, onProgress) {
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  const out = await PDFDocument.create();
  for (let i = 1; i <= pdf.numPages; i++) {
    onProgress?.(i, pdf.numPages);
    const pg = await pdf.getPage(i);
    const vp1 = pg.getViewport({ scale: 1 });
    const vp = pg.getViewport({ scale: dpi / 72 });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise;
    const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', q));
    const img = await out.embedJpg(new Uint8Array(await blob.arrayBuffer()));
    const p = out.addPage([vp1.width, vp1.height]);
    p.drawImage(img, { x: 0, y: 0, width: vp1.width, height: vp1.height });
    c.width = c.height = 0;
  }
  pdf.destroy();
  out.setProducer('Papyros');
  return await out.save();
}

// ---------- Εξαγωγές ----------
export async function renderPdfPages(bytes, dpi, type, q, onPage) {
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  for (let i = 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i);
    const vp = pg.getViewport({ scale: dpi / 72 });
    const c = document.createElement('canvas');
    c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
    const g = c.getContext('2d');
    g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
    await pg.render({ canvasContext: g, viewport: vp }).promise;
    const blob = await new Promise(r => c.toBlob(r, type, q));
    await onPage(i, pdf.numPages, blob, c);
    c.width = c.height = 0;
  }
  pdf.destroy();
}

// Γραμμές κειμένου ανά σελίδα (για Word / TXT)
export async function extractLines(bytes) {
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  const result = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i);
    const vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    const items = tc.items.filter(it => it.str && it.str.trim() !== '' || it.str === ' ').map(it => {
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      const size = Math.hypot(it.transform[2], it.transform[3]);
      const fname = (tc.styles[it.fontName]?.fontFamily || '') + ' ' + it.fontName;
      const fam = tc.styles[it.fontName]?.fontFamily || '';
      return { str: it.str, x, y, w: it.width, size, bold: /bold|black|heavy/i.test(fname), serif: /serif/i.test(fam) && !/sans/i.test(fam), mono: /mono/i.test(fam) };
    });
    items.sort((a, b) => (Math.abs(a.y - b.y) < Math.max(2, Math.min(a.size, b.size) * 0.4) ? a.x - b.x : a.y - b.y));
    const lines = [];
    for (const it of items) {
      const last = lines[lines.length - 1];
      if (last && Math.abs(last.y - it.y) < Math.max(2, Math.min(last.size, it.size) * 0.4)) {
        const gap = it.x - last.endX;
        if (gap > it.size * 0.25 && !last.text.endsWith(' ') && !it.str.startsWith(' ')) last.text += ' ';
        last.text += it.str; last.endX = it.x + it.w; last.size = Math.max(last.size, it.size);
        last.bold = last.bold && it.bold;
      } else {
        lines.push({ text: it.str, y: it.y, x: it.x, endX: it.x + it.w, size: it.size, bold: it.bold, serif: it.serif, mono: it.mono, gapBefore: last ? it.y - last.y : 0 });
      }
    }
    result.push({ width: vp.width, height: vp.height, lines });
  }
  pdf.destroy();
  return result;
}

export async function toDocx(bytes, mode = 'flow') {
  if (mode === 'layout') return toDocxLayout(bytes);
  const { Document, Packer, Paragraph, TextRun, PageBreak } = await import('docx');
  const pages = await extractLines(bytes);
  const children = [];
  pages.forEach((pg, pi) => {
    const sizes = pg.lines.map(l => l.size).sort((a, b) => a - b);
    const body = sizes[Math.floor(sizes.length / 2)] || 11;
    // ενοποίηση διαδοχικών γραμμών σε παραγράφους
    let para = null;
    const flush = () => { if (para) children.push(para.build()); para = null; };
    pg.lines.forEach((l, i) => {
      const isHeading = l.size > body * 1.2;
      const bigGap = l.gapBefore > l.size * 1.7;
      if (!para || bigGap || isHeading || para.heading || Math.abs(para.size - l.size) > 1) {
        flush();
        para = {
          size: l.size, heading: isHeading, runs: [], indent: Math.max(0, l.x - 50),
          build() {
            return new Paragraph({
              spacing: { after: 120 },
              children: this.runs.map(r => new TextRun({ text: r.text, bold: r.bold || this.heading, size: Math.round(Math.max(8, Math.min(48, r.size)) * 2), font: 'Calibri' })),
            });
          },
        };
        para.runs.push({ text: l.text, bold: l.bold, size: l.size });
      } else {
        const prev = para.runs[para.runs.length - 1];
        const joinChar = prev.text.endsWith('-') ? '' : ' ';
        if (joinChar === '') prev.text = prev.text.slice(0, -1);
        para.runs.push({ text: joinChar + l.text, bold: l.bold, size: l.size });
      }
    });
    flush();
    if (pi < pages.length - 1) children.push(new Paragraph({ children: [new PageBreak()] }));
  });
  if (!children.length) children.push(new Paragraph({ children: [new TextRun('(Δεν βρέθηκε κείμενο — ίσως το PDF είναι σκαναρισμένο.)')] }));
  const doc = new Document({ creator: 'Papyros', sections: [{ properties: {}, children }] });
  const blob = await Packer.toBlob(doc);
  return new Uint8Array(await blob.arrayBuffer());
}

// Word «όπως το PDF»: κάθε γραμμή στη θέση της (πλαίσια), οι εικόνες στη θέση τους, ίδιο μέγεθος σελίδας
async function pageImages(pg, vp) {
  const ol = await pg.getOperatorList();
  const O = pdfjsLib.OPS;
  const mulM = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3], A[4] * B[0] + A[5] * B[2] + B[4], A[4] * B[1] + A[5] * B[3] + B[5]];
  let ctm = [1, 0, 0, 1, 0, 0]; const stack = []; const out = [];
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], a = ol.argsArray[i];
    if (fn === O.save) stack.push(ctm); else if (fn === O.restore) ctm = stack.pop() || ctm;
    else if (fn === O.transform) ctm = mulM(a, ctm);
    else if (fn === O.paintFormXObjectBegin) { stack.push(ctm); if (a[0]) ctm = mulM(a[0], ctm); }
    else if (fn === O.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (fn === O.paintImageXObject || fn === O.paintInlineImageXObject || fn === O.paintImageMaskXObject) {
      const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => vp.convertToViewportPoint(ctm[0] * x + ctm[2] * y + ctm[4], ctm[1] * x + ctm[3] * y + ctm[5]));
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      const b = { x1: Math.max(0, Math.min(...xs)), y1: Math.max(0, Math.min(...ys)), x2: Math.min(vp.width, Math.max(...xs)), y2: Math.min(vp.height, Math.max(...ys)) };
      if (b.x2 - b.x1 > 8 && b.y2 - b.y1 > 8) out.push(b);
    }
  }
  return out;
}
async function toDocxLayout(bytes) {
  const D = await import('docx');
  const { Document, Packer, Paragraph, TextRun, ImageRun, FrameAnchorType, HorizontalPositionRelativeFrom, VerticalPositionRelativeFrom, TextWrappingType } = D;
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  const linesAll = await extractLines(bytes);
  const sections = [];
  const TW = 20, EMU = 12700;
  for (let i = 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i);
    const vp = pg.getViewport({ scale: 1 });
    const children = [];
    // εικόνες: αποκοπή από απόδοση της σελίδας στα 150 dpi
    const imgs = await pageImages(pg, vp);
    const lines = linesAll[i - 1].lines;
    if (imgs.length || !lines.length) {
      const k = 150 / 72;
      const c = document.createElement('canvas'); c.width = Math.ceil(vp.width * k); c.height = Math.ceil(vp.height * k);
      await pg.render({ canvasContext: c.getContext('2d'), viewport: pg.getViewport({ scale: k }) }).promise;
      const boxes = lines.length ? imgs : [{ x1: 0, y1: 0, x2: vp.width, y2: vp.height }];
      for (const b of boxes) {
        const o = document.createElement('canvas'); o.width = Math.max(1, Math.round((b.x2 - b.x1) * k)); o.height = Math.max(1, Math.round((b.y2 - b.y1) * k));
        o.getContext('2d').drawImage(c, b.x1 * k, b.y1 * k, o.width, o.height, 0, 0, o.width, o.height);
        const data = new Uint8Array(await (await new Promise(r => o.toBlob(r, 'image/jpeg', 0.88))).arrayBuffer());
        children.push(new Paragraph({ children: [new ImageRun({
          type: 'jpg', data, transformation: { width: (b.x2 - b.x1) * 96 / 72, height: (b.y2 - b.y1) * 96 / 72 },
          floating: { horizontalPosition: { relative: HorizontalPositionRelativeFrom.PAGE, offset: Math.round(b.x1 * EMU) }, verticalPosition: { relative: VerticalPositionRelativeFrom.PAGE, offset: Math.round(b.y1 * EMU) }, behindDocument: true, wrap: { type: TextWrappingType.NONE }, allowOverlap: true },
        })] }));
      }
    }
    for (const l of lines) {
      const top = Math.max(0, l.y - l.size * 0.95);
      const w = Math.min(vp.width - l.x, (l.endX - l.x) * 1.12 + l.size * 2);
      children.push(new Paragraph({
        frame: { type: 'absolute', position: { x: Math.round(l.x * TW), y: Math.round(top * TW) }, width: Math.round(Math.max(20, w) * TW), height: Math.round(l.size * 1.35 * TW), anchor: { horizontal: FrameAnchorType.PAGE, vertical: FrameAnchorType.PAGE } },
        spacing: { before: 0, after: 0, line: Math.round(l.size * 1.2 * TW), lineRule: 'exact' },
        children: [new TextRun({ text: l.text, bold: l.bold, size: Math.round(Math.max(4, Math.min(96, l.size)) * 2), font: l.mono ? 'Courier New' : l.serif ? 'Times New Roman' : 'Arial' })],
      }));
    }
    if (!children.length) children.push(new Paragraph({ children: [] }));
    sections.push({ properties: { page: { size: { width: Math.round(vp.width * TW), height: Math.round(vp.height * TW) }, margin: { top: 0, right: 0, bottom: 0, left: 0, header: 0, footer: 0 } } }, children });
  }
  pdf.destroy();
  const doc = new Document({ creator: 'Papyros', sections });
  return new Uint8Array(await (await Packer.toBlob(doc)).arrayBuffer());
}

export async function toText(bytes) {
  const pages = await extractLines(bytes);
  return pages.map((p, i) => `--- Σελίδα ${i + 1} ---\n` + p.lines.map(l => l.text).join('\n')).join('\n\n');
}
