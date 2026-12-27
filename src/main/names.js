import fs from 'node:fs/promises';
import path from 'node:path';
import { splitName } from '../shared/types.js';

export async function lstatOrNull(p) {
  try { return await fs.lstat(p); } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null;
    throw e;
  }
}

/** Returns a message explaining why a name can't be used, or null when it can. */
export function nameProblem(name) {
  if (!name || !name.trim()) return 'Type a file name.';
  if (name === '.' || name === '..') return `“${name}” is reserved by the system.`;
  if (/[/:\0]/.test(name)) return 'A file name can’t contain “/” or “:”.';
  if (Buffer.byteLength(name) > 255) return 'That name is too long.';
  return null;
}

/** "New folder", "New folder (2)", "New folder (3)"… */
export async function freeName(dir, name, isDir = false) {
  const [stem, ext] = splitName(name, isDir);
  let candidate = name;
  for (let n = 2; await lstatOrNull(path.join(dir, candidate)); n++) candidate = `${stem} (${n})${ext}`;
  return candidate;
}

/** "report - Copy.txt", "report - Copy (2).txt"… */
export async function copyName(dir, name, isDir = false) {
  const [stem, ext] = splitName(name, isDir);
  return freeName(dir, `${stem} - Copy${ext}`, isDir);
}

export function isInside(child, parent) {
  const rel = path.relative(parent, child);
  return rel === '' || (!rel.startsWith(`..${path.sep}`) && rel !== '..' && !path.isAbsolute(rel));
}
