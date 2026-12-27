// Colour icons for folders, drives and file types, drawn as SVG data URLs.
import ICONS from './ui-icons.js';
import { kindOf } from '../shared/types.js';

const cache = new Map();
const uri = (body) => `data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${body}</svg>`)}`;
const memo = (key, make) => { if (!cache.has(key)) cache.set(key, uri(make())); return cache.get(key); };
const glyph = (name, x, y, size, fill) => `<path transform="translate(${x} ${y}) scale(${size / 20})" fill="${fill}" d="${ICONS[name]}"/>`;
const grad = (id, a, b) => `<linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`;

const FOLDERS = {
  plain: ['#ffd868', '#f7b52c', '#e09a1b'], desktop: ['#4fc3e8', '#1f8fc4', '#176f9b', 'desktop'], downloads: ['#4cc98a', '#1d9b61', '#157a4b', 'arrow_download'],
  documents: ['#7fa8c9', '#4f7ea3', '#3b6484', 'document_text'], pictures: ['#58b3f3', '#1f7fd1', '#1764a8', 'image'], music: ['#ff9f7a', '#e8613c', '#bd4726', 'music_note_2'],
  videos: ['#b58bea', '#7f4fc9', '#623aa1', 'video'], applications: ['#a5b0bd', '#6f7d8c', '#55616e', 'apps'], home: ['#ffd868', '#f7b52c', '#e09a1b', 'home'],
  icloud: ['#ffd868', '#f7b52c', '#e09a1b', 'cloud'],
};
export function folderIcon(id = 'plain') {
  const [a, b, back, mark] = FOLDERS[id] || FOLDERS.plain;
  return memo(`folder:${id}`, () => `<defs>${grad('g', a, b)}</defs>
    <path fill="${back}" d="M4 12a4 4 0 0 1 4-4h9.2a4 4 0 0 1 2.9 1.2L23 12h17a4 4 0 0 1 4 4v8H4z"/>
    <path fill="url(#g)" d="M4 19a3 3 0 0 1 3-3h11.6a4 4 0 0 0 2.6-1l1.2-1a4 4 0 0 1 2.6-1H41a3 3 0 0 1 3 3v21a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/>
    ${mark ? glyph(mark, 15, 18, 18, '#fff') : ''}`);
}

const LOOK = {
  image: ['#2b88d8', 'image'], video: ['#8455c9', 'video'], audio: ['#e8613c', 'music_note_2'], pdf: ['#d13438', null], document: ['#2b579a', 'document_text'],
  sheet: ['#1d8348', 'table_simple'], slides: ['#c8472b', 'layout_row_two'], archive: ['#c98a10', 'folder_zip'], diskimage: ['#6f7d8c', 'hard_drive'], code: ['#0f7f8c', null],
  text: ['#6b7785', 'document_text'], font: ['#5b5fc7', null], app: ['#5b6b7c', 'app_generic'], file: ['#8a95a1', null],
};
export function typeIcon(kind, ext = '', small = false) {
  const [colour, mark] = LOOK[kind] || LOOK.file;
  if (kind === 'archive') return folderZip();
  if (kind === 'app') return memo('app', () => `<defs>${grad('g', '#7f91a4', '#4c5c6d')}</defs><rect x="5" y="5" width="38" height="38" rx="9" fill="url(#g)"/>${glyph('app_generic', 13, 13, 22, '#fff')}`);
  const label = ext.length <= 4 ? ext.toUpperCase() : '';
  return memo(`file:${kind}:${small ? 'small' : label}`, () => {
    const page = '<path fill="#fff" stroke="#b9c0c8" stroke-width="1.5" d="M12 4.75h16.6L38.25 14.4V40a3.25 3.25 0 0 1-3.25 3.25H13A3.25 3.25 0 0 1 9.75 40V8A3.25 3.25 0 0 1 13 4.75z"/><path fill="#dfe3e8" d="M28.5 5v7a3 3 0 0 0 3 3h6.5z"/>';
    if (small) return `${page}<rect x="14" y="21" width="20" height="16" rx="3" fill="${colour}"/>`;
    return page + (mark ? glyph(mark, 15, label ? 13.5 : 17, label ? 15 : 18, colour) : '')
      + (label ? `<rect x="6" y="29" width="${10 + label.length * 5.6}" height="11.5" rx="2.5" fill="${colour}"/><text x="${6 + (10 + label.length * 5.6) / 2}" y="37.8" font-family="-apple-system,Inter,sans-serif" font-size="8.4" font-weight="700" fill="#fff" text-anchor="middle">${label.replace(/[&<>]/g, '')}</text>` : '');
  });
}
const folderZip = () => memo('zip', () => `<defs>${grad('g', '#ffd868', '#f7b52c')}</defs><path fill="#e09a1b" d="M4 12a4 4 0 0 1 4-4h9.2a4 4 0 0 1 2.9 1.2L23 12h17a4 4 0 0 1 4 4v8H4z"/>
  <path fill="url(#g)" d="M4 19a3 3 0 0 1 3-3h11.6a4 4 0 0 0 2.6-1l1.2-1a4 4 0 0 1 2.6-1H41a3 3 0 0 1 3 3v21a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4z"/>
  <g fill="#7a5510"><path d="M30 13h3v3h-3zM33 16h3v3h-3zM30 19h3v3h-3zM33 22h3v3h-3z"/><rect x="29.5" y="26" width="7" height="9" rx="1.5"/></g>`);

export const driveIcon = (root) => memo(`drive:${root}`, () => `<defs>${grad('g', '#e8ecf0', '#aab4be')}</defs><path fill="#8d99a5" d="M10 13h28l6 14H4z"/><rect x="4" y="25" width="40" height="13" rx="3" fill="url(#g)"/><rect x="8" y="30" width="16" height="3" rx="1.5" fill="${root ? '#1f8fc4' : '#7a8794'}"/><circle cx="38" cy="31.5" r="2" fill="#2fb36b"/>`);
export const trashIcon = () => memo('trash', () => `<defs>${grad('g', '#dfe7ee', '#a9b8c6')}</defs><path fill="url(#g)" d="M10 14h28l-3 27a4 4 0 0 1-4 3.500H17a4 4 0 0 1-4-3.500z"/><rect x="7" y="9" width="34" height="5" rx="2.500" fill="#8495a5"/><rect x="18" y="5" width="12" height="5" rx="2" fill="#8495a5"/><path stroke="#7f8f9e" stroke-width="2" stroke-linecap="round" d="M19 20l1 18M24 20v18M29 20l-1 18"/>`);
export const galleryIcon = () => memo('gallery', () => `<defs>${grad('g', '#62c4f5', '#2274d0')}</defs><rect x="11" y="5" width="32" height="28" rx="5" fill="#9cc9ee"/><rect x="5" y="12" width="34" height="30" rx="5" fill="url(#g)"/><circle cx="29" cy="21" r="3.500" fill="#fff"/><path fill="#fff" d="M9 38l10-12 7 8 4-4 6 8z"/>`);
export const homeIcon = () => memo('home', () => `<defs>${grad('g', '#ffb25e', '#ec6a2c')}</defs><path fill="url(#g)" d="M22 6.500a3 3 0 0 1 4 0l15 13.300a3 3 0 0 1 1 2.200V39a4 4 0 0 1-4 4H10a4 4 0 0 1-4-4V22a3 3 0 0 1 1-2.200z"/><path fill="#fff" d="M19 43V31a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v12z"/>`);
export const macIcon = () => memo('mac', () => `<defs>${grad('g', '#5fc3f0', '#1f7fd1')}</defs><rect x="4" y="8" width="40" height="26" rx="3.500" fill="#5d6873"/><rect x="7" y="11" width="34" height="20" rx="1.500" fill="url(#g)"/><path fill="#8d99a5" d="M20 34h8l1 5H19z"/><rect x="13" y="38" width="22" height="3.500" rx="1.700" fill="#aab4be"/>`);

/** `known` maps folder paths to ids such as "downloads". */
export function iconFor(entry, size, known = {}) {
  if (entry.isDir) return folderIcon(known[entry.path] || 'plain');
  return typeIcon(kindOf(entry), entry.ext, size <= 20);
}
