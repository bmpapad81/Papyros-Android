// Πλαϊνή στήλη: μικρογραφίες σελίδων (με μεταφορά/απόθεση), σελιδοδείκτες, φόρμες.
import { S, emit, on, pushHistory, viewportOf, proxyOf, escapeXml, loadLib, keyOf } from './core.js';
import { scrollToPage, annSvg } from './viewer.js';
import { ico } from './icons.js';
import { renderComments, renderAttachments, renderOutlineEditor } from './extras.js';
import { PDFDocument, PDFTextField, PDFCheckBox, PDFDropdown, PDFRadioGroup, PDFOptionList } from 'pdf-lib';

let thumbsEl, outlineEl, formsEl, commentsEl, attachEl, ioRef, thumbObserver;
const thumbCache = new Map(); // key -> dataURL
const THUMB_W = 132;

export function initSidebar({ thumbs, outline, forms, comments, attachments, io }) {
  thumbsEl = thumbs; outlineEl = outline; formsEl = forms; commentsEl = comments; attachEl = attachments; ioRef = io;
  thumbObserver = new IntersectionObserver(onThumbVisible, { root: thumbsEl, rootMargin: '300px 0px' });
  on(what => {
    if (what === 'pages') renderThumbs();
    if (what === 'anns-changed' || what === 'pages' || what === 'anns') { refreshThumbOverlays(); if (!commentsEl.classList.contains('hidden')) renderComments(commentsEl); }
    if (what === 'side-tab') { if (!commentsEl.classList.contains('hidden')) renderComments(commentsEl); if (!attachEl.classList.contains('hidden')) renderAttachments(attachEl, ioRef); if (!outlineEl.classList.contains('hidden')) renderOutline(); }
    if (what === 'current') markCurrent();
    if (what === 'doc') { renderOutline(); renderForms(); renderAttachments(attachEl, ioRef); }
  });
  thumbsEl.addEventListener('keydown', onThumbKey);
}

function thumbKey(p) { const c = p.crop; return `${S.sources[p.src].key}:${p.idx}${c ? ':' + [c.x1, c.y1, c.x2, c.y2].join(',') : ''}`; }

function renderThumbs() {
  thumbObserver.disconnect();
  thumbsEl.innerHTML = '';
  S.pages.forEach((p, i) => {
    const vp = viewportOf(p, 1);
    const sc = THUMB_W / vp.width;
    const card = document.createElement('div');
    card.className = 'thumb' + (S.selPages.has(p.id) ? ' selected' : '') + (i === S.current ? ' current' : '');
    card.draggable = true;
    card.dataset.index = i;
    card.tabIndex = 0;
    const box = document.createElement('div');
    box.className = 'thumb-box';
    box.style.width = THUMB_W + 'px';
    box.style.height = vp.height * sc + 'px';
    const img = document.createElement('img');
    img.alt = '';
    const rot = viewportOf(p, 1).rotation;
    // η μικρογραφία αποδίδεται χωρίς περιστροφή και περιστρέφεται με CSS
    const base = viewportOf(p, 1, 0);
    const turned = rot % 180 !== 0;
    const iw = turned ? vp.height * sc : THUMB_W, ih = turned ? THUMB_W : vp.height * sc;
    Object.assign(img.style, { width: iw + 'px', height: ih + 'px', transform: `translate(-50%,-50%) rotate(${rot}deg)` });
    const ov = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    ov.setAttribute('class', 'thumb-ov');
    ov.setAttribute('width', THUMB_W); ov.setAttribute('height', vp.height * sc);
    box.append(img, ov);
    const label = document.createElement('div');
    label.className = 'thumb-label';
    label.textContent = i + 1;
    const acts = document.createElement('div');
    acts.className = 't-acts';
    acts.innerHTML = `<button data-q="l" title="Περιστροφή αριστερά">${ico('RotateCcw', 14)}</button><button data-q="r" title="Περιστροφή δεξιά">${ico('RotateCw', 14)}</button><button data-q="d" title="Διαγραφή">${ico('Trash2', 14)}</button>`;
    acts.addEventListener('click', e => {
      const q = e.target.closest('[data-q]')?.dataset.q; if (!q) return;
      e.stopPropagation();
      if (!S.selPages.has(p.id)) { S.selPages = new Set([p.id]); markSelected(); }
      if (q === 'l') rotatePages(-90); else if (q === 'r') rotatePages(90); else emit('delete-pages');
    });
    card.append(box, label, acts);
    card._page = p; card._img = img; card._ov = ov; card._base = base;
    thumbsEl.appendChild(card);
    drawThumbOverlay(card);
    const key = thumbKey(p);
    if (thumbCache.has(key)) img.src = thumbCache.get(key);
    else thumbObserver.observe(card);

    card.addEventListener('click', e => onThumbClick(e, i, p));
    card.addEventListener('dblclick', () => scrollToPage(i));
    card.addEventListener('contextmenu', () => { if (!S.selPages.has(p.id)) { S.selPages = new Set([p.id]); markSelected(); } });
    card.addEventListener('dragstart', e => {
      if (!S.selPages.has(p.id)) { S.selPages = new Set([p.id]); markSelected(); }
      e.dataTransfer.setData('text/papyros-pages', '1');
      e.dataTransfer.effectAllowed = 'move';
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => { card.classList.remove('dragging'); clearDropMarks(); });
    card.addEventListener('dragover', e => {
      if (!e.dataTransfer.types.includes('text/papyros-pages')) return;
      e.preventDefault();
      const r = card.getBoundingClientRect();
      clearDropMarks();
      card.classList.add(e.clientY < r.top + r.height / 2 ? 'drop-before' : 'drop-after');
    });
    card.addEventListener('drop', e => {
      if (!e.dataTransfer.types.includes('text/papyros-pages')) return;
      e.preventDefault(); e.stopPropagation();
      const r = card.getBoundingClientRect();
      const before = e.clientY < r.top + r.height / 2;
      clearDropMarks();
      movePagesTo(before ? i : i + 1);
    });
  });
}

function clearDropMarks() { thumbsEl.querySelectorAll('.drop-before,.drop-after').forEach(el => el.classList.remove('drop-before', 'drop-after')); }

function onThumbClick(e, i, p) {
  if (e.shiftKey && S.lastThumb != null) {
    const [a, b] = [Math.min(S.lastThumb, i), Math.max(S.lastThumb, i)];
    S.selPages = new Set(S.pages.slice(a, b + 1).map(x => x.id));
  } else if (e.ctrlKey || e.metaKey) {
    S.selPages.has(p.id) ? S.selPages.delete(p.id) : S.selPages.add(p.id);
    S.lastThumb = i;
  } else {
    S.selPages = new Set([p.id]);
    S.lastThumb = i;
    scrollToPage(i);
  }
  markSelected();
}

function onThumbKey(e) {
  if (e.key === 'Delete') { emit('delete-pages'); e.preventDefault(); }
  if ((e.ctrlKey || e.metaKey) && keyOf(e) === 'a') {
    S.selPages = new Set(S.pages.map(p => p.id)); markSelected(); e.preventDefault();
  }
}

export function markSelected() {
  for (const c of thumbsEl.children) c.classList.toggle('selected', S.selPages.has(c._page.id));
  emit('page-selection');
}
function markCurrent() {
  for (const c of thumbsEl.children) {
    const cur = +c.dataset.index === S.current;
    c.classList.toggle('current', cur);
    if (cur) {
      const r = c.getBoundingClientRect(), pr = thumbsEl.getBoundingClientRect();
      if (r.top < pr.top || r.bottom > pr.bottom) c.scrollIntoView({ block: 'nearest' });
    }
  }
}

function drawThumbOverlay(card) {
  const p = card._page;
  const vp = viewportOf(p, THUMB_W / viewportOf(p, 1).width);
  card._ov.innerHTML = p.anns.length ? `<g transform="matrix(${vp.transform.join(',')})">${p.anns.map(a => annSvg(a)).join('')}</g>` : '';
}
function refreshThumbOverlays() { for (const c of thumbsEl.children) drawThumbOverlay(c); }

let thumbQueue = Promise.resolve();
function onThumbVisible(entries) {
  for (const en of entries) {
    if (!en.isIntersecting) continue;
    const card = en.target;
    thumbObserver.unobserve(card);
    thumbQueue = thumbQueue.then(() => renderThumb(card)).catch(() => { });
  }
}
async function renderThumb(card) {
  const p = card._page;
  const key = thumbKey(p);
  if (thumbCache.has(key)) { card._img.src = thumbCache.get(key); return; }
  const base = card._base;
  const scale = (THUMB_W * 2) / (viewportOf(p, 1).rotation % 180 ? base.height : base.width);
  const vp = viewportOf(p, scale, 0);
  const c = document.createElement('canvas');
  c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  await proxyOf(p).render({ canvasContext: g, viewport: vp }).promise;
  const url = c.toDataURL('image/jpeg', 0.8);
  thumbCache.set(key, url);
  card._img.src = url;
}

// ---------- Ενέργειες σελίδων ----------
export function selectedPageIds() {
  if (S.selPages.size) return S.pages.filter(p => S.selPages.has(p.id)).map(p => p.id);
  const p = S.pages[S.current];
  return p ? [p.id] : [];
}

function movePagesTo(target) {
  const ids = new Set(selectedPageIds());
  const moving = S.pages.filter(p => ids.has(p.id));
  const before = S.pages.slice(0, target).filter(p => !ids.has(p.id));
  const after = S.pages.slice(target).filter(p => !ids.has(p.id));
  const next = [...before, ...moving, ...after];
  if (next.every((p, i) => p === S.pages[i])) return;
  pushHistory();
  S.pages = next;
  emit('pages');
}

export function rotatePages(delta) {
  const ids = new Set(selectedPageIds());
  if (!ids.size) return;
  pushHistory();
  for (const p of S.pages) if (ids.has(p.id)) p.rot = ((p.rot + delta) % 360 + 360) % 360;
  emit('pages');
}

export function deletePages() {
  const ids = new Set(selectedPageIds());
  if (!ids.size) return false;
  if (ids.size >= S.pages.length) return 'all';
  pushHistory();
  S.pages = S.pages.filter(p => !ids.has(p.id));
  S.selPages.clear();
  S.current = Math.min(S.current, S.pages.length - 1);
  emit('pages');
  return true;
}

export function duplicatePages(uidFn) {
  const ids = new Set(selectedPageIds());
  if (!ids.size) return;
  pushHistory();
  const out = [];
  for (const p of S.pages) {
    out.push(p);
    if (ids.has(p.id)) {
      const c = JSON.parse(JSON.stringify(p));
      c.id = uidFn('p');
      c.anns.forEach(a => (a.id = uidFn('a')));
      out.push(c);
    }
  }
  S.pages = out;
  emit('pages');
}

export function moveSelected(dir) {
  const ids = selectedPageIds();
  if (!ids.length) return;
  const first = S.pages.findIndex(p => p.id === ids[0]);
  const last = S.pages.findIndex(p => p.id === ids[ids.length - 1]);
  if (dir < 0 && first > 0) movePagesTo(first - 1);
  if (dir > 0 && last < S.pages.length - 1) movePagesTo(last + 2);
}

// ---------- Σελιδοδείκτες ----------
async function renderOutline() {
  if (!S.sources.length) { outlineEl.innerHTML = ''; return; }
  await renderOutlineEditor(outlineEl);
}

// ---------- Φόρμες ----------
async function renderForms() {
  formsEl.innerHTML = '';
  const src = S.sources[0];
  if (!src) return;
  if (!src.libOk) { formsEl.innerHTML = '<div class="empty-note">Οι φόρμες δεν είναι διαθέσιμες σε κλειδωμένο αρχείο.</div>'; return; }
  let fields = [];
  try {
    const d = await loadLib(src);
    fields = d.getForm().getFields();
  } catch { }
  if (!fields.length) { formsEl.innerHTML = '<div class="empty-note">Το έγγραφο δεν έχει πεδία φόρμας.</div>'; emit('forms', 0); return; }
  emit('forms', fields.length);
  const note = document.createElement('div');
  note.className = 'empty-note';
  note.textContent = 'Οι τιμές γράφονται στο αρχείο κατά την αποθήκευση.';
  formsEl.appendChild(note);
  for (const f of fields) {
    const name = f.getName();
    const row = document.createElement('label');
    row.className = 'form-row';
    const cap = document.createElement('span');
    cap.textContent = name.split('.').pop();
    cap.title = name;
    let input;
    const cur = S.formValues[name];
    if (f instanceof PDFTextField) {
      input = document.createElement(f.isMultiline() ? 'textarea' : 'input');
      input.value = cur ?? (f.getText() || '');
      input.addEventListener('change', () => setFormValue(name, input.value));
    } else if (f instanceof PDFCheckBox) {
      input = document.createElement('input'); input.type = 'checkbox';
      input.checked = cur ?? f.isChecked();
      input.addEventListener('change', () => setFormValue(name, input.checked));
      row.classList.add('check');
    } else if (f instanceof PDFDropdown || f instanceof PDFOptionList || f instanceof PDFRadioGroup) {
      input = document.createElement('select');
      const opts = f.getOptions();
      const sel = cur ?? (f instanceof PDFRadioGroup ? f.getSelected() : f.getSelected()?.[0]);
      input.innerHTML = '<option value=""></option>' + opts.map(o => `<option ${o === sel ? 'selected' : ''}>${escapeXml(o)}</option>`).join('');
      input.addEventListener('change', () => setFormValue(name, input.value));
    } else continue;
    if (f.isReadOnly?.()) input.disabled = true;
    row.append(cap, input);
    formsEl.appendChild(row);
  }
}
function setFormValue(name, v) {
  pushHistory();
  S.formValues[name] = v;
}
