// Εργαλεία εγγράφου: ιδιότητες, προστασία, σημάνσεις, σύγκριση, περικοπή, παρουσίαση, ανάγνωση, ρυθμίσεις.
import { S, emit, pushHistory, viewportOf, proxyOf, escapeXml, fmtBytes, getTextItems, loadLib, totalRot, pdfjsLib } from './core.js';
import { modal, toast, busy } from './dialogs.js';
import { extractLines } from './save.js';
import { annSvg } from './viewer.js';
import { marksFor } from './marks.js';
import { kv, Win } from './platform.js';
import { appearanceDialog, iconStylesDialog } from './appearance.js';
import { updateRepo, updateMode, setUpdateMode, APP_VERSION, IS_STORE } from './updater.js';
import { openDefaultApps } from './firstrun.js';

const $ = (root, s) => root.querySelector(s);
const val = (root, s) => $(root, s)?.value ?? '';

// ---------- Ιδιότητες ----------
// Γραμματοσειρές που χρησιμοποιεί το έγγραφο (από τις πρώτες σελίδες)
async function listFonts() {
  const seen = new Map();
  for (const p of S.pages.slice(0, 25)) {
    try {
      const pr = proxyOf(p);
      const ol = await pr.getOperatorList();
      for (let i = 0; i < ol.fnArray.length; i++) {
        if (ol.fnArray[i] !== pdfjsLib.OPS.setFont) continue;
        const id = ol.argsArray[i][0];
        if (seen.has(id)) continue;
        try { const f = pr.commonObjs.get(id); seen.set(id, { name: (f.name || id).replace(/^[A-Z]{6}\+/, ''), embedded: !f.missingFile }); } catch { }
      }
    } catch { }
  }
  const byName = new Map();
  for (const f of seen.values()) if (!byName.has(f.name)) byName.set(f.name, f);
  return [...byName.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export async function propertiesDialog(fileSize) {
  if (!S.pages.length) return;
  const src = S.sources[0];
  let info = {};
  try {
    const d = await loadLib(src);
    info = { title: d.getTitle() || '', author: d.getAuthor() || '', subject: d.getSubject() || '', keywords: d.getKeywords() || '', producer: d.getProducer() || '', creator: d.getCreator() || '', created: d.getCreationDate(), modified: d.getModificationDate() };
  } catch { }
  const m = { ...info, ...(S.meta || {}) };
  const head = new TextDecoder().decode(src.bytes.subarray(0, 12));
  const ver = (head.match(/%PDF-(\d\.\d)/) || [])[1] || '?';
  const vp = viewportOf(S.pages[S.current], 1);
  const mm = v => Math.round(v * 25.4 / 72);
  const fmtD = d => d ? d.toLocaleString('el-GR', __ANDROID__ ? { hourCycle: 'h23' } : undefined) : '—';  // Android: 24ωρη ώρα
  const body = `<div class="props-grid">
    <label>Τίτλος <input class="input" id="m-title" value="${escapeXml(m.title || '')}"></label>
    <label>Συγγραφέας <input class="input" id="m-author" value="${escapeXml(m.author || '')}"></label>
    <label>Θέμα <input class="input" id="m-subject" value="${escapeXml(m.subject || '')}"></label>
    <label>Λέξεις-κλειδιά <input class="input" id="m-keywords" value="${escapeXml(m.keywords || '')}"></label>
  </div>
  <table class="info-table">
    <tr><td>Αρχείο</td><td>${escapeXml(S.fileName || '—')}</td></tr>
    <tr><td>Θέση</td><td>${escapeXml(S.filePath || '—')}</td></tr>
    <tr><td>Μέγεθος</td><td>${fmtBytes(fileSize || src.bytes.length)}</td></tr>
    <tr><td>Σελίδες</td><td>${S.pages.length}</td></tr>
    <tr><td>Μέγεθος σελίδας</td><td>${mm(vp.width)} × ${mm(vp.height)} mm</td></tr>
    <tr><td>Έκδοση PDF</td><td>${ver}</td></tr>
    <tr><td>Κρυπτογράφηση</td><td>${src.encrypted ? 'Ναι' : 'Όχι'}</td></tr>
    <tr><td>Δημιουργήθηκε</td><td>${fmtD(info.created)}</td></tr>
    <tr><td>Τροποποιήθηκε</td><td>${fmtD(info.modified)}</td></tr>
    <tr><td>Εφαρμογή</td><td>${escapeXml(info.creator || '—')}</td></tr>
    <tr><td>Παραγωγός</td><td>${escapeXml(info.producer || '—')}</td></tr>
    <tr><td>Γραμματοσειρές</td><td class="font-cell"><span class="muted">…</span></td></tr>
  </table>`;
  const r = await modal({
    title: 'Ιδιότητες εγγράφου', body, width: 560,
    onOpen: api => listFonts().then(f => { const c = api.el.querySelector('.font-cell'); if (c) c.innerHTML = f.length ? f.map(x => `<div>${escapeXml(x.name)}${x.embedded ? '' : ' <span class="muted">(μη ενσωματωμένη)</span>'}</div>`).join('') : '<span class="muted">—</span>'; }),
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Εφαρμογή', primary: true, value: api => ({ title: val(api.el, '#m-title'), author: val(api.el, '#m-author'), subject: val(api.el, '#m-subject'), keywords: val(api.el, '#m-keywords') }) }],
  });
  if (!r) return;
  const changed = ['title', 'author', 'subject', 'keywords'].some(k => (r[k] || '') !== (m[k] || ''));
  if (changed) { pushHistory(); S.meta = r; toast('Οι ιδιότητες θα γραφτούν στην αποθήκευση', 'ok'); }
}

// ---------- Προστασία ----------
export async function securityDialog() {
  if (!S.pages.length) return;
  const sec = S.security || {};
  const perm = sec.permissions || { printing: 'highResolution', modifying: true, copying: true, annotating: true, fillingForms: true, contentAccessibility: true, documentAssembly: true };
  const chk = (k, label) => `<label class="chk-row"><input type="checkbox" data-perm="${k}" ${perm[k] ? 'checked' : ''}> ${label}</label>`;
  const body = `<p class="muted">Κρυπτογράφηση AES‑256. Ο κωδικός ανοίγματος χρειάζεται για να διαβαστεί το αρχείο· ο κωδικός κατόχου ελέγχει τα δικαιώματα.</p>
    <div class="props-grid">
      <label>Κωδικός ανοίγματος <input type="password" class="input" id="s-user" value="${escapeXml(sec.userPassword || '')}" autocomplete="new-password"></label>
      <label>Επιβεβαίωση <input type="password" class="input" id="s-user2" value="${escapeXml(sec.userPassword || '')}" autocomplete="new-password"></label>
      <label>Κωδικός κατόχου <input type="password" class="input" id="s-owner" value="${escapeXml(sec.ownerPassword || '')}" autocomplete="new-password"></label>
    </div>
    <h4>Επιτρέπεται</h4>
    <div class="perm-grid">
      <label class="chk-row"><input type="checkbox" data-perm="printing" ${perm.printing ? 'checked' : ''}> Εκτύπωση</label>
      ${chk('copying', 'Αντιγραφή κειμένου')}${chk('modifying', 'Τροποποίηση')}${chk('annotating', 'Σχόλια')}${chk('fillingForms', 'Συμπλήρωση φορμών')}${chk('documentAssembly', 'Αλλαγή σελίδων')}
    </div>
    <h4>Καθαρισμός</h4>
    <label class="chk-row"><input type="checkbox" id="s-sanitize" ${S.sanitize ? 'checked' : ''}> Αφαίρεση μεταδεδομένων, συνημμένων και σεναρίων κατά την αποθήκευση</label>`;
  const r = await modal({
    title: 'Προστασία εγγράφου', body, width: 520,
    buttons: [
      { label: 'Χωρίς κωδικό', value: 'none', left: true },
      { label: 'Άκυρο', value: null },
      {
        label: 'Εφαρμογή', primary: true, value: api => {
          const u = val(api.el, '#s-user'), u2 = val(api.el, '#s-user2'), o = val(api.el, '#s-owner');
          if (u !== u2) { toast('Οι κωδικοί δεν ταιριάζουν', 'warn'); return undefined; }
          const permissions = {};
          api.el.querySelectorAll('[data-perm]').forEach(c => { permissions[c.dataset.perm] = c.checked ? (c.dataset.perm === 'printing' ? 'highResolution' : true) : false; });
          permissions.contentAccessibility = true;
          return { u, o, permissions, sanitize: $(api.el, '#s-sanitize').checked };
        },
      },
    ],
  });
  if (!r) return;
  if (r === 'none') { S.security = null; emit('dirty-set'); toast('Το αρχείο θα αποθηκευτεί χωρίς κωδικό', 'ok'); return; }
  S.sanitize = r.sanitize;
  const restricted = Object.values(r.permissions).some(v => v === false);
  if (r.u || r.o || restricted) S.security = { userPassword: r.u, ownerPassword: r.o, permissions: r.permissions };
  else S.security = null;
  emit('dirty-set');
  toast(S.security ? 'Η προστασία θα εφαρμοστεί στην αποθήκευση' : 'Οι ρυθμίσεις αποθηκεύτηκαν', 'ok');
}

// ---------- Σημάνσεις ----------
const POS = [['b', 'c', 'Κάτω κέντρο'], ['b', 'r', 'Κάτω δεξιά'], ['b', 'l', 'Κάτω αριστερά'], ['t', 'c', 'Πάνω κέντρο'], ['t', 'r', 'Πάνω δεξιά'], ['t', 'l', 'Πάνω αριστερά']];
const posSelect = (cur) => `<select id="pos">${POS.map(p => `<option value="${p[0]}${p[1]}" ${cur && cur.join('') === p[0] + p[1] ? 'selected' : ''}>${p[2]}</option>`).join('')}</select>`;

function previewBox() { return '<div class="mark-preview"><svg></svg></div>'; }
function drawPreview(root, tmpMarks) {
  const svg = root.querySelector('.mark-preview svg');
  if (!svg || !S.pages.length) return;
  const page = S.pages[S.current];
  const saved = S.marks;
  S.marks = { ...S.marks, ...tmpMarks };
  const vp = viewportOf(page, 200 / viewportOf(page, 1).width);
  const ms = marksFor(page, S.current, S.pages.length);
  S.marks = saved;
  svg.setAttribute('width', vp.width); svg.setAttribute('height', vp.height);
  svg.innerHTML = `<rect width="100%" height="100%" fill="#fff"/><g transform="matrix(${vp.transform.join(',')})">${ms.map(m => annSvg(m)).join('')}</g>`;
}

export async function pageNumbersDialog() {
  const o = S.marks.pageNumbers || { format: '{n}', pos: ['b', 'c'], size: 10, start: 1, color: '#333333' };
  const body = `<div class="mark-layout"><div class="form-grid">
    <label>Μορφή <select id="fmt">${['{n}', '{n} / {N}', 'Σελίδα {n}', 'Σελίδα {n} από {N}', '- {n} -'].map(f => `<option ${f === o.format ? 'selected' : ''}>${f}</option>`).join('')}</select></label>
    <label>Θέση ${posSelect(o.pos)}</label>
    <label>Πρώτος αριθμός <input type="number" class="input small" id="start" value="${o.start || 1}" min="0"></label>
    <label>Μέγεθος <input type="number" class="input small" id="size" value="${o.size || 10}" min="5" max="48"></label>
    <label>Χρώμα <input type="color" id="color" value="${o.color || '#333333'}"></label>
    <label class="chk-row"><input type="checkbox" id="skip" ${o.skipFirst ? 'checked' : ''}> Χωρίς αριθμό στην πρώτη σελίδα</label>
  </div>${previewBox()}</div>`;
  const read = el => ({ format: val(el, '#fmt'), pos: val(el, '#pos').split(''), start: +val(el, '#start') || 1, size: +val(el, '#size') || 10, color: val(el, '#color'), skipFirst: $(el, '#skip').checked });
  await markDialog('Αριθμοί σελίδων', 'pageNumbers', body, read);
}

export async function headerFooterDialog() {
  const o = S.marks.header || { size: 9, color: '#555555' };
  const f = (k, label) => `<label>${label} <input class="input" id="${k}" value="${escapeXml(o[k] || '')}"></label>`;
  const body = `<div class="mark-layout"><div class="form-grid">
    <p class="muted small">Μπορείς να γράψεις {n} για αριθμό σελίδας, {N} για σύνολο, {date} για ημερομηνία, {file} για όνομα αρχείου.</p>
    ${f('tl', 'Κεφαλίδα αριστερά')}${f('tc', 'Κεφαλίδα κέντρο')}${f('tr', 'Κεφαλίδα δεξιά')}
    ${f('bl', 'Υποσέλιδο αριστερά')}${f('bc', 'Υποσέλιδο κέντρο')}${f('br', 'Υποσέλιδο δεξιά')}
    <label>Μέγεθος <input type="number" class="input small" id="size" value="${o.size || 9}" min="5" max="36"></label>
    <label>Χρώμα <input type="color" id="color" value="${o.color || '#555555'}"></label>
  </div>${previewBox()}</div>`;
  const read = el => ({ tl: val(el, '#tl'), tc: val(el, '#tc'), tr: val(el, '#tr'), bl: val(el, '#bl'), bc: val(el, '#bc'), br: val(el, '#br'), size: +val(el, '#size') || 9, color: val(el, '#color') });
  await markDialog('Κεφαλίδα και υποσέλιδο', 'header', body, read);
}

export async function watermarkDialog() {
  const o = S.marks.watermark || { text: 'ΕΜΠΙΣΤΕΥΤΙΚΟ', size: 60, color: '#c62828', opacity: 0.18, angle: 45 };
  const body = `<div class="mark-layout"><div class="form-grid">
    <label>Κείμενο <input class="input" id="text" value="${escapeXml(o.text || '')}"></label>
    <label>Μέγεθος <input type="number" class="input small" id="size" value="${o.size}" min="10" max="200"></label>
    <label>Γωνία <input type="number" class="input small" id="angle" value="${o.angle}" min="-90" max="90"></label>
    <label>Διαφάνεια <input type="range" id="opacity" min="0.05" max="1" step="0.05" value="${o.opacity}"></label>
    <label>Χρώμα <input type="color" id="color" value="${o.color}"></label>
  </div>${previewBox()}</div>`;
  const read = el => ({ text: val(el, '#text'), size: +val(el, '#size') || 60, angle: +val(el, '#angle') || 0, opacity: +val(el, '#opacity'), color: val(el, '#color') });
  await markDialog('Υδατογράφημα', 'watermark', body, read);
}

export async function batesDialog() {
  const o = S.marks.bates || { prefix: 'ΕΓΓ-', start: 1, digits: 6, suffix: '', pos: ['b', 'r'], size: 9, color: '#000000' };
  const body = `<div class="mark-layout"><div class="form-grid">
    <label>Πρόθεμα <input class="input" id="prefix" value="${escapeXml(o.prefix)}"></label>
    <label>Πρώτος αριθμός <input type="number" class="input small" id="start" value="${o.start}" min="0"></label>
    <label>Ψηφία <input type="number" class="input small" id="digits" value="${o.digits}" min="1" max="12"></label>
    <label>Επίθεμα <input class="input" id="suffix" value="${escapeXml(o.suffix)}"></label>
    <label>Θέση ${posSelect(o.pos)}</label>
    <label>Μέγεθος <input type="number" class="input small" id="size" value="${o.size}" min="5" max="36"></label>
  </div>${previewBox()}</div>`;
  const read = el => ({ prefix: val(el, '#prefix'), start: +val(el, '#start') || 0, digits: +val(el, '#digits') || 6, suffix: val(el, '#suffix'), pos: val(el, '#pos').split(''), size: +val(el, '#size') || 9, color: '#000000' });
  await markDialog('Αρίθμηση Bates', 'bates', body, read);
}

// «Εφαρμογή σε»: όλες, μονές, ζυγές ή συγκεκριμένες σελίδες
export function rangeField(o = {}) {
  const r = o.range || 'all';
  return `<div class="range-row"><label>Εφαρμογή σε <select class="rng-sel">
    <option value="all" ${r === 'all' ? 'selected' : ''}>Όλες τις σελίδες</option>
    <option value="odd" ${r === 'odd' ? 'selected' : ''}>Μονές σελίδες</option>
    <option value="even" ${r === 'even' ? 'selected' : ''}>Ζυγές σελίδες</option>
    <option value="custom" ${r.startsWith('custom') ? 'selected' : ''}>Σελίδες…</option></select></label>
    <input class="input rng-txt" placeholder="π.χ. 1-3, 5, 8-" value="${escapeXml(r.startsWith('custom:') ? r.slice(7) : '')}" style="${r.startsWith('custom') ? '' : 'display:none'}"></div>`;
}
export function readRange(el) {
  const v = el.querySelector('.rng-sel')?.value || 'all';
  return v === 'custom' ? 'custom:' + (el.querySelector('.rng-txt')?.value || '') : v;
}
export function wireRange(el) {
  const sel = el.querySelector('.rng-sel'), txt = el.querySelector('.rng-txt');
  sel?.addEventListener('change', () => { txt.style.display = sel.value === 'custom' ? '' : 'none'; if (sel.value === 'custom') txt.focus(); });
}

async function markDialog(title, key, body, read0) {
  if (!S.pages.length) return;
  body = body.replace('</div>' + previewBox() + '</div>', rangeField(S.marks[key] || {}) + '</div>' + previewBox() + '</div>');
  const read = el => ({ ...read0(el), range: readRange(el) });
  const r = await modal({
    title, body, width: 640,
    onOpen: api => {
      wireRange(api.el);
      const upd = () => drawPreview(api.el, { [key]: read(api.el) });
      api.el.addEventListener('input', upd); api.el.addEventListener('change', upd);
      setTimeout(upd, 0);
    },
    buttons: [
      ...(S.marks[key] ? [{ label: 'Αφαίρεση', value: 'remove', danger: true, left: true }] : []),
      { label: 'Άκυρο', value: null }, { label: 'Εφαρμογή', primary: true, value: api => read(api.el) },
    ],
  });
  if (!r) return;
  pushHistory();
  S.marks = { ...S.marks, [key]: r === 'remove' ? null : r };
  emit('anns'); emit('anns-changed');
}

// ---------- Περικοπή ----------
export async function cropRequest(page, rect) {
  const r = await modal({
    title: 'Περικοπή σελίδων',
    body: `<p>Να περικοπούν μόνο η τρέχουσα ή όλες οι σελίδες στο ίδιο πλαίσιο;</p>`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Όλες οι σελίδες', value: 'all' }, { label: 'Αυτή η σελίδα', value: 'one', primary: true }],
  });
  if (!r) return;
  pushHistory();
  const targets = r === 'all' ? S.pages : [page];
  for (const p of targets) {
    const [vx0, vy0, vx1, vy1] = proxyOf(p).view;
    const c = { x1: Math.max(vx0, rect.x1), y1: Math.max(vy0, rect.y1), x2: Math.min(vx1, rect.x2), y2: Math.min(vy1, rect.y2) };
    if (c.x2 - c.x1 > 10 && c.y2 - c.y1 > 10) p.crop = c;
  }
  emit('pages');
}
export function clearCrop() {
  if (!S.pages.some(p => p.crop)) return toast('Δεν υπάρχει περικοπή', 'info');
  pushHistory();
  for (const p of S.pages) delete p.crop;
  emit('pages');
}

// ---------- Σύγκριση ----------
export async function compareDialog(openFn) {
  if (!S.pages.length) return;
  const files = await openFn();
  if (!files || !files.length) return;
  busy('Σύγκριση…');
  try {
    const { buildPdf } = await import('./save.js');
    const a = await extractLines(await buildPdf({ noSecurity: true }));
    const b = await extractLines(files[0].data);
    const flat = pages => pages.flatMap((p, i) => p.lines.map(l => ({ t: l.text.trim(), p: i + 1 }))).filter(x => x.t);
    const A = flat(a), B = flat(b);
    const ops = diff(A.map(x => x.t), B.map(x => x.t));
    let html = '', added = 0, removed = 0;
    let ia = 0, ib = 0, ctx = 0;
    for (const op of ops) {
      if (op === '=') { ia++; ib++; ctx++; continue; }
      if (op === '-') { html += `<div class="diff del"><span>σελ. ${A[ia].p}</span>${escapeXml(A[ia].t)}</div>`; ia++; removed++; }
      else { html += `<div class="diff add"><span>σελ. ${B[ib].p}</span>${escapeXml(B[ib].t)}</div>`; ib++; added++; }
    }
    busy(null);
    await modal({
      title: 'Σύγκριση εγγράφων', width: 720,
      body: `<p>Τρέχον έγγραφο: <b>${a.length}</b> σελίδες · «${escapeXml(files[0].name)}»: <b>${b.length}</b> σελίδες<br>
        <span class="diff-legend del">− ${removed} γραμμές υπάρχουν μόνο στο τρέχον</span> <span class="diff-legend add">+ ${added} γραμμές μόνο στο δεύτερο</span></p>
        <div class="diff-list">${html || '<p class="muted">Τα κείμενα των δύο εγγράφων είναι ίδια.</p>'}</div>`,
    });
  } catch (e) { toast('Σφάλμα σύγκρισης: ' + e.message, 'error'); } finally { busy(null); }
}
function diff(a, b) {
  const n = a.length, m = b.length;
  if (n * m > 4e6) { // μεγάλα έγγραφα: απλή σύγκριση συνόλων
    const sb = new Set(b), sa = new Set(a);
    return [...a.map(x => sb.has(x) ? '=' : '-'), ...b.filter(x => !sa.has(x)).map(() => '+')].filter((x, i, arr) => x !== '=' || true);
  }
  const L = Array.from({ length: n + 1 }, () => new Uint32Array(m + 1));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) L[i][j] = a[i] === b[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  const ops = [];
  let i = 0, j = 0;
  while (i < n && j < m) {
    if (a[i] === b[j]) { ops.push('='); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) { ops.push('-'); i++; }
    else { ops.push('+'); j++; }
  }
  while (i < n) { ops.push('-'); i++; }
  while (j < m) { ops.push('+'); j++; }
  return ops;
}

// ---------- Παρουσίαση ----------
export async function presentation() {
  if (!S.pages.length) return;
  const ov = document.createElement('div');
  ov.className = 'present';
  ov.innerHTML = '<canvas></canvas><svg class="present-ov"></svg><div class="present-hint">← → για πλοήγηση · Esc για έξοδο</div>';
  document.body.appendChild(ov);
  await Win.fullscreen(true);
  let i = S.current, task = null;
  const show = async () => {
    const page = S.pages[i];
    const vp1 = viewportOf(page, 1);
    await new Promise(r => setTimeout(r, 60));
    const sc = Math.min(window.innerWidth / vp1.width, window.innerHeight / vp1.height);
    const vp = viewportOf(page, sc);
    const dpr = window.devicePixelRatio || 1;
    const c = ov.querySelector('canvas');
    c.width = Math.floor(vp.width * dpr); c.height = Math.floor(vp.height * dpr);
    c.style.width = vp.width + 'px'; c.style.height = vp.height + 'px';
    task?.cancel();
    task = proxyOf(page).render({ canvasContext: c.getContext('2d'), viewport: vp, transform: [dpr, 0, 0, dpr, 0, 0] });
    try { await task.promise; } catch { }
    const sv = ov.querySelector('svg');
    sv.setAttribute('width', vp.width); sv.setAttribute('height', vp.height);
    sv.style.width = vp.width + 'px'; sv.style.height = vp.height + 'px';
    sv.innerHTML = `<g transform="matrix(${vp.transform.join(',')})">${[...page.anns, ...marksFor(page, i, S.pages.length)].map(a => annSvg(a)).join('')}</g>`;
  };
  const close = async () => { document.removeEventListener('keydown', key, true); ov.remove(); await Win.fullscreen(false); emit('present-end'); };
  const key = e => {
    e.stopPropagation(); e.preventDefault();
    if (e.key === 'Escape') close();
    else if (['ArrowRight', 'ArrowDown', 'PageDown', ' ', 'Enter'].includes(e.key)) { if (i < S.pages.length - 1) { i++; show(); } }
    else if (['ArrowLeft', 'ArrowUp', 'PageUp', 'Backspace'].includes(e.key)) { if (i > 0) { i--; show(); } }
    else if (e.key === 'Home') { i = 0; show(); } else if (e.key === 'End') { i = S.pages.length - 1; show(); }
  };
  ov.addEventListener('click', e => { if (e.clientX < window.innerWidth / 3) { if (i > 0) i--; } else if (i < S.pages.length - 1) i++; show(); });
  ov.addEventListener('contextmenu', e => { e.preventDefault(); close(); });
  document.addEventListener('keydown', key, true);
  window.addEventListener('resize', show, { once: true });
  show();
}

// ---------- Ανάγνωση φωναχτά ----------
let reading = false;
export async function readAloud(scrollToPage) {
  const synth = window.speechSynthesis;
  if (!synth) return toast('Η ανάγνωση φωναχτά δεν υποστηρίζεται σε αυτόν τον υπολογιστή', 'warn');
  if (reading) { reading = false; synth.cancel(); toast('Η ανάγνωση σταμάτησε'); emit('reading'); return; }
  if (!S.pages.length) return;
  reading = true; emit('reading');
  let voices = synth.getVoices();
  if (!voices.length) { await new Promise(r => { synth.onvoiceschanged = r; setTimeout(r, 800); }); voices = synth.getVoices(); }
  for (let i = S.current; i < S.pages.length && reading; i++) {
    scrollToPage(i, true);
    const items = await getTextItems(S.pages[i]);
    const text = items.map(it => it.str + (it.hasEOL ? '\n' : ' ')).join('').replace(/\s+/g, ' ').trim();
    if (!text) continue;
    const greek = (text.match(/[Ͱ-Ͽἀ-῿]/g) || []).length > text.length * 0.2;
    const voice = voices.find(v => v.lang && v.lang.toLowerCase().startsWith(greek ? 'el' : 'en')) || null;
    const chunks = text.match(/[^.!;?·]{1,220}[.!;?·]?/g) || [text];
    for (const ch of chunks) {
      if (!reading) break;
      await new Promise(res => {
        const u = new SpeechSynthesisUtterance(ch);
        if (voice) u.voice = voice;
        u.lang = voice?.lang || (greek ? 'el-GR' : 'en-US');
        u.onend = res; u.onerror = res;
        synth.speak(u);
      });
    }
  }
  reading = false; emit('reading');
}
export function isReading() { return reading; }

// ---------- Ρυθμίσεις ----------
export async function settingsDialog(applyTheme) {
  const cur = {
    theme: kv.get('theme') || 'system', lang: kv.get('lang') || 'el', suffix: kv.get('compressSuffix') ?? '_compressed',
    fit: kv.get('defaultFit') || 'width', thumbs: kv.get('showSidebar') !== '0',
  };
  const body = `<div class="form-grid">
    <label>Θέμα <select id="theme"><option value="system">Όπως το σύστημα</option><option value="light">Φωτεινό</option><option value="dark">Σκοτεινό</option></select></label>
    <label>Γλώσσα / Language <select id="lang"><option value="el">Ελληνικά</option><option value="en">English</option></select></label>
    <div class="row"><button class="btn" id="open-look">Εμφάνιση…</button><button class="btn" id="open-icons">Στυλ εικονιδίων…</button></div>
    <label>Αρχική προβολή <select id="fit"><option value="width">Προσαρμογή στο πλάτος</option><option value="page">Ολόκληρη σελίδα</option><option value="100">100%</option></select></label>
    <label>Κατάληξη συμπιεσμένου αρχείου <input class="input" id="suffix" value="${escapeXml(cur.suffix)}" placeholder="(καμία – αντικατάσταση)"></label>
    <label class="chk-row"><input type="checkbox" id="thumbs" ${cur.thumbs ? 'checked' : ''}> Εμφάνιση πλαϊνής στήλης κατά την εκκίνηση</label>
    <h4>Ενημερώσεις (έκδοση ${APP_VERSION})</h4>
    ${IS_STORE ? '<p class="muted">Οι ενημερώσεις γίνονται αυτόματα από το Microsoft Store.</p>' : `<label>Όταν βγαίνει νέα έκδοση <select id="updmode"><option value="ask">Να με ρωτάει</option><option value="silent">Αθόρυβα, στο κλείσιμο</option><option value="manual">Μόνο όταν το ζητήσω</option></select></label>
    <label>Αποθετήριο GitHub <input class="input" id="repo" value="${escapeXml(updateRepo())}" placeholder="χρήστης/papyros"></label>`}
    <div class="row"><button class="btn" id="def-pdf">Ορισμός ως προεπιλογή για PDF…</button></div>
    <div class="row"><button class="btn" id="clr-recent">Καθαρισμός πρόσφατων</button><button class="btn" id="clr-sigs">Διαγραφή αποθηκευμένων υπογραφών</button></div>
  </div>`;
  const r = await modal({
    title: 'Ρυθμίσεις', body, width: 520,
    onOpen: api => {
      $(api.el, '#theme').value = cur.theme; $(api.el, '#lang').value = cur.lang; $(api.el, '#fit').value = cur.fit;
      if ($(api.el, '#updmode')) $(api.el, '#updmode').value = updateMode();
      $(api.el, '#open-look').onclick = () => { api.close(null); setTimeout(() => appearanceDialog(applyTheme), 0); };
      $(api.el, '#open-icons').onclick = () => { api.close(null); setTimeout(() => iconStylesDialog(), 0); };
      $(api.el, '#def-pdf').onclick = () => openDefaultApps();
      $(api.el, '#clr-recent').onclick = () => { kv.setJSON('recent', []); toast('Τα πρόσφατα καθαρίστηκαν', 'ok'); };
      $(api.el, '#clr-sigs').onclick = () => { kv.setJSON('signatures', []); toast('Οι υπογραφές διαγράφηκαν', 'ok'); };
    },
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Αποθήκευση', primary: true, value: api => ({ updmode: $(api.el, '#updmode') ? val(api.el, '#updmode') : null, repo: $(api.el, '#repo') ? val(api.el, '#repo').trim() : '', theme: val(api.el, '#theme'), lang: val(api.el, '#lang'), fit: val(api.el, '#fit'), suffix: val(api.el, '#suffix'), thumbs: $(api.el, '#thumbs').checked }) }],
  });
  if (!r) return;
  if (r.updmode) setUpdateMode(r.updmode);
  if (r.repo) kv.set('updateRepo', r.repo);
  kv.set('theme', r.theme); kv.set('lang', r.lang); kv.set('defaultFit', r.fit); kv.set('compressSuffix', r.suffix); kv.set('showSidebar', r.thumbs ? '1' : '0');
  applyTheme(r.theme);
  emit('lang');
}

void totalRot;
