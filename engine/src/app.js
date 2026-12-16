// Papyros PDF — κύρια λογική διεπαφής.
import { ico, setIconStyle, ICON_STYLES } from './icons.js';
import { isDesktop, IO, Win, kv } from './platform.js';
import {
  S, emit, on, uid, loadSource, proxyOf, pagesFromSource, makeBlankPdf, imagesToPdf,
  undo, redo, pushHistory, setDirty, fmtBytes, viewportOf, BOX_TYPES, fitTextBox, escapeXml, measureValue,
  tabs, tabState, stashActive, activateTab, freshDocState, keyOf,
} from './core.js';
import {
  initViewer, layout, setZoom, applyFit, scrollToPage, selectedAnn, setSelection, deleteSelected,
  copySelected, pasteClipboard, finishEditing, isEditingText, focusEditor, redrawPage, runSearch, gotoSearch,
  clearSearch, setPending, refreshEditor, setViewMode, navigate, selectedAnns, moveSelectedBy, cancelDraft, finishDraft, clipboardPayload, pasteExternal, viewOf,
} from './viewer.js';
import { initSidebar, rotatePages, deletePages, duplicatePages, moveSelected, selectedPageIds, markSelected } from './sidebar.js';
import { docxToPdf, isDocxName, isDocName, looksDocx } from './docx-import.js';
import { xlsxToPdf, pptxToPdf, isXlsxName, isPptxName, isOldOfficeName, officeKind } from './office-import.js';
import { buildPdf, COMPRESS_LEVELS, rasterizePdf, renderPdfPages, toDocx, toText } from './save.js';
import { toast, modal, confirmBox, askPassword, busy, signatureDialog, stampDialog, fileToDataUrl, loadImg } from './dialogs.js';
import {
  propertiesDialog, securityDialog, pageNumbersDialog, headerFooterDialog, watermarkDialog, batesDialog,
  cropRequest, clearCrop, compareDialog, presentation, readAloud, isReading, settingsDialog,
} from './doctools.js';
import { applyLang, tr } from './i18n.js';
import { checkForUpdates, installPendingOnExit, updatesDialog, APP_VERSION, IS_STORE } from './updater.js';
import { applyAppearance, appearanceDialog, iconStylesDialog } from './appearance.js';
import { firstRun, openDefaultApps, welcomeDialog } from './firstrun.js';
import { aboutDialog, licenseDialog } from './about.js';
import { linkRequest, fieldRequest, searchRedactDialog, backgroundDialog } from './extras.js';
import { exportExcel as _xl, exportPptx as _pp, ocrDialog as _ocr } from './convert.js';
import { gapRequest, pageBreakRequest } from './reflow.js';
import { openOrganizer, organizerOpen } from './organize.js';
import { scanDialog } from './scan.js';
import { imageToDxf, pdfToDxf } from './dxf-ui.js';
import { dxfToPdf, isDxfName, looksDxf } from './dxf.js';
import { combineDialog, cropDialog, autoLinks, nupDialog, bookletDialog, detectFields, commentsSummary, layersDialog, readingColorsDialog, setReading } from './features.js';
import { BUILTIN, systemFonts, loadSystemFonts, recentFonts, addRecentFont, cssFamily, fontLabel } from './fonts.js';

const $ = s => document.querySelector(s);
const IMG_EXT = ['png', 'jpg', 'jpeg', 'webp', 'bmp', 'gif'];
const extOf = n => (n.split('.').pop() || '').toLowerCase();
const baseName = n => (n || 'έγγραφο').replace(/\.[^.]+$/, '');

// ---------- Είσοδος / Έξοδος αρχείων ----------
const F_PDF = [{ name: 'PDF', extensions: ['pdf'] }];
const F_OPEN = [{ name: 'PDF, Office, DXF και εικόνες', extensions: ['pdf', 'docx', 'xlsx', 'pptx', 'dxf', ...IMG_EXT] }, { name: 'PDF', extensions: ['pdf'] }, { name: 'Office', extensions: ['docx', 'xlsx', 'pptx'] }, { name: 'Σχέδια DXF', extensions: ['dxf'] }, { name: 'Εικόνες', extensions: IMG_EXT }];

// ---------- Πρόσφατα ----------
function recent() { return kv.getJSON('recent', []); }
function addRecent(path, name) {
  if (!path) return;
  const r = recent().filter(x => x.path !== path);
  r.unshift({ path, name, t: Date.now() });
  kv.setJSON('recent', r.slice(0, 12));
}

// ---------- Έγγραφο ----------
function resetDoc() {
  for (const s of S.sources) try { s.pdf.destroy(); } catch { }
  const z = { zoom: S.zoom, fit: S.fit };
  Object.assign(S, freshDocState(), z);
  setDirty(false);
}

// ---------- Καρτέλες ----------
function newTab() {
  finishEditing();
  stashActive();
  const t = { id: uid('t'), doc: null };
  tabs.push(t);
  activateTab(t.id);
  renderTabs();
  return t;
}
function ensureTabForOpen() {
  if (!tabs.length) return newTab();
  if (S.pages.length) return newTab();
  return tabs.find(t => t.id === tabState.active);
}
async function switchTab(id) {
  if (id === tabState.active) return;
  finishEditing();
  S.scroll = document.querySelector('#viewer').scrollTop;
  stashActive();
  activateTab(id);
  closeSearch();
  renderTabs();
  if (!S.pages.length) { emit('pages'); emit('doc'); showStart(); return; }
  showDoc();
  emit('pages'); emit('doc'); emit('selection'); emit('dirty'); emit('zoom');
  requestAnimationFrame(() => { document.querySelector('#viewer').scrollTop = S.scroll || 0; });
}
async function closeTab(id) {
  if (id !== tabState.active) await switchTab(id);
  if (S.dirty && !(await confirmDiscard())) return false;
  for (const s of S.sources) try { s.pdf.destroy(); } catch { }
  const i = tabs.findIndex(t => t.id === id);
  tabs.splice(i, 1);
  if (!tabs.length) { const t = { id: uid('t'), doc: null }; tabs.push(t); }
  const next = tabs[Math.min(i, tabs.length - 1)];
  tabState.active = null;
  activateTab(next.id);
  renderTabs();
  if (!S.pages.length) { emit('pages'); emit('doc'); showStart(); }
  else { showDoc(); emit('pages'); emit('doc'); emit('selection'); emit('dirty'); }
  return true;
}
function renderTabs() {
  const bar = $('#tabbar');
  if (!bar) return;
  stashActive();
  bar.innerHTML = tabs.map(t => {
    const d = t.id === tabState.active ? S : (t.doc || {});
    const name = d.fileName || 'Νέα καρτέλα';
    return `<div class="tab-item ${t.id === tabState.active ? 'on' : ''}" data-id="${t.id}" title="${escapeXml(d.filePath || name)}"><span class="tab-name">${d.dirty ? '● ' : ''}${escapeXml(name)}</span><button class="tab-x" data-x="${t.id}" aria-label="Κλείσιμο καρτέλας">✕</button></div>`;
  }).join('') + `<button class="tab-new" title="Νέα καρτέλα (Ctrl+T)" aria-label="Νέα καρτέλα">+</button>`;
  bar.querySelectorAll('.tab-item').forEach(el => el.addEventListener('click', e => { if (!e.target.closest('.tab-x')) switchTab(el.dataset.id); }));
  bar.querySelectorAll('.tab-item').forEach(el => el.addEventListener('auxclick', e => { if (e.button === 1) closeTab(el.dataset.id); }));
  bar.querySelectorAll('.tab-x').forEach(b => b.addEventListener('click', e => { e.stopPropagation(); closeTab(b.dataset.x); }));
  bar.querySelector('.tab-new').addEventListener('click', () => { newTab(); emit('pages'); emit('doc'); showStart(); });
  bar.classList.toggle('hidden', tabs.length < 2 && !S.pages.length);
}

async function sourcesFromFiles(files) {
  const out = [];
  const imgs = files.filter(f => IMG_EXT.includes(extOf(f.name)));
  for (const f of files) {
    if (extOf(f.name) === 'pdf' || (!IMG_EXT.includes(extOf(f.name)) && looksPdf(f.data))) {
      try { out.push(await loadSource(f.data, f.name, askPassword)); }
      catch (e) { if (!e?.cancelled) toast(`Δεν ήταν δυνατό το άνοιγμα του «${f.name}»: ${e?.message || e}`, 'error', 6000); }
    } else if (isDxfName(f.name) || (!IMG_EXT.includes(extOf(f.name)) && looksDxf(f.data))) {
      // σχέδιο CAD (.dxf): μετατροπή σε PDF
      try {
        busy('Άνοιγμα του σχεδίου DXF…');
        const r = await dxfToPdf(f.data, { title: baseName(f.name) });
        out.push(await loadSource(r.bytes, baseName(f.name) + '.pdf'));
        if (r.skipped) toast(`Το σχέδιο άνοιξε. ${r.skipped} στοιχεία (π.χ. 3D, εικόνες) δεν εμφανίζονται.`, 'info', 6000);
      } catch (e) { toast(`Δεν ήταν δυνατό το άνοιγμα του «${f.name}»: ${e?.message || e}`, 'error', 6000); }
    } else if (isXlsxName(f.name) || isPptxName(f.name) || (!IMG_EXT.includes(extOf(f.name)) && ['xlsx', 'pptx'].includes(officeKind(f.data)))) {
      // Excel / PowerPoint: μετατροπή σε PDF
      const kind = isXlsxName(f.name) ? 'xlsx' : isPptxName(f.name) ? 'pptx' : officeKind(f.data);
      try {
        busy(kind === 'xlsx' ? 'Μετατροπή του Excel…' : 'Μετατροπή της παρουσίασης…');
        const pdf = await (kind === 'xlsx' ? xlsxToPdf : pptxToPdf)(f.data, { title: baseName(f.name) });
        out.push(await loadSource(pdf, baseName(f.name) + '.pdf'));
      } catch (e) { toast(`Δεν ήταν δυνατό το άνοιγμα του «${f.name}»: ${e?.message || e}`, 'error', 6000); }
    } else if (isOldOfficeName(f.name)) {
      toast(`Το «${f.name}» είναι παλιό αρχείο Office. Άνοιξέ το στο Excel ή στο PowerPoint και αποθήκευσέ το ως .xlsx ή .pptx.`, 'warn', 8000);
    } else if (isDocxName(f.name) || (!IMG_EXT.includes(extOf(f.name)) && looksDocx(f.data))) {
      // Word (.docx): μετατροπή σε PDF
      try {
        busy('Μετατροπή του εγγράφου Word…');
        const pdf = await docxToPdf(f.data, { title: baseName(f.name) });
        out.push(await loadSource(pdf, baseName(f.name) + '.pdf'));
      } catch (e) { toast(`Δεν ήταν δυνατό το άνοιγμα του «${f.name}»: ${e?.message || e}`, 'error', 6000); }
    } else if (isDocName(f.name)) {
      toast(`Το «${f.name}» είναι παλιό αρχείο Word (.doc). Άνοιξέ το στο Word και αποθήκευσέ το ως .docx, και μετά άνοιξέ το εδώ.`, 'warn', 8000);
    } else if (!IMG_EXT.includes(extOf(f.name))) {
      toast(`Το «${f.name}» δεν είναι PDF, αρχείο Office, σχέδιο DXF ή εικόνα.`, 'warn', 6000);
    }
  }
  if (imgs.length) {
    const bytes = await imagesToPdf(imgs);
    out.push(await loadSource(bytes, imgs.length === 1 ? baseName(imgs[0].name) + '.pdf' : 'Εικόνες.pdf'));
  }
  return out;
}
function looksPdf(d) { return d && d[0] === 0x25 && d[1] === 0x50 && d[2] === 0x44 && d[3] === 0x46; }

async function openFiles(files, { replace = true } = {}) {
  if (!files || !files.length) return;
  if (replace) ensureTabForOpen();
  busy('Άνοιγμα…');
  try {
    if (replace) resetDoc();
    const srcs = await sourcesFromFiles(files);
    if (!srcs.length) return;
    for (const s of srcs) S.pages.push(...pagesFromSource(s));
    const firstPdf = files.find(f => extOf(f.name) === 'pdf');
    if (replace) {
      const single = files.length === 1 && firstPdf;
      S.filePath = single ? firstPdf.path : null;
      S.fileName = single ? firstPdf.name : (firstPdf ? baseName(firstPdf.name) + ' (συνένωση).pdf' : srcs[0].name);
      if (single) addRecent(firstPdf.path, firstPdf.name);
      else if (files.length === 1 && files[0].path && /\.(docx|xlsx|pptx|dxf)$/i.test(files[0].name)) addRecent(files[0].path, files[0].name);   // Office: στα πρόσφατα με το δικό του όνομα
      const enc = srcs[0]?.encrypted ? srcs[0] : null;
      S.security = enc && enc.libOk && enc.password ? { userPassword: enc.password, ownerPassword: '', permissions: undefined } : null;
      if (enc && !enc.libOk) toast('Το αρχείο είναι κλειδωμένο με τρόπο που δεν υποστηρίζεται: κατά την αποθήκευση οι σελίδες του θα γίνουν εικόνες.', 'warn', 7000);
      else if (S.security) toast('Το αρχείο έχει κωδικό. Ο ίδιος κωδικός θα διατηρηθεί στην αποθήκευση (αλλαγή από Εργαλεία → Προστασία).', 'info', 6000);
      setDirty(files.length > 1 || !firstPdf);
      const df = kv.get('defaultFit') || 'width';
      S.fit = df === '100' ? null : df;
      if (df === '100') S.zoom = 1;
    }
    showDoc();
    emit('pages');
    emit('doc');
    emit('selection');
    if (replace) { applyFit(); scrollToPage(0); }
    renderTabs();
  } finally { busy(null); }
}

async function insertFiles(files, at) {
  if (!files || !files.length) return;
  busy('Εισαγωγή…');
  try {
    const srcs = await sourcesFromFiles(files);
    if (!srcs.length) return;
    pushHistory();
    const add = srcs.flatMap(pagesFromSource);
    S.pages.splice(at, 0, ...add);
    emit('pages');
    scrollToPage(at);
    toast(`Προστέθηκαν ${add.length} σελίδες`, 'ok');
  } finally { busy(null); }
}

async function replacePages() {
  if (!S.pages.length) return;
  const ids = selectedPageIds();
  const files = await IO.open({ multi: false, filters: F_PDF });
  if (!files?.length) return;
  busy('Άνοιγμα…');
  let src;
  try { [src] = await sourcesFromFiles(files); } finally { busy(null); }
  if (!src) return;
  const n = src.proxies.length;
  const r = await modal({
    title: 'Αντικατάσταση σελίδων',
    body: `<p>Θα αντικατασταθούν <b>${ids.length}</b> ${ids.length === 1 ? 'σελίδα' : 'σελίδες'} (οι επιλεγμένες) με σελίδες από το «${escapeXml(files[0].name)}», που έχει ${n} σελίδες.</p>
      <label class="row">Από τη σελίδα <input type="number" class="input small" id="from" min="1" max="${n}" value="1"></label>`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Αντικατάσταση', primary: true, value: api => Math.max(1, Math.min(n, +api.el.querySelector('#from').value || 1)) }],
  });
  if (!r) return;
  pushHistory();
  const fresh = pagesFromSource(src).slice(r - 1, r - 1 + ids.length);
  let k = 0;
  S.pages = S.pages.map(p => (ids.includes(p.id) && k < fresh.length) ? fresh[k++] : p);
  S.selPages = new Set(fresh.map(p => p.id));
  emit('pages');
  toast(`Αντικαταστάθηκαν ${k} σελίδες`, 'ok');
}

async function newBlank() {
  ensureTabForOpen();
  resetDoc();
  const src = await loadSource(await makeBlankPdf(), 'Νέο έγγραφο.pdf');
  S.pages = pagesFromSource(src);
  S.fileName = 'Νέο έγγραφο.pdf';
  setDirty(true);
  showDoc(); emit('pages'); emit('doc'); applyFit();
}

async function insertBlankPage() {
  if (!S.pages.length) return newBlank();
  const ref = S.pages[S.current];
  const vp = viewportOf(ref, 1);
  const src = await loadSource(await makeBlankPdf(vp.width, vp.height), 'Κενή σελίδα');
  pushHistory();
  const [p] = pagesFromSource(src);
  S.pages.splice(S.current + 1, 0, p);
  emit('pages');
  scrollToPage(S.current + 1);
}

// Ενιαίο παράθυρο για μη αποθηκευμένες αλλαγές (κλείσιμο, άνοιγμα άλλου αρχείου)
let unsavedOpen = null;
function unsavedDialog(reason) {
  if (unsavedOpen) return unsavedOpen;
  const name = escapeXml(S.fileName || 'Χωρίς τίτλο');
  const what = reason === 'close' ? 'πριν κλείσεις το Papyros' : 'πριν συνεχίσεις';
  const n = S.history.length;
  unsavedOpen = modal({
    title: '',
    width: 440,
    cls: 'alert',
    body: `<div class="alert-wrap">
        <div class="alert-icon">${ico('Save', 26)}</div>
        <div class="alert-text">
          <h3>Αποθήκευση αλλαγών;</h3>
          <p>Το έγγραφο <b>${name}</b> έχει ${n === 1 ? 'μία αλλαγή που δεν έχει αποθηκευτεί' : (n > 1 ? n + ' αλλαγές' : 'αλλαγές') + ' που δεν έχουν αποθηκευτεί'}. Θέλεις να τις αποθηκεύσεις ${what};</p>
        </div>
      </div>`,
    buttons: [
      { label: 'Χωρίς αποθήκευση', value: 'discard', danger: true, left: true },
      { label: 'Άκυρο', value: 'cancel' },
      { label: 'Αποθήκευση', value: 'save', primary: true },
    ],
  }).then(r => { unsavedOpen = null; return r || 'cancel'; });
  return unsavedOpen;
}

async function confirmDiscard() {
  const r = await unsavedDialog('switch');
  if (r === 'save') return await save();
  return r === 'discard';
}

async function confirmCloseWindow() {
  finishEditing();
  stashActive();
  for (const t of [...tabs]) {
    const dirty = t.id === tabState.active ? S.dirty : t.doc?.dirty;
    if (!dirty) continue;
    await switchTab(t.id);
    const r = await unsavedDialog('close');
    if (r === 'save') { if (!(await save(false))) return; }
    else if (r !== 'discard') return;
  }
  await installPendingOnExit(); // αθόρυβη ενημέρωση, αν υπάρχει έτοιμη
  Win.exit();
}

async function closeDoc() { await closeTab(tabState.active); }
async function closeOthers() {
  stashActive();
  const keep = tabState.active;
  for (const t of [...tabs]) { if (t.id !== keep) { if (!(await closeTab(t.id))) return; } }
  if (tabState.active !== keep && tabs.some(t => t.id === keep)) await switchTab(keep);
}
async function recentDialog() {
  const r = recent();
  if (!r.length) { toast('Δεν υπάρχουν πρόσφατα αρχεία', 'info'); return; }
  const pick = await modal({
    title: 'Πρόσφατα αρχεία', width: 560,
    body: `<div class="recent-list">${r.map((x, i) => `<button class="recent-item" data-i="${i}">${ico('FileText', 16)}<span>${escapeXml(x.name)}</span><small>${escapeXml(x.path)}</small></button>`).join('')}</div>`,
    onOpen: api => api.el.querySelectorAll('.recent-item').forEach(b => b.addEventListener('click', () => api.close(+b.dataset.i + 1))),
    buttons: [{ label: 'Καθαρισμός λίστας', value: 'clear', left: true }, { label: 'Κλείσιμο', value: null }],
  });
  if (pick === 'clear') { kv.setJSON('recent', []); return; }
  if (!pick) return;
  const it = r[pick - 1];
  try { const f = await IO.readPath(it.path); await openFiles([f]); }
  catch { toast('Το αρχείο δεν βρέθηκε', 'error'); kv.setJSON('recent', recent().filter(x => x.path !== it.path)); }
}
function organizerCtx() {
  return {
    blankPages: async ref => { const vp = viewportOf(ref, 1); const src = await loadSource(await makeBlankPdf(vp.width, vp.height), 'Κενή σελίδα'); return pagesFromSource(src); },
    pagesFromFiles: async () => { const f = await IO.open({ multi: true, filters: F_OPEN }); if (!f?.length) return []; busy('Άνοιγμα…'); try { return (await sourcesFromFiles(f)).flatMap(pagesFromSource); } finally { busy(null); } },
    exportPages: async pages => {
      const path = await IO.saveAs(`${baseName(S.fileName)}_σελίδες.pdf`, F_PDF);
      if (!path) return;
      busy('Εξαγωγή σελίδων…');
      try { await IO.write(path, await buildPdf({ pages, forceNew: true })); toast(`Αποθηκεύτηκαν ${pages.length} σελίδες`, 'ok'); }
      catch (e) { toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
    },
  };
}

// ---------- Αποθήκευση ----------
async function save(asNew = false) {
  if (!S.pages.length) return false;
  finishEditing();
  let path = S.filePath;
  // Android: αρχείο που ήρθε από άλλη εφαρμογή χωρίς δικαίωμα εγγραφής → αποθήκευση ως νέο αρχείο
  if (__ANDROID__ && path && !IO.canWrite(path)) path = null;
  if (asNew || !path) {
    path = await IO.saveAs(S.fileName || 'έγγραφο.pdf', F_PDF);
    if (!path) return false;
  }
  busy('Αποθήκευση…');
  try {
    const bytes = await buildPdf();
    await IO.write(path, bytes);
    if (isDesktop || __ANDROID__) {
      S.filePath = path;
      S.fileName = __ANDROID__ ? IO.nameOf(path) : path.split(/[\\/]/).pop();
      addRecent(path, S.fileName);
      if (__ANDROID__) { updateTitle(); renderTabs(); }
    }
    setDirty(false);
    toast(`Αποθηκεύτηκε (${fmtBytes(bytes.length)})`, 'ok');
    return true;
  } catch (e) {
    console.error(e);
    toast('Σφάλμα αποθήκευσης: ' + (e?.message || e), 'error', 8000);
    return false;
  } finally { busy(null); }
}

// ---------- Συμπίεση ----------
async function compressDialog() {
  if (!S.pages.length) return;
  const body = `<p>Διάλεξε επίπεδο συμπίεσης. Το αρχικό αρχείο δεν αλλάζει· το αποτέλεσμα αποθηκεύεται ως νέο αρχείο.</p>
  <div class="radio-list">${Object.entries(COMPRESS_LEVELS).map(([k, v], i) => `<label><input type="radio" name="lvl" value="${k}" ${k === 'medium' ? 'checked' : ''}> ${v.label}</label>`).join('')}</div>`;
  const lvl = await modal({ title: 'Μείωση μεγέθους αρχείου', body, buttons: [{ label: 'Άκυρο', value: null }, { label: 'Συμπίεση', primary: true, value: api => api.el.querySelector('input[name=lvl]:checked').value }] });
  if (!lvl) return;
  finishEditing();
  busy('Συμπίεση…');
  try {
    const before = (await buildPdf()).length;
    const L = COMPRESS_LEVELS[lvl];
    let bytes;
    if (L.raster) bytes = await rasterizePdf(await buildPdf(), L.dpi, L.q, (i, n) => busy(`Συμπίεση σελίδας ${i} από ${n}…`));
    else bytes = await buildPdf({ compress: lvl });
    busy(null);
    const pct = Math.round((1 - bytes.length / before) * 100);
    const ok = await modal({
      title: 'Αποτέλεσμα συμπίεσης',
      body: `<p>Πριν: <b>${fmtBytes(before)}</b><br>Μετά: <b>${fmtBytes(bytes.length)}</b> ${pct > 0 ? `(−${pct}%)` : '(δεν μίκρυνε περισσότερο)'}</p>`,
      buttons: [{ label: 'Άκυρο', value: false }, { label: 'Αποθήκευση…', value: true, primary: true }],
    });
    if (!ok) return;
    const path = await IO.saveAs(baseName(S.fileName) + (kv.get('compressSuffix') ?? '_compressed') + '.pdf', F_PDF);
    if (path) { await IO.write(path, bytes); toast('Το συμπιεσμένο αρχείο αποθηκεύτηκε', 'ok'); }
  } catch (e) { console.error(e); toast('Σφάλμα: ' + (e?.message || e), 'error'); }
  finally { busy(null); }
}

// ---------- Εξαγωγές ----------
async function exportWord() {
  if (!S.pages.length) return;
  const mode = await modal({
    title: 'Εξαγωγή σε Word', width: 480,
    body: `<div class="radio-list"><label><input type="radio" name="wm" value="layout" checked> <b>${tr('Όπως το PDF')}</b> — ${tr('κάθε γραμμή και εικόνα στη θέση της, ίδιο μέγεθος σελίδας')}</label>
      <label><input type="radio" name="wm" value="flow"> <b>${tr('Συνεχές κείμενο')}</b> — ${tr('παράγραφοι που ρέουν, εύκολο για αλλαγές')}</label></div>`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Εξαγωγή', primary: true, value: api => api.el.querySelector('input[name=wm]:checked').value }],
  });
  if (!mode) return;
  finishEditing();
  busy('Εξαγωγή σε Word…');
  try {
    const docx = await toDocx(await buildPdf(), mode);
    busy(null);
    const path = await IO.saveAs(baseName(S.fileName) + '.docx', [{ name: 'Word', extensions: ['docx'] }]);
    if (path) { await IO.write(path, docx); toast('Το αρχείο Word δημιουργήθηκε', 'ok'); }
  } catch (e) { console.error(e); toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}
async function exportText() {
  if (!S.pages.length) return;
  finishEditing();
  busy('Εξαγωγή κειμένου…');
  try {
    const txt = await toText(await buildPdf());
    busy(null);
    const path = await IO.saveAs(baseName(S.fileName) + '.txt', [{ name: 'Κείμενο', extensions: ['txt'] }]);
    if (path) { await IO.write(path, new TextEncoder().encode('﻿' + txt)); toast('Το κείμενο εξήχθη', 'ok'); }
  } catch (e) { toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}
async function exportImages() {
  if (!S.pages.length) return;
  const opts = await modal({
    title: 'Εξαγωγή σελίδων ως εικόνες',
    body: `<div class="form-grid"><label>Μορφή <select id="fmt"><option value="png">PNG</option><option value="jpg">JPG</option></select></label>
      <label>Ανάλυση <select id="dpi"><option value="96">96 dpi (οθόνη)</option><option value="150" selected>150 dpi</option><option value="300">300 dpi (εκτύπωση)</option></select></label>
      <label>Σελίδες <select id="which"><option value="all">Όλες</option><option value="sel">Επιλεγμένες (${selectedPageIds().length})</option></select></label></div>`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Εξαγωγή', primary: true, value: api => ({ fmt: api.el.querySelector('#fmt').value, dpi: +api.el.querySelector('#dpi').value, which: api.el.querySelector('#which').value }) }],
  });
  if (!opts) return;
  finishEditing();
  const dir = (isDesktop || __ANDROID__) ? await IO.chooseFolder() : '';
  if (dir === null) return;
  const ids = new Set(selectedPageIds());
  const pages = opts.which === 'sel' ? S.pages.filter(p => ids.has(p.id)) : S.pages;
  busy('Εξαγωγή…');
  try {
    const bytes = await buildPdf({ pages, forceNew: opts.which === 'sel' });
    const mime = opts.fmt === 'png' ? 'image/png' : 'image/jpeg';
    let count = 0;
    await renderPdfPages(bytes, opts.dpi, mime, 0.9, async (i, n, blob) => {
      busy(`Εξαγωγή σελίδας ${i} από ${n}…`);
      const name = `${baseName(S.fileName)}_σελ${String(i).padStart(3, '0')}.${opts.fmt}`;
      await IO.write(IO.join(dir, name), new Uint8Array(await blob.arrayBuffer()));
      count++;
    });
    toast(`Εξήχθησαν ${count} εικόνες`, 'ok');
  } catch (e) { toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}
async function extractSelected() {
  const ids = new Set(selectedPageIds());
  if (!ids.size) return;
  finishEditing();
  const pages = S.pages.filter(p => ids.has(p.id));
  const path = await IO.saveAs(`${baseName(S.fileName)}_σελίδες.pdf`, F_PDF);
  if (!path) return;
  busy('Εξαγωγή σελίδων…');
  try { await IO.write(path, await buildPdf({ pages, forceNew: true })); toast(`Αποθηκεύτηκαν ${pages.length} σελίδες σε νέο PDF`, 'ok'); }
  catch (e) { toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}
async function splitDialog() {
  if (!S.pages.length) return;
  const r = await modal({
    title: 'Διαχωρισμός PDF',
    body: `<div class="radio-list">
      <label><input type="radio" name="m" value="each" checked> Κάθε σελίδα σε ξεχωριστό αρχείο</label>
      <label><input type="radio" name="m" value="n"> Ανά <input type="number" id="n" min="1" value="2" class="input small"> σελίδες</label>
      <label><input type="radio" name="m" value="ranges"> Με εύρη: <input id="ranges" class="input" placeholder="π.χ. 1-3, 4-7, 8"></label></div>`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Διαχωρισμός', primary: true, value: api => ({ m: api.el.querySelector('input[name=m]:checked').value, n: +api.el.querySelector('#n').value || 1, ranges: api.el.querySelector('#ranges').value }) }],
  });
  if (!r) return;
  finishEditing();
  let groups = [];
  const N = S.pages.length;
  if (r.m === 'each') groups = S.pages.map(p => [p]);
  else if (r.m === 'n') for (let i = 0; i < N; i += r.n) groups.push(S.pages.slice(i, i + r.n));
  else {
    for (const part of r.ranges.split(/[,;]/)) {
      const m = part.trim().match(/^(\d+)\s*(?:-\s*(\d+))?$/);
      if (!m) continue;
      const a = Math.max(1, +m[1]), b = Math.min(N, +(m[2] || m[1]));
      if (a <= b) groups.push(S.pages.slice(a - 1, b));
    }
  }
  if (!groups.length) { toast('Δεν δόθηκαν έγκυρα εύρη σελίδων', 'warn'); return; }
  const dir = (isDesktop || __ANDROID__) ? await IO.chooseFolder() : '';
  if (dir === null) return;
  busy('Διαχωρισμός…');
  try {
    let k = 0;
    for (const g of groups) {
      k++;
      busy(`Δημιουργία αρχείου ${k} από ${groups.length}…`);
      const first = S.pages.indexOf(g[0]) + 1, last = S.pages.indexOf(g[g.length - 1]) + 1;
      const name = `${baseName(S.fileName)}_${first === last ? first : first + '-' + last}.pdf`;
      await IO.write(IO.join(dir, name), await buildPdf({ pages: g, forceNew: true }));
    }
    toast(`Δημιουργήθηκαν ${groups.length} αρχεία`, 'ok');
  } catch (e) { toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}

// ---------- Εκτύπωση ----------
async function printDoc() {
  if (!S.pages.length) return;
  finishEditing();
  busy('Προετοιμασία εκτύπωσης…');
  const area = $('#print-area');
  area.innerHTML = '';
  try {
    const bytes = await buildPdf();
    const urls = [];
    await renderPdfPages(bytes, 150, 'image/jpeg', 0.92, async (i, n, blob) => {
      busy(`Προετοιμασία σελίδας ${i} από ${n}…`);
      const url = URL.createObjectURL(blob);
      urls.push(url);
      const box = document.createElement('div'); box.className = 'pp';
      const img = new Image(); img.src = url; box.appendChild(img); area.appendChild(box);
    });
    const imgs = [...area.querySelectorAll('img')];
    await Promise.all(imgs.map(i => i.decode().catch(() => { })));
    for (const i of imgs) if (i.naturalWidth > i.naturalHeight * 1.02) i.parentElement.classList.add('land');
    busy(null);
    window.print();
    setTimeout(() => { area.innerHTML = ''; urls.forEach(URL.revokeObjectURL); }, 1500);
  } catch (e) { toast('Σφάλμα εκτύπωσης: ' + e.message, 'error'); } finally { busy(null); }
}

// ---------- Εργαλεία ----------
const TOOLS = [
  { id: 'select', icon: 'MousePointer2', label: 'Επιλογή & μετακίνηση', short: 'Επιλογή', key: 'v', g: 'base' },
  { id: 'textsel', icon: 'TextCursor', label: 'Επιλογή / αντιγραφή κειμένου', key: 'c', g: 'base' },
  { id: 'hand', icon: 'Hand', label: 'Χέρι (μετακίνηση προβολής)', short: 'Χέρι', key: 'h', g: 'base' },
  { id: 'edittext', icon: 'Pencil', label: 'Αλλαγή υπάρχοντος κειμένου', short: 'Αλλαγή κειμένου', key: 'e', g: 'edit' },
  { id: 'editimg', icon: 'ImageEdit', label: 'Αλλαγή εικόνων του PDF', short: 'Αλλαγή εικόνων', key: 'g', g: 'edit' },
  { id: 'text', icon: 'Type', label: 'Προσθήκη κειμένου', short: 'Νέο κείμενο', key: 't', g: 'edit' },
  { id: 'image', icon: 'Image', label: 'Προσθήκη εικόνας', short: 'Νέα εικόνα', key: 'i', g: 'edit' },
  { id: 'whiteout', icon: 'Eraser', label: 'Λευκό κάλυμμα (σβήσιμο)', short: 'Σβήσιμο', key: 'w', g: 'edit' },
  { id: 'redact', icon: 'Redact', label: 'Μαύρισμα (οριστική αφαίρεση περιεχομένου)', short: 'Μαύρισμα', key: 'x', g: 'edit' },
  { id: 'gap', icon: 'Gap', label: 'Κενό: πρόσθεσε ή κλείσε χώρο ανάμεσα σε γραμμές', short: 'Κενό', key: 'z', g: 'edit' },
  { id: 'pagebreak', icon: 'PageBreak', label: 'Αλλαγή σελίδας: ό,τι είναι από κάτω πάει σε νέα σελίδα', short: 'Αλλαγή σελίδας', key: 'p', g: 'edit' },
  { id: 'link', icon: 'Link', label: 'Σύνδεσμος', short: 'Σύνδεσμος', key: 'b', g: 'edit' },
  { id: 'note', icon: 'StickyNote', label: 'Σημείωμα', cshort: 'Σημείωμα', key: 'n', g: 'comment' },
  { id: 'highlight', icon: 'Highlighter', label: 'Επισήμανση', cshort: 'Επισήμανση', key: 'u', g: 'comment' },
  { id: 'underline', icon: 'Underline', label: 'Υπογράμμιση κειμένου', cshort: 'Υπογράμμιση', key: 'j', g: 'comment' },
  { id: 'strike', icon: 'Strike', label: 'Διακριτή διαγραφή κειμένου', cshort: 'Διαγράμμιση', key: 'q', g: 'comment' },
  { id: 'ink', icon: 'PenLine', label: 'Ελεύθερο σχέδιο', cshort: 'Σχέδιο', key: 'd', g: 'comment' },
  { id: 'rect', icon: 'Square', label: 'Ορθογώνιο', key: 'r', g: 'comment' },
  { id: 'ellipse', icon: 'Circle', label: 'Έλλειψη', key: 'o', g: 'comment' },
  { id: 'line', icon: 'Minus', label: 'Γραμμή (Shift: ευθεία)', key: 'l', g: 'comment' },
  { id: 'arrow', icon: 'MoveUpRight', label: 'Βέλος', key: 'a', g: 'comment' },
  { id: 'measure', icon: 'Ruler', label: 'Μέτρηση απόστασης', key: 'y', g: 'comment' },
  { id: 'perimeter', icon: 'Perimeter', label: 'Μέτρηση περιμέτρου (διπλό κλικ για τέλος)', key: '', g: 'comment' },
  { id: 'area', icon: 'Area', label: 'Μέτρηση εμβαδού (διπλό κλικ για τέλος)', key: '', g: 'comment' },
  { id: 'stamp', icon: 'Stamp', label: 'Σφραγίδα', cshort: 'Σφραγίδα', key: 'm', g: 'comment' },
  { id: 'sign', icon: 'Signature', label: 'Υπογραφή', key: 's', g: 'other' },
  { id: 'crop', icon: 'Crop', label: 'Περικοπή σελίδας', key: 'k', g: 'other' },
  { id: 'field', icon: 'FieldText', label: 'Πεδίο φόρμας', key: 'f', g: 'other' },
  { id: 'snapshot', icon: 'Camera', label: 'Στιγμιότυπο περιοχής (αντιγραφή ως εικόνα)', key: '', g: 'other' },
  { id: 'loupe', icon: 'ZoomIn', label: 'Μεγεθυντικός φακός', key: '', g: 'other' },
];
const toolById = id => TOOLS.find(t => t.id === id);
const modeOf = id => { const g = toolById(id)?.g; return g === 'edit' || g === 'comment' ? g : null; };

async function setTool(id) {
  finishEditing();
  if (id === 'image') {
    const files = await IO.open({ multi: false, filters: [{ name: 'Εικόνες', extensions: IMG_EXT }] });
    if (!files?.length) return;
    let url = await fileToDataUrl(new Blob([files[0].data], { type: extOf(files[0].name) === 'png' ? 'image/png' : 'image/jpeg' }));
    let img;
    try { img = await loadImg(url); } catch { toast('Το αρχείο δεν είναι εικόνα που μπορεί να ανοίξει', 'error'); return; }
    if (!['png', 'jpg', 'jpeg'].includes(extOf(files[0].name))) {
      const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
      c.getContext('2d').drawImage(img, 0, 0); url = c.toDataURL('image/png');
    }
    const k = Math.min(1, 240 / Math.max(img.width, img.height));
    setPending({ type: 'image', props: { src: url, w: img.width * k * 0.75 * 1.33, h: img.height * k * 0.75 * 1.33, opacity: 1 } });
    toast('Κάνε κλικ στη σελίδα για να τοποθετήσεις την εικόνα');
  } else if (id === 'sign') {
    const url = await signatureDialog();
    if (!url) return;
    const img = await loadImg(url);
    const w = 150, h = 150 * img.height / img.width;
    setPending({ type: 'image', props: { src: url, w, h, opacity: 1, signature: true } });
    toast('Κάνε κλικ στη σελίδα για να τοποθετήσεις την υπογραφή');
  } else if (id === 'stamp') {
    const st = await stampDialog();
    if (!st) return;
    const h = 34, w = Math.max(120, st.text.length * 12 + 24);
    setPending({ type: 'stamp', props: { text: st.text, color: st.color, w, h } });
    toast('Κάνε κλικ στη σελίδα για να τοποθετήσεις τη σφραγίδα');
  } else setPending(null);
  S.tool = id;
  if (id !== 'select') setSelection(null);
  emit('tool');
}

function tbBtn(id, icon, label, { cls = '', title = '', car = false, attrs = '' } = {}) {
  return `<button ${id ? `id="${id}"` : ''} class="tb ${cls}" title="${escapeXml(title || label)}" aria-label="${escapeXml(title || label)}" ${attrs}>${ico(icon)}${label ? `<span class="lbl">${tr(label)}</span>` : ''}${car ? '<span class="car">▼</span>' : ''}</button>`;
}
function buildToolbar() {
  const tb = $('#tools');
  const t = id => toolById(id);
  tb.innerHTML =
    tbBtn('', 'MousePointer2', 'Επιλογή', { cls: 'tool hide-sm', title: `${t('select').label} (V)`, attrs: 'data-tool="select"' }) +
    tbBtn('', 'TextCursor', '', { cls: 'tool', title: `${t('textsel').label} (C)`, attrs: 'data-tool="textsel"' }) +
    tbBtn('', 'Hand', 'Χέρι', { cls: 'tool hide-sm', title: `${t('hand').label} (H)`, attrs: 'data-tool="hand"' }) +
    '<span class="sep"></span>' +
    tbBtn('btn-editpdf', 'Pencil', 'Επεξεργασία PDF', { cls: 'keep primary-ish', title: 'Επεξεργασία PDF: αλλαγή κειμένου και εικόνων, νέο κείμενο, σβήσιμο, μαύρισμα (Ctrl+E)' }) +
    tbBtn('btn-comments', 'Comment', 'Σχόλια', { car: true, title: 'Σχόλια, επισημάνσεις, σχήματα, μετρήσεις, σφραγίδες' }) +
    tbBtn('', 'Signature', 'Υπογραφή', { cls: 'tool', title: 'Υπογραφή (S)', attrs: 'data-tool="sign"' }) +
    '<span class="sep"></span>' +
    tbBtn('btn-alltools', 'Grid', 'Όλα τα εργαλεία', { cls: 'outline keep', title: 'Όλα τα εργαλεία' });
  tb.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
  $('#btn-editpdf').addEventListener('click', () => { modeOf(S.tool) === 'edit' ? setTool('select') : setTool('edittext'); });
  $('#btn-comments').addEventListener('click', e => { e.stopPropagation(); commentsMenu(e.currentTarget); });
  $('#btn-alltools').addEventListener('click', () => allToolsDialog());
  const set = (sel, name, size) => { const el = $(sel); if (el) el.innerHTML = ico(name, size) + (el.dataset.label ? `<span class="lbl">${tr(el.dataset.label)}</span>` : ''); };
  set('#btn-open', 'FolderOpen'); set('#btn-save', 'Save'); set('#btn-print', 'Printer');
  set('#btn-undo', 'Undo2'); set('#btn-redo', 'Redo2'); set('#btn-zoom-in', 'ZoomIn'); set('#btn-zoom-out', 'ZoomOut');
  set('#btn-pg-prev', 'ChevronUp', 18); set('#btn-pg-next', 'ChevronDown', 18);
  set('#btn-search', 'Search'); set('#btn-sidebar', 'PanelLeft'); set('#btn-theme', document.documentElement.dataset.theme === 'dark' ? 'Sun' : 'Moon');
  set('#btn-fitw', 'ArrowLeftRight', 18); set('#btn-fitp', 'Maximize', 18);
  document.querySelectorAll('.side-tab').forEach(b => { b.innerHTML = ico(b.dataset.ico, 18); });
  set('#search-prev', 'ChevronUp', 18); set('#search-next', 'ChevronDown', 18); set('#search-close', 'X', 16);
  buildModebar();
}

// Δεύτερη γραμμή: εργαλεία της λειτουργίας (Επεξεργασία PDF ή Σχόλια) + ιδιότητες
let modebarFor = null;
function buildModebar() {
  const bar = $('#modebar');
  const mode = modeOf(S.tool);
  if (!mode) { bar.classList.add('hidden'); bar.innerHTML = ''; modebarFor = null; return; }
  if (modebarFor !== mode || !bar.querySelector('#mode-props')) {
    const list = TOOLS.filter(t => t.g === mode);
    const btn = t => tbBtn('', t.icon, mode === 'edit' ? t.short : (t.cshort || ''), { cls: 'tool', title: t.label + (t.key ? ` (${t.key.toUpperCase()})` : ''), attrs: `data-tool="${t.id}"` });
    bar.innerHTML = `<span class="mtitle">${tr(mode === 'edit' ? 'Επεξεργασία PDF' : 'Σχόλια')}</span>${list.map(btn).join('')}<span class="sep"></span><span id="mode-props"></span><span class="grow"></span>` +
      (mode === 'comment' ? `<button class="tb" data-act="comments-list">${ico('Comment', 18)}<span class="lbl">${tr('Λίστα σχολίων')}</span></button>` : '') +
      `<button class="tb primary" data-act="done">${tr('Τέλος')}</button>`;
    bar.querySelectorAll('.tool').forEach(b => b.addEventListener('click', () => setTool(b.dataset.tool)));
    bar.querySelector('[data-act=done]').addEventListener('click', () => setTool('select'));
    bar.querySelector('[data-act=comments-list]')?.addEventListener('click', () => cmd('comments'));
    modebarFor = mode;
  }
  bar.classList.remove('hidden');
}

function ddMenu(anchor, items, { onPick } = {}) {
  closeDd();
  const m = document.createElement('div');
  m.className = 'dd-menu'; m.id = 'dd-menu';
  m.innerHTML = items.map((it, i) => it == null ? '<hr>' : typeof it === 'string' ? `<div class="dd-cap">${tr(it)}</div>` :
    `<button data-i="${i}" class="${it.on ? 'on' : ''}">${it.icon ? ico(it.icon, 18) : ''}<span>${tr(it.label)}</span>${it.kbd ? `<kbd>${it.kbd}</kbd>` : ''}</button>`).join('');
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.min(r.left, innerWidth - m.offsetWidth - 8) + 'px';
  m.style.top = r.bottom + 4 + 'px';
  m.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { closeDd(); const it = items[+b.dataset.i]; (onPick || (x => x.run()))(it); }));
}
function closeDd() { const m = document.getElementById('dd-menu'); if (!m) return; m.remove(); if (isEditingText()) focusEditor(); }
function commentsMenu(anchor) {
  const items = TOOLS.filter(t => t.g === 'comment').map(t => ({ icon: t.icon, label: t.label.replace(/ \(.*\)$/, ''), kbd: t.key ? t.key.toUpperCase() : '', on: S.tool === t.id, run: () => setTool(t.id) }));
  ddMenu(anchor, [...items.slice(0, 4), null, ...items.slice(4, 9), null, ...items.slice(9), null, { icon: 'Comment', label: 'Λίστα σχολίων', run: () => cmd('comments') }]);
}
function zoomMenu(anchor) {
  const z = p => ({ label: p + '%', on: Math.round(S.zoom * 100) === p, run: () => { S.fit = null; setZoom(p / 100); } });
  ddMenu(anchor, [
    { icon: 'ArrowLeftRight', label: 'Προσαρμογή στο πλάτος', kbd: 'Ctrl+2', on: S.fit === 'width', run: () => cmd('fit-width') },
    { icon: 'Maximize', label: 'Ολόκληρη σελίδα', kbd: 'Ctrl+0', on: S.fit === 'page', run: () => cmd('fit-page') },
    null, ...[50, 75, 100, 125, 150, 200, 300, 400].map(z),
  ]);
}
function updateToolButtons() {
  buildModebar();
  document.querySelectorAll('.tool').forEach(b => b.classList.toggle('active', b.dataset.tool === S.tool));
  const mode = modeOf(S.tool);
  $('#btn-editpdf')?.classList.toggle('mode-on', mode === 'edit');
  const cb = $('#btn-comments');
  if (cb) {
    cb.classList.toggle('mode-on', mode === 'comment');
    const t = mode === 'comment' ? toolById(S.tool) : null;
    cb.innerHTML = ico(t ? t.icon : 'Comment') + `<span class="lbl">${tr(t ? t.label.replace(/ \(.*\)$/, '') : 'Σχόλια')}</span><span class="car">▼</span>`;
  }
}

// ---------- Μπάρα ιδιοτήτων ----------
const COLORS = ['#111111', '#e53935', '#fb8c00', '#fdd835', '#43a047', '#1e88e5', '#3949ab', '#8e24aa', '#ffffff'];
// όσο το ποντίκι είναι πατημένο πάνω σε γραμμή εργαλείων, αυτή δεν ξαναφτιάχνεται (αλλιώς το κλικ χάνεται)
let barHold = false, barPending = false;
function propsBar() {
  if (barHold) { barPending = true; return; }
  const inMode = !!modeOf(S.tool) && $('#mode-props');
  const bar = inMode ? $('#mode-props') : $('#props');
  if (inMode) { $('#props').innerHTML = ''; $('#props').classList.add('empty'); }
  const a = selectedAnn();
  const kind = a ? (a.type === 'text' && a.bg ? 'note' : a.type) : S.tool;
  const P = S.props;
  let html = '';
  const colorRow = (key, val) => `<div class="swatches" data-key="${key}">${COLORS.map(c => `<button class="sw ${c === val ? 'on' : ''}" style="background:${c}" data-c="${c}" title="${c}"></button>`).join('')}<input type="color" value="${val}" data-key="${key}" title="Άλλο χρώμα"></div>`;
  const v = (k, d) => (a ? a[k] : d);
  if (['text', 'edittext', 'note'].includes(kind)) {
    html += `<label>Μέγεθος <input type="number" min="4" max="200" step="0.5" class="input small" data-prop="size" value="${v('size', P.size)}"></label>`;
    const fk = v('font', P.font) || 'sans';
    html += `<button class="font-btn" data-act="font-pick" title="${tr('Γραμματοσειρά')}" style="font-family:'${escapeXml(cssFamily(fk))}'">${escapeXml(fontLabel(fk))}<span class="car">▼</span></button>`;
    html += `<button class="toggle ${v('bold', P.bold) ? 'on' : ''}" data-prop="bold" title="Έντονα"><b>B</b></button>`;
    html += `<button class="toggle ${v('italic', P.italic) ? 'on' : ''}" data-prop="italic" title="Πλάγια"><i>I</i></button>`;
    html += colorRow('textColor', v('color', P.textColor));
    if (kind === 'note' && a) html += `<label>Φόντο ${colorRow('bg', a.bg)}</label>`;
  } else if (['rect', 'ellipse'].includes(kind)) {
    html += colorRow('color', v('color', P.color));
    html += `<label>Πάχος <input type="range" min="0" max="12" step="0.5" data-prop="width" value="${v('width', P.width)}"></label>`;
    html += `<label class="chk"><input type="checkbox" data-prop="fillOn" ${v('fill', P.fill) ? 'checked' : ''}> Γέμισμα</label><input type="color" data-prop="fill" value="${v('fill', P.fill) || '#ffeb3b'}">`;
    html += `<label>Διαφάνεια <input type="range" min="0.1" max="1" step="0.05" data-prop="opacity" value="${v('opacity', P.opacity)}"></label>`;
  } else if (['line', 'arrow', 'ink'].includes(kind)) {
    html += colorRow('color', v('color', P.color));
    html += `<label>Πάχος <input type="range" min="0.5" max="16" step="0.5" data-prop="width" value="${v('width', P.width)}"></label>`;
    html += `<label>Διαφάνεια <input type="range" min="0.1" max="1" step="0.05" data-prop="opacity" value="${v('opacity', P.opacity)}"></label>`;
  } else if (kind === 'highlight') {
    html += `<div class="swatches" data-key="hlColor">${['#ffeb3b', '#a5d6a7', '#81d4fa', '#f48fb1', '#ffcc80'].map(c => `<button class="sw ${c === v('color', P.hlColor) ? 'on' : ''}" style="background:${c}" data-c="${c}"></button>`).join('')}</div>`;
  } else if (kind === 'whiteout') {
    html += `<span class="hint">Σύρε πάνω σε περιοχή για να την καλύψεις.</span>`;
    if (a) html += `<label>Χρώμα <input type="color" data-prop="fillW" value="${a.fill || '#ffffff'}"></label>`;
  } else if (kind === 'image') {
    if (a) html += `<label>Διαφάνεια <input type="range" min="0.1" max="1" step="0.05" data-prop="opacity" value="${a.opacity ?? 1}"></label><button class="btn" data-act="replace-img">Αντικατάσταση…</button><span class="hint">Σύρε τη γωνία για αλλαγή μεγέθους (Shift: ελεύθερα).</span>`;
  } else if (kind === 'stamp') {
    if (a) html += `<button class="btn" data-act="edit-stamp">Αλλαγή σφραγίδας</button>`;
  } else if (kind === 'underline' || kind === 'strike') {
    html += `<span class="hint">Σύρε πάνω στο κείμενο: η γραμμή «κουμπώνει» στις λέξεις.</span>`;
    if (a) html += colorRow('color', a.color);
  } else if (kind === 'measure') {
    html += `<label>Κλίμακα 1: <input type="number" class="input small" min="0.01" step="any" data-prop="measureScale" value="${a ? a.scale || 1 : S.props.measureScale || 1}"></label><span class="hint">Σύρε από σημείο σε σημείο (Shift: ευθεία). Η απόσταση δείχνεται σε πραγματικές διαστάσεις.</span>`;
  } else if (kind === 'link') {
    html += a ? `<span class="hint">${escapeXml(a.url || ('Σελίδα ' + (S.pages.findIndex(p => p.id === a.pageId) + 1)))} · Ctrl+κλικ για άνοιγμα</span>` : `<span class="hint">Σύρε ένα πλαίσιο πάνω στο σημείο που θα γίνει σύνδεσμος.</span>`;
  } else if (kind === 'field') {
    html += a ? `<span class="hint">Πεδίο «${escapeXml(a.name)}»</span>` : `<span class="hint">Σύρε ένα πλαίσιο για το νέο πεδίο φόρμας.</span>`;
  } else if (kind === 'redact') {
    html += `<span class="hint">Σύρε πάνω στο περιεχόμενο που θέλεις να εξαφανιστεί. Κατά την αποθήκευση αφαιρείται οριστικά (η σελίδα γίνεται εικόνα).</span>`;
  } else if (kind === 'crop') {
    html += `<span class="hint">Σύρε ένα πλαίσιο γύρω από το μέρος της σελίδας που θέλεις να κρατήσεις.</span><button class="btn" data-act="clear-crop">Αφαίρεση περικοπής</button>`;
  } else if (kind === 'editimg' && !a) {
    html += `<span class="hint">Κάνε κλικ σε μια εικόνα του PDF για να τη μετακινήσεις, να αλλάξεις το μέγεθος, να την αντικαταστήσεις ή να τη διαγράψεις.</span>`;
  } else if (kind === 'hand') html += '<span class="hint">Σύρε για να μετακινηθείς στο έγγραφο. (Κράτα πατημένο το Space για προσωρινό χέρι.)</span>';
  else if (kind === 'textsel') html += '<span class="hint">Επίλεξε κείμενο με το ποντίκι και πάτα Ctrl+C για αντιγραφή.</span>';
  else if (kind === 'edittext') html += '';
  else if (kind === 'select' && !a) html += '<span class="hint">Κάνε κλικ σε ένα στοιχείο για να το επιλέξεις. Διπλό κλικ σε κείμενο για επεξεργασία.</span>';
  if (S.tool === 'edittext' && !a) html = '<span class="hint">Κάνε κλικ σε μια γραμμή κειμένου του PDF για να την αλλάξεις.</span>';
  if (a) {
    html += `<span class="grow"></span><button class="btn" data-act="front" title="Μπροστά">Μπροστά</button><button class="btn" data-act="back" title="Πίσω">Πίσω</button><button class="btn danger" data-act="delete">${ico('Trash2', 15)} Διαγραφή</button>`;
  }
  bar.innerHTML = html;
  if (!inMode) bar.classList.toggle('empty', !html);
}

function applyProp(key, value, live) {
  const a = selectedAnn();
  const P = S.props;
  const map = { textColor: 'color', hlColor: 'color' };
  if (key === 'fillOn') { value = value ? (document.querySelector('[data-prop=fill]')?.value || '#ffeb3b') : null; key = 'fill'; }
  if (key === 'font' || key === 'italic') { P[key] = value; }
  if (key === 'measureScale') { P.measureScale = +value || 1; if (a && a.type === 'measure') { pushHistory(); a.scale = P.measureScale; redrawPage(S.sel.pageId); emit('anns-changed'); } return; }
  if (key === 'fillW') { if (a) { if (!live) pushHistory(); a.fill = value; redrawPage(S.sel.pageId); emit('anns-changed'); } return; }
  if (key === 'fill' && a && !a.fill && !document.querySelector('[data-prop=fillOn]')?.checked) { P.fill = null; return; }
  if (key === 'bg') { if (a) { if (!live) pushHistory(); a.bg = value; redrawPage(S.sel.pageId); emit('anns-changed'); } return; }
  if (key in P || key === 'fill') P[key] = value;
  if (key === 'color' && S.tool !== 'select') P.color = value;
  if (a) {
    const k = map[key] || key;
    if (k in a || ['fill', 'bold', 'size', 'width', 'opacity', 'color', 'font', 'italic'].includes(k)) {
      if (!live) pushHistory();
      a[k] = value;
      if (a.type === 'text') { fitTextBox(a); refreshEditor(); }
      redrawPage(S.sel.pageId);
      emit('anns-changed');
    }
  }
}

function wireProps() {
  for (const bar of [$('#props'), $('#modebar')]) wirePropsOn(bar);
  const release = () => { if (!barHold) return; setTimeout(() => { barHold = false; if (barPending) { barPending = false; propsBar(); } }, 0); };
  window.addEventListener('pointerup', release, true);
  window.addEventListener('pointercancel', release, true);
}
let liveSnap = false;
function wirePropsOn(bar) {
  // τα κουμπιά της γραμμής δεν παίρνουν την εστίαση: αλλιώς το πλαίσιο κειμένου κλείνει και η γραμμή
  // ξαναφτιάχνεται ανάμεσα στο πάτημα και το άφημα του ποντικιού, οπότε το κλικ χάνεται
  bar.addEventListener('mousedown', e => { if (e.target.closest('button')) e.preventDefault(); });
  bar.addEventListener('pointerdown', () => { barHold = true; });
  bar.addEventListener('click', async e => {
    const sw = e.target.closest('.sw');
    if (sw) { applyProp(sw.parentElement.dataset.key, sw.dataset.c); propsBar(); return; }
    const tg = e.target.closest('.toggle');
    if (tg) { applyProp(tg.dataset.prop, !tg.classList.contains('on')); propsBar(); return; }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'delete') deleteSelected();
    if (act === 'front' || act === 'back') reorderAnn(act);
    if (act === 'edit-stamp') editStamp();
    if (act === 'clear-crop') clearCrop();
    if (act === 'replace-img') replaceImage();
    if (act === 'font-pick') { e.stopPropagation(); fontPicker(e.target.closest('[data-act]')); }
  });
  bar.addEventListener('input', e => {
    const t = e.target;
    const key = t.dataset.prop || t.dataset.key;
    if (!key || t.type === 'checkbox') return;
    if (t.type === 'range' || t.type === 'color') {
      if (!liveSnap && selectedAnn()) { pushHistory(); liveSnap = true; }
      applyProp(key, t.type === 'range' ? +t.value : t.value, true);
    }
  });
  bar.addEventListener('change', e => {
    const t = e.target;
    const key = t.dataset.prop || t.dataset.key;
    liveSnap = false;
    if (!key) return;
    if (t.type === 'checkbox') applyProp(key, t.checked);
    else if (t.tagName === 'SELECT') applyProp(key, t.value);
    else if (t.type === 'number') applyProp(key, key === 'measureScale' ? +t.value : Math.max(4, +t.value || 12));
    if (t.type !== 'range' && t.type !== 'color') propsBar();
  });
}
// Επιλογή γραμματοσειράς: κάθε όνομα με τη δική του γραμματοσειρά, αναζήτηση, πρόσφατες, του Papyros και των Windows
async function fontPicker(anchor) {
  closeDd();
  const cur = (selectedAnn()?.font) || S.props.font || 'sans';
  const m = document.createElement('div');
  m.className = 'dd-menu font-menu'; m.id = 'dd-menu';
  m.innerHTML = `<div class="fm-search"><input class="input" placeholder="${tr('Αναζήτηση γραμματοσειράς…')}" autocomplete="off"></div><div class="fm-list"></div>`;
  document.body.appendChild(m);
  const r = anchor.getBoundingClientRect();
  m.style.left = Math.min(r.left, innerWidth - 340) + 'px'; m.style.top = r.bottom + 4 + 'px';
  const list = m.querySelector('.fm-list'), inp = m.querySelector('input');
  const item = f => `<button data-k="${escapeXml(f.key)}" class="${f.key === cur ? 'on' : ''}" style="font-family:'${escapeXml(f.css)}'"><span class="fm-name">${escapeXml(f.name)}</span><small>${f.greek === false ? tr('χωρίς ελληνικά') : 'Αβγ Abc'}</small></button>`;
  const render = () => {
    const q = inp.value.trim().toLowerCase();
    const all = [...BUILTIN, ...systemFonts()];
    const match = f => !q || f.name.toLowerCase().includes(q);
    const rec = recentFonts().map(k => all.find(f => f.key === k)).filter(Boolean).filter(match);
    let html = '';
    if (rec.length && !q) html += `<div class="dd-cap">${tr('Πρόσφατες')}</div>` + rec.map(item).join('');
    const sysl = systemFonts().filter(match);
    if (isDesktop) html += `<div class="dd-cap">${tr('Των Windows')}</div>` + (sysl.length ? sysl.map(item).join('') : `<div class="fm-note">${systemFonts().length ? tr('Καμία') : tr('Φόρτωση γραμματοσειρών…')}</div>`);
    const bl = BUILTIN.filter(match);
    if (bl.length) html += `<div class="dd-cap">${tr('Του Papyros (πάντα διαθέσιμες)')}</div>` + bl.map(item).join('');
    list.innerHTML = html;
    list.querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
      closeDd();
      addRecentFont(b.dataset.k);
      S.props.font = b.dataset.k;
      applyProp('font', b.dataset.k);
      propsBar();
    }));
  };
  render();
  inp.addEventListener('input', render);
  inp.addEventListener('keydown', e => { if (e.key === 'Escape') closeDd(); if (e.key === 'Enter') list.querySelector('button')?.click(); });
  m.addEventListener('click', e => e.stopPropagation());
  setTimeout(() => inp.focus(), 20);
  if (isDesktop && !systemFonts().length) { await loadSystemFonts(); if (document.getElementById('dd-menu') === m) render(); }
}

function reorderAnn(where) {
  const a = selectedAnn(); if (!a) return;
  const p = S.pages.find(p => p.id === S.sel.pageId);
  pushHistory();
  p.anns = p.anns.filter(x => x !== a);
  where === 'front' ? p.anns.push(a) : p.anns.unshift(a);
  redrawPage(p.id); emit('anns-changed');
}
async function editStamp() {
  const a = selectedAnn(); if (!a || a.type !== 'stamp') return;
  const st = await stampDialog({ text: a.text, color: a.color });
  if (!st) return;
  pushHistory();
  a.text = st.text; a.color = st.color; a.w = Math.max(a.w, st.text.length * 12 + 24);
  redrawPage(S.sel.pageId); emit('anns-changed');
}

function exportExcel() { return _xl({ IO, buildPdf, baseName: baseName(S.fileName) }); }
function exportPptx() { return _pp({ IO, buildPdf, baseName: baseName(S.fileName) }); }
function ocrDialog() { return _ocr(); }

async function replaceImage() {
  const a = selectedAnn(); if (!a || a.type !== 'image') return;
  const files = await IO.open({ multi: false, filters: [{ name: 'Εικόνες', extensions: IMG_EXT }] });
  if (!files?.length) return;
  let url = await fileToDataUrl(new Blob([files[0].data]));
  const img = await loadImg(url);
  const c = document.createElement('canvas'); c.width = img.width; c.height = img.height;
  c.getContext('2d').drawImage(img, 0, 0);
  url = extOf(files[0].name) === 'png' ? c.toDataURL('image/png') : c.toDataURL('image/jpeg', 0.92);
  pushHistory();
  a.src = url;
  a.h = a.w * img.height / img.width;
  redrawPage(S.sel.pageId); emit('anns-changed');
}

// ---------- Μενού εφαρμογής ----------
const MENUS = [
  ['Αρχείο', [
    ['Νέο κενό PDF', 'new-blank'], ['Άνοιγμα…', 'open', 'Ctrl+O'], ['Πρόσφατα αρχεία…', 'recent'], ['Νέο παράθυρο', 'new-window', 'Ctrl+N'], null,
    ['Αποθήκευση', 'save', 'Ctrl+S'], ['Αποθήκευση ως…', 'save-as', 'Ctrl+Shift+S'], null,
    ['Συνένωση αρχείων…', 'combine'], ['Σάρωση από φωτογραφίες…', 'scan-photos'], ['Εικόνες σε PDF…', 'images-to-pdf'], null,
    ['Εκτύπωση…', 'print', 'Ctrl+P'], ['Ιδιότητες εγγράφου…', 'properties', 'Ctrl+D'], null,
    ['Κλείσιμο εγγράφου', 'close-doc', 'Ctrl+W'], ['Κλείσιμο των άλλων καρτελών', 'close-others'], ['Έξοδος', 'quit'],
  ]],
  ['Επεξεργασία', [
    ['Αναίρεση', 'undo', 'Ctrl+Z'], ['Επανάληψη', 'redo', 'Ctrl+Y'], null,
    ['Αποκοπή', 'cut-ann', 'Ctrl+X'], ['Αντιγραφή', 'copy-ann', 'Ctrl+C'], ['Επικόλληση', 'paste-ann', 'Ctrl+V'], ['Διαγραφή', 'delete', 'Del'], ['Επιλογή όλων στη σελίδα', 'select-all', 'Ctrl+A'], null,
    ['Επεξεργασία PDF', 'tool:edittext', 'Ctrl+E'], ['Αλλαγή εικόνων', 'tool:editimg', 'G'], ['Νέο κείμενο', 'tool:text', 'T'], ['Κενό ανάμεσα σε γραμμές', 'tool:gap', 'Z'], ['Αλλαγή σελίδας', 'tool:pagebreak', 'P'], null,
    ['Αναζήτηση…', 'find', 'Ctrl+F'], ['Σύνδεσμος', 'tool:link', 'B'], ['Σύνδεσμοι από διευθύνσεις', 'autolink'], ['Στιγμιότυπο', 'tool:snapshot'],
  ]],
  ['Προβολή', [
    ['Μεγέθυνση', 'zoom-in', 'Ctrl++'], ['Σμίκρυνση', 'zoom-out', 'Ctrl+−'], ['Πραγματικό μέγεθος', 'zoom-100', 'Ctrl+1'],
    ['Ολόκληρη σελίδα', 'fit-page', 'Ctrl+0'], ['Προσαρμογή στο πλάτος', 'fit-width', 'Ctrl+2'], null,
    ['Συνεχής κύλιση', 'view-single'], ['Μία σελίδα κάθε φορά', 'view-page'], ['Δύο σελίδες (με εξώφυλλο)', 'view-spread'], ['Δύο σελίδες (χωρίς εξώφυλλο)', 'view-spread-nocover'], null,
    ['Περιστροφή προβολής', 'rotate-view', 'Ctrl+Shift+R'], ['Πίσω', 'nav-back', 'Alt+←'], ['Μπροστά', 'nav-fwd', 'Alt+→'], null,
    ['Παρουσίαση', 'present', 'F5'], ['Πλήρης οθόνη', 'fullscreen', 'Ctrl+L'], ['Ανάγνωση φωναχτά', 'read-aloud', 'Ctrl+Shift+Y'], null,
    ['Πλαϊνή στήλη', 'toggle-sidebar', 'F4'], ['Επίπεδα…', 'layers'], ['Πλέγμα', 'grid'], ['Μεγεθυντικός φακός', 'tool:loupe'], null,
    ['Φωτεινό / σκοτεινό θέμα', 'theme'], ['Χρώματα ανάγνωσης…', 'reading-colors'], ['Νυχτερινή ανάγνωση', 'night', 'Shift+N'],
  ]],
  ['Σελίδες', [
    ['Οργάνωση σελίδων…', 'organize'], null,
    ['Περιστροφή αριστερά', 'rotate-left', 'Ctrl+Shift+−'], ['Περιστροφή δεξιά', 'rotate-right', 'Ctrl+Shift++'], null,
    ['Κενή σελίδα', 'insert-blank'], ['Εισαγωγή σελίδων από αρχείο…', 'insert-file'], ['Αντικατάσταση σελίδων…', 'replace-pages'], ['Διπλότυπο σελίδας', 'duplicate'], ['Διαγραφή σελίδων', 'delete-pages'], null,
    ['Εξαγωγή επιλεγμένων σελίδων…', 'extract'], ['Διαχωρισμός PDF…', 'split'], ['Περικοπή σελίδων…', 'crop-dialog'], ['Περικοπή με το ποντίκι', 'tool:crop', 'K'], ['Αφαίρεση περικοπής', 'clear-crop'], null,
    ['Αριθμοί σελίδων…', 'page-numbers'], ['Κεφαλίδα και υποσέλιδο…', 'header-footer'], ['Υδατογράφημα…', 'watermark'], ['Φόντο σελίδων…', 'background'], ['Αρίθμηση Bates…', 'bates'],
  ]],
  ['Εργαλεία', [
    ['Όλα τα εργαλεία…', 'all-tools'], null,
    ['Μείωση μεγέθους (συμπίεση)…', 'compress'], ['Σύγκριση με άλλο PDF…', 'compare'], ['Αναγνώριση κειμένου (OCR)…', 'ocr'], null,
    ['Εξαγωγή σε Word (.docx)…', 'export-word'], ['Εξαγωγή σε Excel (.xlsx)…', 'export-excel'], ['Εξαγωγή σε PowerPoint (.pptx)…', 'export-pptx'], ['Εξαγωγή σε εικόνες…', 'export-images'], ['Εξαγωγή κειμένου (.txt)…', 'export-text'], null,
    ['Εικόνα σε DXF (σχέδιο CAD)…', 'image-to-dxf'], ['PDF σε DXF…', 'pdf-to-dxf'], ['DXF σε PDF (άνοιγμα σχεδίου)…', 'dxf-to-pdf'], null,
    ['Πολλές σελίδες ανά φύλλο…', 'nup'], ['Φυλλάδιο…', 'booklet'], null,
    ['Προετοιμασία φόρμας (πεδίο)', 'tool:field', 'F'], ['Αυτόματος εντοπισμός πεδίων', 'detect-fields'], null,
    ['Μέτρηση απόστασης', 'tool:measure', 'Y'], ['Μέτρηση περιμέτρου', 'tool:perimeter'], ['Μέτρηση εμβαδού', 'tool:area'], ['Σύνοψη σχολίων…', 'comments-summary'], null,
    ['Προστασία με κωδικό…', 'security'], ['Αφαίρεση κωδικού', 'remove-password'], ['Μαύρισμα (redaction)', 'tool:redact', 'X'], ['Βρες και μαύρισε…', 'search-redact'], ['Αφαίρεση κρυφών στοιχείων', 'sanitize'],
  ]],
  ['Ρυθμίσεις', [
    ['Εμφάνιση…', 'appearance'], ['Στυλ εικονιδίων…', 'icon-styles'], null,
    ['Φωτεινό', 'theme:light'], ['Σκοτεινό', 'theme:dark'], ['Όπως τα Windows', 'theme:system'], null,
    ['Ενημερώσεις…', 'updates'], ...(IS_STORE ? [] : [['Έλεγχος για ενημερώσεις τώρα', 'check-updates']]), null,
    ['Ελληνικά', 'lang:el'], ['English', 'lang:en'], ['Ορισμός ως προεπιλογή για PDF…', 'default-pdf'], null,
    ['Όλες οι ρυθμίσεις…', 'settings', 'Ctrl+,'],
  ]],
  ['Βοήθεια', [['Συντομεύσεις πληκτρολογίου', 'shortcuts', '?'], ['Ορισμός ως προεπιλογή για PDF…', 'default-pdf'], ...(IS_STORE ? [] : [['Έλεγχος για ενημερώσεις…', 'check-updates']]), ['Άδεια χρήσης', 'license'], ['Σχετικά', 'about']]],
];
const ALL_TOOLS = [
  ['Επεξεργασία & οργάνωση', [
    ['Οργάνωση σελίδων', 'Organize', 'organize', 'Ταξινόμηση, περιστροφή, αποκοπή/επικόλληση'],
    ['Συνένωση αρχείων', 'Combine', 'combine', 'Πολλά PDF και εικόνες σε ένα'],
    ['Εισαγωγή σελίδων', 'FilePlus2', 'insert-file', 'Από άλλο PDF ή εικόνες'],
    ['Εξαγωγή σελίδων', 'FileOutput', 'extract', 'Επιλεγμένες σελίδες σε νέο PDF'],
    ['Διαχωρισμός', 'Scissors', 'split', 'Σε πολλά αρχεία'],
    ['Αντικατάσταση σελίδων', 'Replace', 'replace-pages', 'Με σελίδες άλλου αρχείου'],
    ['Περικοπή σελίδων', 'Crop', 'crop-dialog', 'Σε χιλιοστά ή με το ποντίκι'],
    ['Κενή σελίδα', 'FilePlus2', 'insert-blank', 'Μετά την τρέχουσα'],
    ['Περιστροφή σελίδων', 'RotateCw', 'rotate-right', 'Επιλεγμένες σελίδες'],
    ['Αλλαγή κειμένου', 'Pencil', 'tool:edittext', 'Μέσα στο ίδιο το PDF'],
    ['Αλλαγή εικόνων', 'ImageEdit', 'tool:editimg', 'Μετακίνηση, αντικατάσταση'],
    ['Νέο κείμενο', 'Type', 'tool:text', 'Με γραμματοσειρές των Windows'],
    ['Κενό ανάμεσα σε γραμμές', 'Gap', 'tool:gap', 'Το κείμενο κατεβαίνει'],
    ['Αλλαγή σελίδας', 'PageBreak', 'tool:pagebreak', 'Το υπόλοιπο σε νέα σελίδα'],
    ['Κεφαλίδα & υποσέλιδο', 'Header', 'header-footer', 'Κείμενο πάνω/κάτω'],
    ['Αριθμοί σελίδων', 'Hash', 'page-numbers', '1, 2, 3… ή Σελίδα 1 από 9'],
    ['Υδατογράφημα', 'Droplet', 'watermark', 'Κείμενο σε κάθε σελίδα'],
    ['Αρίθμηση Bates', 'Barcode', 'bates', 'Για νομικά έγγραφα'],
    ['Φόντο σελίδων', 'Background', 'background', 'Χρώμα ή εικόνα'],
    ['Σύνδεσμοι από διευθύνσεις', 'Link', 'autolink', 'www… και email γίνονται σύνδεσμοι'],
  ]],
  ['Μετατροπή', [
    ['Σάρωση από φωτογραφίες', 'Scan', 'scan-photos', 'Ίσιωμα & καθάρισμα σαν σαρωτής'],
    ['Εικόνες σε PDF', 'FileImage', 'images-to-pdf', 'JPG, PNG, WEBP…'],
    ['Εικόνα σε DXF', 'Cad', 'image-to-dxf', 'Σχέδιο CAD από φωτογραφία ή σάρωση'],
    ['PDF σε DXF', 'Cad', 'pdf-to-dxf', 'Γραμμές από PDF του AutoCAD'],
    ['DXF σε PDF', 'Cad', 'dxf-to-pdf', 'Άνοιγμα σχεδίων CAD'],
    ['PDF σε Word', 'FileText', 'export-word', '.docx'],
    ['PDF σε Excel', 'Excel', 'export-excel', '.xlsx'],
    ['PDF σε PowerPoint', 'Slides', 'export-pptx', '.pptx'],
    ['PDF σε εικόνες', 'FileImage', 'export-images', 'PNG ή JPG'],
    ['PDF σε κείμενο', 'FileDown', 'export-text', '.txt'],
    ['Αναγνώριση κειμένου (OCR)', 'OCR', 'ocr', 'Σκαναρισμένα έγγραφα'],
    ['Μείωση μεγέθους', 'Minimize2', 'compress', 'Συμπίεση'],
    ['Πολλές σελίδες ανά φύλλο', 'Nup', 'nup', '2, 4, 6, 9 ή 16 σε μία σελίδα'],
    ['Φυλλάδιο', 'Booklet', 'booklet', 'Για δίπλωμα στη μέση'],
  ]],
  ['Φόρμες & υπογραφές', [
    ['Προετοιμασία φόρμας', 'FieldText', 'tool:field', 'Πεδία κειμένου, κουτάκια'],
    ['Αυτόματος εντοπισμός πεδίων', 'Wand', 'detect-fields', 'Βρίσκει γραμμές και κουτάκια'],
    ['Συμπλήρωση φόρμας', 'Form', 'forms', 'Τα πεδία του εγγράφου'],
    ['Υπογραφή', 'Signature', 'tool:sign', 'Πληκτρολόγηση, σχεδίαση, εικόνα'],
    ['Σφραγίδες', 'Stamp', 'tool:stamp', 'Με ημερομηνία'],
  ]],
  ['Ασφάλεια', [
    ['Προστασία με κωδικό', 'Lock', 'security', 'Κωδικός και δικαιώματα'],
    ['Αφαίρεση κωδικού', 'Shield', 'remove-password', 'Αποθήκευση χωρίς κωδικό'],
    ['Μαύρισμα (redaction)', 'Redact', 'tool:redact', 'Οριστική αφαίρεση'],
    ['Βρες & μαύρισε', 'SearchRedact', 'search-redact', 'ΑΦΜ, τηλέφωνα, email…'],
    ['Αφαίρεση κρυφών στοιχείων', 'Shield', 'sanitize', 'Μεταδεδομένα, σενάρια'],
  ]],
  ['Σχόλια & έλεγχος', [
    ['Σημείωμα', 'StickyNote', 'tool:note', ''], ['Επισήμανση', 'Highlighter', 'tool:highlight', ''],
    ['Σχήματα', 'Square', 'tool:rect', 'Ορθογώνιο, έλλειψη, βέλος'],
    ['Μέτρηση απόστασης', 'Ruler', 'tool:measure', ''], ['Μέτρηση περιμέτρου', 'Perimeter', 'tool:perimeter', ''], ['Μέτρηση εμβαδού', 'Area', 'tool:area', ''],
    ['Λίστα σχολίων', 'Comment', 'comments', ''], ['Σύνοψη σχολίων', 'FileText', 'comments-summary', 'Σε PDF ή κείμενο'],
    ['Σύγκριση αρχείων', 'Compare', 'compare', 'Διαφορές δύο PDF'],
    ['Στιγμιότυπο', 'Camera', 'tool:snapshot', 'Αντιγραφή περιοχής ως εικόνα'],
    ['Μεγεθυντικός φακός', 'ZoomIn', 'tool:loupe', ''],
  ]],
  ['Προβολή & ανάγνωση', [
    ['Παρουσίαση', 'Maximize', 'present', 'Πλήρης οθόνη (F5)'], ['Ανάγνωση φωναχτά', 'BookOpen', 'read-aloud', ''],
    ['Επίπεδα', 'Layers', 'layers', 'Εμφάνιση/απόκρυψη επιπέδων'], ['Σελιδοδείκτες', 'Bookmark', 'bookmarks', ''], ['Συνημμένα', 'Paperclip', 'attachments', ''],
    ['Χρώματα ανάγνωσης', 'Sepia', 'reading-colors', 'Σέπια, νυχτερινό, αντίθεση'],
    ['Πλέγμα', 'Grid', 'grid', 'Βοηθητικές γραμμές'], ['Περιστροφή προβολής', 'RotateCw', 'rotate-view', 'Χωρίς αλλαγή του αρχείου'],
    ['Ιδιότητες εγγράφου', 'Info', 'properties', 'Τίτλος, συγγραφέας, γραμματοσειρές'],
  ]],
];

function buildMenubar() {
  const bar = $('#menubar');
  bar.innerHTML = MENUS.map(([name], i) => `<button class="mb-item" data-m="${i}">${tr(name)}</button>`).join('');
  let open = null;
  const show = (i, btn) => {
    const m = $('#mb-menu');
    const items = MENUS[i][1];
    const hasChk = items.some(it => it && menuCheck(it[1]) !== undefined);
    m.innerHTML = items.map((it, k) => {
      if (!it) return '<hr>';
      const c = menuCheck(it[1]);
      const mark = hasChk ? `<i class="mchk">${c ? '✓' : ''}</i>` : '';
      return `<button data-k="${k}"><span>${mark}${tr(it[0])}</span><kbd>${it[2] || ''}</kbd></button>`;
    }).join('');
    m.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { closeMb(); cmd(items[+b.dataset.k][1]); }));
    const r = btn.getBoundingClientRect();
    m.style.left = r.left + 'px'; m.style.top = r.bottom + 2 + 'px';
    m.classList.remove('hidden');
    bar.querySelectorAll('.mb-item').forEach(x => x.classList.toggle('on', x === btn));
    open = i;
  };
  const closeMb = () => { $('#mb-menu').classList.add('hidden'); bar.querySelectorAll('.mb-item').forEach(x => x.classList.remove('on')); open = null; };
  bar.querySelectorAll('.mb-item').forEach(btn => {
    btn.addEventListener('click', e => { e.stopPropagation(); open === +btn.dataset.m ? closeMb() : show(+btn.dataset.m, btn); });
    btn.addEventListener('mouseenter', () => { if (open != null && open !== +btn.dataset.m) show(+btn.dataset.m, btn); });
  });
  document.addEventListener('click', e => { if (!e.target.closest('#mb-menu')) closeMb(); });
  window.__closeMb = closeMb;
  window.__openMb = () => show(0, bar.querySelector('.mb-item'));
}

async function allToolsDialog() {
  const flat = ALL_TOOLS.flatMap(([cat, list]) => list.map(t => ({ cat, t })));
  const norm = x => x.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const render = (q, el) => {
    const nq = norm(q.trim());
    let html = '';
    for (const [cat, list] of ALL_TOOLS) {
      const hits = list.filter(t => !nq || norm(tr(t[0]) + ' ' + tr(t[3] || '') + ' ' + cat).includes(nq));
      if (!hits.length) continue;
      html += `<h3>${tr(cat)}</h3><div class="at-grid">${hits.map(t => `<button class="at-card" data-c="${t[2]}">${ico(t[1], 30)}<div>${tr(t[0])}${t[3] ? `<small>${tr(t[3])}</small>` : ''}</div></button>`).join('')}</div>`;
    }
    el.innerHTML = html || `<div class="at-empty">${tr('Δεν βρέθηκε εργαλείο')}</div>`;
  };
  const r = await modal({
    title: 'Όλα τα εργαλεία', width: 980,
    body: `<div class="at-head"><input class="at-search" placeholder="${tr('Αναζήτηση εργαλείου…')}" autocomplete="off"></div><div class="at-body"></div>`,
    buttons: [],
    onOpen: api => {
      const body = api.el.querySelector('.at-body'), inp = api.el.querySelector('.at-search');
      render('', body);
      inp.addEventListener('input', () => render(inp.value, body));
      inp.addEventListener('keydown', e => { if (e.key === 'Enter') { const f = body.querySelector('.at-card'); if (f) api.close(f.dataset.c); } });
      body.addEventListener('click', e => { const c = e.target.closest('.at-card'); if (c) api.close(c.dataset.c); });
      setTimeout(() => inp.focus(), 30);
    },
  });
  if (r) cmd(r);
}

// ---------- Οθόνες ----------
function showStart() {
  $('#start').classList.remove('hidden');
  $('#workspace').classList.add('hidden');
  renderRecent();
  updateTitle();
}
function showDoc() {
  $('#start').classList.add('hidden');
  $('#workspace').classList.remove('hidden');
  updateTitle();
}
function renderRecent() {
  const el = $('#recent');
  const r = isDesktop ? recent() : [];
  el.innerHTML = r.length ? '<h3>Πρόσφατα αρχεία</h3>' + r.map((x, i) => `<button class="recent-item" data-i="${i}" title="${escapeXml(x.path)}">${ico('FileText', 16)}<span>${escapeXml(x.name)}</span><small>${escapeXml(x.path)}</small></button>`).join('') : '';
  el.querySelectorAll('.recent-item').forEach(b => b.addEventListener('click', async () => {
    const it = r[+b.dataset.i];
    try { const f = await IO.readPath(it.path); await openFiles([f]); }
    catch { toast('Το αρχείο δεν βρέθηκε', 'error'); kv.setJSON('recent', recent().filter(x => x.path !== it.path)); renderRecent(); }
  }));
}
function updateTitle() {
  const t = (S.fileName ? (S.dirty ? '● ' : '') + S.fileName + ' — ' : '') + 'Papyros';
  document.title = t;
  $('#doc-name').textContent = S.fileName || '';
  Win.setTitle(t);
}
function updateStatus() {
  const n = S.pages.length;
  $('#pg-input').value = n ? S.current + 1 : '';
  $('#pg-total').textContent = '/ ' + n;
  $('#zoom-val').textContent = Math.round(S.zoom * 100) + '% ▾';
  $('#btn-pg-prev').disabled = !n || S.current <= 0;
  $('#btn-pg-next').disabled = !n || S.current >= n - 1;
  $('#btn-undo').disabled = !S.history.length;
  $('#btn-redo').disabled = !S.future.length;
  $('#pg-count').textContent = S.selPages.size > 1 ? `${S.selPages.size} επιλεγμένες` : '';
}

// ---------- Μενού «Περισσότερα» ----------
const MORE = [
  ['Νέο κενό PDF', 'FilePlus2', () => newBlank()],
  ['Άνοιγμα…', 'FolderOpen', () => cmd('open')],
  ['Αποθήκευση ως…', 'Save', () => save(true)],
  ['Κλείσιμο εγγράφου', 'X', () => closeDoc()],
  null,
  ['Μείωση μεγέθους (συμπίεση)…', 'Minimize2', () => compressDialog()],
  ['Συνένωση: προσθήκη PDF/εικόνων…', 'Combine', () => cmd('insert-file')],
  ['Διαχωρισμός PDF…', 'Scissors', () => splitDialog()],
  ['Εξαγωγή επιλεγμένων σελίδων…', 'FileOutput', () => extractSelected()],
  null,
  ['Εξαγωγή σε Word (.docx)…', 'FileText', () => exportWord()],
  ['Εξαγωγή σε εικόνες…', 'FileImage', () => exportImages()],
  ['Εξαγωγή κειμένου (.txt)…', 'FileDown', () => exportText()],
  null,
  ['Εκτύπωση…', 'Printer', () => printDoc()],
  ['Συντομεύσεις πληκτρολογίου', 'Settings', () => cmd('shortcuts')],
  ['Άδεια χρήσης', 'FileText', () => cmd('license')],
  ['Σχετικά', 'FileText', () => cmd('about')],
];
function toggleMore(e) {
  e?.stopPropagation();
  const m = $('#more-menu');
  if (!m.classList.contains('hidden')) { m.classList.add('hidden'); return; }
  m.innerHTML = MORE.map((x, i) => x ? `<button data-i="${i}">${ico(x[1], 16)}<span>${x[0]}</span></button>` : '<hr>').join('');
  m.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { m.classList.add('hidden'); MORE[+b.dataset.i][2](); }));
  m.classList.remove('hidden');
}
function thumbMenu({ x, y }) {
  const items = [
    ['Περιστροφή αριστερά', () => rotatePages(-90)], ['Περιστροφή δεξιά', () => rotatePages(90)],
    ['Διπλότυπο', () => duplicatePages(uid)], ['Κενή σελίδα μετά', () => insertBlankPage()],
    ['Εισαγωγή αρχείου μετά…', () => cmd('insert-file')], ['Εξαγωγή σε νέο PDF…', () => extractSelected()],
    ['Μετακίνηση πάνω', () => moveSelected(-1)], ['Μετακίνηση κάτω', () => moveSelected(1)],
    ['Οργάνωση σελίδων…', () => cmd('organize')],
    ['Διαγραφή', () => cmd('delete-pages')],
  ];
  const m = $('#ctx-menu');
  m.innerHTML = items.map((it, i) => `<button data-i="${i}">${it[0]}</button>`).join('');
  m.querySelectorAll('button').forEach(b => b.addEventListener('click', () => { m.classList.add('hidden'); items[+b.dataset.i][1](); }));
  m.style.left = x + 'px'; m.style.top = y + 'px';
  m.classList.remove('hidden');
}

// ---------- Εντολές ----------
// ό,τι χρειάζονται οι οθόνες DXF (στο κινητό προστίθενται «Πίσω» και κοινοποίηση)
async function renderPageCanvas(page, px) {
  const pr = proxyOf(page), v0 = pr.getViewport({ scale: 1 });
  const vp = pr.getViewport({ scale: Math.min(6, px / Math.max(v0.width, v0.height)) });
  const cv = document.createElement('canvas'); cv.width = Math.round(vp.width); cv.height = Math.round(vp.height);
  const g = cv.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, cv.width, cv.height);
  await pr.render({ canvasContext: g, viewport: vp }).promise;
  return cv;
}
const dxfEnv = () => ({ IO, toast, busy, S, proxyOf, renderPage: renderPageCanvas, ...(window.__dxfEnv || {}) });
async function cmd(c) {
  switch (c) {
    case 'open': { const f = await IO.open({ multi: true, filters: F_OPEN }); if (f?.length) await openFiles(f); break; }
    case 'new-window': Win.newWindow(); break;
    case 'new-blank': newBlank(); break;
    case 'save': await save(false); break;
    case 'save-as': await save(true); break;
    case 'confirm-close': confirmCloseWindow(); break;
    case 'quit': cmd('confirm-close'); break;
    case 'check-updates': checkForUpdates({ manual: true, beforeInstall: async () => !S.dirty || await confirmDiscard() }); break;
    case 'properties': propertiesDialog(); break;
    case 'security': securityDialog(); break;
    case 'sanitize': S.sanitize = true; setDirty(true); toast('Τα μεταδεδομένα, τα συνημμένα και τα σενάρια θα αφαιρεθούν στην αποθήκευση', 'ok'); break;
    case 'page-numbers': pageNumbersDialog(); break;
    case 'header-footer': headerFooterDialog(); break;
    case 'watermark': watermarkDialog(); break;
    case 'bates': batesDialog(); break;
    case 'clear-crop': clearCrop(); break;
    case 'compare': compareDialog(() => IO.open({ multi: false, filters: F_PDF })); break;
    case 'present': presentation(); break;
    case 'read-aloud': readAloud(scrollToPage); break;
    case 'fullscreen': Win.fullscreen(!(await Win.isFullscreen())); break;
    case 'view-spread': setViewMode('spread'); break;
    case 'view-single': setViewMode('scroll'); break;
    case 'settings': settingsDialog(applyTheme); break;
    case 'all-tools': allToolsDialog(); break;
    case 'image-to-dxf': imageToDxf(dxfEnv()); break;
    case 'pdf-to-dxf': {
      if (!S.pages.length) { const f = await IO.open({ multi: false, filters: F_PDF }); if (!f?.length) break; await openFiles(f); if (!S.pages.length) break; }
      pdfToDxf(dxfEnv()); break;
    }
    case 'dxf-to-pdf': { const f = await IO.open({ multi: false, filters: [{ name: 'Σχέδια DXF', extensions: ['dxf'] }] }); if (f?.length) await openFiles(f); break; }
    case 'duplicate': duplicatePages(uid); break;
    case 'organize': openOrganizer(organizerCtx()); break;
    case 'combine': combineDialog({ IO, openFiles, filters: F_OPEN }); break;
    case 'crop-dialog': cropDialog(); break;
    case 'autolink': autoLinks(); break;
    case 'nup': finishEditing(); nupDialog({ IO, openFiles, buildPdf }); break;
    case 'booklet': finishEditing(); bookletDialog({ IO, openFiles, buildPdf }); break;
    case 'detect-fields': detectFields({ redrawPage }); break;
    case 'comments-summary': commentsSummary({ IO, openFiles, measureValue }); break;
    case 'layers': layersDialog({ rerender: () => layout() }); break;
    case 'reading-colors': readingColorsDialog(kv); break;
    case 'grid': document.body.classList.toggle('show-grid'); break;
    case 'rotate-view': S.viewRot = ((S.viewRot || 0) + 90) % 360; layout(); applyFit(); break;
    case 'view-page': setViewMode('page'); break;
    case 'view-spread-nocover': setViewMode('spread-nocover'); break;
    case 'nav-back': if (!navigate(-1)) toast('Δεν υπάρχει προηγούμενη θέση', 'info'); break;
    case 'nav-fwd': if (!navigate(1)) toast('Δεν υπάρχει επόμενη θέση', 'info'); break;
    case 'scan-photos': scanDialog({ IO, imgExt: IMG_EXT, openFiles, insertBytes: S.pages.length ? (bytes, name) => insertFiles([{ name, path: null, data: bytes }], Math.min(S.pages.length, S.current + 1)) : null }); break;
    case 'remove-password': if (!S.security) toast('Το έγγραφο δεν έχει κωδικό', 'info'); else { S.security = null; setDirty(true); toast('Ο κωδικός θα αφαιρεθεί στην αποθήκευση', 'ok'); } break;
    case 'close-others': closeOthers(); break;
    case 'recent': recentDialog(); break;
    case 'select-all': { const p = S.pages[S.current]; if (p && p.anns.length) { setTool('select'); S.sel = { pageId: p.id, annId: p.anns[p.anns.length - 1].id, ids: p.anns.map(a => a.id) }; emit('selection'); emit('anns'); } break; }
    case 'cut-ann': if (copySelected()) { deleteSelected(); toast('Αποκόπηκε'); } break;
    case 'copy-ann': if (copySelected()) toast('Αντιγράφηκε'); break;
    case 'paste-ann': fallbackPaste(); break;
    case 'forms': case 'attachments': case 'comments': case 'bookmarks':
      $('#app').classList.remove('no-sidebar'); document.querySelector(`.side-tab[data-pane="${c === 'bookmarks' ? 'outline' : c}"]`).click(); break;
    case 'search-redact': searchRedactDialog(); break;
    case 'background': backgroundDialog(); break;
    case 'export-excel': exportExcel(); break;
    case 'export-pptx': exportPptx(); break;
    case 'ocr': ocrDialog(); break;
    case 'images-to-pdf': { const f = await IO.open({ multi: true, filters: [{ name: 'Εικόνες', extensions: IMG_EXT }] }); if (f?.length) openFiles(f); break; }
    case 'print': printDoc(); break;
    case 'close-doc': closeDoc(); break;
    case 'compress': compressDialog(); break;
    case 'export-word': exportWord(); break;
    case 'export-images': exportImages(); break;
    case 'export-text': exportText(); break;
    case 'split': splitDialog(); break;
    case 'extract': extractSelected(); break;
    case 'insert-file': {
      if (!S.pages.length) return cmd('open');
      const f = await IO.open({ multi: true, filters: F_OPEN });
      if (f?.length) await insertFiles(f, Math.min(S.pages.length, S.current + 1));
      break;
    }
    case 'insert-blank': insertBlankPage(); break;
    case 'replace-pages': replacePages(); break;
    case 'undo': finishEditing(); undo(); break;
    case 'redo': finishEditing(); redo(); break;
    case 'delete': if (!deleteSelected()) cmd('delete-pages'); break;
    case 'delete-pages': {
      const r = deletePages();
      if (r === 'all') toast('Δεν γίνεται να διαγραφούν όλες οι σελίδες', 'warn');
      break;
    }
    case 'rotate-left': rotatePages(-90); break;
    case 'rotate-right': rotatePages(90); break;
    case 'zoom-in': setZoom(S.zoom * 1.2); break;
    case 'zoom-out': setZoom(S.zoom / 1.2); break;
    case 'zoom-100': setZoom(1); break;
    case 'menu': window.__openMb?.(); break;
    case 'fit-width': S.fit = 'width'; applyFit(); break;
    case 'fit-page': S.fit = 'page'; applyFit(); break;
    case 'find': openSearch(); break;
    case 'toggle-sidebar': $('#app').classList.toggle('no-sidebar'); setTimeout(applyFit, 50); break;
    case 'theme': toggleTheme(); break;
    case 'theme:light': case 'theme:dark': case 'theme:system': kv.set('theme', c.slice(6)); applyTheme(c.slice(6)); break;
    case 'lang:el': case 'lang:en': kv.set('lang', c.slice(5)); emit('lang'); break;
    case 'appearance': appearanceDialog(applyTheme); break;
    case 'icon-styles': iconStylesDialog(); break;
    case 'updates': updatesDialog(); break;
    case 'night': setReading(document.body.dataset.reading === 'night' ? '' : 'night', kv); break;
    case 'shortcuts': showShortcuts(); break;
    case 'about': aboutDialog({ onCheckUpdates: IS_STORE ? null : () => cmd('check-updates') }); break;
    case 'license': licenseDialog(); break;
    case 'default-pdf': openDefaultApps(); break;
    default: if (c?.startsWith('tool:')) setTool(c.slice(5));
  }
}

function showShortcuts() {
  const rows = [
    ['Ctrl+O', 'Άνοιγμα'], ['Ctrl+S', 'Αποθήκευση'], ['Ctrl+Shift+S', 'Αποθήκευση ως'], ['Ctrl+P', 'Εκτύπωση'],
    ['Ctrl+Z / Ctrl+Y', 'Αναίρεση / Επανάληψη'], ['Ctrl+F', 'Αναζήτηση'], ['Ctrl + / Ctrl −', 'Μεγέθυνση / Σμίκρυνση'],
    ['Ctrl+1 / Ctrl+0 / Ctrl+2', 'Πραγματικό μέγεθος / Ολόκληρη σελίδα / Πλάτος'], ['Ctrl+Shift + / −', 'Περιστροφή σελίδων'],
    ['Ctrl+D', 'Ιδιότητες εγγράφου'], ['Ctrl+E', 'Επεξεργασία κειμένου'], ['Ctrl+L', 'Πλήρης οθόνη'], ['F5', 'Παρουσίαση'],
    ['Ctrl+Shift+Y', 'Ανάγνωση φωναχτά'], ['F4', 'Πλαϊνή στήλη'], ['Shift+N', 'Νυχτερινή ανάγνωση'], ['Ctrl+,', 'Ρυθμίσεις'],
    ['Alt', 'Μπάρα μενού'], ['Space (κράτημα)', 'Προσωρινό χέρι'], ['?', 'Αυτός ο πίνακας'],
    ['Ctrl+C / Ctrl+V', 'Αντιγραφή / Επικόλληση στοιχείου'], ['Delete', 'Διαγραφή στοιχείου ή σελίδων'],
    ['Esc', 'Ακύρωση / Επιλογή'], ...TOOLS.filter(t => !t.sep).map(t => [t.key.toUpperCase(), t.label]),
  ];
  modal({ title: 'Συντομεύσεις', body: `<table class="kbd two">${rows.map(r => `<tr><td><kbd>${r[0]}</kbd></td><td>${r[1]}</td></tr>`).join('')}</table>`, width: 620 });
}

// ---------- Αναζήτηση ----------
function openSearch() {
  if (!S.pages.length) return;
  $('#searchbar').classList.remove('hidden');
  const inp = $('#search-input');
  inp.focus();
  // Android: το κείμενο μένει και ο κέρσορας πάει στο τέλος (με «επιλογή όλων» το επόμενο πλήκτρο το έσβηνε)
  if (__ANDROID__) { const n = inp.value.length; inp.setSelectionRange?.(n, n); } else inp.select();
  if (inp.value.trim() && !S.search) inp.dispatchEvent(new Event('input'));
}
function closeSearch() { $('#searchbar').classList.add('hidden'); clearSearch(); $('#search-count').textContent = ''; }
let searchTimer;
function wireSearch() {
  const inp = $('#search-input');
  const go = async () => {
    const n = await runSearch(inp.value);
    $('#search-count').textContent = inp.value.trim() ? (n ? `${S.search.index + 1} / ${n}` : 'Δεν βρέθηκε') : '';
  };
  inp.addEventListener('input', () => { clearTimeout(searchTimer); searchTimer = setTimeout(go, 250); });
  inp.addEventListener('keydown', e => {
    if (e.key === 'Enter') { e.preventDefault(); if (S.search?.query === inp.value && S.search.results.length) gotoSearch(S.search.index + (e.shiftKey ? -1 : 1)); else go(); }
    if (e.key === 'Escape') closeSearch();
  });
  $('#search-next').addEventListener('click', () => gotoSearch((S.search?.index ?? -1) + 1));
  $('#search-prev').addEventListener('click', () => gotoSearch((S.search?.index ?? 1) - 1));
  $('#search-close').addEventListener('click', closeSearch);
  const opt = (id, key) => $(id)?.addEventListener('click', e => { S.searchOpts = { ...(S.searchOpts || {}), [key]: !(S.searchOpts || {})[key] }; e.currentTarget.classList.toggle('on', S.searchOpts[key]); if (inp.value.trim()) go(); });
  opt('#search-case', 'case'); opt('#search-word', 'word');
  on(w => { if (w === 'search' && S.search) $('#search-count').textContent = `${S.search.index + 1} / ${S.search.results.length}`; });
}

// σημάδι ✓ στα μενού (θέμα, γλώσσα)
function menuCheck(c) {
  if (c.startsWith('theme:')) return (kv.get('theme') || 'system') === c.slice(6);
  if (c.startsWith('lang:')) return (kv.get('lang') || 'el') === c.slice(5);
  return undefined;
}

// ---------- Θέμα ----------
function applyTheme(t) {
  const eff = t === 'system' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light') : t;
  document.documentElement.dataset.theme = eff;
  if (t !== 'system') kv.set('theme', t);
  t = eff;
  const b = $('#btn-theme'); if (b) b.innerHTML = ico(t === 'dark' ? 'Sun' : 'Moon');
  document.documentElement.style.setProperty('--accent-ico', t === 'dark' ? '#4fd1c5' : '#0f766e');
}
function toggleTheme() { applyTheme(document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark'); }

// ---------- Πληκτρολόγιο ----------
function inField(e) {
  const t = e.target;
  return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
}
let spaceHand = null;
function onKey(e) {
  if (document.querySelector('.modal-back') || document.querySelector('.present') || organizerOpen()) return;
  if (e.altKey && !e.ctrlKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && S.pages.length) { e.preventDefault(); cmd(e.key === 'ArrowLeft' ? 'nav-back' : 'nav-fwd'); return; }
  const k = keyOf(e);
  if ((e.ctrlKey || e.metaKey) && e.shiftKey && k === 'r') { e.preventDefault(); cmd('rotate-view'); return; }
  const mod = e.ctrlKey || e.metaKey;
  if (e.key === 'Alt' && !mod && !e.shiftKey) { e.preventDefault(); return; }
  if (e.key === 'F4') { e.preventDefault(); return cmd('toggle-sidebar'); }
  if (e.key === 'F5') { e.preventDefault(); return cmd('present'); }
  if (mod) {
    if (e.shiftKey && (k === '+' || k === '=')) { e.preventDefault(); return cmd('rotate-right'); }
    if (e.shiftKey && (k === '-' || k === '_')) { e.preventDefault(); return cmd('rotate-left'); }
    if (e.shiftKey && k === 'y') { e.preventDefault(); return cmd('read-aloud'); }
    if (k === 't') { e.preventDefault(); newTab(); emit('pages'); emit('doc'); showStart(); return; }
    if (k === 'tab') { e.preventDefault(); const i = tabs.findIndex(t => t.id === tabState.active); switchTab(tabs[(i + (e.shiftKey ? -1 : 1) + tabs.length) % tabs.length].id); return; }
    const map = { o: 'open', p: 'print', f: 'find', n: 'new-window', '=': 'zoom-in', '+': 'zoom-in', '-': 'zoom-out', '1': 'zoom-100', '0': 'fit-page', '2': 'fit-width', w: 'close-doc', d: 'properties', l: 'fullscreen', ',': 'settings', e: 'tool:edittext' };
    if (k === 's') { e.preventDefault(); cmd(e.shiftKey ? 'save-as' : 'save'); return; }
    if (map[k]) { e.preventDefault(); cmd(map[k]); return; }
    if (inField(e)) return;
    if (k === 'z') { e.preventDefault(); cmd(e.shiftKey ? 'redo' : 'undo'); return; }
    if (k === 'y') { e.preventDefault(); cmd('redo'); return; }
    if (k === 'c' && selectedAnn() && !String(window.getSelection())) return; // το χειρίζεται το συμβάν «copy»
    if (k === 'x' && selectedAnn() && !String(window.getSelection())) return; // «cut»
    if (k === 'v') { clearTimeout(pasteTimer); pasteTimer = setTimeout(() => fallbackPaste(), 180); return; } // κανονικά έρχεται συμβάν «paste»
    if (k === 'a' && S.pages.length && S.tool === 'select') { e.preventDefault(); const p = S.pages[S.current]; if (p.anns.length) { S.sel = { pageId: p.id, annId: p.anns[p.anns.length - 1].id, ids: p.anns.map(a => a.id) }; emit('selection'); emit('anns'); } return; }
    if (k === 'd' && selectedAnn()) { e.preventDefault(); copySelected(); pasteClipboard(); return; }
    return;
  }
  if (inField(e) || isEditingText()) return;
  if (e.key === ' ' && !e.repeat && S.pages.length && S.tool !== 'hand') { e.preventDefault(); spaceHand = S.tool; setTool('hand'); return; }
  if (e.key === '?') { e.preventDefault(); return cmd('shortcuts'); }
  if (e.shiftKey && k === 'n') { e.preventDefault(); return cmd('night'); }
  if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); cmd('delete'); return; }
  if (e.key === 'Enter' && finishDraft()) { e.preventDefault(); return; }
  if (e.key === 'Escape' && cancelDraft()) return;
  if (e.key === 'Escape') { closeDd(); window.__closeMb?.(); $('#more-menu').classList.add('hidden'); $('#ctx-menu').classList.add('hidden'); if (selectedAnn()) setSelection(null); else if (S.tool !== 'select') setTool('select'); return; }
  if (!S.pages.length) return;
  const a = selectedAnn();
  if (a && ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].includes(e.key)) {
    e.preventDefault();
    const st = e.shiftKey ? 10 : 1;
    const vp = viewOf(S.sel.pageId)?.vp || viewportOf(S.pages.find(p => p.id === S.sel.pageId), 1);
    const dx = { ArrowLeft: -st, ArrowRight: st, ArrowUp: 0, ArrowDown: 0 }[e.key];
    const dy = { ArrowLeft: 0, ArrowRight: 0, ArrowUp: -st, ArrowDown: st }[e.key];
    const [ux0, uy0] = vp.convertToPdfPoint(0, 0), [ux1, uy1] = vp.convertToPdfPoint(dx, dy);
    moveSelectedBy(ux1 - ux0, uy1 - uy0);
    return;
  }
  if (e.key === 'PageDown' || (e.key === 'ArrowRight' && !a)) { e.preventDefault(); scrollToPage(Math.min(S.pages.length - 1, S.current + 1)); return; }
  if (e.key === 'PageUp' || (e.key === 'ArrowLeft' && !a)) { e.preventDefault(); scrollToPage(Math.max(0, S.current - 1)); return; }
  if (e.key === 'Home') { scrollToPage(0); return; }
  if (e.key === 'End') { scrollToPage(S.pages.length - 1); return; }
  const t = TOOLS.find(t => t.key === k);
  if (t && !e.altKey && !e.shiftKey) { e.preventDefault(); setTool(t.id); }
}
function onKeyUp(e) {
  if (e.key === ' ' && spaceHand != null) { const back = spaceHand; spaceHand = null; setTool(back); }
  if (e.key === 'Alt' && !e.ctrlKey && !e.shiftKey && !document.querySelector('.modal-back')) { e.preventDefault(); cmd('menu'); }
}

// ---------- Μεταφορά αρχείων στο παράθυρο ----------
function wireDrop() {
  const app = $('#app');
  let depth = 0;
  app.addEventListener('dragenter', e => { if (e.dataTransfer.types.includes('Files')) { depth++; app.classList.add('drop-on'); } });
  app.addEventListener('dragleave', e => { if (e.dataTransfer.types.includes('Files')) { depth = Math.max(0, depth - 1); if (!depth) app.classList.remove('drop-on'); } });
  app.addEventListener('dragover', e => { if (e.dataTransfer.types.includes('Files')) e.preventDefault(); });
  app.addEventListener('drop', async e => {
    if (!e.dataTransfer.files.length) return;
    e.preventDefault(); depth = 0; app.classList.remove('drop-on');
    const files = await Promise.all([...e.dataTransfer.files].map(async f => ({ name: f.name, path: null, data: new Uint8Array(await f.arrayBuffer()) })));
    if (!S.pages.length) return openFiles(files);
    const r = await modal({
      title: 'Αρχεία', body: `<p>Τι θέλεις να κάνεις με ${files.length === 1 ? 'το αρχείο' : 'τα αρχεία'};</p>`,
      buttons: [{ label: 'Άκυρο', value: null }, { label: 'Άνοιγμα', value: 'open' }, { label: 'Προσθήκη στο τέλος', value: 'end', primary: true }],
    });
    if (r === 'open') openFiles(files);
    if (r === 'end') insertFiles(files, S.pages.length);
  });
}

// ---------- Στιγμιότυπο περιοχής ----------
async function snapshotDialog(page, rect) {
  const k = 3;
  const vp = viewportOf(page, k);
  const c = document.createElement('canvas'); c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
  await proxyOf(page).render({ canvasContext: c.getContext('2d'), viewport: vp }).promise;
  const a = vp.convertToViewportPoint(rect.x1, rect.y1), b = vp.convertToViewportPoint(rect.x2, rect.y2);
  const x = Math.floor(Math.min(a[0], b[0])), y = Math.floor(Math.min(a[1], b[1])), w = Math.ceil(Math.abs(b[0] - a[0])), h = Math.ceil(Math.abs(b[1] - a[1]));
  const o = document.createElement('canvas'); o.width = w; o.height = h;
  o.getContext('2d').drawImage(c, x, y, w, h, 0, 0, w, h);
  const blob = await new Promise(r => o.toBlob(r, 'image/png'));
  let copied = false;
  try { await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]); copied = true; } catch { }
  const r = await modal({
    title: 'Στιγμιότυπο', width: 560,
    body: `<p>${copied ? tr('Η εικόνα αντιγράφηκε στο πρόχειρο — επικόλλησέ τη όπου θέλεις (Ctrl+V).') : tr('Η εικόνα είναι έτοιμη.')}</p><img src="${o.toDataURL('image/png')}" style="max-width:100%;max-height:50vh;border:1px solid var(--line);display:block;margin:auto">`,
    buttons: [{ label: 'Κλείσιμο', value: null }, { label: 'Αποθήκευση ως…', value: 'save', primary: !copied }],
  });
  if (r === 'save') {
    const path = await IO.saveAs(baseName(S.fileName) + '_στιγμιότυπο.png', [{ name: 'PNG', extensions: ['png'] }]);
    if (path) { await IO.write(path, new Uint8Array(await blob.arrayBuffer())); toast('Αποθηκεύτηκε', 'ok'); }
  }
}

// ---------- Πρόχειρο (και των Windows) ----------
let pasteTimer = null;
function onCopyEvent(e, cut) {
  if (inField(e) || isEditingText() || String(window.getSelection()) || !selectedAnn()) return;
  copySelected();
  const pl = clipboardPayload();
  e.clipboardData.setData('text/plain', pl.text || '');
  e.clipboardData.setData('application/x-papyros', pl.json);
  e.preventDefault();
  if (cut) deleteSelected();
  toast(cut ? 'Αποκόπηκε' : 'Αντιγράφηκε');
}
async function imageFromBlob(blob) {
  const url = await fileToDataUrl(blob);
  const img = await loadImg(url);
  let out = url;
  if (!/^data:image\/(png|jpeg)/.test(url)) { const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d').drawImage(img, 0, 0); out = c.toDataURL('image/png'); }
  return { imgUrl: out, imgW: img.width * 0.75, imgH: img.height * 0.75 };
}
async function onPasteEvent(e) {
  if (inField(e) || isEditingText() || !S.pages.length || document.querySelector('.modal-back')) return;
  clearTimeout(pasteTimer);
  const cd = e.clipboardData;
  e.preventDefault();
  const json = cd.getData('application/x-papyros');
  if (json) { try { pasteClipboard(JSON.parse(json)); return; } catch { } }
  const file = [...cd.items].find(it => it.kind === 'file' && it.type.startsWith('image/'))?.getAsFile();
  if (file) { pasteExternal(await imageFromBlob(file)); return; }
  const text = cd.getData('text/plain');
  if (text) {
    if (S.clipboard && text === S.clipboardText) { pasteClipboard(); return; }
    pasteExternal({ text, props: S.props });
    return;
  }
  if (S.clipboard) pasteClipboard();
}
async function fallbackPaste() {
  if (!S.pages.length) return;
  try {
    const items = await navigator.clipboard.read();
    for (const it of items) {
      const t = it.types.find(x => x.startsWith('image/'));
      if (t) { pasteExternal(await imageFromBlob(await it.getType(t))); return; }
    }
    for (const it of items) if (it.types.includes('text/plain')) {
      const text = await (await it.getType('text/plain')).text();
      if (text) { if (S.clipboard && text === S.clipboardText) pasteClipboard(); else pasteExternal({ text, props: S.props }); return; }
    }
  } catch { }
  if (S.clipboard) pasteClipboard();
}

// ---------- Εκκίνηση ----------
function init() {
  if (!kv.get('iconStyleV2')) { kv.set('iconStyle', 'brand'); kv.set('iconStyleV2', '1'); }
  applyAppearance();
  matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => { if ((kv.get('theme') || 'system') === 'system') applyTheme('system'); });
  applyTheme(kv.get('theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'));
  buildToolbar();
  buildMenubar();
  if (!tabs.length) newTab(); else renderTabs();
  initViewer($('#viewer'));
  // φόρτωση των ενσωματωμένων γραμματοσειρών από την αρχή, ώστε οι μετρήσεις κειμένου να είναι σωστές
  try { for (const f of ['PapyrosSans', 'PapyrosSerif', 'PapyrosMono']) for (const st of ['', 'bold ', 'italic ', 'bold italic ']) document.fonts.load(`${st}16px "${f}"`, 'Aα').catch(() => { }); } catch { }
  initSidebar({ thumbs: $('#thumbs'), outline: $('#outline'), forms: $('#forms'), comments: $('#comments'), attachments: $('#attachments'), io: IO });
  wireProps();
  // όταν εμφανίζεται/κρύβεται η γραμμή εργαλείων ή ιδιοτήτων, η σελίδα μένει ακίνητη στην οθόνη
  {
    const bars = [$('#modebar'), $('#props')];
    const barsH = () => bars.reduce((t, b) => t + b.offsetHeight, 0);
    let lastH = barsH();
    const ro = new ResizeObserver(() => {
      const h = barsH(), d = h - lastH; lastH = h;
      if (d && S.pages.length && !organizerOpen()) $('#viewer').scrollTop += d;
    });
    bars.forEach(b => ro.observe(b));
  }
  wireSearch();
  wireDrop();
  updateToolButtons(); propsBar(); updateStatus();

  on(w => {
    if (w === 'dirty') { updateTitle(); updateStatus(); renderTabs(); }
    if (w === 'tool') { updateToolButtons(); propsBar(); }
    if (w === 'selection') propsBar();
    if (w === 'pages' || w === 'current' || w === 'zoom' || w === 'page-selection' || w === 'anns-changed') updateStatus();
    if (w === 'delete-pages') cmd('delete-pages');
    if (w && typeof w === 'object' && w.type === 'crop-request') cropRequest(w.page, w.rect);
    if (w && typeof w === 'object' && w.type === 'gap-request') gapRequest(w.page, w.start, w.end, { toast, busy });
    if (w && typeof w === 'object' && w.type === 'pagebreak-request') pageBreakRequest(w.page, w.pt, { toast, busy });
    if (w && typeof w === 'object' && w.type === 'snapshot') snapshotDialog(w.page, w.rect);
    if (w && typeof w === 'object' && w.type === 'toast') toast(w.msg, w.kind);
    if (w && typeof w === 'object' && w.type === 'link-request') linkRequest(w.page, w.ann, w.snap);
    if (w && typeof w === 'object' && w.type === 'field-request') fieldRequest(w.page, w.ann, w.snap);
    if (w && typeof w === 'object' && w.type === 'open-url') Win.openUrl(w.url);
    if (w === 'dirty-set') setDirty(true);
    if (w === 'lang') { applyLang(kv.get('lang') || 'el'); buildMenubar(); buildToolbar(); updateToolButtons(); propsBar(); }
    if (w === 'reading') { }
    if (w === 'edit-stamp') editStamp();
  });
  document.addEventListener('keydown', onKey);
  document.addEventListener('copy', e => onCopyEvent(e, false));
  document.addEventListener('cut', e => onCopyEvent(e, true));
  document.addEventListener('paste', onPasteEvent);
  document.addEventListener('keyup', onKeyUp);
  document.addEventListener('click', e => {
    if (!e.target.closest('#more-menu') && !e.target.closest('#btn-more')) $('#more-menu').classList.add('hidden');
    if (!e.target.closest('#ctx-menu')) $('#ctx-menu').classList.add('hidden');
    if (!e.target.closest('#dd-menu')) closeDd();
  });

  const click = (sel, c) => $(sel).addEventListener('click', typeof c === 'function' ? c : () => cmd(c));
  click('#btn-open', 'open'); click('#btn-save', 'save'); click('#btn-print', 'print');
  click('#btn-undo', 'undo'); click('#btn-redo', 'redo');
  click('#btn-zoom-in', 'zoom-in'); click('#btn-zoom-out', 'zoom-out');
  click('#btn-fitw', 'fit-width'); click('#btn-fitp', 'fit-page');
  click('#btn-search', 'find'); click('#btn-sidebar', 'toggle-sidebar'); click('#btn-theme', 'theme');
  click('#zoom-val', e => { e.stopPropagation(); zoomMenu(e.currentTarget); });
  click('#btn-pg-prev', () => scrollToPage(Math.max(0, S.current - 1)));
  click('#btn-pg-next', () => scrollToPage(Math.min(S.pages.length - 1, S.current + 1)));
  click('#pg-organize', 'organize');
  click('#st-open', 'open'); click('#st-blank', 'new-blank');
  click('#st-merge', async () => { const f = await IO.open({ multi: true, filters: F_PDF }); if (f?.length) openFiles(f); });
  click('#st-images', async () => { const f = await IO.open({ multi: true, filters: [{ name: 'Εικόνες', extensions: IMG_EXT }] }); if (f?.length) openFiles(f); });
  $('#pg-input').addEventListener('change', e => scrollToPage(Math.max(0, Math.min(S.pages.length - 1, (+e.target.value || 1) - 1))));
  document.querySelectorAll('.side-tab').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.side-tab').forEach(x => x.classList.toggle('active', x === b));
    document.querySelectorAll('.side-pane').forEach(p => p.classList.toggle('hidden', p.id !== b.dataset.pane));
    emit('side-tab');
  }));

  // κλικ σε κενό χώρο του viewer → αποεπιλογή
  $('#viewer').addEventListener('pointerdown', e => { if (e.target.id === 'viewer' || e.target.classList.contains('pages')) { finishEditing(); setSelection(null); } });

  if (kv.get('showSidebar') === '0') $('#app').classList.add('no-sidebar');
  applyLang(kv.get('lang') || 'el');
  if (S.pages.length) { showDoc(); emit('pages'); emit('doc'); applyFit(); } else showStart();
  if (!__ANDROID__) setTimeout(() => loadSystemFonts().catch(() => { }), 4000);
  if (kv.get('reading')) setReading(kv.get('reading'));
  const orgTop = () => { const t = document.querySelector('.topbar'); if (t) document.documentElement.style.setProperty('--org-top', t.getBoundingClientRect().bottom + 'px'); };
  orgTop(); addEventListener('resize', orgTop);
  if (__ANDROID__) {
    // Android: κέλυφος για κινητό/tablet (src/mobile.js), χωρίς τα κομμάτια των Windows
    import('./mobile.js').then(m => m.initMobile({
      S, emit, on, cmd, setTool, openFiles, save, closeDoc, confirmDiscard, recent, addRecent, showStart, showDoc,
      scrollToPage, setViewMode, setZoom, applyFit, finishEditing, setSelection, buildPdf, renderPdfPages,
      applyTheme, applyAppearance, setReading, readAloud, isReading, tr, ico, TOOLS, ALL_TOOLS, APP_VERSION, baseName, modeOf,
    })).catch(e => console.error(e));
  } else {
    setTimeout(() => firstRun().catch(() => { }), 900);
    setTimeout(() => checkForUpdates({ beforeInstall: async () => !S.dirty || await confirmDiscard() }).catch(() => { }), 6000);
  }
  window.__papyros = { welcomeDialog, firstRun, ico, setIconStyle, ICON_STYLES, S, cmd, openFiles, insertFiles, buildPdf, setTool, save, toDocx, toText, rasterizePdf };
}

// Δεξί κλικ σε μικρογραφία → μενού σελίδας
document.addEventListener('contextmenu', e => {
  const card = e.target.closest?.('.thumb');
  if (card) { e.preventDefault(); setTimeout(() => thumbMenu({ x: e.clientX, y: e.clientY }), 0); }
});

document.addEventListener('DOMContentLoaded', async () => {
  let pending = null, started = false;
  // στο Android αρχεία μπορούν να έρθουν και αργότερα («Άνοιγμα με» ενώ τρέχει το Papyros)
  await Win.init({ onClose: () => cmd('confirm-close'), onFiles: files => { if (__ANDROID__ && started) openFiles(files); else pending = files; } }).catch(e => console.warn(e));
  init();
  started = true;
  if (pending) openFiles(pending);
});
