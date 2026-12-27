// Checks the parts that only exist on macOS. Skipped elsewhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as mac from '../../src/main/mac.js';

test('macOS', { skip: !mac.isMac && 'needs macOS' }, async (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'exploraa-mac-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'Ünïcode "quoted" file.txt'), second = path.join(dir, 'b.txt');
  fs.writeFileSync(file, 'hello'); fs.writeFileSync(second, 'b');
  const nfc = (list) => list.map((p) => p.normalize('NFC')).sort();

  await t.test('puts files on the clipboard and reads them back', async () => {
    const count = await mac.writeFileClipboard([file, second, dir]);
    const got = await mac.readFileClipboard();
    assert.deepEqual(nfc(got.files), nfc([file, second, dir]));
    assert.equal(got.count, count);
  });

  await t.test('text on the clipboard is not taken for files', async () => {
    execFileSync('/usr/bin/pbcopy', { input: '/etc/hosts' });
    assert.deepEqual((await mac.readFileClipboard()).files, []);
    await mac.writeFileClipboard([file, second]);
  });

  await t.test('Finder sees the copied files too', () => {
    assert.match(execFileSync('/usr/bin/osascript', ['-e', 'clipboard info'], { encoding: 'utf8' }), /furl/);
  });

  await t.test('lists apps that can open a file', async () => {
    const apps = await mac.appsFor(file);
    assert.ok(apps.length, 'no apps found');
    assert.ok(apps.some((a) => /TextEdit/.test(JSON.stringify(a))), JSON.stringify(apps).slice(0, 400));
  });

  await t.test('opens a file with a chosen app', async () => {
    await mac.openWith('/System/Applications/TextEdit.app', [second]);
    execFileSync('/usr/bin/pkill', ['-x', 'TextEdit']);
  });

  await t.test('zips and unzips, keeping names', async () => {
    for (const [i, files] of [[1, [file]], [2, [file, second]]]) {
      const zip = path.join(dir, `z${i}.zip`), out = path.join(dir, `out${i}`);
      await mac.compress(files, zip); await mac.extract(zip, out);
      const found = fs.readdirSync(out, { recursive: true }).map((n) => path.basename(n).normalize('NFC'));
      for (const f of files) assert.ok(found.includes(path.basename(f).normalize('NFC')), `${found}`);
    }
  });

  await t.test('finds disks and the usual folders', async () => {
    const drives = await mac.listDrives();
    assert.ok(drives.length && drives.every((d) => d.path && d.name), JSON.stringify(drives));
    assert.ok(Object.values(await mac.knownFolders()).length);
  });
});
