// Moves items to the Trash and remembers where they came from, so they can be put back.
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { lstatOrNull } from './names.js';
import { describe, mapLimit } from './listing.js';

export function trashDirFor(p, platform = process.platform) {
  if (platform !== 'darwin') return path.join(process.env.XDG_DATA_HOME || path.join(os.homedir(), '.local/share'), 'Trash/files');
  const m = /^\/Volumes\/([^/]+)\//.exec(p);
  return m ? `/Volumes/${m[1]}/.Trashes/${process.getuid()}` : path.join(os.homedir(), '.Trash');
}

export class Trash {
  constructor({ trashItem, indexFile }) { this.trashItem = trashItem; this.indexFile = indexFile; this.records = null; }

  async load() {
    if (!this.records) {
      try { this.records = JSON.parse(await fs.readFile(this.indexFile, 'utf8')); } catch { this.records = []; }
    }
    return this.records;
  }
  /** One write at a time, and through a second file, so a crash can't damage the list. */
  save() {
    this.saving = (this.saving || Promise.resolve()).then(async () => {
      this.records = (await this.load()).slice(-5000);
      await fs.mkdir(path.dirname(this.indexFile), { recursive: true });
      await fs.writeFile(`${this.indexFile}.tmp`, JSON.stringify(this.records));
      await fs.rename(`${this.indexFile}.tmp`, this.indexFile);
    }).catch((e) => console.error('Could not save the Trash list:', e.message));
    return this.saving;
  }

  /** Finds a freshly trashed item by its inode, because the system may rename it. */
  async locate(original, before) {
    const dir = trashDirFor(original);
    const same = (st) => st && st.ino === before.ino && st.dev === before.dev;
    try {
      const guess = path.join(dir, path.basename(original));
      if (same(await lstatOrNull(guess))) return guess;
      const names = await fs.readdir(dir);
      const hits = await mapLimit(names, 32, async (n) => (same(await lstatOrNull(path.join(dir, n)).catch(() => null)) ? path.join(dir, n) : null));
      return hits.find(Boolean) || null;
    } catch { return null; }  // no Full Disk Access
  }

  /** `save: false` is for many files in a row: call save() once at the end. */
  async put(p, { save = true } = {}) {
    await this.load();
    const before = await fs.lstat(p);
    await this.trashItem(p);
    const record = { original: p, trashed: await this.locate(p, before), ino: before.ino, at: Date.now() };
    if (record.trashed) {
      this.records = this.records.filter((r) => r.trashed !== record.trashed);
      this.records.push(record);
    }
    if (save) await this.save();
    return record;
  }

  async recordFor(trashed) {
    const st = await lstatOrNull(trashed);
    return (await this.load()).find((r) => r.trashed === trashed && (!st || r.ino === st.ino)) || null;
  }
  async forget(trashed) { await this.load(); this.records = this.records.filter((r) => !trashed.includes(r.trashed)); await this.save(); }

  async dirs() {
    const out = [trashDirFor(os.homedir())];
    if (process.platform === 'darwin') {
      const vols = await fs.readdir('/Volumes').catch(() => []);
      for (const v of vols) {
        const root = `/Volumes/${v}`;
        if ((await lstatOrNull(root).catch(() => null))?.isDirectory()) out.push(trashDirFor(`${root}/x`));
      }
    }
    return out;
  }

  /** macOS hides the Trash from apps without Full Disk Access; then bringing back a deleted file may fail. */
  async denied() {
    try { await fs.readdir(trashDirFor(os.homedir())); return false; } catch (e) { return e.code === 'EPERM' || e.code === 'EACCES'; }
  }

  async list() {
    await this.load();
    const entries = [];
    let denied = false;
    for (const dir of await this.dirs()) {
      let names;
      try { names = await fs.readdir(dir); } catch (e) {
        if ((e.code === 'EPERM' || e.code === 'EACCES') && dir === trashDirFor(os.homedir())) denied = true;
        continue;
      }
      for (const n of names) {
        if (n === '.DS_Store') continue;
        const e = await describe(path.join(dir, n));
        if (!e) continue;
        const r = this.records.find((x) => x.trashed === e.path);
        entries.push({ ...e, hidden: false, origin: r?.original ?? null, deleted: r?.at ?? null });
      }
    }
    return { entries, denied };
  }
}
