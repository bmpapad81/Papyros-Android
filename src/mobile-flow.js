// Papyros για Android: έτοιμα σενάρια (ροές βήμα βήμα), π.χ. «Υπογραφή και αποστολή».
// Κάθε σενάριο έχει βήματα. Πάνω φαίνεται πάντα σε ποιο βήμα είσαι, κάτω το κουμπί «Επόμενο».
import { IO, shareFiles, native } from './platform.js';
import { escapeXml, fmtBytes } from './core.js';

let U;                 // βοηθητικά από το κέλυφος (mobile.js)
let flow = null;       // { id, step, ... }
const $ = s => document.querySelector(s);

export const SCENARIOS = [
  { id: 'sign', icon: 'sign', title: 'Υπογραφή και αποστολή', sub: 'Υπόγραψε και στείλε με email', steps: ['Αρχείο', 'Υπογραφή', 'Αποστολή'], color: '#2DD4BF' },
  { id: 'scan', icon: 'scan', title: 'Σάρωση σε PDF', sub: 'Από την κάμερα, καθαρό έγγραφο', steps: ['Κάμερα', 'Έλεγχος', 'PDF'], color: '#FBBF24' },
  { id: 'word', icon: 'word', title: 'Word σε PDF', sub: 'Μετατροπή και κοινοποίηση', steps: ['Αρχείο Word', 'Αποστολή'], color: '#60A5FA' },
  { id: 'compress', icon: 'compress', title: 'Συμπίεση για email', sub: 'Μικρότερο αρχείο για να χωράει', steps: ['Αρχείο', 'Αποστολή'], color: '#A78BFA' },
  { id: 'form', icon: 'form', title: 'Συμπλήρωση φόρμας', sub: 'Γράψε στα πεδία και υπόγραψε', steps: ['Αρχείο', 'Πεδία', 'Υπογραφή', 'Αποστολή'], color: '#F472B6' },
  { id: 'merge', icon: 'combine', title: 'Ένωση αρχείων', sub: 'Πολλά PDF ή εικόνες σε ένα', steps: ['Αρχεία', 'Αποστολή'], color: '#34D399' },
];
const byId = id => SCENARIOS.find(s => s.id === id);

export function initFlows(api) { U = api; }
export const flowActive = () => !!flow;

// ---------- βοηθητικά εμφάνισης ----------
function stepper(steps, active) {
  const compact = steps.length > 3;
  return `<div class="m-steps">${steps.map((n, i) => {
    const st = i < active ? 'done' : i === active ? 'on' : '';
    const dot = st === 'done' ? U.sv('check', 14) : String(i + 1);
    return `<div class="m-st ${st}"><span class="m-st-d">${dot}</span>${!compact || st === 'on' ? `<span class="m-st-n">${escapeXml(n)}</span>` : ''}</div>` + (i < steps.length - 1 ? '<i class="m-st-l"></i>' : '');
  }).join('')}</div>`;
}
function screen(html, { onBack } = {}) {
  const el = U.h(`<section class="m-flowscr" role="dialog">${html}</section>`);
  document.body.appendChild(el);
  let unback = null;
  const close = () => { unback?.(); el.remove(); };
  unback = U.pushBack(() => { el.remove(); onBack?.(); });
  return { el, close };
}
function head(title, step, total, icon = 'close') {
  return `<header class="m-fhead"><button class="m-ib" data-x aria-label="${icon === 'close' ? 'Κλείσιμο' : 'Πίσω'}">${U.sv(icon, 24)}</button><b>${escapeXml(title)}</b>${total ? `<span>Βήμα ${step} από ${total}</span>` : ''}</header>`;
}

// ---------- έναρξη ----------
export function startFlow(id, opts = {}) {
  const sc = byId(id);
  if (!sc) return;
  if (id === 'scan') { U.startScan(); return; }
  flow = { id, step: 0, sc };
  if (opts.skipPick) { flow.awaitDoc = true; return; }   // το αρχείο διαλέχτηκε ήδη (π.χ. από τη λίστα)
  if (id === 'merge') { flow.awaitDoc = true; U.A.cmd('combine'); watchCancel(); return; }
  if (id === 'word') { flow.awaitDoc = true; pickWord(); return; }
  pickScreen();
}
export function cancelFlow() { flow = null; renderBar(); }

// αν ο χρήστης ακυρώσει την επιλογή αρχείου, το σενάριο σβήνει
function watchCancel() {
  const t0 = Date.now();
  const iv = setInterval(() => {
    if (!flow || !flow.awaitDoc) { clearInterval(iv); return; }
    if (document.body.classList.contains('m-doc')) { clearInterval(iv); return; }
    if (Date.now() - t0 > 120000) { clearInterval(iv); flow = null; }
  }, 1000);
}
async function pickWord() {
  try {
    const files = await IO.open({ filters: [{ name: 'Word', extensions: ['docx'] }], multi: false });
    if (!files || !files.length) { flow = null; return; }
    await U.A.openFiles(files);
  } catch (e) { flow = null; U.toast('Σφάλμα: ' + (e?.message || e), 'error'); }
}

// ---------- Βήμα 1: επιλογή αρχείου ----------
function pickScreen() {
  const sc = flow.sc;
  const rec = U.A.recent().slice(0, 6);
  const meta = U.meta();
  const rows = rec.map((r, i) => {
    const m = meta[r.path] || {};
    return `<button class="m-fl" data-i="${i}">${m.th ? `<img src="${m.th}" alt="">` : '<span class="m-pdf">PDF</span>'}<span class="m-fl-t"><b>${escapeXml(r.name)}</b><small>${m.n ? `${m.n} σελ. · ` : ''}${escapeXml(U.relTime(r.t))}</small></span>${U.sv('chev', 18)}</button>`;
  }).join('');
  const question = { sign: 'Ποιο έγγραφο θα υπογράψεις;', compress: 'Ποιο αρχείο θα μικρύνεις;', form: 'Ποια φόρμα θα συμπληρώσεις;' }[sc.id] || 'Διάλεξε αρχείο';
  const { el, close } = screen(`${head(sc.title, 1, sc.steps.length)}${stepper(sc.steps, 0)}
    <div class="m-fbody">
      <h2 class="m-fq">${question}</h2>
      <div class="m-two">
        <button class="m-pillbtn m-big" data-open>${U.sv('folder', 20)}Από το κινητό</button>
        ${sc.id === 'sign' || sc.id === 'form' ? `<button class="m-pillbtn m-big" data-scan>${U.sv('camera', 20)}Σάρωση χαρτιού</button>` : ''}
      </div>
      ${rec.length ? `<h3 class="m-label">ΠΡΟΣΦΑΤΑ</h3><div class="m-list m-fl-list">${rows}</div>` : ''}
    </div>`, { onBack: () => { flow = null; } });
  el.querySelector('[data-x]').addEventListener('click', () => { close(); flow = null; });
  el.querySelector('[data-open]').addEventListener('click', async () => {
    flow.awaitDoc = true;
    close();
    try {
      const files = await IO.open({ filters: [{ name: 'PDF', extensions: ['pdf', 'docx'] }], multi: false });
      if (!files || !files.length) { flow = null; return; }
      await U.A.openFiles(files);
    } catch (e) { flow = null; U.toast('Σφάλμα: ' + (e?.message || e), 'error'); }
  });
  el.querySelector('[data-scan]')?.addEventListener('click', () => { flow.awaitDoc = true; close(); U.startScan({ openAfter: true }); watchCancel(); });
  el.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', async () => {
    flow.awaitDoc = true;
    close();
    await U.openRecent(rec[+b.dataset.i]);
    if (!document.body.classList.contains('m-doc')) flow = null;
  }));
}

// ---------- όταν ανοίξει το έγγραφο ----------
export function onDocShownFlow() {
  if (!flow || !flow.awaitDoc) return;
  flow.awaitDoc = false;
  const id = flow.id;
  flow.signs0 = signCount();
  if (id === 'sign') { flow.step = 1; renderBar(); setTimeout(() => U.A.setTool('sign'), 450); }
  else if (id === 'form') { flow.step = 1; renderBar(); setTimeout(() => U.openDrawer('forms'), 450); }
  else { flow.step = flow.sc.steps.length - 1; renderBar(); setTimeout(() => sendScreen(), 300); }
}
export function onDocClosedFlow() { if (flow && !flow.awaitDoc) { flow = null; renderBar(); } }

function signCount() { return U.A.S.pages.reduce((n, p) => n + (p.anns || []).filter(a => a.type === 'image' && a.signature).length, 0); }

// ---------- γραμμή σεναρίου μέσα στο έγγραφο ----------
export function renderBar() {
  let bar = $('#m-flowbar');
  if (!flow || flow.awaitDoc || !document.body.classList.contains('m-doc')) { bar?.remove(); document.body.classList.remove('m-inflow'); return; }
  const sc = flow.sc, step = flow.step;
  const next = sc.steps[step + 1];
  const hint = {
    sign: 'Διάλεξε υπογραφή και πάτα στη σελίδα, εκεί που θέλεις να μπει. Μπορείς να τη σύρεις μετά.',
    form: step === 1 ? 'Γράψε στα πεδία της φόρμας. Όταν τελειώσεις, πάτα «Επόμενο».' : 'Διάλεξε υπογραφή και πάτα στη σελίδα.',
  }[sc.id] || '';
  const html = `<div class="m-flowbar-in">
      <div class="m-fb-top"><b>${escapeXml(sc.title)}</b><span>Βήμα ${step + 1} από ${sc.steps.length}</span><button class="m-ib" data-fx aria-label="Τέλος σεναρίου">${U.sv('close', 20)}</button></div>
      ${stepper(sc.steps, step)}
      ${hint ? `<p class="m-fb-hint">${hint}</p>` : ''}
      <div class="m-fb-acts">
        ${sc.id === 'sign' || (sc.id === 'form' && step === 2) ? `<button class="m-pillbtn" data-again>${U.sv('sign', 18)}Υπογραφή</button>` : ''}
        ${next ? `<button class="m-btn primary" data-next>Επόμενο: ${escapeXml(next)} ${U.sv('right', 18)}</button>` : ''}
      </div></div>`;
  if (!bar) {
    bar = U.h(`<div id="m-flowbar" class="m-flowbar"></div>`);
    $('#app').appendChild(bar);
    bar.addEventListener('click', e => {
      if (e.target.closest('[data-fx]')) { flow = null; renderBar(); U.A.setTool('select'); return; }
      if (e.target.closest('[data-again]')) { U.A.setTool('sign'); return; }
      if (e.target.closest('[data-next]')) next_();
    });
  }
  bar.innerHTML = html;
  document.body.classList.add('m-inflow');
}
function next_() {
  if (!flow) return;
  const sc = flow.sc;
  if (sc.id === 'sign' && signCount() <= flow.signs0) {
    U.toast('Βάλε πρώτα την υπογραφή σου στη σελίδα', 'warn');
    U.A.setTool('sign');
    return;
  }
  U.A.finishEditing();
  U.A.setTool('select');
  U.closeDrawer();
  flow.step++;
  if (sc.id === 'form' && flow.step === 2) { flow.signs0 = signCount(); renderBar(); setTimeout(() => U.A.setTool('sign'), 250); return; }
  renderBar();
  sendScreen();
}

// ---------- Τελευταίο βήμα: αποστολή ----------
const OK_TEXT = { sign: 'Υπογράφηκε', form: 'Η φόρμα είναι έτοιμη', word: 'Μετατράπηκε σε PDF', compress: 'Έτοιμο για αποστολή', merge: 'Τα αρχεία ενώθηκαν' };
function outName() {
  const base = U.A.baseName(U.A.S.fileName || 'έγγραφο.pdf');
  const suf = { sign: ' – υπογεγραμμένο', form: ' – συμπληρωμένο' }[flow?.id] || '';
  return base + suf + '.pdf';
}
function defaults() {
  const base = U.A.baseName(U.A.S.fileName || 'έγγραφο');
  const sig = U.kv.get('mMailSig') || '';
  const msg = {
    sign: `Καλησπέρα,\nσας στέλνω το «${base}» υπογεγραμμένο.`, form: `Καλησπέρα,\nσας στέλνω τη φόρμα «${base}» συμπληρωμένη.`,
    word: `Καλησπέρα,\nσας στέλνω το «${base}» σε PDF.`, compress: `Καλησπέρα,\nσας στέλνω το «${base}».`, merge: `Καλησπέρα,\nσας στέλνω τα έγγραφα σε ένα αρχείο.`,
  }[flow?.id] || '';
  const subj = { sign: `Υπογεγραμμένο: ${base}`, form: `Συμπληρωμένη φόρμα: ${base}`, merge: 'Έγγραφα' }[flow?.id] || base;
  return { subj, msg: msg + (sig ? `\n\n${sig}` : '') };
}

export async function sendScreen() {
  if (!flow) flow = { id: 'share', step: 0, sc: { title: 'Αποστολή', steps: [] } };
  const sc = flow.sc, S = U.A.S;
  const total = sc.steps.length;
  const d = defaults();
  const last = U.kv.getJSON('mMailTo', []);
  const { el, close } = screen(`${head(sc.title, total || 0, total, 'back')}${total ? stepper(sc.steps, total - 1) : ''}
    <div class="m-fbody">
      <div class="m-okc"><span>${U.sv('check', 20)}</span><div><b>${escapeXml(OK_TEXT[flow.id] || 'Έτοιμο')}</b><small>${escapeXml(outName())} · ${S.pages.length} ${S.pages.length === 1 ? 'σελίδα' : 'σελίδες'}</small></div></div>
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
  const back = () => { if (flow && flow.sc.steps.length) { flow.step = Math.max(0, flow.step - 1); if (flow.id !== 'sign' && flow.id !== 'form') flow = null; renderBar(); } };
  el.querySelector('[data-x]').addEventListener('click', () => { close(); back(); });
  // μεγέθη: φτιάχνονται και τα δύο, για να ξέρεις από πριν πόσο θα είναι
  U.A.finishEditing();
  const built = {};
  let size = 'orig';
  const pick = k => { size = k; el.querySelectorAll('[data-size]').forEach(b => b.classList.toggle('on', b.dataset.size === k)); };
  pick('orig');
  el.querySelectorAll('[data-size]').forEach(b => b.addEventListener('click', () => pick(b.dataset.size)));
  const build = async k => {
    if (!built[k]) built[k] = U.A.buildPdf(k === 'small' ? { compress: 'medium' } : {});
    return built[k];
  };
  (async () => {
    try {
      const a = await build('orig');
      el.querySelector('[data-sz=orig]').textContent = fmtBytes(a.length);
      const b = await build('small');
      const better = b.length < a.length * 0.92;
      el.querySelector('[data-sz=small]').textContent = better ? `${fmtBytes(b.length)} · προτείνεται` : `${fmtBytes(b.length)} · ίδιο περίπου`;
      if (better && (a.length > 3 * 1024 * 1024 || flow?.id === 'compress')) pick('small');
    } catch (e) { console.warn(e); }
  })();
  const get = async () => {
    U.busy('Προετοιμασία του αρχείου…');
    try { return await build(size); } finally { U.busy(null); }
  };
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
      U.A.addRecent?.(path, outName());
      close(); doneScreen('save');
    } catch (e) { U.toast('Σφάλμα: ' + (e?.message || e), 'error'); }
  });
}

// ---------- Τέλος ----------
function doneScreen(how) {
  const id = flow?.id;
  const text = how === 'mail' ? 'Άνοιξε η εφαρμογή email με το αρχείο συνημμένο. Πάτα «Αποστολή» εκεί.'
    : how === 'share' ? 'Διάλεξε την εφαρμογή για να το στείλεις.' : 'Το αρχείο αποθηκεύτηκε.';
  const again = { sign: 'Υπογραφή άλλου εγγράφου', form: 'Άλλη φόρμα', compress: 'Συμπίεση άλλου αρχείου', word: 'Άλλο αρχείο Word', merge: 'Νέα ένωση' }[id];
  flow = null; renderBar();
  const { el, close } = screen(`<div class="m-done">
      <div class="m-done-ic"><span>${U.sv('check', 34)}</span></div>
      <b>Έτοιμο!</b><p>${text}</p>
      <div class="m-done-acts">
        <button class="m-btn primary" data-home>Στην αρχική</button>
        ${how !== 'save' ? `<button class="m-pillbtn m-big" data-save>${U.sv('save', 18)}Αποθήκευση αντιγράφου στο κινητό</button>` : ''}
        <button class="m-pillbtn m-big" data-stay>Συνέχεια στο έγγραφο</button>
        ${again ? `<button class="m-textbtn" data-again>${again}</button>` : ''}
      </div></div>`);
  el.querySelector('[data-home]').addEventListener('click', async () => { close(); await U.A.closeDoc(); });
  el.querySelector('[data-stay]').addEventListener('click', () => close());
  el.querySelector('[data-save]')?.addEventListener('click', async () => {
    try {
      U.busy('Αποθήκευση…');
      const bytes = await U.A.buildPdf();
      U.busy(null);
      const name = (U.A.baseName(U.A.S.fileName || 'έγγραφο') + ({ sign: ' – υπογεγραμμένο', form: ' – συμπληρωμένο' }[id] || '') + '.pdf');
      const path = await IO.saveAs(name, [{ name: 'PDF', extensions: ['pdf'] }]);
      if (!path) return;
      await IO.write(path, bytes);
      U.toast('Αποθηκεύτηκε');
    } catch (e) { U.toast('Σφάλμα: ' + (e?.message || e), 'error'); } finally { U.busy(null); }
  });
  el.querySelector('[data-again]')?.addEventListener('click', async () => { close(); const ok = await U.A.closeDoc(); void ok; setTimeout(() => startFlow(id), 300); });
  void native;
}
