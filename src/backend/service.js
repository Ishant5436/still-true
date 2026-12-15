import { editsSince } from '../core/changes.js';
import { evaluateIssue } from '../core/evaluate.js';
import { ruleApplies } from '../core/matcher.js';
import { listEdits } from './jira.js';
import { getChecks, saveShown } from './store.js';

/** Evaluate issues of one project without storing anything. */
export const evaluate = async (issues, { rules }) => {
  const checks = await getChecks(issues.map((issue) => issue.id), rules);
  return issues.map((issue) => {
    const { answers, shown } = checks.get(issue.id);
    return { issue, shown, results: evaluateIssue(issue, rules, answers, ruleApplies, shown) };
  });
};

/** The same, for a screen a person is looking at: what it shows stays until it is answered. */
export const evaluateAndRemember = async (issues, project) => {
  const evaluated = await evaluate(issues, project);
  await saveShown(
    evaluated.flatMap(({ issue, shown, results }) =>
      results.filter((r) => !r.answer && !shown.has(r.rule.id)).map(({ rule }) => ({ issueId: issue.id, rule })),
    ),
  );
  return evaluated;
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
