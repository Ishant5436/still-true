import { changedParts, fingerprint } from './fingerprint.js';

export const VERDICTS = ['holds', 'changes', 'not_relevant'];
const BLOCKING = new Set(['unanswered', 'voided', 'changes']);
export const MIN_REASON = 10;

/**
 * Status of every rule that concerns one issue.
 * A rule that was answered or already shown stays listed even if it no longer
 * matches, so that editing the issue cannot make it disappear.
 */
export const evaluateIssue = (issue, rules, answers, matcher, shown = new Set()) =>
  rules.flatMap((rule) => {
    const reasons = matcher(rule, issue);
    const answer = answers[rule.id];
    if (!reasons.length && !answer && !shown.has(rule.id)) return [];
    const current = fingerprint(rule, issue);
    const changed = answer ? changedParts(answer.fingerprint, current) : [];
    const status = !answer ? 'unanswered' : changed.length ? 'voided' : answer.verdict;
    return [{ rule, reasons, status, changed, answer: answer ?? null, current, blocking: BLOCKING.has(status) }];
  });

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
  const rows = evaluated.flatMap(({ issue, results }) =>
    results.map((r) => ({ key: issue.key, summary: issue.summary, rule: r.rule.title, status: r.status, blocking: r.blocking })),
  );
  const open = rows.filter((row) => row.blocking).length;
  return { rows: rows.sort((a, b) => Number(b.blocking) - Number(a.blocking)), open, cleared: rows.length - open };
};
