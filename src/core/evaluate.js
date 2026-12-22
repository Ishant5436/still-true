import { changedParts, fingerprint } from './fingerprint.js';
import { SEVERITIES } from './rules.js';

export const VERDICTS = ['holds', 'changes', 'not_relevant'];
const BLOCKING = new Set(['unanswered', 'voided', 'changes']);
export const MIN_REASON = 10;

const severityRank = (severity) => {
  const index = SEVERITIES.indexOf(severity);
  return index === -1 ? SEVERITIES.length : index;
};

/**
 * Status of every rule that concerns one issue.
 * A rule that was answered or already shown stays listed even if it no longer
 * matches, so that editing the issue cannot make it disappear.
 */
export const evaluateIssue = (issue, rules, answers, matcher, shown = new Set()) =>
  rules
    .flatMap((rule) => {
      const reasons = matcher(rule, issue);
      const answer = answers[rule.id];
      if (!reasons.length && !answer && !shown.has(rule.id)) return [];
      const current = fingerprint(rule, issue);
      const changed = answer ? changedParts(answer.fingerprint, current) : [];
      const status = !answer ? 'unanswered' : changed.length ? 'voided' : answer.verdict;
      return [{ rule, reasons, status, changed, answer: answer ?? null, current, blocking: BLOCKING.has(status) }];
    })
    .sort((a, b) => Number(b.blocking) - Number(a.blocking) || severityRank(a.rule.severity) - severityRank(b.rule.severity));

/** Why an answer is refused, or null when it is accepted. */
export const refusal = ({ verdict, reason, seen, current, issue, accountId, requireSecondPerson }) => {
  if (!VERDICTS.includes(verdict)) return 'Choose holds, changes or not relevant.';
  if ((reason ?? '').trim().length < MIN_REASON) return `Give a reason of at least ${MIN_REASON} characters.`;
  if (changedParts(seen, current).length) return 'The issue or rule changed while you were reading. Reload and answer again.';
  // "changes" raises a flag, so the assignee may say it. The other answers clear one.
  if (requireSecondPerson && verdict !== 'changes' && issue.assigneeId === accountId) {
    return 'You are the assignee. Ask another person to sign off, unassign the issue, or ask a project admin to turn this check off under Still True rules.';
  }
  return null;
};

/** Roll several evaluated issues into one release answer. */
export const summariseRelease = (evaluated) => {
  const items = evaluated
    .flatMap(({ issue, results }) =>
      results.map((r) => ({
        row: { key: issue.key, summary: issue.summary, rule: r.rule.title, status: r.status, blocking: r.blocking },
        rank: severityRank(r.rule.severity),
      })),
    )
    .sort((a, b) => Number(b.row.blocking) - Number(a.row.blocking) || a.rank - b.rank);
  const rows = items.map(({ row }) => row);
  const open = rows.filter((row) => row.blocking).length;
  return { rows, open, cleared: rows.length - open };
};
