import assert from 'node:assert/strict';
import { test } from 'node:test';
import { evaluateIssue, refusal, summariseRelease } from '../src/core/evaluate.js';
import { mentioned } from '../src/core/matcher.js';
import { cleanRule } from '../src/core/rules.js';
import { TEMPLATES } from '../src/core/templates.js';
import { adfToText, isQuoteFrom, toCsv } from '../src/core/text.js';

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

test('a quote counts only when its words stand together in the text', () => {
  const text = "One support agent presses a button,\nand the funds go to the customer's bank.";
  for (const quote of ['one support agent', 'PRESSES A BUTTON AND the funds', '\u201cthe customer\u2019s bank.\u201d']) {
    assert.ok(isQuoteFrom(quote, text), quote);
  }
  for (const quote of ['', 'button', 'one agent presses', 'the funds go to the bank', 'port agent presses', null]) {
    assert.ok(!isQuoteFrom(quote, text), String(quote));
  }
});
