// The contract for ruleApplies.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mentioned, ruleApplies } from '../src/core/matcher.js';
import { SAMPLE_ISSUES } from '../src/core/sample.js';
import { scopeOf } from '../src/core/fingerprint.js';
import { cleanRule } from '../src/core/rules.js';
import { TEMPLATES } from '../src/core/templates.js';
import { CASES } from './matching-cases.js';

const dualApproval = TEMPLATES.find((t) => t.id === 'dual-approval');
const sample = (start) => ({ components: [], ...SAMPLE_ISSUES.find((i) => i.summary.startsWith(start)) });

test('a shared label is enough, and the reason says which', () => {
  const reasons = ruleApplies(dualApproval, { summary: 'x', description: '', labels: ['Payouts'], components: [] });
  assert.ok(reasons.length > 0);
  assert.match(reasons.join(' '), /payouts/i);
});

test('an unrelated ticket matches nothing', () => {
  for (const template of TEMPLATES) assert.deepEqual(ruleApplies(template, sample('Update the footer')), []);
});

test('the demo withdrawal ticket is caught by dual approval', () => {
  assert.ok(ruleApplies(dualApproval, sample('Add a fast path')).length > 0);
});

// Splitting one large withdrawal into many small ones gets around the fast path.
test('the demo withdrawal ticket is also caught by the limits rule', () => {
  const limits = TEMPLATES.find((t) => t.id === 'aggregate-limits');
  assert.ok(ruleApplies(limits, sample('Add a fast path')).length > 0);
});

// The real near-miss: the text says "balance", but the ticket only draws a chart.
// This case takes a position: one keyword alone is not enough. If you would rather
// flag it, turn this assertion around. That is your call.
test('a single passing keyword does not flag a read-only chart', () => {
  const auditTrail = TEMPLATES.find((t) => t.id === 'audit-trail');
  assert.deepEqual(ruleApplies(auditTrail, sample('Show balance history')), []);
});

// If this fails, the sample no longer shows what the agent is for.
test('one sample issue breaks a rule without using any of its words', () => {
  for (const template of TEMPLATES) assert.deepEqual(ruleApplies(template, sample('Cash out an account')), []);
});

const byWords = (...keywords) => ({ labels: [], components: [], keywords });
const says = (summary) => ({ summary, description: '', labels: [], components: [] });

test('two different keywords are enough without a label', () => {
  assert.equal(ruleApplies(byWords('retry', 'webhook', 'refund'), says('Retry the webhook')).length, 2);
});

test('singular and plural count as one keyword', () => {
  assert.deepEqual(ruleApplies(byWords('payout', 'payouts', 'refund'), says('Show payouts')), []);
});

test('a rule with a single keyword can still match', () => {
  assert.deepEqual(ruleApplies(byWords('escrow'), says('Release escrow early')), ['mentions "escrow"']);
});

const pair = { labels: [], components: [], keywords: ['balance', 'ledger'], risks: ['delete', 'edit'] };

test('with risk words, a rule needs one keyword and one risk word', () => {
  assert.deepEqual(ruleApplies(pair, says('Delete old ledger rows')), ['mentions "ledger"', 'mentions "delete"']);
  assert.deepEqual(ruleApplies(pair, says('Show the ledger balance')), []);
  assert.deepEqual(ruleApplies(pair, says('Delete or edit a comment')), []);
});

test('one word cannot be both the keyword and the risk word', () => {
  const same = { ...pair, keywords: ['transfer'], risks: ['transfers', 'skip'] };
  assert.deepEqual(ruleApplies(same, says('Transfer form is slow')), []);
});

test('keyword and risk word must be close: same sentence, or one in the summary', () => {
  const issue = (summary, description) => ({ ...says(summary), description });
  assert.deepEqual(ruleApplies(pair, issue('Tidy up', 'Shows the balance. Users can delete a comment.')), []);
  assert.ok(ruleApplies(pair, issue('Tidy up', 'Admins can delete a ledger row.')).length);
  assert.ok(ruleApplies(pair, issue('Ledger page', 'New layout. Admins can delete rows.')).length);
});

test('a keyword also finds its other word forms', () => {
  const finds = (word, text) => assert.deepEqual(mentioned([word], text), [word], `${word} in ${text}`);
  finds('retry', 'It retries, retried and is retrying');
  finds('retry', 'Retrying now');
  finds('approve', 'Auto-approved');
  finds('reconcile', 'when reconciling');
  finds('skip', 'was skipped');
  finds('run again', 'It runs again');
  assert.deepEqual(mentioned(['custom'], 'customer'), []);
  assert.deepEqual(mentioned(['use'], 'user'), []);
});

test('word forms count as one keyword', () => {
  assert.deepEqual(ruleApplies(byWords('approve', 'approved', 'refund'), says('Approved, then approve')), []);
});

test('risk words need a keyword to go with', () => {
  assert.throws(() => cleanRule({ title: 't', statement: 's', labels: 'x', risks: 'delete' }), /keyword/);
  assert.deepEqual(cleanRule({ title: 't', statement: 's', keywords: 'a', risks: 'b, c' }).risks, ['b', 'c']);
});

test('what a saved rule without risk words matches on keeps its id', () => {
  const old = { labels: ['a'], components: [], keywords: ['b'] };
  assert.equal(scopeOf(old), scopeOf({ ...old, risks: [] }));
  assert.notEqual(scopeOf(old), scopeOf({ ...old, risks: ['c'] }));
});

// Finance issues written without labels. The bar is set below today's result on purpose:
// it catches a real drop, not every change of a word.
test('the ready-made rules find unlabelled finance issues and leave ordinary work alone', () => {
  const idsFor = (issue) =>
    TEMPLATES.filter((rule) => ruleApplies(rule, { labels: [], components: [], ...issue }).length).map((rule) => rule.id);
  const risky = CASES.filter((c) => c.must.length);
  const harmless = CASES.filter((c) => !c.must.length);
  const missed = risky.filter((c) => !c.must.every((id) => idsFor(c).includes(id))).map((c) => c.summary);
  const flagged = harmless.filter((c) => idsFor(c).length).map((c) => c.summary);
  assert.ok(missed.length <= risky.length * 0.2, `missed: ${missed.join('; ')}`);
  assert.ok(flagged.length <= 3, `flagged: ${flagged.join('; ')}`);
});
