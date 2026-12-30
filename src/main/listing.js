import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { extOf, PACKAGE_EXTS } from '../shared/types.js';
import { parseQuery } from '../shared/query.js';

const HOME_LIBRARY = path.join(os.homedir(), 'Library');

/** Runs `fn` over `items` with a fixed number of workers, preserving order. */
export async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i], i); }
  }));
  return out;
}

const isHidden = (p, name) => name.startsWith('.') || name === 'Icon\r' || p === HOME_LIBRARY;

/** Describes one item, or returns null when it vanished in the meantime. */
export async function describe(p) {
  let st;
  try { st = await fs.lstat(p); } catch { return null; }
  const name = path.basename(p) || p;
  const ext = extOf(name);
  const link = st.isSymbolicLink();
  let broken = false;
  if (link) { try { st = await fs.stat(p); } catch { broken = true; } }
  const directory = st.isDirectory();
  const pkg = directory && PACKAGE_EXTS.has(ext);
  return {
    name, path: p, ext: directory && !pkg ? '' : ext, isDir: directory && !pkg, pkg, link, broken,
    size: directory ? null : st.size, mtime: st.mtimeMs, btime: st.birthtimeMs || st.ctimeMs, hidden: isHidden(p, name),
  };
}

/**
 * Writes a path the way the disk does. Other apps and the keyboard may write é or й as one character or as two,
 * and macOS finds the file either way, but in a list of files only the same spelling is the same file.
 */
export async function spelled(p) {
  let out = '/';
  for (const part of p.split('/').filter(Boolean)) {
    let name = part;
    if (/[^\x00-\x7f]/.test(part)) {
      const names = await fs.readdir(out).catch(() => []);
      if (!names.includes(part)) name = names.find((n) => n.normalize() === part.normalize()) ?? part;
    }
    out = path.join(out, name);
  }
  return out;
}

export async function listDir(dir, { hidden = false } = {}) {
  const names = await fs.readdir(dir);
  const wanted = hidden ? names.filter((n) => n !== '.DS_Store') : names.filter((n) => !isHidden(path.join(dir, n), n));
  const entries = await mapLimit(wanted, 48, (n) => describe(path.join(dir, n)));
  return entries.filter(Boolean);
}

/** Sub-folders only: used by the navigation tree and address bar menus. */
export async function listFolders(dir, opts) {
  return (await listDir(dir, opts)).filter((e) => e.isDir)
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
}

/**
 * Walks folders breadth-first and calls `onBatch` with matching entries.
 * Never follows links, never looks inside packages, skips unreadable folders.
 */
export async function walk(roots, { hidden, match, limit = Infinity, signal, onBatch }) {
  let queue = [...roots], found = 0, batch = [], last = Date.now(), skipped = 0;
  const flush = () => { if (batch.length) onBatch(batch); batch = []; last = Date.now(); };
  while (queue.length) {
    const level = queue.splice(0, 24);
    const lists = await Promise.all(level.map((d) => listDir(d, { hidden }).catch(() => { skipped++; return []; })));
    if (signal?.aborted) return { found, truncated: false, skipped, aborted: true };
    for (const entries of lists) for (const e of entries) {
      if (e.isDir && !e.link) queue.push(e.path);
      if (match(e)) {
        batch.push(e);
        if (++found >= limit) { flush(); return { found, truncated: true, skipped }; }
      }
    }
    if (batch.length > 400 || Date.now() - last > 150) flush();
  }
  flush();
  return { found, truncated: false, skipped };
}

export function search(root, text, opts) {
  return walk([root], { limit: 10000, ...opts, match: parseQuery(text) });
}

/** Adds up a set of files and folders. */
export async function measure(paths, { signal, onProgress } = {}) {
  const total = { size: 0, files: 0, folders: 0 };
  let last = Date.now();
  const visit = async (p) => {
    if (signal?.aborted) return;
    let st; try { st = await fs.lstat(p); } catch { return; }
    if (!st.isDirectory()) { total.size += st.size; total.files++; return; }
    total.folders++;
    let names; try { names = await fs.readdir(p); } catch { return; }
    await mapLimit(names, 16, (n) => visit(path.join(p, n)));
    if (onProgress && Date.now() - last > 200) { last = Date.now(); onProgress({ ...total }); }
  };
  for (const p of paths) await visit(p);
  return total;
}
