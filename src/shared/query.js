// Search box syntax: plain words, "quoted phrases", *.wild?cards and
// ext: kind: size: date: filters. Every part has to match.
import { kindOf } from './types.js';

export const fold = (s) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

const UNITS = { '': 1, b: 1, kb: 1024, mb: 1024 ** 2, gb: 1024 ** 3, tb: 1024 ** 4 };
const KIND_ALIASES = {
  images: 'image', picture: 'image', pictures: 'image', photo: 'image', photos: 'image', videos: 'video', movie: 'video',
  movies: 'video', music: 'audio', doc: 'document', documents: 'document', folders: 'folder', dir: 'folder', zip: 'archive', program: 'app',
};

function wildcard(pattern) {
  const body = [...pattern].map((c) => (c === '*' ? '.*' : c === '?' ? '.' : c.replace(/[\\^$+()[\]{}|.]/g, '\\$&'))).join('');
  const re = new RegExp(`^${body}$`, 's');
  return (e) => re.test(fold(e.name));
}

function sizeTest(value) {
  const m = /^(>=|<=|>|<|=)?(\d+(?:\.\d+)?)(b|kb|mb|gb|tb)?$/i.exec(value);
  if (!m) return null;
  const n = Number(m[2]) * UNITS[(m[3] || '').toLowerCase()];
  const op = m[1] || '>=';
  const cmp = { '>': (s) => s > n, '<': (s) => s < n, '>=': (s) => s >= n, '<=': (s) => s <= n, '=': (s) => s === n }[op];
  return (e) => !e.isDir && cmp(e.size);
}

function dateTest(value, now) {
  const day = new Date(now); day.setHours(0, 0, 0, 0);
  const start = day.getTime();
  const DAY = 86400000;
  const named = {
    today: [start, Infinity], yesterday: [start - DAY, start], week: [start - 7 * DAY, Infinity],
    month: [start - 30 * DAY, Infinity], year: [start - 365 * DAY, Infinity],
  }[value.toLowerCase()];
  if (named) return (e) => e.mtime >= named[0] && e.mtime < named[1];
  const m = /^(>=|<=|>|<|=)?(\d{4})(?:-(\d{1,2}))?(?:-(\d{1,2}))?$/.exec(value);
  if (!m) return null;
  const [y, mo, d] = [Number(m[2]), m[3] ? Number(m[3]) - 1 : 0, m[4] ? Number(m[4]) : 1];
  const from = new Date(y, mo, d).getTime();
  const to = (m[4] ? new Date(y, mo, d + 1) : m[3] ? new Date(y, mo + 1, 1) : new Date(y + 1, 0, 1)).getTime();
  return {
    '>': (e) => e.mtime >= to, '>=': (e) => e.mtime >= from, '<': (e) => e.mtime < from, '<=': (e) => e.mtime < to,
    '=': (e) => e.mtime >= from && e.mtime < to,
  }[m[1] || '='];
}

/** Turns the text of the search box into a predicate over entries. */
export function parseQuery(text, now = Date.now()) {
  const tests = [];
  for (const m of text.matchAll(/(?:(\w+):)?(?:"([^"]*)"?|(\S+))/g)) {
    const quoted = m[2] !== undefined;
    const value = quoted ? m[2] : m[3];
    if (!value) continue;
    let test = null;
    switch (m[1]?.toLowerCase()) {
      case 'ext': case 'type': {
        const exts = value.toLowerCase().split(',').map((s) => s.replace(/^\*?\./, ''));
        test = (e) => !e.isDir && exts.includes(e.ext);
        break;
      }
      case 'kind': {
        const kind = KIND_ALIASES[value.toLowerCase()] || value.toLowerCase();
        test = (e) => kindOf(e) === kind || (kind === 'document' && ['pdf', 'sheet', 'slides', 'text'].includes(kindOf(e)));
        break;
      }
      case 'size': test = sizeTest(value); break;
      case 'date': case 'modified': test = dateTest(value, now); break;
    }
    if (!test) {
      const word = fold(m[1] ? m[0].replaceAll('"', '') : value);
      test = !quoted && /[*?]/.test(word) ? wildcard(word) : (e) => fold(e.name).includes(word);
    }
    tests.push(test);
  }
  return tests.length ? (e) => tests.every((t) => t(e)) : () => false;
}
