// Small bridges to macOS that Electron doesn't offer. All of them pass file
// names as data (arguments or standard input), never as part of a script.
import { execFile, spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';

export const isMac = process.platform === 'darwin';

export function run(cmd, args, { input, cwd } = {}) {
  return new Promise((resolve, reject) => {
    const child = execFile(cmd, args, { cwd, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
      if (err) reject(new Error(stderr.trim().split('\n').slice(-3).join('\n') || err.message)); else resolve(stdout);
    });
    if (input !== undefined) { child.stdin.on('error', () => {}); child.stdin.end(input); }
  });
}

const jxa = async (body, input) => {
  const script = `ObjC.import('AppKit');
const stdin = $.NSString.alloc.initWithDataEncoding($.NSFileHandle.fileHandleWithStandardInput.readDataToEndOfFile, $.NSUTF8StringEncoding).js;
const input = JSON.parse(stdin);
const pb = $.NSPasteboard.generalPasteboard;
JSON.stringify((() => { ${body} })());`;
  return JSON.parse(await run('/usr/bin/osascript', ['-l', 'JavaScript', '-e', script], { input: JSON.stringify(input) }));
};

/** Puts files on the system clipboard, so Finder and other apps can paste them. */
export const writeFileClipboard = (paths) => jxa(`
  // The whole list in one piece. Written as separate addresses, only the first
  // file is still there once this helper has ended.
  pb.declareTypesOwner($(['NSFilenamesPboardType']), $());
  if (!pb.setPropertyListForType($(input), 'NSFilenamesPboardType')) throw new Error('The clipboard did not take the files');
  return Number(pb.changeCount);`, paths);

/** Reads files copied in Finder or another app. */
export const readFileClipboard = () => jxa(`
  // Apps give either one address per file or one list of names, and macOS turns
  // one into the other, sometimes with the first file only. The longer one is right.
  const files = [], items = pb.pasteboardItems;
  for (let i = 0; i < (items.isNil() ? 0 : Number(items.count)); i++) {
    const text = items.objectAtIndex(i).stringForType('public.file-url');
    if (text.isNil()) continue;
    const url = $.NSURL.URLWithString(text);
    const file = url.isNil() ? url : url.filePathURL;   // Finder may name files by number
    if (!file.isNil()) files.push(file.path.js);
  }
  const list = pb.propertyListForType('NSFilenamesPboardType');
  const names = list.isNil() ? [] : ObjC.deepUnwrap(list);
  return { count: Number(pb.changeCount), files: names.length > files.length ? names : files };`, null);

/** Apps that can open a file, default first. */
export const appsFor = (file) => jxa(`
  const ws = $.NSWorkspace.sharedWorkspace, url = $.NSURL.fileURLWithPath(input);
  const first = ws.URLForApplicationToOpenURL(url);
  const all = ws.URLsForApplicationsToOpenURL(url);
  const out = first.isNil() ? [] : [first.path.js];
  for (let i = 0; i < all.count; i++) { const p = all.objectAtIndex(i).path.js; if (!out.includes(p)) out.push(p); }
  return out.slice(0, 15);`, file);

/**
 * Chooses the app that opens folders for other apps and answers their “Show in Finder”.
 * Programs that are already running may ask the old one until they are started again.
 */
export async function setFolderApp(id) {
  // From macOS 26 on, this is refused and folders stay with Finder. “Show in Finder” can still be answered.
  await jxa(`
    ObjC.import('CoreServices');
    return Number($.LSSetDefaultRoleHandlerForContentType($('public.folder'), 0xFFFFFFFF, $(input)));`, id);
  if (id === FINDER) await run('/usr/bin/defaults', ['delete', '-g', 'NSFileViewer']).catch(() => {});      // it may not be there
  else await run('/usr/bin/defaults', ['write', '-g', 'NSFileViewer', '-string', id]);
}
export const FINDER = 'com.apple.finder';
export const foldersToo = () => isMac && parseInt(process.getSystemVersion(), 10) < 26;
/** Shows a folder in Finder itself, also when another app has taken over from it. */
export const openInFinder = (dir) => run('/usr/bin/open', ['-b', FINDER, dir]);

/** The app that opens this folder, and the one that shows files for other apps. */
export async function folderApps(dir) {
  const opens = await jxa(`
    const url = $.NSWorkspace.sharedWorkspace.URLForApplicationToOpenURL($.NSURL.fileURLWithPath(input));
    const bundle = url.isNil() ? url : $.NSBundle.bundleWithURL(url);
    return bundle.isNil() ? '' : bundle.bundleIdentifier.js;`, dir);
  const shows = (await run('/usr/bin/defaults', ['read', '-g', 'NSFileViewer']).catch(() => FINDER)).trim();
  return { opens: opens.toLowerCase(), shows: shows.toLowerCase() };
}

export const openWith = (app, files) => run('/usr/bin/open', ['-a', app, '--', ...files]);

export async function openTerminal(dir) {
  if (isMac) return run('/usr/bin/open', ['-a', 'Terminal', dir]);
  spawn('x-terminal-emulator', [], { cwd: dir, detached: true, stdio: 'ignore' }).on('error', () => {}).unref();
}

export async function listDrives() {
  const usage = async (p) => {
    try { const s = await fs.statfs(p); return { total: s.blocks * s.bsize, free: s.bavail * s.bsize }; } catch { return { total: 0, free: 0 }; }
  };
  if (!isMac) return [{ name: 'File system', path: '/', root: true, ...(await usage('/')) }];
  const drives = [];
  for (const name of (await fs.readdir('/Volumes').catch(() => [])).filter((n) => !n.startsWith('.') && !n.startsWith('com.apple.'))) {
    const p = path.join('/Volumes', name);
    try {
      const st = await fs.lstat(p);
      if (st.isSymbolicLink()) { if ((await fs.realpath(p)) === '/') drives.unshift({ name, path: '/', root: true, ...(await usage('/')) }); }
      else if (st.isDirectory()) drives.push({ name, path: p, root: false, ...(await usage(p)) });
    } catch { /* went away */ }
  }
  if (!drives.some((d) => d.root)) drives.unshift({ name: 'Macintosh HD', path: '/', root: true, ...(await usage('/')) });
  return drives;
}

export const eject = (volume) => run('/usr/sbin/diskutil', ['eject', volume]);

export async function compress(paths, target) {
  const dir = path.dirname(paths[0]);
  if (isMac && paths.length === 1) {
    return run('/usr/bin/ditto', ['-c', '-k', '--sequesterRsrc', '--keepParent', paths[0], target]);
  }
  // "./" keeps names that start with a dash from being read as options.
  return run('/usr/bin/zip', ['-r', '-y', '-q', target, ...paths.map((p) => `./${path.relative(dir, p)}`), '-x', '*.DS_Store'], { cwd: dir });
}

export async function extract(archive, target) {
  await fs.mkdir(target);
  try {
    if (/\.zip$/i.test(archive)) {
      if (isMac) await run('/usr/bin/ditto', ['-x', '-k', archive, target]);
      else await run('/usr/bin/unzip', ['-q', archive, '-d', target]);
    } else await run('/usr/bin/tar', ['-xf', archive, '-C', target]);
  } catch (e) { await fs.rm(target, { recursive: true, force: true }); throw e; }
}

const known = () => {
  const home = os.homedir();
  const icloud = path.join(home, 'Library/Mobile Documents/com~apple~CloudDocs');
  return {
    home, icloud, desktop: path.join(home, 'Desktop'), downloads: path.join(home, 'Downloads'), documents: path.join(home, 'Documents'),
    pictures: path.join(home, 'Pictures'), music: path.join(home, 'Music'), videos: path.join(home, isMac ? 'Movies' : 'Videos'),
    applications: '/Applications',
  };
};

/** Standard folders that actually exist. */
export async function knownFolders() {
  const out = {};
  for (const [id, p] of Object.entries(known())) if (await fs.stat(p).then((s) => s.isDirectory(), () => false)) out[id] = p;
  return out;
}
