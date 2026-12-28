import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Job, renameItem, renameMany } from '../../src/main/operations.js';
import { History } from '../../src/main/history.js';
import { Trash } from '../../src/main/trash.js';
import { nameProblem } from '../../src/main/names.js';

async function sandbox(t, tree) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'exploraa-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  for (const [p, body] of Object.entries(tree)) {
    const full = path.join(root, p);
    if (body === null) await fs.mkdir(full, { recursive: true });
    else { await fs.mkdir(path.dirname(full), { recursive: true }); await fs.writeFile(full, body); }
  }
  return { p: (...s) => path.join(root, ...s), read: (s) => fs.readFile(path.join(root, s), 'utf8'), ls: async (s = '') => (await fs.readdir(path.join(root, s))).sort() };
}
const answers = (...list) => { const asked = []; const ask = async (q) => { asked.push(q); return list.length > 1 ? list.shift() : list[0]; }; return { ask, asked }; };
const never = async (q) => { throw new Error(`unexpected question ${JSON.stringify(q)}`); };

test('copies a tree with links and dates', async (t) => {
  const s = await sandbox(t, { 'src/a.txt': 'A', 'src/sub/b.txt': 'B', out: null });
  await fs.symlink('a.txt', s.p('src/link'));
  await fs.utimes(s.p('src/a.txt'), 1e6, 1e6);
  const job = await new Job('copy', { ask: never }).transfer([{ from: s.p('src'), to: s.p('out/src') }]);
  assert.equal(await s.read('out/src/sub/b.txt'), 'B');
  assert.equal(await fs.readlink(s.p('out/src/link')), 'a.txt');
  assert.equal((await fs.stat(s.p('out/src/a.txt'))).mtimeMs, 1e9);
  assert.equal(job.bytes, job.total.size - (await fs.lstat(s.p('src/link'))).size);
  assert.deepEqual(await s.ls('src'), ['a.txt', 'link', 'sub']);
});

test('copying in place adds “ - Copy”', async (t) => {
  const s = await sandbox(t, { 'a.tar.gz': 'A', 'dir.v1/x': '1' });
  for (let i = 0; i < 2; i++) await new Job('copy', { ask: never }).transfer([{ from: s.p('a.tar.gz'), to: s.p('a.tar.gz') }, { from: s.p('dir.v1'), to: s.p('dir.v1') }]);
  assert.deepEqual(await s.ls(), ['a - Copy (2).tar.gz', 'a - Copy.tar.gz', 'a.tar.gz', 'dir.v1', 'dir.v1 - Copy', 'dir.v1 - Copy (2)']);
});

test('moving onto itself does nothing', async (t) => {
  const s = await sandbox(t, { 'a.txt': 'A' });
  await new Job('move', { ask: never }).transfer([{ from: s.p('a.txt'), to: s.p('a.txt') }]);
  assert.equal(await s.read('a.txt'), 'A');
});

test('folders merge and never lose files on either side', async (t) => {
  const s = await sandbox(t, { 'src/d/same.txt': 'new', 'src/d/onlysrc.txt': '1', 'dst/d/same.txt': 'old', 'dst/d/onlydst.txt': '2' });
  const q = answers({ action: 'keep' });
  await new Job('move', q).transfer([{ from: s.p('src/d'), to: s.p('dst/d') }]);
  assert.deepEqual(await s.ls('dst/d'), ['onlydst.txt', 'onlysrc.txt', 'same (2).txt', 'same.txt']);
  assert.equal(await s.read('dst/d/same.txt'), 'old');
  assert.equal(existsSync(s.p('src/d')), false);
  assert.equal(q.asked.length, 1);
});

test('skipping during a move leaves the original', async (t) => {
  const s = await sandbox(t, { 'src/d/same.txt': 'new', 'src/d/b.txt': 'b', 'dst/d/same.txt': 'old' });
  await new Job('move', answers({ action: 'skip' })).transfer([{ from: s.p('src/d'), to: s.p('dst/d') }]);
  assert.equal(await s.read('src/d/same.txt'), 'new');
  assert.equal(await s.read('dst/d/same.txt'), 'old');
  assert.deepEqual(await s.ls('dst/d'), ['b.txt', 'same.txt']);
});

test('replace works and “for all” asks once', async (t) => {
  const s = await sandbox(t, { 'src/a': 'A2', 'src/b': 'B2', 'dst/a': 'A', 'dst/b': 'B' });
  const q = answers({ action: 'replace', all: true });
  const job = await new Job('copy', q).transfer(['a', 'b'].map((n) => ({ from: s.p('src', n), to: s.p('dst', n) })));
  assert.equal(await s.read('dst/a') + await s.read('dst/b'), 'A2B2');
  assert.equal(q.asked.length, 1);
  assert.deepEqual([job.displaced.length, job.done.length], [0, 0]);
});

test('a replaced file is set aside first, for copies and moves', async (t) => {
  for (const kind of ['copy', 'move']) {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'exploraa-')); t.after(() => fs.rm(dir, { recursive: true }));
    const [from, to, bin] = ['a', 'b', 'bin'].map((n) => path.join(dir, n));
    await fs.writeFile(from, 'new'); await fs.writeFile(to, 'old');
    const job = new Job(kind, { ask: async () => ({ action: 'replace' }), discard: async (p) => { await fs.rename(p, bin); return { original: p, trashed: bin }; } });
    await job.transfer([{ from, to }]);
    assert.equal(await fs.readFile(to, 'utf8'), 'new');
    assert.equal(await fs.readFile(bin, 'utf8'), 'old');
    assert.deepEqual([job.displaced.length, job.done], [1, [{ from, to }]]);
  }
});

test('a file never replaces a folder', async (t) => {
  const s = await sandbox(t, { 'src/x': 'file', 'dst/x/keep.txt': 'k' });
  const q = answers({ action: 'replace' });
  await assert.rejects(new Job('copy', q).transfer([{ from: s.p('src/x'), to: s.p('dst/x') }]), { code: 'CANCELLED' });
  assert.equal(q.asked[0].canReplace, false);
  assert.equal(await s.read('dst/x/keep.txt'), 'k');
});

test('refuses to put a folder inside itself', async (t) => {
  const s = await sandbox(t, { 'd/sub/x': '1' });
  for (const kind of ['copy', 'move']) {
    const q = answers({ action: 'skip' });
    await new Job(kind, q).transfer([{ from: s.p('d'), to: s.p('d/sub/d') }]);
    assert.match(q.asked[0].message, /inside the folder/);
  }
  assert.deepEqual(await s.ls('d/sub'), ['x']);
});

test('cancelling a big copy leaves nothing behind', async (t) => {
  const s = await sandbox(t, { out: null });
  await fs.writeFile(s.p('big'), Buffer.alloc(40 * 1024 * 1024, 1));
  const job = new Job('copy', { ask: never });
  const start = job.copyBig;
  job.copyBig = (...a) => { const running = start.apply(job, a); job.cancel(); return running; };
  await assert.rejects(job.transfer([{ from: s.p('big'), to: s.p('out/big') }]), { code: 'CANCELLED' });
  assert.deepEqual(await s.ls('out'), []);
  const ok = await new Job('copy', { ask: never }).transfer([{ from: s.p('big'), to: s.p('out/big') }]);
  assert.equal(ok.bytes, 40 * 1024 * 1024);
  assert.deepEqual(await s.ls('out'), ['big']);
});

test('moves across disks', { skip: !existsSync('/dev/shm') }, async (t) => {
  const s = await sandbox(t, { 'd/a': 'A', 'd/e/b': 'B' });
  const other = await fs.mkdtemp('/dev/shm/exploraa-');
  t.after(() => fs.rm(other, { recursive: true, force: true }));
  if ((await fs.stat(other)).dev === (await fs.stat(s.p())).dev) return t.skip('same disk');
  await new Job('move', { ask: never }).transfer([{ from: s.p('d'), to: path.join(other, 'd') }]);
  assert.equal(await fs.readFile(path.join(other, 'd/e/b'), 'utf8'), 'B');
  assert.equal(existsSync(s.p('d')), false);
});

test('pause holds and resume continues', async (t) => {
  const s = await sandbox(t, { a: '1', b: '2', out: null });
  const job = new Job('copy', { ask: never });
  job.pause();
  const run = job.transfer(['a', 'b'].map((n) => ({ from: s.p(n), to: s.p('out', n) })));
  await new Promise((r) => setTimeout(r, 80));
  assert.deepEqual(await s.ls('out'), []);
  job.unpause(); await run;
  assert.deepEqual(await s.ls('out'), ['a', 'b']);
});

test('rename never overwrites', async (t) => {
  const s = await sandbox(t, { a: 'A', b: 'B' });
  await assert.rejects(renameItem(s.p('a'), 'b'), { code: 'EEXIST' });
  assert.equal(await s.read('b'), 'B');
});

test('bulk rename handles swaps, and refuses collisions untouched', async (t) => {
  const s = await sandbox(t, { 1: 'one', 2: 'two', 3: 'three' });
  await renameMany([{ from: s.p('1'), to: s.p('2') }, { from: s.p('2'), to: s.p('1') }]);
  assert.equal(await s.read('1') + await s.read('2'), 'twoone');
  await assert.rejects(renameMany([{ from: s.p('1'), to: s.p('3') }]), /already exists/);
  await assert.rejects(renameMany([{ from: s.p('1'), to: s.p('x') }, { from: s.p('2'), to: s.p('X') }]), /both be named/);
  assert.deepEqual(await s.ls(), ['1', '2', '3']);
});

test('name rules', () => {
  for (const bad of ['', '  ', '.', '..', 'a/b', 'a:b', 'é'.repeat(200)]) assert.ok(nameProblem(bad), bad);
  for (const good of ['a', '.env', 'Exploraá.txt', 'a\\b']) assert.equal(nameProblem(good), null);
});

test('undo and redo stay in order', async () => {
  const log = [];
  const h = new History();
  for (const n of ['a', 'b']) h.push({ label: n, undo: async () => log.push(`-${n}`), redo: async () => log.push(`+${n}`) });
  await h.undo(); await h.undo(); await h.redo();
  assert.deepEqual(log, ['-b', '-a', '+a']);
  assert.deepEqual(h.state(), { undo: 'a', redo: 'b' });
  h.push({ label: 'c', undo: async () => {} });
  assert.equal(h.state().redo, null);
});

test('trash finds items the system renamed', { skip: process.platform === 'darwin' }, async (t) => {
  const s = await sandbox(t, { 'home/f.txt': 'mine', 'xdg/Trash/files/f.txt': 'older' });
  const old = process.env.XDG_DATA_HOME; process.env.XDG_DATA_HOME = s.p('xdg');
  t.after(() => { if (old === undefined) delete process.env.XDG_DATA_HOME; else process.env.XDG_DATA_HOME = old; });
  const trash = new Trash({ indexFile: s.p('idx.json'), trashItem: (p) => fs.rename(p, s.p('xdg/Trash/files/f 2.txt')) });
  const r = await trash.put(s.p('home/f.txt'));
  assert.equal(r.trashed, s.p('xdg/Trash/files/f 2.txt'));
  const { entries } = await trash.list();
  assert.deepEqual(entries.map((e) => [e.name, e.origin]).sort(), [['f 2.txt', s.p('home/f.txt')], ['f.txt', null]]);
});

test('the Trash list survives many files at once and a damaged file', { skip: process.platform === 'darwin' }, async (t) => {
  const s = await sandbox(t, {}), dir = s.p(), bin = path.join(dir, 'share/Trash/files'), indexFile = path.join(dir, 'trash.json'), before = process.env.XDG_DATA_HOME;
  process.env.XDG_DATA_HOME = path.join(dir, 'share'); t.after(() => { if (before === undefined) delete process.env.XDG_DATA_HOME; else process.env.XDG_DATA_HOME = before; });
  await fs.mkdir(bin, { recursive: true });
  const make = () => new Trash({ trashItem: (p) => fs.rename(p, path.join(bin, path.basename(p))), indexFile });
  const trash = make();
  for (const n of ['a', 'b', 'c']) { await fs.writeFile(path.join(dir, n), n); await trash.put(path.join(dir, n), { save: n !== 'c' }); }
  await Promise.all([trash.save(), trash.save()]);
  assert.equal((await make().recordFor(path.join(bin, 'c'))).original, path.join(dir, 'c'));
  await fs.writeFile(indexFile, '{ half');
  assert.deepEqual(await make().load(), []);
});
