// The installed app takes over from Finder at its first start, and gives everything back when that is switched off.
// It changes settings of the account, so it runs only on the build machines, after install.test.js.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright-core';
import * as mac from '../../src/main/mac.js';

const ID = 'io.github.oleg-ryzhov.exploraa', APPS = '/Applications';
const until = async (probe, what) => { let last; for (const end = Date.now() + 20000; Date.now() < end;) { last = await probe(); if (last) return last; await new Promise((r) => setTimeout(r, 250)); } throw new Error(`Waited for ${what}`); };

test('takes over from Finder', { skip: !(process.platform === 'darwin' && process.env.CI && process.env.EXPLORAA_DMG) && 'only on the build machines', timeout: 120000 }, async (t) => {
  const name = fs.readdirSync(APPS).find((n) => n.normalize('NFC') === 'Exploraá.app');
  assert.ok(name, 'the app is installed');
  const folder = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'exploraa-folder-'))), file = path.join(folder, 'tést.txt');
  fs.writeFileSync(file, 'x');
  const foldersToo = parseInt(execFileSync('/usr/bin/sw_vers', ['-productVersion'], { encoding: 'utf8' }), 10) < 26;
  // Opened as a person would, so that macOS knows it is running. The windows are reached over the debugging port.
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'exploraa-replace-')), port = 9337;
  const quit = () => { try { execFileSync('/usr/bin/pkill', ['-x', 'Exploraa']); } catch { /* not running */ } };
  quit(); await new Promise((r) => setTimeout(r, 1500));      // the one from the other test
  execFileSync('/usr/bin/open', ['--env', 'EXPLORAA_TEST=replace', '--env', `EXPLORAA_DATA=${data}`, path.join(APPS, name), '--args', `--remote-debugging-port=${port}`]);
  t.after(async () => { quit(); await mac.setFolderApp(mac.FINDER).catch(() => {}); });
  await until(() => fetch(`http://127.0.0.1:${port}/json/version`).then((r) => r.ok, () => false), 'the app');
  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`), windows = () => browser.contexts().flatMap((c) => c.pages());
  const page = await until(() => windows()[0], 'a window');
  await page.waitForFunction(() => window.app?.tab?.loaded || window.app?.page);
  const now = () => mac.folderApps(folder);
  const startsWithMac = () => { try { return JSON.parse(fs.readFileSync(path.join(data, 'settings.json'), 'utf8')).startsWithMac; } catch { return undefined; } };
  const showing = (loc, selected = '') => until(async () => {
    for (const w of windows()) if (w !== page && await w.evaluate(([l, s]) => window.app?.tab?.loc === l && window.app.tab.loaded && (!s || window.app.selection().some((e) => e.path.normalize() === s.normalize())), [loc, selected]).catch(() => false)) return w;
    return null;
  }, `a window with ${loc}`).catch(async (e) => {
    const seen = await Promise.all(windows().map((w) => w.evaluate(() => `${window.app?.tab?.loc} [${window.app?.selection().map((x) => x.path)}] ${document.querySelector('dialog, .empty')?.textContent || ''}`).catch(String)));
    throw new Error(`${e.message}, but found ${seen.join(' | ')}. ${JSON.stringify(await now())}`);
  });
  const close = (w) => w.evaluate(() => { window.app.run('closeWindow'); });

  await t.test('without being asked', async () => {
    await until(async () => { const n = await now(); return n.shows === ID && (!foldersToo || n.opens === ID); }, 'the change');
    await until(() => startsWithMac() === true, 'the start with the Mac');
  });
  await t.test('“Show in Finder” of another app opens the folder here, with the file selected', async () => {
    execFileSync('/usr/bin/open', ['-R', file]);
    await close(await showing(folder, file));
  });
  await t.test('a folder opened by another app opens here', { skip: !foldersToo && 'macOS 26 keeps folders for Finder' }, async () => {
    execFileSync('/usr/bin/open', [folder]);
    await close(await showing(folder));
  });
  await t.test('its own “Show in Finder” still leads to Finder', async () => {
    await until(() => windows().length === 1, 'the other windows to close');
    await page.evaluate(async (f) => { await window.app.go(f.slice(0, f.lastIndexOf('/'))); }, file);
    await page.waitForFunction((d) => window.app.tab.loc === d && window.app.tab.loaded, folder);
    await page.evaluate((f) => { window.app.view.select([f]); window.app.run('reveal'); }, file);
    const inFinder = () => execFileSync('/usr/bin/osascript', ['-e', 'tell application "Finder" to get name of windows'], { encoding: 'utf8' });
    await until(() => inFinder().includes(path.basename(folder)), 'the folder in Finder');
    assert.equal(windows().length, 1);
  });
  await t.test('and gives it all back when it is switched off', async () => {
    assert.equal(await page.evaluate(() => window.app.set({ replaceFinder: false })), true);
    assert.deepEqual(await now(), { opens: mac.FINDER, shows: mac.FINDER });
    await until(() => startsWithMac() === false, 'the end of the start with the Mac');
  });
});
