// The installed app takes over from Finder at its first start, and gives everything back when that is switched off.
// It changes settings of the account, so it runs only on the build machines, after install.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { _electron } from 'playwright-core';
import * as mac from '../../src/main/mac.js';

const ID = 'io.github.oleg-ryzhov.exploraa', APPS = '/Applications';
const until = async (probe, what) => { let last; for (const end = Date.now() + 20000; Date.now() < end;) { last = await probe(); if (last) return last; await new Promise((r) => setTimeout(r, 250)); } throw new Error(`Waited for ${what}`); };

test('takes over from Finder', { skip: !(process.platform === 'darwin' && process.env.CI && process.env.EXPLORAA_DMG) && 'only on the build machines', timeout: 120000 }, async (t) => {
  const name = fs.readdirSync(APPS).find((n) => n.normalize('NFC') === 'Exploraá.app');
  assert.ok(name, 'the app is installed');
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'exploraa-folder-'))), file = path.join(folder, 'tést.txt');
  fs.writeFileSync(file, 'x');
  const foldersToo = parseInt(execFileSync('/usr/bin/sw_vers', ['-productVersion'], { encoding: 'utf8' }), 10) < 26;
  const app = await _electron.launch({
    executablePath: path.join(APPS, name, 'Contents/MacOS/Exploraa'), args: [],
    env: { ...process.env, EXPLORAA_TEST: 'replace', EXPLORAA_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'exploraa-replace-')) },
  });
  t.after(async () => { await mac.setFolderApp(mac.FINDER).catch(() => {}); await app.close(); });
  const page = await app.firstWindow();
  await page.waitForFunction(() => window.app?.tab?.loaded || window.app?.page);
  const now = () => mac.folderApps(folder);
  const showing = (loc, selected = '') => until(async () => {
    for (const w of app.windows()) if (await w.evaluate(([l, s]) => window.app?.tab?.loc === l && window.app.tab.loaded && (!s || window.app.selection().some((e) => e.path === s)), [loc, selected]).catch(() => false)) return w;
    return null;
  }, `a window with ${loc}`);

  await t.test('without being asked', async () => {
    await until(async () => { const n = await now(); return n.shows === ID && (!foldersToo || n.opens === ID); }, 'the change');
    await until(() => app.evaluate(({ app: a }) => a.getLoginItemSettings().openAtLogin), 'the start with the Mac');
  });
  await t.test('“Show in Finder” of another app opens the folder here, with the file selected', async () => {
    execFileSync('/usr/bin/open', ['-R', file]);
    await (await showing(folder, file)).close();
  });
  await t.test('a folder opened by another app opens here', { skip: !foldersToo && 'macOS 26 keeps folders for Finder' }, async () => {
    execFileSync('/usr/bin/open', [folder]);
    await (await showing(folder)).close();
  });
  await t.test('its own “Show in Finder” still leads to Finder', async () => {
    const windows = app.windows().length;
    await page.evaluate(async (f) => { await window.app.go(f.slice(0, f.lastIndexOf('/'))); }, file);
    await page.waitForFunction((d) => window.app.tab.loc === d && window.app.tab.loaded, folder);
    await page.evaluate((f) => { window.app.view.select([f]); window.app.run('reveal'); }, file);
    await new Promise((r) => setTimeout(r, 3000));
    assert.equal(app.windows().length, windows);
  });
  await t.test('and gives it all back when it is switched off', async () => {
    assert.equal(await page.evaluate(() => window.app.set({ replaceFinder: false })), true);
    assert.deepEqual(await now(), { opens: mac.FINDER, shows: mac.FINDER });
    assert.equal(await app.evaluate(({ app: a }) => a.getLoginItemSettings().openAtLogin), false);
  });
});
