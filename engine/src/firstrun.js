// Πρώτη εκκίνηση (καλωσόρισμα) και μήνυμα «ενημερώθηκε» μετά από νέα έκδοση
import * as N from '@neutralinojs/lib';
import { isDesktop, kv } from './platform.js';
import { modal, toast } from './dialogs.js';
import { escapeXml } from './core.js';
import { APP_VERSION, IS_STORE } from './updater.js';

// Ανοίγει τις «Προεπιλεγμένες εφαρμογές» των Windows, όσο γίνεται κατευθείαν στο Papyros
export async function openDefaultApps() {
  if (!isDesktop) { toast('Διαθέσιμο μόνο στην εφαρμογή για Windows', 'warn'); return; }
  const uri = IS_STORE ? 'ms-settings:defaultapps' : 'ms-settings:defaultapps?registeredAppUser=Papyros';
  try { await N.os.spawnProcess(`explorer.exe "${uri}"`); }
  catch { try { await N.os.open(uri); } catch { toast('Άνοιξε τις Ρυθμίσεις → Εφαρμογές → Προεπιλεγμένες εφαρμογές', 'warn', 6000); } }
}

const TASKBAR_SVG = `<svg class="fr-pic" viewBox="0 0 240 92" aria-hidden="true">
  <rect x="64" y="4" width="136" height="54" rx="7" class="fr-menu"/>
  <text x="76" y="24" class="fr-t">Papyros</text>
  <rect x="70" y="32" width="124" height="20" rx="4" class="fr-hi"/>
  <text x="76" y="46" class="fr-t b">📌 Καρφίτσωμα</text>
  <rect x="0" y="66" width="240" height="26" rx="4" class="fr-bar"/>
  <rect x="96" y="70" width="18" height="18" rx="4" class="fr-app"/>
  <text x="101" y="84" class="fr-p">P</text>
  <path d="M106 62 L106 58" class="fr-arrow"/>
</svg>`;

export function welcomeDialog() {
  return modal({
    title: 'Καλώς ήρθες', width: 560, cls: 'welcome',
    body: `
      <div class="about-head"><img src="icon.svg" alt="" width="48" height="48">
        <div><div class="about-name">Papyros ${escapeXml(APP_VERSION)}</div><div class="muted">Δύο γρήγορες ρυθμίσεις για πιο άνετη χρήση</div></div></div>
      <div class="fr-card">
        <div class="fr-num">1</div>
        <div class="fr-txt"><b>Άνοιγε τα PDF με διπλό κλικ στο Papyros</b>
          <div class="muted">Θα ανοίξουν οι Ρυθμίσεις των Windows. Διάλεξε <b>Papyros</b> για το <b>.pdf</b> και πάτα «Ορισμός προεπιλογής».</div></div>
        <button class="btn primary" data-default>Ορισμός ως προεπιλογή</button>
      </div>
      <div class="fr-card">
        <div class="fr-num">2</div>
        <div class="fr-txt"><b>Καρφίτσωσέ το στη γραμμή εργασιών</b>
          <div class="muted">Κάνε δεξί κλικ στο εικονίδιο του Papyros στη γραμμή εργασιών (κάτω) και διάλεξε «Καρφίτσωμα στη γραμμή εργασιών». Τα Windows δεν επιτρέπουν να γίνει αυτόματα.</div></div>
        ${TASKBAR_SVG}
      </div>
      <p class="muted small">Μπορείς να τα κάνεις και αργότερα: Βοήθεια → Ορισμός ως προεπιλογή για PDF.</p>`,
    buttons: [{ label: 'Ξεκίνα', value: true, primary: true }],
    onOpen: api => api.el.querySelector('[data-default]').addEventListener('click', openDefaultApps),
  });
}

function whatsNewDialog(from, notes) {
  const body = notes
    ? `<div class="release-notes">${escapeXml(notes).replace(/^#+\s*/gm, '').replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/\n/g, '<br>')}</div>`
    : '<p class="muted">Διορθώσεις και βελτιώσεις.</p>';
  return modal({
    title: 'Το Papyros ενημερώθηκε', width: 520,
    body: `<p>Η ενημέρωση ολοκληρώθηκε: <b>${escapeXml(from)}</b> → <b>${escapeXml(APP_VERSION)}</b>. Οι ρυθμίσεις και οι υπογραφές σου διατηρήθηκαν.</p><h4>Τι νέο υπάρχει</h4>${body}`,
    buttons: [{ label: 'Εντάξει', value: true, primary: true }],
  });
}

export async function firstRun() {
  const last = kv.get('lastVersion');
  if (last === APP_VERSION) return;
  kv.set('lastVersion', APP_VERSION);
  if (!last) {
    if (isDesktop && kv.get('welcomeDone') !== '1') { kv.set('welcomeDone', '1'); await welcomeDialog(); }
    return;
  }
  const notes = kv.get('updateNotes') || '';
  kv.set('updateNotes', '');
  await whatsNewDialog(last, notes);
}
