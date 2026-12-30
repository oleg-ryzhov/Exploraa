// The two things that matter most: a preview pane of any size, and a viewer that
// opens every picture, video and song and moves between them with the arrow keys.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { start, until, same } from './helper.js';

const MEDIA = path.resolve(import.meta.dirname, '../media');
const isMac = process.platform === 'darwin';

/** A folder like the one a phone, a camera and an old computer leave behind. */
function family(x) {
  const dir = x.at('Family');
  fs.cpSync(MEDIA, dir, { recursive: true });
  for (const [from, to] of [[1, 'a first.png'], [4, 'e middle.png'], [9, 'z last.png']]) fs.copyFileSync(x.at('Photos', `Photo ${from}.png`), path.join(dir, to));
  fs.writeFileSync(path.join(dir, 'letter.txt'), 'Not media');
  if (isMac) for (const [kind, name] of [['heic', 'iphone photo.heic'], ['tiff', 'scan.tiff']]) execFileSync('/usr/bin/sips', ['-s', 'format', kind, x.at('Photos/Photo 5.png'), '--out', path.join(dir, name)], { stdio: 'ignore' });
  return dir;
}

/** What the viewer shows right now. A video counts as shown only if its picture is really there and time passes. */
const look = (v) => v.evaluate(() => {
  const name = document.title.split(' - ')[0].split(' – ')[0], m = document.querySelector('#stage video, #stage audio'), img = [...document.querySelectorAll('#stage > img')].find((i) => i.style.visibility !== 'hidden');
  if (document.getElementById('problem')) return { name, shows: 'problem' };
  if (!m) return { name, shows: img?.naturalWidth && document.querySelectorAll('#stage > img').length === 1 ? 'picture' : '' };
  if (m.currentTime < 0.2 || m.readyState < 2) return { name, shows: '', time: m.currentTime, ready: m.readyState, error: m.error?.message };
  if (m.tagName === 'AUDIO') return { name, shows: 'sound' };
  const c = new OffscreenCanvas(16, 12).getContext('2d'); c.drawImage(m, 0, 0, 16, 12);
  let bright; try { bright = c.getImageData(0, 0, 16, 12).data.filter((n, i) => i % 4 !== 3 && n > 60).length; } catch { bright = -1; }
  return { name, shows: m.videoWidth && bright ? 'video' : '', width: m.videoWidth, bright };
});
const KIND = { png: 'picture', heic: 'picture', tiff: 'picture', mp3: 'sound', wma: 'sound', aiff: 'sound', m4a: 'sound' };
const expected = (name) => (name === 'broken.mp4' ? 'problem' : KIND[name.split('.').at(-1)] || 'video');

test('the viewer', { timeout: 240000 }, async (t) => {
  const x = await start(t), { app, page, item, go } = x, dir = family(x);
  const open = async (act) => { const w = app.waitForEvent('window'); await act(); const v = await w; await v.locator('#count').waitFor(); return v; };
  const close = async (v) => { await v.keyboard.press('Escape').catch(() => {}); await until(() => v.isClosed()); };
  const count = (v) => v.locator('#count').innerText();
  const full = async (v) => [await (await app.browserWindow(v)).evaluate((b) => b.isFullScreen()), await v.evaluate(() => document.documentElement.classList.contains('fullscreen'))];
  const converting = () => page.evaluate(() => window.exploraa.call('converting').then((r) => r.value));
  await go(dir);
  // Media folders open like this on a Mac. On a small screen the list has to scroll.
  await page.evaluate(() => window.app.setView({ mode: 'l' }));
  const media = (await x.names()).filter((n) => n !== 'letter.txt');

  await t.test('photos and videos have a small picture in the folder, not a plain icon', async (s) => {
    const all = media.filter((n) => ['picture', 'video'].includes(expected(n))), got = [];
    for (const n of all) {
      got.push(await app.evaluate(async ({ net, nativeImage }, url) => {
        const res = await net.fetch(url), img = nativeImage.createFromBuffer(Buffer.from(await res.arrayBuffer())), b = img.toBitmap();
        return img.isEmpty() ? `nothing (${res.status})` : b[3] < 255 ? 'icon' : 'picture';
      }, `exploraa://thumb${path.join(dir, n).split('/').map(encodeURIComponent).join('/')}?s=192&v=test`));
    }
    s.diagnostic(all.map((n, i) => `${n}: ${got[i]}`).join('\n'));
    assert.deepEqual(got, all.map(() => 'picture'));
    if (isMac) await until(() => page.locator('#content img.photo').count(), (n) => n >= 6, 'the small pictures');
    await x.shot('folder');
  });

  await t.test('a video opens in a new window and plays', async () => {
    const v = await open(async () => { await x.find('clip.mp4'); await item('clip.mp4').dblclick(); });
    await until(() => look(v), (s) => s.shows === 'video', 'the video to play');
    assert.equal(await page.evaluate(() => window.app.tab.loc), dir);
    await x.shot('viewer-video', v);
    await close(v);
  });

  await t.test('a song opens in a new window and plays', async () => {
    const v = await open(async () => { await x.find('song.mp3'); await item('song.mp3').click(); await page.keyboard.press('Enter'); });
    await until(() => look(v), (s) => s.shows === 'sound', 'the song to play');
    await x.shot('viewer-song', v);
    await close(v);
  });

  await t.test('the arrow keys go through every file, both ways', async (s) => {
    const v = await open(async () => { await x.find(media[0]); await item(media[0]).dblclick(); }), seen = [];
    for (let i = 0; i < media.length; i++) {
      await until(() => count(v), same(`${i + 1} of ${media.length}`));
      const got = await until(() => look(v), (l) => l.shows, `${media[i]} to be shown`).catch((e) => ({ shows: e.message }));
      seen.push(`${media[i]}: ${got.shows}`);
      await x.shot(`viewer-${String(i + 1).padStart(2, '0')}-${media[i].replace(/\W/g, '-')}`, v);
      await v.keyboard.press('ArrowRight');
    }
    s.diagnostic(seen.join('\n'));
    assert.deepEqual(seen, media.map((n) => `${n}: ${expected(n)}`));
    assert.equal(await count(v), `${media.length} of ${media.length}`);
    for (let i = media.length - 1; i >= 1; i--) { await v.keyboard.press('ArrowLeft'); await until(() => count(v), same(`${i} of ${media.length}`)); }
    await until(() => look(v), (l) => l.shows === 'picture');
    await v.keyboard.press('ArrowDown'); await until(() => count(v), same(`2 of ${media.length}`));
    await v.keyboard.press('ArrowUp'); await until(() => count(v), same(`1 of ${media.length}`));
    await close(v);
  });

  await t.test('the arrow keys still move on after a click on the video or its controls', async () => {
    const v = await open(async () => { await x.find('clip.mp4'); await item('clip.mp4').dblclick(); }), n = media.indexOf('clip.mp4') + 1;
    await until(() => look(v), (s) => s.shows === 'video');
    const box = await v.locator('#stage video').boundingBox();
    for (const [dx, dy] of [[0.5, 0.4], [0.5, 1]]) {
      await v.mouse.click(box.x + box.width * dx, box.y + box.height * dy - (dy === 1 ? 22 : 0));
      await v.locator('#stage video').evaluate((m) => m.focus());
      await v.keyboard.press('ArrowRight'); await until(() => count(v), same(`${n + 1} of ${media.length}`));
      await v.keyboard.press('ArrowLeft'); await until(() => count(v), same(`${n} of ${media.length}`));
    }
    // The arrows on screen do the same.
    await v.mouse.move(box.x + box.width / 2, box.y + 60);
    await v.locator('.step').last().click(); await until(() => count(v), same(`${n + 1} of ${media.length}`));
    await close(v);
  });

  await t.test('converted videos can be paused and moved through, and stop when left', async () => {
    const v = await open(async () => { await x.find('windows.wmv'); await item('windows.wmv').dblclick(); }), m = v.locator('#stage video');
    await until(() => look(v), (s) => s.shows === 'video');
    const length = await m.evaluate((e) => e.duration);
    assert.ok(length > 2.5 && length < 3.6, `lasts ${length}`);
    await v.keyboard.press('Space'); await until(() => m.evaluate((e) => e.paused));
    await m.evaluate((e) => { e.currentTime = 2; }); await until(() => m.evaluate((e) => [e.seeking, e.readyState >= 2, Math.abs(e.currentTime - 2) < 0.3]), same([false, true, true]));
    await m.evaluate((e) => { e.currentTime = 0.5; }); await until(() => m.evaluate((e) => [e.seeking, e.readyState >= 2, Math.abs(e.currentTime - 0.5) < 0.3]), same([false, true, true]));
    await close(v);
    await until(converting, same(0), 'the converter to stop');
  });

  await t.test('only the chosen files, if several are selected', async () => {
    await x.find('clip.mp4'); await item('clip.mp4').click(); await x.find('song.mp3'); await item('song.mp3').click({ modifiers: ['ControlOrMeta'] });
    const v = await open(() => page.keyboard.press('Enter'));
    assert.match(await count(v), /of 2$/);
    await close(v);
  });

  await t.test('Escape leaves full screen first, then closes', async () => {
    const v = await open(async () => { await x.find('clip.mp4'); await item('clip.mp4').dblclick(); });
    await until(() => look(v), (s) => s.shows === 'video');
    await v.keyboard.press('F11'); await until(() => full(v), same([true, true]), 'full screen');
    await until(() => v.evaluate(() => [document.querySelector('#stage video').offsetHeight, innerHeight]), ([a, b]) => a === b, 'the video to fill the screen');
    await v.keyboard.press('ArrowRight'); await v.keyboard.press('ArrowLeft'); assert.deepEqual(await full(v), [true, true]);
    await v.keyboard.press('Escape'); await until(() => full(v), same([false, false]), 'the window to come back');
    assert.ok(!v.isClosed());
    // A double-click on the picture of a video does the same.
    const b = await v.locator('#stage video').boundingBox();
    await v.mouse.dblclick(b.x + b.width / 2, b.y + b.height / 3); await until(() => full(v), same([true, true]), 'full screen after a double-click');
    await v.keyboard.press('Escape'); await until(() => full(v), same([false, false]));
    await close(v);
  });

  await t.test('a slide show goes past a file it cannot show, and ends in a normal window', async () => {
    const v = await open(async () => { await x.find('broken.mp4'); await item('broken.mp4').dblclick(); }), n = media.indexOf('broken.mp4') + 1;
    await until(() => look(v), (s) => s.shows === 'problem');
    await v.keyboard.press('F5'); await until(() => full(v), same([true, true]), 'full screen');
    await until(() => count(v), (c) => c !== `${n} of ${media.length}`, 'the next file');
    await v.keyboard.press('Escape'); await until(() => full(v), same([false, false]), 'the window to come back');
    assert.ok(!v.isClosed());
    await close(v);
  });

  await t.test('the volume stays the same from file to file', async () => {
    const v = await open(async () => { await x.find('clip.mp4'); await item('clip.mp4').dblclick(); }), n = media.indexOf('clip.mp4') + 1;
    const sound = () => v.evaluate(() => { const m = document.querySelector('#stage video, #stage audio'); return m && [m.volume, m.muted]; });
    await until(() => look(v), (s) => s.shows === 'video');
    await v.locator('#stage video').evaluate((m) => { m.volume = 0.3; m.muted = true; });
    await until(sound, same([0.3, true]));
    await v.keyboard.press('ArrowRight'); await until(() => count(v), same(`${n + 1} of ${media.length}`));
    await v.keyboard.press('ArrowLeft'); await until(() => count(v), same(`${n} of ${media.length}`));
    await until(sound, same([0.3, true]), 'the same volume');
    await close(v);
    // A new viewer keeps the volume, but is never silent by surprise.
    const w = await open(() => page.keyboard.press('Enter'));
    await until(() => w.evaluate(() => { const m = document.querySelector('#stage video, #stage audio'); return m && [m.volume, m.muted]; }), same([0.3, false]));
    await w.locator('#stage video').evaluate((m) => { m.volume = 1; });
    await close(w);
  });

  await t.test('a second viewer stands next to the first, which stops playing', async () => {
    const v = await open(async () => { await x.find('clip.mp4'); await item('clip.mp4').dblclick(); });
    await until(() => look(v), (s) => s.shows === 'video');
    await v.locator('#stage video').evaluate((m) => { m.loop = true; });
    const w = await open(async () => { await x.find('song.mp3'); await item('song.mp3').dblclick(); });
    await until(() => v.locator('#stage video').evaluate((m) => m.paused), Boolean, 'the first one to pause');
    const place = async (p) => (await app.browserWindow(p)).evaluate((b) => b.getPosition().join());
    // On a screen no bigger than the viewer there is no room for a second place.
    const room = await (await app.browserWindow(w)).evaluate((b) => b.getBounds()), area = await app.evaluate(({ screen }) => screen.getPrimaryDisplay().workArea);
    if (room.width + 28 <= area.width || room.height + 28 <= area.height) assert.notEqual(await place(v), await place(w));
    await close(w); await close(v);
  });

  await t.test('shows where a file is', async () => {
    const v = await open(async () => { await x.find('song.mp3'); await item('song.mp3').dblclick(); });
    await x.go(x.at('Docs'));
    await v.getByRole('button', { name: 'Open file location' }).click();
    await until(() => page.evaluate(() => [window.app.tab.loc, ...window.app.selection().map((e) => e.name)]), same([dir, 'song.mp3']));
    await close(v);
  });

  await t.test('a film in two languages plays the one it is marked with', async () => {
    // The first sound track of this film is silent, the second is a tone and marked as the main one.
    const v = await open(async () => { await x.find('song.wma'); await item('song.wma').dblclick(); });
    await v.evaluate(() => { const real = window.fetch; window.asked = []; window.fetch = (u, o) => { window.asked.push(String(u)); return real(u, o); }; });
    await v.keyboard.press('ArrowRight');
    await until(() => look(v), (s) => s.name === 'two languages.mkv' && s.shows === 'video');
    const asked = await until(() => v.evaluate(() => window.asked.find((u) => u.includes('two%20languages'))));
    const loud = (url) => v.evaluate(async (u) => {
      const sound = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await (await fetch(u)).arrayBuffer());
      return sound.getChannelData(0).reduce((m, n) => Math.max(m, Math.abs(n)), 0) > 0.05;
    }, url);
    assert.equal(await loud(asked), true); assert.equal(await loud(asked.replace('&a=1', '&a=0')), false);
    await close(v);
  });

  await t.test('a deleted file comes back with Ctrl+Z', async () => {
    const v = await open(async () => { await x.find('e middle.png'); await item('e middle.png').dblclick(); }), n = media.indexOf('e middle.png') + 1;
    await until(() => look(v), (s) => s.shows === 'picture');
    await v.keyboard.press('Delete'); await until(() => fs.existsSync(path.join(dir, 'e middle.png')), same(false));
    await until(() => v.evaluate(() => document.title), (s) => s !== 'e middle.png');
    await v.keyboard.press('Control+z'); await until(() => fs.existsSync(path.join(dir, 'e middle.png')));
    await until(() => v.evaluate(() => document.title), same('e middle.png'));
    await until(() => count(v), same(`${n} of ${media.length}`));
    await close(v);
  });

  await t.test('the space bar does not press the Delete button again, and an arrow key may follow at once', async () => {
    const own = x.at('Own'), left = () => fs.readdirSync(own).sort(), numbers = [1, 2, 3, 4, 5, 6];
    fs.mkdirSync(own); for (const n of numbers) fs.copyFileSync(x.at('Photos', `Photo ${n}.png`), path.join(own, `${n}.png`));
    await go(own); const v = await open(() => item('1.png').dblclick()), title = () => v.evaluate(() => document.title);
    await v.getByRole('button', { name: 'Delete' }).click(); await until(title, same('2.png'));
    await v.keyboard.press('Space'); await until(title, same('3.png'));
    assert.deepEqual(left(), ['2.png', '3.png', '4.png', '5.png', '6.png']);
    // The Trash takes its time, and the arrow key doesn't wait for it.
    await app.evaluate(({ shell }) => { const real = shell.trashItem; shell.trashItem = async (p) => { await new Promise((r) => setTimeout(r, 400)); return real.call(shell, p); }; });
    await v.keyboard.press('Delete'); await v.keyboard.press('ArrowRight'); await until(title, same('4.png'));
    await until(() => v.locator('#count').innerText(), (s) => s.includes('3.png'));
    assert.deepEqual(await v.locator('#strip button').evaluateAll((b) => b.map((e) => e.title)), ['2.png', '4.png', '5.png', '6.png']);
    await until(() => count(v), same('2 of 4'), 'the message to give way to the count');
    await v.keyboard.press('ArrowLeft'); await until(title, same('2.png'));
    await v.keyboard.press('Control+z'); await until(title, same('3.png')); await until(() => count(v), same('2 of 5'));
    // An earlier message doesn't cut a later one short.
    await v.keyboard.press('Control+c'); await until(() => count(v), same('Copied')); await new Promise((r) => setTimeout(r, 1800));
    await v.keyboard.press('Control+c'); await new Promise((r) => setTimeout(r, 1400)); assert.equal(await count(v), 'Copied');
    await close(v); await go(dir);
  });

  assert.deepEqual(x.errors, []);
});

test('the preview pane', { timeout: 120000 }, async (t) => {
  const x = await start(t), { app, page, item, go, drag } = x, dir = family(x);
  const width = () => page.locator('#sidepane').evaluate((e) => e.offsetWidth);
  const pull = async (to) => { const b = await page.locator('#split-right').boundingBox(); await drag([b.x + b.width / 2, b.y + 300], [to, b.y + 300]); };
  const size = (w, h) => app.evaluate(({ BrowserWindow }, [a, b]) => { BrowserWindow.getAllWindows()[0].setContentSize(a, b); }, [w, h]);
  const inner = () => page.evaluate(() => innerWidth);
  const files = () => page.locator('#content').evaluate((e) => e.offsetWidth);
  await size(1200, 740); await until(inner, same(1200));
  await go(dir);

  await t.test('is there from the start and follows the mouse', async () => {
    await item('a first.png').click();
    await until(() => page.locator('#sidepane img').first().evaluate((i) => i.naturalWidth), Boolean);
    await x.shot('preview-start');
    const first = await width();
    await pull(620); const wide = await width();
    assert.ok(wide > first + 150 && Math.abs(1200 - 620 - wide) < 8, `${first} → ${wide}`);
    await x.shot('preview-wide');
    await pull(900); assert.ok(Math.abs(300 - await width()) < 8, `${await width()}`);
    await x.shot('preview-narrow');
  });

  await t.test('never swallows the files, and never disappears', async () => {
    await pull(5); assert.ok(await files() >= 240, `${await files()} left for the files`);
    await pull(1198); assert.ok(await width() >= 200);
    const b = await page.locator('#split-right').boundingBox();
    await page.mouse.dblclick(b.x + b.width / 2, b.y + 300); await until(width, same(340));
  });

  await t.test('resizes over a video, a song and text too', async () => {
    for (const [name, sel] of [['clip.mp4', 'video'], ['windows.wmv', 'video'], ['song.mp3', 'audio'], ['song.wma', 'audio'], ['letter.txt', 'pre']]) {
      await item(name).click(); await page.locator(`#sidepane ${sel}`).waitFor();
      if (sel !== 'pre') await until(() => page.locator(`#sidepane ${sel}`).evaluate((m) => m.readyState >= 1 && (m.tagName === 'AUDIO' || m.videoWidth > 0)), Boolean, `${name} in the pane`);
      await pull(700); assert.ok(Math.abs(500 - await width()) < 8, `${name}: wide ${await width()}`);
      if (sel !== 'pre') await x.shot(`preview-${name.replace('.', '-')}`);
      await pull(950); assert.ok(Math.abs(250 - await width()) < 8, `${name}: narrow ${await width()}`);
    }
  });

  await t.test('fits a small window and grows back with it', async () => {
    await pull(600); const wide = await width();
    await size(720, 600); await until(inner, same(720));
    await until(files, (n) => n >= 240, 'room for the files');
    assert.ok(await width() < wide);
    await size(1200, 740); await until(inner, same(1200)); await until(width, same(wide));
    await until(() => JSON.parse(fs.readFileSync(path.join(x.at('..'), 'data/settings.json'))).paneWidth, same(wide), 'the size to be saved');
  });

  await t.test('opens what it shows in a large window', async () => {
    await item('clip.mp4').click();
    const w = app.waitForEvent('window');
    await page.getByRole('button', { name: 'Open in a large window' }).click();
    const v = await w;
    await until(() => look(v), (s) => s.shows === 'video');
    await v.keyboard.press('Escape').catch(() => {});
  });

  assert.deepEqual(x.errors, []);
});

test('the preview pane keeps its size after a restart', async (t) => {
  const x = await start(t, { paneWidth: 480 });
  await x.go(x.at('Photos'));
  assert.equal(await x.page.locator('#sidepane').evaluate((e) => e.offsetWidth), 480);
});
