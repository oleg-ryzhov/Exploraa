import { app, BrowserWindow, clipboard, dialog, globalShortcut, ipcMain, nativeImage, nativeTheme, screen, session, shell, ShareMenu } from 'electron';
import { watch } from 'node:fs';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Settings } from './settings.js';
import { buildMenu } from './menu.js';
import { converting, probe, stopConverting } from './convert.js';
import { clearPreviews, registerScheme, serve } from './media.js';
import { describe, listDir, listFolders, mapLimit, measure, search, spelled, walk } from './listing.js';
import { Cancelled, explain, Job, renameItem, renameMany } from './operations.js';
import { freeName, lstatOrNull, nameProblem } from './names.js';
import { History } from './history.js';
import { Trash } from './trash.js';
import * as mac from './mac.js';
import { kindOf } from '../shared/types.js';

app.setName('Exploraá');
if (process.env.EXPLORAA_DATA) app.setPath('userData', process.env.EXPLORAA_DATA);
else app.setPath('userData', path.join(app.getPath('appData'), 'Exploraa'));
app.commandLine.appendSwitch('disable-component-update');    // Chromium would look for updates; the app never needs the network
registerScheme();
if (!app.requestSingleInstanceLock()) app.quit();

const PRELOAD = path.join(import.meta.dirname, 'preload.cjs');
const APP = 'exploraa://app/renderer/';
const GUIDE = 'https://github.com/oleg-ryzhov/Exploraa/blob/main/docs/USER_GUIDE.md';
let settings, trash, started = false;      // started: windows can load their pages now
const explorers = new Set();     // file windows, most recently focused last
const watchers = new Map();      // webContents id → Map(dir → FSWatcher)
const jobs = new Map();
const questions = new Map();
const tasks = new Map();         // cancellable reads: searches and folder measuring
let nextId = 1;
let clip = { mode: null, files: [], count: null };

const broadcast = (channel, data) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, data); };
const history = new History((state) => broadcast('history', state));

/* ---------- windows ---------- */

function secure(win) {
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e) => e.preventDefault());
  win.webContents.session.setPermissionRequestHandler((_wc, permission, done) => done(permission === 'fullscreen'));
}

/** Where a window was last time, unless that screen is gone. */
const onScreen = (b) => (b && screen.getAllDisplays().some(({ workArea: a }) => b.x < a.x + a.width - 80 && b.x + b.width > a.x + 80 && b.y >= a.y - 10 && b.y < a.y + a.height - 80) ? { ...b } : null);

/** A little lower and to the right of another window, starting again at the edge when the screen is full. */
function beside(other, size) {
  if (!other || other.isDestroyed()) return size;
  const [x, y] = other.getPosition(), { width, height } = size, { workArea: a } = screen.getDisplayMatching(other.getBounds());
  return { width, height, x: x + 28 + width <= a.x + a.width ? x + 28 : a.x, y: y + 28 + height <= a.y + a.height ? y + 28 : a.y };
}

/** Tells a window's page when it fills the screen or stops doing so. */
function tellState(win) {
  const state = () => !win.isDestroyed() && win.webContents.send('window-state', { maximized: win.isMaximized(), fullscreen: win.isFullScreen() });
  for (const ev of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen', 'resized']) win.on(ev, state);
}

function createWindow({ paths, select, command } = {}) {
  const macButtons = settings.data.windowButtons === 'mac';
  const previous = [...explorers].at(-1);
  const size = beside(previous, onScreen(settings.data.window) || { width: 1180, height: 740 });
  const win = new BrowserWindow({
    ...size, minWidth: 560, minHeight: 360, show: false, title: 'Exploraá',
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#202020' : '#f3f3f3',
    ...(mac.isMac ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 14, y: 13 } } : { frame: false }),
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, plugins: true, spellcheck: false },
  });
  if (mac.isMac) win.setWindowButtonVisibility(macButtons);
  secure(win);
  explorers.add(win);
  win.openPaths = paths || null; win.openSelect = select || null; win.openCommand = command || null;
  win.isFirst = explorers.size === 1;
  win.once('ready-to-show', () => win.show());
  win.on('focus', () => { explorers.delete(win); explorers.add(win); win.webContents.send('focus'); });
  tellState(win);
  win.on('close', () => { if (!win.isMaximized() && !win.isFullScreen()) settings.set({ window: win.getBounds() }); });
  const id = win.webContents.id;
  win.on('closed', () => {
    explorers.delete(win); unwatch(id);
    for (const [k, t] of tasks) if (t.owner === id) { t.abort.abort(); tasks.delete(k); }
  });
  win.loadURL(`${APP}index.html${process.env.EXPLORAA_TEST ? '#test' : ''}`);
  return win;
}

const viewerData = new Map();
function openViewer(files, index) {
  const others = BrowserWindow.getAllWindows().filter((w) => viewerData.has(w.webContents.id));
  for (const w of others) w.webContents.send('pause');          // not two sounds at once
  const win = new BrowserWindow({
    ...beside(others.at(-1), onScreen(settings.data.viewerWindow) || { width: 1080, height: 760 }), minWidth: 420, minHeight: 320, show: false, backgroundColor: '#1c1c1c', title: 'Exploraá',
    ...(mac.isMac ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 14, y: 13 } } : { frame: false }),
    webPreferences: { preload: PRELOAD, contextIsolation: true, sandbox: true, spellcheck: false },
  });
  if (mac.isMac) win.setWindowButtonVisibility(settings.data.windowButtons === 'mac');
  secure(win);
  tellState(win);
  viewerData.set(win.webContents.id, { files, index });
  const id = win.webContents.id;
  win.once('ready-to-show', () => win.show());
  win.on('close', () => { if (!win.isMaximized() && !win.isFullScreen()) settings.set({ viewerWindow: win.getBounds() }); });
  win.on('closed', () => viewerData.delete(id));
  win.loadURL(`${APP}viewer.html`);
}

/* ---------- folder watching ---------- */

function unwatch(id) { for (const w of watchers.get(id)?.values() || []) w.close(); watchers.delete(id); }

function setWatch(wc, dirs) {
  const current = watchers.get(wc.id) || new Map();
  watchers.set(wc.id, current);
  for (const [dir, w] of current) if (!dirs.includes(dir)) { w.close(); current.delete(dir); }
  for (const dir of dirs) {
    if (current.has(dir)) continue;
    try {
      let timer = null, first = 0;
      const w = watch(dir, { persistent: false }, () => {
        // Wait for a quiet moment, but never longer than a second.
        clearTimeout(timer);
        first ||= Date.now();
        timer = setTimeout(() => { first = 0; if (!wc.isDestroyed()) wc.send('changed', dir); }, Date.now() - first > 1000 ? 0 : 200);
      });
      w.on('error', () => { w.close(); current.delete(dir); });
      current.set(dir, w);
    } catch { /* unreadable or gone; listing reports it */ }
  }
}

/* ---------- file operations ---------- */

function windowFor(wc) {
  if (wc && !wc.isDestroyed()) return wc;
  const other = [...explorers].at(-1);
  return other && !other.isDestroyed() ? other.webContents : null;
}

async function runJob(wc, kind, work, title) {
  const id = nextId++;
  const send = (data) => windowFor(wc)?.send('job', { id, kind, title, ...data });
  const job = new Job(kind, {
    report: (p) => send({ state: 'running', ...p }),
    discard: (p) => trash.put(p),
    ask: (q) => {
      const target = windowFor(wc);
      if (!target) return { action: 'cancel' };
      const qid = nextId++;
      return new Promise((resolve) => {
        const gone = () => { questions.delete(qid); resolve({ action: 'cancel' }); };
        questions.set(qid, (a) => { target.off('destroyed', gone); resolve(a); });
        target.once('destroyed', gone);
        target.send('question', { qid, id, kind, ...q });
      });
    },
  });
  jobs.set(id, job);
  let cancelled = false;
  try { await work(job); } catch (e) {
    if (!(e instanceof Cancelled)) { send({ state: 'done' }); throw e; }
    cancelled = true;
  } finally { jobs.delete(id); }
  send({ state: 'done', cancelled });
  return { job, cancelled };
}

const plural = (n, one = 'item') => `${n} ${one}${n === 1 ? '' : 's'}`;
const labelFor = (verb, paths) => (paths.length === 1 ? `${verb} “${path.basename(paths[0])}”` : `${verb} ${plural(paths.length)}`);

async function transfer(wc, kind, files, dir) {
  const pairs = files.map((from) => ({ from, to: path.join(dir, path.basename(from)) }));
  const title = `${kind === 'copy' ? 'Copying' : 'Moving'} ${plural(files.length)} to ${path.basename(dir) || dir}`;
  const { job } = await runJob(wc, kind, (j) => j.transfer(pairs), title);
  let made = job.done, displaced = job.displaced;
  // Files that were replaced come back on undo, and step aside again on redo.
  const bringBack = async () => { if (displaced.length) failFrom((await restoreRecords(displaced)).failed); };
  const setAside = async () => { if (displaced.length) displaced = (await trashAll(displaced.map((r) => r.original))).records; };
  if (made.length) {
    if (kind === 'copy') {
      history.push({
        label: labelFor('copy', files),
        undo: async () => { failFrom((await trashAll(made.map((m) => m.to))).failed); await bringBack(); },
        redo: async () => { await setAside(); made = (await runJob(wc, 'copy', (j) => j.transfer(made), title)).job.done; },
      });
    } else {
      const go = async (list, t) => (await runJob(wc, 'move', async (j) => {
        for (const { to } of list) await fs.mkdir(path.dirname(to), { recursive: true });
        return j.transfer(list);
      }, t)).job.done;
      const flip = (list) => list.map(({ from, to }) => ({ from: to, to: from })).reverse();
      history.push({
        label: labelFor('move', files),
        undo: async () => { made = flip(await go(flip(made), 'Undoing move')); await bringBack(); },
        redo: async () => { await setAside(); made = await go(made, title); },
      });
    }
  }
  return { created: made.map((m) => m.to) };
}

/** Moves items to the Trash; throws when undo can't be guaranteed only for callers that need it. */
async function trashAll(paths) {
  const records = [], failed = [];
  for (const p of paths) {
    if (!(await lstatOrNull(p))) continue;
    try { records.push(await trash.put(p, { save: false })); } catch (e) { failed.push({ path: p, message: explain(e) }); }
  }
  await trash.save();
  return { records, failed };
}

async function restoreRecords(records) {
  const restored = [], failed = [];
  for (const r of records) {
    try {
      if (!r.trashed) throw new Error('Exploraá can’t see inside the Trash. Give it Full Disk Access in System Settings, or use Finder’s Put Back.');
      const dir = path.dirname(r.original);
      await fs.mkdir(dir, { recursive: true });
      const to = path.join(dir, await freeName(dir, path.basename(r.original)));
      const job = new Job('move', { ask: async (q) => { throw new Error(q.message || 'The original location is occupied.'); } });
      await job.transfer([{ from: r.trashed, to }]);
      restored.push(to);
      await trash.forget([r.trashed]);
    } catch (e) { failed.push({ path: r.original, message: explain(e) }); }
  }
  return { restored, failed };
}

const failFrom = (failed) => { if (failed.length) throw new Error(failed.length === 1 ? `${path.basename(failed[0].path)}: ${failed[0].message}` : `${plural(failed.length)} couldn’t be processed. ${failed[0].message}`); };

async function trashWithUndo(paths) {
  let { records, failed } = await trashAll(paths);
  if (records.length) {
    history.push({
      label: labelFor('delete', records.map((r) => r.original)),
      undo: async () => { failFrom((await restoreRecords(records)).failed); },
      redo: async () => { const r = await trashAll(records.map((x) => x.original)); records = r.records; failFrom(r.failed); },
    });
  }
  return { count: records.length, failed };
}

async function create(dir, name, isDir, content = '') {
  const problem = nameProblem(name);
  if (problem) throw new Error(problem);
  const p = path.join(dir, await freeName(dir, name, isDir));
  const make = () => (isDir ? fs.mkdir(p) : fs.writeFile(p, content, { flag: 'wx' }));
  await make();
  history.push({ label: labelFor('create', [p]), undo: async () => { failFrom((await trashAll([p])).failed); }, redo: make });
  return p;
}

/* ---------- requests from the interface ---------- */

function startTask(wc, fn) {
  const id = nextId++;
  const abort = new AbortController();
  tasks.set(id, { abort, owner: wc.id });
  const send = (data) => { if (!wc.isDestroyed() && !abort.signal.aborted) wc.send('task', { id, ...data }); };
  setImmediate(() => fn({ signal: abort.signal, send })
    .then((result) => send({ done: true, ...result }), (e) => send({ done: true, error: explain(e) }))
    .finally(() => tasks.delete(id)));
  return id;
}

const api = {
  boot: async (wc) => {
    const win = BrowserWindow.fromWebContents(wc);
    const folders = await mac.knownFolders();
    if (!settings.data.pinned) {
      settings.set({ pinned: ['desktop', 'downloads', 'documents', 'pictures', 'music', 'videos'].map((k) => folders[k]).filter(Boolean) });
    }
    if (!settings.data.galleryFolders) settings.set({ galleryFolders: [folders.pictures].filter(Boolean) });
    return {
      settings: settings.data, folders, isMac: mac.isMac, replaces: installed() && settings.data.replaceFinder, foldersToo: mac.foldersToo(), version: app.getVersion(), history: history.state(),
      paths: win.openPaths, select: win.openSelect, command: win.openCommand, restore: win.isFirst && !win.openPaths, clip: { mode: clip.mode, files: clip.files },
    };
  },
  setSettings: async (_wc, patch) => {
    if ('replaceFinder' in patch) { try { await replaceFinder(patch.replaceFinder); } catch (e) { console.error(e.message); return false; } }
    settings.set(patch);
    if ('theme' in patch) nativeTheme.themeSource = settings.data.theme;
    if ('globalShortcut' in patch) return applyGlobalShortcut();
    if ('windowButtons' in patch && mac.isMac) for (const w of BrowserWindow.getAllWindows()) w.setWindowButtonVisibility(settings.data.windowButtons === 'mac');
    broadcast('settings', patch);
    return true;
  },

  list: (_wc, dir, opts) => listDir(dir, opts),
  folders: (_wc, dir, opts) => listFolders(dir, opts),
  describe: (_wc, p) => describe(p),
  describeAll: async (_wc, paths) => (await mapLimit(paths, 24, (p) => describe(p))).filter(Boolean),
  resolve: async (_wc, text, base) => {
    let p = text.trim().replace(/^(["'])(.*)\1$/, '$2');
    if (p.startsWith('file://')) { try { p = decodeURIComponent(new URL(p).pathname); } catch { /* keep as typed */ } }
    if (p === '~' || p.startsWith('~/')) p = path.join(os.homedir(), p.slice(1));
    p = path.resolve(base?.startsWith('/') ? base : os.homedir(), p);
    return describe(await spelled(p));
  },
  drives: () => mac.listDrives(),
  watch: (wc, dirs) => setWatch(wc, dirs),

  search: (wc, root, text, opts) => startTask(wc, ({ signal, send }) => search(root, text, { ...opts, signal, onBatch: (entries) => send({ entries }) })),
  gallery: (wc) => startTask(wc, ({ signal, send }) => walk(settings.data.galleryFolders || [], {
    hidden: false, limit: 50000, signal, onBatch: (entries) => send({ entries }), match: (e) => kindOf(e) === 'image' || kindOf(e) === 'video',
  })),
  measure: (wc, paths) => startTask(wc, ({ signal, send }) => measure(paths, { signal, onProgress: (total) => send({ total }) }).then((total) => ({ total }))),
  cancelTask: (_wc, id) => { tasks.get(id)?.abort.abort(); tasks.delete(id); },

  readText: async (_wc, p) => {
    const LIMIT = 512 * 1024;
    const f = await fs.open(p);
    try {
      const { size } = await f.stat();
      const { buffer, bytesRead } = await f.read(Buffer.alloc(Math.min(size || LIMIT, LIMIT)), 0, Math.min(size || LIMIT, LIMIT), 0);
      const data = buffer.subarray(0, bytesRead);
      const wide = data[0] === 0xff && data[1] === 0xfe ? 'utf-16le' : data[0] === 0xfe && data[1] === 0xff ? 'utf-16be' : null;
      if (!wide && data.subarray(0, 8192).includes(0)) return { binary: true };
      return { text: new TextDecoder(wide || 'utf-8').decode(data), truncated: size > LIMIT };
    } finally { await f.close(); }
  },
  details: async (_wc, p) => {
    const [st, l] = [await fs.stat(p).catch(() => null), await fs.lstat(p)];
    const s = st || l;
    return {
      mtime: s.mtimeMs, btime: s.birthtimeMs, atime: s.atimeMs, mode: s.mode & 0o777, mine: s.uid === process.getuid(),
      target: l.isSymbolicLink() ? await fs.readlink(p) : null, size: s.size,
      writable: await fs.access(p, fs.constants.W_OK).then(() => true, () => false),
    };
  },
  setReadOnly: async (_wc, p, on) => {
    const { mode } = await fs.stat(p);
    await fs.chmod(p, on ? mode & ~0o222 : mode | 0o200);
  },

  transfer: (wc, kind, files, dir) => transfer(wc, kind, files, dir),
  jobControl: (_wc, id, action) => { const j = jobs.get(id); if (j) ({ cancel: () => j.cancel(), pause: () => j.pause(), resume: () => j.unpause() })[action]?.(); },
  answer: (_wc, qid, answer) => { questions.get(qid)?.(answer); questions.delete(qid); },
  trash: (_wc, paths) => trashWithUndo(paths),
  remove: async (wc, paths) => {
    const { job } = await runJob(wc, 'delete', (j) => j.remove(paths), `Deleting ${plural(paths.length)}`);
    await trash.forget(job.done.map((d) => d.from));
    return job.done.length;
  },
  listTrash: () => trash.list(),
  restore: async (_wc, paths) => {
    const known = [], unknown = [];
    for (const p of paths) { const r = await trash.recordFor(p); if (r) known.push(r); else unknown.push(p); }
    return { ...(await restoreRecords(known)), unknown };
  },
  create: (_wc, dir, name, isDir) => create(dir, name, isDir),
  rename: async (_wc, p, name) => {
    const problem = nameProblem(name);
    if (problem) throw new Error(problem);
    const old = path.basename(p);
    const to = await renameItem(p, name);
    if (to !== p) history.push({ label: `rename “${old}”`, undo: () => renameItem(to, old), redo: () => renameItem(p, name) });
    return to;
  },
  renameMany: async (_wc, list) => {
    const pairs = list.map(({ path: from, name }) => {
      const problem = nameProblem(name);
      if (problem) throw new Error(`${path.basename(from)}: ${problem}`);
      return { from, to: path.join(path.dirname(from), name) };
    });
    const done = await renameMany(pairs);
    const flip = done.map(({ from, to }) => ({ from: to, to: from }));
    if (done.length) history.push({ label: `rename ${plural(done.length)}`, undo: () => renameMany(flip), redo: () => renameMany(done) });
    return pairs.map((p) => p.to);
  },
  undo: () => history.undo(),
  redo: () => history.redo(),

  compress: async (wc, paths) => {
    const dir = path.dirname(paths[0]);
    const base = paths.length === 1 ? path.basename(paths[0]).replace(/(.)\.[^.]+$/, '$1') : path.basename(dir) || 'Archive';
    const target = path.join(dir, await freeName(dir, `${base}.zip`));
    await busy(wc, `Compressing ${plural(paths.length)}`, () => mac.compress(paths, target).catch(async (e) => { await fs.rm(target, { force: true }); throw e; }));
    history.push({ label: labelFor('compress', paths), undo: async () => { failFrom((await trashAll([target])).failed); } });
    return target;
  },
  extract: async (wc, archive) => {
    const dir = path.dirname(archive);
    const target = path.join(dir, await freeName(dir, path.basename(archive).replace(/(\.tar)?\.[^.]+$/, ''), true));
    await busy(wc, `Extracting ${path.basename(archive)}`, () => mac.extract(archive, target));
    history.push({ label: labelFor('extract', [archive]), undo: async () => { failFrom((await trashAll([target])).failed); } });
    return target;
  },

  setClipboard: async (_wc, mode, files) => {
    clip = { mode, files, count: files.length ? null : clip.count };
    if (mac.isMac && files.length) { const mine = clip; mine.count = await mac.writeFileClipboard(files).catch(() => null); }
    broadcast('clipboard', { mode, files });
  },
  getClipboard: async () => {
    if (!mac.isMac) return { mode: clip.mode, files: clip.files };
    const now = await mac.readFileClipboard().catch(() => null);
    // Our own cut/copy still stands unless another app has copied something since.
    if (!now || (clip.count === null ? clip.files.length : now.count === clip.count)) return { mode: clip.mode, files: clip.files };
    return { mode: 'copy', files: now.files };
  },
  copyText: (_wc, text) => clipboard.writeText(text),
  editRole: (wc, role) => { if (['cut', 'copy', 'paste', 'selectAll', 'undo', 'redo'].includes(role)) wc[role](); },

  open: async (_wc, paths) => {
    for (const p of paths) { const err = await shell.openPath(p); if (err) throw new Error(err); }
    addRecents(paths);
  },
  appsFor: (_wc, p) => (mac.isMac ? mac.appsFor(p) : []),
  openWith: (_wc, appPath, files) => mac.openWith(appPath, files),
  chooseApp: async (wc) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(wc), { title: 'Choose an app', defaultPath: '/Applications', properties: ['openFile'], filters: [{ name: 'Apps', extensions: ['app'] }] });
    return r.canceled ? null : r.filePaths[0];
  },
  chooseFolder: async (wc) => {
    const r = await dialog.showOpenDialog(BrowserWindow.fromWebContents(wc), { properties: ['openDirectory'] });
    return r.canceled ? null : r.filePaths[0];
  },
  reveal: (_wc, p) => (installed() && settings.data.replaceFinder ? mac.openInFinder(path.dirname(p)) : shell.showItemInFolder(p)),      // or it would come back here
  terminal: (_wc, dir) => mac.openTerminal(dir),
  quickLook: (wc, p) => { if (mac.isMac) BrowserWindow.fromWebContents(wc).previewFile(p); },
  share: (wc, paths) => { if (mac.isMac) new ShareMenu({ filePaths: paths }).popup({ window: BrowserWindow.fromWebContents(wc) }); },
  eject: (_wc, volume) => mac.eject(volume),
  guide: () => shell.openExternal(GUIDE),
  trashDenied: () => trash.denied(),
  privacySettings: () => shell.openExternal('x-apple.systempreferences:com.apple.preference.security?Privacy_AllFiles'),

  viewer: (_wc, files, index) => { addRecents([files[index].path]); openViewer(files, index); },
  probe: (_wc, p) => probe(p),
  converting: () => converting(),
  viewerData: (wc) => ({ ...viewerData.get(wc.id), isMac: mac.isMac, macButtons: settings.data.windowButtons === 'mac' }),
  newWindow: (_wc, paths) => { createWindow({ paths }); },
  /** Shows a file in the file window used last, or in a new one. */
  locate: (_wc, p) => {
    const win = [...explorers].at(-1);
    if (!win || win.isDestroyed()) { createWindow({ paths: [path.dirname(p)], select: [p] }); return; }
    if (win.isMinimized()) win.restore();
    win.webContents.send('locate', p); win.focus();
  },
  window: (wc, action) => {
    const w = BrowserWindow.fromWebContents(wc);
    ({
      minimize: () => w.minimize(), close: () => w.close(),
      maximize: () => (w.isFullScreen() ? w.setFullScreen(false) : w.isMaximized() ? w.unmaximize() : w.maximize()),
      fullscreen: () => w.setFullScreen(!w.isFullScreen()), fill: () => w.setFullScreen(true), unfill: () => w.setFullScreen(false),
    })[action]?.();
  },
};

function addRecents(paths) {
  const at = Date.now();
  settings.set({ recents: [...paths.map((p) => ({ path: p, at })), ...settings.data.recents.filter((r) => !paths.includes(r.path))].slice(0, 60) });
  broadcast('settings', { recents: settings.data.recents });
}

async function busy(wc, title, fn) {
  const id = nextId++;
  const send = (d) => windowFor(wc)?.send('job', { id, title, kind: 'busy', ...d });
  send({ state: 'running' });
  try { return await fn(); } finally { send({ state: 'done' }); }
}

function applyGlobalShortcut() {
  globalShortcut.unregisterAll();
  return !settings.data.globalShortcut || globalShortcut.register('Control+Alt+E', () => createWindow({ paths: [settings.data.startPage] }));
}

const trusted = (frame) => !!frame && frame.url.startsWith(APP);
ipcMain.handle('call', async (e, method, args) => {
  if (!trusted(e.senderFrame) || !Object.hasOwn(api, method)) return { error: { message: 'Not allowed' } };
  try { return { value: await api[method](e.sender, ...args) }; } catch (err) { return { error: { message: explain(err), code: err.code } }; }
});
ipcMain.on('drag', async (e, files) => {
  if (!trusted(e.senderFrame) || !files.length) return;
  let icon = nativeImage.createFromPath(path.join(import.meta.dirname, '../renderer/assets/drag.png'));
  if (mac.isMac && files.length === 1) {
    const t = await nativeImage.createThumbnailFromPath(files[0], { width: 64, height: 64 }).catch(() => null);
    if (t && !t.isEmpty()) icon = t;
  }
  if (!e.sender.isDestroyed()) e.sender.startDrag({ file: files[0], files, icon });
});

/* ---------- in place of Finder ---------- */

const ID = 'io.github.oleg-ryzhov.exploraa';
const installed = () => mac.isMac && app.isPackaged && app.isInApplicationsFolder() && ['replace', undefined].includes(process.env.EXPLORAA_TEST);

async function replaceFinder(on) {
  if (!installed()) throw new Error('Only an app in the Applications folder can take over from Finder');
  await mac.setFolderApp(on ? ID : mac.FINDER);
  app.setLoginItemSettings({ openAtLogin: on });
  settings.set({ startsWithMac: on });
}
/** At each start: takes over, unless that is switched off or already the case. */
async function takeOver() {
  if (!settings.data.replaceFinder || !installed()) return;
  const now = await mac.folderApps(os.homedir());
  if (!settings.data.startsWithMac) await replaceFinder(true);
  else if ((mac.foldersToo() && now.opens !== ID) || now.shows !== ID) await mac.setFolderApp(ID);
}

/* ---------- app lifecycle ---------- */

/**
 * Opened straight from the download, the app would lose its permissions and be gone once the disk
 * image is ejected. Returns true if it moved: it then starts again from Applications by itself.
 */
async function moveToApplications() {
  if (!settings.data.askToMove || !mac.isMac || !app.isPackaged || app.isInApplicationsFolder() || !/^\/Volumes\/|\/AppTranslocation\/|\/Downloads\//.test(process.execPath)) return false;
  if (process.env.EXPLORAA_TEST !== 'move') {
    if (process.env.EXPLORAA_TEST) return false;
    const { response, checkboxChecked } = await dialog.showMessageBox({
      type: 'question', message: 'Move Exploraá to the Applications folder?', buttons: ['Move to Applications', 'Not now'], defaultId: 0, cancelId: 1,
      detail: 'It is running from the download. In Applications it is easy to find, and macOS remembers what you allow it to do.',
      checkboxLabel: 'Don’t ask again',
    });
    if (response) { if (checkboxChecked) settings.set({ askToMove: false }); return false; }
  }
  try { return app.moveToApplicationsFolder(); } catch (e) {
    dialog.showMessageBoxSync({ type: 'info', message: 'Exploraá couldn’t be moved', detail: `Quit it and drag it to Applications yourself.\n\n${e.message}` });
    return false;
  }
}

/** Runs a menu item. The viewer, or no window at all, can't show places and settings, so a file window does that. */
function command(win, id) {
  const file = [...explorers].at(-1);
  if (explorers.has(win) || !/^(settings|shortcuts|newWindow|newTab|go:.*)$/.test(id)) win?.webContents.send('command', id);
  else if (id === 'newWindow' || id === 'newTab') createWindow();
  else if (!file) createWindow({ command: id });
  else { if (file.isMinimized()) file.restore(); file.focus(); file.webContents.send('command', id); }
}

// Until the start is finished, these wait: a page can't be loaded before then.
const pending = [];
const openExternal = (p) => {
  if (!started) return pending.push(p);
  spelled(p).then(describe).then((e) => createWindow(e?.isDir ? { paths: [e.path] } : { paths: [path.dirname(e?.path || p)], select: e && [e.path] }));
};
app.on('open-file', (e, p) => { e.preventDefault(); openExternal(p); });
app.on('second-instance', () => { if (started) createWindow(); });
app.on('activate', () => { if (started && !explorers.size) createWindow(); });
app.on('window-all-closed', () => { if (!mac.isMac) app.quit(); });
app.on('before-quit', (e) => {
  if (jobs.size) {
    const pick = dialog.showMessageBoxSync({ type: 'warning', message: `${plural(jobs.size, 'file operation')} still running`, detail: 'Quitting now stops the work part-way. Files already finished are kept.', buttons: ['Keep working', 'Stop and quit'], defaultId: 0, cancelId: 0 });
    if (pick === 0) return e.preventDefault();
    for (const j of jobs.values()) j.cancel();
  }
});
app.on('will-quit', () => { stopConverting(); settings?.flush(); globalShortcut.unregisterAll(); });

app.whenReady().then(async () => {
  session.defaultSession.setSpellCheckerEnabled(false);
  if (process.platform !== 'darwin') session.defaultSession.setSpellCheckerLanguages([]);   // or it downloads a dictionary
  settings = new Settings(path.join(app.getPath('userData'), 'settings.json'));
  trash = new Trash({ trashItem: (p) => shell.trashItem(p), indexFile: path.join(app.getPath('userData'), 'trash.json') });
  nativeTheme.themeSource = settings.data.theme;
  if (await moveToApplications()) return;
  clearPreviews();
  serve();
  buildMenu(command, api.guide);
  applyGlobalShortcut();
  started = true;
  if (pending.length) pending.splice(0).forEach(openExternal);
  else if (!mac.isMac || !app.getLoginItemSettings().wasOpenedAtLogin) createWindow();      // started with the Mac: it waits in the Dock
  takeOver().catch((e) => console.error('Could not take over from Finder:', e.message));
});
