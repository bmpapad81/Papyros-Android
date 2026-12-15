// Σάρωση από φωτογραφίες: αυτόματος εντοπισμός των γωνιών του χαρτιού, ίσιωμα (προοπτική),
// καθάρισμα σαν σαρωτής ή ασπρόμαυρο, και δημιουργία PDF.
import { PDFDocument, PageSizes } from 'pdf-lib';
import { modal, toast, busy, fileToDataUrl, loadImg } from './dialogs.js';
import { ico } from './icons.js';
import { tr } from './i18n.js';

const $ = (el, s) => el.querySelector(s);

// ---------- ανίχνευση γωνιών ----------
function detectCorners(img) {
  const k = 360 / Math.max(img.width, img.height);
  const w = Math.max(2, Math.round(img.width * k)), h = Math.max(2, Math.round(img.height * k));
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); g.drawImage(img, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = 0.299 * d[i * 4] + 0.587 * d[i * 4 + 1] + 0.114 * d[i * 4 + 2];
  // κατώφλι Otsu
  const hist = new Array(256).fill(0); for (const v of L) hist[v | 0]++;
  let sum = 0; for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sB = 0, wB = 0, best = 0, th = 128;
  for (let t = 0; t < 256; t++) { wB += hist[t]; if (!wB) continue; const wF = w * h - wB; if (!wF) break; sB += t * hist[t]; const mB = sB / wB, mF = (sum - sB) / wF; const v = wB * wF * (mB - mF) ** 2; if (v > best) { best = v; th = t; } }
  // μεγαλύτερη φωτεινή περιοχή (το χαρτί)
  const lab = new Int32Array(w * h).fill(-1);
  let bestN = 0, bestId = -1, id = 0;
  const stack = [];
  for (let s = 0; s < w * h; s++) {
    if (lab[s] !== -1 || L[s] <= th) continue;
    let n = 0; stack.push(s); lab[s] = id;
    while (stack.length) {
      const p = stack.pop(); n++;
      const x = p % w, y = (p / w) | 0;
      for (const q of [x > 0 ? p - 1 : -1, x < w - 1 ? p + 1 : -1, y > 0 ? p - w : -1, y < h - 1 ? p + w : -1]) if (q >= 0 && lab[q] === -1 && L[q] > th) { lab[q] = id; stack.push(q); }
    }
    if (n > bestN) { bestN = n; bestId = id; }
    id++;
  }
  const inset = [[0.03, 0.03], [0.97, 0.03], [0.97, 0.97], [0.03, 0.97]].map(([a, b]) => [a * img.width, b * img.height]);
  if (bestN < w * h * 0.15 || bestN > w * h * 0.985) return inset;
  let tl = [0, 0, Infinity], tr = [0, 0, -Infinity], br = [0, 0, -Infinity], bl = [0, 0, Infinity];
  for (let p = 0; p < w * h; p++) {
    if (lab[p] !== bestId) continue;
    const x = p % w, y = (p / w) | 0;
    if (x + y < tl[2]) tl = [x, y, x + y];
    if (x + y > br[2]) br = [x, y, x + y];
    if (x - y > tr[2]) tr = [x, y, x - y];
    if (x - y < bl[2]) bl = [x, y, x - y];
  }
  return [tl, tr, br, bl].map(([x, y]) => [x / k, y / k]);
}

// ---------- ίσιωμα (ομογραφία) ----------
function homography(src, dst) {
  // λύνει για H που στέλνει dst → src (8 αγνώστους)
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = dst[i], [u, v] = src[i];
    A.push([x, y, 1, 0, 0, 0, -u * x, -u * y]); b.push(u);
    A.push([0, 0, 0, x, y, 1, -v * x, -v * y]); b.push(v);
  }
  for (let i = 0; i < 8; i++) {
    let mx = i; for (let r = i + 1; r < 8; r++) if (Math.abs(A[r][i]) > Math.abs(A[mx][i])) mx = r;
    [A[i], A[mx]] = [A[mx], A[i]]; [b[i], b[mx]] = [b[mx], b[i]];
    for (let r = 0; r < 8; r++) if (r !== i) { const f = A[r][i] / A[i][i]; for (let c = i; c < 8; c++) A[r][c] -= f * A[i][c]; b[r] -= f * b[i]; }
  }
  return b.map((v, i) => v / A[i][i]);
}
function warp(img, q, filter) {
  const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
  let W = Math.max(dist(q[0], q[1]), dist(q[3], q[2])), H = Math.max(dist(q[0], q[3]), dist(q[1], q[2]));
  const cap = 2400 / Math.max(W, H); if (cap < 1) { W *= cap; H *= cap; }
  W = Math.round(W); H = Math.round(H);
  const sc = document.createElement('canvas'); sc.width = img.width; sc.height = img.height;
  const sg = sc.getContext('2d'); sg.drawImage(img, 0, 0);
  const S = sg.getImageData(0, 0, img.width, img.height).data;
  const h = homography(q, [[0, 0], [W, 0], [W, H], [0, H]]);
  const out = new ImageData(W, H), O = out.data, sw = img.width, sh = img.height;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const z = h[6] * x + h[7] * y + 1;
    const u = (h[0] * x + h[1] * y + h[2]) / z, v = (h[3] * x + h[4] * y + h[5]) / z;
    const x0 = Math.max(0, Math.min(sw - 2, u | 0)), y0 = Math.max(0, Math.min(sh - 2, v | 0));
    const fx = Math.min(1, Math.max(0, u - x0)), fy = Math.min(1, Math.max(0, v - y0));
    const i00 = (y0 * sw + x0) * 4, i10 = i00 + 4, i01 = i00 + sw * 4, i11 = i01 + 4, o = (y * W + x) * 4;
    for (let c = 0; c < 3; c++) O[o + c] = (S[i00 + c] * (1 - fx) + S[i10 + c] * fx) * (1 - fy) + (S[i01 + c] * (1 - fx) + S[i11 + c] * fx) * fy;
    O[o + 3] = 255;
  }
  applyFilter(out, filter);
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  c.getContext('2d').putImageData(out, 0, 0);
  return c;
}
// καθάρισμα: διαίρεση με το φόντο (εξομάλυνση φωτισμού) + αντίθεση· ασπρόμαυρο: τοπικό κατώφλι
function applyFilter(im, f) {
  if (!f || f === 'color') return;
  const { width: W, height: H, data: D } = im;
  const lum = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) lum[i] = 0.299 * D[i * 4] + 0.587 * D[i * 4 + 1] + 0.114 * D[i * 4 + 2];
  if (f === 'gray') { for (let i = 0; i < W * H; i++) D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = lum[i]; return; }
  // φόντο: μέγιστο σε μικρά κελιά και θόλωμα (γρήγορη εκτίμηση του χαρτιού)
  const cs = Math.max(8, Math.round(Math.max(W, H) / 40));
  const gw = Math.ceil(W / cs), gh = Math.ceil(H / cs);
  const bgc = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    const vals = [];
    for (let y = gy * cs; y < Math.min(H, (gy + 1) * cs); y += 2) for (let x = gx * cs; x < Math.min(W, (gx + 1) * cs); x += 2) vals.push(lum[y * W + x]);
    vals.sort((a, b) => a - b);
    bgc[gy * gw + gx] = vals[Math.floor(vals.length * 0.9)] || 255;
  }
  const smooth = new Float32Array(gw * gh);
  for (let gy = 0; gy < gh; gy++) for (let gx = 0; gx < gw; gx++) {
    let s = 0, n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const X = gx + dx, Y = gy + dy; if (X >= 0 && Y >= 0 && X < gw && Y < gh) { s += bgc[Y * gw + X]; n++; } }
    smooth[gy * gw + gx] = s / n;
  }
  const bgAt = (x, y) => {
    const fx = Math.min(gw - 1.001, Math.max(0, x / cs - 0.5)), fy = Math.min(gh - 1.001, Math.max(0, y / cs - 0.5));
    const x0 = fx | 0, y0 = fy | 0, ax = fx - x0, ay = fy - y0, x1 = Math.min(gw - 1, x0 + 1), y1 = Math.min(gh - 1, y0 + 1);
    return (smooth[y0 * gw + x0] * (1 - ax) + smooth[y0 * gw + x1] * ax) * (1 - ay) + (smooth[y1 * gw + x0] * (1 - ax) + smooth[y1 * gw + x1] * ax) * ay;
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, bg = Math.max(40, bgAt(x, y));
    const r = Math.min(1.2, lum[i] / bg);
    if (f === 'bw') { const v = r > 0.72 ? 255 : 0; D[i * 4] = D[i * 4 + 1] = D[i * 4 + 2] = v; continue; }
    // σαν σάρωση: λευκό φόντο, πιο σκούρα γράμματα, κρατά λίγο χρώμα
    const k = Math.min(1, Math.max(0, (r - 0.35) / 0.55));
    const t = Math.pow(k, 1.6);
    for (let c = 0; c < 3; c++) { const nv = D[i * 4 + c] / bg * 255; D[i * 4 + c] = Math.max(0, Math.min(255, nv * (1 - t) + 255 * t)); }
  }
}

// ---------- διάλογος ----------
export async function scanDialog({ IO, imgExt, openFiles, insertBytes }) {
  const files = await IO.open({ multi: true, filters: [{ name: 'Εικόνες', extensions: imgExt }] });
  if (!files?.length) return;
  busy('Φόρτωση φωτογραφιών…');
  const shots = [];
  try {
    for (const f of files) {
      const url = await fileToDataUrl(new Blob([f.data]));
      const img = await loadImg(url);
      shots.push({ name: f.name, img, url, q: detectCorners(img), rot: 0 });
    }
  } catch (e) { toast('Δεν ήταν δυνατό το άνοιγμα μιας εικόνας', 'error'); return; } finally { busy(null); }
  let cur = 0;
  const r = await modal({
    title: 'Σάρωση από φωτογραφίες', width: 980,
    body: `<div class="scan-wrap">
      <div class="scan-list"></div>
      <div class="scan-main"><div class="scan-stage"><canvas class="scan-cv"></canvas></div>
        <p class="muted small">${tr('Σύρε τις 4 γωνίες πάνω στις άκρες του χαρτιού. Οι γωνίες βρέθηκαν αυτόματα.')}</p></div>
      <div class="scan-side">
        <label>${tr('Εμφάνιση')}<select id="flt"><option value="scan">${tr('Καθάρισμα σαν σάρωση')}</option><option value="color">${tr('Αρχικά χρώματα')}</option><option value="gray">${tr('Γκρι')}</option><option value="bw">${tr('Ασπρόμαυρο (κείμενο)')}</option></select></label>
        <label>${tr('Μέγεθος σελίδας')}<select id="psz"><option value="A4">A4</option><option value="Letter">Letter</option><option value="fit">${tr('Όπως η φωτογραφία')}</option></select></label>
        <div class="row"><button class="btn" data-a="auto">${ico('Wand', 16)} ${tr('Αυτόματες γωνίες')}</button><button class="btn" data-a="full">${tr('Όλη η εικόνα')}</button></div>
        <div class="row"><button class="btn" data-a="rotl">${ico('RotateCcw', 16)}</button><button class="btn" data-a="rotr">${ico('RotateCw', 16)}</button><button class="btn danger" data-a="rm">${ico('Trash2', 16)}</button></div>
        <div class="scan-prev-wrap"><div class="muted small">${tr('Προεπισκόπηση')}</div><canvas class="scan-prev"></canvas></div>
      </div></div>`,
    onOpen: api => {
      const cv = $(api.el, '.scan-cv'), stage = $(api.el, '.scan-stage'), prev = $(api.el, '.scan-prev');
      let scale = 1, dragK = -1, prevTimer = null;
      const list = () => {
        $(api.el, '.scan-list').innerHTML = shots.map((s, i) => `<button class="scan-th ${i === cur ? 'on' : ''}" data-i="${i}"><img src="${s.url}"><span>${i + 1}</span></button>`).join('');
      };
      const draw = () => {
        const s = shots[cur]; if (!s) return;
        const maxW = stage.clientWidth || 560, maxH = 470;
        scale = Math.min(maxW / s.img.width, maxH / s.img.height);
        cv.width = Math.round(s.img.width * scale); cv.height = Math.round(s.img.height * scale);
        const g = cv.getContext('2d');
        g.drawImage(s.img, 0, 0, cv.width, cv.height);
        const P = s.q.map(([x, y]) => [x * scale, y * scale]);
        g.fillStyle = 'rgba(0,0,0,.45)';
        g.beginPath(); g.rect(0, 0, cv.width, cv.height); g.moveTo(...P[0]); for (const p of [P[3], P[2], P[1]]) g.lineTo(...p); g.closePath(); g.fill('evenodd');
        g.strokeStyle = '#14b8a6'; g.lineWidth = 2; g.beginPath(); g.moveTo(...P[0]); for (const p of P.slice(1)) g.lineTo(...p); g.closePath(); g.stroke();
        for (const p of P) { g.fillStyle = '#fff'; g.beginPath(); g.arc(p[0], p[1], 9, 0, 7); g.fill(); g.strokeStyle = '#0f766e'; g.lineWidth = 3; g.stroke(); }
        clearTimeout(prevTimer); prevTimer = setTimeout(preview, 120);
      };
      const preview = () => {
        const s = shots[cur]; if (!s) return;
        const small = document.createElement('canvas');
        const k = Math.min(1, 700 / Math.max(s.img.width, s.img.height));
        small.width = s.img.width * k; small.height = s.img.height * k;
        small.getContext('2d').drawImage(s.img, 0, 0, small.width, small.height);
        const out = warp(small, s.q.map(([x, y]) => [x * k, y * k]), $(api.el, '#flt').value);
        const r = rotateCanvas(out, s.rot);
        const pk = Math.min(200 / r.width, 260 / r.height);
        prev.width = r.width * pk; prev.height = r.height * pk;
        prev.getContext('2d').drawImage(r, 0, 0, prev.width, prev.height);
      };
      const at = e => { const b = cv.getBoundingClientRect(); return [(e.clientX - b.left) / scale, (e.clientY - b.top) / scale]; };
      cv.addEventListener('pointerdown', e => {
        const p = at(e); const s = shots[cur];
        let bi = -1, bd = 24 / scale;
        s.q.forEach((c, i) => { const d = Math.hypot(c[0] - p[0], c[1] - p[1]); if (d < bd) { bd = d; bi = i; } });
        if (bi >= 0) { dragK = bi; cv.setPointerCapture(e.pointerId); }
      });
      cv.addEventListener('pointermove', e => { if (dragK < 0) return; const s = shots[cur]; const p = at(e); s.q[dragK] = [Math.max(0, Math.min(s.img.width, p[0])), Math.max(0, Math.min(s.img.height, p[1]))]; draw(); });
      cv.addEventListener('pointerup', () => { dragK = -1; });
      api.el.addEventListener('click', e => {
        const th = e.target.closest('.scan-th'); if (th) { cur = +th.dataset.i; list(); draw(); return; }
        const a = e.target.closest('[data-a]')?.dataset.a; if (!a) return;
        const s = shots[cur];
        if (a === 'auto') s.q = detectCorners(s.img);
        if (a === 'full') s.q = [[0, 0], [s.img.width, 0], [s.img.width, s.img.height], [0, s.img.height]];
        if (a === 'rotl') s.rot = (s.rot + 270) % 360;
        if (a === 'rotr') s.rot = (s.rot + 90) % 360;
        if (a === 'rm') { shots.splice(cur, 1); if (!shots.length) { api.close(null); return; } cur = Math.min(cur, shots.length - 1); list(); }
        draw();
      });
      $(api.el, '#flt').addEventListener('change', draw);
      list(); setTimeout(draw, 30);
    },
    buttons: [{ label: 'Άκυρο', value: null }, ...(insertBytes ? [{ label: 'Προσθήκη στο έγγραφο', value: api => ({ to: 'insert', f: $(api.el, '#flt').value, sz: $(api.el, '#psz').value }) }] : []),
      { label: 'Δημιουργία PDF', primary: true, value: api => ({ to: 'new', f: $(api.el, '#flt').value, sz: $(api.el, '#psz').value }) }],
  });
  if (!r || !shots.length) return;
  busy('Δημιουργία PDF…');
  try {
    const d = await PDFDocument.create();
    for (let i = 0; i < shots.length; i++) {
      busy(`Σελίδα ${i + 1} από ${shots.length}…`);
      await new Promise(res => setTimeout(res, 0));
      const s = shots[i];
      const c = rotateCanvas(warp(s.img, s.q, r.f), s.rot);
      const blob = await new Promise(res => c.toBlob(res, r.f === 'bw' ? 'image/png' : 'image/jpeg', 0.88));
      const bytes = new Uint8Array(await blob.arrayBuffer());
      const im = r.f === 'bw' ? await d.embedPng(bytes) : await d.embedJpg(bytes);
      let W, H;
      if (r.sz === 'fit') { W = c.width * 72 / 200; H = c.height * 72 / 200; }
      else { [W, H] = PageSizes[r.sz]; if (c.width > c.height) [W, H] = [H, W]; }
      const pg = d.addPage([W, H]);
      const k = Math.min(W / c.width, H / c.height);
      const w = c.width * k, h = c.height * k;
      pg.drawImage(im, { x: (W - w) / 2, y: (H - h) / 2, width: w, height: h });
    }
    const bytes = await d.save();
    busy(null);
    if (r.to === 'insert') await insertBytes(bytes, 'Σάρωση.pdf');
    else await openFiles([{ name: 'Σάρωση.pdf', path: null, data: bytes }]);
    toast(`Δημιουργήθηκαν ${shots.length} σελίδες από φωτογραφίες`, 'ok');
  } catch (e) { console.error(e); toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}
function rotateCanvas(c, rot) {
  if (!rot) return c;
  const o = document.createElement('canvas');
  const turn = rot % 180 !== 0;
  o.width = turn ? c.height : c.width; o.height = turn ? c.width : c.height;
  const g = o.getContext('2d');
  g.translate(o.width / 2, o.height / 2); g.rotate(rot * Math.PI / 180); g.drawImage(c, -c.width / 2, -c.height / 2);
  return o;
}
