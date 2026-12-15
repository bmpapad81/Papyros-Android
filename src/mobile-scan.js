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
// Βελτίωση εγγράφου, όπως στις εφαρμογές σάρωσης: βρίσκει το φόντο (χαρτί) σε μικρή κλίμακα,
// το κάνει λευκό (φεύγουν σκιές και κιτρίνισμα) και σκουραίνει τα γράμματα.
//   auto: βελτίωση με χρώμα · color: όπως σαρώθηκε · bw: καθαρό ασπρόμαυρο
function enhance(g, w, hgt, mode) {
  if (!mode || mode === 'color') return;
  const img = g.getImageData(0, 0, w, hgt), p = img.data;
  const sw = Math.max(8, Math.round(w / 24)), sh = Math.max(8, Math.round(hgt / 24)), n = sw * sh;
  const sc = document.createElement('canvas'); sc.width = sw; sc.height = sh;
  const sx = sc.getContext('2d', { willReadFrequently: true });
  sx.drawImage(g.canvas, 0, 0, sw, sh);
  const small = sx.getImageData(0, 0, sw, sh), sp = small.data;
  for (let ch = 0; ch < 3; ch++) {
    let L = new Float32Array(n);
    for (let i = 0; i < n; i++) L[i] = sp[i * 4 + ch];
    // μέγιστο γειτονιάς: σβήνει τα γράμματα, μένει το χαρτί
    for (let it = 0; it < 2; it++) {
      const N = new Float32Array(n);
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        let v = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const X = Math.min(sw - 1, Math.max(0, x + dx)), Y = Math.min(sh - 1, Math.max(0, y + dy));
          v = Math.max(v, L[Y * sw + X]);
        }
        N[y * sw + x] = v;
      }
      L = N;
    }
    // εξομάλυνση
    for (let it = 0; it < 2; it++) {
      const N = new Float32Array(n);
      for (let y = 0; y < sh; y++) for (let x = 0; x < sw; x++) {
        let v = 0, k = 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const X = x + dx, Y = y + dy;
          if (X < 0 || Y < 0 || X >= sw || Y >= sh) continue;
          v += L[Y * sw + X]; k++;
        }
        N[y * sw + x] = v / k;
      }
      L = N;
    }
    for (let i = 0; i < n; i++) sp[i * 4 + ch] = Math.max(60, L[i]);
  }
  for (let i = 0; i < n; i++) sp[i * 4 + 3] = 255;
  sx.putImageData(small, 0, 0);
  const bc = document.createElement('canvas'); bc.width = w; bc.height = hgt;
  const bx = bc.getContext('2d', { willReadFrequently: true });
  bx.imageSmoothingEnabled = true; bx.imageSmoothingQuality = 'high';
  bx.drawImage(sc, 0, 0, w, hgt);
  const bg = bx.getImageData(0, 0, w, hgt).data;
  bc.width = bc.height = 0;
  const T = new Uint8ClampedArray(256);
  for (let v = 0; v < 256; v++) { let q = (v - 14) / 231; q = q < 0 ? 0 : q > 1 ? 1 : q; T[v] = Math.round(255 * Math.pow(q, 1.5)); }
  for (let i = 0; i < p.length; i += 4) {
    const r = Math.min(255, p[i] * 255 / (bg[i] || 255)), gr = Math.min(255, p[i + 1] * 255 / (bg[i + 1] || 255)), b = Math.min(255, p[i + 2] * 255 / (bg[i + 2] || 255));
    if (mode === 'bw') { const y = (0.299 * r + 0.587 * gr + 0.114 * b - 95) * 255 / 105; p[i] = p[i + 1] = p[i + 2] = y < 0 ? 0 : y > 255 ? 255 : y; }
    else { p[i] = T[r | 0]; p[i + 1] = T[gr | 0]; p[i + 2] = T[b | 0]; }
  }
  g.putImageData(img, 0, 0);
}

// μικρογραφίες με το πραγματικό αποτέλεσμα του φίλτρου
const thumbs = new Map();
async function fillThumbs(strip, mode) {
  for (const im of strip.querySelectorAll('img[data-t]')) {
    const p = pages[+im.dataset.t]; if (!p) continue;
    const key = p.src + '|' + mode;
    let url = thumbs.get(key);
    if (!url) {
      try {
        const img = await loadImage(p.src);
        const k = Math.min(1, 420 / Math.max(img.naturalWidth, img.naturalHeight));
        const w = Math.max(1, Math.round(img.naturalWidth * k)), hgt = Math.max(1, Math.round(img.naturalHeight * k));
        const c = document.createElement('canvas'); c.width = w; c.height = hgt;
        const g = c.getContext('2d', { willReadFrequently: true });
        g.fillStyle = '#fff'; g.fillRect(0, 0, w, hgt); g.drawImage(img, 0, 0, w, hgt);
        enhance(g, w, hgt, mode);
        url = c.toDataURL('image/jpeg', 0.8); thumbs.set(key, url);
      } catch { continue; }
    }
    if (im.isConnected) im.src = url;
  }
}
const loadImage = src => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => rej(new Error('Η εικόνα δεν διαβάστηκε')); i.src = src; });
function openReview() {
  const { sv, h, kv, pushBack } = U;
  el?.remove();
  const filter = kv.get('mScanFilter') || 'auto';
  const ocr = kv.get('mScanOcr') !== '0';
  const size = kv.get('mScanSize') || 'a4';
  el = h(`<section class="m-settings m-scan" aria-label="Μετά τη σάρωση">
    <header class="m-bar"><button class="m-ib" data-x aria-label="Πίσω">${sv('back', 24)}</button>
      <div class="m-title"><b>Σάρωση</b><small id="sc-count"></small></div></header>
    <div class="m-scroll">
      <div class="m-sc-strip" id="sc-strip"></div>
      <p class="m-note" style="text-align:left">Πάτησε μια σελίδα για περιστροφή, μετακίνηση ή διαγραφή.</p>
      <h3 class="m-label">ΧΡΩΜΑ</h3>
      <div class="m-seg m-seg3" role="group" aria-label="Χρώμα">
        <button data-f="auto" class="${filter === 'auto' ? 'on' : ''}">Βελτίωση</button><button data-f="color" class="${filter === 'color' ? 'on' : ''}">Αρχικό</button><button data-f="bw" class="${filter === 'bw' ? 'on' : ''}">Ασπρόμαυρο</button>
      </div>
      <h3 class="m-label">ΜΕΓΕΘΟΣ ΣΕΛΙΔΑΣ</h3>
      <div class="m-seg" role="group" aria-label="Μέγεθος σελίδας">
        <button data-z="a4" class="${size === 'a4' ? 'on' : ''}">A4</button><button data-z="fit" class="${size === 'fit' ? 'on' : ''}">Όπως η εικόνα</button>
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
  el.querySelectorAll('[data-z]').forEach(b => b.addEventListener('click', () => {
    kv.set('mScanSize', b.dataset.z);
    el.querySelectorAll('[data-z]').forEach(x => x.classList.toggle('on', x === b));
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
  strip.innerHTML = pages.map((p, i) => `<button class="m-sc-page" data-i="${i}" aria-label="Σελίδα ${i + 1}">
      <span class="m-sc-img"><img src="${p.src}" data-t="${i}" alt="" style="transform:rotate(${p.rot}deg)"></span><span>${i + 1}</span></button>`).join('')
    + `<button class="m-sc-add" data-add>${sv('camera', 24)}<span>Άλλη σελίδα</span></button>`;
  fillThumbs(strip, U.kv.get('mScanFilter') || 'auto');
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
  const img = await loadImage(p.src);
  const MAX = 2200;
  const k = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth * k), hgt = Math.round(img.naturalHeight * k);
  const side = p.rot % 180 !== 0;
  const c = document.createElement('canvas');
  c.width = side ? hgt : w; c.height = side ? w : hgt;
  const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
  g.translate(c.width / 2, c.height / 2);
  g.rotate(p.rot * Math.PI / 180);
  g.drawImage(img, -w / 2, -hgt / 2, w, hgt);
  g.setTransform(1, 0, 0, 1, 0, 0);
  enhance(g, c.width, c.height, filter);
  const blob = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.85));
  return { bytes: new Uint8Array(await blob.arrayBuffer()), w: c.width, h: c.height };
}

async function buildPdf() {
  const filter = U.kv.get('mScanFilter') || 'auto';
  const a4 = (U.kv.get('mScanSize') || 'a4') === 'a4';
  const doc = await PDFDocument.create();
  doc.setProducer('Papyros για Android');
  doc.setCreator('Papyros για Android');
  for (let i = 0; i < pages.length; i++) {
    U.busy(`Σελίδα ${i + 1} από ${pages.length}…`);
    const im = await processPage(pages[i], filter);
    const jpg = await doc.embedJpg(im.bytes);
    if (a4) {
      // σελίδα A4 (όρθια ή πλάγια, όπως η εικόνα), με την εικόνα στο κέντρο
      const land = im.w > im.h, W = land ? 842 : 595, H = land ? 595 : 842;
      const k = Math.min(W / im.w, H / im.h), w = im.w * k, hgt = im.h * k;
      doc.addPage([W, H]).drawImage(jpg, { x: (W - w) / 2, y: (H - hgt) / 2, width: w, height: hgt });
    } else {
      // πλάτος A4 (595 pt), ύψος ανάλογα με τη φωτογραφία
      const W = 595, H = Math.round(W * im.h / im.w);
      doc.addPage([W, H]).drawImage(jpg, { x: 0, y: 0, width: W, height: H });
    }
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
