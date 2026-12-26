// Papyros για Android: κέλυφος για κινητό και tablet πάνω στην ίδια «μηχανή» με τα Windows.
// Φορτώνεται μόνο στο χτίσιμο για Android (βλ. app.js, __ANDROID__).
import { IO, kv, native, shareFiles, printPdf, keepAwake, onBackButton, moveToBack, Win, dynamicColors, readInbox } from './platform.js';
import { toast, modal, busy, signatureDialog } from './dialogs.js';
import { escapeXml, fmtBytes, proxyOf } from './core.js';
import { SystemBars, SystemBarsStyle } from '@capacitor/core';
import { startScan } from './mobile-scan.js';
import { setTouchGesture } from './viewer.js';
import { initUpdates, updatesScreen, currentVersion } from './mobile-update.js';
window.__mVersion = currentVersion();
import { initFlows, startFlow, startTask, onDocShownFlow, onDocClosedFlow, renderBar as renderFlowBar, sendScreen, allTasks, subOf, taskEditor, deleteTask } from './mobile-flow.js';

let A;                           // λειτουργίες της εφαρμογής (app.js)
const $ = s => document.querySelector(s);
const h = (html) => { const t = document.createElement('template'); t.innerHTML = html.trim(); return t.content.firstElementChild; };

// μικρά εικονίδια που δεν υπάρχουν στο σετ της εφαρμογής
const SV = {
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
  more: '<path d="M12 5h.01M12 12h.01M12 19h.01" stroke-width="3"/>',
  back: '<path d="M15 18l-6-6 6-6"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  pin: '<path d="M9 3h6l-1 6 4 4H6l4-4z"/><path d="M12 13v8"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
  pages: '<rect x="8" y="3" width="12" height="15" rx="2"/><path d="M4 7v12a2 2 0 0 0 2 2h10"/>',
  comment: '<path d="M4 5h16v11H9l-5 4z"/>',
  sign: '<path d="M3 16c3-6 5-9 6-9s-1 8 1 8 3-5 4-5 1 4 3 4h4"/><path d="M3 20h18"/>',
  edit: '<path d="M4 20h4L19 9l-4-4L4 16z"/>',
  grid: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><rect x="14" y="14" width="6" height="6" rx="1"/>',
  folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
  scan: '<path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3"/><circle cx="12" cy="12" r="3"/>',
  settings: '<path d="M19.26 9.75 L21.80 10.01 L21.80 13.99 L19.26 14.25 L18.72 15.55 L20.33 17.53 L17.53 20.33 L15.55 18.72 L14.25 19.26 L13.99 21.80 L10.01 21.80 L9.75 19.26 L8.45 18.72 L6.47 20.33 L3.67 17.53 L5.28 15.55 L4.74 14.25 L2.20 13.99 L2.20 10.01 L4.74 9.75 L5.28 8.45 L3.67 6.47 L6.47 3.67 L8.45 5.28 L9.75 4.74 L10.01 2.20 L13.99 2.20 L14.25 4.74 L15.55 5.28 L17.53 3.67 L20.33 6.47 L18.72 8.45Z" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.2"/>',
  search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  undo: '<path d="M9 14L4 9l5-5"/><path d="M4 9h11a5 5 0 0 1 0 10h-3"/>',
  redo: '<path d="M15 14l5-5-5-5"/><path d="M20 9H9a5 5 0 0 0 0 10h3"/>',
  printer: '<path d="M6 9V3h12v6"/><rect x="3" y="9" width="18" height="8" rx="2"/><path d="M6 14h12v7H6z"/>',
  speaker: '<path d="M4 9h4l5-4v14l-5-4H4z"/><path d="M16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11"/>',
  form: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h3M13 12h3M8 16h8"/>',
  bookmark: '<path d="M6 3h12v18l-6-4-6 4z"/>',
  file: '<path d="M6 3h8l4 4v14H6z"/><path d="M14 3v4h4"/>',
  copy: '<rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  image: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/>',
  combine: '<rect x="3" y="3" width="10" height="13" rx="1"/><rect x="11" y="8" width="10" height="13" rx="1"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>',
  star: '<path d="M12 3l2.7 5.6 6.1.9-4.4 4.3 1 6.1L12 17l-5.4 2.9 1-6.1L3.2 9.5l6.1-.9z" fill="currentColor"/>',
  goto: '<path d="M4 12h12M12 6l6 6-6 6"/><path d="M20 4v16"/>',
  camera: '<path d="M4 8h3l2-3h6l2 3h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M5 19h14"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 4v5h-5"/>',
  shield: '<path d="M12 3l8 3v6c0 4.5-3.4 8-8 9-4.6-1-8-4.5-8-9V6z"/><path d="M8.5 12l2.5 2.5 4.5-5"/>',
  rotate: '<path d="M20 12a8 8 0 1 1-3-6.2"/><path d="M20 4v5h-5"/>',
  left: '<path d="M15 18l-6-6 6-6"/>',
  right: '<path d="M9 6l6 6-6 6"/>',
  mail: '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M3 7l9 6 9-6"/>',
  word: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/><path d="M8.5 11l1.2 5 1.3-3.5 1.3 3.5 1.2-5"/>',
  compress: '<path d="M14 3H6v18h12V7z"/><path d="M14 3v4h4"/><path d="M12 9v2M12 13v2M10 17h4"/>',
  home: '<path d="M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  play: '<path d="M7 4.5l12 7.5-12 7.5z" fill="currentColor" stroke-width="1.4"/>',
  lock: '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>',
  text: '<path d="M5 6h14M12 6v13M9 19h6"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  tools: '<path d="M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.5 2.5-2.5-.5-.5-2.5z"/>',
};
const sv = (n, s = 22) => `<svg class="sv" width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SV[n]}</svg>`;

// ---------- Ρυθμίσεις του κινητού ----------
const pref = {
  get theme() { return kv.get('theme') || 'system'; },
  get black() { return kv.get('mBlack') === '1'; },
  get accent() { return kv.get('mAccent') || 'teal'; },
  get page() { return kv.get('reading') || ''; },
  get scroll() { return kv.get('mScroll') || 'scroll'; },
  get awake() { return kv.get('mAwake') !== '0'; },
  get resume() { return kv.get('mResume') !== '0'; },
};
const ACCENTS = [
  ['teal', 'Πράσινο Papyros', '#13786B', '#3CC4B2'], ['blue', 'Μπλε', '#1d5fc4', '#7aa7ff'], ['purple', 'Μωβ', '#6d3fc0', '#b39cff'],
  ['orange', 'Πορτοκαλί', '#c2540a', '#fb923c'], ['red', 'Κόκκινο', '#b42335', '#f87171'],
];
// «Αυτόματο»: το χρώμα έρχεται από την ταπετσαρία (Android 12+). Κρατιέται για γρήγορη εκκίνηση.
const dynAccent = () => kv.getJSON('mDyn', null);
async function refreshDynamic() {
  const c = await dynamicColors();
  const old = JSON.stringify(dynAccent());
  kv.setJSON('mDyn', c);
  if (pref.accent === 'auto' && JSON.stringify(c) !== old) applyLookPrefs();
}
function applyLookPrefs() {
  const html = document.documentElement;
  html.dataset.black = pref.black ? '1' : '';
  const dyn = dynAccent();
  const a = pref.accent === 'auto' && dyn ? ['auto', '', dyn.light, dyn.dark] : (ACCENTS.find(x => x[0] === pref.accent) || ACCENTS[0]);
  html.style.setProperty('--m-accent-l', a[2]);
  html.style.setProperty('--m-accent-d', a[3]);
  html.dataset.maccent = a[0];
  statusBar();
}
function statusBar() {
  if (!native) return;
  const dark = document.documentElement.dataset.theme === 'dark';
  try { SystemBars.setStyle({ style: dark ? SystemBarsStyle.Dark : SystemBarsStyle.Light }); } catch { }
}
function setTheme(t) {
  kv.set('theme', t);
  A.applyTheme(t);
  applyLookPrefs();
}

// ---------- Επιστροφή (κουμπί «Πίσω» του κινητού) ----------
const backStack = [];   // συναρτήσεις που κλείνουν ό,τι είναι ανοιχτό (φύλλα, οθόνες)
function pushBack(fn) { backStack.push(fn); return () => { const i = backStack.lastIndexOf(fn); if (i >= 0) backStack.splice(i, 1); }; }
async function onBack() {
  // ανοιχτά παράθυρα της εφαρμογής (κωδικός, διάλογοι): «Πίσω» = Άκυρο / κλείσιμο
  if (document.querySelector('.modal-back')) {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    return;
  }
  if (document.getElementById('dd-menu')) { document.body.click(); return; }
  if (document.querySelector('.busy')) return;
  if (backStack.length) { backStack.pop()(); return; }
  if (A.S.tool === 'textsel') { endTextSel(); return; }
  if (!$('#searchbar').classList.contains('hidden')) { $('#search-close').click(); return; }
  if (document.body.classList.contains('m-mode')) { A.setTool('select'); return; }
  if (document.body.classList.contains('m-doc')) { await closeDocument(); return; }
  moveToBack();
}
async function closeDocument() {
  await A.closeDoc();
}

// ---------- Φύλλα (από κάτω) ----------
function sheet({ title, body, cls = '', onOpen }) {
  const back = h(`<div class="m-sheet-back"></div>`);
  const el = h(`<section class="m-sheet ${cls}" role="dialog" aria-label="${escapeXml(title)}">
    <div class="m-handle"></div>
    <div class="m-sheet-head"><h2>${escapeXml(title)}</h2><button class="m-ib" data-x aria-label="Κλείσιμο">${sv('close')}</button></div>
    <div class="m-sheet-body">${body}</div></section>`);
  back.appendChild(el);
  document.body.appendChild(back);
  let unback = null;
  const close = () => { unback?.(); back.classList.add('out'); setTimeout(() => back.remove(), 160); };
  unback = pushBack(() => close());
  back.addEventListener('click', e => { if (e.target === back) close(); });
  el.querySelector('[data-x]').addEventListener('click', close);
  // σύρσιμο προς τα κάτω για κλείσιμο
  let y0 = null;
  el.querySelector('.m-handle').addEventListener('pointerdown', e => { y0 = e.clientY; });
  window.addEventListener('pointerup', e => { if (y0 != null && e.clientY - y0 > 60) close(); y0 = null; }, { once: false });
  onOpen?.(el, close);
  return close;
}
function actionSheet(title, items) {
  return new Promise(res => {
    let done = false;
    const close = sheet({
      title, cls: 'm-actions',
      body: `<div class="m-alist">${items.map((it, i) => it ? `<button class="m-arow ${it.danger ? 'danger' : ''}" data-i="${i}">${it.icon ? sv(it.icon) : ''}<span>${escapeXml(it.label)}</span></button>` : '<hr>').join('')}</div>`,
      onOpen: (el, cl) => el.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', () => { done = true; cl(); res(items[+b.dataset.i]); })),
    });
    void close;
    const iv = setInterval(() => { if (!document.querySelector('.m-actions')) { clearInterval(iv); if (!done) res(null); } }, 250);
  });
}

// ---------- Αρχική ----------
function pins() { return kv.getJSON('mPins', []); }
function setPins(p) { kv.setJSON('mPins', p); }
const hhmm = d => d.toLocaleTimeString('el-GR', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
function relTime(t) {
  if (!t) return '';
  const d = new Date(t), now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'Σήμερα, ' + hhmm(d);
  if (d.toDateString() === y.toDateString()) return 'Χθες, ' + hhmm(d);
  return d.toLocaleDateString('el-GR', { day: 'numeric', month: 'short' }) + ', ' + hhmm(d);
}
function ago(t) {
  const m = Math.round((Date.now() - t) / 60000);
  if (m < 1) return 'μόλις τώρα';
  if (m < 60) return `πριν από ${m} ${m === 1 ? 'λεπτό' : 'λεπτά'}`;
  const h = Math.round(m / 60);
  if (h < 24) return `πριν από ${h} ${h === 1 ? 'ώρα' : 'ώρες'}`;
  return relTime(t);
}
function dayLabel(t) {
  const d = new Date(t || 0), now = new Date();
  const y = new Date(now); y.setDate(now.getDate() - 1);
  if (d.toDateString() === now.toDateString()) return 'ΣΗΜΕΡΑ';
  if (d.toDateString() === y.toDateString()) return 'ΧΘΕΣ';
  if (now - d < 6 * 864e5) return d.toLocaleDateString('el-GR', { weekday: 'long' }).toUpperCase();
  return d.toLocaleDateString('el-GR', { day: 'numeric', month: 'long' }).toUpperCase();
}
// στοιχεία για κάθε αρχείο: σελίδες, μικρογραφία, υπογραφές (για τη λίστα)
const meta = () => kv.getJSON('mMeta', {});
function setMeta(key, patch) {
  if (!key) return;
  const all = meta();
  const m = { ...(all[key] || {}), ...patch };
  delete all[key]; all[key] = m;
  const keys = Object.keys(all);
  while (keys.length > 40) delete all[keys.shift()];
  kv.setJSON('mMeta', all);
}
function captureMeta() {
  const S = A.S, key = S.filePath;
  if (!key) return;
  setTimeout(async () => {
    try {
      const cv = document.querySelector('.thumbs .thumb canvas') || document.querySelector('#viewer .page canvas');
      const patch = { n: S.pages.length };
      if (cv && cv.width > 10) {
        const k = 120 / cv.width, c = document.createElement('canvas');
        c.width = 120; c.height = Math.round(cv.height * k);
        const g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(cv, 0, 0, c.width, c.height);
        patch.th = c.toDataURL('image/jpeg', 0.6);
      }
      // «Θέλει υπογραφή»: κενό πεδίο υπογραφής μέσα στο PDF
      patch.needSign = await emptySigField();
      if (patch.needSign) patch.signed = false;
      setMeta(key, patch);
      if (!document.body.classList.contains('m-doc')) renderHome();
    } catch (e) { console.warn(e); }
  }, 1600);
}
async function emptySigField() {
  const S = A.S;
  let found = false, empty = false;
  for (const p of S.pages.slice(0, 30)) {
    try {
      const anns = await proxyOf(p).getAnnotations();
      for (const a of anns) if (a.subtype === 'Widget' && a.fieldType === 'Sig') { found = true; if (!a.fieldValue) empty = true; }
    } catch { }
  }
  return found && empty;
}
const hasPapyrosSign = () => A.S.pages.some(p => (p.anns || []).some(a => a.type === 'image' && a.signature));
// όταν αποθηκεύεται έγγραφο με υπογραφή: «Υπογεγραμμένο»
function markSigned(path = A.S.filePath) { if (path) setMeta(path, { signed: true, needSign: false }); }

// εικονίδιο αρχείου με ετικέτα τύπου (PDF / DOCX / XLSX / PPTX / JPG)
const KIND = { dxf: ['DXF', '#185FA5'], pdf: ['PDF', '#D32F2F'], docx: ['DOCX', '#2B579A'], doc: ['DOC', '#2B579A'], xlsx: ['XLSX', '#217346'], xls: ['XLS', '#217346'], pptx: ['PPTX', '#C43E1C'], ppt: ['PPT', '#C43E1C'], jpg: ['JPG', '#7B5BA6'], jpeg: ['JPG', '#7B5BA6'], png: ['PNG', '#7B5BA6'] };
function fileIcon(name, th) {
  const ext = (name.match(/\.([a-z0-9]+)$/i)?.[1] || 'pdf').toLowerCase();
  const [l, c] = KIND[ext] || ['PDF', '#D32F2F'];
  return `<span class="m-fic">${th ? `<img src="${th}" alt="">` : ''}<span class="m-fbadge" style="background:${c}">${l}</span></span>`;
}
const thumbHtml = (m, cls = '') => m?.th ? `<img class="m-th ${cls}" src="${m.th}" alt="">` : `<span class="m-pdf ${cls}">PDF</span>`;
function recentItems() {
  const p = pins(), r = [...A.recent()].sort((a, b) => (b.t || 0) - (a.t || 0));
  return [...r.filter(x => p.includes(x.path)), ...r.filter(x => !p.includes(x.path))];
}
let homeTab = 'home';
function setHomeTab(t) {
  homeTab = t;
  document.querySelectorAll('#m-home [data-tabpane]').forEach(x => x.classList.toggle('hidden', x.dataset.tabpane !== t));
  document.querySelectorAll('#m-home [data-tab]').forEach(x => x.classList.toggle('on', x.dataset.tab === t));
  if (t === 'tools') renderTools($('#m-tools-home'), false);
}

// μια γραμμή στα «Πρόσφατα»: τύπος, όνομα, ώρα · σελίδες, και ετικέτα κατάστασης
function recentRow(x, i, M, p) {
  const m = M[x.path] || {};
  const chip = m.signed ? '<span class="m-chip-ok">Υπογεγραμμένο</span>' : m.needSign ? '<span class="m-chip-warn">Θέλει υπογραφή</span>' : '';
  const when = new Date(x.t || 0);
  const time = dayLabel(x.t) === 'ΣΗΜΕΡΑ' || dayLabel(x.t) === 'ΧΘΕΣ' ? hhmm(when) : relTime(x.t);
  return `<div class="m-rrow">
    <button class="m-rrow-main" data-open="${i}">${fileIcon(x.name)}<span class="m-rrow-t">
      <b>${p.includes(x.path) ? `<i class="m-pin" aria-label="Καρφιτσωμένο">${sv('pin', 13)}</i>` : ''}${escapeXml(x.name)}</b>
      <small><span>${escapeXml(time)}${m.n ? ` · ${m.n} σελ.` : ''}</span>${chip}</small></span></button>
    <button class="m-ib" data-more="${i}" aria-label="Επιλογές για ${escapeXml(x.name)}">${sv('more', 20)}</button></div>`;
}
function recentGroups(items, { pinned = false } = {}) {
  const M = meta(), p = pins();
  let html = '', cur = null, open = false;
  items.forEach((x, i) => {
    const g = pinned && p.includes(x.path) ? 'ΚΑΡΦΙΤΣΩΜΕΝΑ' : dayLabel(x.t);
    if (g !== cur) { if (open) html += '</div>'; html += `<h3 class="m-day">${g}</h3><div class="m-rcard">`; cur = g; open = true; }
    html += recentRow(x, i, M, p);
  });
  if (open) html += '</div>';
  return html;
}
function bindRecent(host, items) {
  host.querySelectorAll('[data-open]').forEach(b => b.addEventListener('click', () => openRecent(items[+b.dataset.open])));
  host.querySelectorAll('[data-more]').forEach(b => b.addEventListener('click', () => fileMenu(items[+b.dataset.more])));
}
async function fileMenu(it) {
  const pinned = pins().includes(it.path);
  const pick = await actionSheet(it.name, [
    { icon: 'sign', label: 'Υπογραφή και αποστολή', run: () => startTaskWith('sign-send', it) },
    { icon: 'compress', label: 'Μικρό PDF για email', run: () => startTaskWith('small-mail', it) },
    { icon: 'pin', label: pinned ? 'Ξεκαρφίτσωμα' : 'Καρφίτσωμα στην κορυφή', run: () => setPins(pinned ? pins().filter(x => x !== it.path) : [it.path, ...pins()]) },
    { icon: 'share', label: 'Κοινοποίηση', run: async () => { try { const f = await IO.readPath(it.path); await shareFiles([{ name: f.name, bytes: f.data }]); } catch { toast('Το αρχείο δεν βρέθηκε', 'error'); } } },
    { icon: 'trash', label: 'Αφαίρεση από τη λίστα', danger: true, run: () => { kv.setJSON('recent', A.recent().filter(x => x.path !== it.path)); setPins(pins().filter(x => x !== it.path)); } },
  ]);
  if (pick) { await pick.run(); renderHome(); }
}
// εργασία με αρχείο που έχει ήδη επιλεγεί από τη λίστα
async function startTaskWith(id, it) {
  const t = allTasks().find(x => x.id === id);
  if (!t) return;
  startTask({ ...t, steps: t.steps[0] === 'open' ? t.steps : t.steps }, { fileFirst: true });
  await openRecent(it);
}

// ---------- Κάρτα «Νέο αρχείο από …» (αρχεία που μοιράστηκαν στο Papyros) ----------
const inbox = () => kv.getJSON('mInbox', []);
const setInbox = l => kv.setJSON('mInbox', l);
const isOffice = n => /\.(docx|xlsx|pptx|dxf)$/i.test(n);
const kindName = n => { const e = (n.match(/\.([a-z0-9]+)$/i)?.[1] || '').toLowerCase(); return { docx: 'Word', xlsx: 'Excel', pptx: 'PowerPoint', pdf: 'PDF', dxf: 'Σχέδιο DXF' }[e] || 'Εικόνα'; };
function inboxCard() {
  const it = inbox().find(x => !x.later);
  if (!it) return '';
  const from = it.from ? `από ${it.from}` : 'από άλλη εφαρμογή';
  return `<div class="m-inbox" data-inbox="${escapeXml(it.path)}">
    <div class="m-ib-top">${sv('mail', 16)}<span>Νέο αρχείο ${escapeXml(from)} · ${escapeXml(ago(it.t))}</span><button class="m-ib" data-ix aria-label="Απόρριψη">${sv('close', 18)}</button></div>
    <div class="m-ib-file">${fileIcon(it.name)}<span><b>${escapeXml(it.name)}</b><small>${kindName(it.name)}${it.size ? ' · ' + fmtBytes(it.size) : ''}</small></span></div>
    <div class="m-ib-acts"><button class="m-btn m-blue" data-iopen>${sv(isOffice(it.name) ? 'file' : 'folder', 18)}${isOffice(it.name) ? "Κάν' το PDF" : 'Άνοιγμα'}</button><button class="m-pillbtn" data-ilater>Αργότερα</button></div>
  </div>`;
}
async function openInbox(it) {
  try {
    const f = await readInbox(it);
    if (!f?.data) throw new Error();
    setInbox(inbox().filter(x => x.path !== it.path));
    await A.openFiles([f]);
  } catch {
    setInbox(inbox().filter(x => x.path !== it.path));
    toast('Το αρχείο δεν βρέθηκε πια. Στείλ’ το ξανά στο Papyros.', 'error');
    renderHome();
  }
}
function bindInbox(host) {
  const el = host.querySelector('[data-inbox]');
  if (!el) return;
  const it = inbox().find(x => x.path === el.dataset.inbox);
  el.querySelector('[data-iopen]').addEventListener('click', () => openInbox(it));
  el.querySelector('[data-ilater]').addEventListener('click', () => { setInbox(inbox().map(x => x.path === it.path ? { ...x, later: true } : x)); toast('Θα το βρεις στα «Αρχεία»'); renderHome(); });
  el.querySelector('[data-ix]').addEventListener('click', () => { setInbox(inbox().filter(x => x.path !== it.path)); renderHome(); });
}

// ---------- Εργαλεία της αρχικής: 4 σταθερά + 2 που διαλέγει ο χρήστης ----------
const QUICK_FIXED = ['compress', 'tool:sign', 'export-word', 'm-office'];
const QUICK_DESC = {
  compress: 'Μικρότερο αρχείο για email', 'tool:sign': 'Υπόγραψε στην οθόνη', 'export-word': 'Για να το διορθώσεις', 'm-office': 'Word, Excel, PowerPoint',
  combine: 'Πολλά PDF σε ένα', 'images-to-pdf': 'Φωτογραφίες σε ένα αρχείο', 'm-scan': 'Χαρτί σε PDF', ocr: 'Κείμενο από σκαναρισμένο', security: 'Κλείδωμα του αρχείου',
};
const QUICK_NAME = { compress: 'Συμπίεση', combine: 'Συνένωση', 'images-to-pdf': 'Εικόνες σε PDF', 'tool:sign': 'Υπογραφή', 'm-scan': 'Σάρωση' };
const QUICK_ICON = { compress: 'compress', 'tool:sign': 'sign', 'export-word': 'word', 'm-office': 'file', combine: 'combine', 'images-to-pdf': 'image', 'm-scan': 'camera', security: 'lock', ocr: 'text', 'm-share': 'share', print: 'printer' };
const quickFav = () => { const q = kv.getJSON('mQuick', null); return Array.isArray(q) && q.length === 2 ? q : ['combine', 'images-to-pdf']; };
function quickTile(k, fav) {
  const t = toolByCmd(k);
  if (!t) return '';
  const ic = QUICK_ICON[k] ? sv(QUICK_ICON[k], 20) : t[1] ? A.ico(t[1], 20) : sv('grid', 20);
  return `<button class="m-qt${fav ? ' m-qt-fav' : ''}" data-c="${k}"><span class="m-qic">${ic}</span><span class="m-qt-t"><b>${escapeXml(QUICK_NAME[k] || A.tr(t[0]).replace(/…$/, ''))}</b><small>${escapeXml(QUICK_DESC[k] || A.tr(t[3] || ''))}</small></span>${fav ? `<i class="m-qfav">${sv('star', 11)}</i>` : ''}</button>`;
}
function quickSheet() {
  sheet({
    title: 'Τα 2 δικά σου εργαλεία', cls: 'm-tall',
    body: `<p class="m-note" style="text-align:left;margin:0 4px 10px">Διάλεξε δύο εργαλεία για την αρχική. Τα άλλα τέσσερα μένουν σταθερά.</p><div class="m-qpick"></div>`,
    onOpen: (el, close) => {
      const host = el.querySelector('.m-qpick');
      const draw = () => {
        const sel = quickFav();
        host.innerHTML = allTools().sort((a, b) => CAT_ORDER.indexOf(a[0]) - CAT_ORDER.indexOf(b[0])).map(([cat, list]) => {
          const rows = list.filter(t => !QUICK_FIXED.includes(t[2]) && !t[2].startsWith('m-share')).map(t => `<button class="m-trow ${sel.includes(t[2]) ? 'm-sel' : ''}" data-q="${t[2]}"><span class="m-tic" style="--c:${CAT_COLORS[cat] || '#13786B'}">${t[1] ? A.ico(t[1], 20) : sv(QUICK_ICON[t[2]] || 'grid', 20)}</span><span><b>${escapeXml(A.tr(t[0]))}</b></span>${sel.includes(t[2]) ? `<i class="m-qcheck">${sv('check', 16)}</i>` : ''}</button>`).join('');
          return rows ? `<h3 class="m-label m-catl"><i style="background:${CAT_COLORS[cat] || '#13786B'}"></i>${escapeXml((CAT_NAMES[cat] || cat).toUpperCase())}</h3><div class="m-list">${rows}</div>` : '';
        }).join('');
        host.querySelectorAll('[data-q]').forEach(b => b.addEventListener('click', () => {
          const k = b.dataset.q, s = quickFav();
          if (s.includes(k)) return;
          kv.setJSON('mQuick', [s[1], k]);
          draw(); renderHome();
          toast('Μπήκε στην αρχική');
        }));
      };
      draw(); void close;
    },
  });
}

// ---------- Έτοιμες εργασίες ----------
function taskCard(t) {
  return `<button class="m-task" data-task="${t.id}" style="--c:${t.color}"><span class="m-tk-ic">${sv(t.icon in SV ? t.icon : 'play', 19)}</span><i class="m-tk-pl">${sv('play', 17)}</i><b>${escapeXml(t.name)}</b><small>${escapeXml(subOf(t))}</small></button>`;
}
function tasksSheet() {
  sheet({
    title: 'Έτοιμες εργασίες', cls: 'm-tall',
    body: `<div class="m-tklist"></div><button class="m-dash" data-new>${sv('plus', 18)}Φτιάξε δική σου εργασία</button>`,
    onOpen: (el, close) => {
      const draw = () => {
        const mine = kv.getJSON('mTasks', []);
        el.querySelector('.m-tklist').innerHTML = `<div class="m-list">${allTasks().map(t => `<div class="m-trow2"><button class="m-trow" data-run="${t.id}"><span class="m-tic" style="--c:${t.color}">${sv(t.icon in SV ? t.icon : 'play', 20)}</span><span><b>${escapeXml(t.name)}</b><small>${escapeXml(subOf(t))}</small></span></button>${mine.some(x => x.id === t.id) ? `<button class="m-ib" data-edit="${t.id}" aria-label="Αλλαγή">${sv('edit', 18)}</button><button class="m-ib" data-del="${t.id}" aria-label="Διαγραφή">${sv('trash', 18)}</button>` : ''}</div>`).join('')}</div>`;
      };
      draw();
      el.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.run) { close(); setTimeout(() => startTask(b.dataset.run), 200); }
        else if (b.dataset.edit) { const t = kv.getJSON('mTasks', []).find(x => x.id === b.dataset.edit); close(); setTimeout(() => taskEditor(t), 200); }
        else if (b.dataset.del) { deleteTask(b.dataset.del); draw(); renderHome(); toast('Η εργασία διαγράφηκε'); }
        else if (b.hasAttribute('data-new')) { close(); setTimeout(() => taskEditor(), 200); }
      });
    },
  });
}

function renderHome() {
  const items = recentItems(), M = meta(), pos = kv.getJSON('mPos', {});
  // νέο αρχείο από άλλη εφαρμογή
  const ib = $('#m-inbox');
  ib.innerHTML = inboxCard();
  bindInbox(ib);
  // συνέχεια από εκεί που σταμάτησες
  const last = [...A.recent()].sort((x, y) => (y.t || 0) - (x.t || 0))[0];
  const cont = $('#m-cont');
  if (last) {
    const m = M[last.path] || {}, n = m.n || 0, pg = Math.min((pos[last.path] || 0) + 1, n || 1);
    cont.innerHTML = `<button class="m-cont" data-cont><span class="m-cont-th">${m.th ? `<img src="${m.th}" alt="">` : fileIcon(last.name)}</span><span class="m-cont-t"><em>Συνέχισε από εκεί που έμεινες</em><b>${escapeXml(last.name)}</b><small>${n ? `Σελίδα ${pg} από ${n}` : escapeXml(relTime(last.t))}</small>${n ? `<i class="m-bar2"><i style="width:${Math.max(4, Math.round(100 * pg / n))}%"></i></i>` : ''}</span></button>`;
    cont.querySelector('[data-cont]').addEventListener('click', () => openRecent(last));
  } else cont.innerHTML = '';
  $('#m-hero').classList.toggle('m-hero-two', !!(ib.innerHTML && cont.innerHTML));
  // εργαλεία: 4 σταθερά + 2 δικά σου
  $('#m-qtools').innerHTML = [...QUICK_FIXED.map(k => quickTile(k, false)), ...quickFav().map(k => quickTile(k, true))].join('');
  // έτοιμες εργασίες
  $('#m-tasks').innerHTML = allTasks().map(taskCard).join('');
  // πρόσφατα ανά ημέρα (κινητό: στη σελίδα, tablet: δεξιά στήλη)
  const few = items.slice(0, 5);
  const rg = $('#m-rgroups');
  rg.innerHTML = few.length ? recentGroups(few) : `<div class="m-rcard m-empty">${sv('file', 30)}<p>Τα αρχεία που ανοίγεις θα εμφανίζονται εδώ.</p></div>`;
  bindRecent(rg, few);
  $('#m-rhead').classList.toggle('hidden', !items.length);
  const aside = $('#m-aside-list');
  const sideItems = items.slice(0, 8);
  aside.innerHTML = sideItems.length ? recentGroups(sideItems) : `<p class="m-note" style="text-align:left">Τα αρχεία που ανοίγεις θα εμφανίζονται εδώ.</p>`;
  bindRecent(aside, sideItems);
  // καρτέλα «Αρχεία»: όλα, με τα καρφιτσωμένα πρώτα, και όσα ήρθαν από άλλες εφαρμογές
  const list = $('#m-recent');
  const later = inbox();
  $('#m-inbox-files').innerHTML = later.length ? `<h3 class="m-day">ΑΠΟ ΑΛΛΕΣ ΕΦΑΡΜΟΓΕΣ</h3><div class="m-rcard">${later.map((x, i) => `<div class="m-rrow"><button class="m-rrow-main" data-iin="${i}">${fileIcon(x.name)}<span class="m-rrow-t"><b>${escapeXml(x.name)}</b><small><span>${escapeXml(x.from || 'Άλλη εφαρμογή')} · ${escapeXml(ago(x.t))}</span></small></span></button><button class="m-ib" data-ixx="${i}" aria-label="Αφαίρεση">${sv('close', 18)}</button></div>`).join('')}</div>` : '';
  $('#m-inbox-files').querySelectorAll('[data-iin]').forEach(b => b.addEventListener('click', () => openInbox(later[+b.dataset.iin])));
  $('#m-inbox-files').querySelectorAll('[data-ixx]').forEach(b => b.addEventListener('click', () => { setInbox(inbox().filter(x => x.path !== later[+b.dataset.ixx].path)); renderHome(); }));
  $('#m-tip').classList.toggle('hidden', items.length > 3);
  list.innerHTML = items.length ? recentGroups(items, { pinned: true }) : `<div class="m-rcard m-empty">${sv('file', 36)}<p>Τα αρχεία που ανοίγεις θα εμφανίζονται εδώ.</p></div>`;
  bindRecent(list, items);
  if (homeTab === 'tools') renderTools($('#m-tools-home'), false);
}
// αναζήτηση στην αρχική: αρχεία, εργασίες και εργαλεία
function homeSearch(q) {
  const res = $('#m-hres'), normal = $('#m-hnormal');
  const nq = norm(q.trim());
  if (!nq) { res.classList.add('hidden'); normal.classList.remove('hidden'); return; }
  res.classList.remove('hidden'); normal.classList.add('hidden');
  const files = recentItems().filter(x => norm(x.name).includes(nq)).slice(0, 6);
  const tasks = allTasks().filter(x => norm(x.name + ' ' + subOf(x)).includes(nq));
  const tools = [];
  for (const [, list] of allTools()) for (const t of list) if (norm(A.tr(t[0]) + ' ' + A.tr(t[3] || '')).includes(nq)) tools.push(t);
  const M = meta();
  res.innerHTML = (tasks.length ? `<h3 class="m-label">ΕΡΓΑΣΙΕΣ</h3><div class="m-list">${tasks.map(x => `<button class="m-trow" data-task="${x.id}"><span class="m-tic" style="--c:${x.color}">${sv(x.icon in SV ? x.icon : 'play', 20)}</span><span><b>${escapeXml(x.name)}</b><small>${escapeXml(subOf(x))}</small></span>${sv('chev', 18)}</button>`).join('')}</div>` : '')
    + (files.length ? `<h3 class="m-label">ΑΡΧΕΙΑ</h3><div class="m-list">${files.map((x, i) => `<button class="m-trow" data-fi="${i}">${fileIcon(x.name, M[x.path]?.th)}<span><b>${escapeXml(x.name)}</b><small>${escapeXml(relTime(x.t))}</small></span></button>`).join('')}</div>` : '')
    + (tools.length ? `<h3 class="m-label">ΕΡΓΑΛΕΙΑ</h3><div class="m-list">${tools.slice(0, 10).map(t => toolRow(t, '#13786B')).join('')}</div>` : '')
    + (!tasks.length && !files.length && !tools.length ? `<div class="m-empty"><p>Δεν βρέθηκε κάτι για «${escapeXml(q)}»</p></div>` : '');
  res.querySelectorAll('[data-task]').forEach(b => b.addEventListener('click', () => startTask(b.dataset.task)));
  res.querySelectorAll('[data-fi]').forEach(b => b.addEventListener('click', () => openRecent(files[+b.dataset.fi])));
  res.querySelectorAll('[data-c]').forEach(b => b.addEventListener('click', () => pickTool(b.dataset.c, false)));
}
async function openRecent(it) {
  try {
    const f = await IO.readPath(it.path);
    if (!f) throw new Error();
    await A.openFiles([f]);
  } catch {
    toast('Το αρχείο δεν βρέθηκε ή δεν επιτρέπεται πια η πρόσβαση. Άνοιξέ το ξανά από το «Άνοιγμα αρχείου».', 'error', 6000);
    kv.setJSON('recent', A.recent().filter(x => x.path !== it.path));
    renderHome();
  }
}
// άνοιγμα αρχείου (όλοι οι τύποι), από τις Λήψεις, ή μόνο Office
const F_ALL = [{ name: 'PDF, Office, DXF και εικόνες', extensions: ['pdf', 'docx', 'xlsx', 'pptx', 'dxf', 'jpg', 'jpeg', 'png', 'webp'] }];
async function openPicker(opts = {}) {
  try {
    const files = await IO.open({ filters: opts.filters || F_ALL, multi: false, initial: opts.initial });
    if (files?.length) await A.openFiles(files);
  } catch (e) { toast('Σφάλμα: ' + (e?.message || e), 'error'); }
}

// ---------- Εργαλεία ----------
// από τη λίστα των Windows λείπουν μόνο όσα δεν έχουν νόημα με την αφή
const SKIP = new Set(['present', 'grid', 'tool:loupe', 'tool:snapshot']);
const EXTRA = [['Εκτύπωση', 'Printer', 'print', ''], ['Κοινοποίηση', null, 'm-share', '']];
const shortCat = c => c.split(/[ &]/)[0];
function allTools() {
  const cats = A.ALL_TOOLS.map(([cat, list]) => [cat, list.filter(t => !SKIP.has(t[2])).map(t => t[2] === 'scan-photos' ? ['Σάρωση με κάμερα', 'Scan', 'm-scan', ''] : t)]);
  const conv = cats.find(c => c[0] === 'Μετατροπή');
  if (conv) conv[1].unshift(['Office σε PDF', null, 'm-office', 'Word, Excel, PowerPoint']);
  const view = cats.find(c => c[0] === 'Προβολή & ανάγνωση') || cats[0];
  view[1].unshift(['Επιλογή και αντιγραφή κειμένου', 'TextCursor', 'm-textsel', 'Ή κράτα πατημένο το δάχτυλο στο κείμενο']);
  cats.push(['Αρχείο', EXTRA]);
  return cats;
}
function toolByCmd(k) { for (const [, list] of allTools()) for (const t of list) if (t[2] === k) return t; return null; }
const recentTools = () => kv.getJSON('mRecentTools', []);
const favTools = () => kv.getJSON('mFavTools', []);
function useTool(k) { kv.setJSON('mRecentTools', [k, ...recentTools().filter(x => x !== k)].slice(0, 8)); }
const norm = x => x.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
// χρώμα ανά ομάδα (ίδιο σε κινητό και tablet)
const CAT_COLORS = { 'Μετατροπή': '#60A5FA', 'Επεξεργασία & οργάνωση': '#34D399', 'Φόρμες & υπογραφές': '#2DD4BF', 'Ασφάλεια': '#F472B6', 'Σχόλια & έλεγχος': '#FBBF24', 'Προβολή & ανάγνωση': '#A78BFA', 'Αρχείο': '#94A3B8' };
const CAT_ORDER = ['Μετατροπή', 'Φόρμες & υπογραφές', 'Επεξεργασία & οργάνωση', 'Ασφάλεια', 'Αρχείο', 'Σχόλια & έλεγχος', 'Προβολή & ανάγνωση'];
const CAT_NAMES = { 'Επεξεργασία & οργάνωση': 'Οργάνωση και επεξεργασία', 'Αρχείο': 'Αποστολή' };
const DEFAULT_TOP = ['tool:sign', 'compress', 'combine', 'export-word'];
// εργαλεία που δουλεύουν χωρίς ανοιχτό έγγραφο
const NODOC = new Set(['m-office', 'image-to-dxf', 'dxf-to-pdf', 'combine', 'images-to-pdf', 'm-scan', 'scan-photos', 'new-blank', 'compare']);
const NEWT = new Set(['image-to-dxf', 'pdf-to-dxf', 'dxf-to-pdf']);
const toolRow = (t, c) => `<button class="m-trow" data-c="${t[2]}"><span class="m-tic" style="--c:${c}">${t[1] ? A.ico(t[1], 20) : sv(QUICK_ICON[t[2]] || 'share', 20)}</span><span><b>${escapeXml(A.tr(t[0]))}</b>${t[3] ? `<small>${escapeXml(A.tr(t[3]))}</small>` : ''}</span>${NEWT.has(t[2]) ? '<i class="m-new">ΝΕΟ</i>' : ''}${favTools().includes(t[2]) ? `<i class="m-fav">${sv('star', 12)}</i>` : ''}</button>`;
let toolChip = 'all';
function renderTools(host, inDoc, onPicked) {
  if (!host) return;
  const cats = allTools().sort((a, b) => CAT_ORDER.indexOf(a[0]) - CAT_ORDER.indexOf(b[0]));
  if (!host.dataset.ready) {
    host.dataset.ready = '1';
    host.innerHTML = `<label class="m-search">${sv('search', 18)}<input placeholder="Τι θέλεις να κάνεις με το PDF;" aria-label="Αναζήτηση εργαλείου"></label>
      <div class="m-chipsel" role="tablist">${['all', ...cats.map(c => c[0])].map(c => `<button role="tab" data-chip="${escapeXml(c)}" class="${c === toolChip ? 'on' : ''}">${c === 'all' ? 'Όλα' : escapeXml(CAT_NAMES[c] || c)}</button>`).join('')}</div>
      <div class="m-tools"></div><p class="m-note">Κράτα πατημένο ένα εργαλείο για να το βάλεις στα «Πιο συχνά».</p>`;
    const inp = host.querySelector('input');
    inp.addEventListener('input', () => renderTools(host, inDoc, onPicked));
    host.querySelectorAll('[data-chip]').forEach(b => b.addEventListener('click', () => { toolChip = b.dataset.chip; host.querySelectorAll('[data-chip]').forEach(x => x.classList.toggle('on', x === b)); renderTools(host, inDoc, onPicked); }));
    // παρατεταμένο πάτημα: στα «Πιο συχνά»
    let hold = 0, held = false;
    host.addEventListener('pointerdown', e => {
      const c = e.target.closest('[data-c]'); if (!c) return;
      held = false;
      hold = setTimeout(() => {
        held = true;
        const k = c.dataset.c, f = favTools();
        kv.setJSON('mFavTools', f.includes(k) ? f.filter(x => x !== k) : [k, ...f].slice(0, 8));
        toast(f.includes(k) ? 'Βγήκε από τα «Πιο συχνά»' : 'Μπήκε στα «Πιο συχνά»');
        if (navigator.vibrate) navigator.vibrate(20);
        renderTools(host, inDoc, onPicked);
      }, 550);
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(ev => host.addEventListener(ev, () => clearTimeout(hold)));
    host.addEventListener('contextmenu', e => e.preventDefault());
    host.addEventListener('click', e => {
      const c = e.target.closest('[data-c]'); if (!c || held) return;
      onPicked?.();
      pickTool(c.dataset.c, inDoc);
    });
  }
  const nq = norm(host.querySelector('input').value.trim());
  let html = '';
  if (!nq && toolChip === 'all') {
    const top = [...favTools(), ...recentTools(), ...DEFAULT_TOP].filter((k, i, a) => a.indexOf(k) === i).map(toolByCmd).filter(Boolean).slice(0, 4);
    html += `<div class="m-tcat m-tcat-top"><h3 class="m-label">ΠΙΟ ΣΥΧΝΑ</h3><div class="m-top4">${top.map(t => `<button class="m-t4" data-c="${t[2]}"><span>${t[1] ? A.ico(t[1], 24) : sv(QUICK_ICON[t[2]] || 'share', 24)}</span>${escapeXml(A.tr(t[0]))}</button>`).join('')}</div></div>`;
  }
  for (const [cat, list] of cats) {
    if (toolChip !== 'all' && cat !== toolChip) continue;
    const hits = list.filter(t => !nq || norm(A.tr(t[0]) + ' ' + A.tr(t[3] || '') + ' ' + cat).includes(nq));
    if (!hits.length) continue;
    const c = CAT_COLORS[cat] || '#2DD4BF';
    html += `<div class="m-tcat"><h3 class="m-label m-catl"><i style="background:${c}"></i>${escapeXml((CAT_NAMES[cat] || cat).toUpperCase())}</h3><div class="m-list m-tgroup">${hits.map(t => toolRow(t, c)).join('')}</div></div>`;
  }
  host.querySelector('.m-tools').innerHTML = html || '<div class="m-empty"><p>Δεν βρέθηκε εργαλείο</p></div>';
}
// χωρίς ανοιχτό έγγραφο: πρώτα επιλογή αρχείου, και μετά το εργαλείο
let pendingTool = null;
function pickTool(k, inDoc) {
  useTool(k);
  if (inDoc || NODOC.has(k) || A.S.pages.length) { setTimeout(() => runCmd(k), 170); return; }
  pendingTool = k;
  A.cmd('open');
}
function toolsSheet() {
  sheet({
    title: 'Εργαλεία', cls: 'm-tall',
    body: `<div class="m-tools-host"></div>`,
    onOpen: (el, close) => renderTools(el.querySelector('.m-tools-host'), true, () => close()),
  });
}
async function runCmd(k) {
  if (k === 'm-share') return shareSheet();
  if (k === 'm-office') return openPicker({ filters: [{ name: 'Office', extensions: ['docx', 'xlsx', 'pptx'] }] });
  if (k === 'm-scan' || k === 'scan-photos') return startScan(scanApi());
  if (k === 'print') return printDoc();
  if (k === 'm-textsel') return startTextSel();
  if (k === 'bookmarks' || k === 'comments' || k === 'forms' || k === 'attachments') return openDrawer(k === 'bookmarks' ? 'outline' : k);
  if (k.startsWith('tool:')) return A.setTool(k.slice(5));
  return A.cmd(k);
}
async function printDoc() {
  if (!A.S.pages.length) return;
  A.finishEditing();
  busy('Προετοιμασία εκτύπωσης…');
  try { const b = await A.buildPdf(); busy(null); await printPdf(b, A.S.fileName || 'Papyros.pdf'); }
  catch (e) { toast('Σφάλμα εκτύπωσης: ' + (e?.message || e), 'error'); }
  finally { busy(null); }
}

// ---------- Κοινοποίηση ----------
function parseRange(txt, n) {
  const out = new Set();
  for (const part of txt.split(/[,;\s]+/).filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d+))?$/);
    if (!m) return null;
    let a = +m[1], b = m[2] ? +m[2] : a;
    if (a > b) [a, b] = [b, a];
    for (let i = Math.max(1, a); i <= Math.min(n, b); i++) out.add(i - 1);
  }
  return out.size ? [...out].sort((x, y) => x - y) : null;
}
function shareSheet() {
  const S = A.S;
  if (!S.pages.length) return;
  const n = S.pages.length;
  const radio = (v, title, sub, on) => `<label class="m-opt"><input type="radio" name="what" value="${v}" ${on ? 'checked' : ''}><span class="m-opt-txt"><b>${title}</b>${sub ? `<small>${sub}</small>` : ''}</span></label>`;
  sheet({
    title: 'Κοινοποίηση',
    body: `<div class="m-fileline"><span class="m-pdf">PDF</span><span><b>${escapeXml(S.fileName || 'έγγραφο.pdf')}</b><small>${n} ${n === 1 ? 'σελίδα' : 'σελίδες'}</small></span></div>
      <h3 class="m-label">ΤΙ ΘΑ ΣΤΕΙΛΕΙΣ</h3>
      <div class="m-opts">
        ${radio('all', 'Ολόκληρο το PDF', `Όλες οι ${n} σελίδες`, true)}
        ${radio('page', 'Μόνο αυτή τη σελίδα', `Σελίδα ${S.current + 1}`)}
        ${radio('range', 'Επιλογή σελίδων…', '<input class="m-range" placeholder="π.χ. 1-3, 5" inputmode="numeric" aria-label="Σελίδες">')}
        ${radio('img', 'Ως εικόνες (JPG)', 'Μία εικόνα ανά σελίδα')}
      </div>
      <label class="m-switch"><span>Με τα σχόλια και τις υπογραφές</span><input type="checkbox" id="m-anns" checked><i></i></label>
      <label class="m-switch"><span>Μικρότερο μέγεθος<small>Για email και Viber</small></span><input type="checkbox" id="m-small"><i></i></label>
      <button class="m-btn primary" id="m-go">${sv('share')}Κοινοποίηση</button>
      <p class="m-note">Ανοίγει η λίστα του Android: email, Viber, Drive, Bluetooth…</p>`,
    onOpen: (el, close) => {
      el.querySelector('.m-range').addEventListener('focus', () => { el.querySelector('input[value=range]').checked = true; });
      el.querySelector('#m-go').addEventListener('click', async () => {
        const what = el.querySelector('input[name=what]:checked').value;
        const anns = el.querySelector('#m-anns').checked, small = el.querySelector('#m-small').checked;
        let idx = S.pages.map((_, i) => i);
        if (what === 'page') idx = [S.current];
        if (what === 'range') { idx = parseRange(el.querySelector('.m-range').value, n); if (!idx) { toast('Γράψε σελίδες, π.χ. 1-3, 5', 'warn'); return; } }
        close();
        A.finishEditing();
        busy('Προετοιμασία…');
        try {
          let pages = idx.map(i => S.pages[i]);
          if (!anns) pages = pages.map(p => ({ ...p, anns: [] }));
          const partial = idx.length !== n;
          const bytes = await A.buildPdf({ pages, forceNew: partial || !anns, compress: small ? 'medium' : undefined });
          const base = A.baseName(S.fileName);
          if (what === 'img') {
            const files = [];
            await A.renderPdfPages(bytes, small ? 110 : 150, 'image/jpeg', small ? 0.7 : 0.88, async (i, total, blob) => {
              busy(`Σελίδα ${i} από ${total}…`);
              files.push({ name: `${base}_σελ${String(idx[i - 1] + 1).padStart(2, '0')}.jpg`, bytes: new Uint8Array(await blob.arrayBuffer()) });
            });
            busy(null);
            await shareFiles(files);
          } else {
            const name = partial ? `${base}_σελίδες.pdf` : (S.fileName || base + '.pdf');
            busy(null);
            await shareFiles([{ name, bytes }]);
          }
        } catch (e) { console.error(e); toast('Σφάλμα: ' + (e?.message || e), 'error'); }
        finally { busy(null); }
      });
    },
  });
}

// ---------- Μενού (⋮) ----------
function commentCount() { return A.S.pages.reduce((n, p) => n + (p.anns ? p.anns.filter(a => a.type !== 'formvalue').length : 0), 0); }
function menuSheet() {
  const pc = pref.page;
  const dot = (k, label) => `<button class="m-dotc m-sw-${k || 'white'} ${pc === k ? 'on' : ''}" data-page="${k}" aria-label="${label}"><span></span></button>`;
  const cc = commentCount();
  sheet({
    title: 'Μενού',
    body: `<div class="m-quick">
        <button data-a="share">${sv('share', 24)}<span>Κοινοποίηση</span></button>
        <button data-a="saveas">${sv('copy', 24)}<span>Αποθήκευση ως</span></button>
        <button data-a="print">${sv('printer', 24)}<span>Εκτύπωση</span></button>
        <button data-a="goto">${sv('goto', 24)}<span>Πήγαινε σε σελίδα</span></button>
      </div>
      <h3 class="m-label">ΒΡΕΣ ΓΡΗΓΟΡΑ</h3>
      <div class="m-alist m-lines">
        <button class="m-arow" data-a="outline">${sv('list')}<span>Περιεχόμενα και σελιδοδείκτες</span>${sv('chev', 18)}</button>
        <button class="m-arow" data-a="comments">${sv('comment')}<span>Σχόλια στο έγγραφο</span>${cc ? `<em>${cc}</em>` : ''}${sv('chev', 18)}</button>
        <button class="m-arow" data-a="forms">${sv('form')}<span>Πεδία φόρμας</span>${sv('chev', 18)}</button>
        <button class="m-arow" data-a="textsel">${sv('copy')}<span>Επιλογή και αντιγραφή κειμένου</span>${sv('chev', 18)}</button>
      </div>
      <h3 class="m-label">ΠΡΟΒΟΛΗ</h3>
      <div class="m-alist m-lines">
        <div class="m-arow m-static"><span>Χρώμα σελίδας</span><span class="m-dots">${dot('', 'Λευκό')}${dot('sepia', 'Σέπια')}${dot('night', 'Νυχτερινό')}</span></div>
        <div class="m-arow m-static"><span>Κύλιση</span><span class="m-seg m-seg-sm"><button data-scroll="scroll" class="${pref.scroll === 'scroll' ? 'on' : ''}">Συνεχής</button><button data-scroll="page" class="${pref.scroll === 'page' ? 'on' : ''}">Σελίδα</button></span></div>
        <label class="m-switch m-arow"><span>Η οθόνη μένει ανοιχτή</span><input type="checkbox" id="m-awake" ${pref.awake ? 'checked' : ''}><i></i></label>
        <button class="m-arow" data-a="read">${sv('speaker')}<span>${A.isReading() ? 'Διακοπή ανάγνωσης' : 'Ανάγνωση φωναχτά'}</span></button>
      </div>
      <div class="m-two">
        <button class="m-pillbtn" data-a="settings">${sv('settings', 20)}Ρυθμίσεις</button>
        <button class="m-pillbtn" data-a="close">${sv('close', 20)}Κλείσιμο εγγράφου</button>
      </div>`,
    onOpen: (el, close) => {
      el.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => {
        A.setReading(b.dataset.page, kv);
        el.querySelectorAll('[data-page]').forEach(x => x.classList.toggle('on', x === b));
      }));
      el.querySelectorAll('[data-scroll]').forEach(b => b.addEventListener('click', () => {
        kv.set('mScroll', b.dataset.scroll); A.setViewMode(b.dataset.scroll === 'page' ? 'page' : 'scroll');
        el.querySelectorAll('[data-scroll]').forEach(x => x.classList.toggle('on', x === b));
      }));
      el.querySelector('#m-awake').addEventListener('change', e => { kv.set('mAwake', e.target.checked ? '1' : '0'); syncAwake(); });
      el.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
        close();
        const a = b.dataset.a;
        setTimeout(() => {
          if (a === 'outline' || a === 'comments' || a === 'forms') openDrawer(a);
          else if (a === 'share') shareSheet();
          else if (a === 'goto') goToPage();
          else if (a === 'read') A.readAloud(A.scrollToPage);
          else if (a === 'saveas') A.save(true);
          else if (a === 'print') printDoc();
          else if (a === 'close') closeDocument();
          else if (a === 'settings') openSettings();
          else if (a === 'textsel') startTextSel();
        }, 170);
      }));
    },
  });
}
function goToPage() {
  const S = A.S;
  if (!S.pages.length) return;
  sheet({
    title: 'Πήγαινε σε σελίδα',
    body: `<div class="m-goto"><input type="number" inputmode="numeric" min="1" max="${S.pages.length}" value="${S.current + 1}" aria-label="Σελίδα"><span>από ${S.pages.length}</span></div>
      <button class="m-btn primary" data-go>Πήγαινε</button>`,
    onOpen: (el, close) => {
      const inp = el.querySelector('input');
      setTimeout(() => { inp.focus(); inp.select(); }, 200);
      const go = () => {
        const n = Math.round(+inp.value);
        if (!(n >= 1 && n <= S.pages.length)) { toast(`Γράψε αριθμό από 1 έως ${S.pages.length}`, 'warn'); return; }
        close(); A.scrollToPage(n - 1, false, true);
      };
      el.querySelector('[data-go]').addEventListener('click', go);
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') go(); });
    },
  });
}

// ---------- Πλαϊνή στήλη ως συρτάρι (σελίδες, περιεχόμενα, σχόλια, φόρμα) ----------
let unDrawer = null;
function openDrawer(pane = 'pane-pages') {
  const tab = document.querySelector(`.side-tab[data-pane="${pane}"]`);
  tab?.click();
  if (document.body.classList.contains('m-drawer')) return;
  document.body.classList.add('m-drawer');
  unDrawer = pushBack(() => closeDrawer(true));
}
function closeDrawer(fromBack) {
  if (!document.body.classList.contains('m-drawer')) return;
  document.body.classList.remove('m-drawer');
  if (!fromBack) unDrawer?.();
  unDrawer = null;
}
const wide = () => matchMedia('(min-width: 900px)').matches;

// ---------- Ρυθμίσεις ----------
function openSettings() {
  const el = $('#m-settings');
  const sw = on => `<input type="checkbox" ${on ? 'checked' : ''}><i></i>`;
  const theme = pref.theme;
  const themeCard = (k, label, prev) => `<button class="m-theme ${theme === k ? 'on' : ''}" data-th="${k}"><span class="m-theme-prev">${prev}</span>${label}</button>`;
  el.innerHTML = `<header class="m-bar"><button class="m-ib" data-x aria-label="Πίσω">${sv('back', 24)}</button><h1>Ρυθμίσεις</h1></header>
  <div class="m-scroll">
    <h3 class="m-label">ΕΜΦΑΝΙΣΗ</h3>
    <div class="m-card-box">
      <b class="m-sub">Θέμα</b>
      <div class="m-themes">
        ${themeCard('system', 'Όπως το κινητό', '<i class="l"></i><i class="d"></i>')}
        ${themeCard('light', 'Φωτεινό', '<i class="l"></i>')}
        ${themeCard('dark', 'Σκοτεινό', '<i class="d"></i>')}
      </div>
      <label class="m-switch"><span>Απόλυτο μαύρο<small>Στο σκοτεινό: πιο βαθύ μαύρο, λιγότερη μπαταρία</small></span><input type="checkbox" id="s-black" ${pref.black ? 'checked' : ''}><i></i></label>
      <b class="m-sub">Χρώμα εφαρμογής</b>
      <div class="m-accents">${dynAccent() ? `<button class="m-accent m-accent-auto ${pref.accent === 'auto' ? 'on' : ''}" data-accent="auto" aria-label="Αυτόματο, από την ταπετσαρία" style="--a:${dynAccent().light};--b:${dynAccent().dark}">${pref.accent === 'auto' ? sv('check', 18) : ''}</button>` : ''}${ACCENTS.map(([k, label, c]) => `<button class="m-accent ${pref.accent === k ? 'on' : ''}" data-accent="${k}" aria-label="${label}" style="background:${c}">${pref.accent === k ? sv('check', 18) : ''}</button>`).join('')}</div>
      ${dynAccent() ? `<small class="m-muted" style="margin-top:-4px">${pref.accent === 'auto' ? '<b style="color:var(--accent)">Αυτόματο:</b> ' : 'Το πρώτο: '}παίρνει το χρώμα από την ταπετσαρία του κινητού και αλλάζει μόνο του.</small>` : ''}
    </div>
    <h3 class="m-label">ΥΠΟΓΡΑΦΗ ΚΑΙ ΑΠΟΣΤΟΛΗ</h3>
    <div class="m-card-box m-alist">
      <button class="m-arow" data-a="sigs">${sv('sign')}<span>Οι υπογραφές μου</span><em>${kv.getJSON('signatures', []).length || ''}</em>${sv('chev', 18)}</button>
      <button class="m-arow" data-a="mailsig">${sv('mail')}<span>Κείμενο στο τέλος των email</span><em>${escapeXml((kv.get('mMailSig') || '').split('\n')[0].slice(0, 22))}</em>${sv('chev', 18)}</button>
    </div>
    <h3 class="m-label">ΑΝΑΓΝΩΣΗ</h3>
    <div class="m-card-box">
      <b class="m-sub">Χρώμα σελίδας</b>
      <div class="m-swatches">${[['', 'Λευκό'], ['sepia', 'Σέπια'], ['night', 'Νυχτερινό']].map(([k, l]) => `<button class="m-swatch m-sw-${k || 'white'} ${pref.page === k ? 'on' : ''}" data-page="${k}"><span>Αα</span>${l}</button>`).join('')}</div>
      <b class="m-sub">Κύλιση</b>
      <div class="m-seg"><button data-scroll="scroll" class="${pref.scroll === 'scroll' ? 'on' : ''}">Συνεχής</button><button data-scroll="page" class="${pref.scroll === 'page' ? 'on' : ''}">Σελίδα-σελίδα</button></div>
      <label class="m-switch"><span>Η οθόνη μένει ανοιχτή όσο διαβάζω</span><input type="checkbox" id="s-awake" ${pref.awake ? 'checked' : ''}><i></i></label>
      <label class="m-switch"><span>Συνέχεια από εκεί που σταμάτησα<small>Θυμάται τη σελίδα σε κάθε αρχείο</small></span><input type="checkbox" id="s-resume" ${pref.resume ? 'checked' : ''}><i></i></label>
    </div>
    <h3 class="m-label">ΓΕΝΙΚΑ</h3>
    <div class="m-card-box m-alist">
      <button class="m-arow" data-a="lang"><span>Γλώσσα</span><em>${(kv.get('lang') || 'el') === 'el' ? 'Ελληνικά' : 'English'}</em>${sv('chev', 18)}</button>
      <button class="m-arow" data-a="updates"><span>Ενημερώσεις</span><em>${escapeXml(currentVersion())}</em>${sv('chev', 18)}</button>
      <button class="m-arow" data-a="welcome"><span>Οδηγός πρώτης χρήσης</span>${sv('chev', 18)}</button>
      <button class="m-arow" data-a="license"><span>Άδεια χρήσης</span>${sv('chev', 18)}</button>
      <button class="m-arow" data-a="about"><span>Σχετικά με το Papyros</span><em>Babis-Marios Papadopoulos</em>${sv('chev', 18)}</button>
    </div>
    <p class="m-note">Papyros για Android ${escapeXml(currentVersion())} · δωρεάν · από Babis-Marios Papadopoulos</p>
  </div>`;
  void sw;
  el.classList.remove('hidden');
  const unback = pushBack(() => el.classList.add('hidden'));
  el.querySelector('[data-x]').addEventListener('click', () => { unback(); el.classList.add('hidden'); });
  const refresh = () => { unback(); openSettings(); };
  el.querySelectorAll('[data-th]').forEach(b => b.addEventListener('click', () => { setTheme(b.dataset.th); refresh(); }));
  el.querySelector('#s-black').addEventListener('change', e => { kv.set('mBlack', e.target.checked ? '1' : '0'); applyLookPrefs(); });
  el.querySelectorAll('[data-accent]').forEach(b => b.addEventListener('click', () => { kv.set('mAccent', b.dataset.accent); applyLookPrefs(); refresh(); }));
  el.querySelectorAll('[data-page]').forEach(b => b.addEventListener('click', () => { A.setReading(b.dataset.page, kv); refresh(); }));
  el.querySelectorAll('[data-scroll]').forEach(b => b.addEventListener('click', () => { kv.set('mScroll', b.dataset.scroll); if (A.S.pages.length) A.setViewMode(b.dataset.scroll === 'page' ? 'page' : 'scroll'); refresh(); }));
  el.querySelector('#s-awake').addEventListener('change', e => { kv.set('mAwake', e.target.checked ? '1' : '0'); syncAwake(); });
  el.querySelector('#s-resume').addEventListener('change', e => kv.set('mResume', e.target.checked ? '1' : '0'));
  el.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', async () => {
    const a = b.dataset.a;
    if (a === 'lang') {
      const pick = await actionSheet('Γλώσσα / Language', [{ label: 'Ελληνικά', v: 'el' }, { label: 'English', v: 'en' }]);
      if (pick) { kv.set('lang', pick.v); A.emit('lang'); refresh(); }
    } else if (a === 'welcome') { unback(); el.classList.add('hidden'); welcome(true); }
    else if (a === 'about') aboutScreen();
    else if (a === 'updates') updatesScreen();
    else if (a === 'sigs') signaturesScreen(refresh);
    else if (a === 'mailsig') mailSigSheet(refresh);
    else A.cmd(a);
  }));
}

// ---------- Οι υπογραφές μου ----------
function signaturesScreen(after) {
  const el = h(`<section class="m-settings m-about-screen" aria-label="Οι υπογραφές μου">
    <header class="m-bar"><button class="m-ib" data-x aria-label="Πίσω">${sv('back', 24)}</button><h1>Οι υπογραφές μου</h1></header>
    <div class="m-scroll"><p class="m-muted" style="margin:0">Φτιάξε τες μία φορά. Μπαίνουν σε οποιοδήποτε έγγραφο με ένα πάτημα. Μένουν μόνο σε αυτή τη συσκευή.</p>
      <div class="m-sigs"></div>
      <button class="m-btn" data-new>${sv('plus', 20)}Νέα υπογραφή</button></div></section>`);
  document.body.appendChild(el);
  const render = () => {
    const list = kv.getJSON('signatures', []);
    el.querySelector('.m-sigs').innerHTML = list.length ? list.map((u, i) => `<div class="m-sig"><span class="m-sig-pv"><img src="${typeof u === 'string' ? u : u.url || u.src || ''}" alt=""></span><span class="grow">${i === 0 ? '<b>Προεπιλογή</b>' : 'Υπογραφή ' + (i + 1)}</span>${i ? `<button class="m-ib" data-top="${i}" aria-label="Προεπιλογή">${sv('star', 18)}</button>` : ''}<button class="m-ib" data-del="${i}" aria-label="Διαγραφή">${sv('trash', 20)}</button></div>`).join('')
      : `<div class="m-empty">${sv('sign', 36)}<p>Δεν έχεις αποθηκευμένη υπογραφή ακόμα.</p></div>`;
    el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => { const a = kv.getJSON('signatures', []); a.splice(+b.dataset.del, 1); kv.setJSON('signatures', a); render(); }));
    el.querySelectorAll('[data-top]').forEach(b => b.addEventListener('click', () => { const a = kv.getJSON('signatures', []); const [x] = a.splice(+b.dataset.top, 1); a.unshift(x); kv.setJSON('signatures', a); render(); }));
  };
  render();
  const close = () => { unback(); el.remove(); after?.(); };
  const unback = pushBack(() => { el.remove(); after?.(); });
  el.querySelector('[data-x]').addEventListener('click', close);
  el.querySelector('[data-new]').addEventListener('click', async () => {
    const before = kv.getJSON('signatures', []).length;
    const url = await signatureDialog();
    if (url && kv.getJSON('signatures', []).length === before) { const a = kv.getJSON('signatures', []); if (!a.includes(url)) { a.unshift(url); kv.setJSON('signatures', a.slice(0, 12)); } }
    render();
  });
}
function mailSigSheet(after) {
  sheet({
    title: 'Κείμενο στο τέλος των email',
    body: `<p class="m-muted" style="margin:0">Μπαίνει μόνο του στο τέλος κάθε μηνύματος που στέλνεις από το Papyros.</p>
      <textarea class="m-field" rows="4" style="height:auto;padding:12px 14px" placeholder="π.χ. Με εκτίμηση,\nΜπάμπης Παπαδόπουλος">${escapeXml(kv.get('mMailSig') || '')}</textarea>
      <button class="m-btn primary" data-ok>Αποθήκευση</button>`,
    onOpen: (el, close) => el.querySelector('[data-ok]').addEventListener('click', () => { kv.set('mMailSig', el.querySelector('textarea').value.trim()); close(); after?.(); }),
  });
}

// ---------- Σχετικά ----------
function aboutScreen() {
  const el = h(`<section class="m-settings m-about-screen" aria-label="Σχετικά">
    <header class="m-bar"><button class="m-ib" data-x aria-label="Πίσω">${sv('back', 24)}</button><h1>Σχετικά</h1></header>
    <div class="m-scroll">
      <div class="m-about"><img src="icon.svg" alt="" width="76" height="76"><b class="m-about-name">Papyros για Android</b><span>Έκδοση ${escapeXml(currentVersion())} · δωρεάν</span></div>
      <div class="m-card-box m-maker">
        <span class="m-label" style="margin:0">ΔΗΜΙΟΥΡΓΟΣ</span>
        <b>Babis-Marios Papadopoulos</b>
        <span class="m-muted">bmousis · bmpapad81@gmail.com</span>
        <span class="m-muted">Σχεδίαση και ανάπτυξη του Papyros για Windows και Android.</span>
      </div>
      <div class="m-card-box m-alist">
        <button class="m-arow" data-a="mail"><span>Στείλε μου μήνυμα</span>${sv('chev', 18)}</button>
        <button class="m-arow" data-a="win"><span>Papyros για Windows</span>${sv('chev', 18)}</button>
        <button class="m-arow" data-a="license"><span>Άδεια χρήσης</span>${sv('chev', 18)}</button>
        <button class="m-arow" data-a="third"><span>Άδειες τρίτων</span>${sv('chev', 18)}</button>
      </div>
      <p class="m-note">Τα αρχεία σου μένουν στο κινητό σου: τίποτα δεν ανεβαίνει πουθενά.<br>© 2026 Babis-Marios Papadopoulos (bmousis)</p>
    </div></section>`);
  document.body.appendChild(el);
  const unback = pushBack(() => el.remove());
  el.querySelector('[data-x]').addEventListener('click', () => { unback(); el.remove(); });
  el.querySelectorAll('[data-a]').forEach(b => b.addEventListener('click', () => {
    const a = b.dataset.a;
    if (a === 'mail') Win.openUrl('mailto:bmpapad81@gmail.com?subject=' + encodeURIComponent('Papyros για Android ' + currentVersion()));
    else if (a === 'win') Win.openUrl('https://github.com/bmpapad81/papyros/releases/latest');
    else if (a === 'license') A.cmd('license');
    else if (a === 'third') Win.openUrl('https://github.com/bmpapad81/papyros-android/blob/main/THIRD_PARTY_NOTICES.md');
  }));
}

// ---------- Καλωσόρισμα ----------
function welcome(force) {
  if (!force && kv.get('mWelcome') === '1') return;
  kv.set('mWelcome', '1');
  const feats = [['folder', 'Άνοιξε κάθε PDF', 'Από το κινητό, το email ή το Drive.'], ['comment', 'Σχόλια και επισήμανση', 'Υπογράμμισε, γράψε σημειώσεις, ζωγράφισε.'],
    ['sign', 'Υπέγραψε με το δάχτυλο', 'Μία φορά, και αποθηκεύεται για επόμενα έγγραφα.'], ['scan', 'Σάρωση με την κάμερα', 'Χαρτιά σε καθαρό PDF.']];
  const el = h(`<section class="m-welcome" role="dialog" aria-label="Καλωσόρισμα">
    <div class="m-w-top"><img src="icon.svg" alt="" width="72" height="72"><h1>Καλώς ήρθες στο Papyros</h1><p>Διάβασε, σχολίασε και υπέγραψε PDF, χωρίς λογαριασμό και χωρίς διαφημίσεις.</p></div>
    <div class="m-w-feats">${feats.map(([i, t, d]) => `<div class="m-w-feat"><span>${sv(i)}</span><div><b>${t}</b><small>${d}</small></div></div>`).join('')}</div>
    <div class="grow"></div>
    <button class="m-btn primary" data-go>Ξεκίνα</button>
    <div class="m-w-lang"><button data-l="el" class="${(kv.get('lang') || 'el') === 'el' ? 'on' : ''}">Ελληνικά</button><span>|</span><button data-l="en" class="${kv.get('lang') === 'en' ? 'on' : ''}">English</button></div>
  </section>`);
  document.body.appendChild(el);
  const unback = pushBack(() => el.remove());
  el.querySelector('[data-go]').addEventListener('click', () => { unback(); el.remove(); });
  el.querySelectorAll('[data-l]').forEach(b => b.addEventListener('click', () => {
    kv.set('lang', b.dataset.l); A.emit('lang');
    el.querySelectorAll('[data-l]').forEach(x => x.classList.toggle('on', x === b));
  }));
}

// ---------- Κράτημα οθόνης / συνέχεια ανάγνωσης ----------
function syncAwake() { keepAwake(pref.awake && document.body.classList.contains('m-doc')); }
let resumeKey = null;
function onDocShown() {
  const S = A.S;
  const key = S.filePath || null;
  onDocShownFlow();
  if (pendingTool) { const k = pendingTool; pendingTool = null; setTimeout(() => runCmd(k), 500); }
  if (key === resumeKey) return;
  resumeKey = key;
  captureMeta();
  A.setViewMode(pref.scroll === 'page' ? 'page' : 'scroll');
  if (!key || !pref.resume) return;
  const pos = kv.getJSON('mPos', {})[key];
  if (pos > 0 && pos < S.pages.length) setTimeout(() => { A.scrollToPage(pos, false, true); toast(`Συνέχεια από τη σελίδα ${pos + 1}`); }, 350);
}
let posTimer = 0;
function rememberPos() {
  const S = A.S;
  if (!S.filePath || !pref.resume) return;
  clearTimeout(posTimer);
  posTimer = setTimeout(() => {
    const all = kv.getJSON('mPos', {});
    all[S.filePath] = S.current;
    const keys = Object.keys(all);
    if (keys.length > 60) delete all[keys[0]];
    kv.setJSON('mPos', all);
  }, 600);
}

// ---------- Χειρονομίες: τσίμπημα για μεγέθυνση, διπλό πάτημα ----------
function gestures() {
  const v = $('#viewer');
  let pinch = null, twoFingers = false, gestureEnd = 0;
  const dist = t => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);
  v.addEventListener('touchstart', e => {
    // δύο δάχτυλα: σταματά η επιλογή με πλαίσιο που ξεκίνησε το πρώτο (το πράσινο διακεκομμένο πλαίσιο)
    if (e.touches.length >= 2 && !twoFingers) { twoFingers = true; setTouchGesture(true); }
    if (e.touches.length === 2) {
      const r = v.getBoundingClientRect();
      pinch = { d0: dist(e.touches), z0: A.S.zoom, cx: (e.touches[0].clientX + e.touches[1].clientX) / 2 - r.left, cy: (e.touches[0].clientY + e.touches[1].clientY) / 2 - r.top, k: 1 };
      v.querySelector('.pages')?.style.setProperty('transform-origin', `${pinch.cx + v.scrollLeft}px ${pinch.cy + v.scrollTop}px`);
    }
  }, { passive: true });
  v.addEventListener('touchmove', e => {
    if (!pinch || e.touches.length !== 2) return;
    e.preventDefault();
    pinch.k = Math.max(0.3, Math.min(5, dist(e.touches) / pinch.d0));
    const pages = v.querySelector('.pages');
    if (pages) pages.style.transform = `scale(${pinch.k})`;
  }, { passive: false });
  const end = () => {
    if (twoFingers) { twoFingers = false; gestureEnd = Date.now(); setTouchGesture(false); }
    if (!pinch) return;
    const p = pinch; pinch = null;
    const pages = v.querySelector('.pages');
    if (pages) { pages.style.transform = ''; pages.style.transformOrigin = ''; }
    if (Math.abs(p.k - 1) > 0.03) A.setZoom(p.z0 * p.k, null, { x: p.cx, y: p.cy });
  };
  v.addEventListener('touchend', e => { if (e.touches.length < 2) end(); }, { passive: true });
  v.addEventListener('touchcancel', end, { passive: true });
  // διπλό πάτημα: προσαρμογή στο πλάτος ↔ διπλάσια μεγέθυνση
  // (τα δύο δάχτυλα που σηκώνονται μετά το τσίμπημα δεν μετράνε ως διπλό πάτημα: αλλιώς η μεγέθυνση χανόταν)
  let last = 0, lx = 0, ly = 0;
  v.addEventListener('pointerup', e => {
    if (e.pointerType !== 'touch' || A.S.tool !== 'select') return;
    if (twoFingers || Date.now() - gestureEnd < 500) { last = 0; return; }
    const now = Date.now();
    const near = Math.hypot(e.clientX - lx, e.clientY - ly) < 48;
    lx = e.clientX; ly = e.clientY;
    if (now - last < 300 && near) {
      const r = v.getBoundingClientRect();
      if (A.S.fit === 'width') A.setZoom(A.S.zoom * 2, null, { x: e.clientX - r.left, y: e.clientY - r.top });
      else { A.S.fit = 'width'; A.applyFit(); }
      last = 0;
    } else last = now;
  });
  // όταν το κινητό «κλέβει» την κίνηση για κύλιση, η εφαρμογή παίρνει κανονικό τέλος κίνησης
  window.addEventListener('pointercancel', e => {
    window.dispatchEvent(new PointerEvent('pointerup', { pointerId: e.pointerId, pointerType: e.pointerType, clientX: e.clientX, clientY: e.clientY, bubbles: true }));
  });
}

// ---------- Επιλογή κειμένου και αντιγραφή (μόνο Android) ----------
// Κράτα πατημένο το δάχτυλο σε μια λέξη: επιλέγεται, εμφανίζονται δύο λαβές για να μεγαλώσει ή να μικρύνει
// και κάτω η μπάρα «Αντιγραφή · Όλη η σελίδα · Αναζήτηση · Τέλος».
// Η επιλογή είναι δική μας και ακολουθεί τη θέση των γραμμάτων στη σελίδα: γραμμή γραμμή, από πάνω προς τα
// κάτω και από αριστερά προς τα δεξιά. Η επιλογή του Android ακολουθούσε τη σειρά με την οποία είναι
// αποθηκευμένο το κείμενο μέσα στο PDF. Σε πολλά έντυπα (λογαριασμοί, έντυπα πληρωμής) αυτή η σειρά είναι
// άλλη, και η επιλογή έπιανε κομμάτια από άλλες γραμμές.
// Σε σαρωμένες σελίδες (εικόνες) δεν υπάρχει κείμενο για επιλογή.
const WORDCH = /[\p{L}\p{N}_]/u;
let TS = null;   // { el: σελίδα, idx: ευρετήριο, a, b: πρώτος και τελευταίος χαρακτήρας, text, dirty }

function pageScale(el) { const r = el.getBoundingClientRect(); return { r, k: (r.width / (el.offsetWidth || r.width)) || 1 }; }
// Ευρετήριο χαρακτήρων μιας σελίδας σε σειρά ανάγνωσης.
// 1. Τα κομμάτια κειμένου μπαίνουν σε γραμμές (ίδιο ύψος) και κάθε γραμμή σπάει σε «τμήματα» όπου υπάρχει
//    μεγάλο κενό (άλλο κελί πίνακα, άλλη στήλη).
// 2. Τα τμήματα μπαίνουν σε σειρά με τη μέθοδο XY-cut: η σελίδα κόβεται αναδρομικά στο μεγαλύτερο κενό,
//    οριζόντιο (παράγραφοι, γραμμές) ή κάθετο (στήλες, κελιά). Έτσι ένα κελί ή μια στήλη διαβάζεται ολόκληρη
//    πριν από την επόμενη, όπως τη βλέπεις.
// Τα κενά (space) δεν έχουν θέση στο ευρετήριο: μπαίνουν στο κείμενο από τις αποστάσεις ανάμεσα στις λέξεις.
// Έτσι κομμάτια με κενά που απλώνονται σε όλη τη σελίδα δεν χαλάνε την επισήμανση.
const WS = /\s/;
function median(a) { if (!a.length) return 0; const b = [...a].sort((x, y) => x - y); return b[b.length >> 1]; }
// Γεωμετρία ενός κομματιού κειμένου όπως τη βάζει το PDF.js (pdf.js 4.x, TextLayer):
// θέση από τα ποσοστά left/top, ύψος γραμματοσειράς από το font-size (που το PDF.js έχει πολλαπλασιάσει με το
// «ελάχιστο μέγεθος» που μέτρησε στη συσκευή) και πλάτος = scaleX × μέτρηση σε canvas, ακριβώς όπως υπολογίζει.
let measureCtx = null, minFontSize = null;
function pdfjsMinFontSize() {
  if (minFontSize === null) {
    const d = document.createElement('div');
    d.style.cssText = 'opacity:0;line-height:1;font-size:1px;position:absolute';
    d.textContent = 'X';
    document.body.append(d);
    minFontSize = d.getBoundingClientRect().height || 1;
    d.remove();
  }
  return minFontSize;
}
function spanGeom(sp, text, W, H, sf) {
  const st = sp.style;
  const lm = /^(-?[\d.]+)%$/.exec(st.left), tm = /^(-?[\d.]+)%$/.exec(st.top);
  const fm = /\*\s*([\d.]+)px\)\s*$/.exec(st.fontSize);
  if (!lm || !tm || !fm || !(sf > 0) || !W || !H) return null;
  const px = parseFloat(fm[1]) / pdfjsMinFontSize() * sf;     // ύψος γραμματοσειράς στη σελίδα
  if (!(px > 0)) return null;
  const km = /scaleX\(([-\d.e]+)\)/.exec(st.transform || '');
  const kx = km ? parseFloat(km[1]) : 1;
  measureCtx ||= document.createElement('canvas').getContext('2d');
  measureCtx.font = `${px}px ${st.fontFamily || 'sans-serif'}`;
  const xs = [0];
  for (let i = 1; i <= text.length; i++) xs.push(measureCtx.measureText(text.slice(0, i)).width * kx);
  if (!(xs[text.length] > 0)) return null;
  return { left: W * parseFloat(lm[1]) / 100, top: H * parseFloat(tm[1]) / 100, h: px, xs };
}
function buildIndex(pageEl) {
  const tl = pageEl.querySelector('.textLayer');
  const { r: pr, k } = pageScale(pageEl);
  const W = pageEl.offsetWidth, H = pageEl.offsetHeight;
  const range = document.createRange();
  // χαρακτήρες ανά κομμάτι, με τη θέση του καθενός
  const spans = [];
  const seen = new Map();
  // Θέσεις των γραμμάτων όπως τις υπολογίζει το PDF.js για τη ζωγραφισμένη σελίδα (μέτρηση σε canvas).
  // Όχι από το αόρατο κείμενο: στο Android το «Μέγεθος γραμματοσειράς» του κινητού το μεγαλώνει ή το
  // μικραίνει, ενώ η σελίδα μένει ίδια, οπότε η επιλογή «κολλούσε» πριν από τα τελευταία γράμματα.
  const sf = parseFloat(getComputedStyle(pageEl).getPropertyValue('--scale-factor'));
  const tw = tl ? tl.offsetWidth : 0, th = tl ? tl.offsetHeight : 0, ox = tl ? tl.offsetLeft : 0, oy = tl ? tl.offsetTop : 0;
  if (tl) for (const sp of tl.querySelectorAll('span')) {
    const node = sp.firstChild;
    if (!node || node.nodeType !== 3 || !node.data.trim()) continue;
    const rot = /rotate\(/.test(sp.style.transform || '');
    const geo = rot ? null : spanGeom(sp, node.data, tw, th, sf);
    let top, bottom, h;
    const chars = [];
    let spaceBefore = false;
    if (geo) {
      top = oy + geo.top; bottom = top + geo.h; h = geo.h;
      if (bottom < 0 || top > H) continue;
      for (let i = 0; i < node.length; i++) {
        const c = node.data[i];
        if (WS.test(c)) { spaceBefore = true; continue; }
        const l = Math.max(0, ox + geo.left + geo.xs[i]), rt = Math.min(W, ox + geo.left + geo.xs[i + 1]);
        if (rt < 0 || l > W) { spaceBefore = true; continue; }
        chars.push({ c, l, r: Math.max(l, rt), sb: spaceBefore && chars.length > 0 });
        spaceBefore = false;
      }
    } else {
      const r = sp.getBoundingClientRect();
      if (!r.width || !r.height) continue;
      top = (r.top - pr.top) / k; bottom = (r.bottom - pr.top) / k; h = bottom - top;
      if (bottom < 0 || top > H) continue;
      for (let i = 0; i < node.length; i++) {
        const c = node.data[i];
        if (WS.test(c)) { spaceBefore = true; continue; }
        range.setStart(node, i); range.setEnd(node, i + 1);
        const b = range.getBoundingClientRect();
        if (!b.width && !b.height) continue;
        const l = Math.max(0, (b.left - pr.left) / k), rt = Math.min(W, (b.right - pr.left) / k);
        if (rt < 0 || l > W) { spaceBefore = true; continue; }
        chars.push({ c, l, r: Math.max(l, rt), sb: spaceBefore && chars.length > 0 });
        spaceBefore = false;
      }
    }
    if (!chars.length) continue;
    // ίδιο κείμενο ζωγραφισμένο δύο φορές στην ίδια θέση («ψεύτικα» έντονα): κρατιέται μία φορά
    const key = node.data.trim();
    const dup = (seen.get(key) || []).some(o => Math.abs(o.top - top) < h * 0.3 && Math.abs(o.l - chars[0].l) < h * 0.3);
    if (dup) continue;
    const rec = { top, bottom, l: chars[0].l, chars, rot };
    seen.set(key, [...(seen.get(key) || []), rec]);
    spans.push(rec);
  }
  // γραμμές: κομμάτια που επικαλύπτονται κάθετα πάνω από το μισό του ύψους τους
  spans.sort((x, y) => (x.top + x.bottom) - (y.top + y.bottom));
  const lines = [];
  // (κάθε γραμμή συγκρίνεται με το πρώτο της κομμάτι, ώστε να μη «φουσκώνει»· το περιστραμμένο κείμενο,
  //  π.χ. κάθετες επικεφαλίδες σε πίνακες, μένει μόνο του και δεν ενώνει διπλανές γραμμές)
  for (const sp of spans) {
    const h = sp.bottom - sp.top;
    let line = null;
    if (!sp.rot) for (let i = lines.length - 1; i >= 0 && i >= lines.length - 8; i--) {
      const L = lines[i];
      if (L.rot) continue;
      const ov = Math.min(L.rb, sp.bottom) - Math.max(L.rt, sp.top);
      if (ov > 0.5 * Math.min(h, L.rb - L.rt)) { line = L; break; }
    }
    if (!line) { line = { top: sp.top, bottom: sp.bottom, rt: sp.top, rb: sp.bottom, rot: sp.rot, spans: [] }; lines.push(line); }
    line.spans.push(sp);
    line.top = Math.min(line.top, sp.top); line.bottom = Math.max(line.bottom, sp.bottom);
  }
  // τμήματα: η γραμμή σπάει όπου το κενό ανάμεσα σε δύο γράμματα είναι μεγαλύτερο από ~1,2 ύψη γραμμής
  const segs = [];
  lines.forEach((L, li) => {
    const h = L.bottom - L.top;
    const chars = [];
    for (const sp of L.spans) for (let j = 0; j < sp.chars.length; j++) chars.push({ ...sp.chars[j], sp, sb: sp.chars[j].sb });
    if (!L.rot) chars.sort((x, y) => x.l - y.l);
    let seg = null;
    for (const c of chars) {
      const prev = seg && seg.chars[seg.chars.length - 1];
      if (!seg || (!L.rot && c.l - prev.r > 1.2 * h)) {
        seg = { line: li, top: L.top, bottom: L.bottom, left: c.l, right: c.r, chars: [] };
        segs.push(seg);
      }
      seg.chars.push(c);
      seg.right = Math.max(seg.right, c.r);
    }
  });
  // σειρά ανάγνωσης (XY-cut)
  const med = median(segs.map(sg => sg.bottom - sg.top)) || 10;
  const order = [];
  const gapsOf = (items, lo, hi) => {
    const iv = items.map(it => [it[lo], it[hi]]).sort((x, y) => x[0] - y[0]);
    const out = [];
    let end = iv[0][1];
    for (let i = 1; i < iv.length; i++) {
      if (iv[i][0] > end) out.push({ s: end, e: iv[i][0], at: (end + iv[i][0]) / 2, size: iv[i][0] - end });
      end = Math.max(end, iv[i][1]);
    }
    return out;
  };
  const colGaps = items => gapsOf(items, 'left', 'right').filter(g => g.size >= 0.9 * med);
  const common = (A, B) => {
    const out = [];
    for (const g of A) for (const h of B) { const s = Math.max(g.s, h.s), e = Math.min(g.e, h.e); if (e - s >= 0.9 * med) out.push({ s, e }); }
    return out;
  };
  const byPos = (x, y) => (x.top + x.bottom) - (y.top + y.bottom) || x.left - y.left;
  const cut = (items, depth) => {
    if (items.length <= 1 || depth > 80) { order.push(...items.sort(byPos)); return; }
    // στήλες: κάθετο κενό που διασχίζει όλη την περιοχή → πρώτα όλη η αριστερή πλευρά, μετά η δεξιά
    const gx = colGaps(items);
    if (gx.length) {
      const g = gx.reduce((m, x) => (x.size > m.size ? x : m));
      cut(items.filter(it => (it.left + it.right) / 2 < g.at), depth + 1);
      cut(items.filter(it => (it.left + it.right) / 2 >= g.at), depth + 1);
      return;
    }
    // ζώνες από πάνω προς τα κάτω
    const ys = gapsOf(items, 'top', 'bottom').filter(g => g.size > 0.5).map(g => g.at);
    if (!ys.length) { order.push(...items.sort(byPos)); return; }
    const bands = Array.from({ length: ys.length + 1 }, () => []);
    for (const it of items) { const c = (it.top + it.bottom) / 2; let i = 0; while (i < ys.length && c >= ys[i]) i++; bands[i].push(it); }
    // διαδοχικές ζώνες με κοινό κάθετο κενό (γραμμές του ίδιου πίνακα, στήλες) ενώνονται: διαβάζονται κελί κελί
    const groups = [];
    let cur = null;
    for (const band of bands) {
      if (!band.length) continue;
      const g = colGaps(band);
      if (cur && g.length && cur.g.length) {
        const cg = common(cur.g, g);
        if (cg.length) { cur.items.push(...band); cur.g = cg; continue; }
      }
      cur = { items: [...band], g };
      groups.push(cur);
    }
    for (const gr of groups) cut(gr.items, depth + 1);
  };
  if (segs.length) cut(segs, 0);
  // επίπεδη λίστα χαρακτήρων
  const ch = [];
  order.forEach((sg, si) => {
    sg.from = ch.length;
    for (const c of sg.chars) ch.push({ c: c.c, l: c.l, r: c.r, t: sg.top, b: sg.bottom, seg: si, line: sg.line, sp: c.sp, sb: c.sb });
    sg.to = ch.length - 1;
  });
  return { ch, segs: order };
}
function textOf(idx, a, b) {
  let out = '';
  for (let i = a; i <= b; i++) {
    const c = idx.ch[i], p = idx.ch[i - 1];
    if (i > a) {
      if (c.seg !== p.seg) out += c.line === p.line && c.l > p.r ? ' ' : '\n';
      else if (c.sb || c.l - p.r > 0.2 * (c.b - c.t)) out += ' ';
    }
    out += c.c;
  }
  return out.trim();
}
// απόσταση σημείου από ορθογώνιο (η κάθετη μετράει περισσότερο: διαλέγει πρώτα γραμμή)
function segDist(sg, x, y) {
  const dx = x < sg.left ? sg.left - x : x > sg.right ? x - sg.right : 0;
  const dy = y < sg.top ? sg.top - y : y > sg.bottom ? y - sg.bottom : 0;
  return { dx, dy, d: dx * dx + 4 * dy * dy };
}
function nearestSeg(idx, x, y) {
  let best = -1, bd = Infinity, bx = 0, byy = 0;
  idx.segs.forEach((sg, i) => { const { dx, dy, d } = segDist(sg, x, y); if (d < bd) { bd = d; best = i; bx = dx; byy = dy; } });
  return { si: best, dx: bx, dy: byy };
}
// ο χαρακτήρας κάτω από το δάχτυλο (ή κοντά του, έως ~14 px)
function charAt(idx, x, y) {
  const { si, dx, dy } = nearestSeg(idx, x, y);
  if (si < 0 || dx > 14 || dy > 14) return -1;
  const sg = idx.segs[si];
  let best = sg.from, bd = Infinity;
  for (let i = sg.from; i <= sg.to; i++) { const c = idx.ch[i]; const d = x < c.l ? c.l - x : x > c.r ? x - c.r : 0; if (d < bd) { bd = d; best = i; } }
  return best;
}
// θέση ανάμεσα σε χαρακτήρες (0…N) για τις λαβές: στο πιο κοντινό τμήμα κειμένου
function caretAt(idx, x, y) {
  const { si } = nearestSeg(idx, x, y);
  if (si < 0) return -1;
  const sg = idx.segs[si];
  for (let i = sg.from; i <= sg.to; i++) { const c = idx.ch[i]; if ((c.l + c.r) / 2 > x) return i; }
  return sg.to + 1;
}
function wordAt(idx, i) {
  const ch = idx.ch;
  if (!WORDCH.test(ch[i].c)) return [i, i];
  const joined = (p, q) => p.seg === q.seg && !q.sb && WORDCH.test(p.c) && WORDCH.test(q.c) && q.l - p.r < 0.2 * (q.b - q.t);
  let a = i, b = i;
  while (a > 0 && joined(ch[a - 1], ch[a])) a--;
  while (b < ch.length - 1 && joined(ch[b], ch[b + 1])) b++;
  return [a, b];
}
function textHit(x, y) {
  const el = document.elementsFromPoint(x, y).map(e => e.closest?.('#viewer .page')).find(Boolean);
  if (!el) return null;
  const idx = buildIndex(el);
  if (!idx.ch.length) return null;
  const { r, k } = pageScale(el);
  const i = charAt(idx, (x - r.left) / k, (y - r.top) / k);
  return i < 0 ? null : { el, idx, i };
}
let selObs = null;
function watchSelPage() {
  selObs?.forEach(o => o.disconnect()); selObs = null;
  if (!TS) return;
  const mark = () => { if (TS) { TS.dirty = true; requestAnimationFrame(paintSel); } };
  const ro = new ResizeObserver(mark); ro.observe(TS.el);
  const mo = new MutationObserver(mark);
  const tl = TS.el.querySelector('.textLayer'); if (tl) mo.observe(tl, { childList: true });
  selObs = [ro, mo];
}
function setSel(el, idx, a, b) {
  const changed = !TS || TS.el !== el;
  TS = { el, pid: A.S.pages[+el.dataset.index]?.id, idx, a: Math.min(a, b), b: Math.max(a, b), text: '', dirty: false };
  if (changed) { document.querySelectorAll('#viewer .m-selhl').forEach(x => x.remove()); watchSelPage(); }
  paintSel();
}
function clearSel() {
  document.querySelectorAll('#viewer .m-selhl').forEach(x => x.remove());
  selObs?.forEach(o => o.disconnect()); selObs = null;
  TS = null;
  syncSelBar();
}
// στη μεγέθυνση ή περιστροφή η σελίδα φτιάχνεται από την αρχή: η επιλογή πάει στη νέα της θέση
function reattachSel() {
  if (!TS || TS.el.isConnected) return;
  const i = A.S.pages.findIndex(p => p.id === TS.pid);
  const el = i >= 0 ? document.querySelector(`#viewer .page[data-index="${i}"]`) : null;
  if (!el) { clearSel(); return; }
  TS.el = el; TS.dirty = true;
  watchSelPage();
  paintSel();
}
function paintSel() {
  if (!TS) return;
  if (!TS.el.isConnected) { reattachSel(); return; }
  if (TS.dirty) {
    TS.dirty = false;
    const idx = buildIndex(TS.el);
    if (idx.ch.length) { TS.idx = idx; TS.a = Math.min(TS.a, idx.ch.length - 1); TS.b = Math.min(TS.b, idx.ch.length - 1); }
    else TS.idx = idx;   // η σελίδα βγήκε από την οθόνη: το επιλεγμένο κείμενο κρατιέται για αντιγραφή
  }
  let layer = TS.el.querySelector(':scope > .m-selhl');
  if (!layer) {
    layer = h(`<div class="m-selhl"><div class="m-selr"></div><b class="m-hdl m-hdl-s" data-h="s" aria-label="Αρχή επιλογής"></b><b class="m-hdl m-hdl-e" data-h="e" aria-label="Τέλος επιλογής"></b></div>`);
    TS.el.appendChild(layer);
    layer.querySelectorAll('.m-hdl').forEach(hd => hd.addEventListener('pointerdown', onHandleDown));
  }
  const ch = TS.idx.ch;
  layer.classList.toggle('hidden', !ch.length);
  if (!ch.length) { syncSelBar(); return; }
  let html = '';
  for (let i = TS.a; i <= TS.b;) {
    const si = ch[i].seg;
    let l = ch[i].r, r = ch[i].l;
    const t = ch[i].t, bt = ch[i].b;
    for (; i <= TS.b && ch[i].seg === si; i++) { l = Math.min(l, ch[i].l); r = Math.max(r, ch[i].r); }
    html += `<i style="left:${l.toFixed(1)}px;top:${t.toFixed(1)}px;width:${Math.max(3, r - l).toFixed(1)}px;height:${(bt - t).toFixed(1)}px"></i>`;
  }
  layer.querySelector('.m-selr').innerHTML = html;
  const s = ch[TS.a], e = ch[TS.b];
  const hs = layer.querySelector('.m-hdl-s'), he = layer.querySelector('.m-hdl-e');
  hs.style.left = s.l + 'px'; hs.style.top = s.b + 'px';
  he.style.left = e.r + 'px'; he.style.top = e.b + 'px';
  TS.text = textOf(TS.idx, TS.a, TS.b);
  syncSelBar();
}
function onHandleDown(e) {
  if (!TS || !TS.idx.ch.length) return;
  e.preventDefault(); e.stopPropagation();
  const hd = e.currentTarget;
  try { hd.setPointerCapture(e.pointerId); } catch { }
  const v = $('#viewer');
  const toPage = ev => { const { r, k } = pageScale(TS.el); return { x: (ev.clientX - r.left) / k, y: (ev.clientY - r.top) / k }; };
  const ch = TS.idx.ch, start = hd.dataset.h === 's';
  const c = start ? ch[TS.a] : ch[TS.b];
  const p0 = toPage(e);
  // το δάχτυλο είναι κάτω από τη γραμμή: η λαβή «δείχνει» στο κέντρο της γραμμής
  const off = { x: (start ? c.l : c.r) - p0.x, y: (c.t + c.b) / 2 - p0.y };
  const fixed = start ? TS.b + 1 : TS.a;   // η άλλη άκρη μένει στη θέση της
  hd.classList.add('drag');
  const move = ev => {
    if (!TS) return;
    const vr = v.getBoundingClientRect();
    if (ev.clientY < vr.top + 48) v.scrollTop -= 14; else if (ev.clientY > vr.bottom - 48) v.scrollTop += 14;
    const p = toPage(ev);
    const q = caretAt(TS.idx, p.x + off.x, p.y + off.y);
    if (q < 0) return;
    let a = Math.min(fixed, q), b = Math.max(fixed, q) - 1;
    if (b < a) b = a;
    b = Math.min(b, TS.idx.ch.length - 1);
    if (a !== TS.a || b !== TS.b) { TS.a = a; TS.b = b; paintSel(); }
  };
  const up = () => {
    hd.classList.remove('drag');
    hd.removeEventListener('pointermove', move);
    hd.removeEventListener('pointerup', up);
    hd.removeEventListener('pointercancel', up);
  };
  hd.addEventListener('pointermove', move);
  hd.addEventListener('pointerup', up);
  hd.addEventListener('pointercancel', up);
}
async function startTextSel(hit) {
  if (!A.S.pages.length) return;
  if (A.S.tool !== 'textsel') await A.setTool('textsel');
  document.body.dataset.mtool = 'textsel';
  if (hit) {
    const [a, b] = wordAt(hit.idx, hit.i);
    setSel(hit.el, hit.idx, a, b);
    if (navigator.vibrate) navigator.vibrate(15);
  } else toast('Κράτα πατημένο το δάχτυλο πάνω στο κείμενο που θέλεις');
  syncSelBar();
}
function endTextSel() {
  clearSel();
  if (A.S.tool === 'textsel') A.setTool('select');
}
async function copyText(t) {
  if (!t) { toast('Δεν έχει επιλεγεί κείμενο'); return false; }
  let ok = false;
  try { await navigator.clipboard.writeText(t); ok = true; } catch { }
  if (!ok) {
    // εφεδρικά: αντιγραφή μέσω κρυφού πεδίου
    const ta = document.createElement('textarea');
    ta.value = t; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(ta); ta.select();
    try { ok = document.execCommand('copy'); } catch { }
    ta.remove();
  }
  toast(ok ? 'Αντιγράφηκε στο πρόχειρο' : 'Δεν έγινε η αντιγραφή', ok ? undefined : 'error');
  return ok;
}
function selectPageText() {
  const el = document.querySelector(`#viewer .page[data-index="${A.S.current}"]`);
  const idx = el ? buildIndex(el) : null;
  if (!idx || !idx.ch.length) { toast('Η σελίδα δεν έχει κείμενο για επιλογή (ίσως είναι σαρωμένη εικόνα)'); return; }
  setSel(el, idx, 0, idx.ch.length - 1);
}
function searchSelected() {
  const t = (TS?.text || '').split('\n')[0].slice(0, 120).trim();
  if (!t) { toast('Δεν έχει επιλεγεί κείμενο'); return; }
  endTextSel();
  const inp = $('#search-input');
  inp.value = t;
  A.cmd('find');
  inp.dispatchEvent(new Event('input'));
}
function syncSelBar() {
  const bar = $('#m-tsel');
  if (!bar || A.S.tool !== 'textsel') return;
  const t = TS?.text || '';
  const info = $('#m-tsel-t');
  if (!t) info.textContent = 'Κράτα πατημένο το δάχτυλο πάνω στο κείμενο';
  else {
    const words = t.split(/\s+/).filter(Boolean).length;
    info.textContent = words === 1 ? `«${t.slice(0, 40)}»` : `${words} λέξεις επιλεγμένες`;
  }
  bar.querySelectorAll('[data-ts="copy"], [data-ts="find"]').forEach(b => { b.disabled = !t; });
}
function textSelection() {
  const v = $('#viewer');
  let lp = null;
  const cancel = () => { if (lp) { clearTimeout(lp.t); lp = null; } };
  // παρατεταμένο πάτημα σε κείμενο → επιλογή της λέξης· σύντομο πάτημα έξω από τις λαβές → τέλος επιλογής
  v.addEventListener('pointerdown', e => {
    if (e.pointerType !== 'touch' || !e.isPrimary || e.target.closest?.('.m-hdl')) return;
    const tool = A.S.tool;
    if (tool !== 'select' && tool !== 'hand' && tool !== 'textsel') return;
    cancel();
    const x = e.clientX, y = e.clientY;
    lp = {
      x, y, at: Date.now(), moved: false, t: setTimeout(() => {
        if (lp) lp.fired = true;
        if (tool === 'select' && A.S.sel) return;     // κρατάς ένα σχόλιο ή στοιχείο: εκείνο μετακινείται
        const hit = textHit(x, y);
        if (!hit) return;
        setTouchGesture(true); setTouchGesture(false);   // σταματά το πλαίσιο επιλογής που είχε ξεκινήσει
        startTextSel(hit);
      }, 480),
    };
  }, true);
  v.addEventListener('pointermove', e => { if (lp && !lp.fired && Math.hypot(e.clientX - lp.x, e.clientY - lp.y) > 10) { clearTimeout(lp.t); lp.moved = true; } }, true);
  v.addEventListener('pointerup', e => {
    const p = lp; cancel();
    if (!p || p.fired || p.moved || A.S.tool !== 'textsel' || e.target.closest?.('.m-hdl')) return;
    if (Date.now() - p.at < 350) endTextSel();
  }, true);
  v.addEventListener('pointercancel', () => { if (lp) { clearTimeout(lp.t); lp.moved = true; } }, true);
  v.addEventListener('scroll', () => { if (lp) { clearTimeout(lp.t); lp.moved = true; } }, { passive: true });
  v.addEventListener('touchstart', e => { if (e.touches.length > 1) cancel(); }, { passive: true });
  $('#m-tsel').addEventListener('click', e => {
    const b = e.target.closest('[data-ts]');
    if (!b) return;
    const k = b.dataset.ts;
    if (k === 'copy') copyText(TS?.text || '');
    else if (k === 'page') selectPageText();
    else if (k === 'find') searchSelected();
    else if (k === 'done') endTextSel();
  });
}

// ---------- Μετακίνηση επιλεγμένου στοιχείου με το δάχτυλο ----------
// Μετά την τοποθέτηση, η υπογραφή (ή εικόνα, σφραγίδα, σχόλιο) είναι επιλεγμένη. Η επιφάνεια της σελίδας
// έχει «touch-action: pan» για να κυλάει, και ο Chrome αγνοεί το touch-action σε στοιχεία μέσα σε SVG.
// Έτσι, όταν έσερνες την υπογραφή, το Android άρχιζε να κυλάει τη σελίδα και ακύρωνε τη μετακίνηση μετά
// από λίγα pixel. Λύση: ένα αόρατο HTML «πιάσιμο» (foreignObject) με «touch-action: none» ακριβώς πάνω από το
// επιλεγμένο στοιχείο. Τα γεγονότα του περνούν κανονικά στη μηχανή (στο ίδιο SVG), οπότε το στοιχείο
// μετακινείται ή αλλάζει μέγεθος. Η υπόλοιπη σελίδα κυλάει κανονικά και με δύο δάχτυλα γίνεται μεγέθυνση.
const SVGNS = 'http://www.w3.org/2000/svg';
function placeGrab(svg) {
  const old = svg.querySelector(':scope > foreignObject.m-grab');
  const boxes = A.S.tool === 'select' && A.S.sel ? svg.querySelectorAll('g.sel .sel-box, g.sel .sel-handle') : [];
  if (!boxes.length) { old?.remove(); return; }
  const sr = svg.getBoundingClientRect();
  const k = sr.width / (svg.width.baseVal.value || sr.width) || 1;
  let x1 = Infinity, y1 = Infinity, x2 = -Infinity, y2 = -Infinity;
  for (const el of boxes) {
    const r = el.getBoundingClientRect();
    x1 = Math.min(x1, r.left); y1 = Math.min(y1, r.top); x2 = Math.max(x2, r.right); y2 = Math.max(y2, r.bottom);
  }
  const pad = 12;
  const g = [(x1 - sr.left) / k - pad, (y1 - sr.top) / k - pad, (x2 - x1) / k + 2 * pad, (y2 - y1) / k + 2 * pad].map(v => v.toFixed(1));
  if (old && old.getAttribute('x') === g[0] && old.getAttribute('y') === g[1] && old.getAttribute('width') === g[2] && old.getAttribute('height') === g[3] && svg.lastElementChild === old) return;
  old?.remove();
  const fo = document.createElementNS(SVGNS, 'foreignObject');
  fo.setAttribute('class', 'm-grab');
  fo.setAttribute('x', g[0]); fo.setAttribute('y', g[1]); fo.setAttribute('width', g[2]); fo.setAttribute('height', g[3]);
  const d = document.createElement('div');
  d.style.cssText = 'width:100%;height:100%;touch-action:none;-webkit-tap-highlight-color:transparent';
  fo.appendChild(d);
  svg.appendChild(fo);
}
let grabRaf = 0;
function syncSelTouch() {
  if (grabRaf) return;
  grabRaf = requestAnimationFrame(() => { grabRaf = 0; document.querySelectorAll('#viewer .page svg.overlay').forEach(placeGrab); });
}
function grabWatch() {
  // η μηχανή ξαναζωγραφίζει την επιφάνεια συχνά (π.χ. σε κάθε κίνηση): το «πιάσιμο» ξαναμπαίνει από πάνω
  new MutationObserver(muts => {
    if (muts.some(m => m.target.nodeType === 1 && m.target.matches?.('svg.overlay') && ![...m.addedNodes].every(n => n.classList?.contains('m-grab')))) syncSelTouch();
  }).observe($('#viewer'), { childList: true, subtree: true });
}

// ---------- Κατασκευή ----------
function build() {
  const app = $('#app');
  // Αρχική
  const tabBtns = [['home', 'home', 'Αρχική'], ['files', 'file', 'Αρχεία'], ['tools', 'tools', 'Εργαλεία']].map(([k, i, l]) => `<button data-tab="${k}" class="${k === 'home' ? 'on' : ''}"><span>${sv(i, 22)}</span>${l}</button>`).join('');
  const maker = `<button class="m-maker-line" data-a="about">Papyros · δημιουργός <b>Babis-Marios Papadopoulos</b></button>`;
  app.appendChild(h(`<section id="m-home" class="m-home">
    <nav class="m-rail" aria-label="Ενότητες"><span class="m-logo">P</span>${tabBtns}<span class="grow"></span><button data-a="settings"><span>${sv('settings', 22)}</span>Ρυθμίσεις</button></nav>
    <div class="m-hmain">
      <header class="m-bar m-hbar"><span class="m-logo">P</span><b class="m-brand">Papyros</b><span class="grow"></span>
        <button class="m-ib" data-a="settings" aria-label="Ρυθμίσεις">${sv('settings')}</button></header>
      <div class="m-scroll" data-tabpane="home">
        <div id="m-upd-banner" class="m-upd hidden"></div>
        <div class="m-htop"><b class="m-tbrand">Papyros</b>
          <label class="m-search m-hsearch">${sv('search', 20)}<input id="m-hq" placeholder="Αναζήτηση σε αρχεία και εργαλεία" aria-label="Αναζήτηση σε αρχεία, εργασίες και εργαλεία"></label></div>
        <div id="m-hres" class="hidden"></div>
        <div id="m-hnormal" class="m-hnormal">
          <div id="m-hero" class="m-hero"><div id="m-inbox"></div><div id="m-cont"></div></div>
          <div class="m-opens">
            <button class="m-open" data-a="open">${sv('folder', 24)}<span class="m-open-t"><b>Άνοιγμα αρχείου</b><span class="m-tags"><i>PDF</i><i>WORD</i><i>EXCEL</i><i>PPT</i><i>DXF</i><i>JPG</i></span></span></button>
            <button class="m-side" data-a="scan">${sv('camera', 21)}Σάρωση</button>
            <button class="m-side" data-a="downloads">${sv('download', 21)}Λήψεις</button>
          </div>
          <div class="m-sec"><h2>Εργαλεία</h2><button data-a="alltools">Όλα τα εργαλεία ›</button></div>
          <div class="m-qtools" id="m-qtools"></div>
          <div class="m-qnote"><span><i>${sv('star', 13)}</i>Τα 2 τελευταία τα διαλέγεις εσύ</span><button data-a="quick">${sv('edit', 14)}Αλλαγή</button></div>
          <div class="m-sec"><h2>Έτοιμες εργασίες</h2><button data-a="alltasks">Όλες ›</button></div>
          <div class="m-tasks" id="m-tasks"></div>
          <button class="m-dash" data-a="newtask">${sv('plus', 18)}Φτιάξε δική σου εργασία</button>
          <div class="m-phone-only"><div class="m-sec" id="m-rhead"><h2>Πρόσφατα</h2><button data-a="allfiles">Όλα ›</button></div><div id="m-rgroups"></div></div>
        </div>
        <div class="grow"></div>
        ${maker}
      </div>
      <div class="m-scroll hidden" data-tabpane="files">
        <h1 class="m-tabh">Αρχεία</h1>
        <div class="m-opens m-opens-files">
          <button class="m-open" data-a="open">${sv('folder', 24)}<span class="m-open-t"><b>Από το κινητό</b><span class="m-tags"><i>PDF</i><i>WORD</i><i>EXCEL</i><i>PPT</i><i>DXF</i><i>JPG</i></span></span></button>
          <button class="m-side" data-a="downloads">${sv('download', 21)}Λήψεις</button>
          <button class="m-side" data-a="images">${sv('image', 21)}Εικόνες σε PDF</button>
        </div>
        <div id="m-inbox-files"></div>
        <div id="m-recent"></div>
        <div class="m-tip" id="m-tip">Συμβουλή: πάτα ένα PDF, Word, Excel ή PowerPoint στο κινητό και διάλεξε «Άνοιγμα με → Papyros». Από το Gmail: «Κοινοποίηση → Papyros».</div>
        <button class="m-maker-line" data-a="blank">${sv('plus', 16)} Νέο κενό PDF</button>
      </div>
      <div class="m-scroll hidden" data-tabpane="tools"><h1 class="m-tabh">Εργαλεία</h1><div id="m-tools-home"></div></div>
      <nav class="m-tabbar" aria-label="Ενότητες">${tabBtns}</nav>
    </div>
    <aside class="m-haside"><div class="m-sec"><h2>Πρόσφατα</h2><button data-a="allfiles">Όλα ›</button></div><div id="m-aside-list" class="m-aside-list"></div>
      <div class="grow"></div>${maker}</aside>
  </section>`));
  $('#m-hq').addEventListener('input', e => homeSearch(e.target.value));
  document.querySelectorAll('#m-home [data-tab]').forEach(b => b.addEventListener('click', () => setHomeTab(b.dataset.tab)));
  $('#m-home').addEventListener('click', e => {
    const t = e.target.closest('[data-task]');
    if (t && t.closest('#m-tasks')) { startTask(t.dataset.task); return; }
    const q = e.target.closest('#m-qtools [data-c]');
    if (q) pickTool(q.dataset.c, false);
  });
  // πάνω μπάρα εγγράφου
  app.insertBefore(h(`<header id="m-top" class="m-bar m-top">
    <button class="m-ib" data-a="back" aria-label="Πίσω">${sv('back', 24)}</button>
    <div class="m-title"><b id="m-name"></b><small id="m-sub"></small></div>
    <button class="m-ib m-show-mode" data-a="undo" aria-label="Αναίρεση">${sv('undo')}</button>
    <button class="m-ib m-show-mode" data-a="redo" aria-label="Επανάληψη">${sv('redo')}</button>
    <button class="m-ib m-hide-mode" data-a="search" aria-label="Αναζήτηση">${sv('search')}</button>
    <button class="m-ib" data-a="save" aria-label="Αποθήκευση">${sv('save')}<i class="m-dot"></i></button>
    <button class="m-ib m-hide-mode" data-a="menu" aria-label="Μενού">${sv('more')}</button>
  </header>`), $('#workspace'));
  // κάτω μπάρα
  app.appendChild(h(`<nav id="m-nav" class="m-nav" aria-label="Εργαλεία">
    <button data-a="pages">${sv('pages', 24)}<span>Σελίδες</span></button>
    <button data-a="comment">${sv('comment', 24)}<span>Σχόλια</span></button>
    <button data-a="sign">${sv('sign', 24)}<span>Υπογραφή</span></button>
    <button data-a="edit">${sv('edit', 24)}<span>Επεξεργασία</span></button>
    <button data-a="tools">${sv('grid', 24)}<span>Εργαλεία</span></button>
  </nav>`));
  app.appendChild(h(`<nav id="m-tsel" class="m-tsel" aria-label="Επιλογή κειμένου">
    <div class="m-tsel-t" id="m-tsel-t" aria-live="polite"></div>
    <div class="m-tsel-b">
      <button data-ts="copy">${sv('copy', 22)}<span>Αντιγραφή</span></button>
      <button data-ts="page">${sv('pages', 22)}<span>Όλη η σελίδα</span></button>
      <button data-ts="find">${sv('search', 22)}<span>Αναζήτηση</span></button>
      <button data-ts="done">${sv('check', 22)}<span>Τέλος</span></button>
    </div>
  </nav>`));
  $('.main').appendChild(h(`<button id="m-pill" class="m-pill" aria-label="Πήγαινε σε σελίδα"></button>`));
  $('#m-pill').addEventListener('click', () => goToPage());
  document.body.appendChild(h(`<div id="m-scrim" class="m-scrim"></div>`));
  document.body.appendChild(h(`<section id="m-settings" class="m-settings hidden" aria-label="Ρυθμίσεις"></section>`));

  const act = {
    settings: openSettings, about: () => aboutScreen(), open: () => openPicker(), downloads: () => openPicker({ initial: 'downloads' }),
    alltools: () => setHomeTab('tools'), allfiles: () => setHomeTab('files'), quick: () => quickSheet(), alltasks: () => tasksSheet(), newtask: () => taskEditor(), scan: () => startScan(scanApi()), images: () => A.cmd('images-to-pdf'),
    combine: () => A.cmd('combine'), blank: () => A.cmd('new-blank'),
    back: () => onBack(), undo: () => A.cmd('undo'), redo: () => A.cmd('redo'), search: () => A.cmd('find'), save: () => A.save(false),
    menu: () => menuSheet(),
    pages: () => (wide() ? toggleDock() : openDrawer('pane-pages')),
    comment: () => A.setTool('highlight'), sign: () => A.setTool('sign'), edit: () => A.setTool('edittext'), tools: () => toolsSheet(),
  };
  document.addEventListener('click', e => {
    const b = e.target.closest('#m-home [data-a], #m-top [data-a], #m-nav [data-a]');
    if (b && act[b.dataset.a]) act[b.dataset.a]();
  });
  $('#m-scrim').addEventListener('click', () => closeDrawer());
  // πάτημα σε σελίδα/στοιχείο του συρταριού → κλείσιμο (στο κινητό)
  $('.sidebar').addEventListener('click', e => {
    if (wide()) return;
    if (e.target.closest('.thumb') && !e.target.closest('.thumb input') || e.target.closest('#outline a, #outline .ol-item, #outline button.ol, #comments .c-item')) setTimeout(() => closeDrawer(), 120);
  });
}
// Η γραμμή «Σχόλια / Επεξεργασία»: τα εργαλεία σε μία σειρά που κυλά, οι ιδιότητες (χρώμα, πάχος) από κάτω
function wrapModebar() {
  const bar = $('#modebar');
  const fix = () => {
    const loose = [...bar.children].filter(c => c.matches('.tool, [data-act]'));
    if (!loose.length) return;
    let w = bar.querySelector(':scope > .m-mtools');
    if (!w) { w = document.createElement('div'); w.className = 'm-mtools'; bar.prepend(w); }
    for (const c of loose) w.appendChild(c);
    const done = w.querySelector('[data-act=done]');
    if (done) w.appendChild(done);
  };
  new MutationObserver(fix).observe(bar, { childList: true });
  fix();
}
// ό,τι χρειάζεται η σάρωση από το κέλυφος
function scanApi() { return { A, sheet, actionSheet, pushBack, sv, h, kv, toast, busy }; }
function toggleDock() { document.body.classList.toggle('m-dock-off'); kv.set('mDock', document.body.classList.contains('m-dock-off') ? '0' : '1'); }

function update() {
  const S = A.S;
  const doc = !!S.pages.length && !$('#workspace').classList.contains('hidden');
  document.body.classList.toggle('m-doc', doc);
  $('#m-name').textContent = S.fileName || '';
  $('#m-sub').textContent = S.pages.length ? `Σελίδα ${S.current + 1} από ${S.pages.length}` : '';
  $('#m-pill').textContent = S.pages.length ? `${S.current + 1} / ${S.pages.length}` : '';
  $('#m-top').classList.toggle('dirty', !!S.dirty);
  const mode = A.modeOf(S.tool);
  document.body.classList.toggle('m-mode', !!mode || S.tool === 'sign');
  document.body.dataset.mtool = S.tool;
  document.querySelectorAll('#m-nav [data-a]').forEach(b => b.classList.toggle('on',
    (b.dataset.a === 'comment' && mode === 'comment') || (b.dataset.a === 'edit' && mode === 'edit') || (b.dataset.a === 'sign' && S.tool === 'sign')));
  if (!doc) { closeDrawer(); renderHome(); }
  renderFlowBar();
  syncAwake();
  if (S.tool !== 'textsel' && TS) clearSel();
  syncSelBar();
}

export function initMobile(api) {
  A = api;
  window.__dxfEnv = { pushBack, share: (files, title) => shareFiles(files, title) };
  initFlows({ A, sv, h, kv, toast, busy, pushBack, sheet, actionSheet, relTime, meta, openRecent, openDrawer, closeDrawer, recentItems, fileIcon, markSigned, renderHome, startScan: (o) => startScan({ ...scanApi(), ...(o || {}) }) });
  document.body.classList.add('m');
  // στο κινητό: κλασική εμφάνιση, απλά εικονίδια (οι υπόλοιπες εμφανίσεις είναι για τα Windows)
  kv.set('look', 'classic');
  A.applyAppearance();
  // πρώτη φορά: το θέμα ακολουθεί το κινητό
  if (kv.get('mInit') !== '1') { kv.set('mInit', '1'); kv.set('theme', 'system'); A.applyTheme('system'); }
  if (kv.get('mDock') === '0') document.body.classList.add('m-dock-off');
  if (kv.get('showSidebar') === '0') kv.set('showSidebar', '1');
  $('#app').classList.remove('no-sidebar');
  applyLookPrefs();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => setTimeout(applyLookPrefs, 50));
  build();
  wrapModebar();
  gestures();
  textSelection();
  grabWatch();
  onBackButton(() => onBack());
  // παρακολούθηση οθόνης (αρχική ↔ έγγραφο)
  new MutationObserver(() => { update(); if (document.body.classList.contains('m-doc')) onDocShown(); else resumeKey = null; })
    .observe($('#workspace'), { attributes: true, attributeFilter: ['class'] });
  new MutationObserver(() => { if (!document.body.classList.contains('m-doc')) onDocClosedFlow(); }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
  A.on(w => {
    if (w === 'selection' || w === 'tool' || w === 'anns' || w === 'anns-changed') syncSelTouch();
    if (TS && (w === 'zoom' || w === 'pages' || w === 'doc')) requestAnimationFrame(reattachSel);
    if (w === 'pages' || w === 'doc' || w === 'dirty' || w === 'tool' || w === 'current') update();
    if (w === 'dirty' && !A.S.dirty && A.S.filePath && hasPapyrosSign()) markSigned();
    if (w === 'current') rememberPos();
    if (w === 'lang') { renderHome(); }
  });
  update();
  if (document.body.classList.contains('m-doc')) onDocShown();
  setTimeout(() => welcome(false), 400);
  initUpdates({ A, sheet, pushBack, sv, h, kv, toast });
  window.addEventListener('papyros-inbox', () => { if (!document.body.classList.contains('m-doc')) { setHomeTab('home'); renderHome(); } });
  refreshDynamic();
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refreshDynamic(); });
  window.__mobile = { openSettings, shareSheet, menuSheet, toolsSheet, goToPage, openDrawer, closeDrawer, welcome, aboutScreen, startScan: () => startScan(scanApi()), startFlow, startTask, taskEditor, sendScreen, setHomeTab, renderHome, quickSheet, tasksSheet };
  void Win; void fmtBytes;
}
