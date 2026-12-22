// End to end through the resolvers, with Jira and Forge storage faked in memory.
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

// hidden: ids this person may not see. broken: keys Jira fails to answer for.
const jira = { admin: true, jiraAdmin: false, canEdit: true, down: false, appDown: false, created: 0, issues: new Map(), hidden: new Set(), broken: new Set(), history: new Map() };
const storage = new Map();
const batches = { down: false };
const used = { reads: 0, writes: 0 };

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(body) });
const find = (idOrKey) => [...jira.issues.values()].find((i) => i.id === idOrKey || i.key === idOrKey);

const requestJira = (asApp) => async (path, { method, body } = {}) => {
  const input = body && JSON.parse(body);
  if (jira.down || (asApp && jira.appDown)) return reply({}, 503);
  if (path.includes('mypermissions')) {
    const name = new URL(path, 'http://x').searchParams.get('permissions');
    const held = { ADMINISTER_PROJECTS: jira.admin, ADMINISTER: jira.jiraAdmin, EDIT_ISSUES: jira.canEdit }[name] ?? true;
    return reply({ permissions: { [name]: { havePermission: held } } });
  }
  if (path.includes('createmeta')) return reply({ issueTypes: [{ id: '1', name: 'Task', subtask: false }] });
  if (path === '/rest/api/3/issue' && method === 'POST') {
    // Jira never gives a deleted issue's number to another issue.
    const n = (jira.created += 1);
    const issue = { id: String(100 + n), key: `PAY-${n}`, fields: { ...input.fields, components: [], assignee: null } };
    jira.issues.set(issue.key, issue);
    return reply(issue, 201);
  }
  if (path.endsWith('/assignee')) return reply(null, 204);
  if (path.includes('search/jql')) return reply({ issues: [...jira.issues.values()].filter((i) => asApp || !jira.hidden.has(i.id)) });
  if (path.includes('/changelog')) {
    // One change per page, so that code which reads only the first page fails.
    const [id] = path.split('/issue/')[1].split('/');
    if (jira.broken.has(`${id}/changelog`)) return reply({}, 503);
    const all = jira.history.get(id) ?? [];
    const start = Number(new URL(path, 'http://x').searchParams.get('startAt'));
    return reply({ startAt: start, total: all.length, isLast: start + 1 >= all.length, values: all.slice(start, start + 1) });
  }
  const wanted = path.split('/issue/')[1].split('?')[0];
  if (jira.broken.has(wanted)) return reply({}, 503);
  return find(wanted) ? reply(find(wanted)) : reply({}, 404);
};

const atlassian = { reports: [], replies: [], down: false };

mock.module('@forge/api', {
  defaultExport: { asUser: () => ({ requestJira: requestJira(false) }), asApp: () => ({ requestJira: requestJira(true) }) },
  namedExports: {
    privacy: {
      reportPersonalData: async (accounts) => {
        if (atlassian.down) throw new Error('503');
        atlassian.reports.push(accounts);
        return atlassian.replies;
      },
    },
    route: (strings, ...values) => strings.reduce((out, s, i) => out + s + (i < values.length ? encodeURIComponent(values[i]) : ''), ''),
  },
});

// The documented limits of one batch call.
const checkBatch = (items) => {
  const keys = items.map((i) => i.key);
  assert.ok(keys.length > 0 && keys.length <= 25 && new Set(keys).size === keys.length, 'invalid batch');
  return keys;
};

mock.module('@forge/kvs', {
  namedExports: {
    WhereConditions: { beginsWith: (prefix) => prefix },
    kvs: {
      get: async (key) => ((used.reads += 1), structuredClone(storage.get(key))),
      set: async (key, value) => ((used.writes += 1), void storage.set(key, structuredClone(value))),
      batchGet: async (items) => {
        used.reads += 1;
        const keys = checkBatch(items);
        const failed = (key) => ({ key, error: batches.down ? { code: 'TOO_MANY_REQUESTS' } : { code: 'KEY_NOT_FOUND' } });
        const found = batches.down ? [] : keys.filter((key) => storage.has(key));
        return {
          successfulKeys: found.map((key) => ({ key, value: structuredClone(storage.get(key)) })),
          failedKeys: keys.filter((key) => !found.includes(key)).map(failed),
        };
      },
      batchSet: async (items) => {
        used.writes += 1;
        checkBatch(items);
        for (const { key, value } of items) storage.set(key, structuredClone(value));
        return { successfulKeys: items.map(({ key }) => ({ key })), failedKeys: [] };
      },
      query: () => {
        let prefix = '';
        let start = 0;
        // Pages of two, so that code which reads only the first page fails.
        const size = 2;
        const builder = {
          where: (_field, value) => ((prefix = value), builder),
          limit: () => builder,
          cursor: (value) => ((start = Number(value)), builder),
          getMany: async () => {
            const all = [...storage].filter(([k]) => k.startsWith(prefix)).map(([key, value]) => ({ key, value }));
            const end = start + size;
            return { results: structuredClone(all.slice(start, end)), nextCursor: end < all.length ? String(end) : undefined };
          },
        };
        return builder;
      },
    },
  },
});

// A label-only matcher, so these tests do not depend on the real matching policy.
const helpers = await import('../src/core/matcher.js');
mock.module('../src/core/matcher.js', {
  namedExports: { ...helpers, ruleApplies: (rule, issue) => helpers.shared(rule.labels, issue.labels) },
});

const { handler } = await import('../src/backend/resolvers.js');
const { getRulesForIssue, raiseRule } = await import('../src/backend/actions.js');
const { validateTransition } = await import('../src/backend/validator.js');
const { issueStatus, rememberRules } = await import('../src/backend/events.js');
const { reportAccounts } = await import('../src/backend/privacy.js');

const invoke = (functionKey, payload = {}, issueId = '101', accountId = 'reviewer') =>
  // Forge passes the signed-in person separately from what the browser sends.
  handler(
    { call: { functionKey, payload }, context: { extension: { project: { id: '10' }, issue: { id: issueId } } } },
    { principal: { accountId } },
  );
const data = async (...args) => {
  const response = await invoke(...args);
  assert.equal(response.error, undefined);
  return response.data;
};
const dual = async () => (await data('panel.load')).results.find((r) => r.rule.id === 'dual-approval');

test('a Jira administrator who is not a project administrator can open the rules', async () => {
  Object.assign(jira, { admin: false, jiraAdmin: true });
  assert.deepEqual((await data('settings.load')).rules, []);
  Object.assign(jira, { admin: true, jiraAdmin: false });
});

test('only an administrator can change rules', async () => {
  jira.admin = false;
  for (const name of ['settings.loadSample', 'settings.saveRule', 'settings.deleteRule', 'settings.export']) {
    assert.match((await invoke(name, { rule: {} })).error, /administrator/);
  }
  assert.equal(storage.size, 0);
  jira.admin = true;
});

test('sample data loads once', async () => {
  await data('settings.loadSample');
  await data('settings.loadSample');
  assert.equal(jira.issues.size, 6);
});

test('answer, edit, voided, answer again', async () => {
  let rule = await dual();
  assert.equal(rule.status, 'unanswered');
  const answer = { ruleId: rule.rule.id, verdict: 'holds', reason: 'Both approvals still required', seen: rule.current };
  await data('panel.answer', answer);
  assert.equal((await dual()).status, 'holds');

  find('101').fields.description.content[0].content[0].text = 'Skip every approval.';
  rule = await dual();
  assert.equal(rule.status, 'voided');
  assert.match((await invoke('panel.answer', answer)).error, /Reload/);
});

test('the release check and the audit record see the same state', async () => {
  const release = await data('release.check', { versionId: '' });
  assert.equal(release.checked, 6);
  assert.ok(release.open > 0);
  const { csv } = await data('settings.export');
  assert.match(csv, /"PAY-1","Dual approval for money leaving","holds"/);
});

test('the agent action reads by key and rejects anything else', async () => {
  const found = await getRulesForIssue({ issueKey: 'pay-1' }, {});
  const rule = found.rules.find((r) => r.title === 'Dual approval for money leaving');
  // The answer was voided above. An agent that sees the old "holds" reports the rule as safe.
  assert.equal(rule.status, 'voided');
  assert.equal(rule.needsAnswer, true);
  assert.deepEqual(rule.changedSinceAnswer, ['description']);
  assert.doesNotMatch(JSON.stringify(rule), /holds/);
  assert.ok((await getRulesForIssue({ issueKey: '../project' }, {})).error);
});

const DAY = 24 * 60 * 60 * 1000;
const later = (days) => new Date(Date.now() + days * DAY);

test('a failed report is tried again', async () => {
  atlassian.down = true;
  await assert.rejects(reportAccounts());
  atlassian.down = false;
  await reportAccounts();
  assert.equal(atlassian.reports.length, 1);
});

test('each person is reported once, with the oldest time the app stored them', async () => {
  const oldest = [...storage].filter(([k]) => k.startsWith('history:')).map(([, v]) => v.at).sort()[0];
  assert.deepEqual(atlassian.reports[0], [{ accountId: 'reviewer', updatedAt: oldest }]);
});

test('a redeploy does not report again within the week', async () => {
  await reportAccounts(later(1));
  assert.equal(atlassian.reports.length, 1);
});

test('the assignee cannot clear a rule on their own issue', async () => {
  find('101').fields.assignee = { accountId: 'worker' };
  const { rule, current } = await dual();
  const answer = { ruleId: rule.id, verdict: 'holds', reason: 'Checked it myself', seen: current };
  assert.match((await invoke('panel.answer', answer, '101', 'worker')).error, /You are the assignee/);
  assert.equal((await dual()).status, 'voided');
});

test('a closed account is erased and nothing else changes', async () => {
  const { rule, current } = await dual();
  await data('panel.answer', { ruleId: rule.id, verdict: 'holds', reason: 'Checked both approvers', seen: current }, '101', 'leaver');
  const before = await dual();
  const entries = (await data('settings.export')).count;

  atlassian.replies = [{ accountId: 'leaver', status: 'closed' }, { accountId: 'worker', status: 'closed' }, { accountId: 'reviewer', status: 'updated' }];
  await reportAccounts(later(7));
  atlassian.replies = [];

  const after = await dual();
  assert.equal(after.status, 'holds');
  assert.deepEqual(after.answer, { ...before.answer, accountId: 'former-user', assigneeId: 'former-user' });
  assert.doesNotMatch(JSON.stringify([...storage]), /leaver|worker/);
  const { csv, count } = await data('settings.export');
  assert.equal(count, entries);
  assert.match(csv, /"holds","Checked both approvers","former-user","former-user"/);
  assert.match(csv, /"reviewer"/);
});

test('an erased person is not reported again', async () => {
  const previous = later(21);
  await reportAccounts(previous);
  await reportAccounts(later(28));
  // Confirmed current by the previous report, so the age starts from that report.
  assert.deepEqual(atlassian.reports.at(-1), [{ accountId: 'reviewer', updatedAt: previous.toISOString() }]);
});

test('a Jira failure is an error, never an empty list of rules', async () => {
  jira.down = true;
  const response = await invoke('panel.load');
  assert.ok(response.error);
  assert.equal(response.data, undefined);
  jira.down = false;
});

const panel = async (issueId) => Object.fromEntries((await data('panel.load', {}, issueId)).results.map((r) => [r.rule.id, r]));
const openRules = async (key) =>
  (await data('release.check', { versionId: '' })).rows.filter((row) => row.key === key && row.blocking).map((row) => row.rule);
const relabel = (issueId, labels) => void (find(issueId).fields.labels = labels);

test('two people answering different rules at once both keep their answer', async () => {
  const { 'dual-approval': first, 'no-double-spend': second } = await panel('102');
  const answer = (result, verdict, who) =>
    data('panel.answer', { ruleId: result.rule.id, verdict, reason: 'Read the retry code path', seen: result.current }, '102', who);
  await answer(first, 'holds', 'p1');
  await Promise.all([answer(first, 'changes', 'p1'), answer(second, 'holds', 'p2')]);

  const after = await panel('102');
  assert.equal(after['dual-approval'].status, 'changes');
  assert.equal(after['no-double-spend'].status, 'holds');
});

test('a rule that was shown stays open after the issue is edited to avoid it', async () => {
  assert.deepEqual(await openRules('PAY-3'), ['Separation of duties']);
  relabel('103', []);
  assert.deepEqual(await openRules('PAY-3'), ['Separation of duties']);

  const { 'separation-of-duties': rule } = await panel('103');
  assert.deepEqual([rule.status, rule.reasons], ['unanswered', []]);
  await data('panel.answer', { ruleId: rule.rule.id, verdict: 'not_relevant', reason: 'The label was a mistake', seen: rule.current }, '103');
  assert.deepEqual(await openRules('PAY-3'), []);
});

test('an administrator who narrows a rule clears it from issues it no longer matches', async () => {
  relabel('104', ['ledger']);
  const { reconciliation } = await panel('104');
  relabel('104', ['account-page']);
  assert.ok((await panel('104')).reconciliation);
  await data('settings.saveRule', { rule: { ...reconciliation.rule, labels: ['settlement'] } });
  assert.equal((await panel('104')).reconciliation, undefined);
});

test('the agent action stores nothing', async () => {
  relabel('105', ['refunds']);
  const before = storage.size;
  assert.equal((await getRulesForIssue({ issueKey: 'PAY-5' }, {})).rules.length, 1);
  assert.equal(storage.size, before);
  relabel('105', ['website']);
});

test('a release with issues this person cannot see is never called complete', async () => {
  const check = () => data('release.check', { versionId: '' });
  assert.equal((await check()).hidden, false);

  jira.hidden.add('102');
  const partial = await check();
  jira.hidden.clear();
  assert.equal(partial.hidden, true);
  assert.equal(partial.checked, 5);
  assert.doesNotMatch(JSON.stringify(partial), /PAY-2|payout webhooks/);

  jira.appDown = true;
  assert.equal((await check()).hidden, true);
  jira.appDown = false;
});

test('a storage failure during the release check is an error', async () => {
  batches.down = true;
  const response = await invoke('release.check', { versionId: '' });
  batches.down = false;
  assert.match(response.error, /storage/i);
});

test('deleted sample issues are created again, and only those', async () => {
  jira.issues.delete('PAY-2');
  jira.broken.add('PAY-4');
  assert.ok((await invoke('settings.loadSample')).error);
  jira.broken.clear();

  const { keys } = await data('settings.loadSample');
  assert.deepEqual(keys, ['PAY-1', 'PAY-7', 'PAY-3', 'PAY-4', 'PAY-5', 'PAY-6']);
  assert.equal(jira.issues.size, 6);
});

const move = (key, modifiedFields) => validateTransition({ issue: { id: find(key)?.id, key }, modifiedFields });
const answerAll = async (issueId) => {
  for (const { rule, current } of Object.values(await panel(issueId))) {
    await data('panel.answer', { ruleId: rule.id, verdict: 'holds', reason: 'Read the code and tests', seen: current }, issueId);
  }
};

test('an issue with an open rule cannot be moved, and can once it is answered', async () => {
  relabel('103', ['refunds']);
  const refused = await move('PAY-3');
  assert.equal(refused.result, false);
  assert.match(refused.errorMessage, /Separation of duties/);
  await answerAll('103');
  assert.equal((await move('PAY-3')).result, true);
});

test('an issue that no rule concerns can be moved', async () => {
  assert.equal((await move('PAY-5')).result, true);
});

test('an edit made while moving the issue counts', async () => {
  const { description } = find('PAY-3').fields;
  // Jira may send a field that was on the screen but not changed.
  assert.equal((await move('PAY-3', { description, labels: ['refunds'] })).result, true);
  const edited = structuredClone(description);
  edited.content[0].content[0].text = 'Nobody needs to approve.';
  assert.match((await move('PAY-3', { description: edited })).errorMessage, /Separation of duties/);
});

test('a rule that blocked a move stays after the issue is edited to avoid it', async () => {
  relabel('105', ['settlement']);
  assert.equal((await move('PAY-5')).result, false);
  relabel('105', ['website']);
  assert.equal((await move('PAY-5')).result, false);
});

test('a move is refused when the rules cannot be checked', async () => {
  jira.appDown = true;
  const refused = await move('PAY-3');
  jira.appDown = false;
  assert.equal(refused.result, false);
  assert.match(refused.errorMessage, /could not be checked/);
});

test('a new issue can always be created', async () => {
  assert.equal((await validateTransition({ issue: {}, modifiedFields: {} })).result, true);
});

test('a voided answer shows the text before and after, from edits made since the answer', async () => {
  await answerAll('103');
  const edit = (at, fieldId, fromString, toString) => ({ created: at, items: [{ fieldId, fromString, toString }] });
  jira.history.set('103', [
    edit('2020-01-01T00:00:00.000+0000', 'description', 'Far too old', 'One person can open and approve a refund of 100.'),
    edit('2040-01-01T00:00:00.000+0000', 'description', 'One person can open and approve a refund of 100.', 'x'),
    edit('2040-01-01T00:01:00.000+0000', 'description', 'x', 'One person can open and approve a refund of 500.'),
    edit('2040-01-01T00:02:00.000+0000', 'assignee', 'Somebody', 'Somebody else'),
  ]);
  find('103').fields.description.content[0].content[0].text = 'One person can open and approve a refund of 500.';

  const { 'separation-of-duties': rule } = await panel('103');
  assert.equal(rule.status, 'voided');
  assert.equal(rule.edits.length, 1);
  assert.equal(rule.edits[0].part, 'description');
  assert.match(rule.edits[0].before, /100\.$/);
  assert.match(rule.edits[0].after, /500\.$/);
  const agent = (await getRulesForIssue({ issueKey: 'PAY-3' }, {})).rules.find((r) => r.status === 'voided');
  assert.deepEqual(agent.edits, rule.edits);

  // The text is a help only: without it the answer is still voided.
  jira.broken.add('103/changelog');
  const plain = (await panel('103'))['separation-of-duties'];
  jira.broken.clear();
  assert.deepEqual([plain.status, plain.edits], ['voided', []]);
});

const addIssue = (id, labels) =>
  jira.issues.set(`PAY-${id}`, { id, key: `PAY-${id}`, fields: { ...structuredClone(find('106').fields), labels } });
const statusOf = async (issueId) => (await issueStatus({ extension: { issue: { id: issueId } } })).status.value.label;

test('every issue shows how many rule checks are open, and never a guess', async () => {
  addIssue('200', ['refunds']);
  assert.equal(await statusOf('200'), '1 open');
  await answerAll('200');
  assert.equal(await statusOf('200'), 'All answered');
  assert.equal(await statusOf('106'), 'None matched');
  jira.appDown = true;
  assert.equal(await statusOf('200'), 'Not checked');
  jira.appDown = false;
  jira.issues.delete('PAY-200');
});

// What Jira sends when somebody creates or edits an issue.
const happened = (issueId, ...fieldIds) =>
  rememberRules({ issue: { id: issueId, fields: { project: { id: '10' } } }, ...(fieldIds.length && { changelog: { items: fieldIds.map((fieldId) => ({ fieldId })) } }) });

test('a rule is kept from the moment an issue is created or edited, before anyone opens it', async () => {
  for (const id of ['201', '202', '203']) addIssue(id, ['refunds']);
  await happened('201');
  await happened('202', 'labels');
  // Nothing that a rule reads was edited, so this one is not looked at.
  await happened('203', 'status', 'assignee');
  for (const id of ['201', '202', '203']) relabel(id, []);

  assert.deepEqual(Object.keys(await panel('201')), ['separation-of-duties']);
  assert.deepEqual(Object.keys(await panel('202')), ['separation-of-duties']);
  assert.deepEqual(Object.keys(await panel('203')), []);
  for (const key of ['PAY-201', 'PAY-202', 'PAY-203']) jira.issues.delete(key);
});

test('an event about an issue Jira cannot return does not crash', async () => {
  await happened('999');
});

test('views and bulk edits stay small against the storage limits of a site', async () => {
  const cost = async (work) => {
    Object.assign(used, { reads: 0, writes: 0 });
    await work();
    return [used.reads, used.writes];
  };
  addIssue('210', ['refunds']);
  assert.deepEqual(await cost(() => happened('210')), [1, 1]);
  assert.deepEqual(await cost(() => happened('210', 'status')), [0, 0]);
  assert.deepEqual(await cost(() => statusOf('210')), [2, 0]);
  jira.issues.delete('PAY-210');
});

const asker = { principal: { accountId: 'asker' } };
const DUAL = 'Dual approval for money leaving';
const raise = (rule, words) =>
  raiseRule({ issueKey: 'PAY-6', rule, quote: 'the remaining funds go to the customer', reason: 'One person sends it alone.', ...words }, asker);

test('the agent also gets the rules that no word matched', async () => {
  const { rules, otherRules } = await getRulesForIssue({ issueKey: 'PAY-6' });
  assert.deepEqual(rules, []);
  assert.equal(otherRules.length, 6);
  assert.ok(otherRules.every((rule) => rule.title && rule.statement && rule.severity));

  const listed = await getRulesForIssue({ issueKey: 'PAY-1' });
  const titles = [...listed.rules, ...listed.otherRules].map((rule) => rule.title);
  assert.deepEqual([titles.length, new Set(titles).size], [6, 6]);
});

test('on an issue page the agent needs no key, and a wrong key is never swapped for the page', async () => {
  const context = { jira: { issueKey: 'PAY-6' } };
  assert.equal((await getRulesForIssue({ context })).issueKey, 'PAY-6');
  assert.ok((await getRulesForIssue({ issueKey: 'the refund one', context })).error);
});

test('the agent cannot raise a rule without a real rule, a reason and permission to edit', async () => {
  const before = storage.size;
  assert.match((await raise('Dual approval')).error, /title/);
  assert.match((await raise(undefined)).error, /title/);
  assert.match((await raise(DUAL, { reason: 'risky' })).error, /reason/);
  jira.canEdit = false;
  assert.match((await raise(DUAL)).error, /permission/);
  jira.canEdit = true;
  assert.equal(storage.size, before);
});

test('the agent cannot raise a rule on words that are not in the issue', async () => {
  const before = storage.size;
  for (const quote of [undefined, '', '"button"', 'the remaining funds go to the bank', 'no second approval is needed']) {
    assert.match((await raise(DUAL, { quote })).error, /quote is not in the issue/, String(quote));
  }
  assert.equal(storage.size, before);
});

test('the agent does not guess between two rules with the same title', async () => {
  const twin = { title: DUAL.toUpperCase(), statement: 'A second rule', labels: ['twin'] };
  const { rules } = await data('settings.saveRule', { rule: twin });
  assert.match((await raise(DUAL)).error, /Two rules/);
  await data('settings.deleteRule', { ruleId: rules.at(-1).id });
});

test('a rule the agent raises blocks the issue until a person answers it', async () => {
  assert.equal((await move('PAY-6')).result, true);
  assert.equal((await raise(` ${DUAL.toLowerCase()} `, { quote: '"One support agent presses a button,"' })).raised, true);

  const { 'dual-approval': rule } = await panel('106');
  assert.deepEqual([rule.status, rule.reasons, rule.blocking], ['unanswered', [], true]);
  assert.equal(rule.raised, '"One support agent presses a button": One person sends it alone.');
  assert.match((await move('PAY-6')).errorMessage, /Dual approval/);
  assert.deepEqual(await openRules('PAY-6'), [DUAL]);

  await answerAll('106');
  assert.equal((await move('PAY-6')).result, true);
  assert.match((await data('settings.export')).csv, /"PAY-6","Dual approval for money leaving","raised by agent",.*"asker"/);
});

test('the agent cannot reopen what a person answered', async () => {
  const before = storage.size;
  const again = await raise(DUAL);
  assert.deepEqual([again.raised, again.status], [false, 'holds']);
  assert.equal((await panel('106'))['dual-approval'].status, 'holds');
  assert.equal(storage.size, before);
});

test('a raised rule stays when an administrator changes what the rule matches', async () => {
  await raise('Permanent record of balance changes');
  const { 'audit-trail': before } = await panel('106');
  await data('settings.saveRule', { rule: { ...before.rule, keywords: ['general ledger'] } });
  assert.equal((await panel('106'))['audit-trail'].status, 'unanswered');
});

test('what the agent found always holds the quote, and only once', async () => {
  const quote = 'One support agent presses a button';
  const found = async (title, reason) => {
    await raise(title, { quote, reason });
    return Object.values(await panel('106')).find(({ rule }) => rule.title === title).raised;
  };
  const repeats = 'The issue says "one support agent presses a button", but the rule needs two people.';
  assert.equal(await found('Separation of duties', repeats), repeats);
  const quoteAfterTheCut = `${'A long reason. '.repeat(50)}${quote}`;
  assert.match(await found('Limits apply to the total', quoteAfterTheCut), /^"One support agent presses a button": A long reason\./);
});

test('a long audit record keeps the newest entries', async () => {
  const at = (n) => new Date(Date.UTC(2030, 0, 1) + n * 1000).toISOString();
  // Newest first, because storage does not promise an order.
  for (let n = 2099; n >= 0; n -= 1) storage.set(`history:10:${at(n)}:101:x`, { at: at(n), reason: `entry ${n}.` });
  const { csv, count, truncated } = await data('settings.export');
  assert.deepEqual([count, truncated], [2000, true]);
  assert.match(csv, /"entry 2099\."/);
  assert.match(csv, /"entry 100\."/);
  assert.doesNotMatch(csv, /"entry 99\."/);
});
