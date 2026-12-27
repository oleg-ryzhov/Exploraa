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

  await t.test('sees changes made by other apps', async () => {
    fs.writeFileSync(at('Docs/outside.txt'), '');
    await until(names, (n) => n.includes('outside.txt'));
  });

  assert.deepEqual(x.errors, []);
});
