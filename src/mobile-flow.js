// Papyros για Android: «Έτοιμες εργασίες». Κάθε εργασία είναι βήματα με τη σειρά
// (π.χ. Άνοιγμα › Υπογραφή › Κοινοποίηση). Υπάρχουν έτοιμες, και ο χρήστης φτιάχνει δικές του.
import { IO, shareFiles } from './platform.js';
import { escapeXml, fmtBytes } from './core.js';

let U;                 // βοηθητικά από το κέλυφος (mobile.js)
let run = null;        // η εργασία που τρέχει: { task, i, awaitDoc, compress, signs0 }
const $ = s => document.querySelector(s);

// ---------- βήματα ----------
// entry: βήματα που φέρνουν το έγγραφο (μπαίνουν πάντα πρώτα)
export const STEPS = {
  open: { label: 'Άνοιγμα αρχείου', short: 'Άνοιγμα', icon: 'folder', entry: true },
  office: { label: 'Office σε PDF', short: 'Office', icon: 'word', entry: true },
  scan: { label: 'Σάρωση', short: 'Κάμερα', icon: 'scan', entry: true },
  images: { label: 'Εικόνες σε PDF', short: 'Εικόνες', icon: 'image', entry: true },
  merge: { label: 'Συνένωση', short: 'Συνένωση', icon: 'combine', entry: true },
  compress: { label: 'Συμπίεση', short: 'Συμπίεση', icon: 'compress' },
  sign: { label: 'Υπογραφή', short: 'Υπογραφή', icon: 'sign' },
  password: { label: 'Κωδικός', short: 'Κωδικός', icon: 'lock' },
  ocr: { label: 'Αναγνώριση κειμένου', short: 'OCR', icon: 'text' },
  save: { label: 'Αποθήκευση', short: 'Αποθήκευση', icon: 'save' },
  share: { label: 'Κοινοποίηση', short: 'Κοινοποίηση', icon: 'share' },
};
export const COLORS = ['#13786B', '#2B579A', '#2E7D32', '#7C3AED', '#C2410C', '#C62828'];
export const BUILTIN = [
  { id: 'scan-send', name: 'Σάρωση και αποστολή', icon: 'camera', color: '#13786B', steps: ['scan', 'share'], sub: 'Κάμερα › PDF › Email' },
  { id: 'office-share', name: 'Word σε PDF και κοινοποίηση', icon: 'word', color: '#2B579A', steps: ['office', 'share'], sub: 'Office › PDF › Κοινοποίηση' },
  { id: 'small-mail', name: 'Μικρό PDF για email', icon: 'compress', color: '#2E7D32', steps: ['open', 'compress', 'share'] },
  { id: 'sign-send', name: 'Υπογραφή και αποστολή', icon: 'sign', color: '#7C3AED', steps: ['open', 'sign', 'share'] },
  { id: 'photos-pdf', name: 'Φωτογραφίες σε ένα PDF', icon: 'image', color: '#C2410C', steps: ['images', 'save'], sub: 'Συλλογή › Σειρά › PDF' },
  { id: 'pwd-send', name: 'Με κωδικό και αποστολή', icon: 'lock', color: '#C62828', steps: ['open', 'password', 'share'], sub: 'Αρχείο › Κωδικός › Κοινοποίηση' },
];
export const subOf = t => t.sub || t.steps.map(s => STEPS[s]?.short || s).join(' › ');
export function allTasks() { return [...BUILTIN, ...U.kv.getJSON('mTasks', [])]; }
const taskById = id => allTasks().find(t => t.id === id);

export function initFlows(api) { U = api; }
export const flowActive = () => !!run;

// ---------- βοηθητικά εμφάνισης ----------
function stepper(steps, active) {
  const compact = steps.length > 3;
  return `<div class="m-steps">${steps.map((s, i) => {
    const n = STEPS[s]?.short || s;
    const st = i < active ? 'done' : i === active ? 'on' : '';
    const dot = st === 'done' ? U.sv('check', 14) : String(i + 1);
    return `<div class="m-st ${st}"><span class="m-st-d">${dot}</span>${!compact || st === 'on' ? `<span class="m-st-n">${escapeXml(n)}</span>` : ''}</div>` + (i < steps.length - 1 ? '<i class="m-st-l"></i>' : '');
  }).join('')}</div>`;
}
function screen(html, { onBack, cls = '' } = {}) {
  const el = U.h(`<section class="m-flowscr ${cls}" role="dialog">${html}</section>`);
  document.body.appendChild(el);
  let unback = null;
  const close = () => { unback?.(); el.remove(); };
  unback = U.pushBack(() => { el.remove(); onBack?.(); });
  return { el, close };
}
function head(title, step, total, icon = 'close') {
  return `<header class="m-fhead"><button class="m-ib" data-x aria-label="${icon === 'close' ? 'Κλείσιμο' : 'Πίσω'}">${U.sv(icon, 24)}</button><b>${escapeXml(title)}</b>${total ? `<span>Βήμα ${step} από ${total}</span>` : ''}</header>`;
}

// ---------- εκτέλεση ----------
// opts.fileFirst: το αρχείο ανοίγει αμέσως μετά (π.χ. από τα Πρόσφατα), οπότε το πρώτο βήμα περιμένει το έγγραφο
export function startTask(id, opts = {}) {
  const task = typeof id === 'string' ? taskById(id) : id;
  if (!task || !task.steps?.length) return;
  run = { task, i: 0, compress: false };
  if (opts.fileFirst) { run.awaitDoc = true; return; }
  step();
}
// συμβατότητα με τα σενάρια της 0.3
export function startFlow(id, opts) {
  const map = { sign: 'sign-send', word: 'office-share', compress: 'small-mail', scan: 'scan-send', form: 'sign-send' };
  if (id === 'merge') return startTask({ id: 'merge', name: 'Ένωση αρχείων', icon: 'combine', color: '#2E7D32', steps: ['merge', 'share'] }, opts);
  return startTask(map[id] || id, opts);
}
function step() {
  if (!run) return;
  const s = run.task.steps[run.i];
  if (!s) { finish(); return; }
  switch (s) {
    case 'open': pickScreen(); break;
    case 'office': run.awaitDoc = true; pickFiles([{ name: 'Office', extensions: ['docx', 'xlsx', 'pptx'] }]); break;
    case 'scan': run.awaitDoc = true; U.startScan({ openAfter: true }); watchCancel(); break;
    case 'images': run.awaitDoc = true; U.A.cmd('images-to-pdf'); watchCancel(); break;
    case 'merge': run.awaitDoc = true; U.A.cmd('combine'); watchCancel(); break;
    case 'compress': run.compress = true; advance(); break;
    case 'sign': run.signs0 = signCount(); renderBar(); setTimeout(() => U.A.setTool('sign'), 400); break;
    case 'password': renderBar(); setTimeout(() => U.A.cmd('security'), 300); break;
    case 'ocr': renderBar(); setTimeout(() => U.A.cmd('ocr'), 300); break;
    case 'save': renderBar(); saveStep(); break;
    case 'share': renderBar(); sendScreen(); break;
    default: advance();
  }
}
function advance() { if (!run) return; run.i++; step(); }
function finish() { const t = run?.task; run = null; renderBar(); if (t) U.toast(`«${t.name}»: έτοιμο`); }
export function cancelTask() { run = null; renderBar(); }

// αν ο χρήστης ακυρώσει την επιλογή αρχείου, η εργασία σβήνει
function watchCancel() {
  const t0 = Date.now();
  const iv = setInterval(() => {
    if (!run || !run.awaitDoc) { clearInterval(iv); return; }
    if (Date.now() - t0 > 180000) { clearInterval(iv); run = null; }
  }, 1500);
}
async function pickFiles(filters, initial) {
  try {
    const files = await IO.open({ filters, multi: false, initial });
    if (!files || !files.length) { run = null; return; }
    await U.A.openFiles(files);
  } catch (e) { run = null; U.toast('Σφάλμα: ' + (e?.message || e), 'error'); }
}

// ---------- Βήμα: επιλογή αρχείου ----------
function pickScreen() {
  const t = run.task, steps = t.steps;
  const rec = U.recentItems().slice(0, 6);
  const meta = U.meta();
  const rows = rec.map((r, i) => {
    const m = meta[r.path] || {};
    return `<button class="m-fl" data-i="${i}">${U.fileIcon(r.name)}<span class="m-fl-t"><b>${escapeXml(r.name)}</b><small>${m.n ? `${m.n} σελ. · ` : ''}${escapeXml(U.relTime(r.t))}</small></span>${U.sv('chev', 18)}</button>`;
  }).join('');
  const q = steps.includes('sign') ? 'Ποιο έγγραφο θα υπογράψεις;' : steps.includes('compress') ? 'Ποιο αρχείο θα μικρύνεις;' : steps.includes('password') ? 'Ποιο αρχείο θα κλειδώσεις;' : 'Διάλεξε αρχείο';
  const { el, close } = screen(`${head(t.name, 1, steps.length)}${stepper(steps, 0)}
    <div class="m-fbody">
      <h2 class="m-fq">${q}</h2>
      <div class="m-two">
        <button class="m-pillbtn m-big" data-open>${U.sv('folder', 20)}Από το κινητό</button>
        <button class="m-pillbtn m-big" data-scan>${U.sv('camera', 20)}Σάρωση χαρτιού</button>
      </div>
      ${rec.length ? `<h3 class="m-label">ΠΡΟΣΦΑΤΑ</h3><div class="m-list m-fl-list">${rows}</div>` : ''}
    </div>`, { onBack: () => { run = null; } });
  el.querySelector('[data-x]').addEventListener('click', () => { close(); run = null; });
  el.querySelector('[data-open]').addEventListener('click', () => { run.awaitDoc = true; close(); pickFiles([{ name: 'PDF', extensions: ['pdf', 'docx', 'xlsx', 'pptx'] }]); });
  el.querySelector('[data-scan]').addEventListener('click', () => { run.awaitDoc = true; close(); U.startScan({ openAfter: true }); watchCancel(); });
  el.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', async () => {
    run.awaitDoc = true;
    close();
    await U.openRecent(rec[+b.dataset.i]);
    if (!document.body.classList.contains('m-doc')) run = null;
  }));
}

// ---------- όταν ανοίξει το έγγραφο ----------
export function onDocShownFlow() {
  if (!run || !run.awaitDoc) return;
  run.awaitDoc = false;
  setTimeout(advance, 350);
}
export function onDocClosedFlow() { if (run && !run.awaitDoc) { run = null; renderBar(); } }
function signCount() { return U.A.S.pages.reduce((n, p) => n + (p.anns || []).filter(a => a.type === 'image' && a.signature).length, 0); }

// ---------- γραμμή εργασίας μέσα στο έγγραφο ----------
const HINT = {
  sign: 'Διάλεξε υπογραφή και πάτα στη σελίδα, εκεί που θέλεις να μπει. Μπορείς να τη σύρεις μετά.',
  password: 'Βάλε τον κωδικό στο παράθυρο. Θα χρειάζεται για να ανοίξει το αρχείο.',
  ocr: 'Η αναγνώριση κειμένου τρέχει. Όταν τελειώσει, πάτα «Επόμενο».',
};
export function renderBar() {
  let bar = $('#m-flowbar');
  const s = run?.task.steps[run.i];
  if (!run || run.awaitDoc || !document.body.classList.contains('m-doc') || !['sign', 'password', 'ocr'].includes(s)) { bar?.remove(); document.body.classList.remove('m-inflow'); return; }
  const t = run.task, i = run.i;
  const next = t.steps[i + 1];
  const html = `<div class="m-flowbar-in">
      <div class="m-fb-top"><span class="m-fb-dot" style="background:${t.color}"></span><b>${escapeXml(t.name)}</b><span>Βήμα ${i + 1} από ${t.steps.length}</span><button class="m-ib" data-fx aria-label="Τέλος εργασίας">${U.sv('close', 20)}</button></div>
      ${stepper(t.steps, i)}
      ${HINT[s] ? `<p class="m-fb-hint">${HINT[s]}</p>` : ''}
      <div class="m-fb-acts">
        ${s === 'sign' ? `<button class="m-pillbtn" data-again>${U.sv('sign', 18)}Υπογραφή</button>` : s === 'password' ? `<button class="m-pillbtn" data-pwd>${U.sv('lock', 18)}Κωδικός</button>` : ''}
        <button class="m-btn primary" data-next>${next ? `Επόμενο: ${escapeXml(STEPS[next]?.short || next)}` : 'Τέλος'} ${U.sv('right', 18)}</button>
      </div></div>`;
  if (!bar) {
    bar = U.h(`<div id="m-flowbar" class="m-flowbar"></div>`);
    $('#app').appendChild(bar);
    bar.addEventListener('click', e => {
      if (e.target.closest('[data-fx]')) { run = null; renderBar(); U.A.setTool('select'); return; }
      if (e.target.closest('[data-again]')) { U.A.setTool('sign'); return; }
      if (e.target.closest('[data-pwd]')) { U.A.cmd('security'); return; }
      if (e.target.closest('[data-next]')) nextFromBar();
    });
  }
  bar.innerHTML = html;
  document.body.classList.add('m-inflow');
}
function nextFromBar() {
  if (!run) return;
  const s = run.task.steps[run.i];
  if (s === 'sign' && signCount() <= run.signs0) { U.toast('Βάλε πρώτα την υπογραφή σου στη σελίδα', 'warn'); U.A.setTool('sign'); return; }
  if (s === 'password' && !U.A.S.security) { U.toast('Βάλε πρώτα κωδικό', 'warn'); U.A.cmd('security'); return; }
  U.A.finishEditing(); U.A.setTool('select'); U.closeDrawer();
  advance();
}

// ---------- έξοδος: όνομα, προεπιλογές email ----------
function outName() {
  const base = U.A.baseName(U.A.S.fileName || 'έγγραφο.pdf');
  const st = run?.task.steps || [];
  const suf = st.includes('sign') ? ' – υπογεγραμμένο' : st.includes('compress') ? ' – μικρό' : '';
  return base + suf + '.pdf';
}
function defaults() {
  const base = U.A.baseName(U.A.S.fileName || 'έγγραφο');
  const st = run?.task.steps || [];
  const sig = U.kv.get('mMailSig') || '';
  const msg = st.includes('sign') ? `Καλησπέρα,\nσας στέλνω το «${base}» υπογεγραμμένο.` : `Καλησπέρα,\nσας στέλνω το «${base}».`;
  const subj = st.includes('sign') ? `Υπογεγραμμένο: ${base}` : base;
  return { subj, msg: msg + (st.includes('password') ? '\n\nΤο αρχείο έχει κωδικό. Θα σας τον στείλω χωριστά.' : '') + (sig ? `\n\n${sig}` : '') };
}

// ---------- Αποθήκευση ----------
async function saveStep() {
  try {
    U.busy('Προετοιμασία του αρχείου…');
    const bytes = await U.A.buildPdf(run?.compress ? { compress: 'medium' } : {});
    U.busy(null);
    const path = await IO.saveAs(outName(), [{ name: 'PDF', extensions: ['pdf'] }]);
    if (!path) return;
    await IO.write(path, bytes);
    U.A.addRecent?.(path, outName()); if (signCount() > 0) U.markSigned?.(path);
    const last = !run?.task.steps[run.i + 1];
    if (last) doneScreen('save'); else advance();
  } catch (e) { U.busy(null); U.toast('Σφάλμα: ' + (e?.message || e), 'error'); }
}

// ---------- Κοινοποίηση / email ----------
export async function sendScreen() {
  const t = run?.task || { name: 'Αποστολή', steps: [] };
  const S = U.A.S, total = t.steps.length, d = defaults();
  const last = U.kv.getJSON('mMailTo', []);
  const okText = t.steps.includes('sign') ? 'Υπογράφηκε' : t.steps.includes('password') ? 'Κλειδώθηκε με κωδικό' : t.steps.includes('office') ? 'Μετατράπηκε σε PDF' : 'Έτοιμο για αποστολή';
  const { el, close } = screen(`${head(t.name, total, total, 'back')}${total ? stepper(t.steps, total - 1) : ''}
    <div class="m-fbody">
      <div class="m-okc"><span>${U.sv('check', 20)}</span><div><b>${okText}</b><small>${escapeXml(outName())} · ${S.pages.length} ${S.pages.length === 1 ? 'σελίδα' : 'σελίδες'}</small></div></div>
      <h3 class="m-label">ΜΕΓΕΘΟΣ ΑΡΧΕΙΟΥ</h3>
      <div class="m-sizes">
        <button data-size="orig"><b>Όπως είναι</b><small data-sz="orig">υπολογίζεται…</small></button>
        <button data-size="small"><b>Για email</b><small data-sz="small">υπολογίζεται…</small></button>
      </div>
      <h3 class="m-label">EMAIL</h3>
      <label class="m-fld"><span>Προς</span><input type="email" inputmode="email" autocomplete="email" list="m-mail-list" placeholder="email παραλήπτη" data-to></label>
      <datalist id="m-mail-list">${last.map(x => `<option value="${escapeXml(x)}">`).join('')}</datalist>
      <label class="m-fld"><span>Θέμα</span><input data-subj value="${escapeXml(d.subj)}"></label>
      <label class="m-fld m-fld-area"><span>Μήνυμα</span><textarea data-msg rows="4">${escapeXml(d.msg)}</textarea></label>
      <p class="m-note" style="text-align:left">Θα ανοίξει η εφαρμογή email σου (π.χ. Gmail) με όλα έτοιμα και το αρχείο συνημμένο. Εσύ πατάς μόνο «Αποστολή».</p>
    </div>
    <div class="m-ffoot">
      <button class="m-btn primary" data-mail>${U.sv('mail', 20)}Αποστολή με email</button>
      <div class="m-two"><button class="m-pillbtn" data-share>${U.sv('share', 18)}Άλλη εφαρμογή</button><button class="m-pillbtn" data-save>${U.sv('save', 18)}Αποθήκευση</button></div>
    </div>`, { onBack: () => back() });
  const back = () => {
    if (!run) return;
    const prev = run.task.steps[run.i - 1];
    if (prev && ['sign', 'password', 'ocr'].includes(prev)) { run.i--; renderBar(); if (prev === 'sign') U.A.setTool('sign'); }
    else { run = null; renderBar(); }
  };
  el.querySelector('[data-x]').addEventListener('click', () => { close(); back(); });
  U.A.finishEditing();
  const built = {};
  let size = run?.compress ? 'small' : 'orig';
  const pick = k => { size = k; el.querySelectorAll('[data-size]').forEach(b => b.classList.toggle('on', b.dataset.size === k)); };
  pick(size);
  el.querySelectorAll('[data-size]').forEach(b => b.addEventListener('click', () => pick(b.dataset.size)));
  const build = k => (built[k] ||= U.A.buildPdf(k === 'small' ? { compress: 'medium' } : {}));
  (async () => {
    try {
      const a = await build('orig');
      el.querySelector('[data-sz=orig]').textContent = fmtBytes(a.length);
      const b = await build('small');
      const better = b.length < a.length * 0.92;
      el.querySelector('[data-sz=small]').textContent = better ? `${fmtBytes(b.length)} · προτείνεται` : `${fmtBytes(b.length)} · ίδιο περίπου`;
      if (better && a.length > 3 * 1024 * 1024) pick('small');
    } catch (e) { console.warn(e); }
  })();
  const get = async () => { U.busy('Προετοιμασία του αρχείου…'); try { return await build(size); } finally { U.busy(null); } };
  const toEl = el.querySelector('[data-to]');
  el.querySelector('[data-mail]').addEventListener('click', async () => {
    const to = toEl.value.trim();
    if (to && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(to)) { U.toast('Το email του παραλήπτη δεν φαίνεται σωστό', 'warn'); toEl.focus(); return; }
    try {
      const bytes = await get();
      if (to) U.kv.setJSON('mMailTo', [to, ...last.filter(x => x !== to)].slice(0, 8));
      await shareFiles([{ name: outName(), bytes }], 'Αποστολή με email', { email: to, subject: el.querySelector('[data-subj]').value, text: el.querySelector('[data-msg]').value, emailOnly: true });
      close(); doneScreen('mail');
    } catch (e) { U.toast('Σφάλμα: ' + (e?.message || e), 'error'); }
  });
  el.querySelector('[data-share]').addEventListener('click', async () => {
    try {
      const bytes = await get();
      await shareFiles([{ name: outName(), bytes }], 'Κοινοποίηση', { subject: el.querySelector('[data-subj]').value, text: el.querySelector('[data-msg]').value });
      close(); doneScreen('share');
    } catch (e) { U.toast('Σφάλμα: ' + (e?.message || e), 'error'); }
  });
  el.querySelector('[data-save]').addEventListener('click', async () => {
    try {
      const bytes = await get();
      const path = await IO.saveAs(outName(), [{ name: 'PDF', extensions: ['pdf'] }]);
      if (!path) return;
      await IO.write(path, bytes);
      U.A.addRecent?.(path, outName()); if (signCount() > 0) U.markSigned?.(path);
      close(); doneScreen('save');
    } catch (e) { U.toast('Σφάλμα: ' + (e?.message || e), 'error'); }
  });
}

// ---------- Τέλος ----------
function doneScreen(how) {
  const t = run?.task;
  const text = how === 'mail' ? 'Άνοιξε η εφαρμογή email με το αρχείο συνημμένο. Πάτα «Αποστολή» εκεί.'
    : how === 'share' ? 'Διάλεξε την εφαρμογή για να το στείλεις.' : 'Το αρχείο αποθηκεύτηκε.';
  run = null; renderBar();
  const { el, close } = screen(`<div class="m-done">
      <div class="m-done-ic"><span>${U.sv('check', 34)}</span></div>
      <b>Έτοιμο!</b><p>${text}</p>
      <div class="m-done-acts">
        <button class="m-btn primary" data-home>Στην αρχική</button>
        ${how !== 'save' ? `<button class="m-pillbtn m-big" data-save>${U.sv('save', 18)}Αποθήκευση αντιγράφου στο κινητό</button>` : ''}
        <button class="m-pillbtn m-big" data-stay>Συνέχεια στο έγγραφο</button>
        ${t ? `<button class="m-textbtn" data-again>Ξανά: ${escapeXml(t.name)}</button>` : ''}
      </div></div>`);
  el.querySelector('[data-home]').addEventListener('click', async () => { close(); await U.A.closeDoc(); });
  el.querySelector('[data-stay]').addEventListener('click', () => close());
  el.querySelector('[data-save]')?.addEventListener('click', async () => {
    try {
      U.busy('Αποθήκευση…');
      const bytes = await U.A.buildPdf();
      U.busy(null);
      const path = await IO.saveAs(U.A.baseName(U.A.S.fileName || 'έγγραφο') + '.pdf', [{ name: 'PDF', extensions: ['pdf'] }]);
      if (!path) return;
      await IO.write(path, bytes);
      U.toast('Αποθηκεύτηκε');
    } catch (e) { U.toast('Σφάλμα: ' + (e?.message || e), 'error'); } finally { U.busy(null); }
  });
  el.querySelector('[data-again]')?.addEventListener('click', async () => { close(); await U.A.closeDoc(); setTimeout(() => startTask(t), 300); });
}

// =====================================================================
// «Νέα εργασία»: ο χρήστης φτιάχνει τη δική του
// =====================================================================
export function taskEditor(existing) {
  const t = existing ? JSON.parse(JSON.stringify(existing)) : { id: 'u' + Date.now().toString(36), name: '', color: COLORS[0], icon: 'play', steps: ['open', 'share'] };
  const { el, close } = screen(`<header class="m-fhead m-ehead"><button class="m-ib" data-x aria-label="Πίσω">${U.sv('back', 24)}</button><span class="m-eh-t"><b>${existing ? 'Επεξεργασία εργασίας' : 'Νέα εργασία'}</b><small>Έτοιμες εργασίες</small></span><button class="m-btn primary m-tab-only" data-save>Αποθήκευση εργασίας</button></header>
    <div class="m-editor">
      <aside class="m-ed-list m-tab-only"><h3 class="m-label">ΟΙ ΕΡΓΑΣΙΕΣ ΜΟΥ</h3><div class="m-ed-mine"></div><button class="m-dash" data-new>${U.sv('plus', 18)}Νέα εργασία</button></aside>
      <div class="m-ed-main">
        <label class="m-ed-l">Όνομα</label>
        <input class="m-ed-name" data-name placeholder="π.χ. Τιμολόγια για τον λογιστή" value="${escapeXml(t.name)}">
        <label class="m-ed-l">Βήματα (με τη σειρά)</label>
        <div class="m-ed-steps"></div>
        <button class="m-dash m-ph-only" data-add>${U.sv('plus', 18)}Προσθήκη βήματος</button>
        <label class="m-ed-l">Χρώμα</label>
        <div class="m-ed-colors">${COLORS.map(c => `<button data-c="${c}" style="background:${c}" aria-label="Χρώμα"></button>`).join('')}</div>
        <p class="m-ed-help m-ph-only">Βήματα που μπορείς να βάλεις: ${Object.values(STEPS).map(s => s.label.toLowerCase()).join(', ')}.</p>
      </div>
      <aside class="m-ed-pal m-tab-only"><h3 class="m-label">ΠΡΟΣΘΗΚΗ ΒΗΜΑΤΟΣ · πάτα για να μπει</h3><div class="m-ed-chips">${Object.entries(STEPS).map(([k, s]) => `<button data-addk="${k}">${U.sv(s.icon, 16)}${s.label}</button>`).join('')}</div>
        <p class="m-ed-help">Η εργασία εμφανίζεται στις «Έτοιμες εργασίες» της αρχικής και τρέχει τα βήματα με τη σειρά, ρωτώντας μόνο ό,τι χρειάζεται.</p></aside>
    </div>
    <div class="m-ffoot m-ph-only"><button class="m-btn primary" data-save>Αποθήκευση εργασίας</button></div>`, { cls: 'm-edscr' });
  const render = () => {
    el.querySelector('.m-ed-steps').innerHTML = t.steps.map((k, i) => `<div class="m-ed-step"><span class="m-ed-ic">${U.sv(STEPS[k].icon, 20)}</span><span class="m-ed-st"><small>Βήμα ${i + 1}</small><b>${STEPS[k].label}</b></span>
      ${i > 0 && !STEPS[k].entry ? `<button class="m-ib" data-up="${i}" aria-label="Πιο πάνω" ${i > 1 ? '' : 'disabled'}>${U.sv('up', 18)}</button>` : ''}<button class="m-ib" data-rm="${i}" aria-label="Αφαίρεση">${U.sv('close', 18)}</button></div>`).join('<i class="m-ed-link"></i>')
      || '<p class="m-ed-help">Πρόσθεσε τουλάχιστον ένα βήμα.</p>';
    el.querySelectorAll('[data-c]').forEach(b => b.classList.toggle('on', b.dataset.c === t.color));
    const list = U.kv.getJSON('mTasks', []);
    el.querySelector('.m-ed-mine').innerHTML = list.map(x => `<button class="m-ed-mrow ${x.id === t.id ? 'on' : ''}" data-edit="${x.id}"><i style="background:${x.color}"></i><span><b>${escapeXml(x.name)}</b><small>${escapeXml(subOf(x))}</small></span></button>`).join('') || '<p class="m-ed-help">Δεν έχεις φτιάξει ακόμα εργασία.</p>';
  };
  render();
  const add = k => {
    if (STEPS[k].entry) { if (t.steps.length && STEPS[t.steps[0]].entry) t.steps[0] = k; else t.steps.unshift(k); }   // το αρχείο έρχεται πάντα πρώτο
    else if (t.steps.includes(k)) { U.toast('Το βήμα υπάρχει ήδη', 'info'); return; }
    else {
      const end = t.steps.findIndex(s => s === 'save' || s === 'share');
      if (k === 'save' || k === 'share' || end < 0) t.steps.push(k); else t.steps.splice(end, 0, k);
    }
    render();
  };
  el.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.c) { t.color = b.dataset.c; render(); }
    else if (b.dataset.up) { const i = +b.dataset.up; [t.steps[i - 1], t.steps[i]] = [t.steps[i], t.steps[i - 1]]; render(); }
    else if (b.dataset.rm) { t.steps.splice(+b.dataset.rm, 1); render(); }
    else if (b.dataset.addk) add(b.dataset.addk);
    else if (b.hasAttribute('data-add')) {
      const pick = await U.actionSheet('Προσθήκη βήματος', Object.entries(STEPS).map(([k, s]) => ({ icon: s.icon, label: s.label, k })));
      if (pick) add(pick.k);
    } else if (b.dataset.edit) { const x = U.kv.getJSON('mTasks', []).find(y => y.id === b.dataset.edit); if (x) { close(); taskEditor(x); } }
    else if (b.hasAttribute('data-new')) { close(); taskEditor(); }
    else if (b.hasAttribute('data-x')) close();
    else if (b.hasAttribute('data-save')) {
      t.name = el.querySelector('[data-name]').value.trim();
      if (!t.name) { U.toast('Δώσε ένα όνομα στην εργασία', 'warn'); el.querySelector('[data-name]').focus(); return; }
      if (!t.steps.length) { U.toast('Πρόσθεσε βήματα', 'warn'); return; }
      if (!STEPS[t.steps[0]].entry) t.steps.unshift('open');
      t.icon = STEPS[t.steps.find(s => !STEPS[s].entry) || t.steps[0]].icon;
      const list = U.kv.getJSON('mTasks', []).filter(x => x.id !== t.id);
      U.kv.setJSON('mTasks', [...list, t]);
      U.toast('Η εργασία αποθηκεύτηκε');
      close(); U.renderHome?.();
    }
  });
}
export function deleteTask(id) { U.kv.setJSON('mTasks', U.kv.getJSON('mTasks', []).filter(x => x.id !== id)); }
