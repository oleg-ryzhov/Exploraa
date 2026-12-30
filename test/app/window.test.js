import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { start, until, same } from './helper.js';

test('the window', async (t) => {
  const x = await start(t);
  const { app, page, key, item, go, at, names, selected, run, drag } = x;
  const width = () => page.evaluate(() => document.getElementById('sidepane').offsetWidth);
  const mode = () => page.evaluate(() => window.app.tab.view.mode);

  await t.test('photo folders show thumbnails and rubber-band selection works', async () => {
    await go(at('Photos'));
    assert.equal(await mode(), 'l');
    const fits = () => page.evaluate(() => [...document.querySelectorAll('.item .pic img.photo')].map((i) => i.naturalWidth > 0 && i.offsetHeight <= i.closest('.pic').clientHeight));
    await until(fits, (f) => f.length === 12 && f.every(Boolean), 'every thumbnail, tall ones too, to fit its tile');
    const b = await page.locator('#content').boundingBox();
    await drag([b.x + b.width - 14, b.y + 260], [b.x + b.width / 2, b.y + 20]);
    assert.ok((await selected()).length >= 3);
  });

  await t.test('one photo opens the whole folder', async () => {
    const opened = app.waitForEvent('window');
    await item('Photo 3.png').dblclick();
    const v = await opened;
    const count = () => v.locator('#count').innerText().catch(() => '');
    await until(count, same('3 of 12'));
    await v.keyboard.press('ArrowRight'); await until(count, same('4 of 12'));
    await v.keyboard.press('End'); await until(count, same('12 of 12'));
    await v.keyboard.press('Escape').catch(() => {});
    await until(() => v.isClosed());
  });

  await t.test('the preview pane resizes and keeps its size', async () => {
    // It is there from the start. The command closes it and brings it back.
    await run('previewPane'); await until(width, same(0));
    await run('previewPane'); await until(width, (w) => w > 0);
    await item('Photo 3.png').click();
    await until(() => page.locator('#sidepane img').first().evaluate((i) => i.naturalWidth), Boolean);
    const before = await width(), b = await page.locator('#split-right').boundingBox();
    await drag([b.x + b.width / 2, 300], [b.x - 150, 300]);
    const after = await width();
    assert.ok(after > before + 120, `${before} → ${after}`);
    await go(at('Docs')); await item('a.txt').click();
    await until(() => page.locator('#sidepane pre').innerText().catch(() => ''), same('apple'));
    assert.equal(await width(), after);
  });

  await t.test('goes back, forward and up', async () => {
    const loc = () => page.evaluate(() => window.app.tab.loc);
    await go(at('Docs/Deep')); await key('Alt+ArrowLeft'); await until(loc, same(at('Docs')));
    await key('Alt+ArrowRight'); await until(loc, same(at('Docs/Deep')));
    await key('Alt+ArrowUp'); await until(loc, same(at('Docs')));
    await key('Control+l'); await page.keyboard.type(at('Photos')); await key('Enter'); await until(loc, same(at('Photos')));
  });

  await t.test('jumps several steps back without losing the way forward', async () => {
    const trail = () => page.evaluate(() => [window.app.tab.back, window.app.tab.forward].map((l) => l.map((s) => s.loc)));
    await page.evaluate(() => { window.app.tab.back = []; window.app.tab.forward = []; });
    await go(at('Docs')); await go(at('Docs/Deep')); await go(at('Pictures'));
    await page.locator('#navbar .tool').first().click({ button: 'right' });
    await page.locator('.menu-item').nth(2).click();
    await until(() => page.evaluate(() => window.app.tab.loc), same(at('Photos')));
    assert.deepEqual(await trail(), [[], [at('Pictures'), at('Docs/Deep'), at('Docs')]]);
  });

  await t.test('opens several folders in the order you see them', async () => {
    await page.evaluate((h) => window.app.go(h), at());
    await until(names, (n) => n.length >= 3);
    await key('Control+a'); await key('Enter');
    const locs = () => page.evaluate(() => window.app.tabs.map((t) => t.loc));
    await until(locs, (l) => l.length === 4);
    assert.deepEqual((await locs()).slice(1), (await names()).map((n) => at(n)));
    await page.evaluate(() => { for (const t of window.app.tabs.slice(1)) window.app.closeTab(t); });
  });

  await t.test('Ctrl and the wheel go one view at a time', async () => {
    await go(at('Photos')); await page.evaluate(() => window.app.setView({ mode: 'details' }));
    const b = await page.locator('#content').boundingBox(), seen = [];
    await page.mouse.move(b.x + 60, b.y + 200); await page.keyboard.down('Control');
    for (let i = 0; i < 4; i++) { await page.mouse.wheel(0, -120); await new Promise((r) => setTimeout(r, 250)); seen.push(await mode()); }
    await page.keyboard.up('Control');
    assert.deepEqual(seen, ['list', 's', 'm', 'l']);
    // A swipe on a trackpad comes in many small pieces that fade away, and is one step as well.
    const swipe = (el, dy) => el.evaluate(async (node, way) => {
      for (const s of [4, 12, 26, 44, 56, 50, 40, 32, 25, 20, 16, 13, 10, 8, 6, 5, 4, 3, 2, 1]) {
        node.dispatchEvent(new WheelEvent('wheel', { deltaY: s * way, ctrlKey: true, bubbles: true, cancelable: true })); await new Promise((r) => setTimeout(r, 10));
      }
    }, dy);
    await swipe(page.locator('.files'), 1); assert.equal(await mode(), 'm');
    const now = () => page.evaluate(() => window.app.tabs.indexOf(window.app.tab));
    await page.evaluate(() => { for (let i = 0; i < 4; i++) window.app.openTab('mac:', { background: true }); });
    const at0 = await now(); await swipe(page.locator('#tabs'), 1); assert.equal(await now(), at0 + 1);
    await page.evaluate((i) => { const { app: a } = window; a.activate(a.tabs[i]); for (const t of a.tabs.filter((x) => x !== a.tab)) a.closeTab(t); a.closed = []; }, at0);
  });

  await t.test('the list view follows the height of the window', async () => {
    await page.evaluate(() => window.app.setView({ mode: 'list' }));
    const size = (h) => app.evaluate(({ BrowserWindow }, n) => { const w = BrowserWindow.getAllWindows()[0]; w.setContentSize(w.getContentSize()[0], n); }, h);
    const columns = () => page.evaluate(() => new Set([...document.querySelectorAll('.item')].map((e) => e.getBoundingClientRect().left)).size);
    await size(600); await until(columns, same(1));
    await size(380); await until(columns, (n) => n > 1, 'more columns');
    await size(600); await until(columns, same(1), 'one column again');
    await page.evaluate(() => window.app.setView({ mode: 'l' }));
  });

  await t.test('a folded group stays folded only in its own folder', async () => {
    await page.evaluate(() => window.app.setView({ group: 'type' }));
    await page.locator('.group').first().click(); await until(() => page.locator('.item').count(), same(0));
    await go(at('Docs')); await page.evaluate(() => { window.app.setView({ group: 'mtime' }); });
    await page.locator('.group').first().click();
    await go(at('Docs/Deep')); await page.evaluate(() => { window.app.setView({ group: 'mtime' }); });
    await until(() => page.locator('.item').count(), same(1));
    await go(at('Photos')); await page.evaluate(() => window.app.setView({ group: 'none' }));
  });

  await t.test('deleting a file leaves folded groups alone', async () => {
    fs.mkdirSync(at('Kinds')); for (const n of ['a.md', 'b.md', 'c.txt', 'd.txt', 'e.zip']) fs.writeFileSync(at('Kinds', n), n);
    await go(at('Kinds')); await page.evaluate(() => window.app.setView({ group: 'type' }));
    const groups = () => page.evaluate(() => window.app.view.heads.map((g) => `${g.shut ? '+' : '-'} ${g.count}`));
    await until(groups, same(['- 1', '- 2', '- 2']));                   // zip, md, txt
    await page.locator('.group').nth(2).click(); await item('b.md').click(); await key('Delete');
    await until(groups, same(['- 1', '- 1', '+ 2'])); assert.deepEqual(await selected(), ['a.md']);
    await page.locator('.group').nth(0).click(); await until(groups, same(['+ 1', '- 1', '+ 2']));
    // Going to a file in a folded group opens that group only.
    await page.evaluate((p) => window.app.view.select([p]), at('Kinds/d.txt')); await until(groups, same(['+ 1', '- 1', '- 2']));
    await go(at('Photos'));
  });

  await t.test('keyboard shortcuts work with a Russian keyboard', async () => {
    await go(at('Photos')); await item('Photo 4.png').click();
    const press = (sel, key2, code) => page.evaluate(([s, k, c]) => { const el = s ? document.querySelector(s) : document.activeElement; return !el.dispatchEvent(new KeyboardEvent('keydown', { key: k, code: c, ctrlKey: true, bubbles: true, cancelable: true })); }, [sel, key2, code]);
    assert.equal(await press('.files', 'с', 'KeyC'), true);
    await until(() => page.evaluate(() => [window.app.clip.mode, window.app.clip.set.size]), same(['copy', 1]));
    const opened = app.waitForEvent('window'); await item('Photo 5.png').dblclick(); const v = await opened;
    await v.locator('#count').waitFor(); await until(() => v.locator('#stage > img').count());
    await v.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { key: 'с', code: 'KeyC', ctrlKey: true, bubbles: true, cancelable: true })));
    await until(() => page.evaluate(() => [...window.app.clip.set][0]), same(at('Photos/Photo 5.png')));
    await v.keyboard.press('Escape').catch(() => {}); await until(() => v.isClosed());
  });

  await t.test('a click after a drag to another app selects what was clicked', async () => {
    await item('Photo 1.png').click();
    // macOS keeps the end of such a drag to itself: the page sees the button go down and never up.
    await page.locator('.item.sel').dispatchEvent('mousedown', { button: 0 });
    await item('Photo 6.png').click();
    assert.deepEqual(await selected(), ['Photo 6.png']);
  });

  await t.test('opens, closes and reopens tabs', async () => {
    const tabs = () => page.evaluate(() => window.app.tabs.length);
    await key('Control+t'); await until(tabs, same(2));
    await key('Control+w'); await until(tabs, same(1));
    await key('Control+Shift+t'); await until(tabs, same(2));
    await key('Control+w'); await until(tabs, same(1));
  });

  await t.test('searches inside folders', async () => {
    await go(at('Docs')); await key('Control+f'); await page.keyboard.type('needle');
    await until(names, same(['needle in here.txt']));
    await key('Escape');
    await until(names, (n) => n.includes('a.txt'));
  });

  await t.test('every page, view and dialog opens', async () => {
    for (const p of ['home:', 'mac:', 'gallery:', 'trash:']) { await page.evaluate((l) => window.app.go(l), p); await until(() => page.evaluate(() => window.app.tab.loc), same(p)); }
    await go(at('Photos'));
    for (let i = 1; i <= 8; i++) { await key(`Control+Shift+${i}`); await until(() => page.locator('.item').count()); await item('Photo 1.png').click(); }
    assert.equal(new Set([await mode()]).size, 1);
    await item('Photo 1.png').click();
    for (const c of ['properties', 'settings', 'shortcuts']) {
      await run(c); await page.locator('.dialog').first().waitFor();
      await key('Escape'); await page.locator('.dialog').first().waitFor({ state: 'detached' });
    }
    await page.evaluate(() => window.app.set({ theme: 'dark' }));
  });

  assert.deepEqual(x.errors, []);
});

test('the advice on the Home page can be closed for good', async (t) => {
  const x = await start(t), { page, shot } = x, tips = () => page.locator('.tip > div > b').allInnerTexts();
  await until(tips, same(['Getting started'])); await shot('home');
  await page.getByRole('button', { name: 'Got it' }).click(); await until(tips, same([]));
  await x.go(x.at('Docs')); await page.evaluate(() => window.app.go('home:')); await until(() => page.locator('.page').count());
  assert.deepEqual(await tips(), []);
  // As on a Mac that hides the Trash.
  await x.app.evaluate(async (_e) => { const fs = process.getBuiltinModule('node:fs/promises'); fs.readdir = async () => { throw Object.assign(new Error('no'), { code: 'EPERM' }); }; });
  await page.evaluate(() => window.app.show()); await until(tips, same(['One permission is missing'])); await shot('home-permission');
  // Drawn again, it is there at once and pushes nothing away. F6 goes to the folders below it.
  assert.equal(await page.evaluate(() => { window.app.show(); return document.querySelectorAll('.tip').length; }), 1);
  await page.locator('#sidebar .node.on').focus(); await page.keyboard.press('F6');
  assert.equal(await page.evaluate(() => document.activeElement.className), 'card');
  await page.locator('.tip .twist').click(); await until(tips, same([]));
  assert.deepEqual(x.errors, []);
});

test('the Home page keeps its place when it is drawn again', async (t) => {
  const { page, at } = await start(t);
  const recents = Array.from({ length: 30 }, (_, i) => ({ path: at('Docs', `r${i}.txt`), at: Date.now() }));
  for (const r of recents) fs.writeFileSync(r.path, 'x');
  await page.evaluate((r) => window.app.set({ recents: r }), recents);
  await until(() => page.locator('.recent').count(), same(30));
  const top = () => page.evaluate(() => window.app.page.el.scrollTop);
  await page.evaluate(() => { window.app.page.el.scrollTop = 300; }); assert.equal(await top(), 300);
  await page.evaluate(() => window.app.refresh()); assert.equal(await top(), 300);
  fs.rmSync(recents[29].path); await page.evaluate(() => window.app.refresh());
  await until(() => page.locator('.recent').count(), same(29)); assert.equal(await top(), 300);
});

test('the user guide opens from the menu bar, also in a viewer and without a window', async (t) => {
  const { app, page, go, at, item } = await start(t);
  await app.evaluate(({ shell }) => { globalThis.opened = []; shell.openExternal = async (u) => { globalThis.opened.push(u); }; });
  const click = () => app.evaluate(({ Menu, BrowserWindow }) => {
    const find = (m) => m.items.flatMap((i) => (i.submenu ? find(i.submenu) : [i])), guide = find(Menu.getApplicationMenu()).find((i) => i.label === 'User Guide');
    guide.click(undefined, BrowserWindow.getFocusedWindow() || undefined); return globalThis.opened.length;
  });
  assert.equal(await click(), 1);
  await go(at('Photos')); const opened = app.waitForEvent('window'); await item('Photo 3.png').dblclick(); await (await opened).locator('#count').waitFor();
  assert.equal(await click(), 2);
  assert.match(await app.evaluate(() => globalThis.opened[1]), /USER_GUIDE/);
  assert.deepEqual(await page.evaluate(() => window.app.tab.loc), at('Photos'));
});

test('settings and places in the menu bar work from a viewer and without a file window', async (t) => {
  const { app, page, go, at, item } = await start(t);
  const pick = (label) => app.evaluate(({ Menu, BrowserWindow }, name) => {
    const find = (m) => m.items.flatMap((i) => (i.submenu ? find(i.submenu) : [i]));
    find(Menu.getApplicationMenu()).find((i) => i.label === name).click(undefined, BrowserWindow.getAllWindows().find((w) => w.webContents.getURL().includes('viewer')));
  }, label);
  await go(at('Photos')); let opened = app.waitForEvent('window'); await item('Photo 3.png').dblclick(); await (await opened).locator('#count').waitFor();
  await pick('Settings…'); await page.getByRole('heading', { name: 'Appearance' }).waitFor(); await page.keyboard.press('Escape');
  await page.close();
  opened = app.waitForEvent('window'); await pick('Keyboard Shortcuts'); const fresh = await opened;
  await fresh.getByText('Copy, cut, paste').waitFor(); await fresh.keyboard.press('Escape');
  await pick('Gallery'); await fresh.waitForFunction(() => window.app.tab.loc === 'gallery:');
});

test('files and folders that other apps hand over open in a window of their own', async (t) => {
  const { app, at } = await start(t);
  const hand = async (p) => { const opened = app.waitForEvent('window'); await app.evaluate(({ app: a }, x) => { a.emit('open-file', { preventDefault() {} }, x); }, p); return opened; };
  let w = await hand(at('Docs/b.txt'));
  await w.waitForFunction((p) => window.app?.tab?.loc === p && window.app.selection()[0]?.name === 'b.txt', at('Docs'));
  w = await hand(at('Photos')); await w.waitForFunction((p) => window.app?.tab?.loc === p && window.app.tab.loaded, at('Photos'));
  // macOS hands over é and й as two characters, though the disk has one.
  const file = at('Café'.normalize('NFC'), 'Мой файл.txt'.normalize('NFC')); fs.mkdirSync(path.dirname(file)); fs.writeFileSync(file, 'x');
  const found = (p) => p.waitForFunction((f) => window.app?.selection()[0]?.path === f, file);
  w = await hand(file.normalize('NFD')); await found(w);
  await w.evaluate((p) => { window.app.go('home:'); return window.app.navBar.accept(p); }, file.normalize('NFD')); await found(w);
});

test('tabs come back after a restart', async (t) => {
  const { page } = await start(t, { restoreTabs: true, session: [{ loc: 'mac:', active: true }, { loc: 'home:' }] });
  assert.equal(await page.evaluate(() => window.app.tabs.length), 2);
});

test('a viewer can show a file’s folder after the file window is closed', async (t) => {
  const { app, page, go, at, item } = await start(t);
  await go(at('Photos'));
  const opened = app.waitForEvent('window'); await item('Photo 3.png').dblclick();
  const v = await opened; await v.locator('#count').waitFor();
  await page.close();
  const again = app.waitForEvent('window'); await v.getByRole('button', { name: 'Open file location' }).click();
  const w = await again;
  await until(() => w.evaluate(() => window.app?.selection?.().map((e) => e.path)).catch(() => null), same([at('Photos/Photo 3.png')]));
});
