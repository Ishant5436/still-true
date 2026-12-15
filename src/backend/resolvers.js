// Project and issue ids come from the Forge context, never from the browser
// payload. Permission checks happen here because any module can call any resolver.
import ForgeResolver from '@forge/resolver';
import { refusal, summariseRelease } from '../core/evaluate.js';
import { cleanRule, MAX_RULES } from '../core/rules.js';
import { SAMPLE_ISSUES, toAdf } from '../core/sample.js';
import { TEMPLATES } from '../core/templates.js';
import { toCsv } from '../core/text.js';
import * as jira from './jira.js';
import { evaluate, evaluateAndRemember, withEdits } from './service.js';
import * as store from './store.js';

// The library is CommonJS: the bundler hands over the class, plain Node wraps it in .default.
const Resolver = ForgeResolver.default ?? ForgeResolver;
const resolver = new Resolver();
const now = () => new Date().toISOString();

// A failure is always returned as an error, never as an empty list of rules.
const define = (name, handler) =>
  resolver.define(name, async (request) => {
    try {
      return { data: await handler(request) };
    } catch (error) {
      console.error(name, error.message);
      return { error: error.message };
    }
  });

const projectIdOf = ({ context }) => context.extension.project.id;

const requireAdmin = async (request) => {
  const projectId = projectIdOf(request);
  // Jira opens every project's settings to Jira administrators, so either kind counts here.
  const allowed =
    (await jira.hasPermission('ADMINISTER_PROJECTS', { projectId })) || (await jira.hasPermission('ADMINISTER', { projectId }));
  if (!allowed) {
    throw new Error('Only an administrator of this space or of Jira can do this.');
  }
  return projectId;
};

const ruleEvent = (projectId, request, rule, verdict) =>
  store.record(projectId, {
    at: now(),
    ruleId: rule.id,
    ruleTitle: rule.title,
    verdict,
    reason: rule.statement,
    accountId: request.context.accountId,
  });

define('panel.load', async (request) => {
  const issue = await jira.getIssue(request.context.extension.issue.id);
  const project = await store.getProject(issue.projectId);
  const [{ results }] = await evaluateAndRemember([issue], project);
  return { issueKey: issue.key, results: await withEdits(issue, results), ruleCount: project.rules.length };
});

define('panel.answer', async (request) => {
  const { ruleId, verdict, reason, seen } = request.payload;
  const issue = await jira.getIssue(request.context.extension.issue.id);
  if (!(await jira.hasPermission('EDIT_ISSUES', { issueId: issue.id }))) {
    throw new Error('You need permission to edit this issue.');
  }
  const project = await store.getProject(issue.projectId);
  const [{ results }] = await evaluate([issue], project);
  const result = results.find((r) => r.rule.id === ruleId);
  if (!result) throw new Error('This rule no longer concerns the issue. Reload the panel.');
  const { accountId } = request.context;
  const refused = refusal({
    verdict,
    reason,
    seen,
    current: result.current,
    issue,
    accountId,
    requireSecondPerson: project.requireSecondPerson,
  });
  if (refused) throw new Error(refused);
  const answer = { verdict, reason: reason.trim().slice(0, 500), accountId, assigneeId: issue.assigneeId, at: now() };
  await store.record(issue.projectId, {
    ...answer,
    issueId: issue.id,
    issueKey: issue.key,
    ruleId,
    ruleTitle: result.rule.title,
  });
  await store.saveAnswer(issue.id, ruleId, { ...answer, fingerprint: result.current });
  return true;
});

define('release.versions', (request) => jira.listVersions(projectIdOf(request)));

define('release.check', async (request) => {
  const projectId = projectIdOf(request);
  const versionId = String(request.payload.versionId ?? '');
  if (versionId && !/^\d+$/.test(versionId)) throw new Error('Unknown version.');
  const scope = versionId ? ` AND fixVersion = ${versionId}` : '';
  const jql = `project = ${Number(projectId)}${scope} ORDER BY updated DESC`;
  const { issues, truncated } = await jira.searchIssues(jql);
  // A cut-off list is already called incomplete, and cannot be compared.
  const hidden = !truncated && (await jira.hasHiddenIssues(jql, issues));
  const evaluated = await evaluateAndRemember(issues, await store.getProject(projectId));
  return { ...summariseRelease(evaluated), checked: issues.length, truncated, hidden };
});

define('settings.load', async (request) => {
  const projectId = await requireAdmin(request);
  return store.getProject(projectId);
});

define('settings.saveRule', async (request) => {
  const projectId = await requireAdmin(request);
  const project = await store.getProject(projectId);
  const rule = cleanRule(request.payload.rule);
  const index = project.rules.findIndex((r) => r.id === rule.id);
  if (index >= 0) project.rules[index] = rule;
  else {
    if (project.rules.length >= MAX_RULES) throw new Error(`A project can hold ${MAX_RULES} rules.`);
    rule.id = `rule-${Date.now().toString(36)}`;
    project.rules.push(rule);
  }
  await ruleEvent(projectId, request, rule, index >= 0 ? 'rule edited' : 'rule added');
  await store.saveProject(projectId, project);
  return project;
});

define('settings.deleteRule', async (request) => {
  const projectId = await requireAdmin(request);
  const project = await store.getProject(projectId);
  const rule = project.rules.find((r) => r.id === request.payload.ruleId);
  if (!rule) return project;
  project.rules = project.rules.filter((r) => r !== rule);
  await ruleEvent(projectId, request, rule, 'rule deleted');
  await store.saveProject(projectId, project);
  return project;
});

define('settings.setSecondPerson', async (request) => {
  const projectId = await requireAdmin(request);
  const project = await store.getProject(projectId);
  project.requireSecondPerson = request.payload.value === true;
  await ruleEvent(projectId, request, { id: 'second-person', title: 'Second person required', statement: '' },
    project.requireSecondPerson ? 'setting on' : 'setting off');
  await store.saveProject(projectId, project);
  return project;
});

const addTemplates = async (projectId, request) => {
  const project = await store.getProject(projectId);
  const have = new Set(project.rules.map((r) => r.id));
  const added = TEMPLATES.filter((t) => !have.has(t.id)).map(cleanRule);
  project.rules.push(...added);
  for (const rule of added) await ruleEvent(projectId, request, rule, 'rule added');
  await store.saveProject(projectId, project);
  return project;
};

define('settings.addTemplates', async (request) => addTemplates(await requireAdmin(request), request));

define('settings.loadSample', async (request) => {
  const projectId = await requireAdmin(request);
  const project = await addTemplates(projectId, request);
  const typeId = await jira.pickIssueType(projectId);
  const sample = await store.getSample(projectId);
  for (const item of SAMPLE_ISSUES) {
    const existing = sample.created[item.summary];
    if (existing && (await jira.issueExists(existing))) continue;
    const { key } = await jira.createIssue({
      project: { id: projectId },
      issuetype: { id: typeId },
      summary: item.summary,
      description: toAdf(item.description),
      labels: item.labels,
    });
    // Saved one at a time, so running this again after a failure does not duplicate.
    sample.created[item.summary] = key;
    await store.saveSample(projectId, sample);
    // Left unassigned so that one person can try a sign-off. Not every project allows it.
    await jira.unassign(key).catch((error) => console.warn('unassign', key, error.message));
  }
  return { project, keys: Object.values(sample.created) };
});

define('settings.export', async (request) => {
  const projectId = await requireAdmin(request);
  const { entries, truncated } = await store.listHistory(projectId);
  return { csv: toCsv(entries), count: entries.length, truncated };
});

export const handler = resolver.getDefinitions();
