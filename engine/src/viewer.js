import { cssFamily } from './fonts.js';
// Προβολή σελίδων, επικάλυψη σχολίων και αλληλεπίδραση εργαλείων.
import {
  S, emit, on, uid, pushHistory, snapshot, pdfjsLib, viewportOf, totalRot, proxyOf,
  DIRS, BOX_TYPES, localToUser, userToLocal, boxFromPoints, annBBox, distToSeg,
  TEXT, fitTextBox, escapeXml, getTextItems, itemQuad, rotFromDir, rgbToHex, normalizeSearch,
} from './core.js';
import { arrowHead, stampFontSize, shade } from './save.js';
import { marksFor } from './marks.js';
import { findImages, imageDataUrl } from './images.js';
import { followLinkAt, linkUnder } from './extras.js';
import { FONT_FAMILY, measureLabel, measureText } from './core.js';

const GAP = 14;
let root, inner, observer;
const views = new Map(); // pageId -> view
let editing = null;      // {pv, ann, ta, snap, isNew}
let drag = null;
let hoverItem = null;
let lastPointer = null;   // {pageId, pt} τελευταία θέση ποντικιού (για επικόλληση στον κέρσορα)
let polyDraft = null;     // περίμετρος / εμβαδόν υπό σχεδίαση
let hoverLine = null;     // βοηθητική γραμμή για Κενό / Αλλαγή σελίδας
let loupeEl = null;

export function initViewer(el) {
  root = el;
  inner = document.createElement('div');
  inner.className = 'pages';
  root.appendChild(inner);
  observer = new IntersectionObserver(onIntersect, { root, rootMargin: '600px 0px' });
  root.addEventListener('scroll', () => requestAnimationFrame(updateCurrent), { passive: true });
  root.addEventListener('wheel', onWheel, { passive: false });
  window.addEventListener('pointermove', onPointerMove);
  window.addEventListener('pointerup', onPointerUp);
  let lastW = 0;
  new ResizeObserver(() => {
    const w = root.clientWidth;
    if (Math.abs(w - lastW) < 2) return;
    lastW = w;
    if (S.fit) applyFit();
  }).observe(root);
  on(what => {
    if (what === 'pages') layout();
    if (what === 'anns') redrawAll();
    if (what === 'font-loaded') {
      if (editing) refreshEditor();
      for (const a of selectedAnns()) if (a.type === 'text') fitTextBox(a);
      redrawAll();
    }
    if (what === 'tool') { if (polyDraft && S.tool !== polyDraft.ann.type) finishDraft(); hideLoupe(); hoverLine = null; updateToolClass(); redrawAll(); }
  });
}

export function currentScale() { return S.zoom; }
// περιστροφή προβολής (μόνο στην οθόνη, δεν αλλάζει το αρχείο)
export const vRot = p => (totalRot(p) + (S.viewRot || 0)) % 360;

function computeFit() {
  if (!S.pages.length) return S.zoom;
  const w = root.clientWidth - 48, h = root.clientHeight - 2 * GAP;
  const p = S.pages[Math.min(S.current, S.pages.length - 1)];
  const vp = viewportOf(p, 1, vRot(p));
  if (S.fit === 'width') {
    const maxW = Math.max(...S.pages.slice(0, 50).map(pg => viewportOf(pg, 1, vRot(pg)).width));
    return Math.max(0.1, Math.min(4, w / maxW));
  }
  if (S.fit === 'page') return Math.max(0.1, Math.min(w / vp.width, h / vp.height));
  return S.zoom;
}
export function applyFit() {
  if (!S.fit) return;
  const z = computeFit();
  if (Math.abs(z - S.zoom) > 0.001) setZoom(z, S.fit);
}

export function setZoom(z, fit = null, anchor) {
  z = Math.max(0.1, Math.min(6, z));
  const old = S.zoom;
  const ay = anchor ? anchor.y : root.clientHeight / 2;
  const ax = anchor ? anchor.x : root.clientWidth / 2;
  const top = root.scrollTop + ay, left = root.scrollLeft + ax;
  S.zoom = z; S.fit = fit;
  layout(true);
  const r = z / old;
  root.scrollTop = top * r - ay;
  root.scrollLeft = left * r - ax;
  emit('zoom');
}

function onWheel(e) {
  if (S.view === 'page' && !(e.ctrlKey || e.metaKey)) {
    const atBottom = root.scrollTop + root.clientHeight >= root.scrollHeight - 2, atTop = root.scrollTop <= 0;
    if (e.deltaY > 0 && atBottom && S.current < S.pages.length - 1) { e.preventDefault(); scrollToPage(S.current + 1, false, true); }
    else if (e.deltaY < 0 && atTop && S.current > 0) { e.preventDefault(); scrollToPage(S.current - 1, false, true); requestAnimationFrame(() => { root.scrollTop = root.scrollHeight; }); }
    return;
  }
  if (!(e.ctrlKey || e.metaKey)) return;
  e.preventDefault();
  const rect = root.getBoundingClientRect();
  const f = Math.exp(-e.deltaY * 0.0015);
  setZoom(S.zoom * f, null, { x: e.clientX - rect.left, y: e.clientY - rect.top });
}

// ---------- Διάταξη ----------
export function layout(keep) {
  if (!root) return;
  const scroll = root.scrollTop;
  if (editing && !S.pages.some(p => p.id === editing.pv.page.id)) finishEditing();
  if (S.fit && !keep) S.zoom = computeFit();
  observer.disconnect();
  const old = new Map(views);
  views.clear();
  inner.innerHTML = '';
  inner.classList.toggle('spread', !!S.spread);
  let row = null;
  S.pages.forEach((page, i) => {
    const vp = viewportOf(page, S.zoom, vRot(page));
    let pv = old.get(page.id);
    const c = page.crop;
    const key = `${S.zoom}|${vRot(page)}|${S.occVer || 0}|${page.src}:${page.idx}|${c ? [c.x1, c.y1, c.x2, c.y2].join(',') : ''}`;
    if (!pv || pv.key !== key) {
      pv && pv.task && pv.task.cancel();
      pv = makeView(page);
      pv.key = key;
    }
    pv.page = page; pv.vp = vp; pv.index = i;
    pv.el.style.width = vp.width + 'px';
    pv.el.style.height = vp.height + 'px';
    pv.el.style.setProperty('--scale-factor', S.zoom);
    pv.el.style.setProperty('--gs', (72 / 25.4 * 10 * S.zoom) + 'px');
    pv.el.dataset.index = i;
    pv.label.textContent = i + 1;
    views.set(page.id, pv);
    if (S.spread) {
      // πρώτη σελίδα μόνη της (εξώφυλλο), μετά ανά δύο
      const cover = S.spreadCover !== false;
      if (cover ? (i === 0 || i % 2 === 1) : i % 2 === 0) { row = document.createElement('div'); row.className = 'spread-row'; inner.appendChild(row); }
      row.appendChild(pv.el);
    } else inner.appendChild(pv.el);
    drawOverlay(pv);
    observer.observe(pv.el);
  });
  for (const [id, pv] of old) if (!views.has(id)) { pv.task && pv.task.cancel(); }
  if (keep || S.keepScroll || S.pages.some(p => old.has(p.id))) { root.scrollTop = scroll; if (S.keepScrollLeft != null) root.scrollLeft = S.keepScrollLeft; }
  if (editing) {
    const pv = views.get(editing.pv.page.id);
    if (pv && pv.el.contains(editing.ta)) { editing.pv = pv; positionEditor(); } else finishEditing();
  }
  S.keepScroll = false;
  markCur();
  updateToolClass();
  updateCurrent();
}

function makeView(page) {
  const el = document.createElement('div');
  el.className = 'page';
  const canvas = document.createElement('canvas');
  const text = document.createElement('div');
  text.className = 'textLayer';
  const blend = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  blend.classList.add('overlay-blend');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.classList.add('overlay');
  const label = document.createElement('div');
  label.className = 'page-label';
  el.append(canvas, blend, text, svg, label);
  const pv = { page, el, canvas, text, svg, blend, label, rendered: null, task: null, textDone: null };
  svg.addEventListener('pointerdown', e => onPointerDown(pv, e));
  svg.addEventListener('dblclick', e => onDblClick(pv, e));
  svg.addEventListener('pointermove', e => { lastPointer = { pageId: pv.page.id, pt: toUser(pv, e) }; onHover(pv, e); });
  svg.addEventListener('pointerleave', () => { hideLoupe(); if (hoverItem || hoverLine) { hoverItem = null; hoverLine = null; drawOverlay(pv); } });
  return pv;
}

function onIntersect(entries) {
  for (const en of entries) {
    const idx = +en.target.dataset.index;
    const page = S.pages[idx];
    if (!page) continue;
    const pv = views.get(page.id);
    if (!pv) continue;
    if (en.isIntersecting) renderView(pv);
    else if (pv.rendered) { pv.task && pv.task.cancel(); pv.canvas.width = pv.canvas.height = 0; pv.rendered = null; pv.text.innerHTML = ''; pv.textDone = null; }
  }
}

async function renderView(pv) {
  const key = pv.key;
  if (pv.rendered === key || pv.rendering === key) return;
  pv.rendering = key;
  const dpr = window.devicePixelRatio || 1;
  const vp = pv.vp;
  const maxPx = 16e6;
  let k = dpr;
  if (vp.width * vp.height * k * k > maxPx) k = Math.sqrt(maxPx / (vp.width * vp.height));
  const c = document.createElement('canvas');
  c.width = Math.floor(vp.width * k); c.height = Math.floor(vp.height * k);
  const ctx = c.getContext('2d');
  try {
    pv.task && pv.task.cancel();
    pv.task = proxyOf(pv.page).render({
      canvasContext: ctx, viewport: vp, transform: k !== 1 ? [k, 0, 0, k, 0, 0] : null,
      annotationMode: pdfjsLib.AnnotationMode.ENABLE_FORMS,
      ...(S.sources[pv.page.src].occ ? { optionalContentConfigPromise: Promise.resolve(S.sources[pv.page.src].occ) } : {}),
    });
    await pv.task.promise;
  } catch (e) {
    if (e?.name !== 'RenderingCancelledException') console.warn(e);
    pv.rendering = null;
    return;
  }
  if (pv.key !== key) return;
  c.className = pv.canvas.className;
  pv.canvas.replaceWith(c);
  pv.canvas = c;
  c.style.width = vp.width + 'px'; c.style.height = vp.height + 'px';
  pv.rendered = key; pv.rendering = null;
  renderTextLayer(pv);
}

async function renderTextLayer(pv) {
  if (pv.textDone === pv.key) return;
  const key = pv.key;
  pv.textDone = key;
  try {
    const tc = await proxyOf(pv.page).getTextContent();
    if (pv.key !== key) return;
    pv.text.innerHTML = '';
    const tl = new pdfjsLib.TextLayer({ textContentSource: tc, container: pv.text, viewport: pv.vp });
    await tl.render();
  } catch (e) { console.warn('textlayer', e); }
}

function updateToolClass() {
  root.dataset.tool = S.tool;
}

export function viewOf(pageId) { return views.get(pageId); }

export function scrollToPage(i, smooth, noHistory) {
  const p = S.pages[i];
  if (!p) return;
  const pv = views.get(p.id);
  if (!pv) return;
  // ιστορικό πλοήγησης (Alt+← / Alt+→) για άλματα πάνω από μία σελίδα
  if (!noHistory && Math.abs(i - S.current) > 1) { (S.navBack ||= []).push(S.current); if (S.navBack.length > 50) S.navBack.shift(); S.navFwd = []; }
  if (S.view === 'page') { S.current = i; markCur(); root.scrollTop = 0; emit('current'); return; }
  root.scrollTo({ top: pv.el.offsetTop - GAP, behavior: smooth ? 'smooth' : 'auto' });
  S.current = i;
  emit('current');
}
export function navigate(dir) {
  const from = dir < 0 ? S.navBack : S.navFwd, to = dir < 0 ? (S.navFwd ||= []) : (S.navBack ||= []);
  if (!from || !from.length) return false;
  const i = from.pop();
  to.push(S.current);
  scrollToPage(Math.min(S.pages.length - 1, i), false, true);
  return true;
}
function markCur() {
  for (const pv of views.values()) pv.el.classList.toggle('cur', pv.index === S.current);
}
export function setViewMode(mode) {
  S.view = mode;
  S.spread = mode === 'spread' || mode === 'spread-nocover';
  S.spreadCover = mode !== 'spread-nocover';
  root.classList.toggle('single-page', mode === 'page');
  layout();
  scrollToPage(S.current, false, true);
}

function updateCurrent() {
  if (!S.pages.length || S.view === 'page') return;
  const mid = root.scrollTop + root.clientHeight * 0.35;
  let best = 0;
  for (const pv of views.values()) {
    if (pv.el.offsetTop <= mid) best = Math.max(best, pv.index);
  }
  if (best !== S.current) { S.current = best; emit('current'); }
}

// ---------- Σχεδίαση επικάλυψης ----------
function redrawAll() { for (const pv of views.values()) drawOverlay(pv); }
export function redrawPage(pageId) { const pv = views.get(pageId); if (pv) drawOverlay(pv); }

function frameMatrix(a) {
  const { R, D } = DIRS[a.rot || 0];
  return `matrix(${R[0]},${R[1]},${D[0]},${D[1]},${a.x},${a.y})`;
}

export function annSvg(a, opts = {}) {
  const op = a.opacity ?? 1;
  if (BOX_TYPES.has(a.type)) {
    let inner = '';
    const { w, h } = a;
    switch (a.type) {
      case 'whiteout': case 'imgcover': inner = `<rect width="${w}" height="${h}" fill="${a.fill || '#fff'}"/>`; break;
      case 'link': inner = `<rect width="${w}" height="${h}" fill="#1e88e5" fill-opacity=".08" stroke="#1e88e5" stroke-width="1" stroke-dasharray="4 2" vector-effect="non-scaling-stroke"/>`; break;
      case 'field': {
        const fs = Math.min(9, h * 0.6);
        inner = `<rect width="${w}" height="${h}" fill="#e3f2fd" fill-opacity=".85" stroke="#1565c0" stroke-width=".8" vector-effect="non-scaling-stroke"/>` +
          (a.kind === 'check' ? `<path d="M${w * 0.2} ${h * 0.52}l${w * 0.2} ${h * 0.22} ${w * 0.4}-${h * 0.45}" fill="none" stroke="#1565c0" stroke-width="${w * 0.08}" opacity=".35"/>` :
            `<text x="3" y="${h / 2 + fs * 0.35}" font-size="${fs}" fill="#1565c0" class="ann-text" opacity=".75">${escapeXml(a.name)}${a.kind === 'dropdown' ? ' ▾' : ''}</text>`);
        break;
      }
      case 'redact': inner = `<rect width="${w}" height="${h}" fill="#000" fill-opacity=".82"/><rect width="${w}" height="${h}" fill="none" stroke="#e53935" stroke-width="1" stroke-dasharray="3 2" vector-effect="non-scaling-stroke"/>`; break;
      case 'underline': inner = `<rect width="${w}" height="${h}" fill="transparent"/><line x1="0" x2="${w}" y1="${h * 0.9}" y2="${h * 0.9}" stroke="${a.color}" stroke-width="${Math.max(0.8, h * 0.07)}"/>`; break;
      case 'strike': inner = `<rect width="${w}" height="${h}" fill="transparent"/><line x1="0" x2="${w}" y1="${h * 0.55}" y2="${h * 0.55}" stroke="${a.color}" stroke-width="${Math.max(0.8, h * 0.07)}"/>`; break;
      case 'highlight': inner = `<rect width="${w}" height="${h}" fill="${a.color}" fill-opacity="${a.opacity ?? 0.4}"${opts.plain ? '' : ' style="mix-blend-mode:multiply"'}/>`; break;
      case 'rect': inner = `<rect width="${w}" height="${h}" fill="${a.fill || 'none'}" stroke="${a.width > 0 ? a.color : 'none'}" stroke-width="${a.width}" opacity="${op}"/>`; break;
      case 'ellipse': inner = `<ellipse cx="${w / 2}" cy="${h / 2}" rx="${w / 2}" ry="${h / 2}" fill="${a.fill || 'none'}" stroke="${a.width > 0 ? a.color : 'none'}" stroke-width="${a.width}" opacity="${op}"/>`; break;
      case 'image': inner = `<image href="${a.src}" width="${w}" height="${h}" preserveAspectRatio="none" opacity="${op}"/>`; break;
      case 'stamp': {
        const bw = Math.max(1.5, h * 0.06), fs = stampFontSize(a);
        inner = `<rect x="${bw / 2}" y="${bw / 2}" width="${w - bw}" height="${h - bw}" fill="none" stroke="${a.color}" stroke-width="${bw}" opacity=".9"/>` +
          `<text x="${w / 2}" y="${h / 2 + fs * 0.35}" font-size="${fs}" font-weight="bold" text-anchor="middle" fill="${a.color}" opacity=".9" class="ann-text">${escapeXml(a.text)}</text>`;
        break;
      }
      case 'text': {
        if (opts.hideText) break;
        const off = a.bg ? 3 : 0;
        if (a.bg) inner += `<rect width="${w}" height="${h}" fill="${a.bg}" stroke="${shade(a.bg)}" stroke-width=".75"/>`;
        (a.text || '').split('\n').forEach((line, i) => {
          const y = TEXT.pad + off + a.size * TEXT.asc + i * a.size * TEXT.lh;
          inner += `<text x="${TEXT.pad + off}" y="${y}" font-size="${a.size}" fill="${a.color}" ${a.bold ? 'font-weight="bold"' : ''} ${a.italic ? 'font-style="italic"' : ''} style="font-family:&quot;${escapeXml(cssFamily(a.font))}&quot;,PapyrosSans" ${a.opacity != null && a.opacity < 1 ? `fill-opacity="${a.opacity}"` : ''} class="ann-text" xml:space="preserve">${escapeXml(line)}</text>`;
        });
        break;
      }
    }
    const rotA = a.angle ? ` rotate(${-a.angle} ${w / 2} ${h / 2})` : '';
    return `<g transform="${frameMatrix(a)}${rotA}" data-ann="${a.id}">${inner}</g>`;
  }
  if (a.type === 'ink') {
    const pts = a.points.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ');
    return `<polyline points="${pts}" fill="none" stroke="${a.color}" stroke-width="${a.width}" stroke-linecap="round" stroke-linejoin="round" opacity="${op}"/>`;
  }
  if (a.type === 'measure') {
    const [p1, p2] = a.points;
    const ang = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]) + Math.PI / 2, t = 5;
    const tick = p => `<line x1="${p[0] - Math.cos(ang) * t}" y1="${p[1] - Math.sin(ang) * t}" x2="${p[0] + Math.cos(ang) * t}" y2="${p[1] + Math.sin(ang) * t}" stroke="${a.color}" stroke-width="${a.width}"/>`;
    return `<line x1="${p1[0]}" y1="${p1[1]}" x2="${p2[0]}" y2="${p2[1]}" stroke="${a.color}" stroke-width="${a.width}"/>` + tick(p1) + tick(p2) + annSvg(measureLabel(a));
  }
  if (a.type === 'perimeter' || a.type === 'area') {
    const pts = a.points.map(p => p[0].toFixed(2) + ',' + p[1].toFixed(2)).join(' ');
    const tag = a.type === 'area' ? 'polygon' : 'polyline';
    const fill = a.type === 'area' ? `fill="${a.color}" fill-opacity=".12"` : 'fill="none"';
    return `<${tag} points="${pts}" ${fill} stroke="${a.color}" stroke-width="${a.width || 1}" stroke-linejoin="round"/>` +
      a.points.map(p => `<circle cx="${p[0]}" cy="${p[1]}" r="${1.6 * (a.width || 1)}" fill="${a.color}"/>`).join('') + (a.points.length > 1 ? annSvg(measureLabel(a)) : '');
  }
  if (a.type === 'line' || a.type === 'arrow') {
    const [p1, p2] = a.points;
    let s = `<line x1="${p1[0]}" y1="${p1[1]}" x2="${p2[0]}" y2="${p2[1]}" stroke="${a.color}" stroke-width="${a.width}" stroke-linecap="round" opacity="${op}"/>`;
    if (a.type === 'arrow') {
      const hd = arrowHead(p1, p2, a.width);
      s += `<polygon points="${hd.map(p => p.join(',')).join(' ')}" fill="${a.color}" opacity="${op}"/>`;
    }
    return s;
  }
  return '';
}

function selectionSvg(a, scale) {
  const hs = 9 / scale;
  if (BOX_TYPES.has(a.type)) {
    return `<g transform="${frameMatrix(a)}" class="sel">
      <rect x="0" y="0" width="${a.w}" height="${a.h}" class="sel-box"/>
      <rect x="${a.w - hs / 2}" y="${a.h - hs / 2}" width="${hs}" height="${hs}" class="sel-handle"/>
    </g>`;
  }
  const b = annBBox(a);
  let s = `<rect x="${b.x1}" y="${b.y1}" width="${b.x2 - b.x1}" height="${b.y2 - b.y1}" class="sel-box"/>`;
  if (a.type === 'line' || a.type === 'arrow' || a.type === 'measure') {
    for (const p of a.points) s += `<rect x="${p[0] - hs / 2}" y="${p[1] - hs / 2}" width="${hs}" height="${hs}" class="sel-handle"/>`;
  }
  return `<g class="sel">${s}</g>`;
}

function quadSvg(q, cls) {
  return `<g transform="${frameMatrix(q)}"><rect width="${q.w}" height="${q.h}" class="${cls}"/></g>`;
}

function drawOverlay(pv) {
  const vp = pv.vp;
  const t = vp.transform;
  let s = `<g transform="matrix(${t.join(',')})">`;
  // αποτελέσματα αναζήτησης
  if (S.search && S.search.results.length) {
    S.search.results.forEach((r, i) => {
      if (r.pageId === pv.page.id) for (const q of r.quads || [r.quad]) s += quadSvg(q, i === S.search.index ? 'search-hit current' : 'search-hit');
    });
  }
  const mks = marksFor(pv.page, pv.index, S.pages.length);
  // φόντο και επισημάνσεις: ξεχωριστό στρώμα με ανάμειξη «πολλαπλασιασμού» πάνω από τη σελίδα
  let bl = `<g transform="matrix(${t.join(',')})">`;
  for (const m of mks) if (m.isBg) bl += annSvg(m, { plain: true });
  for (const a of pv.page.anns) if (a.type === 'highlight') bl += annSvg(a, { plain: true });
  if (drag && drag.preview && drag.pv === pv && drag.preview.type === 'highlight') bl += annSvg(drag.preview, { plain: true });
  bl += '</g>';
  pv.blend.setAttribute('width', vp.width); pv.blend.setAttribute('height', vp.height);
  pv.blend.innerHTML = bl;
  for (const a of pv.page.anns) {
    if (a.type === 'highlight') continue;
    const isEd = editing && editing.ann.id === a.id;
    s += annSvg(a, { hideText: isEd });
  }
  for (const m of mks) if (!m.isBg) s += annSvg(m);
  if (hoverImage && hoverImage.pageId === pv.page.id) { const b = hoverImage.img.bbox; s += `<rect x="${b.x1}" y="${b.y1}" width="${b.x2 - b.x1}" height="${b.y2 - b.y1}" class="hover-item"/>`; }
  if (hoverItem && hoverItem.pageId === pv.page.id) s += quadSvg(hoverItem.quad, 'hover-item');
  if (S.sel && S.sel.pageId === pv.page.id) {
    for (const id of selIds()) {
      const a = pv.page.anns.find(x => x.id === id);
      if (a && !(editing && editing.ann.id === a.id)) s += selectionSvg(a, S.zoom);
    }
  }
  if (drag && drag.preview && drag.pv === pv && drag.preview.type !== 'highlight') s += annSvg(drag.preview);
  if (drag && drag.mode === 'marquee' && drag.pv === pv && drag.cur) {
    const [a1, b1] = drag.start, [a2, b2] = drag.cur;
    s += `<rect x="${Math.min(a1, a2)}" y="${Math.min(b1, b2)}" width="${Math.abs(a2 - a1)}" height="${Math.abs(b2 - b1)}" class="marquee"/>`;
  }
  if (drag && drag.mode === 'gap' && drag.pv === pv && drag.cur) s += gapPreviewSvg(pv, drag.start, drag.cur);
  if (hoverLine && hoverLine.pageId === pv.page.id && !drag) s += lineAcross(pv, hoverLine.pt, 'guide-line');
  if (polyDraft && polyDraft.pv === pv) s += annSvg({ ...polyDraft.ann, points: polyDraft.points });
  s += '</g>';
  pv.svg.setAttribute('width', vp.width);
  pv.svg.setAttribute('height', vp.height);
  pv.svg.innerHTML = s;
}

// ---------- Αλληλεπίδραση ----------
function toUser(pv, e) {
  const r = pv.el.getBoundingClientRect();
  return pv.vp.convertToPdfPoint(e.clientX - r.left, e.clientY - r.top);
}

// οριζόντια (στην προβολή) γραμμή πάνω από όλη τη σελίδα στο σημείο pt
function lineAcross(pv, pt, cls) {
  const [vx, vy] = pv.vp.convertToViewportPoint(pt[0], pt[1]);
  const a = pv.vp.convertToPdfPoint(0, vy), b = pv.vp.convertToPdfPoint(pv.vp.width, vy);
  return `<line x1="${a[0]}" y1="${a[1]}" x2="${b[0]}" y2="${b[1]}" class="${cls}" vector-effect="non-scaling-stroke"/>`;
}
function gapPreviewSvg(pv, p1, p2) {
  const [, y1] = pv.vp.convertToViewportPoint(p1[0], p1[1]), [, y2] = pv.vp.convertToViewportPoint(p2[0], p2[1]);
  const A = pv.vp.convertToPdfPoint(0, Math.min(y1, y2)), B = pv.vp.convertToPdfPoint(pv.vp.width, Math.max(y1, y2));
  const cls = y2 >= y1 ? 'gap-add' : 'gap-del';
  return `<rect x="${Math.min(A[0], B[0])}" y="${Math.min(A[1], B[1])}" width="${Math.abs(B[0] - A[0])}" height="${Math.abs(B[1] - A[1])}" class="${cls}"/>` + lineAcross(pv, p1, 'guide-line');
}
const pageById = id => S.pages.find(p => p.id === id);
export function selIds() { return S.sel ? (S.sel.ids || [S.sel.annId]) : []; }
export function selectedAnns() {
  if (!S.sel) return [];
  const p = pageById(S.sel.pageId);
  const ids = selIds();
  return p ? p.anns.filter(a => ids.includes(a.id)) : [];
}
export function pastePoint() {
  if (lastPointer && pageById(lastPointer.pageId)) return lastPointer;
  const page = S.pages[S.current];
  if (!page) return null;
  const pv = views.get(page.id);
  if (!pv) return null;
  const r = root.getBoundingClientRect(), pr = pv.el.getBoundingClientRect();
  const cx = Math.min(pr.right, Math.max(pr.left, r.left + r.width / 2)) - pr.left, cy = Math.min(pr.bottom, Math.max(pr.top, r.top + r.height / 2)) - pr.top;
  return { pageId: page.id, pt: pv.vp.convertToPdfPoint(cx, cy) };
}
export function moveSelectedBy(dux, duy) {
  const list = selectedAnns();
  if (!list.length) return false;
  pushHistory();
  for (const a of list) {
    if (BOX_TYPES.has(a.type)) { a.x += dux; a.y += duy; }
    else a.points = a.points.map(p => [p[0] + dux, p[1] + duy]);
  }
  redrawPage(S.sel.pageId); emit('anns-changed');
  return true;
}
export function cancelDraft() {
  if (polyDraft) { const pv = polyDraft.pv; polyDraft = null; drawOverlay(pv); return true; }
  return false;
}
export function finishDraft() {
  if (!polyDraft) return false;
  const d = polyDraft; polyDraft = null;
  let pts = d.points.slice(0, -1);
  pts = pts.filter((p, i) => !i || Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]) * S.zoom > 3);
  if (pts.length >= (d.ann.type === 'area' ? 3 : 2)) {
    pushHistory(d.snap);
    const a = { ...d.ann, points: pts };
    d.pv.page.anns.push(a);
    S.sel = { pageId: d.pv.page.id, annId: a.id };
    emit('selection'); emit('anns-changed');
  }
  drawOverlay(d.pv);
  return true;
}
function annIntersects(a, r) {
  const b = annBBox(a);
  return !(b.x2 < r.x1 || b.x1 > r.x2 || b.y2 < r.y1 || b.y1 > r.y2);
}
function showLoupe(pv, e) {
  if (!loupeEl) {
    loupeEl = document.createElement('canvas');
    loupeEl.className = 'loupe'; loupeEl.width = loupeEl.height = 240;
    document.body.appendChild(loupeEl);
  }
  const src = pv.canvas;
  if (!src || !src.width) return;
  const r = pv.el.getBoundingClientRect();
  const k = src.width / r.width, Z = 2.5, R = 120;
  const sx = (e.clientX - r.left) * k, sy = (e.clientY - r.top) * k, half = R / Z * k;
  const g = loupeEl.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, 240, 240);
  g.drawImage(src, sx - half, sy - half, half * 2, half * 2, 0, 0, 240, 240);
  loupeEl.style.left = e.clientX - R + 'px'; loupeEl.style.top = e.clientY - R + 'px';
  loupeEl.style.display = 'block';
}
function hideLoupe() { if (loupeEl) loupeEl.style.display = 'none'; }

export function selectedAnn() {
  if (!S.sel) return null;
  const p = S.pages.find(p => p.id === S.sel.pageId);
  return p ? p.anns.find(a => a.id === S.sel.annId) || null : null;
}
export function setSelection(sel) {
  const prev = S.sel;
  S.sel = sel;
  if (prev) redrawPage(prev.pageId);
  if (sel) redrawPage(sel.pageId);
  emit('selection');
}

function hitTest(page, pt, scale) {
  const tol = 5 / scale;
  for (let i = page.anns.length - 1; i >= 0; i--) {
    const a = page.anns[i];
    if (a.type === 'imgcover') continue;
    if (BOX_TYPES.has(a.type)) {
      const [lx, ly] = userToLocal(a, pt[0], pt[1]);
      if (lx >= -tol && ly >= -tol && lx <= a.w + tol && ly <= a.h + tol) return a;
    } else {
      const pts = a.points;
      const w = Math.max(tol, a.width / 2 + tol);
      for (let k = 0; k < pts.length - 1; k++) if (distToSeg(pt, pts[k], pts[k + 1]) <= w) return a;
      if (pts.length === 1 && Math.hypot(pt[0] - pts[0][0], pt[1] - pts[0][1]) <= w) return a;
    }
  }
  return null;
}

function hitHandle(a, pt, scale) {
  const tol = 8 / scale;
  if (!a) return null;
  if (BOX_TYPES.has(a.type)) {
    const [lx, ly] = userToLocal(a, pt[0], pt[1]);
    if (Math.abs(lx - a.w) <= tol && Math.abs(ly - a.h) <= tol) return { kind: 'resize' };
  } else if (a.type === 'line' || a.type === 'arrow' || a.type === 'measure') {
    for (let k = 0; k < 2; k++) if (Math.hypot(pt[0] - a.points[k][0], pt[1] - a.points[k][1]) <= tol) return { kind: 'end', k };
  }
  return null;
}

function newAnnBase(type) {
  return { id: uid('a'), type };
}

export let pendingPlacement = null; // {type:'image'|'stamp', ...}
export function setPending(p) { pendingPlacement = p; }

// Κινητό: όσο κρατούν δύο δάχτυλα (τσίμπημα για μεγέθυνση), η αφή δεν ξεκινά επιλογή με πλαίσιο
let touchGesture = false;
export function setTouchGesture(on) {
  touchGesture = on;
  if (on && drag && drag.mode !== 'move' && drag.mode !== 'resize' && drag.mode !== 'end') {
    const pv = drag.pv; drag = null;
    if (pv) drawOverlay(pv);
  }
}

function onPointerDown(pv, e) {
  if (e.button !== 0) return;
  if (touchGesture && e.pointerType === 'touch') return;
  if (editing) { finishEditing(); }
  const pt = toUser(pv, e);
  const page = pv.page;
  const rot = totalRot(page);
  const P = S.props;
  const tool = S.tool;
  e.preventDefault();

  if (pendingPlacement && (tool === 'image' || tool === 'sign' || tool === 'stamp')) {
    const pp = pendingPlacement;
    pushHistory();
    const a = { ...newAnnBase(pp.type), ...pp.props, rot };
    const { R, D } = DIRS[rot];
    a.x = pt[0] - (a.w / 2) * R[0] - (a.h / 2) * D[0];
    a.y = pt[1] - (a.w / 2) * R[1] - (a.h / 2) * D[1];
    page.anns.push(a);
    if (!pp.keep) { pendingPlacement = null; S.tool = 'select'; emit('tool'); }
    setSelection({ pageId: page.id, annId: a.id });
    emit('anns-changed');
    return;
  }

  if (tool === 'select') {
    const cur = selectedAnn();
    const handle = cur && S.sel.pageId === page.id ? hitHandle(cur, pt, S.zoom) : null;
    if (handle) {
      drag = { mode: handle.kind === 'resize' ? 'resize' : 'end', k: handle.k, pv, ann: cur, start: pt, orig: JSON.parse(JSON.stringify(cur)), snap: snapshot(), moved: false };
      pv.svg.setPointerCapture?.(e.pointerId);
      return;
    }
    const a = hitTest(page, pt, S.zoom);
    const add = e.ctrlKey || e.metaKey || e.shiftKey;
    if (a && add && !(a.type === 'link' && (e.ctrlKey || e.metaKey))) {
      // Ctrl/Shift+κλικ: προσθήκη/αφαίρεση από την επιλογή (μόνο η σελίδα ξανασχεδιάζεται)
      let ids = S.sel && S.sel.pageId === page.id ? [...selIds()] : [];
      ids = ids.includes(a.id) ? ids.filter(x => x !== a.id) : [...ids, a.id];
      S.sel = ids.length ? { pageId: page.id, annId: ids[ids.length - 1], ids } : null;
      drawOverlay(pv); emit('selection');
      return;
    }
    if (a && !(a.type === 'link' && (e.ctrlKey || e.metaKey))) {
      const multi = S.sel && S.sel.pageId === page.id && selIds().length > 1 && selIds().includes(a.id);
      if (!multi) setSelection({ pageId: page.id, annId: a.id });
      const items = (multi ? selectedAnns() : [a]).map(x => ({ ann: x, orig: JSON.parse(JSON.stringify(x)) }));
      drag = { mode: 'move', pv, ann: a, items, start: pt, orig: JSON.parse(JSON.stringify(a)), snap: snapshot(), moved: false };
    } else {
      drag = { mode: 'marquee', pv, start: pt, cur: null, add, page, e0: [e.clientX, e.clientY] };
      if (!add) { if (S.sel) setSelection(null); }
    }
    return;
  }

  if (tool === 'text') {
    const hit = hitTest(page, pt, S.zoom);
    if (hit && hit.type === 'text') { setSelection({ pageId: page.id, annId: hit.id }); startEditing(pv, hit, false); return; }
    const snap = snapshot();
    const { R, D } = DIRS[rot];
    const a = { ...newAnnBase('text'), text: '', size: P.size, color: P.textColor, bold: P.bold, italic: P.italic, font: P.font, rot };
    a.x = pt[0] - TEXT.pad * R[0] - (P.size * 0.6) * D[0];
    a.y = pt[1] - TEXT.pad * R[1] - (P.size * 0.6) * D[1];
    fitTextBox(a);
    page.anns.push(a);
    setSelection({ pageId: page.id, annId: a.id });
    startEditing(pv, a, true, snap);
    return;
  }

  if (tool === 'note') {
    const snap = snapshot();
    const a = { ...newAnnBase('text'), text: '', size: 11, color: '#222222', bold: false, bg: P.noteColor, rot, x: pt[0], y: pt[1] };
    fitTextBox(a);
    a.w = Math.max(a.w, 140);
    clampToPage(page, a);
    page.anns.push(a);
    setSelection({ pageId: page.id, annId: a.id });
    startEditing(pv, a, true, snap);
    return;
  }

  if (tool === 'edittext') {
    const hit = hitTest(page, pt, S.zoom);
    if (hit && hit.type === 'text') { setSelection({ pageId: page.id, annId: hit.id }); startEditing(pv, hit, false); return; }
    if (hoverItem && hoverItem.pageId === page.id) editExistingText(pv, hoverItem);
    return;
  }

  if (tool === 'gap') {
    drag = { mode: 'gap', pv, start: pt, cur: null, page };
    pv.svg.setPointerCapture?.(e.pointerId);
    return;
  }
  if (tool === 'pagebreak') { emit({ type: 'pagebreak-request', page, pt }); return; }
  if (tool === 'loupe') return;
  if (tool === 'perimeter' || tool === 'area') {
    if (polyDraft && polyDraft.pv !== pv) cancelDraft();
    const now = performance.now();
    // διπλό κλικ (το συμβάν dblclick χάνεται επειδή η επικάλυψη ξανασχεδιάζεται): τέλος σχεδίασης
    if (polyDraft && polyDraft.lastT && now - polyDraft.lastT < 400 && Math.hypot(pt[0] - polyDraft.lastPt[0], pt[1] - polyDraft.lastPt[1]) * S.zoom < 6) { finishDraft(); return; }
    if (polyDraft) { polyDraft.lastT = now; polyDraft.lastPt = pt; }
    if (!polyDraft) polyDraft = { pv, snap: snapshot(), points: [pt, pt], lastT: now, lastPt: pt, ann: { ...newAnnBase(tool), color: '#d32f2f', width: 1, scale: S.props.measureScale || 1, rot } };
    else { polyDraft.points[polyDraft.points.length - 1] = pt; polyDraft.points.push(pt); }
    drawOverlay(pv);
    return;
  }
  if (tool === 'hand') {
    drag = { mode: 'pan', pv, sx: e.clientX, sy: e.clientY, st: root.scrollTop, sl: root.scrollLeft, pt, page };
    return;
  }
  if (tool === 'editimg') {
    const hit = hitTest(page, pt, S.zoom);
    if (hit && hit.type === 'image') { setSelection({ pageId: page.id, annId: hit.id }); drag = { mode: 'move', pv, ann: hit, start: pt, orig: JSON.parse(JSON.stringify(hit)), snap: snapshot(), moved: false }; return; }
    if (hoverImage && hoverImage.pageId === page.id) liftImage(pv, hoverImage.img);
    return;
  }
  if (['rect', 'ellipse', 'highlight', 'underline', 'strike', 'whiteout', 'redact', 'crop', 'link', 'field', 'snapshot'].includes(tool)) {
    drag = { mode: 'create', pv, start: pt, rot, tool, snap: snapshot() };
    pv.svg.setPointerCapture?.(e.pointerId);
    return;
  }
  if (tool === 'line' || tool === 'arrow' || tool === 'measure') {
    drag = { mode: 'createLine', pv, start: pt, tool, snap: snapshot() };
    pv.svg.setPointerCapture?.(e.pointerId);
    return;
  }
  if (tool === 'ink') {
    drag = { mode: 'ink', pv, snap: snapshot(), preview: { ...newAnnBase('ink'), points: [pt], color: P.color, width: P.width, opacity: P.opacity } };
    pv.svg.setPointerCapture?.(e.pointerId);
    drawOverlay(pv);
  }
}

function onPointerMove(e) {
  if (!drag) return;
  if (touchGesture && e.pointerType === 'touch') return;
  const { pv } = drag;
  const pt = toUser(pv, e);
  const P = S.props;
  if (drag.mode === 'pan') {
    root.scrollTop = drag.st - (e.clientY - drag.sy);
    root.scrollLeft = drag.sl - (e.clientX - drag.sx);
    return;
  }
  if (drag.mode === 'marquee' || drag.mode === 'gap') {
    if (drag.mode === 'marquee' && Math.hypot(e.clientX - drag.e0[0], e.clientY - drag.e0[1]) < 4 && !drag.cur) return;
    drag.cur = pt; drawOverlay(pv); return;
  }
  if (drag.mode === 'move') {
    const dx = pt[0] - drag.start[0], dy = pt[1] - drag.start[1];
    if (!drag.moved && Math.hypot(dx, dy) * S.zoom < 3) return;
    drag.moved = true;
    for (const { ann: a, orig: o } of drag.items || [{ ann: drag.ann, orig: drag.orig }]) {
      if (BOX_TYPES.has(a.type)) { a.x = o.x + dx; a.y = o.y + dy; }
      else a.points = o.points.map(p => [p[0] + dx, p[1] + dy]);
    }
    drawOverlay(pv);
  } else if (drag.mode === 'resize') {
    drag.moved = true;
    const a = drag.ann;
    const [lx, ly] = userToLocal(a, pt[0], pt[1]);
    if (a.type === 'image' || a.type === 'stamp') {
      const ratio = drag.orig.w / drag.orig.h;
      const w = Math.max(8, lx);
      a.w = w; a.h = w / ratio;
      if (e.shiftKey) { a.w = Math.max(8, lx); a.h = Math.max(8, ly); }
    } else if (a.type === 'text') {
      const k = Math.max(4, ly) / drag.orig.h;
      a.size = Math.max(4, Math.round(drag.orig.size * k * 2) / 2);
      fitTextBox(a);
    } else { a.w = Math.max(4, lx); a.h = Math.max(4, ly); }
    drawOverlay(pv);
  } else if (drag.mode === 'end') {
    drag.moved = true;
    drag.ann.points[drag.k] = pt;
    drawOverlay(pv);
  } else if (drag.mode === 'create') {
    const b = boxFromPoints(drag.rot, drag.start, pt);
    const t = drag.tool;
    const base = { ...newAnnBase(t), ...b };
    if (t === 'highlight') Object.assign(base, { color: P.hlColor, opacity: 0.4 });
    else if (t === 'underline' || t === 'strike') Object.assign(base, { color: t === 'strike' ? '#e53935' : '#1e88e5', type: 'highlight', opacity: 0.15, mtype: t });
    else if (t === 'link') Object.assign(base, { url: '' });
    else if (t === 'field') Object.assign(base, { kind: 'text', name: '' });
    else if (t === 'whiteout') Object.assign(base, { fill: '#ffffff' });
    else if (t === 'redact') Object.assign(base, {});
    else if (t === 'crop' || t === 'snapshot') Object.assign(base, { type: 'rect', color: t === 'crop' ? '#1e88e5' : '#7b1fa2', width: 1.5 / S.zoom, fill: null, opacity: 1 });
    else Object.assign(base, { color: P.color, width: P.width, fill: P.fill, opacity: P.opacity });
    drag.preview = base;
    drawOverlay(pv);
  } else if (drag.mode === 'createLine') {
    let end = pt;
    if (e.shiftKey) {
      const dx = pt[0] - drag.start[0], dy = pt[1] - drag.start[1];
      const ang = Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) * (Math.PI / 4), L = Math.hypot(dx, dy);
      end = [drag.start[0] + L * Math.cos(ang), drag.start[1] + L * Math.sin(ang)];
    }
    drag.preview = { ...newAnnBase(drag.tool), points: [drag.start, end], color: P.color, width: drag.tool === 'measure' ? 1 : P.width, opacity: P.opacity };
    if (drag.tool === 'measure') Object.assign(drag.preview, { color: '#d32f2f', scale: S.props.measureScale || 1, rot: totalRot(pv.page) });
    drawOverlay(pv);
  } else if (drag.mode === 'ink') {
    const pts = drag.preview.points;
    const last = pts[pts.length - 1];
    if (Math.hypot(pt[0] - last[0], pt[1] - last[1]) * S.zoom >= 1.5) { pts.push(pt); drawOverlay(pv); }
  }
}

function onPointerUp() {
  if (!drag) return;
  const d = drag;
  drag = null;
  if (d.mode === 'pan') {
    if (Math.abs(root.scrollTop - d.st) + Math.abs(root.scrollLeft - d.sl) < 3) followLinkAt(d.page, d.pt, u => emit({ type: 'open-url', url: u }));
    return;
  }
  const page = d.pv.page;
  if (d.mode === 'marquee') {
    if (!d.cur) { if (!d.add) followLinkAt(d.page, d.start, u => emit({ type: 'open-url', url: u })); drawOverlay(d.pv); return; }
    const r = { x1: Math.min(d.start[0], d.cur[0]), y1: Math.min(d.start[1], d.cur[1]), x2: Math.max(d.start[0], d.cur[0]), y2: Math.max(d.start[1], d.cur[1]) };
    let ids = d.add && S.sel && S.sel.pageId === page.id ? [...selIds()] : [];
    for (const a of page.anns) if (a.type !== 'imgcover' && annIntersects(a, r) && !ids.includes(a.id)) ids.push(a.id);
    S.sel = ids.length ? { pageId: page.id, annId: ids[ids.length - 1], ids } : null;
    drawOverlay(d.pv); emit('selection');
    return;
  }
  if (d.mode === 'gap') {
    drawOverlay(d.pv);
    if (d.cur) emit({ type: 'gap-request', page, start: d.start, end: d.cur });
    return;
  }
  if (d.preview && d.tool === 'snapshot') {
    const a = d.preview;
    drawOverlay(d.pv);
    if (a.w * S.zoom > 6 && a.h * S.zoom > 6) {
      const pts = [[0, 0], [a.w, 0], [0, a.h], [a.w, a.h]].map(([x, y]) => localToUser(a, x, y));
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      emit({ type: 'snapshot', page, rect: { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) } });
    }
    return;
  }
  if (d.preview && d.tool === 'crop') {
    const a = d.preview;
    drawOverlay(d.pv);
    if (a.w * S.zoom > 10 && a.h * S.zoom > 10) {
      const pts = [[0, 0], [a.w, 0], [0, a.h], [a.w, a.h]].map(([x, y]) => localToUser(a, x, y));
      const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
      emit({ type: 'crop-request', page, rect: { x1: Math.min(...xs), y1: Math.min(...ys), x2: Math.max(...xs), y2: Math.max(...ys) } });
    }
    return;
  }
  if (d.mode === 'move' || d.mode === 'resize' || d.mode === 'end') {
    if (d.moved) { pushHistory(d.snap); emit('anns-changed'); }
    drawOverlay(d.pv);
    return;
  }
  let a = d.preview;
  if (!a) { drawOverlay(d.pv); return; }
  if (d.tool === 'highlight' || d.tool === 'underline' || d.tool === 'strike') { finishMarkup(d, a); return; }
  if (d.tool === 'link' || d.tool === 'field') {
    drawOverlay(d.pv);
    if (a.w * S.zoom > 6 && a.h * S.zoom > 6) emit({ type: d.tool + '-request', page, ann: a, snap: d.snap });
    return;
  }
  let ok = true;
  if (BOX_TYPES.has(a.type)) ok = a.w * S.zoom > 3 && a.h * S.zoom > 3;
  else if (a.type === 'line' || a.type === 'arrow' || a.type === 'measure') ok = Math.hypot(a.points[1][0] - a.points[0][0], a.points[1][1] - a.points[0][1]) * S.zoom > 4;
  else if (a.type === 'ink') a.points = simplify(a.points, 0.6 / S.zoom);
  if (ok) {
    pushHistory(d.snap);
    page.anns.push(a);
    if (a.type !== 'ink' && a.type !== 'highlight' && a.type !== 'whiteout') S.sel = { pageId: page.id, annId: a.id };
    emit('selection');
    emit('anns-changed');
  }
  drawOverlay(d.pv);
}

// Επισήμανση / υπογράμμιση / διακριτή διαγραφή που «κουμπώνει» στο κείμενο της σελίδας
async function finishMarkup(d, box) {
  const page = d.pv.page;
  const t = d.tool;
  const color = t === 'highlight' ? S.props.hlColor : t === 'strike' ? (S.props.strikeColor || '#e53935') : (S.props.ulColor || '#1e88e5');
  const corners = [[0, 0], [box.w, 0], [0, box.h], [box.w, box.h]].map(([x, y]) => localToUser(box, x, y));
  const U = { x1: Math.min(...corners.map(p => p[0])), y1: Math.min(...corners.map(p => p[1])), x2: Math.max(...corners.map(p => p[0])), y2: Math.max(...corners.map(p => p[1])) };
  const items = await getTextItems(page);
  const quads = [];
  for (const it of items) {
    if (!it.str.trim()) continue;
    const full = itemQuad(it);
    const qc = [[0, 0], [full.w, 0], [0, full.h], [full.w, full.h]].map(([x, y]) => localToUser(full, x, y));
    const QB = { x1: Math.min(...qc.map(p => p[0])), y1: Math.min(...qc.map(p => p[1])), x2: Math.max(...qc.map(p => p[0])), y2: Math.max(...qc.map(p => p[1])) };
    if (QB.x2 < U.x1 || QB.x1 > U.x2 || QB.y2 < U.y1 || QB.y1 > U.y2) continue;
    const ov = { x1: Math.max(U.x1, QB.x1), y1: Math.max(U.y1, QB.y1), x2: Math.min(U.x2, QB.x2), y2: Math.min(U.y2, QB.y2) };
    // απαιτείται ουσιαστική κάλυψη στον κάθετο άξονα της γραμμής
    const lc = [[ov.x1, ov.y1], [ov.x2, ov.y2], [ov.x1, ov.y2], [ov.x2, ov.y1]].map(p => userToLocal(full, p[0], p[1]));
    const lxs = lc.map(p => p[0]), lys = lc.map(p => p[1]);
    if (Math.max(...lys) - Math.min(...lys) < full.h * 0.3 && box.h * S.zoom > 6) continue;
    const n = it.str.length, cw = full.w / n;
    let from = Math.max(0, Math.floor(Math.min(...lxs) / cw + 0.35)), to = Math.min(n, Math.ceil(Math.max(...lxs) / cw - 0.35));
    if (box.w * S.zoom < 6) { from = 0; to = n; }
    while (from < to && it.str[from] === ' ') from++;
    while (to > from && it.str[to - 1] === ' ') to--;
    if (to > from) quads.push(itemQuad(it, from, to));
  }
  const anns = [];
  if (quads.length) {
    for (const q of quads) {
      const shrink = t === 'highlight' ? 0 : q.h * 0.12;
      const { D } = DIRS[q.rot];
      anns.push({ id: uid('a'), type: t, x: q.x + shrink * D[0], y: q.y + shrink * D[1], w: q.w, h: q.h - shrink * 1.4, rot: q.rot, color, opacity: t === 'highlight' ? 0.4 : 1 });
    }
  } else if (box.w * S.zoom > 3 && box.h * S.zoom > 3) {
    anns.push({ ...box, id: uid('a'), type: t, color, opacity: t === 'highlight' ? 0.4 : 1 });
  }
  if (anns.length) { pushHistory(d.snap); page.anns.push(...anns); emit('anns-changed'); }
  drawOverlay(d.pv);
}

function simplify(pts, eps) {
  if (pts.length < 3) return pts;
  // Ramer–Douglas–Peucker
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [s, e] = stack.pop();
    let md = 0, mi = -1;
    for (let i = s + 1; i < e; i++) { const dd = distToSeg(pts[i], pts[s], pts[e]); if (dd > md) { md = dd; mi = i; } }
    if (md > eps) { keep[mi] = 1; stack.push([s, mi], [mi, e]); }
  }
  return pts.filter((_, i) => keep[i]).map(p => [+p[0].toFixed(2), +p[1].toFixed(2)]);
}

function onDblClick(pv, e) {
  if (polyDraft) { polyDraft.points.pop(); finishDraft(); return; }
  const pt = toUser(pv, e);
  const a = hitTest(pv.page, pt, S.zoom);
  if (a && a.type === 'text') { setSelection({ pageId: pv.page.id, annId: a.id }); startEditing(pv, a, false); }
  else if (a && a.type === 'stamp') emit('edit-stamp');
}

// ---------- Επεξεργασία υπάρχοντος κειμένου ----------
let hoverImage = null;
async function onHoverImage(pv, e) {
  const pt = toUser(pv, e);
  const imgs = await findImages(pv.page);
  let found = null;
  for (let k = imgs.length - 1; k >= 0; k--) {
    const b = imgs[k].bbox;
    if (pt[0] >= b.x1 && pt[0] <= b.x2 && pt[1] >= b.y1 && pt[1] <= b.y2) { found = { pageId: pv.page.id, img: imgs[k] }; break; }
  }
  if ((found?.img) !== (hoverImage?.img)) { hoverImage = found; drawOverlay(pv); }
}

// «Σηκώνει» μια εικόνα του PDF: την αφαιρεί από το περιεχόμενο και τη μετατρέπει σε επεξεργάσιμο αντικείμενο
async function liftImage(pv, img) {
  let src;
  try { src = await imageDataUrl(pv.page, img.objId); }
  catch (e) { emit({ type: 'toast', msg: 'Δεν ήταν δυνατή η ανάγνωση της εικόνας', kind: 'error' }); return; }
  const snap = snapshot();
  const b = img.bbox;
  const rot = totalRot(pv.page);
  const box = boxFromPoints(rot, [b.x1, b.y1], [b.x2, b.y2]);
  const cbox = boxFromPoints(rot, [b.x1 - 1, b.y1 - 1], [b.x2 + 1, b.y2 + 1]);
  const colors = sampleColors(pv, { ...box }) || { bg: '#ffffff' };
  const cover = { id: uid('a'), type: 'imgcover', ...cbox, fill: colors.bg, removal: { bbox: b, pw: img.pw, ph: img.ph, inForm: img.inForm } };
  const a = { id: uid('a'), type: 'image', ...box, src, opacity: 1, lifted: true };
  pushHistory(snap);
  pv.page.anns.push(cover, a);
  hoverImage = null;
  setSelection({ pageId: pv.page.id, annId: a.id });
  emit('anns-changed');
}

async function onHover(pv, e) {
  if (S.tool === 'loupe') { showLoupe(pv, e); return; }
  if (polyDraft && polyDraft.pv === pv) { polyDraft.points[polyDraft.points.length - 1] = toUser(pv, e); drawOverlay(pv); return; }
  if ((S.tool === 'pagebreak' || S.tool === 'gap') && !drag) { hoverLine = { pageId: pv.page.id, pt: toUser(pv, e) }; drawOverlay(pv); return; }
  if (S.tool === 'editimg' && !drag) return onHoverImage(pv, e);
  if ((S.tool === 'select' || S.tool === 'hand') && !drag) {
    const pt = toUser(pv, e);
    const over = await linkUnder(pv.page, pt) && !(S.tool === 'select' && hitTest(pv.page, pt, S.zoom)?.type !== 'link' && hitTest(pv.page, pt, S.zoom));
    pv.svg.style.cursor = over ? 'pointer' : '';
    return;
  }
  if (S.tool !== 'edittext' || drag) return;
  const pt = toUser(pv, e);
  const items = await getTextItems(pv.page);
  let found = null;
  for (const it of items) {
    if (!it.str.trim()) continue;
    const q = itemQuad(it);
    const [lx, ly] = userToLocal(q, pt[0], pt[1]);
    if (lx >= 0 && ly >= 0 && lx <= q.w && ly <= q.h) { found = { pageId: pv.page.id, item: it, quad: q }; break; }
  }
  const changed = (found?.item) !== (hoverItem?.item);
  hoverItem = found;
  if (changed) drawOverlay(pv);
}

function sampleColors(pv, quad) {
  // επιστρέφει {bg, fg} δειγματοληπτώντας το καμβά
  try {
    const c = pv.canvas; const g = c.getContext('2d');
    const k = c.width / pv.vp.width;
    const corners = [[0, 0], [quad.w, 0], [0, quad.h], [quad.w, quad.h]].map(([x, y]) => localToUser(quad, x, y)).map(([x, y]) => pv.vp.convertToViewportPoint(x, y));
    const xs = corners.map(p => p[0] * k), ys = corners.map(p => p[1] * k);
    const x0 = Math.max(0, Math.floor(Math.min(...xs)) - 2), y0 = Math.max(0, Math.floor(Math.min(...ys)) - 2);
    const x1 = Math.min(c.width, Math.ceil(Math.max(...xs)) + 2), y1 = Math.min(c.height, Math.ceil(Math.max(...ys)) + 2);
    const w = x1 - x0, h = y1 - y0;
    if (w <= 0 || h <= 0) return null;
    const data = g.getImageData(x0, y0, w, h).data;
    const border = [];
    for (let x = 0; x < w; x++) { border.push(px(data, x, 0, w), px(data, x, h - 1, w)); }
    for (let y = 0; y < h; y++) { border.push(px(data, 0, y, w), px(data, w - 1, y, w)); }
    const med = i => border.map(p => p[i]).sort((a, b) => a - b)[border.length >> 1];
    const bg = [med(0), med(1), med(2)];
    let far = null, fd = -1;
    for (let i = 0; i < data.length; i += 4) {
      const dd = Math.abs(data[i] - bg[0]) + Math.abs(data[i + 1] - bg[1]) + Math.abs(data[i + 2] - bg[2]);
      if (dd > fd) { fd = dd; far = [data[i], data[i + 1], data[i + 2]]; }
    }
    return { bg: rgbToHex(...bg), fg: fd > 60 ? rgbToHex(...far) : '#000000' };
  } catch { return null; }
}
function px(d, x, y, w) { const i = (y * w + x) * 4; return [d[i], d[i + 1], d[i + 2]]; }

async function editExistingText(pv, hi) {
  const it = hi.item;
  const snap = snapshot();
  const rot = rotFromDir(it.dir);
  const { R, D } = DIRS[rot];
  const colors = sampleColors(pv, hi.quad) || { bg: '#ffffff', fg: '#000000' };
  const fname = (it.style?.fontFamily || '') + ' ' + (resolveFontName(pv, it.fontName) || '');
  const bold = /bold|black|heavy|semibold/i.test(fname);
  const italic = /italic|oblique/i.test(fname);
  const font = /mono|courier|consol/i.test(fname) ? 'mono' : /serif|times|roman|georgia|garamond|cambria|book/i.test(fname.replace(/sans-?serif/ig, '')) ? 'serif' : 'sans';
  // κάλυμμα που σβήνει το αρχικό κείμενο
  const q = hi.quad;
  const cover = { ...newAnnBase('whiteout'), x: q.x - 0.8 * R[0] - 0.5 * D[0], y: q.y - 0.8 * R[1] - 0.5 * D[1], w: q.w + 1.6, h: q.h + 1, rot, fill: colors.bg, linked: true };
  const size = Math.round(it.size * 10) / 10;
  const a = { ...newAnnBase('text'), text: it.str, size, color: colors.fg, bold, italic, font, rot };
  const top = TEXT.pad + size * TEXT.asc;
  a.x = it.x - TEXT.pad * R[0] - top * D[0];
  a.y = it.y - TEXT.pad * R[1] - top * D[1];
  fitTextBox(a);
  // στοιχεία για την πραγματική αλλαγή μέσα στο PDF κατά την αποθήκευση (μηχανή PDFium)
  const span = (lx0, lx1, ly0, ly1) => {
    const pts = [[lx0, ly0], [lx1, ly0], [lx0, ly1], [lx1, ly1]].map(([lx, ly]) => [q.x + lx * R[0] + ly * D[0], q.y + lx * R[1] + ly * D[1]]);
    return [Math.min(...pts.map(p => p[0])), Math.min(...pts.map(p => p[1])), Math.max(...pts.map(p => p[0])), Math.max(...pts.map(p => p[1]))];
  };
  cover.nativeFor = a.id;
  cover.native = {
    str: it.str,
    bbox: span(0, q.w, 0, q.h),
    band: span(Math.min(0.3, q.w / 4), Math.max(q.w - 0.3, q.w * 3 / 4), it.size * 0.45, it.size * 0.85),
    style: { size, color: a.color, bold, italic, font, rot, x: a.x, y: a.y },
  };
  pv.page.anns.push(cover, a);
  hoverItem = null;
  setSelection({ pageId: pv.page.id, annId: a.id });
  startEditing(pv, a, true, snap, true, true);
}
function resolveFontName(pv, fontName) {
  try { return proxyOf(pv.page).commonObjs.get(fontName)?.name || ''; } catch { return ''; }
}


// ---------- Όρια σελίδας για νέα στοιχεία ----------
function pageRect(page) {
  const vp = viewportOf(page, 1);
  const a = vp.convertToPdfPoint(0, 0), b = vp.convertToPdfPoint(vp.width, vp.height);
  return { x1: Math.min(a[0], b[0]), y1: Math.min(a[1], b[1]), x2: Math.max(a[0], b[0]), y2: Math.max(a[1], b[1]) };
}
// μετακινεί το στοιχείο ώστε να χωράει μέσα στη σελίδα (όσο γίνεται)
export function clampToPage(page, a, m = 4) {
  const r = pageRect(page), b = annBBox(a);
  const fit = (lo, hi, rlo, rhi) => { let d = 0; if (hi + d > rhi - m) d = rhi - m - hi; if (lo + d < rlo + m) d = rlo + m - lo; return d; };
  const dx = fit(b.x1, b.x2, r.x1, r.x2), dy = fit(b.y1, b.y2, r.y1, r.y2);
  if (!dx && !dy) return;
  if (BOX_TYPES.has(a.type)) { a.x += dx; a.y += dy; } else a.points = a.points.map(p => [p[0] + dx, p[1] + dy]);
}
// αναδίπλωση κειμένου ώστε να χωράει στο πλάτος της σελίδας
function wrapForPage(page, a) {
  const r = pageRect(page), { R } = DIRS[a.rot || 0];
  const maxW = (R[0] !== 0 ? r.x2 - r.x1 : r.y2 - r.y1) * 0.9;
  const mw = t => measureText(t, a.size, a.bold, a.font, a.italic);
  const out = [];
  for (const para of (a.text || '').split('\n')) {
    if (mw(para) <= maxW) { out.push(para); continue; }
    let line = '';
    for (const word of para.split(/(\s+)/)) {
      if (!word) continue;
      if (line && mw(line + word) > maxW && word.trim()) { out.push(line.replace(/\s+$/, '')); line = word.replace(/^\s+/, ''); }
      else line += word;
      // πολύ μεγάλη «λέξη» (π.χ. διεύθυνση web): κόψ' την σε κομμάτια
      while (mw(line) > maxW && line.length > 1) {
        let n = line.length - 1;
        while (n > 1 && mw(line.slice(0, n)) > maxW) n--;
        out.push(line.slice(0, n)); line = line.slice(n);
      }
    }
    out.push(line);
  }
  a.text = out.join('\n');
  fitTextBox(a);
}

// ---------- Πλαίσιο επεξεργασίας κειμένου ----------
export function startEditing(pv, a, isNew, snap, selectAll, hasCover) {
  finishEditing();
  const ta = document.createElement('textarea');
  ta.className = 'text-editor';
  ta.value = a.text || '';
  ta.spellcheck = false;
  editing = { pv, ann: a, ta, snap: snap || snapshot(), isNew, orig: a.text, hasCover };
  positionEditor();
  pv.el.appendChild(ta);
  drawOverlay(pv);
  ta.addEventListener('input', () => { a.text = ta.value; fitTextBox(a); positionEditor(); });
  ta.addEventListener('keydown', e => {
    e.stopPropagation();
    if (e.key === 'Escape' || (e.key === 'Enter' && (e.ctrlKey || e.metaKey))) { e.preventDefault(); finishEditing(); }
  });
  ta.addEventListener('pointerdown', e => e.stopPropagation());
  // η επεξεργασία μένει ανοιχτή όσο ο χρήστης δουλεύει στη γραμμή ιδιοτήτων ή στο μενού γραμματοσειρών
  ta.addEventListener('blur', () => setTimeout(() => {
    const ae = document.activeElement;
    if (editing && editing.ta === ta && ae !== ta && !ae?.closest?.('#dd-menu, #modebar, #props')) finishEditing();
  }, 120));
  const focusIt = () => { ta.focus(); if (selectAll) ta.select(); else ta.setSelectionRange(ta.value.length, ta.value.length); };
  focusIt();
  setTimeout(() => { if (document.activeElement !== ta && editing && editing.ta === ta) focusIt(); }, 0);
  emit('selection');
}
export function isEditingText() { return !!editing; }
export function focusEditor() { if (editing && document.activeElement !== editing.ta) editing.ta.focus(); }
export function refreshEditor() { if (editing) { fitTextBox(editing.ann); positionEditor(); } }

function positionEditor() {
  const { pv, ann: a, ta } = editing;
  const vp = pv.vp;
  const P0 = vp.convertToViewportPoint(a.x, a.y);
  const { R, D } = DIRS[a.rot || 0];
  const PR = vp.convertToViewportPoint(a.x + R[0], a.y + R[1]);
  const PD = vp.convertToViewportPoint(a.x + D[0], a.y + D[1]);
  const r = [PR[0] - P0[0], PR[1] - P0[1]], dd = [PD[0] - P0[0], PD[1] - P0[1]];
  const sc = Math.hypot(...r);
  const off = a.bg ? 3 : 0;
  Object.assign(ta.style, {
    left: P0[0] + 'px', top: P0[1] + 'px',
    transform: `matrix(${r[0] / sc},${r[1] / sc},${dd[0] / sc},${dd[1] / sc},0,0)`,
    width: (a.w + 30) * sc + 'px', height: (a.h + 2) * sc + 'px',
    fontSize: a.size * sc + 'px', lineHeight: a.size * TEXT.lh * sc + 'px',
    padding: `${(TEXT.pad + off + a.size * (TEXT.asc - 0.971)) * sc}px ${(TEXT.pad + off) * sc}px 0`,
    color: a.color, fontWeight: a.bold ? 'bold' : 'normal', fontStyle: a.italic ? 'italic' : 'normal',
    fontFamily: `"${cssFamily(a.font)}"`,
    background: a.bg || 'transparent',
  });
}

export function finishEditing() {
  if (!editing) return;
  const { pv, ann: a, ta, snap, isNew, orig, hasCover } = editing;
  editing = null;
  a.text = ta.value.replace(/\s+$/, '');
  ta.remove();
  if (!a.text) {
    pv.page.anns = pv.page.anns.filter(x => x.id !== a.id);
    if (S.sel && S.sel.annId === a.id) S.sel = null;
    if (isNew && !hasCover) { drawOverlay(pv); emit('selection'); return; }
  }
  fitTextBox(a);
  // άνοιξε γραμμή του PDF αλλά δεν άλλαξε τίποτα: δεν μένει κανένα ίχνος (ούτε «μη αποθηκευμένη αλλαγή»)
  if (isNew && hasCover && a.text === String(orig || '').replace(/\s+$/, '')) {
    const cover = pv.page.anns.find(x => x.nativeFor === a.id);
    const st = cover?.native?.style;
    if (st && ['size', 'color', 'bold', 'italic', 'font'].every(k => (a[k] ?? null) === (st[k] ?? null))) {
      pv.page.anns = pv.page.anns.filter(x => x !== a && x !== cover);
      if (S.sel && S.sel.annId === a.id) S.sel = null;
      drawOverlay(pv); emit('selection');
      return;
    }
  }
  if (isNew && !hasCover) clampToPage(pv.page, a);
  if (isNew || a.text !== orig) { pushHistory(snap); emit('anns-changed'); }
  drawOverlay(pv);
  emit('selection');
}

export function deleteSelected() {
  const list = selectedAnns();
  if (!list.length) return false;
  pushHistory();
  const p = pageById(S.sel.pageId);
  const ids = new Set(list.map(a => a.id));
  // μαζί με τα καλύμματα που ανήκουν σε κείμενο που διαγράφεται δεν σβήνεται τίποτα άλλο
  p.anns = p.anns.filter(x => !ids.has(x.id));
  S.sel = null;
  redrawPage(p.id);
  emit('selection'); emit('anns-changed');
  return true;
}

// Αντιγραφή: εσωτερικά (με όλες τις ιδιότητες) και στο πρόχειρο των Windows (κείμενο / εικόνα)
export function copySelected() {
  const list = selectedAnns();
  if (!list.length) return false;
  S.clipboard = { items: JSON.parse(JSON.stringify(list)), pageId: S.sel.pageId, stamp: Date.now() };
  S.clipboardText = list.filter(a => a.type === 'text' || a.type === 'stamp').map(a => a.text || '').join('\n');
  return true;
}
export function clipboardPayload() {
  if (!S.clipboard) return null;
  return { text: S.clipboardText || '', json: JSON.stringify(S.clipboard), image: S.clipboard.items.length === 1 && S.clipboard.items[0].type === 'image' ? S.clipboard.items[0].src : null };
}
// Επικόλληση στο σημείο του κέρσορα (ή στη μέση της τρέχουσας σελίδας)
export function pasteClipboard(data) {
  const cb = data || S.clipboard;
  if (!cb || !S.pages.length) return false;
  const at = pastePoint();
  const page = at ? pageById(at.pageId) : S.pages[S.current];
  const items = JSON.parse(JSON.stringify(cb.items || [cb]));
  const boxes = items.map(a => annBBox(a));
  const bx = { x1: Math.min(...boxes.map(b => b.x1)), y1: Math.min(...boxes.map(b => b.y1)), x2: Math.max(...boxes.map(b => b.x2)), y2: Math.max(...boxes.map(b => b.y2)) };
  let dx = 12, dy = -12;
  if (at) { dx = at.pt[0] - (bx.x1 + bx.x2) / 2; dy = at.pt[1] - (bx.y1 + bx.y2) / 2; }
  pushHistory();
  const ids = [];
  for (const a of items) {
    a.id = uid('a');
    if (BOX_TYPES.has(a.type)) { a.x += dx; a.y += dy; }
    else a.points = a.points.map(p => [p[0] + dx, p[1] + dy]);
    delete a.nativeFor; delete a.native;
    page.anns.push(a); ids.push(a.id);
  }
  S.sel = { pageId: page.id, annId: ids[ids.length - 1], ids };
  redrawPage(page.id);
  emit('selection'); emit('anns-changed');
  return true;
}
// Νέο στοιχείο από το πρόχειρο των Windows: κείμενο ή εικόνα, στο σημείο του κέρσορα
export function pasteExternal({ text, imgUrl, imgW, imgH, props }) {
  if (!S.pages.length) return false;
  const at = pastePoint();
  if (!at) return false;
  const page = pageById(at.pageId);
  const rot = totalRot(page);
  const { R, D } = DIRS[rot];
  let a;
  if (imgUrl) {
    const k = Math.min(1, 300 / Math.max(imgW, imgH));
    a = { ...newAnnBase('image'), src: imgUrl, w: imgW * k, h: imgH * k, opacity: 1, rot };
  } else {
    a = { ...newAnnBase('text'), text: text.replace(/\r\n?/g, '\n'), size: props.size, color: props.textColor, bold: props.bold, italic: props.italic, font: props.font, rot };
    fitTextBox(a);
    wrapForPage(page, a);
  }
  a.x = at.pt[0] - (a.w / 2) * R[0] - (a.h / 2) * D[0];
  a.y = at.pt[1] - (a.w / 2) * R[1] - (a.h / 2) * D[1];
  clampToPage(page, a);
  pushHistory();
  page.anns.push(a);
  S.sel = { pageId: page.id, annId: a.id };
  redrawPage(page.id);
  emit('selection'); emit('anns-changed');
  return true;
}

// Επισημάνσεις αναζήτησης
export async function runSearch(query) {
  const O = S.searchOpts || {};
  // διάκριση πεζών/κεφαλαίων: μόνο αφαίρεση τόνων όταν δεν ζητείται κι αυτό
  const nz = O.case ? (x => x.normalize('NFC')) : normalizeSearch;
  const q = nz(query.trim()).replace(/\s+/g, ' ');
  const isW = ch => !!ch && /[\p{L}\p{N}_]/u.test(ch);
  let results = [];
  if (q) {
    // Το κείμενο κάθε σελίδας ενώνεται σε ένα, ώστε να βρίσκονται φράσεις που το PDF (ή το OCR)
    // σπάει σε κομμάτια. JOIN: το όριο ανάμεσα σε δύο κομμάτια (μετράει ως κενό ή ως τίποτα).
    const JOIN = '\u0001';
    const esc = c => c.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&');
    const pattern = w => new RegExp([...w].map((c, k, A) => c === ' ' ? '[\\s\\u0001]+' : esc(c) + (k < A.length - 1 && A[k + 1] !== ' ' ? '\\u0001?' : '')).join(''), 'gu');
    const pages = [];
    for (const page of S.pages) {
      const items = await getTextItems(page);
      let text = '';
      const map = [];        // για κάθε χαρακτήρα του text: [στοιχείο, θέση μέσα στο στοιχείο] ή null
      items.forEach((it, idx) => {
        const str = it.str || '', s = nz(str);
        if (!s.length) return;
        if (text && !/\s$/.test(text) && !/^\s/.test(s)) { text += JOIN; map.push(null); }
        for (let k = 0; k < s.length; k++) {
          let ch = s[k];
          if (/\s/.test(ch)) { if (/\s$/.test(text)) continue; ch = ' '; }
          text += ch;
          map.push([idx, s.length === str.length ? k : Math.min(str.length - 1, Math.floor(k * str.length / s.length))]);
        }
      });
      pages.push({ page, items, text, map });
    }
    const find = re => {
      const out = [];
      pages.forEach(({ page, items, text, map }, pi) => {
        re.lastIndex = 0;
        for (let m; (m = re.exec(text));) {
          const a = m.index, b = a + m[0].length;
          if (!m[0].length) { re.lastIndex++; continue; }
          const before = text[a - 1] === JOIN ? text[a - 2] : text[a - 1];
          const after = text[b] === JOIN ? text[b + 1] : text[b];
          if (O.word && (isW(before) || isW(after))) continue;
          const parts = new Map();
          for (let k = a; k < b; k++) {
            const t = map[k]; if (!t) continue;
            const r = parts.get(t[0]);
            if (r) { r[0] = Math.min(r[0], t[1]); r[1] = Math.max(r[1], t[1]); } else parts.set(t[0], [t[1], t[1]]);
          }
          const quads = [...parts].map(([idx, [x0, x1]]) => itemQuad(items[idx], x0, x1 + 1));
          if (quads.length) out.push({ pageId: page.id, quad: quads[0], quads, pi, pos: a });
        }
      });
      return out;
    };
    results = find(pattern(q));
    // η φράση δεν βρέθηκε ολόκληρη: ψάχνει κάθε λέξη χωριστά
    if (!results.length && q.includes(' ')) {
      for (const w of new Set(q.split(' ').filter(w => w.length > 1))) results.push(...find(pattern(w)));
      results.sort((x, y) => x.pi - y.pi || x.pos - y.pos);
    }
  }
  S.search = { query, results, index: results.length ? 0 : -1 };
  redrawAll();
  if (results.length) gotoSearch(0);
  return results.length;
}
export function gotoSearch(i) {
  if (!S.search || !S.search.results.length) return;
  const n = S.search.results.length;
  S.search.index = ((i % n) + n) % n;
  const r = S.search.results[S.search.index];
  const pv = views.get(r.pageId);
  redrawAll();
  if (pv) {
    const [x, y] = pv.vp.convertToViewportPoint(r.quad.x, r.quad.y);
    root.scrollTo({ top: pv.el.offsetTop + y - root.clientHeight / 3, left: Math.max(0, pv.el.offsetLeft + x - root.clientWidth / 2) });
  }
  emit('search');
}
export function clearSearch() { S.search = null; redrawAll(); }
