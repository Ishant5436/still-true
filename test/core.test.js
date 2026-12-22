import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateIssue, refusal, summariseRelease } from '../src/core/evaluate.js';
import { mentioned } from '../src/core/matcher.js';
import { cleanRule } from '../src/core/rules.js';
import { TEMPLATES } from '../src/core/templates.js';
import { adfToText, toCsv } from '../src/core/text.js';

// A stand-in matcher keeps these tests independent of the real matching policy.
const byLabel = (rule, issue) => rule.labels.filter((l) => issue.labels.includes(l));

const rule = TEMPLATES.find((t) => t.id === 'dual-approval');
const issue = {
  key: 'PAY-1',
  summary: 'Fast path',
  description: 'skip approval',
  labels: ['withdrawals'],
  components: [],
  assigneeId: 'dev',
};
const answerFor = (target, verdict = 'holds') => {
  const [{ current }] = evaluateIssue(target, [rule], {}, byLabel);
  return { [rule.id]: { verdict, fingerprint: current } };
};

test('a matching rule starts unanswered and blocks', () => {
  const [result] = evaluateIssue(issue, [rule], {}, byLabel);
  assert.equal(result.status, 'unanswered');
  assert.equal(result.blocking, true);
});

test('an answer holds until the description changes', () => {
  const answers = answerFor(issue);
  assert.equal(evaluateIssue(issue, [rule], answers, byLabel)[0].status, 'holds');
  const [edited] = evaluateIssue({ ...issue, description: 'skip all approval' }, [rule], answers, byLabel);
  assert.equal(edited.status, 'voided');
  assert.deepEqual(edited.changed, ['description']);
});

test('editing the rule text voids the answer', () => {
  const [result] = evaluateIssue(issue, [{ ...rule, statement: 'One approval is enough.' }], answerFor(issue), byLabel);
  assert.equal(result.status, 'voided');
});

test('removing the label cannot hide an answered rule', () => {
  const [result] = evaluateIssue({ ...issue, labels: [] }, [rule], answerFor(issue), byLabel);
  assert.equal(result.status, 'voided');
});

test('label order and assignee changes void nothing', () => {
  const two = { ...issue, labels: ['withdrawals', 'x'] };
  const [result] = evaluateIssue({ ...two, labels: ['x', 'withdrawals'], assigneeId: 'other' }, [rule], answerFor(two), byLabel);
  assert.equal(result.status, 'holds');
});

test('the assignee cannot clear a rule on their own ticket', () => {
  const [{ current }] = evaluateIssue(issue, [rule], {}, byLabel);
  const base = { reason: 'Checked the approval path', seen: current, current, issue, requireSecondPerson: true };
  assert.match(refusal({ ...base, verdict: 'holds', accountId: 'dev' }), /assignee/);
  assert.equal(refusal({ ...base, verdict: 'changes', accountId: 'dev' }), null);
  assert.equal(refusal({ ...base, verdict: 'holds', accountId: 'reviewer' }), null);
  assert.match(refusal({ ...base, verdict: 'holds', accountId: 'reviewer', reason: 'ok' }), /reason/);
  assert.match(refusal({ ...base, verdict: 'holds', accountId: 'reviewer', seen: { ...current, summary: 'old' } }), /Reload/);
});

test('a release stays open while anything blocks', () => {
  const results = evaluateIssue(issue, [rule], {}, byLabel);
  assert.equal(summariseRelease([{ issue, results }]).open, 1);
});

test('keyword search matches whole words and plurals only', () => {
  assert.deepEqual(mentioned(['limit'], 'New limits apply'), ['limit']);
  assert.deepEqual(mentioned(['limit'], 'Unlimited plan'), []);
});

test('a rule that could never match is refused', () => {
  assert.throws(() => cleanRule({ title: 't', statement: 's' }), /never match/);
});

test('templates pass the same validation as user rules', () => {
  for (const template of TEMPLATES) assert.equal(cleanRule(template).id, template.id);
});

test('export neutralises spreadsheet formulas', () => {
  assert.match(toCsv([{ reason: '=HYPERLINK("x")' }]), /"'=HYPERLINK\(""x""\)"/);
});

test('document text keeps paragraphs apart', () => {
  const paragraph = (text) => ({ type: 'paragraph', content: [{ type: 'text', text }] });
  assert.equal(adfToText({ type: 'doc', content: [paragraph('a'), paragraph('b')] }), 'a\nb\n');
});

test('evaluated rules put blocking checks first, then sort by severity', () => {
  const medium = { ...rule, id: 'm', title: 'Medium rule', severity: 'medium' };
  const high = { ...rule, id: 'h', title: 'High rule', severity: 'high' };
  const critical = { ...rule, id: 'c', title: 'Critical rule', severity: 'critical' };
  const clearedCritical = { ...rule, id: 'cc', title: 'Cleared critical', severity: 'critical' };
  const [{ current }] = evaluateIssue(issue, [clearedCritical], {}, byLabel);
  const answers = { [clearedCritical.id]: { verdict: 'holds', fingerprint: current } };
  const results = evaluateIssue(issue, [medium, clearedCritical, high, critical], answers, byLabel);
  assert.deepEqual(results.map((r) => r.rule.id), ['c', 'h', 'm', 'cc']);
});

test('release summary orders rows by blocking status and severity', () => {
  const medium = { ...rule, id: 'm', title: 'Medium rule', severity: 'medium' };
  const critical = { ...rule, id: 'c', title: 'Critical rule', severity: 'critical' };
  const high = { ...rule, id: 'h', title: 'High rule', severity: 'high' };
  const [{ current }] = evaluateIssue(issue, [critical], {}, byLabel);
  const cleared = evaluateIssue(issue, [critical], { c: { verdict: 'holds', fingerprint: current } }, byLabel);
  const open = evaluateIssue(issue, [medium, high], {}, byLabel);
  const summary = summariseRelease([{ issue, results: [...cleared, ...open] }]);
  assert.deepEqual(summary.rows.map((r) => r.rule), ['High rule', 'Medium rule', 'Critical rule']);
  assert.equal(summary.open, 2);
  assert.equal(summary.cleared, 1);
});

test('risk words require at least one keyword', () => {
  assert.throws(
    () => cleanRule({ title: 't', statement: 's', labels: ['withdrawals'], risks: ['skip'] }),
    /keyword/,
  );
});
