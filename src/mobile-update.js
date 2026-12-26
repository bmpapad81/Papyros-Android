// Papyros για Android: αυτόματες ενημερώσεις από τα Releases του αποθετηρίου papyros-android.
// Κάθε έκδοση έχει ένα update.json (έκδοση, αριθμός, μέγεθος, SHA-256, τι νέο υπάρχει).
// Το APK κατεβαίνει, ελέγχεται (SHA-256) και εγκαθίσταται μέσω του Android, που δέχεται μόνο
// APK υπογεγραμμένο με το ίδιο κλειδί.
// «Αυτόματα»: κατεβαίνει στο παρασκήνιο και εγκαθίσταται χωρίς ερώτηση όταν ο χρήστης φύγει από
// την εφαρμογή (Android 12+, αφού επιτραπεί μία φορά η «εγκατάσταση εφαρμογών» στο Papyros).
import { App } from '@capacitor/app';
import { P, native, inOtherScreen } from './platform.js';
import { escapeXml } from './core.js';

const REPO = 'bmpapad81/papyros-android';
const CHECK_EVERY = 3 * 3600 * 1000;   // έλεγχος σε κάθε άνοιγμα της εφαρμογής, το πολύ κάθε 3 ώρες
let U;                    // βοηθητικά από το κέλυφος
let info = { version: __APK_VERSION__, build: 0 };
let available = null;     // { versionName, versionCode, size, sha256, notes, apkUrl }
let downloaded = null;    // διαδρομή του APK που κατέβηκε
let busyDl = false;
let installing = false;

const mode = () => U.kv.get('mUpdMode') || 'auto';          // ask | auto | manual
const wifiOnly = () => U.kv.get('mUpdWifi') !== '0';
// η έκδοση είναι γραμμένη μέσα στην εφαρμογή όταν χτίζεται: δεν εξαρτάται από καμία ερώτηση στο Android
export const currentVersion = () => __APK_VERSION__;
const cmpVer = (a, b) => {
  const pa = String(a).split('.').map(n => parseInt(n, 10) || 0), pb = String(b).split('.').map(n => parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length, 3); i++) { const d = (pa[i] || 0) - (pb[i] || 0); if (d) return Math.sign(d); }
  return 0;
};
// νεότερη μόνο αν είναι μεγαλύτερη και η έκδοση και ο αριθμός (όπου τον ξέρουμε): ποτέ η ίδια ή παλιότερη
const isNewer = u => !!u && cmpVer(u.versionName, currentVersion()) > 0 && (!info.build || +u.versionCode > info.build);
const fmtMB = b => (b / 1048576).toFixed(b > 10485760 ? 0 : 1).replace('.', ',') + ' MB';
const hm = t => new Date(t).toLocaleString('el-GR', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });

export async function initUpdates(api) {
  U = api;
  if (!native) return;
  try { const i = await App.getInfo(); info = { version: i.version, build: +i.build || 0 }; } catch { }
  // μόλις ενημερώθηκε;
  const lastVer = U.kv.get('mLastVer');
  if (lastVer && cmpVer(currentVersion(), lastVer) > 0) setTimeout(() => U.toast(`Το Papyros ενημερώθηκε σε ${currentVersion()}`, 'info', 5000), 1500);
  U.kv.set('mLastVer', currentVersion());
  // το αρχείο που κατέβηκε: κρατιέται μόνο αν είναι για νεότερη έκδοση
  const ready = U.kv.getJSON('mUpdReady', null);
  if (ready && isNewer(ready)) { available = ready; downloaded = ready.path; }
  else { U.kv.set('mUpdReady', ''); P.clearUpdate().catch(() => { }); }
  P.addListener('updateProgress', p => onProgress?.(p));
  App.addListener('resume', () => { installing = false; afterInstallAttempt(); maybeCheck(); });
  App.addListener('pause', () => installInBackground());
  afterInstallAttempt();
  setTimeout(() => maybeCheck(), 5000);
}

async function maybeCheck() {
  if (mode() === 'manual') return;
  const lastCheck = +(U.kv.get('mUpdLast') || 0);
  if (Date.now() - lastCheck < CHECK_EVERY) { if (available) { showBanner(); notify(); } return; }
  await check(false).catch(() => { });
}

async function getJSON(url) {
  const { text } = await P.httpGet({ url });
  return JSON.parse(text);
}

// επιστρέφει true αν υπάρχει νεότερη έκδοση
export async function check(manual) {
  if (!native) { if (manual) U.toast('Ο έλεγχος γίνεται μόνο στο κινητό'); return false; }
  U.kv.set('mUpdLast', String(Date.now()));
  const rels = await getJSON(`https://api.github.com/repos/${REPO}/releases?per_page=10`);
  for (const r of rels) {
    if (r.draft) continue;
    const meta = r.assets.find(a => a.name === 'update.json');
    if (!meta) continue;
    const u = await getJSON(meta.browser_download_url);
    const apk = r.assets.find(a => a.name === u.apk);
    if (!apk) continue;
    if (isNewer(u)) {
      if (!(available && available.versionCode === u.versionCode)) { downloaded = null; U.kv.set('mUpdReady', ''); }
      available = { ...u, apkUrl: apk.browser_download_url };
      if (!manual && String(u.versionCode) === U.kv.get('mUpdSkip')) return false;
      showBanner();
      if (manual) (downloaded ? installDialog() : askDialog());
      else {
        notify();                              // μήνυμα «Υπάρχει διαθέσιμη ενημέρωση»
        if (mode() === 'auto') autoDownload();  // και λήψη στο παρασκήνιο, για να είναι έτοιμη
      }
      return true;
    }
    break;   // η πιο πρόσφατη έκδοση δεν είναι νεότερη
  }
  available = null; downloaded = null; U.kv.set('mUpdReady', '');
  showBanner();
  return false;
}

// ---------- Εγκατάσταση ----------
// «Αυτόματα»: όταν ο χρήστης φύγει από την εφαρμογή, εγκατάσταση χωρίς ερώτηση
async function installInBackground() {
  if (mode() !== 'auto' || !downloaded || !isNewer(available) || installing) return;
  if (inOtherScreen()) return;   // π.χ. είναι στον σαρωτή ή στην επιλογή αρχείου: δεν έφυγε από την εφαρμογή
  if (U.kv.get('mUpdNeedsTap') === String(available.versionCode)) return;   // θέλει ένα πάτημα: θα το ζητήσει μέσα στην εφαρμογή
  installing = true;
  try {
    const r = await P.installUpdate({ path: downloaded, silent: true });
    if (r.needsPermission) { U.kv.set('mUpdNeedsTap', String(available.versionCode)); installing = false; }
  } catch { installing = false; }
}
// τι έγινε με την τελευταία προσπάθεια (το Android μπορεί να ζήτησε επιβεβαίωση ενώ ο χρήστης έλειπε)
async function afterInstallAttempt() {
  let st;
  try { st = await P.updateStatus(); } catch { return; }
  if (!available) return;
  if (st.status === 'needsTap') U.kv.set('mUpdNeedsTap', String(available.versionCode));
  if (st.status === 'failed') U.toast('Η ενημέρωση δεν εγκαταστάθηκε' + (st.message ? ': ' + st.message : ''), 'error', 6000);
  showBanner();
  if (downloaded && isNewer(available) && (st.status === 'needsTap' || U.kv.get('mUpdNeedsTap') === String(available.versionCode)) && mode() !== 'manual')
    setTimeout(() => installDialog(), 800);
}

function showBanner() {
  const b = document.getElementById('m-upd-banner');
  if (!b) return;
  if (!available || String(available.versionCode) === U.kv.get('mUpdSkip')) { b.classList.add('hidden'); return; }
  b.classList.remove('hidden');
  b.innerHTML = `${U.sv('download', 22)}<span><b>Νέα έκδοση ${escapeXml(available.versionName)}</b><small>${downloaded ? 'Έτοιμη για εγκατάσταση' : 'Τι νέο υπάρχει και εγκατάσταση'}</small></span><em>Ενημέρωση</em>`;
  b.onclick = () => (downloaded ? installDialog() : askDialog());
}

// Μήνυμα «Υπάρχει διαθέσιμη ενημέρωση»: μία φορά την ημέρα για κάθε νέα έκδοση (όχι σε «Μόνο όταν το ζητήσω»)
function notify() {
  if (!available || !isNewer(available) || mode() === 'manual') return;
  if (String(available.versionCode) === U.kv.get('mUpdSkip')) return;
  if (document.querySelector('.m-dlg') || inOtherScreen()) return;
  const key = `${available.versionCode}@${new Date().toDateString()}`;
  if (U.kv.get('mUpdNotified') === key) return;
  U.kv.set('mUpdNotified', key);
  downloaded ? installDialog() : askDialog();
}

// ---------- Παράθυρα ----------
function dialog(html) {
  const back = U.h(`<div class="m-dlg-back"><section class="m-dlg" role="dialog">${html}</section></div>`);
  document.body.appendChild(back);
  const unback = U.pushBack(() => back.remove());
  return { el: back, close: () => { unback(); back.remove(); } };
}
function head(title) {
  return `<div class="m-dlg-head"><img src="icon.svg" alt="" width="52" height="52"><span><b>${title}</b>
    <small>Papyros ${escapeXml(available.versionName)}${available.size ? ' · ' + fmtMB(available.size) : ''} · έχεις την ${escapeXml(currentVersion())}</small>
    <small>από Babis-Marios Papadopoulos</small></span></div>`;
}
const notesHtml = () => {
  const notes = (available.notes || []).map(n => `<li>${escapeXml(n)}</li>`).join('');
  return notes ? `<div class="m-dlg-notes"><b>Τι διορθώθηκε και τι νέο υπάρχει</b><ul>${notes}</ul></div>` : '';
};
function askDialog() {
  if (!available || document.querySelector('.m-dlg')) return;
  const d = dialog(`${head('Υπάρχει διαθέσιμη ενημέρωση')}
    ${notesHtml()}
    <span class="m-dlg-safe">${U.sv('shield', 18)}Ελέγχεται η υπογραφή πριν την εγκατάσταση.</span>
    <button class="m-btn primary" data-go>Εγκατάσταση τώρα</button>
    <div class="m-two"><button class="m-textbtn" data-later>Αργότερα</button><button class="m-textbtn m-muted" data-skip>Παράλειψη αυτής</button></div>`);
  d.el.querySelector('[data-go]').addEventListener('click', () => { d.close(); downloadDialog(); });
  d.el.querySelector('[data-later]').addEventListener('click', () => d.close());
  d.el.querySelector('[data-skip]').addEventListener('click', () => { U.kv.set('mUpdSkip', String(available.versionCode)); d.close(); showBanner(); });
}

let onProgress = null;
let dlPromise = null;
function download(progress) {
  if (progress) onProgress = progress;
  if (dlPromise) return dlPromise;            // η λήψη τρέχει ήδη στο παρασκήνιο: συνεχίζει η ίδια
  busyDl = true;
  dlPromise = (async () => {
    const { path } = await P.downloadUpdate({ url: available.apkUrl, sha256: available.sha256 || '' });
    downloaded = path;
    U.kv.setJSON('mUpdReady', { versionName: available.versionName, versionCode: available.versionCode, size: available.size, notes: available.notes, sha256: available.sha256, apkUrl: available.apkUrl, path });
    return path;
  })().finally(() => { busyDl = false; onProgress = null; dlPromise = null; });
  return dlPromise;
}

function downloadDialog() {
  const step = (k, icon, t, sub) => `<div class="m-step" data-step="${k}"><i>${U.sv(icon, 18)}</i><span><b>${t}</b><small>${sub || ''}</small></span></div>`;
  const d = dialog(`<h2 class="m-dlg-title">Ενημέρωση σε ${escapeXml(available.versionName)}</h2>
    <div class="m-prog" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-label="Λήψη"><i></i></div><span class="m-prog-pc">0%</span>
    ${step('dl', 'download', 'Λήψη', '')}${step('sig', 'shield', 'Έλεγχος υπογραφής', '')}${step('inst', 'check', 'Εγκατάσταση', 'Το Android θα ζητήσει επιβεβαίωση')}
    <span class="m-dlg-info">Την πρώτη φορά το Android θα ζητήσει να επιτρέψεις στο Papyros να εγκαθιστά εφαρμογές. Οι ρυθμίσεις και τα αρχεία σου μένουν όπως είναι.</span>
    <button class="m-textbtn" data-cancel style="align-self:flex-end">Ακύρωση</button>`);
  const bar = d.el.querySelector('.m-prog i'), pc = d.el.querySelector('.m-prog-pc');
  const set = (k, state, sub) => { const s = d.el.querySelector(`[data-step="${k}"]`); s.className = 'm-step ' + state; if (sub != null) s.querySelector('small').textContent = sub; };
  set('dl', 'run');
  let cancelled = false;
  d.el.querySelector('[data-cancel]').addEventListener('click', () => { cancelled = true; P.cancelDownload().catch(() => { }); d.close(); });
  download(p => {
    const t = p.total > 0 ? p.total : available.size || 0;
    const v = t ? Math.min(100, Math.round(p.done * 100 / t)) : 0;
    bar.style.width = v + '%'; pc.textContent = v + '%';
    set('dl', 'run', t ? `${fmtMB(p.done)} από ${fmtMB(t)}` : fmtMB(p.done));
  }).then(async path => {
    if (cancelled) return;
    bar.style.width = '100%'; pc.textContent = '100%';
    set('dl', 'done'); set('sig', 'done', 'Σωστό αρχείο'); set('inst', 'run');
    await install(path, d);
  }).catch(e => {
    if (cancelled) return;
    d.close();
    U.toast('Η ενημέρωση δεν κατέβηκε: ' + (e?.message || e), 'error', 6000);
  });
}

async function install(path, d) {
  if (!isNewer(available)) { d?.close(); U.toast(`Έχεις ήδη την έκδοση ${currentVersion()}`); return; }
  installing = true;   // όσο φαίνεται η επιβεβαίωση του Android, να μην ξεκινήσει και η σιωπηλή
  const r = await P.installUpdate({ path, silent: false });
  if (r.needsPermission) {
    // ο χρήστης δίνει την άδεια στις ρυθμίσεις του Android και γυρίζει
    const once = await App.addListener('resume', async () => {
      once.remove();
      const ok = await P.canInstall();
      if (ok.allowed) { U.kv.set('mUpdNeedsTap', ''); await P.installUpdate({ path, silent: false }); d?.close(); }
    });
    return;
  }
  U.kv.set('mUpdNeedsTap', '');
  d?.close();
  showBanner();
}

function installDialog() {
  if (!available || !downloaded || !isNewer(available) || document.querySelector('.m-dlg')) return;
  const first = U.kv.get('mUpdNeedsTap') === String(available.versionCode);
  const d = dialog(`${head('Υπάρχει διαθέσιμη ενημέρωση')}
    <span class="m-dlg-info">Έχει ήδη κατέβει και είναι έτοιμη για εγκατάσταση.</span>
    ${notesHtml()}
    ${first ? `<span class="m-dlg-info">Μία φορά μόνο: το Android θα ζητήσει να επιτρέψεις στο Papyros να εγκαθιστά εφαρμογές. Από εκεί και πέρα οι ενημερώσεις γίνονται μόνες τους.</span>` : ''}
    <button class="m-btn primary" data-go>Εγκατάσταση</button><button class="m-textbtn" data-later>Αργότερα</button>`);
  d.el.querySelector('[data-go]').addEventListener('click', () => install(downloaded, d).catch(e => U.toast(String(e?.message || e), 'error')));
  d.el.querySelector('[data-later]').addEventListener('click', () => d.close());
}

async function autoDownload() {
  if (busyDl || downloaded) return;
  if (wifiOnly()) { const { wifi } = await P.isWifi(); if (!wifi) return; }
  try { await download(null); showBanner(); } catch { }   // η εγκατάσταση γίνεται όταν ο χρήστης φύγει από την εφαρμογή
}

// ---------- Ρυθμίσεις → Ενημερώσεις ----------
export function updatesScreen() {
  const { sv, h, kv, pushBack } = U;
  const radio = (v, t, s) => `<label class="m-opt"><input type="radio" name="upd" value="${v}" ${mode() === v ? 'checked' : ''}><span class="m-opt-txt"><b>${t}</b><small>${s}</small></span></label>`;
  const last = +(kv.get('mUpdLast') || 0);
  const el = h(`<section class="m-settings" aria-label="Ενημερώσεις">
    <header class="m-bar"><button class="m-ib" data-x aria-label="Πίσω">${sv('back', 24)}</button><div class="m-title"><b>Ενημερώσεις</b><small>Ρυθμίσεις</small></div></header>
    <div class="m-scroll">
      <div class="m-card-box m-verbox"><img src="icon.svg" alt="" width="44" height="44"><span><b>Papyros ${escapeXml(currentVersion())}</b>
        <small>από Babis-Marios Papadopoulos</small><small id="u-last">${last ? 'Τελευταίος έλεγχος: ' + hm(last) : 'Δεν έχει γίνει έλεγχος ακόμα'}</small></span></div>
      <button class="m-btn" data-check>${sv('refresh', 20)}Έλεγχος για νέα έκδοση τώρα</button>
      <h3 class="m-label">ΠΩΣ ΝΑ ΓΙΝΟΝΤΑΙ ΟΙ ΕΝΗΜΕΡΩΣΕΙΣ</h3>
      <div class="m-opts">
        ${radio('auto', 'Αυτόματα', 'Σε ειδοποιεί ότι υπάρχει νέα έκδοση, την κατεβάζει μόνη της και την εγκαθιστά όταν πατήσεις «Εγκατάσταση» ή όταν δεν χρησιμοποιείς την εφαρμογή')}
        ${radio('ask', 'Να με ρωτάει', 'Σε ειδοποιεί ότι υπάρχει νέα έκδοση και κατεβαίνει μόνο αν πατήσεις «Εγκατάσταση»')}
        ${radio('manual', 'Μόνο όταν το ζητήσω', 'Κανένας αυτόματος έλεγχος')}
      </div>
      <div class="m-card-box"><label class="m-switch"><span>Λήψη μόνο με Wi-Fi<small>Για να μη χαλάει τα δεδομένα του κινητού</small></span><input type="checkbox" id="u-wifi" ${wifiOnly() ? 'checked' : ''}><i></i></label></div>
      <p class="m-note" style="text-align:left">Η εγκατάσταση γίνεται όταν φύγεις από την εφαρμογή, ώστε να μη σου κλείσει ενώ διαβάζεις. Όταν το Papyros μπει στο Google Play, τις ενημερώσεις θα τις κάνει το Play και αυτή η σελίδα θα κρυφτεί.</p>
    </div></section>`);
  document.body.appendChild(el);
  const unback = pushBack(() => el.remove());
  el.querySelector('[data-x]').addEventListener('click', () => { unback(); el.remove(); });
  el.querySelectorAll('input[name=upd]').forEach(r => r.addEventListener('change', () => kv.set('mUpdMode', r.value)));
  el.querySelector('#u-wifi').addEventListener('change', e => kv.set('mUpdWifi', e.target.checked ? '1' : '0'));
  el.querySelector('[data-check]').addEventListener('click', async e => {
    const b = e.currentTarget; b.disabled = true;
    try {
      const yes = await check(true);
      if (!yes && native) U.toast(`Έχεις την πιο πρόσφατη έκδοση (${currentVersion()})`);
    } catch (err) { U.toast('Ο έλεγχος δεν έγινε: ' + (err?.message || err), 'error'); }
    b.disabled = false;
    const l = el.querySelector('#u-last'); const t = +(kv.get('mUpdLast') || 0); if (t) l.textContent = 'Τελευταίος έλεγχος: ' + hm(t);
  });
}
