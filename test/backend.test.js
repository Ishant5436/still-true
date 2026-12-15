// End to end through the resolvers, with Jira and Forge storage faked in memory.
import assert from 'node:assert/strict';
import { mock, test } from 'node:test';

const jira = { admin: true, jiraAdmin: false, down: false, issues: new Map() };
const storage = new Map();

const reply = (body, status = 200) => ({ ok: status < 400, status, json: async () => structuredClone(body) });
const find = (idOrKey) => [...jira.issues.values()].find((i) => i.id === idOrKey || i.key === idOrKey);

const requestJira = async (path, { method, body } = {}) => {
  const input = body && JSON.parse(body);
  if (jira.down) return reply({}, 503);
  if (path.includes('mypermissions')) {
    const name = new URL(path, 'http://x').searchParams.get('permissions');
    const held = { ADMINISTER_PROJECTS: jira.admin, ADMINISTER: jira.jiraAdmin }[name] ?? true;
    return reply({ permissions: { [name]: { havePermission: held } } });
  }
  if (path.includes('createmeta')) return reply({ issueTypes: [{ id: '1', name: 'Task', subtask: false }] });
  if (path === '/rest/api/3/issue' && method === 'POST') {
    const n = jira.issues.size + 1;
    const issue = { id: String(100 + n), key: `PAY-${n}`, fields: { ...input.fields, components: [], assignee: null } };
    jira.issues.set(issue.key, issue);
    return reply(issue, 201);
  }
  if (path.endsWith('/assignee')) return reply(null, 204);
  if (path.includes('search/jql')) return reply({ issues: [...jira.issues.values()] });
  return reply(find(path.split('/issue/')[1].split('?')[0]) ?? {}, 200);
};

const atlassian = { reports: [], replies: [], down: false };

mock.module('@forge/api', {
  defaultExport: { asUser: () => ({ requestJira }) },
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

mock.module('@forge/kvs', {
  namedExports: {
    WhereConditions: { beginsWith: (prefix) => prefix },
    kvs: {
      get: async (key) => structuredClone(storage.get(key)),
      set: async (key, value) => void storage.set(key, structuredClone(value)),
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
const { getRulesForIssue } = await import('../src/backend/actions.js');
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
  assert.equal(jira.issues.size, 5);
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
  assert.equal(release.checked, 5);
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
