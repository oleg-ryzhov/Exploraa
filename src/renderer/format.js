import { typeName } from '../shared/types.js';

const number = new Intl.NumberFormat(undefined, { maximumFractionDigits: 1 });
const whole = new Intl.NumberFormat();
const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'short', timeStyle: 'short' });
const longDate = new Intl.DateTimeFormat(undefined, { dateStyle: 'full', timeStyle: 'medium' });
const month = new Intl.DateTimeFormat(undefined, { month: 'long', year: 'numeric' });
export const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });

export function fmtSize(bytes) {
  if (bytes === null || bytes === undefined) return '';
  if (bytes < 1024) return `${bytes} B`;
  let n = bytes, i = -1;
  do { n /= 1024; i++; } while (n >= 1023.95 && i < 4);
  return `${number.format(n)} ${['KB', 'MB', 'GB', 'TB', 'PB'][i]}`;
}
export const fmtCount = (n, one = 'item') => `${whole.format(n)} ${one}${n === 1 ? '' : 's'}`;
export const fmtBytes = (n) => `${whole.format(n)} bytes`;
export const fmtDate = (ms) => (ms ? dateTime.format(ms) : '');
export const fmtLongDate = (ms) => (ms ? longDate.format(ms) : '');
export const fmtTime = (s) => (s < 60 ? `${Math.max(1, Math.round(s))} sec` : s < 3600 ? `${Math.round(s / 60)} min` : `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`);

/** Puts an entry in a group: [sort order, label]. */
export function groupOf(e, by, sizes) {
  if (by === 'name') {
    const c = e.name.normalize('NFD')[0].toUpperCase();
    return /\d/.test(c) ? [0, '0 – 9'] : /\p{L}/u.test(c) ? [c.codePointAt(0), c] : [-1, 'Other'];
  }
  if (by === 'type') return [e.isDir ? '' : typeName(e), typeName(e)];
  if (by === 'month') { const d = new Date(e.mtime); return [-(d.getFullYear() * 12 + d.getMonth()), month.format(d)]; }
  if (by === 'size') {
    const s = e.isDir ? sizes?.get(e.path) : e.size;
    if (s === undefined || s === null) return [-1, 'Folders'];
    const steps = [[1, 'Empty'], [16384, 'Tiny (under 16 KB)'], [2 ** 20, 'Small (16 KB – 1 MB)'], [2 ** 27, 'Medium (1 – 128 MB)'], [2 ** 30, 'Large (128 MB – 1 GB)'], [2 ** 32, 'Huge (1 – 4 GB)'], [Infinity, 'Gigantic (over 4 GB)']];
    const i = steps.findIndex(([max]) => s < max);
    return [i, steps[i][1]];
  }
  if (by === 'mtime') {
    const now = new Date(), d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const DAY = 86400000, today = d.getTime(), weekday = (d.getDay() + 6) % 7;
    const marks = [
      [today + DAY, 'In the future'], [today, 'Today'], [today - DAY, 'Yesterday'], [today - weekday * DAY, 'Earlier this week'], [today - (weekday + 7) * DAY, 'Last week'],
      [new Date(d.getFullYear(), d.getMonth(), 1).getTime(), 'Earlier this month'], [new Date(d.getFullYear(), d.getMonth() - 1, 1).getTime(), 'Last month'],
      [new Date(d.getFullYear(), 0, 1).getTime(), 'Earlier this year'], [-Infinity, 'A long time ago'],
    ];
    const i = marks.findIndex(([from]) => e.mtime >= from);
    return [i, marks[i][1]];
  }
  return [0, ''];
}
