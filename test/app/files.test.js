import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { start, until, same, read } from './helper.js';

test('working with files', async (t) => {
  const x = await start(t);
  const { page, key, item, go, at, names, selected, run } = x;

  await t.test('selects like Windows does', async () => {
    await go(at('Docs'));
    assert.deepEqual(await names(), ['Deep', 'a.txt', 'b.txt', 'c.txt']);
    await item('a.txt').click();
    await item('c.txt').click({ modifiers: ['Shift'] });
    assert.deepEqual(await selected(), ['a.txt', 'b.txt', 'c.txt']);
    await item('b.txt').click({ modifiers: ['Control'] });
    assert.deepEqual(await selected(), ['a.txt', 'c.txt']);
    await key('Control+a');
    assert.equal((await selected()).length, 4);
    await key('Home'); await key('ArrowDown');
    assert.deepEqual(await selected(), ['a.txt']);
    await page.keyboard.type('c');
    assert.deepEqual(await selected(), ['c.txt']);
  });

  await t.test('renames with F2 and undoes it', async () => {
    await key('F2');
    await page.keyboard.type('renamed'); await key('Enter');
    await until(names, same(['Deep', 'a.txt', 'b.txt', 'renamed.txt']));
    await key('Control+z');
    await until(names, same(['Deep', 'a.txt', 'b.txt', 'c.txt']));
  });

  await t.test('copies, and asks before replacing', async () => {
    await item('a.txt').click(); await key('Control+c');
    await until(() => page.evaluate(() => window.app.clip?.files?.length ?? 1));
    await go(at('Docs/Deep')); await key('Control+v');
    await until(() => read(at('Docs/Deep/a.txt')), (s) => s === 'apple');
    fs.writeFileSync(at('Docs/a.txt'), 'apple pie');
    await key('Control+v');
    await page.getByRole('button', { name: 'Replace', exact: true }).click();
    await until(() => read(at('Docs/Deep/a.txt')), (s) => s === 'apple pie');
    await until(() => page.evaluate(() => !document.querySelector('.job')), Boolean, 'the copy to finish');
    await key('Control+z');
    await until(() => read(at('Docs/Deep/a.txt')), (s) => s === 'apple', 'undo to bring back the replaced file');
  });

  await t.test('cuts and pastes', async () => {
    await go(at('Docs')); await item('b.txt').click(); await key('Control+x');
    await go(at('Docs/Deep')); await key('Control+v');
    await until(() => read(at('Docs/Deep/b.txt')) && !read(at('Docs/b.txt')));
  });

  await t.test('moves to the Trash and back', async () => {
    await go(at('Docs')); await item('c.txt').click(); await key('Delete');
    await until(() => !fs.existsSync(at('Docs/c.txt')));
    await until(names, same(['Deep', 'a.txt']));
    await key('Control+z');
    await until(() => read(at('Docs/c.txt')), (s) => s === 'c');
  });

  await t.test('makes folders, zips and unzips', async () => {
    await key('Control+Shift+n'); await page.keyboard.type('Fresh'); await key('Enter');
    await until(() => fs.existsSync(at('Docs/Fresh')));
    await item('Deep').click(); await run('compress');
    await until(() => fs.existsSync(at('Docs/Deep.zip')));
    await until(names, (n) => n.includes('Deep.zip'));
    await key('Escape'); await key('Escape');
    await item('Deep.zip').click(); await run('extract');
    await until(() => fs.readdirSync(at('Docs')).some((n) => /^Deep.+[^p]$/.test(n) && fs.existsSync(at('Docs', n, 'needle in here.txt')) || fs.existsSync(at('Docs', n, 'Deep', 'needle in here.txt'))));
  });

  await t.test('files dropped from another app are copied, its own are moved', async () => {
    const cdp = await page.context().newCDPSession(page), name = 'Caf\u00e9.txt';
    for (const d of ['Drop', 'From']) fs.mkdirSync(at(d));
    for (const n of ['other.txt', name]) fs.writeFileSync(at('From', n), n);
    await go(at('Drop'));
    // On a Mac the end of the first drag is never told, so its file is still on record when the next one comes.
    const dragged = (p) => page.evaluate(async (file) => (await import('exploraa://app/renderer/dnd.js')).begin({ dataTransfer: { setData() {}, setDragImage() {} } }, [file], false), p);
    const drop = async (file) => {
      const b = await page.locator('#content').boundingBox(), data = { items: [], files: [file], dragOperationsMask: 1 };
      for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: b.x + 200, y: b.y + b.height - 30, data });
    };
    await dragged(at('From', name)); await drop(at('From/other.txt'));
    await until(() => fs.existsSync(at('Drop/other.txt')));
    assert.ok(fs.existsSync(at('From/other.txt'))); assert.ok(!fs.existsSync(at('Drop', name)));
    await until(names, same(['other.txt']));
    await dragged(at('From', name)); await drop(at('From', name));
    await until(() => fs.existsSync(at('Drop', name)) && !fs.existsSync(at('From', name)), Boolean, 'the file to move');

    // On the Trash and on the sidebar the same holds: only what was dropped counts.
    const onto = async (place, data) => {
      const b = await page.locator(place).boundingBox();
      for (const type of ['dragEnter', 'dragOver', 'drop']) await cdp.send('Input.dispatchDragEvent', { type, x: b.x + b.width / 2, y: b.y + b.height - 6, data: { items: [], files: [], dragOperationsMask: 1, ...data } });
      await new Promise((r) => setTimeout(r, 400));
    };
    const bin = '#sidebar [data-loc="trash:"]', pins = await page.evaluate(() => window.app.settings.pinned.length);
    await dragged(at('Drop', name)); await onto(bin, { files: [at('From/other.txt')] });
    assert.ok(fs.existsSync(at('Drop', name)) && fs.existsSync(at('From/other.txt')));
    await dragged(at('Drop')); await onto('#sidebar', { files: [at('From')] });
    assert.equal(await page.evaluate(() => window.app.settings.pinned.length), pins);
    await dragged(at('Docs/a.txt')); await onto('#content', { items: [{ mimeType: 'text/plain', data: 'words' }] });
    assert.ok(fs.existsSync(at('Docs/a.txt')) && !fs.existsSync(at('Drop/a.txt')));

    // The label doesn't take a file from another app for the one dragged before.
    const b = await page.locator('#content').boundingBox(), spot = { x: b.x + 200, y: b.y + b.height - 30, data: { items: [], files: [at('From/other.txt')], dragOperationsMask: 1 } };
    await dragged(at('Docs/a.txt')); await page.evaluate(() => dispatchEvent(new Event('blur')));
    for (const type of ['dragEnter', 'dragOver']) await cdp.send('Input.dispatchDragEvent', { type, ...spot });
    assert.match(await page.locator('.drag-hint').innerText(), /^\+ Copy/);
    await cdp.send('Input.dispatchDragEvent', { type: 'dragCancel', ...spot });

    // Its own file still goes to the Trash, even if the window lost the focus on the way.
    await dragged(at('Drop', name)); await page.evaluate(() => dispatchEvent(new Event('blur')));
    await onto(bin, { files: [at('Drop', name)] });
    await until(() => !fs.existsSync(at('Drop', name)), Boolean, 'the file to go to the Trash');
    await go(at('Docs'));
  });

  await t.test('sees changes made by other apps', async () => {
    fs.writeFileSync(at('Docs/outside.txt'), '');
    await until(names, (n) => n.includes('outside.txt'));
  });

  assert.deepEqual(x.errors, []);
});
