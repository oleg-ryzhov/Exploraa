import test from 'node:test';
import assert from 'node:assert/strict';
import { readProbe } from '../../src/main/convert.js';
import { isMedia, kindOf } from '../../src/shared/types.js';

test('reads what is inside a video or sound file', () => {
  assert.deepEqual(readProbe(`Input #0, asf, from 'file:x.wmv':
  Duration: 01:02:03.50, start: 0.000000, bitrate: 435 kb/s
  Stream #0:0(eng): Video: wmv2 (WMV2 / 0x32564D57), yuv420p, 320x240
  Stream #0:1: Audio: wmav2 (a[1][0][0] / 0x0161), 44100 Hz, mono`), { duration: 3723.5, video: 'wmv2', audio: 'wmav2' });
  assert.deepEqual(readProbe(`  Duration: 00:03:00.00, start
  Stream #0:0: Audio: mp3 (mp3float), 44100 Hz
  Stream #0:1: Video: mjpeg (Baseline), yuvj420p(pc), 600x600, 90k tbr (attached pic)`), { duration: 180, video: null, audio: 'mp3' }, 'a cover is not a video');
  assert.deepEqual(readProbe('  Duration: N/A, start: 0\n  Stream #0:0: Video: h264 (High), yuv420p'), { duration: 0, video: 'h264', audio: null });
  assert.equal(readProbe('x.mp4: Invalid data found when processing input'), null);
});

test('every kind of picture, video and sound opens in the viewer, and nothing else', () => {
  const file = (name) => ({ name, ext: name.split('.').at(-1).toLowerCase(), isDir: false });
  for (const n of ['a.jpg', 'a.HEIC', 'a.cr2', 'a.mov', 'a.avi', 'a.wmv', 'a.mts', 'a.mpg', 'a.3gp', 'a.vob', 'a.mp3', 'a.wma', 'a.aiff', 'a.m4b']) assert.ok(isMedia(file(n)), n);
  for (const n of ['a.txt', 'a.pdf', 'a.ts', 'a.zip', 'a']) assert.ok(!isMedia(file(n)), `${n} is ${kindOf(file(n))}`);
  assert.ok(!isMedia({ ...file('a.jpg'), broken: true }));
});
