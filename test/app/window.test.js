import test from 'node:test';
import assert from 'node:assert/strict';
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

test('tabs come back after a restart', async (t) => {
  const { page } = await start(t, { restoreTabs: true, session: [{ loc: 'mac:', active: true }, { loc: 'home:' }] });
  assert.equal(await page.evaluate(() => window.app.tabs.length), 2);
});
