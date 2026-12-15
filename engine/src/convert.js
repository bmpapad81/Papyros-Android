// Μετατροπές: Excel, PowerPoint και αναγνώριση κειμένου (OCR).
import { zipSync, strToU8 } from 'fflate';
import { S, emit, pushHistory, proxyOf, pdfjsLib, escapeXml, getTextItems } from './core.js';
import { modal, toast, busy } from './dialogs.js';
import { renderPdfPages } from './save.js';

// ---------- Excel ----------
function parseNum(s) {
  const t = s.replace(/\s|€|\$|%/g, '');
  if (!/^-?[\d.,]+$/.test(t) || !/\d/.test(t)) return null;
  let v = t;
  const lc = t.lastIndexOf(','), ld = t.lastIndexOf('.');
  if (lc > ld) v = t.replace(/\./g, '').replace(',', '.');
  else v = t.replace(/,/g, '');
  const n = Number(v);
  return isFinite(n) ? n : null;
}
async function tableFromPdf(bytes) {
  const pdf = await pdfjsLib.getDocument({ data: bytes.slice(), isEvalSupported: false }).promise;
  const sheets = [];
  for (let i = 1; i <= pdf.numPages; i++) {
    const pg = await pdf.getPage(i);
    const vp = pg.getViewport({ scale: 1 });
    const tc = await pg.getTextContent();
    const items = tc.items.filter(it => it.str && it.str.trim()).map(it => {
      const [x, y] = vp.convertToViewportPoint(it.transform[4], it.transform[5]);
      const size = Math.hypot(it.transform[2], it.transform[3]) || 10;
      return { s: it.str, x, y, w: it.width, size };
    }).sort((a, b) => a.y - b.y || a.x - b.x);
    // γραμμές
    const rows = [];
    for (const it of items) {
      const r = rows[rows.length - 1];
      if (r && Math.abs(r.y - it.y) < Math.max(2, it.size * 0.45)) r.items.push(it); else rows.push({ y: it.y, items: [it] });
    }
    // κελιά: χωρίζουμε όπου υπάρχει μεγάλο κενό
    const cellRows = rows.map(r => {
      r.items.sort((a, b) => a.x - b.x);
      const cells = [];
      for (const it of r.items) {
        const c = cells[cells.length - 1];
        if (c && it.x - c.end < it.size * 0.9) { c.s += (it.x - c.end > it.size * 0.15 ? ' ' : '') + it.s; c.end = it.x + it.w; }
        else cells.push({ x: it.x, end: it.x + it.w, s: it.s });
      }
      return cells;
    });
    // στήλες: ομαδοποίηση των αρχών κελιών
    const xs = cellRows.flat().map(c => c.x).sort((a, b) => a - b);
    const cols = [];
    for (const x of xs) { if (!cols.length || x - cols[cols.length - 1] > 14) cols.push(x); }
    const grid = cellRows.map(cells => {
      const row = [];
      for (const c of cells) {
        let k = 0; for (let j = 0; j < cols.length; j++) if (cols[j] <= c.x + 7) k = j;
        while (row[k] !== undefined && k < cols.length + 20) k++;
        row[k] = c.s.trim();
      }
      return row;
    });
    sheets.push({ name: `Σελίδα ${i}`, grid });
  }
  pdf.destroy();
  return sheets;
}
function colName(n) { let s = ''; n++; while (n) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; }
function xlsxBytes(sheets) {
  const files = {};
  files['[Content_Types].xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`);
  files['_rels/.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  files['xl/workbook.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s, i) => `<sheet name="${escapeXml(s.name.slice(0, 31))}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join('')}</sheets></workbook>`);
  files['xl/_rels/workbook.xml.rels'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((_, i) => `<Relationship Id="rId${i + 1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join('')}<Relationship Id="rIdS" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  files['xl/styles.xml'] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="1"><font><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="1"><xf/></cellXfs></styleSheet>`);
  sheets.forEach((sh, i) => {
    const widths = [];
    const rowsXml = sh.grid.map((row, r) => `<row r="${r + 1}">${row.map((v, c) => {
      if (v === undefined || v === '') return '';
      widths[c] = Math.max(widths[c] || 8, Math.min(60, v.length + 2));
      const ref = colName(c) + (r + 1);
      const n = parseNum(v);
      return n !== null ? `<c r="${ref}"><v>${n}</v></c>` : `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(v)}</t></is></c>`;
    }).join('')}</row>`).join('');
    const colsXml = widths.length ? `<cols>${widths.map((w, c) => w ? `<col min="${c + 1}" max="${c + 1}" width="${w}" customWidth="1"/>` : '').join('')}</cols>` : '';
    files[`xl/worksheets/sheet${i + 1}.xml`] = strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">${colsXml}<sheetData>${rowsXml}</sheetData></worksheet>`);
  });
  return zipSync(files, { level: 6 });
}
export async function exportExcel({ IO, buildPdf, baseName }) {
  if (!S.pages.length) return;
  busy('Εξαγωγή σε Excel…');
  try {
    const sheets = await tableFromPdf(await buildPdf({ noSecurity: true }));
    const bytes = xlsxBytes(sheets.filter(s => s.grid.length).length ? sheets.filter(s => s.grid.length) : [{ name: 'Σελίδα 1', grid: [['(Δεν βρέθηκε κείμενο — δοκίμασε πρώτα Αναγνώριση κειμένου)']] }]);
    busy(null);
    const path = await IO.saveAs(baseName + '.xlsx', [{ name: 'Excel', extensions: ['xlsx'] }]);
    if (path) { await IO.write(path, bytes); toast('Το αρχείο Excel δημιουργήθηκε (ένα φύλλο ανά σελίδα)', 'ok'); }
  } catch (e) { console.error(e); toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}

// ---------- PowerPoint ----------
export async function exportPptx({ IO, buildPdf, baseName }) {
  if (!S.pages.length) return;
  busy('Εξαγωγή σε PowerPoint…');
  try {
    const { default: PptxGenJS } = await import('pptxgenjs');
    const bytes = await buildPdf({ noSecurity: true });
    const pptx = new PptxGenJS();
    let layoutSet = false;
    await renderPdfPages(bytes, 150, 'image/jpeg', 0.88, async (i, n, blob, canvas) => {
      busy(`Διαφάνεια ${i} από ${n}…`);
      const w = canvas.width / 150, h = canvas.height / 150;
      if (!layoutSet) { pptx.defineLayout({ name: 'PDF', width: w, height: h }); pptx.layout = 'PDF'; layoutSet = true; }
      const dataUrl = await new Promise(r => { const fr = new FileReader(); fr.onload = () => r(fr.result); fr.readAsDataURL(blob); });
      const slide = pptx.addSlide();
      slide.addImage({ data: dataUrl, x: 0, y: 0, w, h });
    });
    const out = await pptx.write({ outputType: 'uint8array' });
    busy(null);
    const path = await IO.saveAs(baseName + '.pptx', [{ name: 'PowerPoint', extensions: ['pptx'] }]);
    if (path) { await IO.write(path, out); toast('Η παρουσίαση PowerPoint δημιουργήθηκε (μία διαφάνεια ανά σελίδα)', 'ok'); }
  } catch (e) { console.error(e); toast('Σφάλμα: ' + e.message, 'error'); } finally { busy(null); }
}

// ---------- OCR ----------
let worker = null, workerLangs = '';
async function getWorker(langs, onProgress) {
  if (worker && workerLangs === langs) return worker;
  if (worker) { await worker.terminate(); worker = null; }
  const { createWorker } = await import('tesseract.js');
  worker = await createWorker(langs.split('+'), 1, {
    workerPath: './ocr/worker.min.js',
    corePath: './ocr/tesseract-core-simd-lstm.wasm.js',
    langPath: './ocr',
    gzip: true,
    cacheMethod: 'none',
    workerBlobURL: false,
    logger: m => { if (m.status === 'recognizing text') onProgress?.(m.progress); },
  });
  workerLangs = langs;
  return worker;
}

export async function ocrDialog() {
  if (!S.pages.length) return;
  // πόσες σελίδες δεν έχουν κείμενο;
  let empty = 0;
  for (const p of S.pages) if (!(await getTextItems(p)).some(i => i.str.trim())) empty++;
  const r = await modal({
    title: 'Αναγνώριση κειμένου (OCR)', width: 500,
    body: `<p>Κάνει τις σκαναρισμένες σελίδες αναζητήσιμες και αντιγράψιμες: το κείμενο που αναγνωρίζεται μπαίνει αόρατο πάνω από την εικόνα.</p>
      <p class="muted">${empty} από τις ${S.pages.length} σελίδες δεν έχουν κείμενο.</p>
      <div class="form-grid">
        <label>Σελίδες <select id="which"><option value="empty">Μόνο όσες δεν έχουν κείμενο (${empty})</option><option value="all">Όλες (${S.pages.length})</option><option value="cur">Μόνο την τρέχουσα (${S.current + 1})</option></select></label>
        <label>Γλώσσα <select id="lang"><option value="ell+eng">Ελληνικά και Αγγλικά</option><option value="ell">Ελληνικά</option><option value="eng">Αγγλικά</option></select></label>
      </div>`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Έναρξη', primary: true, value: api => ({ which: api.el.querySelector('#which').value, lang: api.el.querySelector('#lang').value }) }],
  });
  if (!r) return;
  const targets = [];
  for (let i = 0; i < S.pages.length; i++) {
    const p = S.pages[i];
    if (r.which === 'cur' && i !== S.current) continue;
    if (r.which === 'empty' && (await getTextItems(p)).some(it => it.str.trim() && !it.ocr)) continue;
    targets.push(i);
  }
  if (!targets.length) return toast('Δεν υπάρχουν σελίδες για αναγνώριση', 'info');
  let cancelled = false;
  const results = new Map();
  try {
    busy('Φόρτωση της αναγνώρισης κειμένου…');
    let k = 0, cur = 0;
    const w = await getWorker(r.lang, pr => busy(`Αναγνώριση σελίδας ${cur} (${k}/${targets.length}) · ${Math.round(pr * 100)}%`));
    for (const i of targets) {
      k++; cur = i + 1;
      busy(`Αναγνώριση σελίδας ${cur} (${k}/${targets.length})…`);
      const page = S.pages[i];
      const proxy = proxyOf(page);
      const vp = proxy.getViewport({ scale: 300 / 72, rotation: 0 });
      const c = document.createElement('canvas');
      c.width = Math.ceil(vp.width); c.height = Math.ceil(vp.height);
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height);
      await proxy.render({ canvasContext: g, viewport: vp }).promise;
      const { data } = await w.recognize(c, {}, { blocks: true });
      const words = [];
      for (const b of data.blocks || []) for (const par of b.paragraphs || []) for (const ln of par.lines || []) for (const wd of ln.words || []) {
        let t = (wd.text || '').trim();
        if (/[\u0370-\u03ff]/.test(t)) t = t.replace(/\u00b5/g, 'μ');
        if (!t || wd.confidence < 35) continue;
        const [x1, y1] = vp.convertToPdfPoint(wd.bbox.x0, wd.bbox.y1);
        const [x2, y2] = vp.convertToPdfPoint(wd.bbox.x1, wd.bbox.y0);
        const [, base] = vp.convertToPdfPoint(0, ln.baseline?.y0 ?? wd.bbox.y1);
        words.push({ t, x1: Math.min(x1, x2), y1: Math.min(y1, y2), x2: Math.max(x1, x2), y2: Math.max(y1, y2), base });
      }
      results.set(page.id, words);
      c.width = c.height = 0;
    }
  } catch (e) {
    console.error(e); cancelled = true;
    toast('Η αναγνώριση απέτυχε: ' + (e.message || e), 'error', 7000);
  } finally { busy(null); }
  if (!results.size) return;
  pushHistory();
  let n = 0;
  for (const p of S.pages) if (results.has(p.id)) { p.ocr = results.get(p.id); n += p.ocr.length; }
  emit('ocr'); emit('anns-changed');
  if (!cancelled) toast(`Αναγνωρίστηκαν ${n} λέξεις σε ${results.size} σελίδες. Γίνονται αναζητήσιμες με την αποθήκευση.`, 'ok', 6000);
}
