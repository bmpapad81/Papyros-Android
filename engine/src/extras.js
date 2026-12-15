// Εργαλεία τύπου Acrobat: σχόλια, σύνδεσμοι, συνημμένα, πεδία φόρμας, σελιδοδείκτες, φόντο, αναζήτηση & απόκρυψη.
import { rangeField, readRange, wireRange } from './doctools.js';
import { S, emit, on, uid, pushHistory, escapeXml, getTextItems, itemQuad, normalizeSearch, DIRS, BOX_TYPES, proxyOf, viewportOf, localToUser } from './core.js';
import { modal, toast, fileToDataUrl } from './dialogs.js';
import { scrollToPage, setSelection, redrawPage } from './viewer.js';
import { ico } from './icons.js';
import {
  PDFName, PDFString, PDFHexString, PDFNumber, PDFArray, PDFDict,
  PDFTextField, PDFCheckBox, PDFDropdown,
} from 'pdf-lib';

const $ = (r, s) => r.querySelector(s);

// ---------- Λίστα σχολίων ----------
const TYPE_LABEL = {
  text: 'Κείμενο', highlight: 'Επισήμανση', underline: 'Υπογράμμιση', strike: 'Διακριτή διαγραφή', ink: 'Σχέδιο', rect: 'Ορθογώνιο',
  ellipse: 'Έλλειψη', line: 'Γραμμή', arrow: 'Βέλος', whiteout: 'Κάλυμμα', redact: 'Απόκρυψη', image: 'Εικόνα', stamp: 'Σφραγίδα',
  measure: 'Μέτρηση', link: 'Σύνδεσμος', field: 'Πεδίο φόρμας',
};
export function renderComments(el) {
  const rows = [];
  S.pages.forEach((p, i) => p.anns.forEach(a => {
    if (a.type === 'imgcover') return;
    let txt = a.text || a.url || a.name || (a.type === 'image' && a.signature ? 'Υπογραφή' : '');
    if (a.type === 'text' && a.bg) txt = '📝 ' + txt;
    rows.push(`<div class="cm-row" data-p="${p.id}" data-a="${a.id}"><span class="cm-page">σελ. ${i + 1}</span><span class="cm-type">${TYPE_LABEL[a.type] || a.type}</span><span class="cm-text">${escapeXml(String(txt).slice(0, 80))}</span><button class="cm-del" title="Διαγραφή">✕</button></div>`);
  }));
  el.innerHTML = rows.length ? `<div class="cm-head">${rows.length} στοιχεία</div>` + rows.join('') : '<div class="empty-note">Δεν υπάρχουν σχόλια ή στοιχεία ακόμα.</div>';
  el.querySelectorAll('.cm-row').forEach(r => {
    r.addEventListener('click', e => {
      const pi = S.pages.findIndex(p => p.id === r.dataset.p);
      if (e.target.closest('.cm-del')) {
        pushHistory();
        const p = S.pages[pi]; p.anns = p.anns.filter(a => a.id !== r.dataset.a);
        redrawPage(p.id); emit('anns-changed'); return;
      }
      scrollToPage(pi, true);
      setSelection({ pageId: r.dataset.p, annId: r.dataset.a });
    });
  });
}

// ---------- Σύνδεσμοι ----------
export async function linkRequest(page, ann, snap) {
  const r = await modal({
    title: 'Νέος σύνδεσμος', width: 460,
    body: `<div class="radio-list">
      <label><input type="radio" name="lk" value="url" checked> Ιστοσελίδα ή email <input class="input" id="url" placeholder="https://… ή mailto:…"></label>
      <label><input type="radio" name="lk" value="page"> Σελίδα του εγγράφου <input type="number" class="input small" id="pg" min="1" max="${S.pages.length}" value="1"></label></div>`,
    buttons: [{ label: 'Άκυρο', value: null }, {
      label: 'Δημιουργία', primary: true, value: api => {
        const kind = api.el.querySelector('input[name=lk]:checked').value;
        if (kind === 'url') {
          let u = $(api.el, '#url').value.trim();
          if (!u) { toast('Γράψε διεύθυνση', 'warn'); return undefined; }
          if (!/^(https?:|mailto:)/i.test(u)) u = (u.includes('@') && !u.includes('/') ? 'mailto:' : 'https://') + u;
          return { url: u };
        }
        const n = Math.max(1, Math.min(S.pages.length, +$(api.el, '#pg').value || 1));
        return { pageId: S.pages[n - 1].id };
      },
    }],
  });
  if (!r) return;
  pushHistory(snap);
  page.anns.push({ ...ann, id: uid('a'), type: 'link', ...r });
  redrawPage(page.id); emit('anns-changed');
}

const linkCache = new Map();
export async function pageLinks(page) {
  const key = S.sources[page.src].key + ':' + page.idx;
  if (!linkCache.has(key)) {
    let list = [];
    try { list = (await proxyOf(page).getAnnotations()).filter(a => a.subtype === 'Link' && (a.url || a.dest || a.unsafeUrl)); } catch { }
    linkCache.set(key, list);
  }
  return linkCache.get(key);
}
// Ακολουθεί σύνδεσμο κάτω από το σημείο (υπάρχοντα του PDF ή δικούς μας). Επιστρέφει true αν βρέθηκε.
export async function followLinkAt(page, pt, openUrl) {
  const own = page.anns.find(a => a.type === 'link' && inBox(a, pt));
  if (own) return go(own.url, own.pageId ? S.pages.findIndex(p => p.id === own.pageId) : null, openUrl);
  for (const l of await pageLinks(page)) {
    const [x1, y1, x2, y2] = l.rect;
    if (pt[0] >= x1 && pt[0] <= x2 && pt[1] >= y1 && pt[1] <= y2) {
      if (l.url || l.unsafeUrl) return go(l.url || l.unsafeUrl, null, openUrl);
      try {
        const pdf = S.sources[page.src].pdf;
        const dest = typeof l.dest === 'string' ? await pdf.getDestination(l.dest) : l.dest;
        const idx = typeof dest[0] === 'object' ? await pdf.getPageIndex(dest[0]) : dest[0];
        return go(null, S.pages.findIndex(p => p.src === page.src && p.idx === idx), openUrl);
      } catch { return false; }
    }
  }
  return false;
}
export async function linkUnder(page, pt) {
  if (page.anns.some(a => a.type === 'link' && inBox(a, pt))) return true;
  for (const l of await pageLinks(page)) { const [x1, y1, x2, y2] = l.rect; if (pt[0] >= x1 && pt[0] <= x2 && pt[1] >= y1 && pt[1] <= y2) return true; }
  return false;
}
function inBox(a, pt) {
  const { R, D } = DIRS[a.rot || 0];
  const dx = pt[0] - a.x, dy = pt[1] - a.y;
  const lx = dx * R[0] + dy * R[1], ly = dx * D[0] + dy * D[1];
  return lx >= 0 && ly >= 0 && lx <= a.w && ly <= a.h;
}
async function go(url, pageIndex, openUrl) {
  if (url) {
    const ok = await modal({ title: 'Άνοιγμα συνδέσμου', body: `<p>Θέλεις να ανοίξει ο σύνδεσμος;</p><p class="link-url">${escapeXml(url)}</p>`, buttons: [{ label: 'Άκυρο', value: false }, { label: 'Άνοιγμα', value: true, primary: true }] });
    if (ok) openUrl(url);
    return true;
  }
  if (pageIndex != null && pageIndex >= 0) { scrollToPage(pageIndex, true); return true; }
  return false;
}

// ---------- Πεδία φόρμας ----------
export async function fieldRequest(page, ann, snap) {
  const existing = new Set(S.pages.flatMap(p => p.anns.filter(a => a.type === 'field').map(a => a.name)));
  let n = existing.size + 1; while (existing.has('Πεδίο' + n)) n++;
  const r = await modal({
    title: 'Νέο πεδίο φόρμας', width: 460,
    body: `<div class="form-grid">
      <label>Είδος <select id="kind"><option value="text">Πεδίο κειμένου</option><option value="multiline">Κείμενο πολλών γραμμών</option><option value="check">Πλαίσιο επιλογής (✓)</option><option value="dropdown">Λίστα επιλογών</option></select></label>
      <label>Όνομα <input class="input" id="name" value="Πεδίο${n}"></label>
      <label id="optrow" class="hidden">Επιλογές <input class="input" id="opts" placeholder="π.χ. Ναι, Όχι, Ίσως"></label>
      <label class="chk-row"><input type="checkbox" id="req"> Υποχρεωτικό</label></div>`,
    onOpen: api => { const k = $(api.el, '#kind'); k.addEventListener('change', () => $(api.el, '#optrow').classList.toggle('hidden', k.value !== 'dropdown')); },
    buttons: [{ label: 'Άκυρο', value: null }, {
      label: 'Δημιουργία', primary: true, value: api => {
        const name = $(api.el, '#name').value.trim().replace(/[.]/g, '_');
        if (!name) { toast('Δώσε όνομα', 'warn'); return undefined; }
        if (existing.has(name)) { toast('Υπάρχει ήδη πεδίο με αυτό το όνομα', 'warn'); return undefined; }
        const options = $(api.el, '#opts').value.split(',').map(s => s.trim()).filter(Boolean);
        return { kind: $(api.el, '#kind').value, name, options, required: $(api.el, '#req').checked };
      },
    }],
  });
  if (!r) return;
  pushHistory(snap);
  const a = { ...ann, id: uid('a'), type: 'field', ...r };
  if (r.kind === 'check') { const s = Math.min(a.w, a.h); a.w = a.h = Math.max(10, s); }
  page.anns.push(a);
  redrawPage(page.id); emit('anns-changed');
}

// ---------- Αναζήτηση & απόκρυψη ----------
const PATTERNS = {
  email: [/[\w.+-]+@[\w-]+\.[\w.-]+/g, 'Διευθύνσεις email'],
  phone: [/(?:\+?30[\s-]?)?(?:2\d|69)\d[\s-]?\d{3}[\s-]?\d{4}/g, 'Τηλέφωνα'],
  afm: [/\b\d{9}\b/g, 'ΑΦΜ (9 ψηφία)'],
  iban: [/\b[A-Z]{2}\d{2}(?:\s?[A-Z0-9]{4}){3,7}(?:\s?[A-Z0-9]{1,3})?\b/g, 'IBAN'],
  date: [/\b\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}\b/g, 'Ημερομηνίες'],
  card: [/\b(?:\d{4}[\s-]?){3}\d{4}\b/g, 'Αριθμοί καρτών'],
};
export async function searchRedactDialog() {
  if (!S.pages.length) return;
  const r = await modal({
    title: 'Αναζήτηση και απόκρυψη', width: 500,
    body: `<p class="muted">Βρίσκει όλα τα σημεία και τα σημειώνει για απόκρυψη. Μπορείς να τα ελέγξεις και να αφαιρέσεις όσα δεν θέλεις πριν από την αποθήκευση.</p>
      <label class="row">Λέξη ή φράση <input class="input" id="q" placeholder="π.χ. Παπαδόπουλος"></label>
      <h4>Ή έτοιμα μοτίβα</h4>
      <div class="perm-grid">${Object.entries(PATTERNS).map(([k, v]) => `<label class="chk-row"><input type="checkbox" data-pat="${k}"> ${v[1]}</label>`).join('')}</div>`,
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Εύρεση και σημείωση', primary: true, value: api => ({ q: $(api.el, '#q').value.trim(), pats: [...api.el.querySelectorAll('[data-pat]:checked')].map(c => c.dataset.pat) }) }],
  });
  if (!r || (!r.q && !r.pats.length)) return;
  const nq = r.q ? normalizeSearch(r.q) : null;
  const marks = [];
  for (const page of S.pages) {
    const items = await getTextItems(page);
    for (const it of items) {
      const ranges = [];
      if (nq) {
        const s = normalizeSearch(it.str);
        if (s.length === it.str.length) { let i = s.indexOf(nq); while (i >= 0) { ranges.push([i, i + nq.length]); i = s.indexOf(nq, i + nq.length); } }
      }
      for (const k of r.pats) { const re = new RegExp(PATTERNS[k][0].source, 'g'); let m; while ((m = re.exec(it.str))) ranges.push([m.index, m.index + m[0].length]); }
      for (const [a, b] of ranges) {
        const q = itemQuad(it, a, b);
        const { R, D } = DIRS[q.rot];
        marks.push({ page, ann: { id: uid('a'), type: 'redact', x: q.x - R[0] - 0.5 * D[0], y: q.y - R[1] - 0.5 * D[1], w: q.w + 2, h: q.h + 1, rot: q.rot } });
      }
    }
  }
  if (!marks.length) return toast('Δεν βρέθηκε τίποτα', 'info');
  pushHistory();
  for (const m of marks) m.page.anns.push(m.ann);
  emit('anns'); emit('anns-changed');
  toast(`Σημειώθηκαν ${marks.length} σημεία για απόκρυψη. Αφαιρούνται οριστικά στην αποθήκευση.`, 'ok', 6000);
}

// ---------- Φόντο ----------
export async function backgroundDialog() {
  if (!S.pages.length) return;
  const o = S.marks.background || { color: '#fff8e1', opacity: 1 };
  const r = await modal({
    title: 'Φόντο σελίδων', width: 420,
    body: `<p class="muted">Χρωματίζει το φόντο όλων των σελίδων χωρίς να καλύπτει κείμενο και εικόνες.</p>
      <div class="form-grid"><label>Χρώμα <input type="color" id="c" value="${o.color}"></label>
      <label>Ένταση <input type="range" id="op" min="0.1" max="1" step="0.05" value="${o.opacity}"></label></div>
      <div class="swatches" style="margin-top:10px">${['#fff8e1', '#e3f2fd', '#e8f5e9', '#fce4ec', '#f3e5f5', '#eceff1', '#fffde7'].map(c => `<button class="sw" style="background:${c}" data-c="${c}"></button>`).join('')}</div>${rangeField(o)}`,
    onOpen: api => { wireRange(api.el); api.el.querySelectorAll('.sw').forEach(b => b.addEventListener('click', () => { $(api.el, '#c').value = b.dataset.c; })); },
    buttons: [...(S.marks.background ? [{ label: 'Αφαίρεση', value: 'remove', danger: true, left: true }] : []), { label: 'Άκυρο', value: null }, { label: 'Εφαρμογή', primary: true, value: api => ({ color: $(api.el, '#c').value, opacity: +$(api.el, '#op').value, range: readRange(api.el) }) }],
  });
  if (!r) return;
  pushHistory();
  S.marks = { ...S.marks, background: r === 'remove' ? null : r };
  emit('anns'); emit('anns-changed');
}

// ---------- Συνημμένα ----------
export async function renderAttachments(el, io) {
  const src = S.sources[0];
  let existing = {};
  if (src) { try { existing = (await src.pdf.getAttachments()) || {}; } catch { } }
  const added = S.attachments || [];
  const rows = [
    ...Object.values(existing).map((a, i) => `<div class="cm-row" data-ex="${i}"><span class="cm-type">${ico('Paperclip', 16)}</span><span class="cm-text">${escapeXml(a.filename)}</span><button class="btn small-btn" data-save="${i}">Αποθήκευση…</button></div>`),
    ...added.map((a, i) => `<div class="cm-row"><span class="cm-type">${ico('Paperclip', 16)}</span><span class="cm-text">${escapeXml(a.name)} <small class="muted">(νέο)</small></span><button class="cm-del" data-del="${i}" title="Αφαίρεση">✕</button></div>`),
  ];
  el.innerHTML = `<div class="page-actions"><button class="btn" id="att-add">${ico('Plus', 16)} Προσθήκη αρχείου</button></div>` +
    (rows.length ? rows.join('') : '<div class="empty-note">Το έγγραφο δεν έχει συνημμένα αρχεία.</div>');
  const exList = Object.values(existing);
  el.querySelector('#att-add').addEventListener('click', async () => {
    const files = await io.open({ multi: true, filters: [{ name: 'Όλα τα αρχεία', extensions: ['*'] }] });
    if (!files?.length) return;
    pushHistory();
    S.attachments = [...(S.attachments || []), ...await Promise.all(files.map(async f => ({ name: f.name, url: await fileToDataUrl(new Blob([f.data])) })))];
    renderAttachments(el, io);
  });
  el.querySelectorAll('[data-save]').forEach(b => b.addEventListener('click', async () => {
    const a = exList[+b.dataset.save];
    const path = await io.saveAs(a.filename, [{ name: 'Αρχείο', extensions: [a.filename.split('.').pop() || '*'] }]);
    if (path) { await io.write(path, a.content); toast('Αποθηκεύτηκε', 'ok'); }
  }));
  el.querySelectorAll('[data-del]').forEach(b => b.addEventListener('click', () => {
    pushHistory();
    S.attachments = added.filter((_, i) => i !== +b.dataset.del);
    renderAttachments(el, io);
  }));
}

// ---------- Σελιδοδείκτες (επεξεργάσιμοι) ----------
async function outlineModel() {
  if (S.outline) return S.outline;
  const src = S.sources[0];
  let outline = null;
  try { outline = src && await src.pdf.getOutline(); } catch { }
  const conv = async items => {
    const out = [];
    for (const it of items || []) {
      let pageId = null;
      try {
        let dest = it.dest;
        if (typeof dest === 'string') dest = await src.pdf.getDestination(dest);
        if (dest) {
          const idx = typeof dest[0] === 'object' ? await src.pdf.getPageIndex(dest[0]) : dest[0];
          pageId = S.pages.find(p => p.src === src.id && p.idx === idx)?.id || null;
        }
      } catch { }
      out.push({ id: uid('b'), title: it.title, pageId, url: it.url || null, children: await conv(it.items) });
    }
    return out;
  };
  return await conv(outline);
}
export async function renderOutlineEditor(el) {
  const model = await outlineModel();
  const edit = async fn => { pushHistory(); S.outline = JSON.parse(JSON.stringify(model)); fn(S.outline); renderOutlineEditor(el); };
  const find = (list, id, parent = null) => { for (let i = 0; i < list.length; i++) { if (list[i].id === id) return { list, i, parent }; const r = find(list[i].children, id, list[i]); if (r) return r; } return null; };
  const rowsHtml = (list, depth) => list.map(it => {
    const pi = S.pages.findIndex(p => p.id === it.pageId);
    return `<div class="bm-row" data-id="${it.id}" style="padding-left:${6 + depth * 14}px"><span class="bm-title" title="${escapeXml(it.title)}">${escapeXml(it.title)}</span><span class="bm-pg">${pi >= 0 ? pi + 1 : ''}</span>
      <span class="bm-acts"><button data-act="up" title="Πάνω">↑</button><button data-act="down" title="Κάτω">↓</button><button data-act="in" title="Μέσα">→</button><button data-act="out" title="Έξω">←</button><button data-act="ren" title="Μετονομασία">✎</button><button data-act="del" title="Διαγραφή">✕</button></span></div>` + rowsHtml(it.children, depth + 1);
  }).join('');
  el.innerHTML = `<div class="page-actions"><button class="btn" id="bm-add">${ico('Plus', 16)} Σελιδοδείκτης για τη σελίδα ${S.current + 1}</button></div>` +
    (model.length ? rowsHtml(model, 0) : '<div class="empty-note">Δεν υπάρχουν σελιδοδείκτες. Πρόσθεσε έναν για την τρέχουσα σελίδα.</div>');
  $(el, '#bm-add').addEventListener('click', async () => {
    const t = await promptText('Νέος σελιδοδείκτης', `Σελίδα ${S.current + 1}`);
    if (t) edit(m => m.push({ id: uid('b'), title: t, pageId: S.pages[S.current]?.id, children: [] }));
  });
  el.querySelectorAll('.bm-row').forEach(row => {
    row.addEventListener('click', async e => {
      const act = e.target.closest('[data-act]')?.dataset.act;
      const id = row.dataset.id;
      if (!act) {
        const f = find(model, id); const it = f.list[f.i];
        const pi = S.pages.findIndex(p => p.id === it.pageId);
        if (pi >= 0) scrollToPage(pi, true);
        return;
      }
      if (act === 'ren') { const f0 = find(model, id); const t = await promptText('Μετονομασία', f0.list[f0.i].title); if (!t) return; return edit(m => { const f = find(m, id); f.list[f.i].title = t; }); }
      edit(m => {
        const f = find(m, id); const [it] = f.list.splice(f.i, 1);
        if (act === 'del') return;
        if (act === 'up') f.list.splice(Math.max(0, f.i - 1), 0, it);
        else if (act === 'down') f.list.splice(Math.min(f.list.length, f.i + 1), 0, it);
        else if (act === 'in') { if (f.i > 0) f.list[f.i - 1].children.push(it); else f.list.splice(f.i, 0, it); }
        else if (act === 'out') {
          if (!f.parent) { f.list.splice(f.i, 0, it); return; }
          const g = find(m, f.parent.id); g.list.splice(g.i + 1, 0, it);
        }
      });
    });
  });
}
async function promptText(title, value) {
  return await modal({ title, width: 420, body: `<input class="input" id="t" value="${escapeXml(value || '')}">`, buttons: [{ label: 'Άκυρο', value: null }, { label: 'OK', primary: true, value: api => $(api.el, '#t').value.trim() || null }], onOpen: api => setTimeout(() => $(api.el, '#t').select(), 40) });
}

// ---------- Εγγραφή στο PDF κατά την αποθήκευση ----------
function bbox(a) {
  const pts = [[0, 0], [a.w, 0], [0, a.h], [a.w, a.h]].map(([x, y]) => localToUser(a, x, y));
  const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
  return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
}
export async function writeExtras(doc, pages, outPages, ctx) {
  const c = doc.context;
  const refOfPageId = id => { const i = pages.findIndex(p => p.id === id); return i >= 0 ? outPages[i].ref : null; };
  // σύνδεσμοι
  pages.forEach((p, i) => {
    for (const a of p.anns.filter(a => a.type === 'link')) {
      const d = c.obj({ Type: 'Annot', Subtype: 'Link', Rect: bbox(a), Border: [0, 0, 0], F: 4 });
      if (a.url) d.set(PDFName.of('A'), c.obj({ Type: 'Action', S: 'URI', URI: PDFString.of(a.url) }));
      else { const ref = refOfPageId(a.pageId); if (!ref) continue; d.set(PDFName.of('Dest'), c.obj([ref, 'Fit'])); }
      outPages[i].node.addAnnot(c.register(d));
    }
  });
  // πεδία φόρμας
  const fields = pages.flatMap((p, i) => p.anns.filter(a => a.type === 'field').map(a => ({ a, i })));
  if (fields.length) {
    const form = doc.getForm();
    const font = await ctx.font(false, 'sans', false, true);
    for (const { a, i } of fields) {
      const [x1, y1, x2, y2] = bbox(a);
      const opts = { x: x1, y: y1, width: x2 - x1, height: y2 - y1, borderWidth: 0.75, borderColor: undefined };
      let name = a.name, k = 2;
      while ((() => { try { form.getField(name); return true; } catch { return false; } })()) name = a.name + '_' + k++;
      let f;
      if (a.kind === 'check') { f = form.createCheckBox(name); f.addToPage(outPages[i], opts); }
      else if (a.kind === 'dropdown') { f = form.createDropdown(name); if (a.options?.length) f.addOptions(a.options); f.addToPage(outPages[i], { ...opts, font }); }
      else { f = form.createTextField(name); if (a.kind === 'multiline') f.enableMultiline(); f.addToPage(outPages[i], { ...opts, font }); }
      if (a.required) f.enableRequired();
    }
    try { form.updateFieldAppearances(font); } catch (e) { console.warn(e); }
  }
  // συνημμένα
  for (const at of S.attachments || []) {
    const b64 = at.url.split(',')[1];
    const bin = atob(b64); const u = new Uint8Array(bin.length); for (let k = 0; k < bin.length; k++) u[k] = bin.charCodeAt(k);
    await doc.attach(u, at.name, { creationDate: new Date(), modificationDate: new Date() });
  }
  // σελιδοδείκτες
  if (S.outline) {
    doc.catalog.delete(PDFName.of('Outlines'));
    const valid = list => list.filter(it => refOfPageId(it.pageId) || it.children.length).map(it => ({ ...it, children: valid(it.children) }));
    const items = valid(S.outline);
    if (items.length) {
      const rootRef = c.nextRef();
      const build = (list, parentRef) => {
        const refs = list.map(() => c.nextRef());
        let total = 0;
        list.forEach((it, k) => {
          const d = c.obj({ Title: PDFHexString.fromText(it.title), Parent: parentRef });
          const pr = refOfPageId(it.pageId);
          if (pr) d.set(PDFName.of('Dest'), c.obj([pr, 'Fit']));
          if (k > 0) d.set(PDFName.of('Prev'), refs[k - 1]);
          if (k < list.length - 1) d.set(PDFName.of('Next'), refs[k + 1]);
          if (it.children.length) {
            const [f, l, n] = build(it.children, refs[k]);
            d.set(PDFName.of('First'), f); d.set(PDFName.of('Last'), l); d.set(PDFName.of('Count'), PDFNumber.of(n));
          }
          c.assign(refs[k], d);
          total += 1;
        });
        return [refs[0], refs[refs.length - 1], total];
      };
      const [f, l, n] = build(items, rootRef);
      c.assign(rootRef, c.obj({ Type: 'Outlines', First: f, Last: l, Count: n }));
      doc.catalog.set(PDFName.of('Outlines'), rootRef);
      doc.catalog.set(PDFName.of('PageMode'), PDFName.of('UseOutlines'));
    }
  }
}
// στη διαδρομή «νέο έγγραφο» τα υπάρχοντα συνημμένα του πρώτου αρχείου ξαναμπαίνουν
export async function carryAttachments(doc, src) {
  try {
    const ex = (await src.pdf.getAttachments()) || {};
    for (const a of Object.values(ex)) await doc.attach(a.content, a.filename, {});
  } catch { }
}
void PDFArray; void PDFDict; void PDFTextField; void PDFCheckBox; void PDFDropdown; void BOX_TYPES; void viewportOf; void on;
