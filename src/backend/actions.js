// What an agent can do. It may open a question on an issue, but only a person closes one,
// so nothing here writes, changes or removes an answer.
import { MIN_REASON } from '../core/evaluate.js';
import { isQuoteFrom } from '../core/text.js';
import { getIssue, hasPermission } from './jira.js';
import { evaluate, withEdits } from './service.js';
import { getProject, record, saveRaised } from './store.js';

const MAX_TEXT = 8000;
const MAX_FOUND = 600;

// The agent can pass a refusal on to the person, but not a crash.
const reply = (name, work) => async (payload, context) => {
  try {
    return await work(payload, context);
  } catch (error) {
    console.error(name, error.message);
    return { error: error.message };
  }
};

const issueKeyOf = (payload) => {
  // MCP callers have no Jira page context, so the input comes first.
  const key = String(payload?.issueKey ?? payload?.context?.jira?.issueKey ?? '').trim().toUpperCase();
  if (!/^[A-Z][A-Z0-9_]*-\d+$/.test(key)) throw new Error('Pass issueKey, for example PAY-12.');
  return key;
};

export const getRulesForIssue = reply('getRulesForIssue', async (payload) => {
  const issueKey = issueKeyOf(payload);
  const issue = await getIssue(issueKey);
  const project = await getProject(issue.projectId);
  const [evaluated] = await evaluate([issue], project);
  const results = await withEdits(issue, evaluated.results);
  const listed = new Set(results.map(({ rule }) => rule.id));
  return {
    issueKey,
    summary: issue.summary,
    description: issue.description.slice(0, MAX_TEXT),
    descriptionCut: issue.description.length > MAX_TEXT,
    rules: results.map(({ rule, status, reasons, raised, answer, changed, edits, blocking }) => ({
      title: rule.title, statement: rule.statement, severity: rule.severity, owner: rule.owner,
      status, needsAnswer: blocking, whyMatched: reasons, ...(raised && { raisedBecause: raised }),
      // Never send a voided verdict: an agent that sees "holds" reports the rule as safe.
      ...(status === 'voided' ? { changedSinceAnswer: changed, edits } : { lastAnswer: answer && { verdict: answer.verdict, reason: answer.reason } }),
    })),
    // Matching compares words, so these may still be at risk. An agent can read for meaning.
    otherRules: project.rules.filter((rule) => !listed.has(rule.id)).map(({ title, statement, severity }) => ({ title, statement, severity })),
    signOff: 'Only a person can sign these off, in the Still True panel on the issue.',
  };
});

/** Puts a rule that the word match missed on an issue. From then on it blocks like any other. */
export const raiseRule = reply('raiseRule', async (payload, context) => {
  const issueKey = issueKeyOf(payload);
  const quote = String(payload.quote ?? '').replace(/^["'\s\u2018\u201c]+|["'\s\u2019\u201d.,;:]+$/g, '');
  const reason = String(payload.reason ?? '').trim();
  if (reason.length < MIN_REASON) throw new Error(`Give a reason of at least ${MIN_REASON} characters.`);
  const issue = await getIssue(issueKey);
  // An agent can be sure of words that nobody wrote, and a person should not have to look for them.
  if (!isQuoteFrom(quote, `${issue.summary}\n${issue.description}`)) {
    throw new Error('Nothing was raised, because the quote is not in the issue. Copy it exactly from the summary or the description.');
  }
  if (!(await hasPermission('EDIT_ISSUES', { issueId: issue.id }))) {
    throw new Error('Nothing was raised, because you need permission to edit this issue.');
  }
  const project = await getProject(issue.projectId);
  // By title and not by id, because Rovo shows this input to the person who has to confirm it.
  const wanted = String(payload.rule ?? '').trim().toLowerCase();
  const [rule, ...others] = project.rules.filter(({ title }) => title.toLowerCase() === wanted);
  if (!rule) throw new Error('No rule has this title. Use a title returned by "Get rules for issue".');
  if (others.length) throw new Error('Two rules have this title. Give them different titles under Still True rules first.');

  const [{ results }] = await evaluate([issue], project);
  const listed = results.find((result) => result.rule.id === rule.id);
  // A person may have answered it already, and an agent never reopens an answer.
  if (listed) return { raised: false, rule: rule.title, status: listed.status, note: 'This rule is already on the issue. Nothing was changed.' };

  // Most reasons repeat the quote, and a person needs to read it only once.
  const why = reason.slice(0, MAX_FOUND);
  const found = isQuoteFrom(quote, why) ? why : `"${quote}": ${why}`.slice(0, MAX_FOUND);
  await record(issue.projectId, {
    at: new Date().toISOString(),
    issueId: issue.id,
    issueKey,
    ruleId: rule.id,
    ruleTitle: rule.title,
    verdict: 'raised by agent',
    reason: found,
    // The person who asked the agent, from Forge and never from the agent's own input.
    accountId: context?.principal?.accountId,
  });
  await saveRaised(issue.id, rule.id, found);
  return { raised: true, rule: rule.title, issueKey, status: 'unanswered', next: 'It stays open until a person answers it in the Still True panel on the issue.' };
});
