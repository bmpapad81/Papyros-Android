// Εικόνες μέσα στο περιεχόμενο του PDF: εντοπισμός (PDF.js) και αφαίρεση από τη ροή περιεχομένου (pdf-lib).
import { pdfjsLib, proxyOf, S } from './core.js';
import { PDFName, PDFArray, PDFRawStream, PDFRef, decodePDFRawStream } from 'pdf-lib';

const OPS = pdfjsLib.OPS;
const opCache = new Map();

function mul(m, n) { // m × n (PDF: νέο CTM = m × CTM)
  return [m[0] * n[0] + m[1] * n[2], m[0] * n[1] + m[1] * n[3], m[2] * n[0] + m[3] * n[2], m[2] * n[1] + m[3] * n[3],
  m[4] * n[0] + m[5] * n[2] + n[4], m[4] * n[1] + m[5] * n[3] + n[5]];
}
function unitBox(m) {
  const pts = [[0, 0], [1, 0], [0, 1], [1, 1]].map(([x, y]) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]);
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) };
}

// Λίστα εικόνων της σελίδας με το πλαίσιό τους σε συντεταγμένες PDF
export async function findImages(page) {
  const key = S.sources[page.src].key + ':' + page.idx;
  if (opCache.has(key)) return opCache.get(key);
  const proxy = proxyOf(page);
  const ol = await proxy.getOperatorList();
  const out = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  let formDepth = 0;
  for (let i = 0; i < ol.fnArray.length; i++) {
    const fn = ol.fnArray[i], args = ol.argsArray[i];
    if (fn === OPS.save) stack.push(ctm);
    else if (fn === OPS.restore) ctm = stack.pop() || ctm;
    else if (fn === OPS.transform) ctm = mul(args, ctm);
    else if (fn === OPS.paintFormXObjectBegin) { stack.push(ctm); formDepth++; if (args[0]) ctm = mul(args[0], ctm); }
    else if (fn === OPS.paintFormXObjectEnd) { ctm = stack.pop() || ctm; formDepth--; }
    else if (fn === OPS.paintImageXObject) {
      const b = unitBox(ctm);
      if (b.x2 - b.x1 < 4 || b.y2 - b.y1 < 4) continue;
      out.push({ objId: args[0], pw: args[1], ph: args[2], bbox: b, inForm: formDepth > 0 });
    }
  }
  opCache.set(key, out);
  return out;
}

export async function imageDataUrl(page, objId) {
  const proxy = proxyOf(page);
  const store = objId.startsWith('g_') ? proxy.commonObjs : proxy.objs;
  const img = await new Promise((res, rej) => { try { store.get(objId, res); } catch (e) { rej(e); } setTimeout(() => rej(new Error('timeout')), 4000); });
  const c = document.createElement('canvas');
  c.width = img.width; c.height = img.height;
  const g = c.getContext('2d');
  if (img.bitmap) g.drawImage(img.bitmap, 0, 0);
  else if (img.data) {
    const id = g.createImageData(img.width, img.height);
    const d = id.data, s = img.data;
    if (img.kind === 3) d.set(s);
    else if (img.kind === 2) { for (let i = 0, j = 0; j < d.length; i += 3, j += 4) { d[j] = s[i]; d[j + 1] = s[i + 1]; d[j + 2] = s[i + 2]; d[j + 3] = 255; } }
    else if (img.kind === 1) {
      const rowBytes = (img.width + 7) >> 3;
      for (let y = 0; y < img.height; y++) for (let x = 0; x < img.width; x++) {
        const bit = (s[y * rowBytes + (x >> 3)] >> (7 - (x & 7))) & 1;
        const j = (y * img.width + x) * 4; const v = bit ? 255 : 0;
        d[j] = d[j + 1] = d[j + 2] = v; d[j + 3] = 255;
      }
    }
    g.putImageData(id, 0, 0);
  } else throw new Error('no image data');
  // Μεγάλες εικόνες → JPEG για μικρότερο μέγεθος (όταν δεν έχουν διαφάνεια)
  let hasAlpha = false;
  const px = g.getImageData(0, 0, c.width, c.height).data;
  for (let i = 3; i < px.length; i += 4 * 7) if (px[i] < 250) { hasAlpha = true; break; }
  return hasAlpha ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.9);
}

// ---------- Ανάλυση ροής περιεχομένου ----------
const WS = new Set([0, 9, 10, 12, 13, 32]);
const DELIM = new Set([40, 41, 60, 62, 91, 93, 123, 125, 47, 37]);

function scanDo(bytes) {
  const n = bytes.length;
  let i = 0;
  const operands = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  const result = [];
  const readToken = () => {
    while (i < n) {
      const c = bytes[i];
      if (WS.has(c)) { i++; continue; }
      if (c === 37) { while (i < n && bytes[i] !== 10 && bytes[i] !== 13) i++; continue; }
      break;
    }
    if (i >= n) return null;
    const start = i;
    const c = bytes[i];
    if (c === 40) { // (string)
      let depth = 0;
      for (; i < n; i++) {
        const ch = bytes[i];
        if (ch === 92) { i++; continue; }
        if (ch === 40) depth++;
        else if (ch === 41) { depth--; if (depth === 0) { i++; break; } }
      }
      return { t: 'str', start };
    }
    if (c === 60) {
      if (bytes[i + 1] === 60) { i += 2; return { t: 'dictS', start }; }
      while (i < n && bytes[i] !== 62) i++; i++;
      return { t: 'hex', start };
    }
    if (c === 62 && bytes[i + 1] === 62) { i += 2; return { t: 'dictE', start }; }
    if (c === 91 || c === 93 || c === 123 || c === 125) { i++; return { t: 'delim', start }; }
    if (c === 47) {
      i++;
      while (i < n && !WS.has(bytes[i]) && !DELIM.has(bytes[i])) i++;
      return { t: 'name', v: String.fromCharCode(...bytes.subarray(start + 1, i)), start };
    }
    while (i < n && !WS.has(bytes[i]) && !DELIM.has(bytes[i])) i++;
    const v = String.fromCharCode(...bytes.subarray(start, i));
    const num = Number(v);
    if (v !== '' && !isNaN(num)) return { t: 'num', v: num, start };
    return { t: 'op', v, start, end: i };
  };
  for (; ;) {
    const tk = readToken();
    if (!tk) break;
    if (tk.t !== 'op') { operands.push(tk); continue; }
    const op = tk.v;
    if (op === 'BI') { // ενσωματωμένη εικόνα: παράκαμψη δεδομένων
      while (i < n - 1 && !(bytes[i] === 73 && bytes[i + 1] === 68 && WS.has(bytes[i + 2]))) i++;
      i += 3;
      while (i < n - 2 && !(WS.has(bytes[i]) && bytes[i + 1] === 69 && bytes[i + 2] === 73 && (i + 3 >= n || WS.has(bytes[i + 3])))) i++;
      i += 3;
    } else if (op === 'q') stack.push(ctm);
    else if (op === 'Q') ctm = stack.pop() || ctm;
    else if (op === 'cm') {
      const nums = operands.slice(-6).map(o => o.v);
      if (nums.length === 6 && nums.every(x => typeof x === 'number')) ctm = mul(nums, ctm);
    } else if (op === 'Do') {
      const nm = operands[operands.length - 1];
      if (nm && nm.t === 'name') result.push({ name: nm.v, ctm, start: nm.start, end: tk.end });
    }
    operands.length = 0;
  }
  return result;
}

function contentBytes(page) {
  const ctx = page.doc.context;
  let contents = page.node.Contents();
  const streams = [];
  if (contents instanceof PDFArray) for (let k = 0; k < contents.size(); k++) streams.push(ctx.lookup(contents.get(k)));
  else if (contents) streams.push(contents);
  const parts = streams.map(s => s instanceof PDFRawStream ? decodePDFRawStream(s).decode() : s.getContents ? s.getContents() : new Uint8Array());
  const total = parts.reduce((a, p) => a + p.length + 1, 0);
  const out = new Uint8Array(total);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; out[o++] = 10; }
  return out;
}

/**
 * Αφαιρεί από τη σελίδα τις εμφανίσεις εικόνων που ταιριάζουν στα δοσμένα πλαίσια.
 * Επιστρέφει πίνακα με true/false για κάθε στόχο.
 */
export function removeImagesFromPage(page, targets) {
  const done = targets.map(() => false);
  if (!targets.length) return done;
  try {
    const ctx = page.doc.context;
    const res = page.node.Resources();
    const xobjs = res && ctx.lookup(res.get(PDFName.of('XObject')));
    if (!xobjs) return done;
    const bytes = contentBytes(page);
    const dos = scanDo(bytes);
    const cut = [];
    for (const d of dos) {
      const ref = xobjs.get(PDFName.of(d.name));
      const xo = ctx.lookup(ref);
      const sub = xo?.dict?.get(PDFName.of('Subtype'));
      if (!sub || sub.toString() !== '/Image') continue;
      const b = unitBox(d.ctm);
      targets.forEach((t, k) => {
        const tol = 2;
        if (Math.abs(b.x1 - t.bbox.x1) < tol && Math.abs(b.y1 - t.bbox.y1) < tol && Math.abs(b.x2 - t.bbox.x2) < tol && Math.abs(b.y2 - t.bbox.y2) < tol) {
          cut.push(d); done[k] = true;
        }
      });
    }
    if (!cut.length) return done;
    for (const d of cut) for (let k = d.start; k < d.end; k++) bytes[k] = 32;
    const stream = ctx.flateStream(bytes);
    page.node.set(PDFName.of('Contents'), ctx.register(stream));
  } catch (e) { console.warn('removeImages', e); return targets.map(() => false); }
  return done;
}
void PDFRef;
