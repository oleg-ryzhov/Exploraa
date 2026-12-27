// Starts the real app on a throwaway folder and settings, and drives it like a person would.
import { _electron } from 'playwright-core';
import { deflateSync, crc32 } from 'node:zlib';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ROOT = path.resolve(import.meta.dirname, '../..');

/** A small single-colour PNG. */
function png(w, h, [r, g, b]) {
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type), data]), out = Buffer.alloc(body.length + 8);
    out.writeUInt32BE(data.length, 0); body.copy(out, 4); out.writeUInt32BE(crc32(body), body.length + 4);
    return out;
  };
  const head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head.set([8, 2, 0, 0, 0], 8);
  const row = Buffer.concat([Buffer.from([0]), Buffer.concat(Array(w).fill(Buffer.from([r, g, b])))]);
  return Buffer.concat([Buffer.from('89504e470d0a1a0a', 'hex'), chunk('IHDR', head), chunk('IDAT', deflateSync(Buffer.concat(Array(h).fill(row)))), chunk('IEND', Buffer.alloc(0))]);
}

export async function start(t, settings = {}) {
  const base = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'exploraa-app-')));
  const home = path.join(base, 'home'), data = path.join(base, 'data');
  for (const d of ['Photos', 'Docs/Deep', 'Pictures']) fs.mkdirSync(path.join(home, d), { recursive: true });
  for (let i = 1; i <= 12; i++) fs.writeFileSync(path.join(home, 'Photos', `Photo ${i}.png`), png(i === 2 ? 200 : 300, i === 2 ? 600 : 200, [i * 20, 90, 255 - i * 20]));
  fs.writeFileSync(path.join(home, 'Docs/a.txt'), 'apple'); fs.writeFileSync(path.join(home, 'Docs/b.txt'), 'banana split'); fs.writeFileSync(path.join(home, 'Docs/c.txt'), 'c');
  fs.writeFileSync(path.join(home, 'Docs/Deep/needle in here.txt'), 'x');
  fs.mkdirSync(data); fs.writeFileSync(path.join(data, 'settings.json'), JSON.stringify(settings));

  const env = { ...process.env, EXPLORAA_DATA: data, EXPLORAA_TEST: '1' };
  delete env.NODE_OPTIONS; delete env.NODE_TEST_CONTEXT;
  if (process.platform !== 'darwin') env.HOME = home;   // macOS has one Trash per account, wherever HOME points
  const packaged = process.env.EXPLORAA_APP;             // test a built app instead of the source
  const app = await _electron.launch({
    colorScheme: null, executablePath: packaged || (await import('electron')).default, env,
    args: [...(process.platform === 'linux' ? ['--no-sandbox', '--disable-gpu'] : []), ...(packaged ? [] : [ROOT])],
  });
  const errors = [], shots = process.env.EXPLORAA_SHOTS;    // a folder to keep pictures of the windows in
  const watch = (p) => p.on('pageerror', (e) => errors.push(e.stack || String(e)));
  app.on('window', watch);
  const page = await app.firstWindow(); watch(page);
  page.setDefaultTimeout(8000);
  await page.waitForFunction(() => window.app?.tab?.loaded || window.app?.page);
  t.after(async () => { await app.close(); fs.rmSync(base, { recursive: true, force: true }); });

  const at = (...p) => path.join(home, ...p);
  const names = () => page.evaluate(() => window.app.tab.items.map((e) => e.name));
  return {
    app, page, errors, at, names,
    shot: async (name, p = page) => { if (shots) { fs.mkdirSync(shots, { recursive: true }); await p.screenshot({ path: path.join(shots, `${name}.png`) }); } },
    go: async (p) => { await page.evaluate((x) => window.app.go(x), p); await page.waitForFunction((x) => window.app.tab.loc === x && window.app.tab.loaded, p); },
    selected: () => page.evaluate(() => window.app.selection().map((e) => e.name)),
    run: (command) => page.evaluate((c) => { window.app.run(c); }, command),
    key: async (k, p = page) => { await p.keyboard.press(k); },
    /** Scrolls a file into view, as a person would, before it is clicked. */
    find: (name) => page.evaluate((n) => window.app.view.reveal(window.app.tab.items.find((e) => e.name === n).path), name),
    item: (name) => page.locator('#content').getByText(name, { exact: true }).first(),
    drag: async (from, to) => { await page.mouse.move(...from); await page.mouse.down(); await page.mouse.move(...to, { steps: 10 }); await page.mouse.up(); },
  };
}

/** Waits until `probe` gives a value that satisfies `good` (by default: a true one). */
export async function until(probe, good = Boolean, what = 'the expected result') {
  let last;
  for (const end = Date.now() + 8000; Date.now() < end;) {
    last = await probe();
    if (good(last)) return last;
    await new Promise((r) => setTimeout(r, 60));
  }
  throw new Error(`Waited for ${what}, but got ${JSON.stringify(last)}`);
}
export const same = (want) => (got) => JSON.stringify(got) === JSON.stringify(want);
export const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
