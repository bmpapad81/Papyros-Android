// Σημάνσεις σε όλες τις σελίδες: αρίθμηση, κεφαλίδα/υποσέλιδο, υδατογράφημα, Bates.
// Παράγουν «εικονικά» σχόλια κειμένου που σχεδιάζονται στην προβολή και στην αποθήκευση.
import { S, viewportOf, totalRot, measureText, TEXT } from './core.js';

const MARGIN = 22;

function fill(tpl, i, total) {
  return String(tpl || '')
    .replace(/\{n\}/g, i + 1 + (S.marks.pageNumbers?.start ? S.marks.pageNumbers.start - 1 : 0))
    .replace(/\{N\}/g, total)
    .replace(/\{date\}/g, new Date().toLocaleDateString('el-GR'))
    .replace(/\{file\}/g, (S.fileName || '').replace(/\.pdf$/i, ''));
}

// Τοποθετεί κείμενο σε θέση οθόνης (σε σημεία, κλίμακα 1) πάνω στη σελίδα
function textAt(page, str, pos, opt) {
  const vp = viewportOf(page, 1);
  const size = opt.size || 10;
  const w = measureText(str, size, !!opt.bold, opt.font || 'sans') + TEXT.pad * 2;
  const h = TEXT.pad * 2 + size * (TEXT.asc + TEXT.desc);
  const W = vp.width, H = vp.height;
  let lx, ly;
  const [v, hz] = pos; // v: t|b|m, h: l|c|r
  lx = hz === 'l' ? MARGIN : hz === 'r' ? W - MARGIN - w : (W - w) / 2;
  ly = v === 't' ? MARGIN * 0.8 : v === 'b' ? H - MARGIN * 0.8 - h : (H - h) / 2;
  const [x, y] = vp.convertToPdfPoint(lx, ly);
  return {
    id: 'mk' + Math.random().toString(36).slice(2), type: 'text', text: str, size, color: opt.color || '#333333',
    bold: !!opt.bold, font: opt.font || 'sans', italic: false, rot: totalRot(page), x, y, w, h,
    opacity: opt.opacity ?? 1, angle: opt.angle || 0, mark: true,
  };
}

// «Εφαρμογή σε»: all | odd | even | custom:1-3,5,8-
export function inRange(range, index, total) {
  if (!range || range === 'all') return true;
  const n = index + 1;
  if (range === 'odd') return n % 2 === 1;
  if (range === 'even') return n % 2 === 0;
  if (range.startsWith('custom:')) {
    const spec = range.slice(7).trim();
    if (!spec) return true;
    for (const part of spec.split(/[,;\s]+/)) {
      const m = part.match(/^(\d+)?\s*(-)?\s*(\d+)?$/);
      if (!m || (!m[1] && !m[3])) continue;
      const a = m[1] ? +m[1] : 1, b = m[2] ? (m[3] ? +m[3] : total) : a;
      if (n >= a && n <= b) return true;
    }
    return false;
  }
  return true;
}
export function marksFor(page, index, total) {
  const M0 = S.marks;
  const M = {};
  for (const k in M0) if (M0[k] && inRange(M0[k].range, index, total)) M[k] = M0[k];
  const out = [];
  if (M.background) {
    const vp = viewportOf(page, 1, 0);
    const [x0, y0, x1, y1] = page.crop ? [page.crop.x1, page.crop.y1, page.crop.x2, page.crop.y2] : vp.viewBox;
    out.push({ id: 'bg' + index, type: 'highlight', x: x0, y: y1, w: x1 - x0, h: y1 - y0, rot: 0, color: M.background.color, opacity: M.background.opacity ?? 1, mark: true, isBg: true });
  }
  if (M.watermark && M.watermark.text) {
    const o = M.watermark;
    out.push(textAt(page, o.text, ['m', 'c'], { size: o.size || 60, color: o.color || '#c62828', opacity: o.opacity ?? 0.18, angle: o.angle ?? 45, bold: true }));
  }
  if (M.header) {
    const o = M.header;
    const add = (key, pos) => { if (o[key]) out.push(textAt(page, fill(o[key], index, total), pos, o)); };
    add('tl', ['t', 'l']); add('tc', ['t', 'c']); add('tr', ['t', 'r']);
    add('bl', ['b', 'l']); add('bc', ['b', 'c']); add('br', ['b', 'r']);
  }
  if (M.pageNumbers) {
    const o = M.pageNumbers;
    if (!(o.skipFirst && index === 0)) {
      out.push(textAt(page, fill(o.format || '{n}', index, total), o.pos || ['b', 'c'], o));
    }
  }
  if (M.bates) {
    const o = M.bates;
    const num = String((o.start || 1) + index).padStart(o.digits || 6, '0');
    out.push(textAt(page, `${o.prefix || ''}${num}${o.suffix || ''}`, o.pos || ['b', 'r'], { ...o, bold: true }));
  }
  return out;
}

export function hasMarks() {
  const M = S.marks;
  return !!(M.watermark || M.header || M.pageNumbers || M.bates || M.background);
}
