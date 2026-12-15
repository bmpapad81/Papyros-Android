// Λειτουργίες 1.5: συνένωση με λίστα, περικοπή σε mm, σύνδεσμοι από διευθύνσεις, πολλές σελίδες ανά φύλλο,
// φυλλάδιο, αυτόματος εντοπισμός πεδίων, σύνοψη σχολίων, επίπεδα, χρώματα ανάγνωσης.
import { PDFDocument, PageSizes, rgb } from 'pdf-lib';
import fontkit from '@pdf-lib/fontkit';
import {
  S, emit, uid, pushHistory, escapeXml, viewportOf, proxyOf, totalRot, getTextItems, itemQuad, localToUser,
  pdfjsLib, fmtBytes,
} from './core.js';
import { modal, toast, busy } from './dialogs.js';
import { rangeField, readRange, wireRange } from './doctools.js';
import { inRange } from './marks.js';
import { ico } from './icons.js';
import { tr } from './i18n.js';

const $ = (el, s) => el.querySelector(s);
const MM = 72 / 25.4;

// ---------- Συνένωση αρχείων με λίστα ----------
export async function combineDialog({ IO, openFiles, filters }) {
  let list = [];
  const add = async () => { const f = await IO.open({ multi: true, filters }); if (f?.length) list.push(...f); };
  await add();
  if (!list.length) return;
  const r = await modal({
    title: 'Συνένωση αρχείων', width: 560,
    body: `<p class="muted">Τα αρχεία ενώνονται με αυτή τη σειρά σε νέο έγγραφο. Άλλαξε τη σειρά με τα βελάκια.</p><div class="cmb-list"></div>
      <button class="btn" data-a="add">${ico('Plus', 16)} ${tr('Προσθήκη αρχείων…')}</button>`,
    onOpen: api => {
      const L = $(api.el, '.cmb-list');
      const draw = () => {
        L.innerHTML = list.map((f, i) => `<div class="cmb-item"><span class="cmb-n">${i + 1}</span>${ico(/\.pdf$/i.test(f.name) ? 'FileText' : 'FileImage', 18)}<span class="cmb-name" title="${escapeXml(f.path || f.name)}">${escapeXml(f.name)}</span><small>${fmtBytes(f.data.length)}</small>
          <button class="icon-btn sm" data-up="${i}" ${i ? '' : 'disabled'} title="Πάνω">${ico('ChevronUp', 16)}</button><button class="icon-btn sm" data-dn="${i}" ${i < list.length - 1 ? '' : 'disabled'} title="Κάτω">${ico('ChevronDown', 16)}</button><button class="icon-btn sm" data-rm="${i}" title="Αφαίρεση">${ico('X', 14)}</button></div>`).join('');
      };
      draw();
      api.el.addEventListener('click', async e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.a === 'add') { await add(); draw(); }
        const sw = (i, j) => { [list[i], list[j]] = [list[j], list[i]]; draw(); };
        if (b.dataset.up) sw(+b.dataset.up, +b.dataset.up - 1);
        if (b.dataset.dn) sw(+b.dataset.dn, +b.dataset.dn + 1);
        if (b.dataset.rm) { list.splice(+b.dataset.rm, 1); draw(); }
      });
    },
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Συνένωση', primary: true, value: () => list.length ? 'go' : undefined }],
  });
  if (r === 'go' && list.length) await openFiles(list);
}

// ---------- Περικοπή με αριθμούς (mm) ----------
async function contentBox(page) {
  const vp = proxyOf(page).getViewport({ scale: 0.5, rotation: totalRot(page) });
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const g = c.getContext('2d');
  await proxyOf(page).render({ canvasContext: g, viewport: vp }).promise;
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x1 = c.width, y1 = c.height, x2 = -1, y2 = -1;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    const i = (y * c.width + x) * 4;
    if (d[i] < 235 || d[i + 1] < 235 || d[i + 2] < 235) { if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y; }
  }
  if (x2 < 0) return null;
  return { l: x1 / 0.5, t: y1 / 0.5, r: vp.width / 0.5 - x2 / 0.5, b: vp.height / 0.5 - y2 / 0.5 };
}
export async function cropDialog() {
  if (!S.pages.length) return;
  const page = S.pages[S.current];
  const r = await modal({
    title: 'Περικοπή σελίδων', width: 520,
    body: `<p class="muted">Πόσο να κοπεί από κάθε πλευρά (όπως βλέπεις τη σελίδα). Μπορείς επίσης να σύρεις ένα πλαίσιο με το εργαλείο Περικοπή.</p>
      <div class="crop-grid"><label>Πάνω <input type="number" class="input small" id="t" value="0" min="0" step="1"> mm</label>
      <label>Αριστερά <input type="number" class="input small" id="l" value="0" min="0" step="1"> mm</label>
      <label>Δεξιά <input type="number" class="input small" id="r" value="0" min="0" step="1"> mm</label>
      <label>Κάτω <input type="number" class="input small" id="b" value="0" min="0" step="1"> mm</label></div>
      <label class="chk-row"><input type="checkbox" id="auto"> Αυτόματα: κόψε τα λευκά περιθώρια (αφήνει 5 mm)</label>
      ${rangeField({ range: 'all' }).replace('<option value="all"', '<option value="cur">Μόνο την τρέχουσα σελίδα</option><option value="all"')}`,
    onOpen: api => wireRange(api.el),
    buttons: [
      ...(S.pages.some(p => p.crop) ? [{ label: 'Αφαίρεση περικοπής', value: 'clear', danger: true, left: true }] : []),
      { label: 'Άκυρο', value: null },
      { label: 'Περικοπή', primary: true, value: api => ({ t: +$(api.el, '#t').value || 0, l: +$(api.el, '#l').value || 0, r: +$(api.el, '#r').value || 0, b: +$(api.el, '#b').value || 0, auto: $(api.el, '#auto').checked, range: $(api.el, '.rng-sel').value === 'cur' ? 'cur' : readRange(api.el) }) },
    ],
  });
  if (!r) return;
  pushHistory();
  if (r === 'clear') { for (const p of S.pages) delete p.crop; emit('pages'); return; }
  const targets = S.pages.filter((p, i) => r.range === 'cur' ? p === page : inRange(r.range, i, S.pages.length));
  busy('Περικοπή…');
  try {
    let n = 0;
    for (const p of targets) {
      const vp = proxyOf(p).getViewport({ scale: 1, rotation: totalRot(p) });
      let m = { l: r.l * MM, t: r.t * MM, r: r.r * MM, b: r.b * MM };
      if (r.auto) { const cb = await contentBox(p); if (cb) { const pad = 5 * MM; m = { l: Math.max(0, cb.l - pad), t: Math.max(0, cb.t - pad), r: Math.max(0, cb.r - pad), b: Math.max(0, cb.b - pad) }; } }
      if (m.l + m.r > vp.width - 20 || m.t + m.b > vp.height - 20) continue;
      const a = vp.convertToPdfPoint(m.l, m.t), b = vp.convertToPdfPoint(vp.width - m.r, vp.height - m.b);
      const c = { x1: Math.min(a[0], b[0]), y1: Math.min(a[1], b[1]), x2: Math.max(a[0], b[0]), y2: Math.max(a[1], b[1]) };
      if (m.l + m.r + m.t + m.b < 0.5) delete p.crop; else p.crop = c;
      n++;
    }
    emit('pages');
    toast(`Περικόπηκαν ${n} σελίδες`, 'ok');
  } finally { busy(null); }
}

// ---------- Σύνδεσμοι από διευθύνσεις ----------
const URL_RE = /\b((?:https?:\/\/|www\.)[^\s<>"'«»]+[^\s<>"'«».,;:!?)\]])|([A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,})/g;
export async function autoLinks() {
  if (!S.pages.length) return;
  busy('Αναζήτηση διευθύνσεων…');
  let n = 0;
  try {
    const snap = JSON.stringify(S.pages.map(p => p.anns.length));
    let pushed = false;
    for (const page of S.pages) {
      const items = await getTextItems(page);
      for (const it of items) {
        URL_RE.lastIndex = 0;
        let m;
        while ((m = URL_RE.exec(it.str))) {
          const txt = m[0];
          const url = m[2] ? 'mailto:' + txt : (/^www\./i.test(txt) ? 'https://' + txt : txt);
          const q = itemQuad(it, m.index, m.index + txt.length);
          const c = localToUser(q, q.w / 2, q.h / 2);
          const dup = page.anns.some(a => a.type === 'link' && Math.abs(localToUser(a, a.w / 2, a.h / 2)[0] - c[0]) < 2 && Math.abs(localToUser(a, a.w / 2, a.h / 2)[1] - c[1]) < 2);
          if (dup) continue;
          if (!pushed) { pushHistory(); pushed = true; }
          page.anns.push({ id: uid('a'), type: 'link', x: q.x, y: q.y, w: q.w, h: q.h, rot: q.rot, url });
          n++;
        }
      }
    }
    void snap;
    emit('anns'); emit('anns-changed');
  } finally { busy(null); }
  toast(n ? `Δημιουργήθηκαν ${n} σύνδεσμοι` : 'Δεν βρέθηκαν διευθύνσεις web ή email', n ? 'ok' : 'info');
}

// ---------- Πολλές σελίδες ανά φύλλο / Φυλλάδιο ----------
async function sourceDoc(buildPdf) { return PDFDocument.load(await buildPdf(), { updateMetadata: false }); }
async function deliverNew(bytes, name, { IO, openFiles }) {
  const r = await modal({
    title: 'Έτοιμο', width: 420,
    body: `<p>Δημιουργήθηκε νέο PDF (${fmtBytes(bytes.length)}).</p>`,
    buttons: [{ label: 'Αποθήκευση ως…', value: 'save' }, { label: 'Άνοιγμα σε νέα καρτέλα', value: 'open', primary: true }],
  });
  if (r === 'open') await openFiles([{ name, path: null, data: bytes }]);
  if (r === 'save') { const p = await IO.saveAs(name, [{ name: 'PDF', extensions: ['pdf'] }]); if (p) { await IO.write(p, bytes); toast('Αποθηκεύτηκε', 'ok'); } }
}
export async function nupDialog(ctx) {
  if (!S.pages.length) return;
  const r = await modal({
    title: 'Πολλές σελίδες ανά φύλλο', width: 460,
    body: `<div class="form-grid"><label>Σελίδες ανά φύλλο <select id="n">${[2, 4, 6, 9, 16].map(n => `<option ${n === 4 ? 'selected' : ''}>${n}</option>`).join('')}</select></label>
      <label>Μέγεθος φύλλου <select id="sz"><option value="A4">A4</option><option value="A3">A3</option><option value="Letter">Letter</option></select></label>
      <label>Σειρά <select id="ord"><option value="h">Οριζόντια (→ ↓)</option><option value="v">Κάθετα (↓ →)</option></select></label>
      <label class="chk-row"><input type="checkbox" id="bd" checked> Λεπτό πλαίσιο γύρω από κάθε σελίδα</label></div>`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Δημιουργία', primary: true, value: api => ({ n: +$(api.el, '#n').value, sz: $(api.el, '#sz').value, ord: $(api.el, '#ord').value, bd: $(api.el, '#bd').checked }) }],
  });
  if (!r) return;
  busy('Δημιουργία…');
  try {
    const src = await sourceDoc(ctx.buildPdf);
    const out = await PDFDocument.create();
    const emb = await out.embedPages(src.getPages());
    const grid = { 2: [2, 1], 4: [2, 2], 6: [3, 2], 9: [3, 3], 16: [4, 4] }[r.n];
    let [W, H] = PageSizes[r.sz];
    // προσανατολισμός φύλλου ώστε να ταιριάζει με τις σελίδες
    const pw = emb[0].width, ph = emb[0].height;
    let [cols, rows] = grid;
    const fitScore = (W2, H2, c, rr) => Math.min(W2 / c / pw, H2 / rr / ph);
    const opts = [[W, H, cols, rows], [H, W, cols, rows], [W, H, rows, cols], [H, W, rows, cols]];
    let best = opts[0], bs = 0;
    for (const o of opts) { const s = fitScore(...o); if (s > bs) { bs = s; best = o; } }
    [W, H, cols, rows] = best;
    const m = 18, gap = 8;
    const cw = (W - 2 * m - (cols - 1) * gap) / cols, ch = (H - 2 * m - (rows - 1) * gap) / rows;
    for (let i = 0; i < emb.length; i += r.n) {
      const sheet = out.addPage([W, H]);
      for (let k = 0; k < r.n && i + k < emb.length; k++) {
        const e = emb[i + k];
        const col = r.ord === 'h' ? k % cols : Math.floor(k / rows), row = r.ord === 'h' ? Math.floor(k / cols) : k % rows;
        const s = Math.min(cw / e.width, ch / e.height);
        const w = e.width * s, h = e.height * s;
        const x = m + col * (cw + gap) + (cw - w) / 2, y = H - m - row * (ch + gap) - (ch + h) / 2;
        sheet.drawPage(e, { x, y, width: w, height: h });
        if (r.bd) sheet.drawRectangle({ x, y, width: w, height: h, borderColor: rgb(0.7, 0.7, 0.7), borderWidth: 0.5 });
      }
    }
    const bytes = await out.save();
    busy(null);
    await deliverNew(bytes, (S.fileName || 'έγγραφο').replace(/\.pdf$/i, '') + `_${r.n}ανά-φύλλο.pdf`, ctx);
  } catch (e) { console.error(e); toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}
export async function bookletDialog(ctx) {
  if (!S.pages.length) return;
  const r = await modal({
    title: 'Φυλλάδιο', width: 460,
    body: `<p class="muted">Οι σελίδες τοποθετούνται δύο-δύο σε οριζόντια φύλλα, με τη σειρά που χρειάζεται για εκτύπωση διπλής όψης και δίπλωμα στη μέση. Αν χρειάζεται, προστίθενται κενές σελίδες στο τέλος.</p>
      <div class="form-grid"><label>Μέγεθος φύλλου <select id="sz"><option value="A4">A4 (για φυλλάδιο A5)</option><option value="A3">A3 (για φυλλάδιο A4)</option></select></label>
      <label>Βιβλιοδεσία <select id="bind"><option value="l">Αριστερά (ελληνικά, αγγλικά)</option><option value="r">Δεξιά</option></select></label></div>`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Δημιουργία', primary: true, value: api => ({ sz: $(api.el, '#sz').value, bind: $(api.el, '#bind').value }) }],
  });
  if (!r) return;
  busy('Δημιουργία φυλλαδίου…');
  try {
    const src = await sourceDoc(ctx.buildPdf);
    const out = await PDFDocument.create();
    const emb = await out.embedPages(src.getPages());
    const n = Math.ceil(emb.length / 4) * 4;
    const [a, b] = PageSizes[r.sz];
    const W = Math.max(a, b), H = Math.min(a, b);
    const half = W / 2, m = 10;
    const put = (sheet, e, left) => {
      if (!e) return;
      const s = Math.min((half - 2 * m) / e.width, (H - 2 * m) / e.height);
      const w = e.width * s, h = e.height * s;
      sheet.drawPage(e, { x: (left ? 0 : half) + (half - w) / 2, y: (H - h) / 2, width: w, height: h });
    };
    for (let i = 0; i < n / 2; i += 2) {
      // μπροστά: [n-1-i, i], πίσω: [i+1, n-2-i] (δείκτες από 0)
      const pairs = [[n - 1 - i, i], [i + 1, n - 2 - i]];
      for (let [L, R] of pairs) {
        if (r.bind === 'r') [L, R] = [R, L];
        const sheet = out.addPage([W, H]);
        put(sheet, emb[L], true); put(sheet, emb[R], false);
      }
    }
    const bytes = await out.save();
    busy(null);
    await deliverNew(bytes, (S.fileName || 'έγγραφο').replace(/\.pdf$/i, '') + '_φυλλάδιο.pdf', ctx);
  } catch (e) { console.error(e); toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}

// ---------- Αυτόματος εντοπισμός πεδίων φόρμας ----------
const mulM = (A, B) => [A[0] * B[0] + A[1] * B[2], A[0] * B[1] + A[1] * B[3], A[2] * B[0] + A[3] * B[2], A[2] * B[1] + A[3] * B[3], A[4] * B[0] + A[5] * B[2] + B[4], A[4] * B[1] + A[5] * B[3] + B[5]];
const ap = (M, x, y) => [M[0] * x + M[2] * y + M[4], M[1] * x + M[3] * y + M[5]];
async function shapes(page) {
  const ops = await proxyOf(page).getOperatorList({ annotationMode: pdfjsLib.AnnotationMode.DISABLE });
  const O = pdfjsLib.OPS;
  const rects = [], lines = [];
  let ctm = [1, 0, 0, 1, 0, 0];
  const stack = [];
  for (let i = 0; i < ops.fnArray.length; i++) {
    const fn = ops.fnArray[i], args = ops.argsArray[i];
    if (fn === O.save) stack.push(ctm);
    else if (fn === O.restore) ctm = stack.pop() || [1, 0, 0, 1, 0, 0];
    else if (fn === O.transform) ctm = mulM(args, ctm);
    else if (fn === O.paintFormXObjectBegin) { stack.push(ctm); if (args[0]) ctm = mulM(args[0], ctm); }
    else if (fn === O.paintFormXObjectEnd) ctm = stack.pop() || ctm;
    else if (fn === O.constructPath) {
      // pdf.js 4.x: [ops, args, minMax]
      const [sub, a] = args;
      let k = 0, cur = null, start = null;
      for (const op of sub) {
        if (op === O.rectangle) {
          const [x, y, w, h] = a.slice(k, k + 4); k += 4;
          const p1 = ap(ctm, x, y), p2 = ap(ctm, x + w, y + h);
          rects.push({ x1: Math.min(p1[0], p2[0]), y1: Math.min(p1[1], p2[1]), x2: Math.max(p1[0], p2[0]), y2: Math.max(p1[1], p2[1]) });
        } else if (op === O.moveTo) { cur = start = ap(ctm, a[k], a[k + 1]); k += 2; }
        else if (op === O.lineTo) { const p = ap(ctm, a[k], a[k + 1]); k += 2; if (cur) lines.push([cur, p]); cur = p; }
        else if (op === O.curveTo) k += 6; else if (op === O.curveTo2 || op === O.curveTo3) k += 4;
        else if (op === O.closePath) { if (cur && start) lines.push([cur, start]); cur = start; }
      }
    }
  }
  return { rects, lines };
}
export async function detectFields({ redrawPage }) {
  if (!S.pages.length) return;
  busy('Εντοπισμός πεδίων…');
  const found = [];
  try {
    const existing = new Set(S.pages.flatMap(p => p.anns.filter(a => a.type === 'field').map(a => a.name)));
    let k = existing.size;
    const name = () => { let n; do n = 'Πεδίο' + (++k); while (existing.has(n)); existing.add(n); return n; };
    for (const page of S.pages) {
      if (totalRot(page) !== 0) continue;
      const items = (await getTextItems(page)).filter(it => it.str.trim());
      // υπάρχοντα πεδία φόρμας του PDF: δεν ξαναπροστίθενται
      const boxes = [];
      try { for (const an of await proxyOf(page).getAnnotations()) if (an.subtype === 'Widget' && an.rect) boxes.push({ x1: an.rect[0], y1: an.rect[1], x2: an.rect[2], y2: an.rect[3] }); } catch { }
      const free = b => !boxes.some(o => !(b.x2 < o.x1 || b.x1 > o.x2 || b.y2 < o.y1 || b.y1 > o.y2))
        && !page.anns.some(a => a.type === 'field' && !(b.x2 < a.x || b.x1 > a.x + a.w || b.y2 < a.y - a.h || b.y1 > a.y))
        && !items.some(it => { const q = itemQuad(it); const c = localToUser(q, q.w / 2, q.h / 2); return c[0] > b.x1 + 2 && c[0] < b.x2 - 2 && c[1] > b.y1 + 1 && c[1] < b.y2 - 1 && !/^[_.…\s]+$/.test(it.str); });
      const addBox = (b, kind) => { if (!free(b)) return; boxes.push(b); found.push({ page, b, kind }); };
      // 1) γραμμές με ______ ή ...... στο κείμενο
      for (const it of items) {
        const re = /_{3,}|\.{6,}|…{3,}/g; let m;
        while ((m = re.exec(it.str))) {
          const q = itemQuad(it, m.index, m.index + m[0].length);
          if (q.w < 20) continue;
          const bl = it.y;
          addBox({ x1: q.x, x2: q.x + q.w, y1: bl - 2, y2: bl + Math.max(12, it.size * 1.15) }, 'text');
        }
      }
      const { rects, lines } = await shapes(page);
      // 2) μικρά τετράγωνα → κουτάκια επιλογής
      for (const r of rects) {
        const w = r.x2 - r.x1, h = r.y2 - r.y1;
        if (w >= 6 && w <= 22 && Math.abs(w - h) < 2.5) addBox({ x1: r.x1, y1: r.y1, x2: r.x2, y2: r.y2 }, 'check');
        else if (w > 50 && h >= 12 && h <= 40) addBox({ x1: r.x1 + 1, y1: r.y1 + 1, x2: r.x2 - 1, y2: r.y2 - 1 }, 'text');
        else if (w > 50 && h < 2.5) addBox({ x1: r.x1, x2: r.x2, y1: r.y2 + 0.5, y2: r.y2 + 16 }, 'text');
      }
      // 3) οριζόντιες γραμμές → πεδίο κειμένου από πάνω
      for (const [p, q] of lines) {
        if (Math.abs(p[1] - q[1]) > 0.8) continue;
        const x1 = Math.min(p[0], q[0]), x2 = Math.max(p[0], q[0]);
        if (x2 - x1 < 50) continue;
        addBox({ x1, x2, y1: p[1] + 0.5, y2: p[1] + 16 }, 'text');
      }
    }
  } catch (e) { console.error(e); } finally { busy(null); }
  if (!found.length) { toast('Δεν βρέθηκαν πεδία (γραμμές ____ , κουτάκια ή πλαίσια)', 'info'); return; }
  const ok = await modal({
    title: 'Αυτόματος εντοπισμός πεδίων', width: 440,
    body: `<p>Βρέθηκαν <b>${found.length}</b> πιθανά πεδία (${found.filter(f => f.kind === 'text').length} κειμένου, ${found.filter(f => f.kind === 'check').length} κουτάκια). Να προστεθούν; Μετά μπορείς να τα μετακινήσεις, να τους αλλάξεις μέγεθος ή να τα διαγράψεις.</p>`,
    buttons: [{ label: 'Άκυρο', value: false }, { label: 'Προσθήκη', primary: true, value: true }],
  });
  if (!ok) return;
  pushHistory();
  const existing = new Set(S.pages.flatMap(p => p.anns.filter(a => a.type === 'field').map(a => a.name)));
  let k = existing.size;
  for (const f of found) {
    let n; do n = 'Πεδίο' + (++k); while (existing.has(n)); existing.add(n);
    f.page.anns.push({ id: uid('a'), type: 'field', kind: f.kind, name: n, options: [], required: false, x: f.b.x1, y: f.b.y2, w: f.b.x2 - f.b.x1, h: f.b.y2 - f.b.y1, rot: 0 });
  }
  emit('anns'); emit('anns-changed');
  toast(`Προστέθηκαν ${found.length} πεδία· αποθήκευσε για να γίνει συμπληρώσιμη φόρμα`, 'ok', 6000);
}

// ---------- Σύνοψη σχολίων ----------
const KIND = { text: 'Κείμενο', highlight: 'Επισήμανση', underline: 'Υπογράμμιση', strike: 'Διακριτή διαγραφή', ink: 'Σχέδιο', rect: 'Ορθογώνιο', ellipse: 'Έλλειψη', line: 'Γραμμή', arrow: 'Βέλος', stamp: 'Σφραγίδα', measure: 'Μέτρηση', perimeter: 'Περίμετρος', area: 'Εμβαδόν', image: 'Εικόνα', link: 'Σύνδεσμος', field: 'Πεδίο' };
export async function commentsSummary({ IO, openFiles, measureValue }) {
  const rows = [];
  S.pages.forEach((p, i) => p.anns.forEach(a => {
    if (['whiteout', 'imgcover', 'redact'].includes(a.type)) return;
    const kind = a.type === 'text' && a.bg ? 'Σημείωμα' : KIND[a.type] || a.type;
    let text = a.text || a.url || a.name || '';
    if (['measure', 'perimeter', 'area'].includes(a.type)) text = measureValue(a);
    if (a.comment) text += (text ? ' — ' : '') + a.comment;
    rows.push({ page: i + 1, kind, text, color: a.color || a.bg || '' });
  }));
  if (!rows.length) { toast('Το έγγραφο δεν έχει σχόλια', 'info'); return; }
  const r = await modal({
    title: 'Σύνοψη σχολίων', width: 600,
    body: `<p>${rows.length} σχόλια σε ${new Set(rows.map(r => r.page)).size} σελίδες.</p><div class="sum-prev">${rows.slice(0, 60).map(r => `<div><b>Σελ. ${r.page}</b> · ${escapeXml(r.kind)}${r.text ? ': ' + escapeXml(r.text.slice(0, 120)) : ''}</div>`).join('')}${rows.length > 60 ? '<div class="muted">…</div>' : ''}</div>`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Αποθήκευση .txt', value: 'txt' }, { label: 'Δημιουργία PDF', primary: true, value: 'pdf' }],
  });
  if (!r) return;
  const base = (S.fileName || 'έγγραφο').replace(/\.pdf$/i, '');
  if (r === 'txt') {
    const txt = `Σύνοψη σχολίων — ${S.fileName || ''}\r\n\r\n` + rows.map(r => `Σελίδα ${r.page}\t${r.kind}\t${r.text.replace(/\n/g, ' ')}`).join('\r\n');
    const p = await IO.saveAs(base + '_σχόλια.txt', [{ name: 'Κείμενο', extensions: ['txt'] }]);
    if (p) { await IO.write(p, new TextEncoder().encode('﻿' + txt)); toast('Αποθηκεύτηκε', 'ok'); }
    return;
  }
  busy('Δημιουργία σύνοψης…');
  try {
    const d = await PDFDocument.create();
    d.registerFontkit(fontkit);
    const f = await d.embedFont(new Uint8Array(await (await fetch('fonts/sans-r.ttf')).arrayBuffer()), { subset: false });
    const fb = await d.embedFont(new Uint8Array(await (await fetch('fonts/sans-b.ttf')).arrayBuffer()), { subset: false });
    const [W, H] = PageSizes.A4, m = 50;
    let pg = d.addPage([W, H]), y = H - m;
    const line = (t, font, size, color = rgb(0.1, 0.1, 0.1), indent = 0) => {
      const words = t.split(/\s+/); let cur = '';
      const flush = () => { if (y < m + size) { pg = d.addPage([W, H]); y = H - m; } pg.drawText(cur, { x: m + indent, y, size, font, color }); y -= size * 1.35; cur = ''; };
      for (const w of words) { const nx = cur ? cur + ' ' + w : w; if (font.widthOfTextAtSize(nx, size) > W - 2 * m - indent && cur) { flush(); cur = w; } else cur = nx; }
      if (cur) flush();
    };
    line('Σύνοψη σχολίων', fb, 18, rgb(0.06, 0.46, 0.43));
    line(S.fileName || '', f, 10, rgb(0.4, 0.4, 0.4)); y -= 8;
    let last = 0;
    for (const r of rows) {
      if (r.page !== last) { y -= 6; line(`Σελίδα ${r.page}`, fb, 12); last = r.page; }
      line(`• ${r.kind}${r.text ? ': ' + r.text.replace(/\n/g, ' ') : ''}`, f, 10, rgb(0.15, 0.15, 0.15), 10);
    }
    const bytes = await d.save();
    busy(null);
    await openFiles([{ name: base + '_σχόλια.pdf', path: null, data: bytes }]);
  } catch (e) { console.error(e); toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}

// ---------- Επίπεδα (optional content) ----------
export async function layersDialog({ rerender }) {
  if (!S.pages.length) return;
  const groups = [];
  for (const [sid, src] of Object.entries(S.sources)) {
    if (!S.pages.some(p => String(p.src) === String(sid))) continue;
    try {
      src.occ = src.occ || await src.pdf.getOptionalContentConfig();
      for (const [id, g] of src.occ) groups.push({ sid, id, name: g.name || id, visible: g.visible, src });
    } catch { }
  }
  if (!groups.length) { toast('Αυτό το έγγραφο δεν έχει επίπεδα', 'info'); return; }
  await modal({
    title: 'Επίπεδα', width: 420,
    body: `<p class="muted">Εμφάνιση ή απόκρυψη επιπέδων στην οθόνη (δεν αλλάζει το αρχείο).</p><div class="layer-list">${groups.map((g, i) => `<label class="chk-row"><input type="checkbox" data-i="${i}" ${g.visible ? 'checked' : ''}> ${escapeXml(g.name)}</label>`).join('')}</div>`,
    onOpen: api => api.el.addEventListener('change', e => {
      const g = groups[+e.target.dataset.i]; if (!g) return;
      g.src.occ.setVisibility(g.id, e.target.checked);
      S.occVer = (S.occVer || 0) + 1;
      rerender();
    }),
    buttons: [{ label: 'Κλείσιμο', value: null, primary: true }],
  });
}

// ---------- Χρώματα ανάγνωσης ----------
export const READING = [['', 'Κανονικά'], ['sepia', 'Σέπια (ζεστά, ξεκούραστα)'], ['night', 'Νυχτερινή ανάγνωση (σκούρο φόντο)'], ['contrast', 'Υψηλή αντίθεση'], ['gray', 'Ασπρόμαυρα'], ['green', 'Απαλό πράσινο']];
export async function readingColorsDialog(kv) {
  const cur = document.body.dataset.reading || '';
  const r = await modal({
    title: 'Χρώματα ανάγνωσης', width: 400,
    body: `<div class="radio-list">${READING.map(([k, l]) => `<label><input type="radio" name="rc" value="${k}" ${k === cur ? 'checked' : ''}> ${tr(l)}</label>`).join('')}</div>`,
    onOpen: api => api.el.addEventListener('change', e => { if (e.target.name === 'rc') setReading(e.target.value, kv); }),
    buttons: [{ label: 'Κλείσιμο', value: true, primary: true }],
  });
  void r;
}
export function setReading(k, kv) {
  if (k) document.body.dataset.reading = k; else delete document.body.dataset.reading;
  document.body.classList.toggle('night', k === 'night');
  kv?.set('reading', k);
}
