// Read-only on purpose. An agent may report a rule, but only a person signs it off.
import { getIssue } from './jira.js';
import { evaluate, withEdits } from './service.js';
import { getProject } from './store.js';

export const getRulesForIssue = async (payload, context) => {
  // MCP callers have no Jira page context, so the input comes first.
  const key = String(payload?.issueKey ?? context?.jira?.issueKey ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) return { error: 'Pass issueKey, for example PAY-12.' };
  const issue = await getIssue(key);
  const [evaluated] = await evaluate([issue], await getProject(issue.projectId));
  const results = await withEdits(issue, evaluated.results);
  return {
    issueKey: key,
    summary: issue.summary,
    description: issue.description.slice(0, 2000),
    rules: results.map(({ rule, status, reasons, answer, changed, edits, blocking }) => ({
      title: rule.title,
      statement: rule.statement,
      severity: rule.severity,
      owner: rule.owner,
      status,
      needsAnswer: blocking,
      whyMatched: reasons,
      // Never send a voided verdict: an agent that sees "holds" reports the rule as safe.
      ...(status === 'voided' ? { changedSinceAnswer: changed, edits } : { lastAnswer: answer && { verdict: answer.verdict, reason: answer.reason } }),
    })),
    signOff: 'Only a person can sign these off, in the Still True panel on the issue.',
  };
};
