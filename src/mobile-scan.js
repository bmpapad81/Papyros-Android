// Papyros για Android: σάρωση εγγράφων με την κάμερα.
// Ο σαρωτής εγγράφων της Google (Google Play Services) βρίσκει τις γωνίες, ισιώνει και παίρνει πολλές σελίδες.
// Χωρίς Google Play Services: απλή φωτογραφία με την κάμερα του κινητού. Στον browser (δοκιμές): επιλογή εικόνων.
import { PDFDocument } from 'pdf-lib';
import { Capacitor } from '@capacitor/core';
import { P, native, IO } from './platform.js';
import { ocrDialog } from './convert.js';
import { escapeXml } from './core.js';

let U;                 // βοηθητικά από το κέλυφος (mobile.js)
let pages = [];        // { src, rot }
let el = null, unback = null;

const pad = n => String(n).padStart(2, '0');
function defaultName() {
  const d = new Date();
  return `Σάρωση ${pad(d.getDate())}-${pad(d.getMonth() + 1)}-${d.getFullYear()} ${pad(d.getHours())}-${pad(d.getMinutes())}`;
}

// φέρνει νέες σελίδες από την κάμερα· επιστρέφει πόσες ήρθαν
async function capture() {
  if (!native) {
    const files = await IO.open({ multi: true, filters: [{ name: 'Εικόνες', extensions: ['jpg', 'jpeg', 'png', 'webp'] }] });
    for (const f of files || []) pages.push({ src: URL.createObjectURL(new Blob([f.data])), rot: 0 });
    return (files || []).length;
  }
  let res;
  try {
    res = await P.scanDocument({ pageLimit: 40 });
  } catch (e) {
    const code = String(e?.code || '');
    if (code === 'NOT_READY') {
      // υπάρχουν υπηρεσίες Google Play, αλλά ο σαρωτής κατεβαίνει ακόμα (γίνεται μόνο την πρώτη φορά)
      const pick = await U.actionSheet('Ο σαρωτής ετοιμάζεται', [
        { icon: 'refresh', label: 'Δοκίμασε ξανά σε λίγο', v: 'later' },
        { icon: 'camera', label: 'Απλή φωτογραφία με την κάμερα', v: 'photo' },
      ]);
      if (pick?.v !== 'photo') { if (pick) U.toast('Ο σαρωτής κατεβαίνει μόνος του, σε λίγο θα είναι έτοιμος.', 'info', 5000); return 0; }
      res = await P.takePhoto();
    } else if (code === 'UNAVAILABLE') {
      // χωρίς υπηρεσίες Google Play: απλή κάμερα
      if (!U.kv.get('mScanFallbackNote')) { U.kv.set('mScanFallbackNote', '1'); U.toast('Ο σαρωτής της Google δεν υπάρχει σε αυτό το κινητό: ανοίγει η απλή κάμερα.', 'info', 6000); }
      res = await P.takePhoto();
    } else throw e;
  }
  for (const path of res.pages || []) pages.push({ src: Capacitor.convertFileSrc(path), rot: 0, path });
  return (res.pages || []).length;
}

export async function startScan(api) {
  U = api;
  pages = [];
  try {
    const n = await capture();
    if (!n) return;            // ακύρωσε
    openReview();
  } catch (e) {
    U.toast('Η σάρωση δεν ξεκίνησε: ' + (e?.message || e), 'error', 6000);
  }
}

// ---------- Οθόνη «μετά τη σάρωση» ----------
const FILTERS = { auto: 'contrast(1.15) brightness(1.05) saturate(1.05)', color: 'none', bw: 'grayscale(1) contrast(1.7) brightness(1.08)' };
function openReview() {
  const { sv, h, kv, pushBack } = U;
  el?.remove();
  const filter = kv.get('mScanFilter') || 'auto';
  const ocr = kv.get('mScanOcr') !== '0';
  el = h(`<section class="m-settings m-scan" aria-label="Μετά τη σάρωση">
    <header class="m-bar"><button class="m-ib" data-x aria-label="Πίσω">${sv('back', 24)}</button>
      <div class="m-title"><b>Σάρωση</b><small id="sc-count"></small></div></header>
    <div class="m-scroll">
      <div class="m-sc-strip" id="sc-strip"></div>
      <p class="m-note" style="text-align:left">Πάτησε μια σελίδα για περιστροφή, μετακίνηση ή διαγραφή.</p>
      <h3 class="m-label">ΧΡΩΜΑ</h3>
      <div class="m-seg m-seg3" role="group" aria-label="Χρώμα">
        <button data-f="auto" class="${filter === 'auto' ? 'on' : ''}">Αυτόματα</button><button data-f="color" class="${filter === 'color' ? 'on' : ''}">Χρώμα</button><button data-f="bw" class="${filter === 'bw' ? 'on' : ''}">Ασπρόμαυρο</button>
      </div>
      <div class="m-card-box"><label class="m-switch"><span>Αναγνώριση κειμένου<small>Για αναζήτηση και αντιγραφή κειμένου (ελληνικά, αγγλικά)</small></span><input type="checkbox" id="sc-ocr" ${ocr ? 'checked' : ''}><i></i></label></div>
      <label class="m-fieldlbl" for="sc-name">Όνομα αρχείου</label>
      <input id="sc-name" class="m-field" value="${escapeXml(defaultName())}">
      <div class="grow"></div>
      <button class="m-btn primary" data-save>${sv('save')}Αποθήκευση PDF</button>
      <button class="m-btn" data-open>Άνοιγμα για σχόλια και υπογραφή</button>
    </div></section>`);
  document.body.appendChild(el);
  const close = () => { unback?.(); unback = null; el?.remove(); el = null; };
  unback = pushBack(() => { unback = null; el?.remove(); el = null; });
  el.querySelector('[data-x]').addEventListener('click', async () => {
    if (pages.length && !(await confirmLeave())) return;
    close();
  });
  el.querySelectorAll('[data-f]').forEach(b => b.addEventListener('click', () => {
    kv.set('mScanFilter', b.dataset.f);
    el.querySelectorAll('[data-f]').forEach(x => x.classList.toggle('on', x === b));
    renderStrip();
  }));
  el.querySelector('#sc-ocr').addEventListener('change', e => kv.set('mScanOcr', e.target.checked ? '1' : '0'));
  el.querySelector('[data-save]').addEventListener('click', () => finish(true, close));
  el.querySelector('[data-open]').addEventListener('click', () => finish(false, close));
  renderStrip();
}
async function confirmLeave() {
  const pick = await U.actionSheet('Να πεταχτεί η σάρωση;', [{ label: 'Ναι, χωρίς αποθήκευση', danger: true, icon: 'trash', v: 1 }, { label: 'Όχι, συνέχεια', icon: 'back', v: 0 }]);
  return pick?.v === 1;
}
function renderStrip() {
  const { sv } = U;
  const strip = el.querySelector('#sc-strip');
  const f = FILTERS[U.kv.get('mScanFilter') || 'auto'];
  strip.innerHTML = pages.map((p, i) => `<button class="m-sc-page" data-i="${i}" aria-label="Σελίδα ${i + 1}">
      <span class="m-sc-img"><img src="${p.src}" alt="" style="filter:${f};transform:rotate(${p.rot}deg)"></span><span>${i + 1}</span></button>`).join('')
    + `<button class="m-sc-add" data-add>${sv('camera', 24)}<span>Άλλη σελίδα</span></button>`;
  el.querySelector('#sc-count').textContent = `${pages.length} ${pages.length === 1 ? 'σελίδα' : 'σελίδες'}`;
  strip.querySelector('[data-add]').addEventListener('click', async () => {
    try { if (await capture()) { renderStrip(); strip.scrollLeft = strip.scrollWidth; } } catch (e) { U.toast(String(e?.message || e), 'error'); }
  });
  strip.querySelectorAll('[data-i]').forEach(b => b.addEventListener('click', async () => {
    const i = +b.dataset.i;
    const pick = await U.actionSheet(`Σελίδα ${i + 1}`, [
      { icon: 'rotate', label: 'Περιστροφή', run: () => { pages[i].rot = (pages[i].rot + 90) % 360; } },
      i > 0 ? { icon: 'left', label: 'Μετακίνηση αριστερά', run: () => { [pages[i - 1], pages[i]] = [pages[i], pages[i - 1]]; } } : null,
      i < pages.length - 1 ? { icon: 'right', label: 'Μετακίνηση δεξιά', run: () => { [pages[i + 1], pages[i]] = [pages[i], pages[i + 1]]; } } : null,
      { icon: 'trash', label: 'Διαγραφή σελίδας', danger: true, run: () => { pages.splice(i, 1); } },
    ].filter(Boolean));
    if (pick) { pick.run(); if (!pages.length) { el.querySelector('[data-x]').click(); return; } renderStrip(); }
  }));
}

// εικόνα → JPEG με το χρώμα και την περιστροφή που διάλεξε
async function processPage(p, filter) {
  const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Η εικόνα δεν διαβάστηκε')); i.src = p.src; });
  const MAX = 2200;
  const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * k), hgt = Math.round(img.naturalHeight * k);
  const side = p.rot % 180 !== 0;
  const c = document.createElement('canvas');
  c.width = side ? hgt : w; c.height = side ? w : hgt;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.filter = FILTERS[filter] || 'none';
  g.translate(c.width / 2, c.height / 2);
  g.rotate(p.rot * Math.PI / 180);
  g.drawImage(img, -w / 2, -hgt / 2, w, hgt);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
}

async function buildPdf() {
  const filter = U.kv.get('mScanFilter') || 'auto';
  const doc = await PDFDocument.create();
  doc.setProducer('Papyros για Android');
  doc.setCreator('Papyros για Android');
  for (let i = 0; i < pages.length; i++) {
    U.busy(`Σελίδα ${i + 1} από ${pages.length}…`);
    const im = await processPage(pages[i], filter);
    const jpg = await doc.embedJpg(im.bytes);
    // πλάτος A4 (595 pt), ύψος ανάλογα με τη φωτογραφία
    const W = 595, H = Math.round(W * im.h / im.w);
    const page = doc.addPage([W, H]);
    page.drawImage(jpg, { x: 0, y: 0, width: W, height: H });
  }
  return await doc.save();
}

async function finish(save, close) {
  const name = (el.querySelector('#sc-name').value.trim() || defaultName()).replace(/[\\/:*?"<>|]/g, '_');
  const file = name.toLowerCase().endsWith('.pdf') ? name : name + '.pdf';
  const ocr = el.querySelector('#sc-ocr').checked;
  let bytes;
  try { bytes = await buildPdf(); } catch (e) { U.busy(null); U.toast('Σφάλμα: ' + (e?.message || e), 'error'); return; }
  U.busy(null);
  try {
    if (save && !ocr) {
      const path = await IO.saveAs(file, [{ name: 'PDF', extensions: ['pdf'] }]);
      if (!path) return;                       // ακύρωσε την επιλογή θέσης
      await IO.write(path, bytes);
      close();
      await U.A.openFiles([{ name: IO.nameOf ? IO.nameOf(path) : file, path, data: bytes }]);
      U.toast('Η σάρωση αποθηκεύτηκε');
      return;
    }
    close();
    await U.A.openFiles([{ name: file, path: null, data: bytes }]);
    if (ocr) {
      await new Promise(r => setTimeout(r, 400));
      await ocrDialog();
      if (save) await U.A.save(true);
    }
  } catch (e) {
    U.toast('Σφάλμα: ' + (e?.message || e), 'error');
  }
}
