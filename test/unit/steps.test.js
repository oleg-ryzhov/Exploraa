import test from 'node:test';
import assert from 'node:assert/strict';
import { stepper } from '../../src/renderer/dom.js';

/** Feeds movements one after another, `gap` ms apart, and gives the steps they led to. */
const feed = (turn, sizes, { from = 0, gap = 8 } = {}) => sizes.map((s, i) => turn(s, from + i * gap)).filter(Boolean);
// The finger speeds up and slows down; then macOS lets the movement fade for more than a second.
const swipe = [2, 6, 14, 26, 40, 52, 58, 55, 50, ...Array.from({ length: 160 }, (_, i) => Math.round(48 * 0.97 ** i) || 1)];

test('one swipe is one step, however long it fades', () => {
  assert.deepEqual(feed(stepper(60, 500), swipe), [1]);
  assert.deepEqual(feed(stepper(30, 250), swipe.map((s) => -s)), [-1]);
  // Two movements now and then arrive as one.
  assert.deepEqual(feed(stepper(60, 500), swipe.map((s, i) => (i > 9 && i % 5 === 0 ? s * 2 : s))), [1]);
});

test('a second swipe counts, after a pause, during the fading and the other way', () => {
  const turn = stepper(60, 500), part = swipe.slice(0, 80);
  assert.deepEqual(feed(turn, part), [1]);
  assert.deepEqual(feed(turn, part, { from: 80 * 8 }), [1]);
  assert.deepEqual(feed(turn, part.map((s) => -s), { from: 160 * 8 }), [-1]);
  assert.deepEqual(feed(turn, part, { from: 5000 }), [1]);
});

test('a mouse wheel moves one step per notch', () => {
  assert.deepEqual(feed(stepper(40, 250), [120, 120, 120, -120], { gap: 260 }), [1, 1, 1, -1]);
  assert.equal(feed(stepper(40, 250), Array(40).fill(120), { gap: 50 }).length, 7, 'turned fast, about four a second');
});

test('a movement too small to mean anything does nothing', () => {
  assert.deepEqual(feed(stepper(60, 500), [5, -4, 6, 0, 3]), []);
});
