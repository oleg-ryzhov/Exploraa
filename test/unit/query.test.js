import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery } from '../../src/shared/query.js';
import { extOf, kindOf, splitName, typeName } from '../../src/shared/types.js';

const now = new Date(2026, 5, 15, 12).getTime();
const file = (name, extra = {}) => ({ name, ext: extOf(name), isDir: false, size: 0, mtime: now, ...extra });
const hit = (q, ...a) => parseQuery(q, now)(file(...a));

test('words, phrases and accents', () => {
  assert.ok(hit('report 2024', 'Annual Report 2024.pdf'));
  assert.ok(!hit('"report 2024"', '2024 report.pdf'));
  assert.ok(hit('cafe', 'Café.txt'));
  assert.ok(hit('cafe', 'Cafe\u0301.txt'));
  assert.ok(!hit('   ', 'x'));
});
test('wildcards match the whole name and escape specials', () => {
  assert.ok(hit('*.jpg', 'a.JPG'));
  assert.ok(!hit('*.jpg', 'a.jpg.txt'));
  assert.ok(hit('img_??.png', 'IMG_01.png'));
  assert.ok(hit('a+(b)*', 'a+(b).txt'));
});
test('filters', () => {
  assert.ok(hit('ext:pdf,docx', 'a.docx'));
  assert.ok(hit('kind:photos', 'a.heic'));
  assert.ok(hit('kind:document', 'a.pdf'));
  assert.ok(hit('size:>1mb', 'a', { size: 2 ** 20 + 1 }));
  assert.ok(!hit('size:>1mb', 'a', { size: 2 ** 20 }));
  assert.ok(hit('date:today', 'a'));
  assert.ok(!hit('date:yesterday', 'a'));
  assert.ok(hit('date:2026-06', 'a'));
  assert.ok(hit('date:<2026-07-01', 'a'));
  assert.ok(!hit('date:>2026', 'a'));
});
test('unknown filters are searched as text', () => {
  assert.ok(hit('foo:bar', 'foo:bar.txt'));
  assert.ok(hit('size:huge', 'size:huge'));
});
test('types', () => {
  assert.equal(extOf('.gitignore'), '');
  assert.deepEqual(splitName('a.tar.gz'), ['a', '.tar.gz']);
  assert.deepEqual(splitName('v1.2', true), ['v1.2', '']);
  assert.equal(kindOf(file('x.mov')), 'video');
  assert.equal(typeName(file('x.xyz')), 'XYZ file');
});
