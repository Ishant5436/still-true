import assert from 'node:assert/strict';
import { test } from 'node:test';
import { newestOnly } from '../src/core/newest.js';

/** Starts a request that finishes only when the test says so. */
const start = (request, shown) => {
  const reply = Promise.withResolvers();
  const done = request(() => reply.promise, (outcome) => shown.push(outcome));
  return {
    answer: (data) => { reply.resolve(data); return done; },
    fail: (message) => { reply.reject(new Error(message)); return done; },
  };
};

test('a slow reply to an older request does not replace the newest one', async () => {
  const shown = [];
  const request = newestOnly();
  const wholeSpace = start(request, shown);
  const version = start(request, shown);
  await version.answer('version: not ready');
  await wholeSpace.answer('whole space: ready');
  assert.deepEqual(shown, [{ data: 'version: not ready' }]);
});

test('an older reply is not shown while the newest request is still running', async () => {
  const shown = [];
  const request = newestOnly();
  const older = start(request, shown);
  const newer = start(request, shown);
  await older.answer('old');
  assert.deepEqual(shown, []);
  await newer.answer('new');
  assert.deepEqual(shown, [{ data: 'new' }]);
});

test('an older request that fails late does not hide a good answer', async () => {
  const shown = [];
  const request = newestOnly();
  const older = start(request, shown);
  const newer = start(request, shown);
  await newer.answer('new');
  await older.fail('Timed out');
  assert.deepEqual(shown, [{ data: 'new' }]);
});

test('a failure of the newest request is reported', async () => {
  const shown = [];
  await start(newestOnly(), shown).fail('Jira did not answer');
  assert.deepEqual(shown, [{ error: 'Jira did not answer' }]);
});
