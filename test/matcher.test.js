// The contract for ruleApplies.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ruleApplies } from '../src/core/matcher.js';
import { SAMPLE_ISSUES } from '../src/core/sample.js';
import { TEMPLATES } from '../src/core/templates.js';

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
