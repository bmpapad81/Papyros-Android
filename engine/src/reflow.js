// Κενό ανάμεσα σε γραμμές και Αλλαγή σελίδας: το περιεχόμενο κάτω από ένα σημείο μετακινείται
// (και ό,τι δεν χωράει πάει σε νέα σελίδα). Το κείμενο μένει κανονικό, επιλέξιμο κείμενο.
import { PDFDocument, degrees } from 'pdf-lib';
import { loadPdfium, pageCopiesForSlices } from './native.js';
import {
  S, emit, DIRS, BOX_TYPES, pushHistory, viewportOf, totalRot, proxyOf, loadLib, loadSource, pagesFromSource,
  getTextItems, itemQuad, localToUser,
} from './core.js';

const dot = (u, D) => u[0] * D[0] + u[1] * D[1];

function geom(page) {
  const vp = viewportOf(page, 1);
  const [x0, y0, x1, y1] = vp.viewBox;
  const r = totalRot(page);
  const { R, D } = DIRS[(r + (S.viewRot || 0)) % 360];
  const ts = [[x0, y0], [x1, y0], [x0, y1], [x1, y1]].map(p => dot(p, D));
  return { vb: [x0, y0, x1, y1], r, R, D, tTop: Math.min(...ts), tBot: Math.max(...ts) };
}
// ορθογώνιο (χώρος PDF) για τη λωρίδα [ta, tb] κατά μήκος του D
function strip(g, ta, tb) {
  const [x0, y0, x1, y1] = g.vb;
  if (g.D[0] === 0) { const ya = ta * g.D[1], yb = tb * g.D[1]; return { left: x0, right: x1, bottom: Math.min(ya, yb), top: Math.max(ya, yb) }; }
  const xa = ta * g.D[0], xb = tb * g.D[0];
  return { left: Math.min(xa, xb), right: Math.max(xa, xb), bottom: y0, top: y1 };
}
function annT(a) {
  if (BOX_TYPES.has(a.type)) { const c = localToUser(a, a.w / 2, a.h / 2); return c; }
  const n = a.points.length; return [a.points.reduce((s, p) => s + p[0], 0) / n, a.points.reduce((s, p) => s + p[1], 0) / n];
}
function shiftAnn(a, dx, dy) {
  const b = JSON.parse(JSON.stringify(a));
  if (BOX_TYPES.has(b.type)) { b.x += dx; b.y += dy; } else b.points = b.points.map(p => [p[0] + dx, p[1] + dy]);
  return b;
}
// Υπάρχει περιεχόμενο στη λωρίδα [ta, tb]; (γρήγορη απόδοση σε χαμηλή ανάλυση)
async function hasInk(page, g, ta, tb) {
  const vp = viewportOf(page, 0.6);
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const ctx = c.getContext('2d');
  await proxyOf(page).render({ canvasContext: ctx, viewport: vp }).promise;
  const pa = g.D.map(v => v * ta), pb = g.D.map(v => v * tb);
  const ya = vp.convertToViewportPoint(...(g.D[0] === 0 ? [g.vb[0], pa[1]] : [pa[0], g.vb[1]]))[1];
  const yb = vp.convertToViewportPoint(...(g.D[0] === 0 ? [g.vb[0], pb[1]] : [pb[0], g.vb[1]]))[1];
  const top = Math.max(0, Math.floor(Math.min(ya, yb))), bot = Math.min(c.height, Math.ceil(Math.max(ya, yb)));
  if (bot - top < 1) return false;
  const d = ctx.getImageData(0, top, c.width, bot - top).data;
  for (let i = 0; i < d.length; i += 4) if (d[i] < 225 || d[i + 1] < 225 || d[i + 2] < 225) return true;
  return false;
}
async function topMargin(page, g) {
  try {
    const items = (await getTextItems(page)).filter(it => it.str.trim());
    let m = Infinity;
    for (const it of items) {
      const q = itemQuad(it);
      for (const p of [[0, 0], [q.w, 0], [0, q.h], [q.w, q.h]].map(([x, y]) => localToUser(q, x, y))) m = Math.min(m, dot(p, g.D));
    }
    if (isFinite(m)) return Math.max(18, Math.min(110, m - g.tTop));
  } catch { }
  return 54;
}

// Φτιάχνει νέες σελίδες από λωρίδες της αρχικής: layout = [[{ta, tb, shift}...], ...] (μία λίστα ανά νέα σελίδα)
async function buildPages(page, g, layout) {
  const src = S.sources[page.src];
  const out = await PDFDocument.create();
  const all = layout.flat().filter(sl => sl.tb - sl.ta >= 0.5);
  const boxes = all.map(sl => strip(g, sl.ta, sl.tb));
  // ένα «καθαρό» αντίγραφο της σελίδας ανά λωρίδα (χωρίς το κείμενο που ανήκει σε άλλη λωρίδα)
  let copies = null, cdoc = null;
  try {
    const m = await loadPdfium();
    const pad = boxes.map(b => ({ left: b.left - 0.01, right: b.right + 0.01, bottom: b.bottom - 0.01, top: b.top + 0.01 }));
    const bytes = pageCopiesForSlices(m, src.bytes, src.password, page.idx, pad);
    cdoc = await PDFDocument.load(bytes, { updateMetadata: false });
    copies = cdoc.getPages();
  } catch (e) { console.warn('slices', e); }
  const srcDoc = copies ? null : await loadLib(src);
  const sp = srcDoc ? srcDoc.getPage(page.idx) : null;
  const [x0, y0, x1, y1] = g.vb;
  let k = 0;
  for (const slices of layout) {
    const np = out.addPage([x1 - x0, y1 - y0]);
    np.setMediaBox(x0, y0, x1 - x0, y1 - y0);
    np.setRotation(degrees(g.r));
    for (const sl of slices) {
      if (sl.tb - sl.ta < 0.5) continue;
      const box = strip(g, sl.ta, sl.tb);
      const emb = await out.embedPage(copies ? copies[k] : sp, box);
      k++;
      np.drawPage(emb, { x: box.left + g.D[0] * sl.shift, y: box.bottom + g.D[1] * sl.shift });
    }
  }
  const bytes = await out.save();
  const ns = await loadSource(bytes, (src.name || 'σελίδα') + ' (αλλαγή)');
  return pagesFromSource(ns);
}

// Μετακινεί ένα σημείο κοπής ώστε να μην κόβει γραμμή κειμένου (πάει στο πιο κοντινό κενό ανάμεσα σε γραμμές)
async function snapCut(page, g, t) {
  try {
    const items = (await getTextItems(page)).filter(it => it.str.trim());
    for (let iter = 0; iter < 4; iter++) {
      let moved = false;
      for (const it of items) {
        const q = itemQuad(it);
        const ts = [[0, 0], [q.w, 0], [0, q.h], [q.w, q.h]].map(([x, y]) => dot(localToUser(q, x, y), g.D));
        const a = Math.min(...ts), b = Math.max(...ts);
        if (t > a + 0.5 && t < b - 0.5) { t = (t - a < b - t) ? a - 0.3 : b + 0.3; moved = true; }
      }
      if (!moved) break;
    }
  } catch { }
  return Math.max(g.tTop, Math.min(g.tBot, t));
}

// Αντικαθιστά τη σελίδα με τις νέες και μεταφέρει τα σχόλια με τον ίδιο κανόνα
function replaceWith(page, fresh, g, mapT) {
  for (const a of page.anns) {
    const t = dot(annT(a), g.D);
    const m = mapT(t);
    if (!m) continue;
    fresh[m.page].anns.push(shiftAnn(a, g.D[0] * m.shift, g.D[1] * m.shift));
  }
  const i = S.pages.indexOf(page);
  S.pages.splice(i, 1, ...fresh);
  S.keepScroll = true;
  emit('pages');
  emit('anns-changed');
}

export async function gapRequest(page, start, end, { toast, busy }) {
  const g = geom(page);
  const t1 = await snapCut(page, g, dot(start, g.D));
  let t2 = dot(end, g.D);
  if (t2 < t1) t2 = await snapCut(page, g, t2);
  const delta = t2 - t1;
  if (Math.abs(delta) < 2) return;
  busy('Αλλαγή κενού…');
  try {
    pushHistory();
    if (delta > 0) {
      // πρόσθεσε χώρο: ό,τι είναι κάτω από το t1 κατεβαίνει· ό,τι ξεχειλίζει πάει σε νέα σελίδα
      const overflow = await hasInk(page, g, g.tBot - delta, g.tBot);
      const m = Math.min(await topMargin(page, g), Math.max(0, (g.tBot - g.tTop) - delta - 1));
      const layout = [[{ ta: g.tTop, tb: t1, shift: 0 }, { ta: t1, tb: g.tBot - delta, shift: delta }]];
      if (overflow) layout.push([{ ta: g.tBot - delta, tb: g.tBot, shift: g.tTop + m - (g.tBot - delta) }]);
      const fresh = await buildPages(page, g, layout);
      replaceWith(page, fresh, g, t => t < t1 ? { page: 0, shift: 0 } : t < g.tBot - delta ? { page: 0, shift: delta } : overflow ? { page: 1, shift: g.tTop + m - (g.tBot - delta) } : { page: 0, shift: delta });
      toast(overflow ? 'Προστέθηκε κενό· ό,τι δεν χωρούσε πήγε σε νέα σελίδα' : 'Προστέθηκε κενό', 'ok');
    } else {
      // κλείσε το κενό ανάμεσα σε t2 και t1: ό,τι είναι κάτω ανεβαίνει
      const d = -delta;
      const fresh = await buildPages(page, g, [[{ ta: g.tTop, tb: t2, shift: 0 }, { ta: t1, tb: g.tBot, shift: -d }]]);
      replaceWith(page, fresh, g, t => t < t2 ? { page: 0, shift: 0 } : t < t1 ? null : { page: 0, shift: -d });
      toast('Το κενό έκλεισε', 'ok');
    }
  } catch (e) { console.error(e); toast('Σφάλμα: ' + (e?.message || e), 'error'); }
  finally { busy(null); }
}

export async function pageBreakRequest(page, pt, { toast, busy }) {
  const g = geom(page);
  const tc = await snapCut(page, g, dot(pt, g.D));
  if (tc - g.tTop < 4 || g.tBot - tc < 4) return;
  busy('Αλλαγή σελίδας…');
  try {
    pushHistory();
    const m = await topMargin(page, g);
    const shift = g.tTop + Math.min(m, tc - g.tTop) - tc;
    const fresh = await buildPages(page, g, [[{ ta: g.tTop, tb: tc, shift: 0 }], [{ ta: tc, tb: g.tBot, shift }]]);
    replaceWith(page, fresh, g, t => t < tc ? { page: 0, shift: 0 } : { page: 1, shift });
    toast('Ό,τι ήταν από κάτω πήγε σε νέα σελίδα', 'ok');
  } catch (e) { console.error(e); toast('Σφάλμα: ' + (e?.message || e), 'error'); }
  finally { busy(null); }
}
