import api from '@forge/api';
import { editsSince } from '../core/changes.js';
import { evaluateIssue } from '../core/evaluate.js';
import { ruleApplies } from '../core/matcher.js';
import { getIssue, listEdits } from './jira.js';
import { getChecks, getProject, saveShown } from './store.js';

/** Evaluate issues of one project without storing anything. */
export const evaluate = async (issues, { rules }, options) => {
  const checks = await getChecks(issues.map((issue) => issue.id), rules, options);
  return issues.map((issue) => {
    const { answers, shown, raised } = checks.get(issue.id);
    return { issue, shown, results: evaluateIssue(issue, rules, answers, ruleApplies, shown, raised) };
  });
};

/** The same, for a screen a person is looking at: what it shows stays until it is answered. */
export const evaluateAndRemember = async (issues, project, options) => {
  const evaluated = await evaluate(issues, project, options);
  await saveShown(
    evaluated.flatMap(({ issue, shown, results }) =>
      results.filter((r) => !r.answer && !shown.has(r.rule.id)).map(({ rule }) => ({ issueId: issue.id, rule })),
    ),
  );
  return evaluated;
};

/** For calls that come from Jira and not from a person, so the issue is read as the app. */
export const checkAsApp = async (idOrKey, { modifiedFields, asHint } = {}) => {
  const issue = await getIssue(idOrKey, { as: api.asApp(), modifiedFields });
  const project = await getProject(issue.projectId);
  const [{ results }] = await evaluateAndRemember([issue], project, { asHint });
  return { ruleCount: project.rules.length, results };
};

/** Marks what matches now and reads no answers, because one bulk edit can send thousands of issues. */
export const rememberMatches = async (issueId, { rules }) => {
  const issue = await getIssue(issueId, { as: api.asApp() });
  await saveShown(rules.filter((rule) => ruleApplies(rule, issue).length).map((rule) => ({ issueId, rule })));
};

/** Adds to each voided answer what the issue said before and says now. */
export const withEdits = async (issue, results) => {
  if (!results.some((r) => r.status === 'voided')) return results;
  // Only a help for the reader. The answer is void with or without it.
  const edits = await listEdits(issue.id).catch((error) => {
    console.error('issue history', error.message);
    return [];
  });
  return results.map((r) => (r.status === 'voided' ? { ...r, edits: editsSince(edits, Date.parse(r.answer.at), r.changed) } : r));
};
