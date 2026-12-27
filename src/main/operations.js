// Copy, move and delete with progress, pause, cancel, conflict handling and
// enough bookkeeping for undo. Has no Electron dependency so it can be tested alone.
import fs from 'node:fs/promises';
import { constants } from 'node:fs';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import path from 'node:path';
import { splitName } from '../shared/types.js';
import { copyName, freeName, isInside, lstatOrNull } from './names.js';
import { measure } from './listing.js';

export class Cancelled extends Error { constructor() { super('Cancelled'); this.code = 'CANCELLED'; } }

const BIG_FILE = 32 * 1024 * 1024;
const MESSAGES = {
  EACCES: 'You don’t have permission to do this.', EPERM: 'macOS blocked this. The item may be locked or protected.',
  ENOSPC: 'There isn’t enough free space on the disk.', ENOENT: 'The item is no longer there.', EROFS: 'The disk is read-only.',
  EBUSY: 'The item is in use.', EEXIST: 'An item with that name already exists.', ENAMETOOLONG: 'The name is too long for this disk.',
  ENOTEMPTY: 'The folder isn’t empty.', EFBIG: 'The file is too large for the destination disk.', EINVAL: 'The destination disk doesn’t support this name or file.',
};
export const explain = (e) => MESSAGES[e?.code] || e?.message || String(e);

export class Job {
  /**
   * @param {'copy'|'move'|'delete'} kind
   * @param {(q: object) => Promise<object>} ask  asks the person about conflicts and errors
   * @param {(p: object) => void} report          receives progress
   * @param {(path: string) => Promise<object>} discard  puts a file that is being replaced in the Trash
   */
  constructor(kind, { ask, report = () => {}, discard = null }) {
    Object.assign(this, { kind, ask, report, discard });
    this.total = { size: 0, files: 0 };
    this.bytes = 0; this.files = 0; this.current = '';
    this.done = [];            // [{from, to}] newly created items, for undo
    this.displaced = [];       // Trash records of files that were replaced
    this.skipped = 0;
    this.remembered = {};      // "do this for all" answers
    this.abort = new AbortController();
    this.resume = null; this.paused = null;
    this.lastReport = 0;
  }

  cancel() {
    if (this.abort.signal.aborted) return;
    this.abort.abort();
    this.unpause();
  }
  pause() { if (!this.paused) this.paused = new Promise((r) => { this.resume = r; }); this.tick(true); }
  unpause() { this.resume?.(); this.paused = this.resume = null; this.tick(true); }

  async checkpoint() {
    if (this.paused) await this.paused;
    if (this.abort.signal.aborted) throw new Cancelled();
  }

  tick(force) {
    if (!force && Date.now() - this.lastReport < 120) return;
    this.lastReport = Date.now();
    this.report({ bytes: this.bytes, files: this.files, total: this.total, current: this.current, paused: !!this.paused });
  }

  async question(type, detail, scope = type) {
    if (this.remembered[scope]) return this.remembered[scope];
    const answer = await this.ask({ type, ...detail });
    if (!answer || answer.action === 'cancel') { this.cancel(); throw new Cancelled(); }
    if (answer.all) this.remembered[scope] = answer.action;
    return answer.action;
  }

  /** Runs one step; on failure offers retry / skip / cancel. Returns undefined when skipped. */
  async attempt(item, fn) {
    for (;;) {
      await this.checkpoint();
      try { return await fn(); } catch (e) {
        if (e.code === 'CANCELLED') throw e;
        const action = await this.question('error', { path: item, message: explain(e) });
        if (action !== 'retry') { this.skipped++; return undefined; }
      }
    }
  }

  async transfer(pairs) {
    if (this.kind === 'copy' || await this.crossesDisks(pairs)) {
      this.total = await measure(pairs.map((p) => p.from), { signal: this.abort.signal });
    } else this.total = { size: 0, files: pairs.length };
    this.tick(true);
    for (const { from, to } of pairs) await this.attempt(from, () => this.place(from, to));
    this.tick(true);
    return this;
  }

  async crossesDisks(pairs) {
    for (const { from, to } of pairs) {
      const [a, b] = await Promise.all([lstatOrNull(from), lstatOrNull(path.dirname(to))]);
      if (a && b && a.dev !== b.dev) return true;
    }
    return false;
  }

  async place(from, to) {
    await this.checkpoint();
    this.current = from;
    const src = await fs.lstat(from);
    const isDir = src.isDirectory();
    if (isDir && from !== to && isInside(to, from)) {
      throw new Error('The destination folder is inside the folder you’re trying to ' + this.kind + '.');
    }
    const dst = await lstatOrNull(to);
    let replace = false;
    if (dst) {
      if (dst.ino === src.ino && dst.dev === src.dev) {
        // Same item. Moving onto itself is a no-op; copying makes "name - Copy".
        if (this.kind === 'move') { this.files++; return; }
        to = path.join(path.dirname(to), await copyName(path.dirname(to), path.basename(to), isDir));
      } else if (isDir && dst.isDirectory()) {
        return this.merge(from, to);
      } else {
        const canReplace = !isDir && !dst.isDirectory();
        const answer = await this.question('conflict', {
          from, to, canReplace,
          source: { size: src.size, mtime: src.mtimeMs, isDir }, target: { size: dst.size, mtime: dst.mtimeMs, isDir: dst.isDirectory() },
        }, canReplace ? 'conflict' : 'mismatch');
        if (answer === 'skip') { this.skipped++; this.account(src); return; }
        if (answer === 'keep') to = path.join(path.dirname(to), await freeName(path.dirname(to), path.basename(to), isDir));
        else if (answer === 'replace' && canReplace) replace = true;
        else throw new Cancelled();
      }
    }
    if (this.kind === 'move') {
      try {
        if (src.dev !== (await fs.stat(path.dirname(to))).dev) throw Object.assign(new Error('EXDEV'), { code: 'EXDEV' });
        const undoable = await this.clear(to, replace);
        await fs.rename(from, to);
        if (!isDir) this.bytes += src.size;
        this.files++; this.tick();
        if (undoable) this.done.push({ from, to });
        return;
      } catch (e) { if (e.code !== 'EXDEV') throw e; }
    }
    if (isDir) { await this.copyTree(from, to, src); this.done.push({ from, to }); }
    else if (await this.copyFile(from, to, src, replace)) this.done.push({ from, to });
  }

  /**
   * Puts the file that is about to be replaced in the Trash. Returns false when that
   * isn't possible (some network disks have no Trash): it's then overwritten, without undo.
   */
  async clear(to, replace) {
    if (!replace) return true;
    if (!this.discard) return false;
    try { this.displaced.push(await this.discard(to)); return true; } catch { return false; }
  }
  account(st) { if (!st.isDirectory()) { this.bytes += st.size; this.files++; this.tick(); } }

  /** Both sides are folders: combine them, asking only about files that clash. */
  async merge(from, to) {
    const skippedBefore = this.skipped;
    for (const name of await fs.readdir(from)) {
      const child = path.join(from, name);
      await this.attempt(child, () => this.place(child, path.join(to, name)));
    }
    if (this.kind === 'move' && this.skipped === skippedBefore) await fs.rmdir(from).catch(() => {});
  }

  /** Copies a folder to a place where nothing exists yet; removes the original when moving. */
  async copyTree(from, to, st) {
    await fs.mkdir(to);
    const skippedBefore = this.skipped;
    try {
      for (const name of await fs.readdir(from)) {
        const [a, b] = [path.join(from, name), path.join(to, name)];
        await this.attempt(a, async () => {
          this.current = a;
          const child = await fs.lstat(a);
          return child.isDirectory() ? this.copyTree(a, b, child) : this.copyFile(a, b, child);
        });
      }
    } catch (e) {
      // For a cancelled copy, don't leave a half-finished folder that looks complete.
      // For a move, files already copied were removed from the source, so they must stay.
      if (e.code === 'CANCELLED' && this.kind === 'copy') await fs.rm(to, { recursive: true, force: true });
      throw e;
    }
    await fs.chmod(to, st.mode).catch(() => {});
    await fs.utimes(to, st.atime, st.mtime).catch(() => {});
    if (this.kind === 'move' && this.skipped === skippedBefore) await fs.rmdir(from);
  }

  /** Writes next to the target first, so an interrupted copy never damages an existing file. */
  async copyFile(from, to, st, replace = false) {
    let undoable;
    const temp = path.join(path.dirname(to), `.exploraa-${randomBytes(6).toString('hex')}.part`);
    const base = this.bytes;
    try {
      if (st.isSymbolicLink()) await fs.symlink(await fs.readlink(from), temp);
      else if (!st.isFile()) throw new Error('This kind of item (a device or socket) can’t be copied.');
      else if (st.size >= BIG_FILE) await this.copyBig(from, temp, base);
      else await fs.copyFile(from, temp, constants.COPYFILE_FICLONE);
      if (!st.isSymbolicLink()) await fs.utimes(temp, st.atime, st.mtime).catch(() => {});
      undoable = await this.clear(to, replace);
      await fs.rename(temp, to);
    } catch (e) {
      this.bytes = base;
      await fs.rm(temp, { force: true }).catch(() => {});
      throw e;
    }
    this.bytes = base + (st.isSymbolicLink() ? 0 : st.size);
    this.files++; this.tick();
    if (this.kind === 'move') await fs.unlink(from);
    return undoable;
  }

  /** `cp` keeps extended attributes, can be interrupted, and grows a file we can measure. */
  copyBig(from, temp, base) {
    return new Promise((resolve, reject) => {
      const cp = spawn('/bin/cp', [process.platform === 'darwin' ? '-cp' : '-p', from, temp], { stdio: ['ignore', 'ignore', 'pipe'] });
      let err = '', stopped = false;
      cp.stderr.on('data', (d) => { err += d; });
      const timer = setInterval(async () => {
        const st = await fs.stat(temp).catch(() => null);
        if (st) this.bytes = base + st.size;
        if (this.paused && !stopped) { cp.kill('SIGSTOP'); stopped = true; }
        else if (!this.paused && stopped) { cp.kill('SIGCONT'); stopped = false; }
        this.tick();
      }, 150);
      const onAbort = () => cp.kill('SIGKILL');
      this.abort.signal.addEventListener('abort', onAbort);
      const finish = (fn) => { clearInterval(timer); this.abort.signal.removeEventListener('abort', onAbort); fn(); };
      cp.on('error', (e) => finish(() => reject(e)));
      cp.on('close', (code) => finish(() => {
        if (this.abort.signal.aborted) reject(new Cancelled());
        else if (code === 0) resolve();
        else reject(Object.assign(new Error(err.trim() || 'The copy failed.'), /No space left/i.test(err) ? { code: 'ENOSPC' } : {}));
      }));
    });
  }

  async remove(paths) {
    this.total = { size: 0, files: paths.length };
    this.tick(true);
    for (const p of paths) {
      await this.attempt(p, async () => {
        this.current = p; this.tick();
        await fs.rm(p, { recursive: true });
        this.files++; this.done.push({ from: p });
      });
    }
    this.tick(true);
    return this;
  }
}

/** Renames without ever overwriting; allows changes of upper/lower case only. */
export async function renameItem(from, newName) {
  const to = path.join(path.dirname(from), newName);
  if (to === from) return to;
  const [src, dst] = [await fs.lstat(from), await lstatOrNull(to)];
  if (dst && !(dst.ino === src.ino && dst.dev === src.dev && path.basename(from).toLowerCase() === newName.toLowerCase())) {
    throw Object.assign(new Error('EEXIST'), { code: 'EEXIST' });
  }
  await fs.rename(from, to);
  return to;
}

/**
 * Renames several items at once. Goes through temporary names, so swaps and
 * shifts (1→2, 2→3) work, and rolls everything back if any step fails.
 */
export async function renameMany(pairs) {
  const sources = new Set(pairs.map((p) => p.from));
  const seen = new Set();
  for (const { from, to } of pairs) {
    const key = to.toLowerCase();
    if (seen.has(key)) throw new Error(`Two items would both be named “${path.basename(to)}”.`);
    seen.add(key);
    if (from !== to && !sources.has(to)) {
      const [a, b] = [await fs.lstat(from), await lstatOrNull(to)];
      if (b && b.ino !== a.ino) throw new Error(`“${path.basename(to)}” already exists.`);
    }
  }
  const work = pairs.filter((p) => p.from !== p.to)
    .map((p) => ({ ...p, temp: path.join(path.dirname(p.from), `.exploraa-${randomBytes(6).toString('hex')}.ren`) }));
  const undo = [];
  try {
    for (const w of work) { await fs.rename(w.from, w.temp); undo.push([w.temp, w.from]); }
    for (const w of work) { await fs.rename(w.temp, w.to); undo.push([w.to, w.temp]); }
  } catch (e) {
    for (const [a, b] of undo.reverse()) await fs.rename(a, b).catch(() => {});
    throw e;
  }
  return work.map(({ from, to }) => ({ from, to }));
}

export { splitName };
