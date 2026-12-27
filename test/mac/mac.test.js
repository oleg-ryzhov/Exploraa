// Checks the parts that only exist on macOS. Skipped elsewhere.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as mac from '../../src/main/mac.js';

// For a failure: what each way of writing leaves behind for the next program.
function compareWays(files) {
  const run = (body) => execFileSync('/usr/bin/osascript', ['-l', 'JavaScript', '-e', `ObjC.import('AppKit'); const pb = $.NSPasteboard.generalPasteboard, input = ${JSON.stringify(files)}; ${body}`], { encoding: 'utf8' }).trim();
  const urls = 'const a = $.NSMutableArray.array; for (const p of input) a.addObject($.NSURL.fileURLWithPath(p)); pb.clearContents; pb.writeObjects(a);';
  const ways = {
    addresses: urls,
    'addresses, then waiting': `${urls} $.NSRunLoop.currentRunLoop.runUntilDate($.NSDate.dateWithTimeIntervalSinceNow(0.5));`,
    items: "const a = $.NSMutableArray.array; for (const p of input) { const i = $.NSPasteboardItem.alloc.init; i.setStringForType($.NSURL.fileURLWithPath(p).absoluteString, 'public.file-url'); a.addObject(i); } pb.clearContents; pb.writeObjects(a);",
    list: "pb.declareTypesOwner($(['NSFilenamesPboardType']), $()); pb.setPropertyListForType($(input), 'NSFilenamesPboardType');",
  };
  const look = "const l = pb.propertyListForType('NSFilenamesPboardType'); `${pb.pasteboardItems.count} items, ${l.isNil() ? 0 : ObjC.deepUnwrap(l).length} names`";
  return Object.entries(ways).map(([name, body]) => { try { return `${name}: ${run(`${body} ${look}`)} -> ${run(look)}`; } catch (e) { return `${name}: ${e.message}`; } }).join('\n');
}

test('macOS', { skip: !mac.isMac && 'needs macOS' }, async (t) => {
  const dir = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'exploraa-mac-')));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'Ünïcode "quoted" file.txt'), second = path.join(dir, 'b.txt');
  fs.writeFileSync(file, 'hello'); fs.writeFileSync(second, 'b');
  const nfc = (list) => list.map((p) => p.normalize('NFC')).sort();

  await t.test('puts files on the clipboard and reads them back', async () => {
    const count = await mac.writeFileClipboard([file, second, dir]);
    const got = await mac.readFileClipboard();
    if (got.files.length !== 3) assert.fail(`${got.files.length} of 3 files\n${compareWays([file, second, dir])}`);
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
