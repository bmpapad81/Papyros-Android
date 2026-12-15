// Αυτόματες ενημερώσεις από τις εκδόσεις (Releases) του GitHub.
import * as N from '@neutralinojs/lib';
import { isDesktop, kv } from './platform.js';
import { modal, toast, busy } from './dialogs.js';
import { escapeXml } from './core.js';
import * as ed from '@noble/ed25519';

/* global __APP_VERSION__, __UPDATE_REPO__, __STORE__ */
export const APP_VERSION = typeof __APP_VERSION__ !== 'undefined' ? __APP_VERSION__ : '0.0.0';
// Αποθετήριο GitHub «χρήστης/όνομα». Μπορεί να αλλάξει και από τις Ρυθμίσεις.
// Έκδοση για το Microsoft Store: τις ενημερώσεις τις κάνει το Store
export const IS_STORE = typeof __STORE__ !== 'undefined' && !!__STORE__;
// Δημόσιο κλειδί Ed25519: κάθε ενημέρωση πρέπει να είναι υπογεγραμμένη με το αντίστοιχο ιδιωτικό κλειδί
const UPDATE_PUBKEY = 'dEXIbNe8JKp83QAZQ7rAC77CIiQeOiy4+cYrVBRjk1o=';
export const DEFAULT_REPO = (typeof __UPDATE_REPO__ !== 'undefined' && __UPDATE_REPO__) || 'USERNAME/papyros';

export function updateRepo() { return (kv.get('updateRepo') || DEFAULT_REPO).trim(); }
const configured = () => /^[\w.-]+\/[\w.-]+$/.test(updateRepo()) && !updateRepo().startsWith('USERNAME/');

function cmpVer(a, b) {
  const pa = a.replace(/^v/i, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  const pb = b.replace(/^v/i, '').split(/[.-]/).map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return d; }
  return 0;
}

async function latestRelease() {
  const r = await fetch(`https://api.github.com/repos/${updateRepo()}/releases/latest`, { headers: { Accept: 'application/vnd.github+json' }, cache: 'no-store' });
  if (r.status === 404) throw new Error('Δεν βρέθηκε έκδοση στο αποθετήριο ' + updateRepo());
  if (!r.ok) throw new Error('GitHub: ' + r.status);
  return await r.json();
}

// Τρόπος ενημέρωσης: 'ask' (ρωτάει), 'silent' (αθόρυβα στο κλείσιμο), 'manual' (μόνο όταν το ζητήσει ο χρήστης)
export function updateMode() {
  const m = kv.get('updateMode');
  if (m === 'ask' || m === 'silent' || m === 'manual') return m;
  return kv.get('autoUpdate') === '0' ? 'manual' : 'ask';
}
export function setUpdateMode(m) { kv.set('updateMode', m); kv.set('autoUpdate', m === 'manual' ? '0' : '1'); }

let beforeInstallFn = null;

/**
 * Έλεγχος για νέα έκδοση. manual: ο χρήστης το ζήτησε από το μενού.
 * beforeInstall: συνάρτηση που επιστρέφει true αν μπορεί να κλείσει το πρόγραμμα (αποθήκευση αλλαγών).
 */
export async function checkForUpdates({ manual = false, beforeInstall } = {}) {
  if (beforeInstall) beforeInstallFn = beforeInstall;
  if (IS_STORE) { if (manual) toast('Οι ενημερώσεις γίνονται αυτόματα από το Microsoft Store', 'info', 5000); return; }
  if (!configured()) {
    if (manual) toast('Δεν έχει οριστεί αποθετήριο ενημερώσεων (Ρυθμίσεις → Ενημερώσεις)', 'warn', 6000);
    return;
  }
  const mode = updateMode();
  if (!manual) {
    if (mode === 'manual') return;
    if (mode === 'silent' && await resumePending()) return; // υπάρχει ήδη έτοιμη ενημέρωση
    const last = +(kv.get('lastUpdateCheck') || 0);
    if (Date.now() - last < 20 * 3600 * 1000) return; // μία φορά την ημέρα
  }
  kv.set('lastUpdateCheck', String(Date.now()));
  let rel;
  try { if (manual) busy('Έλεγχος για ενημερώσεις…'); rel = await latestRelease(); }
  catch (e) { if (manual) toast('Ο έλεγχος απέτυχε: ' + e.message, 'error', 6000); return; }
  finally { if (manual) busy(null); }
  const ver = (rel.tag_name || '').replace(/^v/i, '');
  if (!ver || cmpVer(ver, APP_VERSION) <= 0) { if (manual) toast(`Έχεις την πιο πρόσφατη έκδοση (${APP_VERSION})`, 'ok'); return; }
  if (!manual && kv.get('skipVersion') === ver) return;
  const setup = (rel.assets || []).find(a => /setup.*\.exe$/i.test(a.name) || /\.exe$/i.test(a.name));
  const sha = (rel.assets || []).find(a => /\.sha256$/i.test(a.name));
  const sig = (rel.assets || []).find(a => /\.exe\.sig$/i.test(a.name));
  // αθόρυβα: λήψη και έλεγχος στο παρασκήνιο, εγκατάσταση στο κλείσιμο
  if (!manual && mode === 'silent' && setup && isDesktop) {
    try {
      const file = await fetchVerified(setup, sha, sig, ver, true);
      kv.setJSON('pendingUpdate', { ver, file, notes: String(rel.body || '').slice(0, 4000) });
      showPendingNotice();
    } catch (e) { console.warn('Αθόρυβη ενημέρωση:', e); }
    return;
  }
  const notes = escapeXml(rel.body || '').replace(/\n/g, '<br>');
  const r = await modal({
    title: 'Νέα έκδοση διαθέσιμη', width: 520,
    body: `<p>Υπάρχει νέα έκδοση του Papyros: <b>${escapeXml(ver)}</b> (έχεις την ${APP_VERSION}).</p>${notes ? `<div class="release-notes">${notes}</div>` : ''}`,
    buttons: [
      { label: 'Παράλειψη αυτής', value: 'skip', left: true },
      { label: 'Αργότερα', value: null },
      { label: setup && isDesktop ? 'Εγκατάσταση τώρα' : 'Άνοιγμα σελίδας', value: 'install', primary: true },
    ],
  });
  if (r === 'skip') { kv.set('skipVersion', ver); return; }
  if (r !== 'install') return;
  if (!setup || !isDesktop) { openUrl(rel.html_url); return; }
  if (beforeInstallFn && !(await beforeInstallFn())) return;
  try {
    const file = await fetchVerified(setup, sha, sig, ver, false);
    await runInstaller(file, rel.body || '', false);
  } catch (e) {
    busy(null);
    toast('Η ενημέρωση απέτυχε: ' + e.message, 'error', 8000);
  }
}

// ---------- Έτοιμη (κατεβασμένη) ενημέρωση ----------
function pending() { const p = kv.getJSON('pendingUpdate', null); return p && p.ver && p.file ? p : null; }
function clearPending() { return kv.setNow('pendingUpdate', ''); }

// Στην εκκίνηση: αν υπάρχει ήδη κατεβασμένη ενημέρωση, ξαναδείξε την ειδοποίηση
async function resumePending() {
  const p = pending();
  if (!p) return false;
  if (cmpVer(p.ver, APP_VERSION) <= 0 || !(await exists(p.file))) { clearPending(); return false; }
  showPendingNotice();
  return true;
}

async function exists(f) { try { await N.filesystem.getStats(f); return true; } catch { return false; } }

function showPendingNotice() {
  const p = pending(); if (!p || document.querySelector('.update-notice')) return;
  const n = document.createElement('div');
  n.className = 'update-notice';
  n.innerHTML = `<button class="icon-btn sm un-x" aria-label="Κλείσιμο">✕</button><b>Η έκδοση ${escapeXml(p.ver)} είναι έτοιμη</b>
    <div class="muted small">Κατέβηκε και ελέγχθηκε. Θα εγκατασταθεί αυτόματα όταν κλείσεις το Papyros.</div>
    <div class="un-btns"><button class="btn" data-a="notes">Τι νέο έχει</button><button class="btn primary" data-a="now">Εγκατάσταση τώρα</button></div>`;
  n.querySelector('.un-x').onclick = () => n.remove();
  n.querySelector('[data-a=notes]').onclick = () => modal({
    title: `Τι νέο έχει η έκδοση ${p.ver}`, width: 520,
    body: `<div class="release-notes">${escapeXml(p.notes || 'Βελτιώσεις και διορθώσεις.').replace(/\n/g, '<br>')}</div>`,
  });
  n.querySelector('[data-a=now]').onclick = async () => {
    if (beforeInstallFn && !(await beforeInstallFn())) return;
    n.remove(); await clearPending();
    await runInstaller(p.file, p.notes, false);
  };
  document.body.appendChild(n);
}

// Πόσα παράθυρα του Papyros είναι ανοιχτά (ο εγκαταστάτης τα κλείνει όλα)
async function instances() {
  try {
    const r = await N.os.execCommand('tasklist /FI "IMAGENAME eq Papyros.exe" /NH /FO CSV');
    return (r.stdOut || '').split(/\r?\n/).filter(l => /papyros\.exe/i.test(l)).length;
  } catch { return 1; }
}

/** Στο κλείσιμο: αν υπάρχει έτοιμη ενημέρωση (αθόρυβος τρόπος), εγκατέστησέ την χωρίς να ξανανοίξει το πρόγραμμα. */
export async function installPendingOnExit() {
  try {
    if (!isDesktop || IS_STORE || updateMode() !== 'silent') return;
    const p = pending();
    if (!p || cmpVer(p.ver, APP_VERSION) <= 0 || !(await exists(p.file))) { if (p) clearPending(); return; }
    if ((await instances()) > 1) return; // άλλο παράθυρο είναι ανοιχτό: την επόμενη φορά
    await clearPending();
    await runInstaller(p.file, p.notes, true);
  } catch (e) { console.warn(e); }
}

function openUrl(u) { if (isDesktop) N.os.open(u); else window.open(u, '_blank'); }

function b64(s) { return Uint8Array.from(atob(s.trim()), c => c.charCodeAt(0)); }

// Λήψη, έλεγχος ακεραιότητας και ψηφιακής υπογραφής. Επιστρέφει τη διαδρομή του εγκαταστάτη.
async function fetchVerified(setup, shaAsset, sigAsset, ver, quiet) {
  const step = t => { if (!quiet) busy(t); };
  try {
    step(`Λήψη της έκδοσης ${ver}…`);
    const tmp = (await N.os.getPath('temp')).replace(/[\\/]+$/, '');
    const file = `${tmp}\\Papyros-update-${ver}.exe`;
    const dl = await N.os.execCommand(`curl.exe -L -f -s -o "${file}" "${setup.browser_download_url}"`);
    if (dl.exitCode !== 0) throw new Error('η λήψη απέτυχε');
    if (shaAsset) {
      step('Έλεγχος ακεραιότητας…');
      const shaFile = `${file}.sha256`;
      const d2 = await N.os.execCommand(`curl.exe -L -f -s -o "${shaFile}" "${shaAsset.browser_download_url}"`);
      if (d2.exitCode !== 0) throw new Error('δεν βρέθηκε το αρχείο ελέγχου');
      const expected = (await N.filesystem.readFile(shaFile)).trim().split(/\s+/)[0].toLowerCase();
      const h = await N.os.execCommand(`powershell -NoProfile -Command "(Get-FileHash -Algorithm SHA256 -LiteralPath '${file}').Hash"`);
      const actual = (h.stdOut || '').trim().toLowerCase();
      if (!expected || expected !== actual) throw new Error('το αρχείο δεν πέρασε τον έλεγχο ακεραιότητας και δεν εγκαταστάθηκε');
    }
    // Ψηφιακή υπογραφή του δημιουργού (Ed25519): χωρίς σωστή υπογραφή δεν γίνεται εγκατάσταση
    step('Έλεγχος υπογραφής…');
    if (!sigAsset) throw new Error('η έκδοση δεν έχει υπογραφή και δεν εγκαταστάθηκε');
    const sigFile = `${file}.sig`;
    const d3 = await N.os.execCommand(`curl.exe -L -f -s -o "${sigFile}" "${sigAsset.browser_download_url}"`);
    if (d3.exitCode !== 0) throw new Error('δεν βρέθηκε η υπογραφή της έκδοσης');
    const sigBytes = b64(await N.filesystem.readFile(sigFile));
    const data = new Uint8Array(await N.filesystem.readBinaryFile(file));
    const ok = await ed.verifyAsync(sigBytes, data, b64(UPDATE_PUBKEY)).catch(() => false);
    if (!ok) throw new Error('η υπογραφή της έκδοσης δεν είναι έγκυρη και δεν εγκαταστάθηκε');
    return file;
  } finally { if (!quiet) busy(null); }
}

// Εκκίνηση του εγκαταστάτη ανεξάρτητα από το πρόγραμμα (δεν κλείνει μαζί του) και έξοδος.
// norun: μετά την εγκατάσταση να μην ξανανοίξει το πρόγραμμα (αθόρυβη ενημέρωση στο κλείσιμο).
async function runInstaller(file, notes, norun) {
  // σημειώσεις για το μήνυμα «ενημερώθηκε» στην επόμενη εκκίνηση
  await kv.setNow('updateNotes', String(notes || '').slice(0, 4000));
  if (!norun) busy('Εγκατάσταση…');
  await N.os.execCommand(`cmd /c start "" "${file}" /S /UPDATE${norun ? ' /NORUN' : ''}`, { background: true });
  if (!norun) setTimeout(() => N.app.exit(), 400);
}

/** Παράθυρο «Ενημερώσεις»: πώς γίνονται οι ενημερώσεις (ισχύει για όλες τις επόμενες). */
export async function updatesDialog() {
  if (IS_STORE) { await modal({ title: 'Ενημερώσεις', body: `<p>Έχεις την έκδοση <b>${APP_VERSION}</b>.</p><p>Οι ενημερώσεις γίνονται αυτόματα από το Microsoft Store.</p>` }); return; }
  const last = +(kv.get('lastUpdateCheck') || 0);
  const when = last ? new Date(last).toLocaleString('el-GR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'ποτέ';
  const opt = (v, t, d) => `<label class="upd-opt"><input type="radio" name="upd" value="${v}"><span><b>${t}</b><br><span class="muted small">${d}</span></span></label>`;
  const body = `<p style="margin-top:0">Έχεις την έκδοση <b>${APP_VERSION}</b> · τελευταίος έλεγχος: ${escapeXml(when)}</p>
    <h4 style="margin:12px 0 8px">Όταν βγαίνει νέα έκδοση:</h4>
    ${opt('ask', 'Να με ρωτάει (προτείνεται)', 'Εμφανίζεται το παράθυρο «Νέα έκδοση διαθέσιμη» με τις αλλαγές και τα κουμπιά «Εγκατάσταση τώρα», «Αργότερα», «Παράλειψη αυτής».')}
    ${opt('silent', 'Αθόρυβα, στο κλείσιμο του προγράμματος', 'Κατεβαίνει στο παρασκήνιο, ελέγχεται η ψηφιακή υπογραφή και εγκαθίσταται όταν κλείσεις το Papyros. Στο επόμενο άνοιγμα βλέπεις τι νέο έχει.')}
    ${opt('manual', 'Μόνο όταν το ζητήσω εγώ', 'Δεν γίνεται κανένας αυτόματος έλεγχος. Ελέγχεις από Ρυθμίσεις → Έλεγχος για ενημερώσεις τώρα.')}
    <div class="upd-foot"><span class="muted small">Ισχύει για όλες τις επόμενες ενημερώσεις.</span><button class="btn" id="upd-now">Έλεγχος τώρα</button></div>`;
  const sync = el => el.querySelectorAll('.upd-opt').forEach(l => l.classList.toggle('on', l.querySelector('input').checked));
  const r = await modal({
    title: 'Ενημερώσεις', body, width: 600,
    onOpen: api => {
      const cur = api.el.querySelector(`input[value=${updateMode()}]`); if (cur) cur.checked = true;
      sync(api.el);
      api.el.querySelectorAll('.upd-opt input').forEach(i => i.addEventListener('change', () => sync(api.el)));
      api.el.querySelector('#upd-now').onclick = () => api.close('check');
    },
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Εφαρμογή', primary: true, value: api => api.el.querySelector('.upd-opt input:checked')?.value || 'ask' }],
  });
  if (r === 'check') { await checkForUpdates({ manual: true }); return; }
  if (r) { setUpdateMode(r); toast('Αποθηκεύτηκε', 'ok'); }
}
