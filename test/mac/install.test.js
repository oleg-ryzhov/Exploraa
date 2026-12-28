// Opens the app straight from its disk image, as people do, and lets it move itself to Applications.
// It changes the Applications folder, so it runs only on the build machines.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const image = process.env.EXPLORAA_DMG;
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const find = (dir) => { const n = fs.readdirSync(dir).find((f) => f.normalize('NFC') === 'Exploraá.app'); return n && path.join(dir, n); };
const running = (from) => { try { return execFileSync('/bin/ps', ['-axo', 'pid=,comm='], { encoding: 'utf8' }).split('\n').map((l) => l.trim()).filter((l) => l.normalize('NFC').includes(`${from}/Exploraá.app/Contents/MacOS/Exploraa`)).map((l) => +l.split(' ')[0]); } catch { return []; } };

test('moves itself to Applications and starts again there', { skip: !(process.platform === 'darwin' && process.env.CI && image) && 'only on the build machines', timeout: 90000 }, async (t) => {
  const out = execFileSync('/usr/bin/hdiutil', ['attach', '-nobrowse', image], { encoding: 'utf8' }), disk = /\/Volumes\/.+/.exec(out)[0].trim();
  t.after(() => { for (const p of running('/Applications')) process.kill(p); try { execFileSync('/usr/bin/hdiutil', ['detach', '-force', disk]); } catch { /* the runner is thrown away anyway */ } });
  assert.equal(find('/Applications'), undefined);
  const app = spawn(path.join(find(disk), 'Contents/MacOS/Exploraa'), [], { env: { ...process.env, EXPLORAA_TEST: 'move', EXPLORAA_DATA: fs.mkdtempSync(path.join(os.tmpdir(), 'exploraa-move-')) }, stdio: 'inherit' });
  const ended = new Promise((r) => app.on('exit', r));
  for (let i = 0; i < 120 && !running('/Applications').length; i++) await wait(500);
  assert.ok(find('/Applications'), 'it is in Applications');
  assert.ok(running('/Applications').length, 'it started again from there');
  await ended;
  execFileSync('/usr/bin/codesign', ['--verify', '--deep', '--strict', find('/Applications')]);
});
