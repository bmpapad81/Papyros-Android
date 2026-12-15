// Εμφάνιση: έτοιμες εμφανίσεις (χρώματα, σχήματα, πυκνότητα) και στυλ εικονιδίων.
import { kv } from './platform.js';
import { modal } from './dialogs.js';
import { ICON_STYLES, ico, setIconStyle } from './icons.js';
import { emit } from './core.js';

// [κλειδί, όνομα, εικονίδια που ταιριάζουν]
export const LOOKS = [
  ['classic', 'Κλασικό Papyros', 'brand'],
  ['fluent', 'Windows 11', 'fluent'],
  ['glass', 'Γυάλινο', 'sqglass'],
  ['compact', 'Συμπαγές', 'thin'],
  ['clay', 'Μαλακό', 'pastel'],
];
const PREVIEW = ['FolderOpen', 'Save', 'Printer', 'Undo2', 'MousePointer2', 'Type', 'Highlighter', 'PenLine', 'Square', 'Eraser', 'Signature', 'Stamp', 'Search', 'Trash2'];
const styleLabel = k => (ICON_STYLES.find(s => s[0] === k)?.[1] || k).replace(/^[^·]*·\s*/, '').replace(' (προεπιλογή)', '');
const lookOf = k => LOOKS.find(l => l[0] === k) || LOOKS[0];

export function currentLook() { return lookOf(kv.get('look') || 'classic')[0]; }
export function iconAuto() { return kv.get('iconAuto') === '1'; }
export function effectiveIconStyle(look = currentLook(), auto = iconAuto()) {
  return auto ? lookOf(look)[2] : (kv.get('iconStyle') || 'brand');
}
function setLook(look) {
  if (look === 'classic') delete document.documentElement.dataset.look;
  else document.documentElement.dataset.look = look;
}
export function applyAppearance() { setLook(currentLook()); setIconStyle(effectiveIconStyle()); }
// ξαναχτίζει μπάρες και μενού με τα νέα εικονίδια
const refresh = () => emit('lang');

function themeNow() { return kv.get('theme') || 'system'; }

/** Παράθυρο «Εμφάνιση»: η αλλαγή φαίνεται αμέσως, το «Άκυρο» την επαναφέρει. */
export async function appearanceDialog(applyTheme) {
  const prev = { look: currentLook(), theme: themeNow(), auto: iconAuto(), style: kv.get('iconStyle') || 'brand' };
  let sel = { look: prev.look, theme: prev.theme, icons: prev.auto ? 'auto' : prev.style };
  const cards = LOOKS.map(([k, name, ic]) => `<button class="look-card" data-look="${k}"><img src="looks/${k}.jpg" alt=""><b>${name}</b><span class="muted small">Εικονίδια: ${styleLabel(ic)}</span><i class="look-badge">Επιλεγμένο</i></button>`).join('');
  const body = `<p class="muted" style="margin-top:0">Διάλεξε πώς θα φαίνεται όλο το πρόγραμμα. Η αλλαγή φαίνεται αμέσως, πριν πατήσεις «Εφαρμογή».</p>
    <div class="look-grid">${cards}<div class="look-more muted">Περισσότερες εμφανίσεις<br>σε επόμενες ενημερώσεις</div></div>
    <div class="look-row"><span>Φωτεινό / σκοτεινό</span><div class="seg" id="lk-theme"><button data-v="light">Φωτεινό</button><button data-v="dark">Σκοτεινό</button><button data-v="system">Όπως τα Windows</button></div></div>
    <div class="look-row"><span>Εικονίδια</span><span class="look-icons"><span id="lk-pv"></span><select class="input" id="lk-icons"><option value="auto">Ταιριαστά με την εμφάνιση</option>${ICON_STYLES.map(([k, l]) => `<option value="${k}">${l}</option>`).join('')}</select></span></div>`;
  const preview = api => {
    setLook(sel.look);
    applyTheme(sel.theme);
    const st = sel.icons === 'auto' ? lookOf(sel.look)[2] : sel.icons;
    setIconStyle(st); refresh();
    api.el.querySelectorAll('.look-card').forEach(c => c.classList.toggle('on', c.dataset.look === sel.look));
    api.el.querySelectorAll('#lk-theme button').forEach(b => b.classList.toggle('on', b.dataset.v === sel.theme));
    api.el.querySelector('#lk-icons').value = sel.icons;
    api.el.querySelector('#lk-pv').innerHTML = PREVIEW.slice(0, 8).map(n => ico(n, 20)).join('');
  };
  const r = await modal({
    title: 'Εμφάνιση', body, width: 780, cls: 'look-dlg',
    onOpen: api => {
      api.el.querySelectorAll('.look-card').forEach(c => c.addEventListener('click', () => { sel.look = c.dataset.look; preview(api); }));
      api.el.querySelectorAll('#lk-theme button').forEach(b => b.addEventListener('click', () => { sel.theme = b.dataset.v; preview(api); }));
      api.el.querySelector('#lk-icons').addEventListener('change', e => { sel.icons = e.target.value; preview(api); });
      preview(api);
    },
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Εφαρμογή', primary: true, value: () => true }],
  });
  if (r) {
    kv.set('look', sel.look); kv.set('theme', sel.theme);
    if (sel.icons === 'auto') kv.set('iconAuto', '1'); else { kv.set('iconAuto', '0'); kv.set('iconStyle', sel.icons); }
  } else kv.set('theme', prev.theme); // η προεπισκόπηση μπορεί να το άλλαξε
  applyTheme(kv.get('theme') || 'system');
  applyAppearance(); refresh();
}

/** Παράθυρο «Στυλ εικονιδίων»: όλα τα στυλ με προεπισκόπηση. */
export async function iconStylesDialog() {
  const prevAuto = iconAuto(), prevStyle = kv.get('iconStyle') || 'brand';
  let auto = prevAuto, style = prevStyle;
  const rows = ICON_STYLES.map(([k, l]) => { setIconStyle(k); return `<button class="is-row" data-k="${k}"><span class="is-dot"></span><span class="is-name">${l.replace(' (προεπιλογή)', '')}</span><span class="is-pv">${PREVIEW.map(n => ico(n, 22)).join('')}</span></button>`; }).join('');
  setIconStyle(effectiveIconStyle());
  const body = `<p class="muted" style="margin-top:0">Όλα τα στυλ με προεπισκόπηση. Κάνε κλικ σε μια γραμμή για να το δεις αμέσως στο πρόγραμμα.</p>
    <label class="chk-row" style="margin-bottom:10px"><input type="checkbox" id="is-auto"> Αυτόματα: ταιριαστά με την εμφάνιση (${lookOf(currentLook())[1]})</label>
    <div class="is-list" id="is-list">${rows}</div>`;
  const show = api => {
    const eff = auto ? lookOf(currentLook())[2] : style;
    setIconStyle(eff); refresh();
    api.el.querySelector('#is-auto').checked = auto;
    api.el.querySelectorAll('.is-row').forEach(r => r.classList.toggle('on', r.dataset.k === eff));
  };
  const r = await modal({
    title: 'Στυλ εικονιδίων', body, width: 780, cls: 'is-dlg',
    onOpen: api => {
      api.el.querySelectorAll('.is-row').forEach(r => r.addEventListener('click', () => { style = r.dataset.k; auto = false; show(api); }));
      api.el.querySelector('#is-auto').addEventListener('change', e => { auto = e.target.checked; show(api); });
      show(api);
      api.el.querySelector('.is-row.on')?.scrollIntoView({ block: 'center' });
    },
    buttons: [{ label: 'Άκυρο', value: null }, { label: 'Εφαρμογή', primary: true, value: () => true }],
  });
  if (r) { kv.set('iconAuto', auto ? '1' : '0'); if (!auto) kv.set('iconStyle', style); }
  applyAppearance(); refresh();
}
