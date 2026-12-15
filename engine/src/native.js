// Μηχανή PDFium: αλλαγές μέσα στο ίδιο το περιεχόμενο του PDF
// (επεξεργασία υπάρχοντος κειμένου και πραγματική απόκρυψη χωρίς μετατροπή της σελίδας σε εικόνα).
import { init } from '@embedpdf/pdfium';

let modP = null;
// Φορτώνει το PDFium μία φορά (στο πρόγραμμα από renderer/pdfium/pdfium.wasm)
export function loadPdfium(wasmLoader) {
  if (!modP) {
    modP = (async () => {
      const wasmBinary = wasmLoader ? await wasmLoader()
        : await (await fetch(new URL('pdfium/pdfium.wasm', document.baseURI))).arrayBuffer();
      const m = await init({ wasmBinary });
      m.PDFiumExt_Init();
      return m;
    })();
    modP.catch(() => { modP = null; });
  }
  return modP;
}

const FPDF_PAGEOBJ_TEXT = 1;
const FPDF_ANNOT_REDACT = 28;
const norm = s => (s || '').normalize('NFC').replace(/\s+/g, '');

class Mem {
  constructor(m) { this.m = m; this.P = m.pdfium; this.ptrs = []; }
  alloc(n) { const p = this.P.wasmExports.malloc(Math.max(4, n)); this.ptrs.push(p); return p; }
  bytes(u8) { const p = this.alloc(u8.length); this.P.HEAPU8.set(u8, p); return p; }
  wstr(s) { const n = (s.length + 1) * 2; const p = this.alloc(n); this.P.stringToUTF16(s, p, n); return p; }
  floats(arr) { const p = this.alloc(arr.length * 4); arr.forEach((v, i) => this.P.setValue(p + 4 * i, v, 'float')); return p; }
  readFloats(p, n) { const out = []; for (let i = 0; i < n; i++) out.push(this.P.getValue(p + 4 * i, 'float')); return out; }
  free() { for (const p of this.ptrs) this.P.wasmExports.free(p); this.ptrs = []; }
}

function objText(m, mem, obj, tp) {
  const n = m.FPDFTextObj_GetText(obj, tp, 0, 0);
  if (n <= 2) return '';
  const b = m.pdfium.wasmExports.malloc(n);
  m.FPDFTextObj_GetText(obj, tp, b, n);
  const s = m.pdfium.UTF16ToString(b);
  m.pdfium.wasmExports.free(b);
  return s;
}
function bounds(m, mem, obj) {
  const b = mem.alloc(16);
  if (!m.FPDFPageObj_GetBounds(obj, b, b + 4, b + 8, b + 12)) return null;
  return mem.readFloats(b, 4); // l, b, r, t
}
function pageObjects(m, page) {
  const out = [];
  const n = m.FPDFPage_CountObjects(page);
  for (let i = 0; i < n; i++) out.push(m.FPDFPage_GetObject(page, i));
  return out;
}

function boundedText(m, tp, [x1, y1, x2, y2]) {
  const n = m.FPDFText_GetBoundedText(tp, x1 + 0.5, y2 - 0.5, x2 - 0.5, y1 + 0.5, 0, 0);
  if (n <= 0) return '';
  const b = m.pdfium.wasmExports.malloc((n + 1) * 2);
  m.FPDFText_GetBoundedText(tp, x1 + 0.5, y2 - 0.5, x2 - 0.5, y1 + 0.5, b, n + 1);
  const s = m.pdfium.UTF16ToString(b);
  m.pdfium.wasmExports.free(b);
  return s;
}

const intersects = (b, [x1, y1, x2, y2]) => !(b[2] <= x1 || b[0] >= x2 || b[3] <= y1 || b[1] >= y2);
function imageFilter(m, o) {
  const n = m.FPDFImageObj_GetImageFilterCount(o);
  const out = [];
  for (let i = 0; i < n; i++) {
    const len = m.FPDFImageObj_GetImageFilter(o, i, 0, 0);
    const b = m.pdfium.wasmExports.malloc(len + 1);
    m.FPDFImageObj_GetImageFilter(o, i, b, len + 1);
    out.push(m.pdfium.UTF8ToString(b));
    m.pdfium.wasmExports.free(b);
  }
  return out;
}
// Εικόνες JPEG της σελίδας που τέμνουν τα πλαίσια απόκρυψης (αναγνωρίζονται από τη θέση τους)
function jpegImagesIn(m, mem, page, redacts) {
  const out = [];
  for (const o of pageObjects(m, page)) {
    if (m.FPDFPageObj_GetType(o) !== 3) continue;
    const b = bounds(m, mem, o);
    if (b && redacts.some(r => intersects(b, r.rect)) && imageFilter(m, o).includes('DCTDecode')) out.push(b);
  }
  return out;
}
async function reencodeJpegs(m, mem, page, jpegs, encodeJpeg) {
  const P = m.pdfium;
  for (const o of pageObjects(m, page)) {
    if (m.FPDFPageObj_GetType(o) !== 3) continue;
    const b = bounds(m, mem, o);
    if (!b || !jpegs.some(j => j.every((v, i) => Math.abs(v - b[i]) < 0.5))) continue;
    if (imageFilter(m, o).includes('DCTDecode')) continue;
    const bmp = m.FPDFImageObj_GetBitmap(o);
    if (!bmp) continue;
    try {
      const w = m.FPDFBitmap_GetWidth(bmp), h = m.FPDFBitmap_GetHeight(bmp), st = m.FPDFBitmap_GetStride(bmp);
      const fmt = m.FPDFBitmap_GetFormat(bmp), buf = m.FPDFBitmap_GetBuffer(bmp);
      if (fmt === 4 || !w || !h) continue; // με διαφάνεια: μένει όπως είναι
      const src = P.HEAPU8.subarray(buf, buf + st * h);
      const rgba = new Uint8ClampedArray(w * h * 4);
      for (let y = 0; y < h; y++) {
        let si = y * st, di = y * w * 4;
        for (let x = 0; x < w; x++, di += 4) {
          if (fmt === 1) { rgba[di] = rgba[di + 1] = rgba[di + 2] = src[si]; si += 1; }
          else { rgba[di] = src[si + 2]; rgba[di + 1] = src[si + 1]; rgba[di + 2] = src[si]; si += fmt === 2 ? 3 : 4; }
          rgba[di + 3] = 255;
        }
      }
      const jpg = await encodeJpeg(rgba, w, h);
      if (!jpg) continue;
      const p = mem.bytes(jpg);
      const mx = mem.alloc(24);
      const hasM = m.FPDFPageObj_GetMatrix(o, mx);
      if (m.EPDFImageObj_SetJpeg(page, 0, o, p, jpg.length) && hasM) m.FPDFPageObj_SetMatrix(o, mx);
    } finally { m.FPDFBitmap_Destroy(bmp); }
  }
}

// Αφαιρεί κείμενο (σε επίπεδο χαρακτήρα) μέσα σε ορθογώνια [x1,y1,x2,y2]
function removeTextIn(m, mem, page, rects, blackBoxes = false) {
  if (!rects.length) return true;
  const q = mem.floats(rects.flatMap(([x1, y1, x2, y2]) => [x1, y2, x2, y2, x1, y1, x2, y1]));
  return !!m.EPDFText_RedactInQuads(page, q, rects.length, true, blackBoxes);
}

// Προσπαθεί να γράψει το νέο κείμενο με την ίδια γραμματοσειρά του PDF.
// Επιστρέφει true αν το κείμενο γράφτηκε σωστά (όλοι οι χαρακτήρες υπάρχουν στη γραμματοσειρά).
function replaceInPlace(m, mem, doc, page, objs, text) {
  const target = norm(text);
  const withText = objs.filter(o => norm(objText(m, mem, o, page.tp)));
  if (!withText.length) return false;
  // δοκιμάζει τις γραμματοσειρές της γραμμής: ελέγχει ότι μία έχει όλους τους χαρακτήρες
  let main = null, probe = 0;
  const tried = new Set();
  for (const o of withText) {
    const font = m.FPDFTextObj_GetFont(o);
    if (!font || tried.has(font)) continue;
    tried.add(font);
    const sz = mem.alloc(4);
    m.FPDFTextObj_GetFontSize(o, sz);
    const size = m.pdfium.getValue(sz, 'float') || 12;
    const pr = m.FPDFPageObj_CreateTextObj(doc, font, size);
    if (!pr) continue;
    m.FPDFText_SetText(pr, mem.wstr(text));
    m.FPDFPage_InsertObject(page.ptr, pr);
    page.reloadText();
    const ok = norm(objText(m, mem, pr, page.tp)) === target;
    m.FPDFPage_RemoveObject(page.ptr, pr);
    if (ok) { main = o; probe = pr; break; }
    m.FPDFPageObj_Destroy(pr);
    page.reloadText();
  }
  if (!main) return false;
  if (objs.length === 1 && main === objs[0]) {
    // ένα αντικείμενο: αλλάζει μόνο το κείμενο, κρατά θέση, χρώμα, αποκοπή, διαφάνεια
    m.FPDFPageObj_Destroy(probe);
    m.FPDFText_SetText(main, mem.wstr(text));
  } else {
    // πολλά αντικείμενα: ένα νέο με τη γραμματοσειρά, τη θέση και το χρώμα του πρώτου
    const mx = mem.alloc(24);
    if (m.FPDFPageObj_GetMatrix(main, mx)) m.FPDFPageObj_SetMatrix(probe, mx);
    const c = mem.alloc(16);
    if (m.FPDFPageObj_GetFillColor(main, c, c + 4, c + 8, c + 12)) {
      const g = i => m.pdfium.getValue(c + 4 * i, 'i32') >>> 0;
      m.FPDFPageObj_SetFillColor(probe, g(0), g(1), g(2), g(3));
    }
    const rm = m.FPDFTextObj_GetTextRenderMode(main);
    if (rm >= 0) m.FPDFTextObj_SetTextRenderMode(probe, rm);
    const idx = pageObjects(m, page.ptr).indexOf(objs[0]);
    for (const o of objs) { m.FPDFPage_RemoveObject(page.ptr, o); m.FPDFPageObj_Destroy(o); }
    if (!(idx >= 0 && m.FPDFPage_InsertObjectAtIndex(page.ptr, probe, idx))) m.FPDFPage_InsertObject(page.ptr, probe);
  }
  page.reloadText();
  return true;
}

// Βρίσκει τα αντικείμενα κειμένου που αντιστοιχούν σε μια γραμμή που επεξεργάστηκε ο χρήστης
function findTextObjects(m, mem, page, e) {
  const [x1, y1, x2, y2] = e.bbox;
  const pad = 2;
  const hits = [];
  for (const o of pageObjects(m, page.ptr)) {
    if (m.FPDFPageObj_GetType(o) !== FPDF_PAGEOBJ_TEXT) continue;
    const b = bounds(m, mem, o);
    if (!b) continue;
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    if (cx >= x1 - pad && cx <= x2 + pad && cy >= y1 - pad && cy <= y2 + pad) hits.push(o);
  }
  if (!hits.length) return null;
  const joined = hits.map(o => objText(m, mem, o, page.tp)).join('');
  return norm(joined) === norm(e.str) ? hits : null;
}

/**
 * Εφαρμόζει αλλαγές σε ένα PDF.
 * jobs: [{ index, edits: [{ key, bbox, band, str, text, keepStyle }], redacts: [{ key, rect }] }]
 *   edit.text === null → διαγραφή κειμένου
 * Επιστρέφει { bytes, results: Map(key → 'full' | 'removed' | 'redacted') }
 */
export async function applyNative(m, bytes, password, jobs, encodeJpeg) {
  const mem = new Mem(m);
  const results = new Map();
  const dataPtr = mem.bytes(bytes);
  const doc = m.FPDF_LoadMemDocument(dataPtr, bytes.length, password || '');
  if (!doc) { mem.free(); throw new Error('PDFium: αδύνατο άνοιγμα (' + m.FPDF_GetLastError() + ')'); }
  try {
    for (const job of jobs) {
      const ptr = m.FPDF_LoadPage(doc, job.index);
      if (!ptr) continue;
      const page = {
        ptr, tp: m.FPDFText_LoadPage(ptr),
        reloadText() { if (this.tp) m.FPDFText_ClosePage(this.tp); this.tp = m.FPDFText_LoadPage(this.ptr); },
      };
      let changed = false;
      try {
        // 1) επεξεργασία κειμένου
        for (const e of job.edits) {
          try {
            const objs = findTextObjects(m, mem, page, e);
            if (e.text != null && e.keepStyle && !e.text.includes('\n') && objs && replaceInPlace(m, mem, doc, page, objs, e.text)) {
              results.set(e.key, 'full'); changed = true; continue;
            }
            // αφαίρεση του αρχικού κειμένου· το νέο κείμενο γράφεται ως κανονικό κείμενο από το pdf-lib
            let ok = false;
            if (objs) {
              for (const o of objs) { m.FPDFPage_RemoveObject(ptr, o); m.FPDFPageObj_Destroy(o); }
              ok = true;
            } else if (e.band) {
              ok = removeTextIn(m, mem, ptr, [e.band]);
            }
            if (ok) { page.reloadText(); results.set(e.key, 'removed'); changed = true; }
          } catch (err) { console.warn('native edit', err); }
        }
        // 2) πραγματική απόκρυψη: κείμενο (ανά χαρακτήρα), εικόνες (εικονοστοιχεία) και γραφικά κάτω από τα πλαίσια
        if (job.redacts.length) {
          let all = true;
          const jpegs = encodeJpeg ? jpegImagesIn(m, mem, ptr, job.redacts) : [];
          for (const r of job.redacts) {
            const a = m.FPDFPage_CreateAnnot(ptr, FPDF_ANNOT_REDACT);
            if (!a) { all = false; break; }
            const [x1, y1, x2, y2] = r.rect;
            m.FPDFAnnot_SetRect(a, mem.floats([x1, y2, x2, y1]));
            m.EPDFAnnot_ApplyRedaction(ptr, a); // επιστρέφει false και όταν δεν υπήρχε τίποτα να αφαιρεθεί
            m.FPDFPage_CloseAnnot(a);
            changed = true;
          }
          // δεύτερο πέρασμα μόνο για κείμενο (ασφάλεια) και έλεγχος ότι δεν έμεινε κείμενο κάτω από τα πλαίσια
          if (all) {
            removeTextIn(m, mem, ptr, job.redacts.map(r => r.rect));
            page.reloadText();
            all = job.redacts.every(r => !boundedText(m, page.tp, r.rect).trim());
          }
          if (all) for (const r of job.redacts) results.set(r.key, 'redacted');
          // οι φωτογραφίες (JPEG) που άλλαξαν ξαναγράφονται ως JPEG για να μη μεγαλώσει το αρχείο
          if (all && jpegs.length) {
            try { await reencodeJpegs(m, mem, ptr, jpegs, encodeJpeg); } catch (err) { console.warn('jpeg', err); }
          }
        }
        if (changed && !m.FPDFPage_GenerateContent(ptr)) {
          for (const e of job.edits) results.delete(e.key);
          for (const r of job.redacts) results.delete(r.key);
          throw new Error('GenerateContent');
        }
      } finally {
        if (page.tp) m.FPDFText_ClosePage(page.tp);
        m.FPDF_ClosePage(ptr);
      }
    }
    if (!results.size) return { bytes: null, results };
    try { m.EPDF_RemoveEncryption(doc); } catch { }
    const w = m.PDFiumExt_OpenFileWriter();
    m.PDFiumExt_SaveAsCopy(doc, w);
    const size = m.PDFiumExt_GetFileWriterSize(w);
    const out = mem.alloc(size);
    m.PDFiumExt_GetFileWriterData(w, out, size);
    const res = m.pdfium.HEAPU8.slice(out, out + size);
    m.PDFiumExt_CloseFileWriter(w);
    return { bytes: res, results };
  } finally {
    m.FPDF_CloseDocument(doc);
    mem.free();
  }
}

const mul = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3], A[4] * B[0] + A[5] * B[2] + B[4], A[4] * B[1] + A[5] * B[3] + B[5]];
const apply = (M, x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
// Αντίγραφα μιας σελίδας, ένα για κάθε λωρίδα: σε κάθε αντίγραφο σβήνεται το κείμενο που το κέντρο του
// είναι έξω από τη λωρίδα (ώστε να μη μένει κρυφό διπλό κείμενο μετά από Κενό / Αλλαγή σελίδας).
export function pageCopiesForSlices(m, bytes, password, index, boxes) {
  const mem = new Mem(m);
  const dataPtr = mem.bytes(bytes);
  const src = m.FPDF_LoadMemDocument(dataPtr, bytes.length, password || '');
  if (!src) { mem.free(); throw new Error('PDFium: αδύνατο άνοιγμα'); }
  const dst = m.FPDF_CreateNewDocument();
  try {
    const idx = mem.alloc(4);
    m.pdfium.setValue(idx, index, 'i32');
    for (let k = 0; k < boxes.length; k++) {
      if (!m.FPDF_ImportPagesByIndex(dst, src, idx, 1, k)) throw new Error('import');
      const page = m.FPDF_LoadPage(dst, k);
      const b = boxes[k];
      const outside = (cx, cy) => cx < b.left || cx > b.right || cy < b.bottom || cy > b.top;
      // κείμενο και μέσα σε φόρμες (XObject), με τον πίνακα μετασχηματισμού τους
      const walk = (objs, M, form) => {
        for (const o of objs) {
          const t = m.FPDFPageObj_GetType(o);
          if (t === 5) {
            const mx = mem.alloc(24);
            let F = [1, 0, 0, 1, 0, 0];
            if (m.FPDFPageObj_GetMatrix(o, mx)) F = mem.readFloats(mx, 6);
            const MM = mul(F, M);
            const n = m.FPDFFormObj_CountObjects(o);
            const kids = [];
            for (let i = 0; i < n; i++) kids.push(m.FPDFFormObj_GetObject(o, i));
            walk(kids, MM, o);
            continue;
          }
          if (t !== FPDF_PAGEOBJ_TEXT) continue;
          const bb = bounds(m, mem, o);
          if (!bb) continue;
          const [cx, cy] = apply(M, (bb[0] + bb[2]) / 2, (bb[1] + bb[3]) / 2);
          if (!outside(cx, cy)) continue;
          if (form) { if (m.FPDFFormObj_RemoveObject(form, o)) m.FPDFPageObj_Destroy(o); }
          else { m.FPDFPage_RemoveObject(page, o); m.FPDFPageObj_Destroy(o); }
        }
      };
      walk(pageObjects(m, page), [1, 0, 0, 1, 0, 0], 0);
      m.FPDFPage_GenerateContent(page);
      m.FPDF_ClosePage(page);
    }
    const w = m.PDFiumExt_OpenFileWriter();
    m.PDFiumExt_SaveAsCopy(dst, w);
    const size = m.PDFiumExt_GetFileWriterSize(w);
    const out = mem.alloc(size);
    m.PDFiumExt_GetFileWriterData(w, out, size);
    const res = m.pdfium.HEAPU8.slice(out, out + size);
    m.PDFiumExt_CloseFileWriter(w);
    return res;
  } finally {
    m.FPDF_CloseDocument(dst);
    m.FPDF_CloseDocument(src);
    mem.free();
  }
}
