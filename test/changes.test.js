import assert from 'node:assert/strict';
import { test } from 'node:test';
import { editsSince, excerpt } from '../src/core/changes.js';

test('an excerpt keeps the words that differ, with a little context', () => {
  const start = 'word '.repeat(50);
  const { before, after } = excerpt(`${start}limit is 100 per day ${start}`, `${start}limit is 500 per day ${start}`);
  assert.match(before, /^\.\.\. .*limit is 100 per day.* \.\.\.$/);
  assert.match(after, /limit is 500 per day/);
  assert.ok(before.length < 120);
});

test('added and removed text', () => {
  assert.deepEqual(excerpt('', 'New text'), { before: '', after: 'New text' });
  assert.deepEqual(excerpt('Keep this. Drop this.', 'Keep this.'), { before: 'Keep this. Drop this.', after: 'Keep this.' });
});

test('a very long change is cut', () => {
  assert.ok(excerpt('', 'word '.repeat(500)).after.length <= 310);
});

test('edits that cancel out are left out', () => {
  const edits = [
    { at: 2, part: 'summary', from: 'A', to: 'B' },
    { at: 3, part: 'summary', from: 'B', to: 'A' },
    { at: 1, part: 'labels', from: 'old', to: 'older' },
  ];
  assert.deepEqual(editsSince(edits, 1, ['summary', 'labels']), []);
});
