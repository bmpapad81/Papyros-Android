// Παράθυρα διαλόγου, ειδοποιήσεις, υπογραφές, σφραγίδες.
import { escapeXml } from './core.js';
import { kv } from './platform.js';

export function toast(msg, kind = 'info', ms = 3200) {
  let host = document.getElementById('toasts');
  const t = document.createElement('div');
  t.className = 'toast ' + kind;
  t.textContent = msg;
  host.appendChild(t);
  setTimeout(() => { t.classList.add('out'); setTimeout(() => t.remove(), 300); }, ms);
}

// Μετακίνηση παραθύρου σέρνοντας τον τίτλο (μένει πάντα ένα κομμάτι του μέσα στην οθόνη)
export function makeDraggable(box, handle) {
  let dx = 0, dy = 0;
  handle.classList.add('drag-handle');
  handle.addEventListener('pointerdown', e => {
    if (e.button !== 0 || e.target.closest('button, input, select, textarea, a')) return;
    e.preventDefault();
    const sx = e.clientX - dx, sy = e.clientY - dy;
    const base = box.getBoundingClientRect();
    const bx = base.left - dx, by = base.top - dy;
    handle.setPointerCapture(e.pointerId);
    const move = ev => {
      const keep = 80;
      dx = Math.min(Math.max(ev.clientX - sx, keep - bx - base.width), innerWidth - keep - bx);
      dy = Math.min(Math.max(ev.clientY - sy, -by), innerHeight - 40 - by);
      box.style.transform = `translate(${dx}px, ${dy}px)`;
    };
    const up = () => { handle.removeEventListener('pointermove', move); handle.removeEventListener('pointerup', up); handle.removeEventListener('pointercancel', up); };
    handle.addEventListener('pointermove', move);
    handle.addEventListener('pointerup', up);
    handle.addEventListener('pointercancel', up);
  });
  // διπλό κλικ στον τίτλο: επιστροφή στο κέντρο
  handle.addEventListener('dblclick', e => { if (e.target.closest('button')) return; dx = dy = 0; box.style.transform = ''; });
}

export function modal({ title, body, buttons = [{ label: 'OK', value: true, primary: true }], width = 460, onOpen, cls = '' }) {
  return new Promise(resolve => {
    const back = document.createElement('div');
    back.className = 'modal-back';
    const box = document.createElement('div');
    box.className = 'modal' + (cls ? ' ' + cls : '');
    box.style.width = width + 'px';
    box.innerHTML = `<div class="modal-head"><h2>${escapeXml(title)}</h2><button class="icon-btn modal-x" aria-label="Κλείσιμο">✕</button></div><div class="modal-body"></div><div class="modal-foot"></div>`;
    const bodyEl = box.querySelector('.modal-body');
    if (typeof body === 'string') bodyEl.innerHTML = body; else if (body) bodyEl.appendChild(body);
    const foot = box.querySelector('.modal-foot');
    // αν τρέχει το «Άνοιγμα…» (busy), κρύβεται όσο είναι ανοιχτό το παράθυρο, αλλιώς σκεπάζει τα κουμπιά
    busyEl?.classList.add('hidden');
    const close = v => {
      back.remove(); document.removeEventListener('keydown', onKey, true);
      if (!document.querySelector('.modal-back')) busyEl?.classList.remove('hidden');
      resolve(v);
    };
    const api = { el: box, close };
    for (const b of buttons) {
      const btn = document.createElement('button');
      btn.className = 'btn' + (b.primary ? ' primary' : '') + (b.danger ? ' danger' : '') + (b.left ? ' push-left' : '');
      btn.textContent = b.label;
      btn.addEventListener('click', async () => {
        const v = typeof b.value === 'function' ? await b.value(api) : b.value;
        if (v !== undefined) close(v);
      });
      foot.appendChild(btn);
    }
    box.querySelector('.modal-x').addEventListener('click', () => close(null));
    makeDraggable(box, box.querySelector('.modal-head'));
    function onKey(e) {
      // μόνο το παράθυρο που είναι από πάνω απαντά στα πλήκτρα
      const backs = document.querySelectorAll('.modal-back');
      if (backs.length && backs[backs.length - 1] !== back) return;
      if (e.key === 'Escape') { e.stopPropagation(); close(null); }
      if (e.key === 'Enter' && e.target.tagName !== 'TEXTAREA' && e.target.tagName !== 'BUTTON') {
        const p = foot.querySelector('.primary'); if (p) { e.preventDefault(); p.click(); }
      }
    }
    document.addEventListener('keydown', onKey, true);
    back.appendChild(box);
    document.body.appendChild(back);
    onOpen?.(api);
    setTimeout(() => (box.querySelector('input,select,textarea') || foot.querySelector('.primary'))?.focus(), 30);
  });
}

export async function confirmBox(title, text, okLabel = 'OK', danger) {
  return await modal({
    title, body: `<p>${escapeXml(text)}</p>`,
    buttons: [{ label: 'Άκυρο', value: false }, { label: okLabel, value: true, primary: true, danger }],
  });
}

export async function askPassword(name, wrong) {
  const r = await modal({
    title: 'Αρχείο με κωδικό',
    body: `<p>${wrong ? '<b class="err">Λάθος κωδικός.</b> ' : ''}Το «${escapeXml(name)}» προστατεύεται με κωδικό.</p><input type="password" class="input" id="pw" placeholder="Κωδικός" autocomplete="off">`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Άνοιγμα', primary: true, value: api => api.el.querySelector('#pw').value }],
    width: 380,
  });
  return r;
}

let busyEl;
export function busy(msg) {
  if (!msg) { busyEl?.remove(); busyEl = null; return; }
  if (!busyEl) {
    busyEl = document.createElement('div');
    busyEl.className = 'busy';
    busyEl.innerHTML = '<div class="busy-box"><div class="spinner"></div><div class="busy-msg"></div></div>';
    document.body.appendChild(busyEl);
  }
  busyEl.querySelector('.busy-msg').textContent = msg;
}

// ---------- Υπογραφή ----------
const SIG_KEY = 'papyros.signatures';
function savedSigs() { return kv.getJSON('signatures', []); }
function storeSigs(a) { kv.setJSON('signatures', a.slice(0, 12)); }

export async function signatureDialog() {
  const wrap = document.createElement('div');
  wrap.innerHTML = `
    <div class="tabs" role="tablist">
      <button class="tab active" data-t="draw">Σχεδίαση</button>
      <button class="tab" data-t="type">Πληκτρολόγηση</button>
      <button class="tab" data-t="upload">Εικόνα</button>
      <button class="tab" data-t="saved">Αποθηκευμένες</button>
    </div>
    <div class="tabpane" data-p="draw">
      <canvas class="sig-pad" width="720" height="240"></canvas>
      <div class="row"><label>Χρώμα <select class="sig-color"><option value="#1a237e">Μπλε</option><option value="#111111">Μαύρο</option><option value="#b71c1c">Κόκκινο</option></select></label><button class="btn sig-clear">Καθαρισμός</button></div>
    </div>
    <div class="tabpane hidden" data-p="type">
      <input class="input sig-text" placeholder="Ονοματεπώνυμο" autocomplete="off" autocorrect="off" autocapitalize="words" spellcheck="false" enterkeyhint="done">
      <div class="sig-diag hidden" aria-live="off"></div>
      <div class="sig-styles"></div>
      <div class="row"><button class="btn sig-vary">Δημιουργία παραλλαγών</button><span class="muted small">Κάνε κλικ σε όποια σου αρέσει.</span></div>
    </div>
    <div class="tabpane hidden" data-p="upload">
      <p>Διάλεξε εικόνα υπογραφής (PNG με διάφανο φόντο ή JPG). Το λευκό φόντο αφαιρείται αυτόματα.</p>
      <input type="file" accept="image/*" class="sig-file">
      <img class="sig-up-prev" alt="">
    </div>
    <div class="tabpane hidden" data-p="saved"><div class="sig-list"></div></div>
    <label class="row"><input type="checkbox" class="sig-keep" checked> Αποθήκευση για επόμενη φορά</label>`;
  let tab = 'draw', upload = null, pick = null;
  const pad = wrap.querySelector('.sig-pad');
  const g = pad.getContext('2d');
  let drawing = false, has = false, last;
  const pos = e => { const r = pad.getBoundingClientRect(); return [(e.clientX - r.left) * pad.width / r.width, (e.clientY - r.top) * pad.height / r.height]; };
  pad.addEventListener('pointerdown', e => { drawing = true; last = pos(e); pad.setPointerCapture(e.pointerId); });
  pad.addEventListener('pointermove', e => {
    if (!drawing) return;
    const p = pos(e);
    g.strokeStyle = wrap.querySelector('.sig-color').value; g.lineWidth = 4.5; g.lineCap = 'round'; g.lineJoin = 'round';
    g.beginPath(); g.moveTo(...last); g.lineTo(...p); g.stroke(); last = p; has = true;
  });
  pad.addEventListener('pointerup', () => (drawing = false));
  wrap.querySelector('.sig-clear').addEventListener('click', () => { g.clearRect(0, 0, pad.width, pad.height); has = false; });
  const txt = wrap.querySelector('.sig-text');
  let typedPick = null;
  const stylesEl = wrap.querySelector('.sig-styles');
  // Προεπισκοπήσεις: φτιάχνονται εκτός σελίδας και μπαίνουν όλες μαζί στο τέλος. Μια νεότερη σχεδίαση ακυρώνει
  // την παλιότερη, και τίποτα δεν αλλάζει όσο το πληκτρολόγιο του κινητού «συνθέτει» λέξη. Στο Android, οι αλλαγές
  // γύρω από το πεδίο σε κάθε πλήκτρο έκαναν το πληκτρολόγιο να χάνει τον συγχρονισμό: το Backspace δεν έσβηνε και
  // οι προεπισκοπήσεις έμεναν σε παλιό κείμενο.
  let gen = 0, shown = null, composing = false;
  // Διάγνωση (κρυφή): 3 γρήγορα πατήματα στην καρτέλα «Πληκτρολόγηση» δείχνουν τι στέλνει το πληκτρολόγιο
  const diag = wrap.querySelector('.sig-diag');
  const dlog = [];
  const D = (msg) => {
    const t = new Date(); dlog.push(`${String(t.getSeconds()).padStart(2, '0')}.${String(t.getMilliseconds()).padStart(3, '0')} ${msg}`);
    if (dlog.length > 16) dlog.shift();
    if (!diag.classList.contains('hidden')) diag.textContent = `Papyros ${window.__mVersion || ''} · ${(navigator.userAgent.match(/Chrome\/[\d.]+/) || [''])[0]}\n` + dlog.join('\n');
  };
  const q = v => JSON.stringify(v);
  txt.addEventListener('keydown', e => D(`keydown key=${q(e.key)} code=${e.keyCode} comp=${e.isComposing} prevented=${e.defaultPrevented}`));
  txt.addEventListener('keydown', e => setTimeout(() => { if (e.defaultPrevented) D('  ↳ keydown σταματήθηκε από την εφαρμογή'); }, 0), true);
  txt.addEventListener('beforeinput', e => D(`beforeinput ${e.inputType} data=${q(e.data)} comp=${e.isComposing}`));
  txt.addEventListener('input', e => D(`input ${e.inputType} value=${q(txt.value)}`));
  txt.addEventListener('compositionstart', e => D(`compositionstart ${q(e.data)}`));
  txt.addEventListener('compositionupdate', e => D(`compositionupdate ${q(e.data)}`));
  txt.addEventListener('compositionend', e => D(`compositionend ${q(e.data)}`));
  txt.addEventListener('keyup', e => D(`keyup key=${q(e.key)} code=${e.keyCode} value=${q(txt.value)}`));
  let taps = [];
  wrap.querySelector('[data-t="type"]').addEventListener('click', () => {
    taps = [...taps.filter(t => Date.now() - t < 1500), Date.now()];
    if (taps.length >= 3) { taps = []; diag.classList.toggle('hidden'); D('διάγνωση ' + (diag.classList.contains('hidden') ? 'κρυφή' : 'ανοιχτή')); }
  });
  const renderStyles = (vary) => renderStyles0(vary).catch(e => D('ΣΦΑΛΜΑ προεπισκόπησης: ' + (e?.message || e)));
  const renderStyles0 = async (vary) => {
    const my = ++gen;
    D(`σχεδίαση ${my} για ${q(txt.value)}`);
    const name = txt.value.trim() || 'Ονοματεπώνυμο';
    const color = wrap.querySelector('.sig-color').value;
    shown = name + '|' + color;
    await loadSigFonts(name);
    if (my !== gen) return;
    const list = vary ? Array.from({ length: 10 }, (_, k) => { const b = SIG_STYLES[Math.floor(Math.random() * SIG_STYLES.length)]; return { font: b[1], label: b[0] + ' · παραλλαγή', skew: b[2] - 0.25 + Math.random() * 0.3, size: 52 + Math.random() * 18, wobble: 2 + Math.random() * 5, seed: Math.random() }; })
      : SIG_STYLES.map(([label, f, sk]) => ({ font: f, label, skew: sk, size: 60, wobble: 0 }));
    const frag = document.createDocumentFragment();
    for (const st of list) {
      await new Promise(r => setTimeout(r, 0));   // ανάσα για το πληκτρολόγιο ανάμεσα στις σχεδιάσεις
      if (my !== gen) return;
      const url = await typedSignature(name, color, st, true);
      if (!url) continue;
      const b = document.createElement('button');
      b.className = 'sig-opt'; b.dataset.text = name; b.innerHTML = `<img src="${url}" alt=""><small>${escapeXml(st.label)}</small>`;
      b.addEventListener('click', () => { typedPick = url; stylesEl.querySelectorAll('.sig-opt').forEach(x => x.classList.toggle('on', x === b)); });
      frag.appendChild(b);
    }
    if (my !== gen) return;
    stylesEl.replaceChildren(frag);
    D(`σχεδίαση ${my} έτοιμη`);
    typedPick = null;
  };
  let tmr;
  const schedule = () => { clearTimeout(tmr); tmr = setTimeout(() => { if (!composing) renderStyles(false); }, 350); };
  txt.addEventListener('input', schedule);
  txt.addEventListener('compositionstart', () => { composing = true; });
  txt.addEventListener('compositionend', () => { composing = false; schedule(); });
  // δίχτυ ασφαλείας: αν χαθεί κάποιο γεγονός του πληκτρολογίου, οι προεπισκοπήσεις ενημερώνονται ούτως ή άλλως
  const poll = setInterval(() => {
    if (!wrap.isConnected) { clearInterval(poll); return; }
    if (tab === 'type' && !composing && (txt.value.trim() || 'Ονοματεπώνυμο') + '|' + wrap.querySelector('.sig-color').value !== shown) schedule();
  }, 400);
  wrap.querySelector('.sig-vary').addEventListener('click', () => renderStyles(true));
  wrap.querySelector('.sig-color').addEventListener('change', () => renderStyles(false));
  wrap.querySelector('.sig-file').addEventListener('change', async e => {
    const f = e.target.files[0]; if (!f) return;
    upload = await removeWhite(await fileToDataUrl(f));
    wrap.querySelector('.sig-up-prev').src = upload;
  });
  const list = wrap.querySelector('.sig-list');
  const renderSaved = () => {
    const sigs = savedSigs();
    list.innerHTML = sigs.length ? '' : '<p class="empty-note">Δεν υπάρχουν αποθηκευμένες υπογραφές.</p>';
    sigs.forEach((s, i) => {
      const item = document.createElement('div'); item.className = 'sig-item';
      item.innerHTML = `<img src="${s}" alt=""><button class="icon-btn" title="Διαγραφή">✕</button>`;
      item.querySelector('img').addEventListener('click', () => { pick = s; list.querySelectorAll('.sig-item').forEach(x => x.classList.remove('on')); item.classList.add('on'); });
      item.querySelector('button').addEventListener('click', () => { const a = savedSigs(); a.splice(i, 1); storeSigs(a); renderSaved(); });
      list.appendChild(item);
    });
  };
  renderSaved();
  wrap.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => {
    tab = b.dataset.t;
    wrap.querySelectorAll('.tab').forEach(x => x.classList.toggle('active', x === b));
    wrap.querySelectorAll('.tabpane').forEach(p => p.classList.toggle('hidden', p.dataset.p !== tab));
  }));
  if (savedSigs().length) wrap.querySelector('[data-t="saved"]').click();

  const result = await modal({
    title: 'Υπογραφή', body: wrap, width: 560,
    buttons: [{ label: 'Άκυρο', value: null }, {
      label: 'Τοποθέτηση', primary: true, value: async () => {
        let url = null;
        if (tab === 'draw' && has) url = trimCanvas(pad);
        if (tab === 'type' && txt.value.trim()) url = typedPick || await typedSignature(txt.value.trim(), wrap.querySelector('.sig-color').value, { font: SIG_FONTS[0], skew: -0.12, size: 60, wobble: 0 });
        if (tab === 'upload') url = upload;
        if (tab === 'saved') url = pick;
        if (!url) { toast('Δημιούργησε ή διάλεξε πρώτα μια υπογραφή', 'warn'); return undefined; }
        if (tab !== 'saved' && wrap.querySelector('.sig-keep').checked) storeSigs([url, ...savedSigs().filter(s => s !== url)]);
        return url;
      },
    }],
  });
  return result;
}

function trimCanvas(c) {
  const g = c.getContext('2d');
  const d = g.getImageData(0, 0, c.width, c.height).data;
  let x1 = c.width, y1 = c.height, x2 = 0, y2 = 0;
  for (let y = 0; y < c.height; y++) for (let x = 0; x < c.width; x++) {
    if (d[(y * c.width + x) * 4 + 3] > 10) { x1 = Math.min(x1, x); y1 = Math.min(y1, y); x2 = Math.max(x2, x); y2 = Math.max(y2, y); }
  }
  if (x2 < x1) return null;
  const pad = 6;
  x1 = Math.max(0, x1 - pad); y1 = Math.max(0, y1 - pad); x2 = Math.min(c.width - 1, x2 + pad); y2 = Math.min(c.height - 1, y2 + pad);
  const o = document.createElement('canvas');
  o.width = x2 - x1 + 1; o.height = y2 - y1 + 1;
  o.getContext('2d').drawImage(c, x1, y1, o.width, o.height, 0, 0, o.width, o.height);
  return o.toDataURL('image/png');
}

// 10 στυλ γραφής, όλα με ενσωματωμένες γραμματοσειρές (δουλεύουν και χωρίς ίντερνετ).
// Γλώσσες: λατινικά (και με τόνους: πολωνικά, τουρκικά, ρουμανικά, αλβανικά κ.ά.), ελληνικά (και πολυτονικά),
// κυριλλικά (ρωσικά, βουλγαρικά, ουκρανικά, σερβικά κ.ά.) και βιετναμέζικα. Όπου μια γραμματοσειρά δεν έχει
// κάποια γράμματα (π.χ. η Caveat δεν έχει ελληνικά), τα παίρνει από την επόμενη στη σειρά.
// Για άλλες γραφές (αραβικά, εβραϊκά, κινέζικα κ.λπ.) χρησιμοποιείται η γραμματοσειρά του κινητού.
const SIG_STYLES = [
  ['Κλασική πλάγια', 'italic {s}px "PapyrosSign", "SigGaramond", serif', -0.05],
  ['Καλλιγραφική', 'italic 500 {s}px "SigAlegreya", "PapyrosSign", serif', -0.08],
  ['Garamond', 'italic {s}px "SigGaramond", "PapyrosSign", serif', -0.06],
  ['Λεπτή μοντέρνα', 'italic 300 {s}px "SigAdvent", "SigAlegreya", sans-serif', -0.12],
  ['Στρογγυλή', '{s}px "SigComfortaa", sans-serif', -0.22],
  ['Διδότ', '{s}px "SigDidot", "SigGaramond", serif', -0.28],
  ['Χειρόγραφη', '500 {s}px "SigCaveat", "SigAlegreya", cursive', -0.04],
  ['Γρήγορη γραφή', '500 {s}px "SigCaveat", "SigAdvent", cursive', -0.2],
  ['Πένα', '{s}px "SigMarck", "SigGaramond", cursive', -0.02],
  ['Πένα πλάγια', '{s}px "SigMarck", "SigAlegreya", cursive', -0.16],
];
// φορτώνει από κάθε γραμματοσειρά τα κομμάτια που χρειάζονται για αυτό το κείμενο (ανάλογα με τη γλώσσα)
async function loadSigFonts(text) {
  const sample = (text || '') + 'Αα';
  await Promise.all(SIG_STYLES.map(st => document.fonts.load(st[1].replace('{s}', '40'), sample).catch(() => { })));
}
const SIG_FONTS = SIG_STYLES.map(x => x[1]);
async function typedSignature(text, color, st = { font: SIG_FONTS[0], skew: -0.12, size: 60, wobble: 0 }, fontsReady = false) {
  if (!fontsReady) await loadSigFonts(text);
  const font = st.font.replace('{s}', Math.round(st.size));
  const c = document.createElement('canvas');
  const g = c.getContext('2d');
  g.font = font;
  const w = Math.ceil(g.measureText(text).width * 1.25) + 60;
  c.width = w; c.height = Math.ceil(st.size * 2);
  g.font = font; g.fillStyle = color; g.textBaseline = 'middle';
  g.setTransform(1, 0, st.skew, 1, 20 + st.size * 0.3, 0);
  if (!st.wobble) g.fillText(text, 0, c.height / 2);
  else {
    let x = 0;
    for (const ch of text) {
      const dy = Math.sin(x / 23 + (st.seed || 0) * 6) * st.wobble;
      g.fillText(ch, x, c.height / 2 + dy);
      x += g.measureText(ch).width * (0.94 + Math.random() * 0.1);
    }
  }
  return trimCanvas(c);
}

export function fileToDataUrl(f) {
  return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f instanceof Blob ? f : new Blob([f])); });
}
export function bytesToDataUrl(bytes, mime) { return fileToDataUrl(new Blob([bytes], { type: mime })); }

async function removeWhite(url) {
  const img = await loadImg(url);
  const c = document.createElement('canvas');
  const k = Math.min(1, 1200 / Math.max(img.width, img.height));
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  const g = c.getContext('2d');
  g.drawImage(img, 0, 0, c.width, c.height);
  const id = g.getImageData(0, 0, c.width, c.height);
  const d = id.data;
  for (let i = 0; i < d.length; i += 4) {
    const m = Math.min(d[i], d[i + 1], d[i + 2]);
    if (m > 225) d[i + 3] = 0; else if (m > 180) d[i + 3] = Math.round(d[i + 3] * (225 - m) / 45);
  }
  g.putImageData(id, 0, 0);
  return trimCanvas(c) || c.toDataURL('image/png');
}
export function loadImg(url) { return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; }); }

// ---------- Σφραγίδες ----------
export const STAMPS = [
  { text: 'ΕΓΚΡΙΘΗΚΕ', color: '#2e7d32' }, { text: 'ΑΠΟΡΡΙΦΘΗΚΕ', color: '#c62828' },
  { text: 'ΠΛΗΡΩΘΗΚΕ', color: '#1565c0' }, { text: 'ΠΡΟΣΧΕΔΙΟ', color: '#6d4c41' },
  { text: 'ΕΜΠΙΣΤΕΥΤΙΚΟ', color: '#c62828' }, { text: 'ΕΛΕΓΧΘΗΚΕ', color: '#2e7d32' },
  { text: 'ΑΝΤΙΓΡΑΦΟ', color: '#455a64' }, { text: 'ΕΠΕΙΓΟΝ', color: '#e65100' },
];
export async function stampDialog(initial) {
  const wrap = document.createElement('div');
  wrap.innerHTML = `<div class="stamp-grid">${STAMPS.map((s, i) => `<button class="stamp-opt" data-i="${i}" style="color:${s.color};border-color:${s.color}">${s.text}</button>`).join('')}</div>
    <div class="row"><input class="input st-text" placeholder="Δικό σου κείμενο" value="${escapeXml(initial?.text || '')}"><input type="color" class="st-color" value="${initial?.color || '#c62828'}"></div>
    <label class="row"><input type="checkbox" class="st-date"> Προσθήκη ημερομηνίας</label>`;
  let chosen = initial || null;
  wrap.querySelectorAll('.stamp-opt').forEach(b => b.addEventListener('click', () => {
    chosen = { ...STAMPS[+b.dataset.i] };
    wrap.querySelector('.st-text').value = chosen.text;
    wrap.querySelector('.st-color').value = chosen.color;
    wrap.querySelectorAll('.stamp-opt').forEach(x => x.classList.toggle('on', x === b));
  }));
  return await modal({
    title: 'Σφραγίδα', body: wrap, width: 520,
    buttons: [{ label: 'Άκυρο', value: null }, {
      label: initial ? 'Εφαρμογή' : 'Τοποθέτηση', primary: true, value: () => {
        let text = wrap.querySelector('.st-text').value.trim().toUpperCase();
        if (!text) { toast('Διάλεξε ή γράψε κείμενο σφραγίδας', 'warn'); return undefined; }
        if (wrap.querySelector('.st-date').checked) text += ' ' + new Date().toLocaleDateString('el-GR');
        return { text, color: wrap.querySelector('.st-color').value };
      },
    }],
  });
}
