// Σχέδια CAD (DXF), όλα μέσα στη συσκευή, χωρίς ίντερνετ:
//  • Εικόνα σε DXF: ιχνηλάτηση σχεδίου (μία γραμμή στο κέντρο ή περίγραμμα), καθάρισμα, ίσιωμα, κύκλοι/τόξα
//  • PDF σε DXF: οι γραμμές, οι καμπύλες και τα κείμενα της σελίδας, σε πραγματική κλίμακα
//  • DXF σε PDF: γραμμές, πολυγραμμές, κύκλοι, τόξα, ελλείψεις, splines, κείμενα, μπλοκ, διαστάσεις
// Το DXF γράφεται στη μορφή R12 (AC1009), που την ανοίγουν όλα τα προγράμματα CAD.
import { PDFDocument, rgb, degrees, pushGraphicsState, popGraphicsState, moveTo, lineTo, appendBezierCurve, closePath, stroke, fill, setLineWidth, setStrokingRgbColor, setFillingRgbColor, setLineCap, setLineJoin, LineCapStyle, LineJoinStyle } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import { subsetFont } from './subset.js';
import { pdfjsLib } from './core.js';

export const isDxfName = n => /\.dxf$/i.test(n || '');
export function looksDxf(d) {
  if (!d || d.length < 20) return false;
  const s = new TextDecoder('latin1').decode(d.subarray(0, 400));
  return /^\s*0\s*\r?\n\s*SECTION\s*\r?\n/.test(s) || /^AutoCAD Binary DXF/.test(s);
}

// =====================================================================
// Εγγραφή DXF (R12)
// =====================================================================
const f6 = v => { const r = Math.round(v * 1e6) / 1e6; return Object.is(r, -0) ? '0' : String(r); };
// μη λατινικοί χαρακτήρες: \U+XXXX (το καταλαβαίνουν AutoCAD, LibreCAD, BricsCAD κ.ά.)
// ελληνικά: κωδικοσελίδα Windows-1253 (ANSI_1253), ό,τι δεν χωράει: \U+XXXX
const CP1253_SAME = new Set([0xA0, 0xA3, 0xA4, 0xA5, 0xA6, 0xA7, 0xA8, 0xA9, 0xAB, 0xAC, 0xAD, 0xAE, 0xB0, 0xB1, 0xB2, 0xB3, 0xB5, 0xB6, 0xB7, 0xBB, 0xBD]);
const CP1253_X = { 0x0386: 0xA2, 0x0388: 0xB8, 0x0389: 0xB9, 0x038A: 0xBA, 0x038C: 0xBC, 0x038E: 0xBE, 0x038F: 0xBF, 0x0384: 0xB4, 0x0385: 0xA1, 0x20AC: 0x80, 0x2018: 0x91, 0x2019: 0x92, 0x201C: 0x93, 0x201D: 0x94, 0x2022: 0x95, 0x2013: 0x96, 0x2014: 0x97, 0x2026: 0x85 };
function cp1253(cp) {
  if (cp < 0x80) return cp;
  if (CP1253_SAME.has(cp)) return cp;
  if (CP1253_X[cp]) return CP1253_X[cp];
  if (cp >= 0x0390 && cp <= 0x03CE && cp !== 0x03A2) return cp - 0x0390 + 0xC0;
  return -1;
}
const dxfText = s => [...String(s).replace(/[\r\n]+/g, ' ')].map(c => { const cp = c.codePointAt(0); return cp1253(cp) >= 0 ? c : '\\U+' + cp.toString(16).toUpperCase().padStart(4, '0'); }).join('');
function encode1253(str) {
  const out = new Uint8Array(str.length); let n = 0;
  for (const c of str) { const v = cp1253(c.codePointAt(0)); out[n++] = v >= 0 ? v : 0x3F; }
  return out.subarray(0, n);
}
export class DxfWriter {
  constructor() { this.out = []; this.layers = new Map([['0', 7]]); this.min = [Infinity, Infinity]; this.max = [-Infinity, -Infinity]; this.count = { line: 0, poly: 0, circle: 0, arc: 0, text: 0 }; }
  layer(name, color = 7) { if (!this.layers.has(name)) this.layers.set(name, color); return name; }
  g(code, v) { this.out.push(String(code).padStart(3, ' '), String(v)); }
  ext(x, y) { if (x < this.min[0]) this.min[0] = x; if (y < this.min[1]) this.min[1] = y; if (x > this.max[0]) this.max[0] = x; if (y > this.max[1]) this.max[1] = y; }
  line(a, b, layer = '0') {
    this.g(0, 'LINE'); this.g(8, layer); this.g(10, f6(a[0])); this.g(20, f6(a[1])); this.g(30, 0); this.g(11, f6(b[0])); this.g(21, f6(b[1])); this.g(31, 0);
    this.ext(...a); this.ext(...b); this.count.line++;
  }
  poly(pts, closed, layer = '0') {
    if (pts.length < 2) return;
    if (pts.length === 2 && !closed) return this.line(pts[0], pts[1], layer);
    this.g(0, 'POLYLINE'); this.g(8, layer); this.g(66, 1); this.g(10, 0); this.g(20, 0); this.g(30, 0); this.g(70, closed ? 1 : 0);
    for (const p of pts) { this.g(0, 'VERTEX'); this.g(8, layer); this.g(10, f6(p[0])); this.g(20, f6(p[1])); this.g(30, 0); this.ext(...p); }
    this.g(0, 'SEQEND'); this.g(8, layer);
    this.count.poly++;
  }
  circle(c, r, layer = '0') {
    this.g(0, 'CIRCLE'); this.g(8, layer); this.g(10, f6(c[0])); this.g(20, f6(c[1])); this.g(30, 0); this.g(40, f6(r));
    this.ext(c[0] - r, c[1] - r); this.ext(c[0] + r, c[1] + r); this.count.circle++;
  }
  // γωνίες σε μοίρες, αριστερόστροφα από a0 σε a1
  arc(c, r, a0, a1, layer = '0') {
    this.g(0, 'ARC'); this.g(8, layer); this.g(10, f6(c[0])); this.g(20, f6(c[1])); this.g(30, 0); this.g(40, f6(r)); this.g(50, f6(((a0 % 360) + 360) % 360)); this.g(51, f6(((a1 % 360) + 360) % 360));
    this.ext(c[0] - r, c[1] - r); this.ext(c[0] + r, c[1] + r); this.count.arc++;
  }
  text(p, h, s, rot = 0, layer = '0') {
    if (!String(s).trim()) return;
    this.g(0, 'TEXT'); this.g(8, layer); this.g(10, f6(p[0])); this.g(20, f6(p[1])); this.g(30, 0); this.g(40, f6(h)); this.g(1, dxfText(s)); if (rot) this.g(50, f6(rot));
    this.ext(...p); this.count.text++;
  }
  toBytes({ units } = {}) {
    const head = [];
    const g = (c, v) => head.push(String(c).padStart(3, ' '), String(v));
    const mn = isFinite(this.min[0]) ? this.min : [0, 0], mx = isFinite(this.max[0]) ? this.max : [100, 100];
    g(999, 'Papyros DXF'); g(0, 'SECTION'); g(2, 'HEADER');
    g(9, '$ACADVER'); g(1, 'AC1009');
    g(9, '$DWGCODEPAGE'); g(3, 'ANSI_1253');
    g(9, '$INSBASE'); g(10, 0); g(20, 0); g(30, 0);
    g(9, '$EXTMIN'); g(10, f6(mn[0])); g(20, f6(mn[1])); g(30, 0);
    g(9, '$EXTMAX'); g(10, f6(mx[0])); g(20, f6(mx[1])); g(30, 0);
    g(9, '$LIMMIN'); g(10, f6(mn[0])); g(20, f6(mn[1]));
    g(9, '$LIMMAX'); g(10, f6(mx[0])); g(20, f6(mx[1]));
    g(9, '$TEXTSIZE'); g(40, 2.5);
    g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'TABLES');
    g(0, 'TABLE'); g(2, 'LTYPE'); g(70, 1); g(0, 'LTYPE'); g(2, 'CONTINUOUS'); g(70, 0); g(3, 'Solid line'); g(72, 65); g(73, 0); g(40, 0); g(0, 'ENDTAB');
    g(0, 'TABLE'); g(2, 'LAYER'); g(70, this.layers.size);
    for (const [n, c] of this.layers) { g(0, 'LAYER'); g(2, n); g(70, 0); g(62, c); g(6, 'CONTINUOUS'); }
    g(0, 'ENDTAB');
    g(0, 'TABLE'); g(2, 'STYLE'); g(70, 1); g(0, 'STYLE'); g(2, 'STANDARD'); g(70, 0); g(40, 0); g(41, 1); g(50, 0); g(71, 0); g(42, 2.5); g(3, 'txt'); g(4, ''); g(0, 'ENDTAB');
    g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'BLOCKS'); g(0, 'ENDSEC');
    g(0, 'SECTION'); g(2, 'ENTITIES');
    const tail = ['  0', 'ENDSEC', '  0', 'EOF', ''];
    void units;
    return encode1253([...head, ...this.out, ...tail].join('\r\n'));
  }
}

// =====================================================================
// Γεωμετρία
// =====================================================================
// Douglas–Peucker
export function simplify(pts, eps, closed) {
  if (pts.length < 3) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop();
    const [ax, ay] = pts[a], [bx, by] = pts[b];
    const dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    let md = -1, mi = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs(dy * pts[i][0] - dx * pts[i][1] + bx * ay - by * ax) / L;
      const dd = L < 1e-6 ? Math.hypot(pts[i][0] - ax, pts[i][1] - ay) : d;
      if (dd > md) { md = dd; mi = i; }
    }
    if (md > eps) { keep[mi] = 1; st.push([a, mi], [mi, b]); }
  }
  const out = pts.filter((_, i) => keep[i]);
  if (closed && out.length > 3 && Math.hypot(out[0][0] - out[out.length - 1][0], out[0][1] - out[out.length - 1][1]) < 1e-6) out.pop();
  return out;
}
// κύκλος από σημεία (Kåsa) και πόσο καλά ταιριάζει
export function fitCircle(pts) {
  const n = pts.length; if (n < 5) return null;
  let mx = 0, my = 0; for (const p of pts) { mx += p[0]; my += p[1]; } mx /= n; my /= n;
  let suu = 0, svv = 0, suv = 0, suuu = 0, svvv = 0, suvv = 0, svuu = 0;
  for (const p of pts) { const u = p[0] - mx, v = p[1] - my; suu += u * u; svv += v * v; suv += u * v; suuu += u * u * u; svvv += v * v * v; suvv += u * v * v; svuu += v * u * u; }
  const det = suu * svv - suv * suv; if (Math.abs(det) < 1e-9) return null;
  const b1 = (suuu + suvv) / 2, b2 = (svvv + svuu) / 2;
  const uc = (b1 * svv - b2 * suv) / det, vc = (suu * b2 - suv * b1) / det;
  const cx = uc + mx, cy = vc + my, r = Math.sqrt(uc * uc + vc * vc + (suu + svv) / n);
  let err = 0; for (const p of pts) err = Math.max(err, Math.abs(Math.hypot(p[0] - cx, p[1] - cy) - r));
  return { c: [cx, cy], r, err };
}
// καμπύλη ως κύκλος ή τόξο (αν ταιριάζει), αλλιώς null
function asArc(pts, tol, closedHint) {
  if (pts.length < 8) return null;
  const fc = fitCircle(pts); if (!fc || fc.r < 3 || fc.r > 1e6) return null;
  if (fc.err > Math.max(tol, fc.r * 0.02)) return null;
  // σχεδόν ευθεία: δεν είναι τόξο
  const A = pts[0], B = pts[pts.length - 1], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
  if (L > 1e-6) { let sag = 0; for (const p of pts) sag = Math.max(sag, Math.abs((B[1] - A[1]) * p[0] - (B[0] - A[0]) * p[1] + B[0] * A[1] - B[1] * A[0]) / L); if (sag < tol * 2.5 && L > 3 * sag) return null; }
  // σάρωση γωνιών
  const ang = pts.map(p => Math.atan2(p[1] - fc.c[1], p[0] - fc.c[0]));
  let sweep = 0; for (let i = 1; i < ang.length; i++) { let d = ang[i] - ang[i - 1]; if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; sweep += d; }
  const closeEnough = Math.hypot(pts[0][0] - pts[pts.length - 1][0], pts[0][1] - pts[pts.length - 1][1]) < Math.max(tol * 2, fc.r * 0.15);
  if (Math.abs(sweep) > Math.PI * 1.85 && (closeEnough || closedHint)) return { type: 'circle', c: fc.c, r: fc.r };
  if (Math.abs(sweep) < Math.PI / 4) return null;
  // τόξο: αριστερόστροφα από start σε end
  let a0 = ang[0], a1 = ang[ang.length - 1];
  if (sweep < 0) [a0, a1] = [a1, a0];
  return { type: 'arc', c: fc.c, r: fc.r, a0: a0 * 180 / Math.PI, a1: a1 * 180 / Math.PI };
}
// ίσιωμα σχεδόν οριζόντιων / κάθετων τμημάτων
function straighten(pts, deg = 3) {
  const t = Math.tan(deg * Math.PI / 180);
  const p = pts.map(q => q.slice());
  for (let i = 1; i < p.length; i++) {
    const dx = p[i][0] - p[i - 1][0], dy = p[i][1] - p[i - 1][1];
    if (Math.abs(dx) > 2 && Math.abs(dy) <= Math.abs(dx) * t) { const y = (p[i][1] + p[i - 1][1]) / 2; p[i][1] = y; p[i - 1][1] = y; }
    else if (Math.abs(dy) > 2 && Math.abs(dx) <= Math.abs(dy) * t) { const x = (p[i][0] + p[i - 1][0]) / 2; p[i][0] = x; p[i - 1][0] = x; }
  }
  return p;
}

// =====================================================================
// Εικόνα σε DXF
// =====================================================================
const tick = () => new Promise(r => setTimeout(r, 0));
// εικόνα → γκρι, σε μέγιστη διάσταση max
export async function loadRaster(src, max = 2000) {
  let bmp;
  if (src instanceof HTMLCanvasElement) bmp = src;
  else {
    const blob = new Blob([src]);
    try { bmp = await createImageBitmap(blob); }
    catch {
      const url = URL.createObjectURL(blob);
      bmp = await new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error('Η εικόνα δεν διαβάζεται')); im.src = url; });
    }
  }
  const W0 = bmp.width, H0 = bmp.height, k = Math.min(1, max / Math.max(W0, H0));
  const W = Math.max(1, Math.round(W0 * k)), H = Math.max(1, Math.round(H0 * k));
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); g.drawImage(bmp, 0, 0, W, H);
  const d = g.getImageData(0, 0, W, H).data;
  const gray = new Uint8Array(W * H);
  for (let i = 0, j = 0; i < gray.length; i++, j += 4) gray[i] = (d[j] * 77 + d[j + 1] * 150 + d[j + 2] * 29) >> 8;
  return { W, H, W0, H0, gray, canvas: cv };
}
// θολό φόντο (για να φύγουν σκιές και κιτρινίλα του χαρτιού)
function background(gray, W, H) {
  const s = Math.max(4, Math.round(Math.max(W, H) / 64));
  const w = Math.ceil(W / s), h = Math.ceil(H / s);
  const small = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    // φωτεινότερο σημείο του κελιού ≈ χαρτί
    let m = 0; const ys = y * s, xs = x * s;
    for (let yy = ys; yy < Math.min(H, ys + s); yy += 2) for (let xx = xs; xx < Math.min(W, xs + s); xx += 2) { const v = gray[yy * W + xx]; if (v > m) m = v; }
    small[y * w + x] = m;
  }
  // λίγο θόλωμα
  const blur = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let t = 0, n = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) { const X = x + dx, Y = y + dy; if (X >= 0 && Y >= 0 && X < w && Y < h) { t += small[Y * w + X]; n++; } }
    blur[y * w + x] = t / n;
  }
  return (x, y) => blur[Math.min(h - 1, (y / s) | 0) * w + Math.min(w - 1, (x / s) | 0)];
}
function otsu(hist, total) {
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = 0, th = 128;
  for (let t = 0; t < 256; t++) {
    wB += hist[t]; if (!wB) continue; const wF = total - wB; if (!wF) break;
    sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF, v = wB * wF * (mB - mF) ** 2;
    if (v > best) { best = v; th = t; }
  }
  return th;
}
// Ανάλυση: είναι καθαρό σχέδιο ή φωτογραφία;
function analyse(norm, bin, W, H, comps) {
  let mid = 0, ink = 0;
  const N = W * H;
  for (let i = 0; i < N; i += 3) { const v = norm[i]; if (v > 70 && v < 200) mid++; }
  for (let i = 0; i < N; i++) ink += bin[i];
  const midR = mid / (N / 3), inkR = ink / N, compsPerMP = comps / (N / 1e6);
  let level = 'good', why = '';
  if (midR > 0.22 || inkR > 0.32 || compsPerMP > 2500) { level = 'bad'; why = 'photo'; }
  else if (midR > 0.1 || inkR > 0.2 || compsPerMP > 900) { level = 'fair'; why = 'busy'; }
  return { level, why, midR, inkR, compsPerMP };
}
// συνδεδεμένα κομμάτια· σβήνει όσα είναι μικρότερα από minArea
function cleanSmall(bin, W, H, minArea) {
  const lab = new Int32Array(W * H), stack = new Int32Array(W * H);
  let n = 0, kept = 0;
  for (let i = 0; i < W * H; i++) {
    if (!bin[i] || lab[i]) continue;
    n++; let sp = 0, area = 0; stack[sp++] = i; lab[i] = n;
    const list = [];
    while (sp) {
      const p = stack[--sp]; list.push(p); area++;
      const x = p % W, y = (p / W) | 0;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue; const X = x + dx, Y = y + dy;
        if (X < 0 || Y < 0 || X >= W || Y >= H) continue; const q = Y * W + X;
        if (bin[q] && !lab[q]) { lab[q] = n; stack[sp++] = q; }
      }
    }
    if (area < minArea) for (const p of list) bin[p] = 0; else kept++;
  }
  return { total: n, kept };
}
// Zhang–Suen: λέπτυνση σε γραμμή πάχους 1 εικονοστοιχείου
async function thin(src, W, H) {
  const b = new Uint8Array(src);
  const del = [];
  let changed = true, it = 0;
  while (changed && it < 200) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      del.length = 0;
      for (let y = 1; y < H - 1; y++) {
        const r = y * W;
        for (let x = 1; x < W - 1; x++) {
          const i = r + x; if (!b[i]) continue;
          const p2 = b[i - W], p3 = b[i - W + 1], p4 = b[i + 1], p5 = b[i + W + 1], p6 = b[i + W], p7 = b[i + W - 1], p8 = b[i - 1], p9 = b[i - W - 1];
          const B = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9; if (B < 2 || B > 6) continue;
          const A = (!p2 && p3) + (!p3 && p4) + (!p4 && p5) + (!p5 && p6) + (!p6 && p7) + (!p7 && p8) + (!p8 && p9) + (!p9 && p2);
          if (A !== 1) continue;
          if (pass === 0 ? (p2 * p4 * p6 === 0 && p4 * p6 * p8 === 0) : (p2 * p4 * p8 === 0 && p2 * p6 * p8 === 0)) del.push(i);
        }
      }
      if (del.length) { changed = true; for (const i of del) b[i] = 0; }
    }
    if (++it % 4 === 0) await tick();
  }
  return b;
}
const N8 = [[1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1], [0, -1], [1, -1]];
// σκελετός → διαδρομές. Οι διασταυρώσεις (ομάδες γειτονικών κόμβων) μετράνε ως ένα σημείο.
function traceSkeleton(sk, W, H, spur) {
  const N = W * H, deg = new Uint8Array(N);
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const i = y * W + x; if (!sk[i]) continue;
    let d = 0; for (const [dx, dy] of N8) d += sk[i + dy * W + dx]; deg[i] = d;
  }
  const isNode = i => sk[i] && deg[i] !== 2;
  // ομάδες κόμβων
  const cl = new Int32Array(N).fill(-1), cent = [];
  for (let i = 0; i < N; i++) {
    if (!isNode(i) || cl[i] >= 0) continue;
    const id = cent.length, st = [i]; cl[i] = id; let sx = 0, sy = 0, n = 0, d1 = true;
    while (st.length) {
      const p = st.pop(); sx += p % W; sy += (p / W) | 0; n++; if (deg[p] !== 1) d1 = false;
      const x = p % W, y = (p / W) | 0;
      for (const [dx, dy] of N8) { const q = (y + dy) * W + x + dx; if (q >= 0 && q < N && isNode(q) && cl[q] < 0) { cl[q] = id; st.push(q); } }
    }
    cent.push({ p: [sx / n, sy / n], end: d1 && n === 1, cnt: 0 });
  }
  const seen = new Uint8Array(N);
  const paths = [];
  const nextOf = (cur, prev) => {
    const x = cur % W, y = (cur / W) | 0; let best = -1;
    for (const [dx, dy] of N8) {
      const q = (y + dy) * W + x + dx; if (q === prev || !sk[q]) continue;
      if (isNode(q)) { if (cl[q] !== cl[prev] || !isNode(prev)) return q; continue; }
      if (!seen[q]) best = q;
    }
    return best;
  };
  for (let i = 0; i < N; i++) {
    if (!isNode(i)) continue;
    const x = i % W, y = (i / W) | 0;
    for (const [dx, dy] of N8) {
      const q = (y + dy) * W + x + dx;
      if (!sk[q] || isNode(q) || seen[q]) continue;
      const pts = [cent[cl[i]].p]; let prev = i, cur = q, endC = -1;
      for (let g = 0; g < N; g++) {
        if (isNode(cur)) { endC = cl[cur]; break; }
        seen[cur] = 1; pts.push([cur % W, (cur / W) | 0]);
        const nx = nextOf(cur, prev); if (nx < 0) break;
        prev = cur; cur = nx;
      }
      if (endC >= 0) pts.push(cent[endC].p);
      paths.push({ pts, a: cl[i], b: endC });
    }
  }
  // καθαροί βρόχοι (κύκλοι χωρίς διασταυρώσεις)
  for (let i = 0; i < N; i++) {
    if (!sk[i] || isNode(i) || seen[i]) continue;
    const pts = []; let prev = -1, cur = i;
    for (let g = 0; g < N && cur >= 0 && !seen[cur]; g++) { seen[cur] = 1; pts.push([cur % W, (cur / W) | 0]); const nx = nextOf(cur, prev); prev = cur; cur = nx; }
    if (pts.length > 4) { pts.push(pts[0]); paths.push({ pts, a: -1, b: -1, loop: true }); }
  }
  // κλαδάκια
  const count = () => { cent.forEach(c => c.cnt = 0); for (const P of paths) { if (P.dead) continue; if (P.a >= 0) cent[P.a].cnt++; if (P.b >= 0) cent[P.b].cnt++; } };
  for (let pass = 0; pass < 2; pass++) {
    count();
    for (const P of paths) {
      if (P.dead || P.loop || P.pts.length >= spur) continue;
      const ea = P.a < 0 || cent[P.a].cnt === 1, eb = P.b < 0 || cent[P.b].cnt === 1;
      if ((ea && P.b >= 0 && cent[P.b].cnt >= 3) || (eb && P.a >= 0 && cent[P.a].cnt >= 3) || (ea && eb && P.pts.length < 4)) P.dead = true;
    }
  }
  // ενώσεις εκεί που μένουν ακριβώς δύο κομμάτια
  let segs = paths.filter(P => !P.dead && P.pts.length >= 2).map(P => ({ ...P }));
  for (let pass = 0; pass < 6; pass++) {
    const at = new Map();
    segs.forEach((S, k) => { if (S.loop) return; for (const [e, c] of [[0, S.a], [1, S.b]]) if (c >= 0) { if (!at.has(c)) at.set(c, []); at.get(c).push([k, e]); } });
    const dead = new Set(); let joined = 0;
    for (const [c, list] of at) {
      if (list.length !== 2) continue;
      const [[i, ei], [j, ej]] = list; if (dead.has(i) || dead.has(j)) continue;
      if (i === j) { segs[i].loop = true; segs[i].a = segs[i].b = -1; continue; }
      const A = ei ? segs[i].pts : segs[i].pts.slice().reverse(), Ae = ei ? segs[i].a : segs[i].b;
      const B = ej ? segs[j].pts.slice().reverse() : segs[j].pts, Be = ej ? segs[j].a : segs[j].b;
      segs[i] = { pts: [...A, ...B.slice(1)], a: Ae, b: Be }; dead.add(j); joined++;
      if (Ae === Be && Ae === c) segs[i].loop = true;
    }
    segs = segs.filter((_, k) => !dead.has(k));
    if (!joined) break;
  }
  return segs.map(S => ({ pts: S.pts, loop: !!S.loop || (S.a >= 0 && S.a === S.b) }));
}
// περίγραμμα (marching squares) → κλειστές γραμμές
function traceOutline(bin, W, H) {
  const at = (x, y) => (x >= 0 && y >= 0 && x < W && y < H) ? bin[y * W + x] : 0;
  const segs = new Map(), ptOf = new Map(); // από σημείο → προς σημεία
  const K = (x, y) => (Math.round(x * 2) + 4) * 100000 + (Math.round(y * 2) + 4);
  const add = (a, b) => { const k = K(...a); if (!segs.has(k)) { segs.set(k, []); ptOf.set(k, a); } segs.get(k).push(b); };
  for (let y = -1; y < H; y++) for (let x = -1; x < W; x++) {
    const tl = at(x, y), tr = at(x + 1, y), br = at(x + 1, y + 1), bl = at(x, y + 1);
    const c = tl * 8 + tr * 4 + br * 2 + bl; if (!c || c === 15) continue;
    const T = [x + 0.5, y], R = [x + 1, y + 0.5], B = [x + 0.5, y + 1], L = [x, y + 0.5];
    const t = {
      1: [[B, L]], 2: [[R, B]], 3: [[R, L]], 4: [[T, R]], 5: [[T, L], [B, R]], 6: [[T, B]], 7: [[T, L]],
      8: [[L, T]], 9: [[B, T]], 10: [[L, B], [R, T]], 11: [[R, T]], 12: [[L, R]], 13: [[B, R]], 14: [[L, B]],
    }[c];
    for (const [a, b] of t) add(a, b);
  }
  const loops = [];
  for (const [k0, list] of segs) {
    while (list.length) {
      const pts = [ptOf.get(k0)];
      let cur = list.pop(), guard = 0;
      for (;;) {
        pts.push(cur);
        const kc = K(...cur); if (kc === k0 || ++guard > 1e6) break;
        const nl = segs.get(kc); if (!nl || !nl.length) break;
        cur = nl.pop();
      }
      if (pts.length > 4) loops.push({ pts, loop: true });
    }
  }
  return loops;
}
// Ρυθμίσεις: mode 'center' | 'outline', detail 0..1, clean 0..1, straight, arcs
export async function traceImage(R, opts, cache = {}) {
  const { W, H, gray } = R;
  // 1. καθαρό ασπρόμαυρο (κρατιέται όσο δεν αλλάζει το «καθάρισμα»)
  if (!cache.norm) {
    const bg = background(gray, W, H);
    const norm = new Uint8Array(W * H), hist = new Uint32Array(256);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; const v = Math.min(255, Math.round(gray[i] * 255 / Math.max(30, bg(x, y)))); norm[i] = v; hist[v]++; }
    cache.norm = norm; cache.th = Math.min(200, Math.max(90, otsu(hist, W * H)));
    await tick();
  }
  const cKey = `${opts.clean}`;
  if (cache.cKey !== cKey) {
    const bin = new Uint8Array(W * H);
    for (let i = 0; i < W * H; i++) bin[i] = cache.norm[i] < cache.th ? 1 : 0;
    const total = cleanSmall(bin.slice(), W, H, 1).total;
    const minArea = Math.round((4 + opts.clean * 120) * Math.max(1, (W * H) / 2e6));
    cleanSmall(bin, W, H, minArea);
    cache.bin = bin; cache.cKey = cKey; cache.sk = null;
    cache.quality = analyse(cache.norm, bin, W, H, total);
    await tick();
  }
  // πάχος γραμμών (μέσος όρος): εμβαδό μελανιού / μήκος σκελετού
  let raw;
  if (opts.mode === 'outline') raw = traceOutline(cache.bin, W, H);
  else {
    if (!cache.sk) cache.sk = await thin(cache.bin, W, H);
    let ink = 0, sk = 0; for (let i = 0; i < W * H; i++) { ink += cache.bin[i]; sk += cache.sk[i]; }
    cache.stroke = sk ? ink / sk : 2;
    raw = traceSkeleton(cache.sk, W, H, Math.max(6, cache.stroke * 1.6));
  }
  await tick();
  // 2. απλοποίηση, κύκλοι, ίσιωμα
  const eps = 0.5 + (1 - opts.detail) * 2.6;
  const ents = [];
  for (const P of raw) {
    if (opts.arcs) {
      const a = asArc(P.pts, Math.max(1.2, eps), P.loop);
      if (a) { ents.push(a); continue; }
    }
    let s = simplify(P.pts, eps, P.loop);
    if (opts.straight) s = straighten(s);
    if (s.length >= 2) ents.push({ type: 'poly', pts: s, closed: P.loop && s.length > 2 });
  }
  return { ents: mergeArcs(ents), quality: cache.quality, W, H };
}
// τόξα με ίδιο κέντρο και ακτίνα που κλείνουν κύκλο → κύκλος
function mergeArcs(ents) {
  const arcs = ents.filter(e => e.type === 'arc'), rest = ents.filter(e => e.type !== 'arc');
  const used = new Set();
  for (let i = 0; i < arcs.length; i++) {
    if (used.has(i)) continue;
    const g = [i], A = arcs[i], tol = Math.max(2, A.r * 0.06);
    for (let j = i + 1; j < arcs.length; j++) { const B = arcs[j]; if (!used.has(j) && Math.hypot(A.c[0] - B.c[0], A.c[1] - B.c[1]) < tol && Math.abs(A.r - B.r) < tol) g.push(j); }
    const sweep = g.reduce((t, k) => { let d = arcs[k].a1 - arcs[k].a0; while (d <= 0) d += 360; return t + d; }, 0);
    if (g.length > 1 && sweep > 290) {
      g.forEach(k => used.add(k));
      const n = g.length, c = [g.reduce((t, k) => t + arcs[k].c[0], 0) / n, g.reduce((t, k) => t + arcs[k].c[1], 0) / n], r = g.reduce((t, k) => t + arcs[k].r, 0) / n;
      rest.push({ type: 'circle', c, r });
    }
  }
  return [...rest, ...arcs.filter((_, i) => !used.has(i))];
}
// όρια των σχεδίων (σε εικονοστοιχεία)
export function entsBox(ents) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const e = (x, y) => { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; };
  for (const t of ents) { if (t.type === 'poly') for (const p of t.pts) e(...p); else { e(t.c[0] - t.r, t.c[1] - t.r); e(t.c[0] + t.r, t.c[1] + t.r); } }
  return isFinite(x0) ? { x0, y0, x1, y1, w: x1 - x0, h: y1 - y0 } : { x0: 0, y0: 0, x1: 1, y1: 1, w: 1, h: 1 };
}
// εικονοστοιχεία → DXF (y προς τα πάνω), ώστε το πλάτος να είναι widthUnits
export function traceToDxf(ents, widthUnits) {
  const b = entsBox(ents), k = widthUnits / (b.w || 1);
  const T = p => [(p[0] - b.x0) * k, (b.y1 - p[1]) * k];
  const w = new DxfWriter();
  const LN = w.layer('LINES', 7), CI = w.layer('CIRCLES', 4);
  for (const t of ents) {
    if (t.type === 'poly') w.poly(t.pts.map(T), t.closed, LN);
    else if (t.type === 'circle') w.circle(T(t.c), t.r * k, CI);
    // η y αντιστρέφεται: οι γωνίες αλλάζουν πρόσημο και φορά
    else w.arc(T(t.c), t.r * k, -t.a1, -t.a0, CI);
  }
  return w;
}
// προεπισκόπηση σε SVG (σε εικονοστοιχεία της εικόνας)
export function entsSvgPath(ents) {
  const r = v => Math.round(v * 10) / 10;
  let d = '';
  for (const t of ents) {
    if (t.type === 'poly') { d += 'M' + t.pts.map(p => r(p[0]) + ' ' + r(p[1])).join('L'); if (t.closed) d += 'Z'; }
    else if (t.type === 'circle') d += `M${r(t.c[0] - t.r)} ${r(t.c[1])}a${r(t.r)} ${r(t.r)} 0 1 0 ${r(2 * t.r)} 0a${r(t.r)} ${r(t.r)} 0 1 0 ${r(-2 * t.r)} 0`;
    else {
      const a0 = t.a0 * Math.PI / 180, a1 = t.a1 * Math.PI / 180;
      let sw = a1 - a0; while (sw <= 0) sw += 2 * Math.PI;
      d += `M${r(t.c[0] + t.r * Math.cos(a0))} ${r(t.c[1] + t.r * Math.sin(a0))}A${r(t.r)} ${r(t.r)} 0 ${sw > Math.PI ? 1 : 0} 1 ${r(t.c[0] + t.r * Math.cos(a1))} ${r(t.c[1] + t.r * Math.sin(a1))}`;
    }
  }
  return d;
}
export function entsCount(ents) {
  const c = { poly: 0, circle: 0, arc: 0 };
  for (const t of ents) c[t.type]++;
  return c;
}

// =====================================================================
// PDF σε DXF
// =====================================================================
const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3], m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
function bez(p0, p1, p2, p3, n) {
  const out = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n, u = 1 - t;
    out.push([u * u * u * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t * t * t * p3[0], u * u * u * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t * t * t * p3[1]]);
  }
  return out;
}
const hex = c => c.toString(16).padStart(2, '0');
function colorOf(args) {
  if (typeof args?.[0] === 'string') return args[0].toLowerCase();
  if (args && args.length >= 3) return '#' + [0, 1, 2].map(i => hex(Math.max(0, Math.min(255, Math.round(args[i] > 1 ? args[i] : args[i] * 255))))).join('');
  return '#000000';
}
// χρώμα → κοντινότερο χρώμα AutoCAD (1–9)
const ACI_BASIC = [[1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [7, 0, 0, 0], [8, 128, 128, 128], [9, 192, 192, 192]];
function nearestAci(h) {
  const r = parseInt(h.slice(1, 3), 16), g = parseInt(h.slice(3, 5), 16), b = parseInt(h.slice(5, 7), 16);
  let best = 7, bd = Infinity;
  for (const [n, R, G, B] of ACI_BASIC) { const d = (r - R) ** 2 + (g - G) ** 2 + (b - B) ** 2; if (d < bd) { bd = d; best = n; } }
  return best;
}
// μία σελίδα PDF → οντότητες σε μονάδες PDF (pt), y προς τα πάνω
export async function pdfPageVectors(page, { text = true, fills = true } = {}) {
  const OPS = pdfjsLib.OPS;
  const ol = await page.getOperatorList();
  const [vx0, vy0] = page.view;
  let ctm = [1, 0, 0, 1, -vx0, -vy0];
  const stack = [];
  let stroke = '#000000', fillC = '#000000';
  const out = []; let images = 0;
  let sub = [], cur = null, subs = [];
  const flush = () => { if (sub.length > 1) subs.push({ pts: sub, closed: sub.closed }); sub = []; };
  const ops = ol.fnArray, args = ol.argsArray;
  for (let k = 0; k < ops.length; k++) {
    const fn = ops[k], a = args[k];
    switch (fn) {
      case OPS.save: stack.push([ctm, stroke, fillC]); break;
      case OPS.restore: if (stack.length) [ctm, stroke, fillC] = stack.pop(); break;
      case OPS.transform: ctm = mul(ctm, a); break;
      case OPS.paintFormXObjectBegin: stack.push([ctm, stroke, fillC]); if (a?.[0]) ctm = mul(ctm, a[0]); break;
      case OPS.paintFormXObjectEnd: if (stack.length) [ctm, stroke, fillC] = stack.pop(); break;
      case OPS.setStrokeRGBColor: case OPS.setStrokeColor: stroke = colorOf(a); break;
      case OPS.setFillRGBColor: case OPS.setFillColor: fillC = colorOf(a); break;
      case OPS.setStrokeGray: { const v = hex(Math.round((a?.[0] ?? 0) * 255)); stroke = '#' + v + v + v; break; }
      case OPS.setFillGray: { const v = hex(Math.round((a?.[0] ?? 0) * 255)); fillC = '#' + v + v + v; break; }
      case OPS.paintImageXObject: case OPS.paintInlineImageXObject: case OPS.paintImageMaskXObject: images++; break;
      case OPS.constructPath: {
        const [pops, pargs] = a; let j = 0;
        for (const op of pops) {
          if (op === OPS.moveTo) { flush(); cur = [pargs[j], pargs[j + 1]]; sub.push(ap(ctm, ...cur)); j += 2; }
          else if (op === OPS.lineTo) { cur = [pargs[j], pargs[j + 1]]; sub.push(ap(ctm, ...cur)); j += 2; }
          else if (op === OPS.curveTo || op === OPS.curveTo2 || op === OPS.curveTo3) {
            let p1, p2, p3;
            if (op === OPS.curveTo) { p1 = [pargs[j], pargs[j + 1]]; p2 = [pargs[j + 2], pargs[j + 3]]; p3 = [pargs[j + 4], pargs[j + 5]]; j += 6; }
            else if (op === OPS.curveTo2) { p1 = cur; p2 = [pargs[j], pargs[j + 1]]; p3 = [pargs[j + 2], pargs[j + 3]]; j += 4; }
            else { p1 = [pargs[j], pargs[j + 1]]; p2 = p3 = [pargs[j + 2], pargs[j + 3]]; j += 4; }
            if (!sub.length && cur) sub.push(ap(ctm, ...cur));
            const P0 = sub[sub.length - 1] || ap(ctm, ...(cur || p1));
            const Q = [ap(ctm, ...p1), ap(ctm, ...p2), ap(ctm, ...p3)];
            const len = Math.hypot(Q[2][0] - P0[0], Q[2][1] - P0[1]) + Math.hypot(Q[0][0] - P0[0], Q[0][1] - P0[1]);
            sub.push(...bez(P0, Q[0], Q[1], Q[2], Math.max(4, Math.min(24, Math.ceil(len / 3)))));
            sub.curved = true; cur = p3;
          } else if (op === OPS.rectangle) {
            flush(); const [x, y, w, h] = pargs.slice(j, j + 4); j += 4;
            sub = [ap(ctm, x, y), ap(ctm, x + w, y), ap(ctm, x + w, y + h), ap(ctm, x, y + h)]; sub.closed = true; flush(); cur = [x, y];
          } else if (op === OPS.closePath) { sub.closed = true; flush(); }
        }
        break;
      }
      case OPS.stroke: case OPS.closeStroke: case OPS.fill: case OPS.eoFill: case OPS.fillStroke: case OPS.eoFillStroke: case OPS.closeFillStroke: case OPS.closeEOFillStroke: case OPS.endPath: {
        flush();
        const isStroke = fn !== OPS.fill && fn !== OPS.eoFill && fn !== OPS.endPath;
        const isFill = fn === OPS.fill || fn === OPS.eoFill;
        if (fn === OPS.closeStroke || fn === OPS.closeFillStroke || fn === OPS.closeEOFillStroke) for (const s of subs) s.closed = true;
        if (isStroke || (isFill && fills)) for (const s of subs) out.push({ ...s, color: isStroke ? stroke : fillC, filled: isFill });
        subs = [];
        break;
      }
    }
  }
  const texts = [];
  if (text) {
    const tc = await page.getTextContent();
    for (const it of tc.items) {
      if (!it.str || !it.str.trim()) continue;
      const m = mul([1, 0, 0, 1, -vx0, -vy0], it.transform);
      const size = Math.hypot(m[2], m[3]);
      texts.push({ p: [m[4], m[5]], h: size * 0.72, s: it.str, rot: Math.atan2(m[1], m[0]) * 180 / Math.PI });
    }
  }
  return { paths: out, texts, images, w: page.view[2] - vx0, h: page.view[3] - vy0 };
}
// σελίδες → DXF. scale: 1:N (π.χ. 100), units: 'mm' | 'm' | 'cm' | 'pt'
export function vectorsToDxf(pages, { scale = 1, units = 'mm', colors = true, arcs = true } = {}) {
  const k = units === 'pt' ? 1 : (25.4 / 72) * scale / ({ mm: 1, cm: 10, m: 1000 }[units] || 1);
  const w = new DxfWriter();
  const TX = w.layer('TEXT', 7);
  const seen = new Set();
  let ox = 0;
  for (const pg of pages) {
    const T = p => [(p[0] + ox) * k, p[1] * k];
    for (const s of pg.paths) {
      const L = colors && s.color !== '#000000' && s.color !== '#ffffff' ? w.layer('COLOR_' + s.color.slice(1).toUpperCase(), nearestAci(s.color)) : w.layer('LINES', 7);
      const pts = s.pts.filter((p, i) => !i || Math.hypot(p[0] - s.pts[i - 1][0], p[1] - s.pts[i - 1][1]) > 1e-4);
      if (pts.length < 2) continue;
      const sig = pts.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(';');
      if (seen.has(sig)) continue; seen.add(sig);
      if (arcs && s.curved) {
        const a = asArc(pts, 0.25, s.closed);
        if (a && a.type === 'circle') { w.circle(T(a.c), a.r * k, L); continue; }
        if (a && a.type === 'arc' && !s.closed) { w.arc(T(a.c), a.r * k, a.a0, a.a1, L); continue; }
      }
      if (pts.length === 2) w.line(T(pts[0]), T(pts[1]), L);
      else w.poly(pts.map(T), !!s.closed, L);
    }
    for (const t of pg.texts) w.text(T(t.p), t.h * k, t.s, t.rot, TX);
    ox += pg.w + 20;
  }
  return w;
}

// =====================================================================
// DXF σε PDF
// =====================================================================
function decodeDxf(data) {
  if (/^AutoCAD Binary DXF/.test(new TextDecoder('latin1').decode(data.subarray(0, 22)))) throw new Error('Το DXF είναι σε δυαδική μορφή. Αποθήκευσέ το ως DXF κειμένου (ASCII).');
  try { return new TextDecoder('utf-8', { fatal: true }).decode(data); }
  catch {
    const head = new TextDecoder('latin1').decode(data.subarray(0, 20000));
    const cp = head.match(/\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*ANSI_(\d+)/i)?.[1] || '1253';
    try { return new TextDecoder('windows-' + cp).decode(data); } catch { return new TextDecoder('windows-1253').decode(data); }
  }
}
const unesc = s => s.replace(/\\U\+([0-9a-fA-F]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/%%[cC]/g, '⌀').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±').replace(/%%%/g, '%').replace(/%%[uUoO]/g, '');
function mtextPlain(s) {
  return unesc(s).replace(/\\P/g, '\n').replace(/\\[Ss]([^;^]*)[\^#/]([^;]*);/g, '$1/$2')
    .replace(/\\[ACcFfHhQqTtWw][^;]*;/g, '').replace(/\\[LlOoKk]/g, '').replace(/\\~/g, ' ').replace(/[{}]/g, '').replace(/\\\\/g, '\\');
}
export function parseDxf(data) {
  const txt = decodeDxf(data);
  const lines = txt.split(/\r?\n/);
  const pairs = [];
  for (let i = 0; i + 1 < lines.length; i += 2) { const c = parseInt(lines[i], 10); if (isNaN(c)) { i--; continue; } pairs.push([c, lines[i + 1].replace(/\r$/, '')]); }
  const layers = {}, blocks = {}, header = {};
  const model = [];
  let i = 0, section = null, curBlock = null, lastPoly = null;
  const readEnt = () => {
    const type = pairs[i][1]; i++;
    const g = { _: type, list: [] };
    while (i < pairs.length && pairs[i][0] !== 0) { const [c, v] = pairs[i]; g.list.push([c, v]); if (!(c in g)) g[c] = v; i++; }
    return g;
  };
  while (i < pairs.length) {
    const [c, v] = pairs[i];
    if (c === 0 && v === 'SECTION') { section = pairs[i + 1]?.[1]; i += 2; continue; }
    if (c === 0 && v === 'ENDSEC') { section = null; i++; continue; }
    if (c === 0 && v === 'EOF') break;
    if (section === 'HEADER' && c === 9) { const name = v; i++; const vals = []; while (i < pairs.length && pairs[i][0] !== 9 && pairs[i][0] !== 0) { vals.push(pairs[i][1]); i++; } header[name] = vals; continue; }
    if (c !== 0) { i++; continue; }
    if (section === 'TABLES' && v === 'LAYER') { const e = readEnt(); if (e[2] != null) layers[e[2]] = { color: +(e[62] ?? 7), flags: +(e[70] ?? 0), lw: e[370] != null ? +e[370] : null }; continue; }
    if (section === 'BLOCKS') {
      if (v === 'BLOCK') { const e = readEnt(); curBlock = { name: e[2], base: [+(e[10] || 0), +(e[20] || 0)], ents: [] }; blocks[e[2]] = curBlock; continue; }
      if (v === 'ENDBLK') { readEnt(); curBlock = null; continue; }
    }
    if (section === 'ENTITIES' || (section === 'BLOCKS' && curBlock)) {
      const e = readEnt();
      const target = section === 'ENTITIES' ? model : curBlock.ents;
      if (e._ === 'VERTEX' && lastPoly) { lastPoly.verts.push(e); continue; }
      if (e._ === 'SEQEND') { lastPoly = null; continue; }
      if (e._ === 'POLYLINE') { e.verts = []; lastPoly = e; }
      else if (e._ !== 'ATTRIB') lastPoly = null;
      target.push(e);
      continue;
    }
    i++;
  }
  // χαρτί: αν υπάρχουν οντότητες στον χώρο μοντέλου, αγνοούνται του χαρτιού
  const ms = model.filter(e => e[67] !== '1');
  return { header, layers, blocks, ents: ms.length ? ms : model };
}
// χρώματα AutoCAD (ACI)
function aciRgb(n) {
  const B = { 1: [255, 0, 0], 2: [255, 255, 0], 3: [0, 255, 0], 4: [0, 255, 255], 5: [0, 0, 255], 6: [255, 0, 255], 7: [0, 0, 0], 8: [128, 128, 128], 9: [192, 192, 192] };
  if (B[n]) return B[n];
  if (n >= 250 && n <= 255) { const v = [51, 80, 105, 130, 190, 255][n - 250]; return [v, v, v]; }
  if (n >= 10 && n <= 249) {
    const h = Math.floor((n - 10) / 10) * 15, k = (n - 10) % 10;
    const V = [1, 1, 0.8, 0.8, 0.6, 0.6, 0.5, 0.5, 0.3, 0.3][k], Sa = k % 2 ? 0.5 : 1;
    const c = V * Sa, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = V - c;
    const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return [(r + m) * 255, (g + m) * 255, (b + m) * 255].map(Math.round);
  }
  return [0, 0, 0];
}
// πάνω σε λευκό χαρτί: πολύ ανοιχτά χρώματα σκουραίνουν λίγο
function paperColor([r, g, b]) {
  const l = 0.299 * r + 0.587 * g + 0.114 * b;
  if (l > 200) { const k = 200 / l; return [r * k, g * k, b * k]; }
  return [r, g, b];
}
// σχήματα από οντότητες (μετασχηματισμένα): { polys: [{pts, closed, color, lw, fill}], texts: [...] }
function bulgePts(a, b, bulge) {
  if (!bulge) return [b];
  const th = 4 * Math.atan(bulge), d = Math.hypot(b[0] - a[0], b[1] - a[1]); if (d < 1e-9) return [b];
  const r = d / (2 * Math.sin(th / 2));
  const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
  const h = Math.sqrt(Math.max(0, r * r - d * d / 4)) * Math.sign(bulge) * (Math.abs(th) > Math.PI ? -1 : 1);
  const nx = -(b[1] - a[1]) / d, ny = (b[0] - a[0]) / d;
  const cx = mx + nx * h, cy = my + ny * h;
  const a0 = Math.atan2(a[1] - cy, a[0] - cx);
  const n = Math.max(4, Math.ceil(Math.abs(th) / (Math.PI / 24)));
  const R = Math.abs(r), out = [];
  for (let i = 1; i <= n; i++) { const t = a0 + th * i / n; out.push([cx + R * Math.cos(t), cy + R * Math.sin(t)]); }
  return out;
}
function arcPts(c, r, a0, a1, ccw = true) {
  let sw = a1 - a0; if (ccw) { while (sw <= 0) sw += 2 * Math.PI; } else { while (sw >= 0) sw -= 2 * Math.PI; }
  const n = Math.max(8, Math.ceil(Math.abs(sw) / (Math.PI / 48)));
  const out = []; for (let i = 0; i <= n; i++) { const t = a0 + sw * i / n; out.push([c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)]); }
  return out;
}
function bspline(ctrl, deg, knots, n = 120) {
  if (ctrl.length < 2) return ctrl;
  deg = Math.min(deg || 3, ctrl.length - 1);
  if (!knots || knots.length !== ctrl.length + deg + 1) { knots = []; const m = ctrl.length + deg + 1; for (let i = 0; i < m; i++) knots.push(i <= deg ? 0 : i >= m - deg - 1 ? 1 : (i - deg) / (m - 2 * deg - 1)); }
  const lo = knots[deg], hi = knots[knots.length - deg - 1], out = [];
  for (let s = 0; s <= n; s++) {
    const t = Math.min(hi - 1e-9, lo + (hi - lo) * s / n);
    let k = deg; while (k < knots.length - deg - 2 && t >= knots[k + 1]) k++;
    const d = []; for (let j = 0; j <= deg; j++) d.push(ctrl[Math.min(ctrl.length - 1, Math.max(0, k - deg + j))].slice());
    for (let r = 1; r <= deg; r++) for (let j = deg; j >= r; j--) {
      const i = k - deg + j, den = knots[i + deg - r + 1] - knots[i]; const al = den ? (t - knots[i]) / den : 0;
      d[j] = [(1 - al) * d[j - 1][0] + al * d[j][0], (1 - al) * d[j - 1][1] + al * d[j][1]];
    }
    out.push(d[deg]);
  }
  return out;
}
function collect(dxf) {
  const polys = [], texts = [];
  let skipped = 0;
  const lay = n => dxf.layers[n] || { color: 7, flags: 0 };
  const visible = n => { const l = lay(n); return l.color >= 0 && !(l.flags & 1); };
  const colorOf = (e, parentColor) => {
    if (e[420] != null) { const v = +e[420]; return [(v >> 16) & 255, (v >> 8) & 255, v & 255]; }
    const c = e[62] != null ? +e[62] : 256;
    if (c === 0) return parentColor || [0, 0, 0];
    if (c === 256) return aciRgb(Math.abs(lay(e[8] || '0').color));
    return aciRgb(Math.abs(c));
  };
  const lwOf = e => { const v = e[370] != null ? +e[370] : (lay(e[8] || '0').lw ?? -1); return v > 0 ? v / 100 : null; };
  const all = (e, c) => e.list.filter(([k]) => k === c).map(([, v]) => +v);
  const walk = (ents, M, parentColor, depth) => {
    if (depth > 8) return;
    const T = (x, y) => ap(M, x, y);
    const sc = Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || 1;
    for (const e of ents) {
      if (e[8] != null && !visible(e[8]) && e._ !== 'INSERT') continue;
      const color = colorOf(e, parentColor), lw = lwOf(e);
      const P = (pts, closed, fillIt) => polys.push({ pts: pts.map(p => T(...p)), closed, color, lw, fill: !!fillIt });
      const x = +(e[10] || 0), y = +(e[20] || 0);
      switch (e._) {
        case 'LINE': P([[x, y], [+(e[11] || 0), +(e[21] || 0)]]); break;
        case 'POINT': P([[x - 0.01, y], [x + 0.01, y]]); break;
        case 'CIRCLE': P(arcPts([x, y], +e[40], 0, 2 * Math.PI), true); break;
        case 'ARC': P(arcPts([x, y], +e[40], (+e[50] || 0) * Math.PI / 180, (+e[51] || 0) * Math.PI / 180)); break;
        case 'ELLIPSE': {
          const mx = +(e[11] || 1), my = +(e[21] || 0), ratio = +(e[40] || 1);
          let s = +(e[41] || 0), t = e[42] != null ? +e[42] : 2 * Math.PI; while (t <= s) t += 2 * Math.PI;
          const n = 96, pts = [];
          for (let k = 0; k <= n; k++) { const a = s + (t - s) * k / n; const cx = Math.cos(a), cy = Math.sin(a) * ratio; pts.push([x + mx * cx - my * cy, y + my * cx + mx * cy]); }
          P(pts, Math.abs(t - s - 2 * Math.PI) < 1e-6); break;
        }
        case 'LWPOLYLINE': {
          const xs = all(e, 10), ys = all(e, 20);
          const bul = []; let vi = -1; for (const [k, v] of e.list) { if (k === 10) vi++; if (k === 42 && vi >= 0) bul[vi] = +v; }
          const closed = (+(e[70] || 0) & 1) === 1;
          const pts = [[xs[0], ys[0]]];
          for (let k = 1; k < xs.length + (closed ? 1 : 0); k++) { const a = [xs[k - 1], ys[k - 1]], b = [xs[k % xs.length], ys[k % xs.length]]; pts.push(...bulgePts(a, b, bul[k - 1] || 0)); }
          if (xs.length) P(pts, closed); break;
        }
        case 'POLYLINE': {
          const fl = +(e[70] || 0); if (fl & (16 | 64)) { skipped++; break; }
          const vs = e.verts.filter(v => !(+(v[70] || 0) & 16));
          const closed = (fl & 1) === 1; if (!vs.length) break;
          const pts = [[+(vs[0][10] || 0), +(vs[0][20] || 0)]];
          for (let k = 1; k < vs.length + (closed ? 1 : 0); k++) { const a = vs[k - 1], b = vs[k % vs.length]; pts.push(...bulgePts([+(a[10] || 0), +(a[20] || 0)], [+(b[10] || 0), +(b[20] || 0)], +(a[42] || 0))); }
          P(pts, closed); break;
        }
        case 'SPLINE': {
          const fx = all(e, 11), fy = all(e, 21);
          if (fx.length >= 2) { const ctrl = fx.map((v, k) => [v, fy[k]]); P(ctrl.length > 2 ? bspline(ctrl, 3, null) : ctrl); }
          else { const cx = all(e, 10), cy = all(e, 20); P(bspline(cx.map((v, k) => [v, cy[k]]), +(e[71] || 3), all(e, 40))); }
          break;
        }
        case 'SOLID': case 'TRACE': {
          const q = [[+e[10], +e[20]], [+e[11], +e[21]], [+(e[13] ?? e[12]), +(e[23] ?? e[22])], [+e[12], +e[22]]];
          P(q, true, true); break;
        }
        case 'LEADER': { const xs = all(e, 10), ys = all(e, 20); P(xs.map((v, k) => [v, ys[k]])); break; }
        case 'HATCH': {
          // μόνο τα όρια (και γέμισμα όταν είναι συμπαγές)
          const solid = +(e[70] || 0) === 1;
          let k = 0; const L = e.list; const loops = [];
          while (k < L.length && L[k][0] !== 91) k++;
          const nLoops = k < L.length ? +L[k][1] : 0; k++;
          for (let li = 0; li < nLoops && k < L.length; li++) {
            while (k < L.length && L[k][0] !== 92) k++; if (k >= L.length) break;
            const type = +L[k][1]; k++;
            const pts = [];
            if (type & 2) {
              // πολυγραμμή
              let hasB = false; while (k < L.length && L[k][0] !== 72) k++; hasB = +L[k][1] === 1; k++;
              while (k < L.length && L[k][0] !== 93) k++; const nv = +L[k][1]; k++;
              const vv = [];
              for (let vi = 0; vi < nv; vi++) {
                while (k < L.length && L[k][0] !== 10) k++; const vx = +L[k][1]; k++;
                while (k < L.length && L[k][0] !== 20) k++; const vy = +L[k][1]; k++;
                let b = 0; if (hasB && L[k] && L[k][0] === 42) { b = +L[k][1]; k++; }
                vv.push([vx, vy, b]);
              }
              if (vv.length) { pts.push([vv[0][0], vv[0][1]]); for (let vi = 1; vi <= vv.length; vi++) { const a = vv[vi - 1], b = vv[vi % vv.length]; pts.push(...bulgePts(a, b, a[2])); } }
            } else {
              while (k < L.length && L[k][0] !== 93) k++; const ne = +L[k][1]; k++;
              for (let ei = 0; ei < ne; ei++) {
                while (k < L.length && L[k][0] !== 72) k++; const et = +L[k][1]; k++;
                const num = c => { while (k < L.length && L[k][0] !== c) k++; return +L[k++][1]; };
                if (et === 1) { const a = [num(10), num(20)], b = [num(11), num(21)]; if (!pts.length) pts.push(a); pts.push(b); }
                else if (et === 2) { const c = [num(10), num(20)], r = num(40), s = num(50), t = num(51), ccw = num(73); const ap2 = arcPts(c, r, s * Math.PI / 180, t * Math.PI / 180, ccw !== 0); if (!ccw) ap2.forEach(p => p); pts.push(...ap2); }
                else { skipped++; }
              }
            }
            if (pts.length > 2) loops.push(pts);
          }
          for (const lp of loops) P(lp, true, solid);
          break;
        }
        case 'TEXT': case 'ATTRIB': case 'ATTDEF': {
          if (e._ === 'ATTDEF') break;
          const h = +(e[40] || 2.5), al = +(e[72] || 0), va = +(e[73] || 0);
          const p = (al || va) && e[11] != null ? [+e[11], +(e[21] || 0)] : [x, y];
          const q = T(...p), rot = (+(e[50] || 0)) + Math.atan2(M[1], M[0]) * 180 / Math.PI;
          texts.push({ p: q, h: h * sc, s: unesc(e[1] || ''), rot, align: al, valign: va, color }); break;
        }
        case 'MTEXT': {
          let s = e.list.filter(([k]) => k === 3).map(([, v]) => v).join('') + (e[1] || '');
          s = mtextPlain(s);
          const h = +(e[40] || 2.5);
          let rot = +(e[50] || 0); if (e[11] != null) rot = Math.atan2(+(e[21] || 0), +e[11]) * 180 / Math.PI;
          rot += Math.atan2(M[1], M[0]) * 180 / Math.PI;
          const att = +(e[71] || 1);
          texts.push({ p: T(x, y), h: h * sc, s, rot, mtext: true, att, color }); break;
        }
        case 'INSERT': case 'DIMENSION': {
          const b = dxf.blocks[e[2]]; if (!b) break;
          if (e._ === 'INSERT' && e[8] != null && !visible(e[8])) break;
          const sx = e._ === 'INSERT' ? +(e[41] || 1) : 1, sy = e._ === 'INSERT' ? +(e[42] || 1) : 1;
          const r = e._ === 'INSERT' ? (+(e[50] || 0)) * Math.PI / 180 : 0;
          const ix = e._ === 'INSERT' ? x : 0, iy = e._ === 'INSERT' ? y : 0;
          const ins = e._ === 'INSERT', cols = ins ? Math.max(1, Math.min(500, +(e[70] || 1))) : 1, rows = ins ? Math.max(1, Math.min(500, +(e[71] || 1))) : 1, cs = ins ? +(e[44] || 0) : 0, rs = ins ? +(e[45] || 0) : 0;
          for (let ri = 0; ri < rows; ri++) for (let ci = 0; ci < cols; ci++) {
            const L0 = [Math.cos(r) * sx, Math.sin(r) * sx, -Math.sin(r) * sy, Math.cos(r) * sy, ix + Math.cos(r) * ci * cs - Math.sin(r) * ri * rs, iy + Math.sin(r) * ci * cs + Math.cos(r) * ri * rs];
            const L = mul(L0, [1, 0, 0, 1, -b.base[0], -b.base[1]]);
            walk(b.ents, mul(M, L), color, depth + 1);
          }
          break;
        }
        case 'VIEWPORT': case 'IMAGE': case 'WIPEOUT': case '3DFACE': case 'MLINE': case 'REGION': case '3DSOLID': case 'BODY': case 'OLE2FRAME': skipped++; break;
        default: break;
      }
    }
  };
  walk(dxf.ents, [1, 0, 0, 1, 0, 0], null, 0);
  return { polys, texts, skipped };
}
export async function dxfToPdf(data, { title } = {}) {
  const dxf = parseDxf(data);
  const { polys, texts, skipped } = collect(dxf);
  if (!polys.length && !texts.length) throw new Error('Το σχέδιο είναι άδειο ή δεν έχει στοιχεία που να διαβάζονται');
  // όρια
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  const E = (x, y) => { if (!isFinite(x) || !isFinite(y)) return; if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; };
  for (const p of polys) for (const q of p.pts) E(...q);
  for (const t of texts) { E(...t.p); E(t.p[0] + t.h * t.s.length * 0.6, t.p[1] + t.h); }
  const w = Math.max(1e-6, x1 - x0), h = Math.max(1e-6, y1 - y0);
  // χαρτί: A3 ή A4, οριζόντιο αν το σχέδιο είναι φαρδύ
  const land = w >= h;
  const A3 = [1190.55, 841.89];
  const [PW, PH] = land ? A3 : [A3[1], A3[0]];
  const M = 28;
  const k = Math.min((PW - 2 * M) / w, (PH - 2 * M) / h);
  const ox = (PW - w * k) / 2, oy = (PH - h * k) / 2;
  const X = x => ox + (x - x0) * k, Y = y => oy + (y - y0) * k;
  const doc = await PDFDocument.create();
  doc.registerFontkit(fontkit);
  doc.setProducer('Papyros'); doc.setCreator('Papyros'); if (title) doc.setTitle(title);
  const page = doc.addPage([PW, PH]);
  const ops = [pushGraphicsState(), setLineCap(LineCapStyle.Round), setLineJoin(LineJoinStyle.Round)];
  let lastC = '', lastW = -1;
  for (const p of polys) {
    const c = paperColor(p.color).map(v => v / 255), ck = c.join(',');
    if (p.fill) { ops.push(setFillingRgbColor(...c)); lastC = ''; }
    else if (ck !== lastC) { ops.push(setStrokingRgbColor(...c)); lastC = ck; }
    const lw = Math.max(0.25, Math.min(3, p.lw ? p.lw * 2.835 * 0.7 : 0.4));
    if (lw !== lastW) { ops.push(setLineWidth(lw)); lastW = lw; }
    let first = true;
    for (const q of p.pts) { if (!isFinite(q[0]) || !isFinite(q[1])) continue; ops.push(first ? moveTo(X(q[0]), Y(q[1])) : lineTo(X(q[0]), Y(q[1]))); first = false; }
    if (first) continue;
    if (p.closed) ops.push(closePath());
    ops.push(p.fill ? fill() : stroke());
  }
  ops.push(popGraphicsState());
  for (let i = 0; i < ops.length; i += 5000) page.pushOperators(...ops.slice(i, i + 5000));
  // κείμενα
  if (texts.length) {
    const raw = new Uint8Array(await (await fetch('./fonts/sans-r.ttf')).arrayBuffer());
    const chars = [...new Set(texts.map(t => t.s).join(''))].join('');
    const sub = await subsetFont(raw, chars + ' 0123456789');
    const font = await doc.embedFont(sub || raw, { subset: !sub });
    for (const t of texts) {
      const size = Math.max(0.5, t.h * k / 0.72);
      const c = paperColor(t.color).map(v => v / 255);
      const linesT = t.s.split('\n');
      const rot = t.rot * Math.PI / 180;
      linesT.forEach((ln, li) => {
        if (!ln) return;
        let wdt = 0; try { wdt = font.widthOfTextAtSize(ln, size); } catch { }
        let dx = 0, dy = -li * size * 1.25;
        if (t.mtext) { const col = (t.att - 1) % 3, row = Math.floor((t.att - 1) / 3); dx = -wdt * col / 2; dy += row === 0 ? -size * 0.72 : row === 1 ? (linesT.length - 1) * size * 0.62 - size * 0.36 : (linesT.length - 1) * size * 1.25; }
        else { if (t.align === 1 || t.align === 4) dx = -wdt / 2; else if (t.align === 2) dx = -wdt; if (t.valign === 2) dy -= size * 0.36; else if (t.valign === 3) dy -= size * 0.72; }
        const px = X(t.p[0]) + dx * Math.cos(rot) - dy * Math.sin(rot), py = Y(t.p[1]) + dx * Math.sin(rot) + dy * Math.cos(rot);
        try { page.drawText(ln, { x: px, y: py, size, font, color: rgb(...c), rotate: degrees(t.rot) }); } catch { }
      });
    }
  }
  return { bytes: await doc.save(), skipped, count: polys.length + texts.length };
}
