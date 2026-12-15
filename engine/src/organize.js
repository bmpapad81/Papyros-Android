// Οργάνωση σελίδων σε μεγάλη οθόνη: ταξινόμηση με σύρσιμο, επιλογή με ορθογώνιο, περιστροφή,
// διαγραφή, αποκοπή/αντιγραφή/επικόλληση, κενή σελίδα, εισαγωγή από αρχείο, εξαγωγή. Εφαρμογή ή Άκυρο.
import { S, emit, uid, pushHistory, viewportOf, totalRot, proxyOf, keyOf as evKey } from './core.js';
import { ico } from './icons.js';
import { tr } from './i18n.js';
import { toast } from './dialogs.js';

const cache = new Map();
let st = null; // { work: [{p, rot}], sel: Set(idx-key), clip: [], el, ctx }

const keyOf = it => it.k;
function thumbKey(it) { const p = it.p, c = p.crop; return `${S.sources[p.src].key}:${p.idx}:${(totalRot(p) + it.rot) % 360}:${c ? [c.x1, c.y1, c.x2, c.y2].join(',') : ''}`; }

async function renderThumb(it, img) {
  const key = thumbKey(it);
  if (cache.has(key)) { img.src = cache.get(key); return; }
  const p = it.p;
  const rot = (totalRot(p) + it.rot) % 360;
  const base = viewportOf(p, 1, rot);
  const vp = viewportOf(p, 300 / Math.max(base.width, base.height), rot);
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  try {
    await proxyOf(p).render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
    const url = c.toDataURL('image/jpeg', 0.8);
    cache.set(key, url);
    img.src = url;
  } catch { }
}

export function openOrganizer(ctx) {
  if (!S.pages.length || st) return;
  st = { work: S.pages.map(p => ({ p, rot: 0, k: uid('o') })), sel: new Set(), clip: [], ctx, last: null, insertAt: null };
  const el = document.createElement('div');
  el.className = 'organizer';
  el.innerHTML = `<div class="org-bar">
      <span class="mtitle">${tr('Οργάνωση σελίδων')}</span>
      ${btn('rotl', 'RotateCcw', 'Αριστερά')}${btn('rotr', 'RotateCw', 'Δεξιά')}${btn('del', 'Trash2', 'Διαγραφή')}<span class="sep"></span>
      ${btn('cut', 'Scissors', 'Αποκοπή')}${btn('copy', 'Copy', 'Αντιγραφή')}${btn('paste', 'Files', 'Επικόλληση')}<span class="sep"></span>
      ${btn('blank', 'FilePlus2', 'Κενή')}${btn('file', 'Combine', 'Από αρχείο')}${btn('export', 'FileOutput', 'Εξαγωγή')}
      <span class="grow"></span><span class="org-count muted"></span>
      <button class="tb" data-a="cancel">${tr('Άκυρο')}</button><button class="tb primary" data-a="apply">${tr('Εφαρμογή')}</button></div>
    <div class="org-hint">${tr('Σύρε σελίδες για αλλαγή σειράς · σύρε στο κενό για επιλογή με ορθογώνιο · Ctrl/Shift για πολλές · κλικ ανάμεσα σε σελίδες για εισαγωγή')}</div>
    <div class="org-grid" tabindex="0"></div>`;
  document.getElementById('app').appendChild(el);
  st.el = el;
  el.querySelector('.org-bar').addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; if (a) act(a); });
  const grid = el.querySelector('.org-grid');
  grid.addEventListener('keydown', onKey);
  wireMarquee(grid);
  draw();
  grid.focus();
}
const btn = (a, icon, label) => `<button class="tb" data-a="${a}" title="${tr(label)}">${ico(icon, 18)}<span class="lbl">${tr(label)}</span></button>`;

function draw() {
  const grid = st.el.querySelector('.org-grid');
  grid.innerHTML = '';
  st.work.forEach((it, i) => {
    grid.appendChild(gapEl(i));
    const card = document.createElement('div');
    card.className = 'org-card' + (st.sel.has(it.k) ? ' sel' : '');
    card.draggable = true;
    card.dataset.k = it.k;
    const box = document.createElement('div'); box.className = 'org-img';
    const img = document.createElement('img'); img.alt = ''; box.appendChild(img);
    const acts = document.createElement('div'); acts.className = 'org-acts';
    acts.innerHTML = `<button data-q="rotr" title="${tr('Περιστροφή')}">${ico('RotateCw', 15)}</button><button data-q="del" title="${tr('Διαγραφή')}">${ico('Trash2', 15)}</button>`;
    box.appendChild(acts);
    const lab = document.createElement('div'); lab.className = 'org-num'; lab.textContent = i + 1;
    card.append(box, lab);
    grid.appendChild(card);
    renderThumb(it, img);
    card.addEventListener('click', e => {
      const q = e.target.closest('[data-q]')?.dataset.q;
      if (q) { st.sel = new Set([it.k]); act(q === 'rotr' ? 'rotr' : 'del'); return; }
      pick(i, e);
    });
    card.addEventListener('dragstart', e => {
      if (!st.sel.has(it.k)) { st.sel = new Set([it.k]); mark(); }
      e.dataTransfer.setData('text/papyros-org', '1'); e.dataTransfer.effectAllowed = 'move';
      card.classList.add('dragging');
    });
    card.addEventListener('dragend', () => card.classList.remove('dragging'));
    card.addEventListener('dragover', e => {
      if (!e.dataTransfer.types.includes('text/papyros-org')) return;
      e.preventDefault();
      const r = card.getBoundingClientRect();
      clearDrop();
      card.classList.add(e.clientX < r.left + r.width / 2 ? 'drop-l' : 'drop-r');
    });
    card.addEventListener('drop', e => {
      e.preventDefault();
      const r = card.getBoundingClientRect();
      clearDrop();
      moveTo(e.clientX < r.left + r.width / 2 ? i : i + 1);
    });
  });
  grid.appendChild(gapEl(st.work.length));
  st.el.querySelector('.org-count').textContent = `${st.work.length} ${tr('σελίδες')}${st.sel.size ? ` · ${st.sel.size} ${tr('επιλεγμένες')}` : ''}`;
}
function gapEl(i) {
  const g = document.createElement('div');
  g.className = 'org-gap';
  g.title = tr('Εισαγωγή εδώ');
  g.innerHTML = '<span>+</span>';
  g.addEventListener('click', e => { e.stopPropagation(); gapMenu(i, g); });
  g.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('text/papyros-org')) { e.preventDefault(); clearDrop(); g.classList.add('on'); } });
  g.addEventListener('drop', e => { e.preventDefault(); clearDrop(); moveTo(i); });
  return g;
}
function gapMenu(i, anchor) {
  document.getElementById('org-menu')?.remove();
  const m = document.createElement('div');
  m.className = 'dd-menu'; m.id = 'org-menu';
  const items = [['blank', 'FilePlus2', 'Κενή σελίδα'], ['file', 'Combine', 'Σελίδες από αρχείο…'], ...(st.clip.length ? [['paste', 'Files', `Επικόλληση (${st.clip.length})`]] : [])];
  m.innerHTML = items.map(([a, ic, l]) => `<button data-a="${a}">${ico(ic, 18)}<span>${tr(l)}</span></button>`).join('');
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.min(r.left, innerWidth - 240) + 'px'; m.style.top = r.top + 30 + 'px';
  m.addEventListener('click', e => { const a = e.target.closest('[data-a]')?.dataset.a; m.remove(); if (a) { st.insertAt = i; act(a); } });
  setTimeout(() => document.addEventListener('click', () => m.remove(), { once: true }), 0);
}
function clearDrop() { st.el.querySelectorAll('.drop-l,.drop-r,.org-gap.on').forEach(x => x.classList.remove('drop-l', 'drop-r', 'on')); }
function mark() {
  st.el.querySelectorAll('.org-card').forEach(c => c.classList.toggle('sel', st.sel.has(c.dataset.k)));
  st.el.querySelector('.org-count').textContent = `${st.work.length} ${tr('σελίδες')}${st.sel.size ? ` · ${st.sel.size} ${tr('επιλεγμένες')}` : ''}`;
}
function pick(i, e) {
  const it = st.work[i];
  if (e.shiftKey && st.last != null) {
    const [a, b] = [Math.min(st.last, i), Math.max(st.last, i)];
    if (!(e.ctrlKey || e.metaKey)) st.sel.clear();
    for (let k = a; k <= b; k++) st.sel.add(st.work[k].k);
  } else if (e.ctrlKey || e.metaKey) { st.sel.has(it.k) ? st.sel.delete(it.k) : st.sel.add(it.k); st.last = i; }
  else { st.sel = new Set([it.k]); st.last = i; }
  mark();
}
function wireMarquee(grid) {
  let m = null;
  grid.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('.org-card') || e.target.closest('.org-gap')) return;
    const r = grid.getBoundingClientRect();
    m = { x: e.clientX, y: e.clientY, add: e.ctrlKey || e.metaKey || e.shiftKey, base: new Set(st.sel), box: null, r };
    grid.setPointerCapture(e.pointerId);
  });
  grid.addEventListener('pointermove', e => {
    if (!m) return;
    if (!m.box && Math.hypot(e.clientX - m.x, e.clientY - m.y) < 4) return;
    if (!m.box) { m.box = document.createElement('div'); m.box.className = 'org-marquee'; st.el.appendChild(m.box); }
    const x1 = Math.min(m.x, e.clientX), y1 = Math.min(m.y, e.clientY), x2 = Math.max(m.x, e.clientX), y2 = Math.max(m.y, e.clientY);
    Object.assign(m.box.style, { left: x1 + 'px', top: y1 + 'px', width: x2 - x1 + 'px', height: y2 - y1 + 'px' });
    st.sel = new Set(m.add ? m.base : []);
    grid.querySelectorAll('.org-card').forEach(c => { const b = c.getBoundingClientRect(); if (!(b.right < x1 || b.left > x2 || b.bottom < y1 || b.top > y2)) st.sel.add(c.dataset.k); });
    mark();
    // αυτόματη κύλιση στα άκρα
    if (e.clientY > m.r.bottom - 30) grid.scrollTop += 14; else if (e.clientY < m.r.top + 30) grid.scrollTop -= 14;
  });
  const end = () => { if (!m) return; if (!m.box && !m.add) { st.sel.clear(); mark(); } m.box?.remove(); m = null; };
  grid.addEventListener('pointerup', end);
  grid.addEventListener('pointercancel', end);
}
function selIdx() { return st.work.map((it, i) => st.sel.has(it.k) ? i : -1).filter(i => i >= 0); }
function moveTo(at) {
  const idx = selIdx(); if (!idx.length) return;
  const moving = idx.map(i => st.work[i]);
  const before = idx.filter(i => i < at).length;
  st.work = st.work.filter(it => !st.sel.has(it.k));
  st.work.splice(at - before, 0, ...moving);
  draw();
}
const clone = it => ({ p: { ...it.p, id: uid('p'), anns: JSON.parse(JSON.stringify(it.p.anns)) }, rot: it.rot, k: uid('o') });
async function addPages(pages) {
  const at = st.insertAt ?? (selIdx().length ? Math.max(...selIdx()) + 1 : st.work.length);
  st.insertAt = null;
  const items = pages.map(p => ({ p, rot: 0, k: uid('o') }));
  st.work.splice(at, 0, ...items);
  st.sel = new Set(items.map(i => i.k));
  draw();
}
async function act(a) {
  const idx = selIdx();
  const need = () => { if (!idx.length) { toast('Επίλεξε πρώτα σελίδες', 'info'); return false; } return true; };
  switch (a) {
    case 'rotl': case 'rotr': if (!need()) return; for (const i of idx) st.work[i].rot = (st.work[i].rot + (a === 'rotr' ? 90 : 270)) % 360; draw(); break;
    case 'del':
      if (!need()) return;
      if (idx.length >= st.work.length) { toast('Δεν γίνεται να διαγραφούν όλες οι σελίδες', 'warn'); return; }
      st.work = st.work.filter(it => !st.sel.has(it.k)); st.sel.clear(); draw(); break;
    case 'copy': if (!need()) return; st.clip = idx.map(i => st.work[i]); toast(`Αντιγράφηκαν ${idx.length} σελίδες`); break;
    case 'cut':
      if (!need()) return;
      if (idx.length >= st.work.length) { toast('Δεν γίνεται αποκοπή όλων των σελίδων', 'warn'); return; }
      st.clip = idx.map(i => st.work[i]); st.work = st.work.filter(it => !st.sel.has(it.k)); st.sel.clear(); draw(); toast(`Αποκόπηκαν ${st.clip.length} σελίδες`); break;
    case 'paste': {
      if (!st.clip.length) { toast('Δεν υπάρχουν αντιγραμμένες σελίδες', 'info'); return; }
      const at = st.insertAt ?? (idx.length ? Math.max(...idx) + 1 : st.work.length);
      st.insertAt = null;
      const items = st.clip.map(clone);
      st.work.splice(at, 0, ...items);
      st.sel = new Set(items.map(i => i.k)); draw(); break;
    }
    case 'blank': await addPages(await st.ctx.blankPages(st.work[Math.max(0, (idx[0] ?? 0))].p)); break;
    case 'file': { const pages = await st.ctx.pagesFromFiles(); if (pages?.length) await addPages(pages); break; }
    case 'export': {
      if (!need()) return;
      const pages = idx.map(i => commitPage(st.work[i], true));
      await st.ctx.exportPages(pages);
      break;
    }
    case 'cancel': close(); break;
    case 'apply': apply(); break;
  }
}
function commitPage(it, copy) {
  const p = copy ? { ...it.p, anns: JSON.parse(JSON.stringify(it.p.anns)) } : it.p;
  if (it.rot) p.rot = ((p.rot || 0) + it.rot) % 360;
  return p;
}
function apply() {
  const used = new Set();
  const pages = st.work.map(it => {
    // η ίδια σελίδα δύο φορές (επικόλληση αντιγραφής) → ξεχωριστό αντίγραφο
    const dup = used.has(it.p.id);
    used.add(it.p.id);
    const p = dup ? { ...it.p, id: uid('p'), anns: JSON.parse(JSON.stringify(it.p.anns)) } : { ...it.p };
    if (it.rot) p.rot = ((p.rot || 0) + it.rot) % 360;
    return p;
  });
  const changed = pages.length !== S.pages.length || pages.some((p, i) => p.id !== S.pages[i].id || p.rot !== S.pages[i].rot);
  if (changed) {
    pushHistory();
    S.pages = pages;
    S.selPages = new Set();
    S.current = Math.min(S.current, pages.length - 1);
    S.keepScroll = true;
    emit('pages');
    toast('Οι αλλαγές στις σελίδες εφαρμόστηκαν', 'ok');
  }
  close();
}
function close() { st?.el.remove(); document.getElementById('org-menu')?.remove(); st = null; }
export function organizerOpen() { return !!st; }

function onKey(e) {
  const k = evKey(e), mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); return; }
  if (e.key === 'Enter') { e.preventDefault(); apply(); return; }
  if (e.key === 'Delete') { e.preventDefault(); act('del'); return; }
  if (mod && k === 'a') { e.preventDefault(); st.sel = new Set(st.work.map(it => it.k)); mark(); return; }
  if (mod && k === 'c') { e.preventDefault(); act('copy'); return; }
  if (mod && k === 'x') { e.preventDefault(); act('cut'); return; }
  if (mod && k === 'v') { e.preventDefault(); act('paste'); return; }
}
