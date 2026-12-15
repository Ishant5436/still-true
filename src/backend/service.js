import { evaluateIssue } from '../core/evaluate.js';
import { ruleApplies } from '../core/matcher.js';
import { getAnswers, getProject } from './store.js';

export const evaluate = async (issue, project) => {
  const settings = project ?? (await getProject(issue.projectId));
  return evaluateIssue(issue, settings.rules, await getAnswers(issue.id), ruleApplies);
};

/** Evaluate many issues, a few at a time to stay inside storage rate limits. */
export const evaluateAll = async (issues, projectId) => {
  const project = await getProject(projectId);
  const evaluated = [];
  for (let i = 0; i < issues.length; i += 20) {
    const batch = issues.slice(i, i + 20);
    evaluated.push(...(await Promise.all(batch.map(async (issue) => ({ issue, results: await evaluate(issue, project) })))));
  }
  return evaluated;
};
