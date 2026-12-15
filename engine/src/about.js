// «Σχετικά» και «Άδεια χρήσης»
import LICENSE_TEXT from '../LICENSE.txt';
import { modal } from './dialogs.js';
import { escapeXml } from './core.js';
import { Win } from './platform.js';
import { APP_VERSION } from './updater.js';

export const AUTHOR = 'Babis-Marios Papadopoulos (bmousis)';
// Email επικοινωνίας: όταν είναι κενό, δεν εμφανίζεται
export const CONTACT_EMAIL = 'bmpapad81@gmail.com';


export function licenseDialog() {
  return modal({
    title: 'Άδεια χρήσης', width: 680,
    body: `<pre class="license-text">${escapeXml(LICENSE_TEXT)}</pre>`,
    buttons: [{ label: 'Κλείσιμο', value: true, primary: true }],
  });
}

export function aboutDialog({ onCheckUpdates } = {}) {
  const mail = CONTACT_EMAIL
    ? `<p class="about-mail">Επικοινωνία: <a href="#" data-mail>${escapeXml(CONTACT_EMAIL)}</a></p>` : '';
  return modal({
    title: 'Σχετικά', width: 560, cls: 'about',
    body: `
      <div class="about-head">
        <img src="icon.svg" alt="" width="56" height="56">
        <div><div class="about-name">Papyros</div><div class="muted">Έκδοση ${escapeXml(APP_VERSION)}</div></div>
      </div>
      <p>Διάβασε, σχολίασε, υπόγραψε και επεξεργάσου τα PDF σου. Όλη η δουλειά γίνεται πάνω στον δικό σου υπολογιστή: τα έγγραφά σου δεν ανεβαίνουν πουθενά.</p>
      <p>© 2026 ${escapeXml(AUTHOR)}<br><span class="muted">Δωρεάν πρόγραμμα. Με επιφύλαξη παντός δικαιώματος.</span></p>
      ${mail}`,
    buttons: [
      { label: 'Άδεια χρήσης', left: true, value: () => { licenseDialog(); return undefined; } },
      ...(onCheckUpdates ? [{ label: 'Έλεγχος για ενημερώσεις', value: () => { onCheckUpdates(); return true; } }] : []),
      { label: 'Κλείσιμο', value: true, primary: true },
    ],
    onOpen: api => {
      api.el.querySelector('[data-mail]')?.addEventListener('click', e => { e.preventDefault(); Win.openUrl('mailto:' + CONTACT_EMAIL); });
    },
  });
}
