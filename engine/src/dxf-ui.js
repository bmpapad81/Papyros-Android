// Οθόνες για τα σχέδια DXF: «Εικόνα σε DXF» και «PDF σε DXF».
// Ίδιες σε υπολογιστή (παράθυρο) και κινητό (πλήρης οθόνη, με «Πίσω»).
import { loadRaster, traceImage, traceToDxf, entsSvgPath, entsCount, entsBox, pdfPageVectors, vectorsToDxf } from './dxf.js';

const SVG = {
  close: '<path d="M6 6l12 12M18 6L6 18"/>', back: '<path d="M15 18l-6-6 6-6"/>',
  dxf: '<path d="M4 20L20 4"/><circle cx="7" cy="7" r="3"/><rect x="13" y="13" width="7" height="7" rx="1"/>',
  check: '<path d="M5 12l5 5 9-10"/>', warn: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17h.01"/>',
  save: '<path d="M5 4h11l3 3v13H5z"/><path d="M8 4v5h7V4M8 20v-6h8v6"/>',
  share: '<circle cx="18" cy="5" r="2.5"/><circle cx="6" cy="12" r="2.5"/><circle cx="18" cy="19" r="2.5"/><path d="M8.2 10.8l7.6-4.4M8.2 13.2l7.6 4.4"/>',
  plus: '<path d="M12 5v14M5 12h14"/>', minus: '<path d="M5 12h14"/>', fit: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v6M12 7.5h.01"/>', img: '<rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="2"/><path d="M21 17l-5-5-9 8"/>',
};
const I = (n, s = 20, w = 1.9) => `<svg width="${s}" height="${s}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${SVG[n]}</svg>`;
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const nf = n => Number(n).toLocaleString('el-GR', { maximumFractionDigits: 2 });
const baseName = n => String(n || 'σχέδιο').replace(/\.[^.]+$/, '');

const CSS = `
.dxd-back{position:fixed;inset:0;z-index:300;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center}
.dxd{--dx-a:var(--accent,#13786B);--dx-ln:var(--line,#E3E7E5);--dx-mu:var(--muted,#5D6872);--dx-card:var(--panel,#fff);--dx-bg:var(--bg,#F6F7F5);
 width:min(1240px,96vw);height:min(820px,94vh);background:var(--dx-bg);color:var(--text,#141A1F);border-radius:14px;box-shadow:0 20px 60px rgba(0,0,0,.35);display:flex;flex-direction:column;overflow:hidden;font-size:14px}
.dxd *{box-sizing:border-box}
.dxd [hidden]{display:none!important}
.dxd-h{display:flex;align-items:center;gap:12px;padding:12px 16px;background:var(--dx-card);border-bottom:1px solid var(--dx-ln)}
.dxd-h .ic{width:34px;height:34px;border-radius:9px;background:color-mix(in srgb,var(--dx-a) 14%,transparent);color:var(--dx-a);display:flex;align-items:center;justify-content:center;flex-shrink:0}
.dxd-h .t{flex:1;min-width:0}.dxd-h .t b{font-size:16px;display:block}.dxd-h .t small{font-size:12.5px;color:var(--dx-mu);display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.dxd-x{width:40px;height:40px;border-radius:20px;border:0;background:transparent;color:var(--dx-mu);display:flex;align-items:center;justify-content:center;cursor:pointer}
.dxd-x:hover{background:var(--panel-2,#eee)}
.dxd-b{flex:1;display:flex;min-height:0}
.dxd-l{flex:1;padding:14px;display:flex;flex-direction:column;gap:12px;min-width:0}
.dxd-r{width:370px;padding:4px 18px 16px;overflow:auto;background:var(--dx-card);border-left:1px solid var(--dx-ln)}
.dxd-f{display:flex;align-items:center;gap:10px;padding:10px 16px;background:var(--dx-card);border-top:1px solid var(--dx-ln)}
.dxd-f .note{flex:1;font-size:12.5px;color:var(--dx-mu);display:flex;gap:6px;align-items:center}
.dxd-btn{height:42px;border-radius:21px;display:inline-flex;align-items:center;justify-content:center;gap:8px;font:inherit;font-weight:600;font-size:14px;border:1.5px solid var(--dx-ln);background:var(--dx-card);color:var(--text,#141A1F);padding:0 18px;cursor:pointer;white-space:nowrap}
.dxd-btn.p{background:var(--dx-a);border-color:var(--dx-a);color:#fff}
.dxd-btn:disabled{opacity:.5;cursor:default}
.dxd-cad{position:relative;flex:1;min-height:200px;background:#1B2026;border-radius:12px;overflow:hidden;color:#E6EDF2;touch-action:none;cursor:grab}
.dxd-cad::before{content:"";position:absolute;inset:0;background-image:linear-gradient(#ffffff0c 1px,transparent 1px),linear-gradient(90deg,#ffffff0c 1px,transparent 1px);background-size:24px 24px;pointer-events:none}
.dxd-cad svg.pv{position:absolute;inset:0;width:100%;height:100%}
.dxd-cad.mix .ln{stroke:#5FE0CC}
.dxd-seg{position:absolute;top:10px;left:10px;display:flex;background:#0E1216cc;border-radius:20px;padding:3px;z-index:2}
.dxd-seg button{border:0;background:none;padding:6px 14px;border-radius:17px;font:inherit;font-size:13px;color:#B7C2CC;cursor:pointer}
.dxd-seg button.on{background:#fff;color:#141A1F;font-weight:600}
.dxd-zm{position:absolute;right:10px;top:10px;display:flex;gap:4px;z-index:2}
.dxd-zm button{width:34px;height:34px;border-radius:17px;border:0;background:#0E1216cc;color:#DDE5EC;display:flex;align-items:center;justify-content:center;cursor:pointer}
.dxd-busy{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);background:#0E1216dd;color:#DDE5EC;font-size:12.5px;padding:6px 12px;border-radius:14px;z-index:2}
.dxd-q{display:flex;gap:10px;align-items:flex-start;border-radius:12px;padding:10px 12px;font-size:13px;line-height:1.4}
.dxd-q b{display:block;font-size:13.5px}
.dxd-q.good{background:#E3F5EC;color:#1D5E3C}.dxd-q.fair,.dxd-q.bad{background:#FDF0DC;color:#7A4700}
html[data-theme="dark"] .dxd-q.good{background:#183A2A;color:#9BE3BC} html[data-theme="dark"] .dxd-q.fair,html[data-theme="dark"] .dxd-q.bad{background:#3B2B12;color:#F3C987}
.dxd-q .acts{display:flex;gap:8px;margin-top:8px;flex-wrap:wrap}.dxd-q .acts .dxd-btn{height:34px;font-size:13px;padding:0 12px}
.dxd-lbl{font-size:12px;font-weight:700;letter-spacing:.04em;color:var(--dx-mu);margin:16px 0 8px;text-transform:uppercase}
.dxd-chips{display:flex;gap:8px;flex-wrap:wrap}
.dxd-chips button{height:34px;padding:0 14px;border-radius:17px;border:1px solid var(--dx-ln);background:var(--dx-card);color:inherit;display:inline-flex;align-items:center;gap:6px;font:inherit;font-size:13.5px;cursor:pointer}
.dxd-chips button.on{background:color-mix(in srgb,var(--dx-a) 12%,var(--dx-card));border-color:var(--dx-a);color:var(--dx-a);font-weight:600}
.dxd-rad{display:flex;gap:10px;align-items:flex-start;width:100%;text-align:left;padding:10px 12px;border:1px solid var(--dx-ln);border-radius:12px;background:var(--dx-card);color:inherit;font:inherit;margin-bottom:8px;cursor:pointer}
.dxd-rad i{width:18px;height:18px;border-radius:9px;border:2px solid #9AA6AF;flex-shrink:0;margin-top:2px}
.dxd-rad.on{border-color:var(--dx-a)}.dxd-rad.on i{border:5px solid var(--dx-a)}
.dxd-rad b{display:block;font-size:14px}.dxd-rad small{font-size:12.5px;color:var(--dx-mu)}
.dxd-sl{display:block;margin:4px 0 12px}.dxd-sl .t{display:flex;justify-content:space-between;font-size:13.5px;margin-bottom:4px}.dxd-sl .t span{color:var(--dx-mu);font-size:12.5px}
.dxd-sl input{width:100%;accent-color:var(--dx-a)}
.dxd-cb{display:flex;gap:10px;align-items:center;font-size:13.5px;margin:10px 0;cursor:pointer}
.dxd-cb input{width:18px;height:18px;accent-color:var(--dx-a);margin:0}
.dxd-scale{display:flex;gap:8px;align-items:center}
.dxd-scale input,.dxd-scale select{height:42px;border:1px solid var(--dx-ln);border-radius:10px;background:var(--dx-card);color:inherit;padding:0 12px;font:inherit;font-size:15px;min-width:0}
.dxd-scale input{flex:1}.dxd-scale select{width:92px}
.dxd-hint{font-size:12px;color:var(--dx-mu);margin-top:6px;line-height:1.45}
.dxd-stats{font-size:12.5px;color:var(--dx-mu)}
.dxd .mob{display:none}
@media (max-width: 899px){
 .dxd-back{background:var(--bg,#F6F7F5);align-items:stretch}
 .dxd{width:100vw;height:100%;border-radius:0;box-shadow:none}
 .dxd-h{background:var(--dx-bg);border-bottom:0;padding:8px 10px}
 .dxd-h .ic{display:none}
 .dxd-b{flex-direction:column;overflow:auto}
 .dxd-l{flex:none;padding:0 14px}
 .dxd-cad{flex:none;height:300px}
 .dxd-r{width:auto;border-left:0;background:transparent;padding:0 14px 16px;overflow:visible}
 .dxd-f{flex-wrap:wrap;padding:10px 14px calc(12px + env(safe-area-inset-bottom,0px))}
 .dxd-f .note{display:none}
 .dxd-f .dxd-btn{flex:1}.dxd-f .dxd-btn.p{flex-basis:100%;order:-1;height:50px;border-radius:25px}
 .dxd .desk{display:none}.dxd .mob{display:inline-flex}
}`;
let cssDone = false;
function css() { if (cssDone) return; cssDone = true; const s = document.createElement('style'); s.textContent = CSS; document.head.appendChild(s); }

// παράθυρο με «Πίσω» (κινητό) και Escape (υπολογιστής)
function shell(env, { title, sub, body, side, foot }) {
  css();
  const back = document.createElement('div');
  back.className = 'dxd-back';
  back.innerHTML = `<div class="dxd" role="dialog" aria-label="${esc(title)}">
    <div class="dxd-h"><button class="dxd-x mob" data-x aria-label="Πίσω">${I('back', 24)}</button><span class="ic">${I('dxf')}</span><div class="t"><b>${esc(title)}</b><small>${esc(sub || '')}</small></div><button class="dxd-x desk" data-x aria-label="Κλείσιμο">${I('close')}</button></div>
    <div class="dxd-b"><div class="dxd-l">${body}</div><div class="dxd-r">${side}</div></div>
    <div class="dxd-f">${foot}</div></div>`;
  document.body.appendChild(back);
  let unback = null, closed = false;
  const close = () => { if (closed) return; closed = true; unback?.(); back.remove(); document.removeEventListener('keydown', onKey, true); };
  const onKey = e => { if (e.key === 'Escape' && !document.querySelector('.modal-back')) { e.stopPropagation(); e.preventDefault(); close(); } };
  document.addEventListener('keydown', onKey, true);
  unback = env.pushBack?.(() => { closed = true; back.remove(); document.removeEventListener('keydown', onKey, true); });
  back.querySelectorAll('[data-x]').forEach(b => b.addEventListener('click', close));
  return { el: back, close };
}

// προεπισκόπηση με μεγέθυνση και μετακίνηση
function viewer(host, W, H) {
  const svg = host.querySelector('svg.pv');
  let vb = null;
  const fit = () => { const r = host.getBoundingClientRect(); const k = Math.max(W / (r.width || 1), H / (r.height || 1)) * 1.08; const w = (r.width || 1) * k, h = (r.height || 1) * k; vb = [(W - w) / 2, (H - h) / 2, w, h]; set(); };
  const set = () => svg.setAttribute('viewBox', vb.map(v => Math.round(v * 10) / 10).join(' '));
  const zoom = (f, cx = 0.5, cy = 0.5) => { const nw = vb[2] / f, nh = vb[3] / f; vb = [vb[0] + (vb[2] - nw) * cx, vb[1] + (vb[3] - nh) * cy, nw, nh]; set(); };
  const pts = new Map(); let last = null;
  host.addEventListener('pointerdown', e => { if (e.target.closest('button')) return; host.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); last = null; });
  host.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    const r = host.getBoundingClientRect();
    const prev = pts.get(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (pts.size === 1) { vb[0] -= (e.clientX - prev[0]) * vb[2] / r.width; vb[1] -= (e.clientY - prev[1]) * vb[3] / r.height; set(); }
    else if (pts.size === 2) {
      const [a, b] = [...pts.values()]; const d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (last) zoom(d / last, ((a[0] + b[0]) / 2 - r.left) / r.width, ((a[1] + b[1]) / 2 - r.top) / r.height);
      last = d;
    }
  });
  const up = e => { pts.delete(e.pointerId); last = null; };
  host.addEventListener('pointerup', up); host.addEventListener('pointercancel', up);
  host.addEventListener('wheel', e => { e.preventDefault(); const r = host.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.2 : 1 / 1.2, (e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height); }, { passive: false });
  host.querySelector('[data-zin]')?.addEventListener('click', () => zoom(1.4));
  host.querySelector('[data-zout]')?.addEventListener('click', () => zoom(1 / 1.4));
  host.querySelector('[data-zfit]')?.addEventListener('click', fit);
  new ResizeObserver(() => { if (!vb) fit(); }).observe(host);
  requestAnimationFrame(fit);
  return { fit, setSize(w, h) { W = w; H = h; fit(); } };
}
const cadHtml = (seg = true) => `<div class="dxd-cad">${seg ? `<div class="dxd-seg"><button data-v="img">Εικόνα</button><button data-v="dxf" class="on">DXF</button><button data-v="mix">Μαζί</button></div>` : ''}
  <div class="dxd-zm"><button data-zout aria-label="Σμίκρυνση">${I('minus', 18)}</button><button data-zin aria-label="Μεγέθυνση">${I('plus', 18)}</button><button data-zfit aria-label="Όλο το σχέδιο">${I('fit', 18)}</button></div>
  <svg class="pv" xmlns="http://www.w3.org/2000/svg"><image class="im" preserveAspectRatio="none" opacity="1" style="display:none"/><path class="ln" fill="none" stroke="#E6EDF2" stroke-width="1.6" vector-effect="non-scaling-stroke" stroke-linejoin="round" stroke-linecap="round"/><g class="tx" fill="#9FB3C2"></g></svg>
  <div class="dxd-busy" hidden>Υπολογισμός…</div></div>`;

async function saveOrShare(env, name, bytes, how) {
  if (how === 'share' && env.share) { await env.share([{ name, bytes }], 'Κοινοποίηση σχεδίου'); return true; }
  const path = await env.IO.saveAs(name, [{ name: 'Σχέδιο DXF', extensions: ['dxf'] }]);
  if (!path) return false;
  await env.IO.write(path, bytes);
  env.toast?.('Το σχέδιο αποθηκεύτηκε', 'ok');
  return true;
}
const NOTE = `${I('info', 16)}Το DXF ανοίγει σε AutoCAD, LibreCAD, BricsCAD, DraftSight. Για DWG: άνοιγμα στο AutoCAD → «Αποθήκευση ως» DWG.`;

// =====================================================================
// Εικόνα σε DXF
// =====================================================================
const KINDS = {
  plan: { label: 'Σχέδιο / κάτοψη', mode: 'center', detail: 0.55, clean: 0.4, straight: true, arcs: true },
  logo: { label: 'Λογότυπο / σχήμα', mode: 'outline', detail: 0.8, clean: 0.2, straight: false, arcs: true },
  hand: { label: 'Χειρόγραφο', mode: 'center', detail: 0.5, clean: 0.5, straight: false, arcs: false },
};
export async function imageToDxf(env, src) {
  let file = src;
  if (!file) {
    const f = await env.IO.open({ multi: false, filters: [{ name: 'Εικόνες', extensions: ['jpg', 'jpeg', 'png', 'webp', 'bmp'] }] });
    if (!f?.length) return;
    file = f[0];
  }
  let R;
  env.busy?.('Άνοιγμα της εικόνας…');
  try { R = await loadRaster(file.canvas || file.data); }
  catch (e) { env.toast?.('Δεν ήταν δυνατό να διαβαστεί η εικόνα: ' + (e?.message || e), 'error'); return; }
  finally { env.busy?.(null); }
  const name = file.name || 'σχέδιο.jpg';
  const o = { kind: 'plan', ...KINDS.plan, width: 0, unit: 'mm' };
  const side = `
    <div class="dxd-lbl">Τι δείχνει η εικόνα;</div>
    <div class="dxd-chips">${Object.entries(KINDS).map(([k, v]) => `<button data-kind="${k}" class="${k === 'plan' ? 'on' : ''}">${k === 'plan' ? I('check', 15, 2.4) : ''}${v.label}</button>`).join('')}</div>
    <div class="dxd-lbl">Γραμμές</div>
    <button class="dxd-rad on" data-mode="center"><i></i><span><b>Μία γραμμή στο κέντρο</b><small>Για AutoCAD και σχέδια. Κάθε τοίχος γίνεται μία γραμμή.</small></span></button>
    <button class="dxd-rad" data-mode="outline"><i></i><span><b>Περίγραμμα</b><small>Για κοπή, laser, CNC και καθαρά γράμματα. Γραμμή γύρω από κάθε σχήμα.</small></span></button>
    <div class="dxd-lbl">Καθαρότητα</div>
    <label class="dxd-sl"><span class="t">Λεπτομέρεια<span data-dl></span></span><input type="range" min="0" max="1" step="0.05" data-detail></label>
    <label class="dxd-sl"><span class="t">Αφαίρεση μικρών σημαδιών<span data-cl></span></span><input type="range" min="0" max="1" step="0.05" data-clean></label>
    <label class="dxd-cb"><input type="checkbox" data-straight>Ίσιωμα γραμμών που είναι σχεδόν ευθείες</label>
    <label class="dxd-cb"><input type="checkbox" data-arcs>Αναγνώριση κύκλων και τόξων</label>
    <div class="dxd-lbl">Κλίμακα</div>
    <div class="dxd-scale"><input type="number" inputmode="decimal" min="0" step="any" data-width aria-label="Πλάτος σχεδίου"><select data-unit aria-label="Μονάδα"><option value="mm">mm</option><option value="cm">cm</option><option value="m">m</option></select></div>
    <div class="dxd-hint">Το πραγματικό πλάτος όλου του σχεδίου. Αν ξέρεις μια διάσταση (π.χ. 12 m), γράψ’ την εδώ για σωστή κλίμακα.</div>`;
  const foot = `<span class="note">${NOTE}</span>
    ${env.share ? `<button class="dxd-btn mob" data-share>${I('share', 18)}Κοινοποίηση</button>` : ''}
    <button class="dxd-btn desk" data-x>Ακύρωση</button><button class="dxd-btn p" data-save>${I('save', 18)}Αποθήκευση DXF</button>`;
  const { el, close } = shell(env, { title: 'Εικόνα σε DXF', sub: `${name} · ${R.W0} × ${R.H0}`, body: cadHtml(true) + '<div class="dxd-q good" data-q></div>', side, foot });
  const $ = s => el.querySelector(s);
  $('svg .im').setAttribute('href', R.canvas.toDataURL('image/jpeg', 0.7));
  $('svg .im').setAttribute('width', R.W); $('svg .im').setAttribute('height', R.H);
  const vw = viewer($('.dxd-cad'), R.W, R.H);
  let view = 'dxf';
  const showView = () => {
    el.querySelectorAll('[data-v]').forEach(b => b.classList.toggle('on', b.dataset.v === view));
    $('svg .im').style.display = view === 'dxf' ? 'none' : '';
    $('svg .im').setAttribute('opacity', view === 'mix' ? '0.35' : '1');
    $('svg .ln').style.display = view === 'img' ? 'none' : '';
    $('.dxd-cad').classList.toggle('mix', view === 'mix');
  };
  el.querySelectorAll('[data-v]').forEach(b => b.addEventListener('click', () => { view = b.dataset.v; showView(); }));
  showView();
  const sync = () => {
    el.querySelectorAll('[data-kind]').forEach(b => { b.classList.toggle('on', b.dataset.kind === o.kind); b.innerHTML = (b.dataset.kind === o.kind ? I('check', 15, 2.4) : '') + KINDS[b.dataset.kind].label; });
    el.querySelectorAll('[data-mode]').forEach(b => b.classList.toggle('on', b.dataset.mode === o.mode));
    $('[data-detail]').value = o.detail; $('[data-clean]').value = o.clean;
    $('[data-dl]').textContent = o.detail < 0.35 ? 'Λίγη' : o.detail > 0.7 ? 'Πολλή' : 'Κανονική';
    $('[data-cl]').textContent = o.clean < 0.25 ? 'Λίγη' : o.clean > 0.65 ? 'Πολλή' : 'Μέτρια';
    $('[data-straight]').checked = o.straight; $('[data-arcs]').checked = o.arcs;
  };
  sync();
  const cache = {};
  let result = null, runId = 0, timer = 0;
  const run = () => {
    clearTimeout(timer);
    timer = setTimeout(async () => {
      const id = ++runId;
      $('.dxd-busy').hidden = false;
      try {
        const r = await traceImage(R, o, cache);
        if (id !== runId) return;
        result = r;
        $('svg .ln').setAttribute('d', entsSvgPath(r.ents));
        if (!o.width) { const b = entsBox(r.ents); o.width = Math.round(b.w); $('[data-width]').value = o.width; }
        const c = entsCount(r.ents);
        const parts = [`${nf(c.poly)} γραμμές`]; if (c.arc) parts.push(`${nf(c.arc)} τόξα`); if (c.circle) parts.push(`${nf(c.circle)} κύκλοι`);
        const q = r.quality, box = $('[data-q]');
        box.className = 'dxd-q ' + q.level;
        if (q.level === 'good') box.innerHTML = `${I('check', 20, 2.2)}<div><b>Καθαρό σχέδιο · αναμένεται καλό αποτέλεσμα</b>${parts.join(' · ')}</div>`;
        else if (q.level === 'fair') box.innerHTML = `${I('warn', 20)}<div><b>Η εικόνα έχει σκιές ή πολλές λεπτομέρειες</b>${parts.join(' · ')}. Δες την προεπισκόπηση πριν την αποθήκευση· αν χρειάζεται, ανέβασε την «Αφαίρεση μικρών σημαδιών».</div>`;
        else box.innerHTML = `${I('warn', 20)}<div><b>Η εικόνα μοιάζει με φωτογραφία</b>Το DXF θα έχει ${nf(r.ents.length)} μικρά κομμάτια και δεν θα είναι καθαρό σχέδιο. Καλύτερα: σχέδιο σε λευκό χαρτί, με καλό φως, χωρίς σκιές.<div class="acts"><button class="dxd-btn" data-other>${I('img', 16)}Άλλη εικόνα</button></div></div>`;
        box.querySelector('[data-other]')?.addEventListener('click', () => { close(); imageToDxf(env); });
      } catch (e) { console.error(e); env.toast?.('Σφάλμα στη μετατροπή: ' + (e?.message || e), 'error'); }
      finally { if (id === runId) $('.dxd-busy').hidden = true; }
    }, 180);
  };
  el.querySelectorAll('[data-kind]').forEach(b => b.addEventListener('click', () => { Object.assign(o, KINDS[b.dataset.kind], { kind: b.dataset.kind }); sync(); run(); }));
  el.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => { o.mode = b.dataset.mode; sync(); run(); }));
  $('[data-detail]').addEventListener('input', e => { o.detail = +e.target.value; sync(); run(); });
  $('[data-clean]').addEventListener('input', e => { o.clean = +e.target.value; sync(); run(); });
  $('[data-straight]').addEventListener('change', e => { o.straight = e.target.checked; run(); });
  $('[data-arcs]').addEventListener('change', e => { o.arcs = e.target.checked; run(); });
  $('[data-width]').addEventListener('input', e => { o.width = Math.max(0, +e.target.value || 0); });
  $('[data-unit]').addEventListener('change', e => { o.unit = e.target.value; });
  const out = async how => {
    if (!result?.ents.length) { env.toast?.('Δεν βρέθηκαν γραμμές στην εικόνα', 'warn'); return; }
    const w = traceToDxf(result.ents, o.width || entsBox(result.ents).w);
    try { if (await saveOrShare(env, baseName(name) + '.dxf', w.toBytes(), how)) close(); }
    catch (e) { env.toast?.('Σφάλμα: ' + (e?.message || e), 'error'); }
  };
  $('[data-save]').addEventListener('click', () => out('save'));
  $('[data-share]')?.addEventListener('click', () => out('share'));
  void vw;
  run();
}

// =====================================================================
// PDF σε DXF
// =====================================================================
const SCALES = [['1', '1:1 (όπως το χαρτί)'], ['20', '1:20'], ['50', '1:50'], ['100', '1:100'], ['200', '1:200'], ['500', '1:500'], ['x', 'Άλλη…']];
export async function pdfToDxf(env) {
  const S = env.S;
  if (!S.pages.length) { env.toast?.('Άνοιξε πρώτα ένα PDF', 'info'); return; }
  const o = { pages: 'current', scale: 1, unit: 'mm', text: true, fills: true, colors: true, arcs: true };
  const cur = S.current || 0;
  const side = `
    <div class="dxd-lbl">Σελίδες</div>
    <div class="dxd-chips"><button data-pg="current" class="on">Τρέχουσα (${cur + 1})</button><button data-pg="all">Όλες (${S.pages.length})</button></div>
    <div class="dxd-hint">Με «Όλες», οι σελίδες μπαίνουν η μία δίπλα στην άλλη.</div>
    <div class="dxd-lbl">Κλίμακα του σχεδίου</div>
    <div class="dxd-scale"><select data-scale style="flex:1;width:auto">${SCALES.map(([v, l]) => `<option value="${v}">${l}</option>`).join('')}</select><select data-unit><option value="mm">mm</option><option value="cm">cm</option><option value="m">m</option></select></div>
    <div class="dxd-scale" data-custom hidden style="margin-top:8px"><span>1 :</span><input type="number" min="0.001" step="any" value="100" data-sc></div>
    <div class="dxd-hint">Η κλίμακα που γράφει το σχέδιο (π.χ. 1:100). Έτσι οι διαστάσεις βγαίνουν πραγματικές.</div>
    <div class="dxd-lbl">Τι να περιέχει</div>
    <label class="dxd-cb"><input type="checkbox" data-text checked>Κείμενα (ως κείμενο, όχι γραμμές)</label>
    <label class="dxd-cb"><input type="checkbox" data-fills checked>Γεμάτα σχήματα (ως περίγραμμα)</label>
    <label class="dxd-cb"><input type="checkbox" data-colors checked>Ένα επίπεδο για κάθε χρώμα</label>
    <label class="dxd-cb"><input type="checkbox" data-arcs checked>Αναγνώριση κύκλων και τόξων</label>`;
  const foot = `<span class="note">${NOTE}</span>
    ${env.share ? `<button class="dxd-btn mob" data-share>${I('share', 18)}Κοινοποίηση</button>` : ''}
    <button class="dxd-btn desk" data-x>Ακύρωση</button><button class="dxd-btn p" data-save>${I('save', 18)}Αποθήκευση DXF</button>`;
  const { el, close } = shell(env, { title: 'PDF σε DXF', sub: S.fileName || '', body: cadHtml(false) + '<div class="dxd-q good" data-q></div>', side, foot });
  const $ = s => el.querySelector(s);
  const vw = viewer($('.dxd-cad'), 600, 800);
  const vecCache = new Map();
  const vecOf = async i => { if (!vecCache.has(i)) vecCache.set(i, await pdfPageVectors(env.proxyOf(S.pages[i]), { text: true, fills: true })); return vecCache.get(i); };
  const filt = v => ({ ...v, paths: o.fills ? v.paths : v.paths.filter(p => !p.filled), texts: o.text ? v.texts : [] });
  let pages = [];
  const draw = async () => {
    $('.dxd-busy').hidden = false;
    try {
      const idx = o.pages === 'all' ? S.pages.map((_, i) => i) : [cur];
      pages = [];
      for (const i of idx) pages.push(filt(await vecOf(i)));
      // προεπισκόπηση (σε pt, y προς τα κάτω)
      let d = '', ox = 0, H = 0, tx = '';
      const r = v => Math.round(v * 10) / 10;
      for (const pg of pages) {
        for (const p of pg.paths) d += 'M' + p.pts.map(q => r(q[0] + ox) + ' ' + r(pg.h - q[1])).join('L') + (p.closed ? 'Z' : '');
        for (const t of pg.texts.slice(0, 1500)) tx += `<text x="${r(t.p[0] + ox)}" y="${r(pg.h - t.p[1])}" font-size="${r(t.h / 0.72)}" transform="rotate(${r(-t.rot)} ${r(t.p[0] + ox)} ${r(pg.h - t.p[1])})">${esc(t.s)}</text>`;
        ox += pg.w + 20; H = Math.max(H, pg.h);
      }
      $('svg .ln').setAttribute('d', d);
      $('svg .tx').innerHTML = tx;
      vw.setSize(Math.max(1, ox - 20), H);
      const np = pages.reduce((t, p) => t + p.paths.length, 0), nt = pages.reduce((t, p) => t + p.texts.length, 0), ni = pages.reduce((t, p) => t + p.images, 0);
      const box = $('[data-q]');
      if (!np && ni) {
        box.className = 'dxd-q bad';
        box.innerHTML = `${I('warn', 20)}<div><b>Η σελίδα είναι σκαναρισμένη εικόνα</b>Δεν έχει γραμμές μέσα. Μπορεί όμως να ιχνηλατηθεί σαν εικόνα.<div class="acts"><button class="dxd-btn" data-trace>${I('img', 16)}Εικόνα σε DXF από αυτή τη σελίδα</button></div></div>`;
        box.querySelector('[data-trace]').addEventListener('click', async () => { close(); const canvas = await env.renderPage(S.pages[cur], 2200); imageToDxf(env, { name: baseName(S.fileName) + '.png', canvas }); });
      } else if (!np && !nt) {
        box.className = 'dxd-q fair'; box.innerHTML = `${I('warn', 20)}<div><b>Η σελίδα είναι κενή</b>Δεν βρέθηκαν γραμμές ή κείμενα.</div>`;
      } else {
        box.className = 'dxd-q good';
        box.innerHTML = `${I('check', 20, 2.2)}<div><b>${np ? 'Βρέθηκαν γραμμές · θα περάσουν ακριβείς' : 'Βρέθηκαν μόνο κείμενα'}</b>${nf(np)} γραμμές/σχήματα · ${nf(nt)} κείμενα${ni ? ` · ${nf(ni)} εικόνες (δεν μπαίνουν στο DXF)` : ''}</div>`;
      }
    } catch (e) { console.error(e); env.toast?.('Σφάλμα: ' + (e?.message || e), 'error'); }
    finally { $('.dxd-busy').hidden = true; }
  };
  el.querySelectorAll('[data-pg]').forEach(b => b.addEventListener('click', () => { o.pages = b.dataset.pg; el.querySelectorAll('[data-pg]').forEach(x => x.classList.toggle('on', x === b)); draw(); }));
  $('[data-scale]').addEventListener('change', e => { const v = e.target.value; $('[data-custom]').hidden = v !== 'x'; o.scale = v === 'x' ? (+$('[data-sc]').value || 100) : +v; });
  $('[data-sc]').addEventListener('input', e => { o.scale = +e.target.value || 1; });
  $('[data-unit]').addEventListener('change', e => { o.unit = e.target.value; });
  $('[data-text]').addEventListener('change', e => { o.text = e.target.checked; draw(); });
  $('[data-fills]').addEventListener('change', e => { o.fills = e.target.checked; draw(); });
  $('[data-colors]').addEventListener('change', e => { o.colors = e.target.checked; });
  $('[data-arcs]').addEventListener('change', e => { o.arcs = e.target.checked; });
  const out = async how => {
    if (!pages.length || !pages.some(p => p.paths.length || p.texts.length)) { env.toast?.('Δεν υπάρχουν γραμμές για DXF', 'warn'); return; }
    const w = vectorsToDxf(pages, { scale: o.scale, units: o.unit, colors: o.colors, arcs: o.arcs });
    const suffix = o.pages === 'all' ? '' : ` σελ ${cur + 1}`;
    try { if (await saveOrShare(env, baseName(S.fileName) + suffix + '.dxf', w.toBytes(), how)) close(); }
    catch (e) { env.toast?.('Σφάλμα: ' + (e?.message || e), 'error'); }
  };
  $('[data-save]').addEventListener('click', () => out('save'));
  $('[data-share]')?.addEventListener('click', () => out('share'));
  draw();
}
