// Forge storage. Queries can return old data, so they serve only the export and the
// weekly report. Rules and answers are always read by key.
import { kvs, WhereConditions } from '@forge/kvs';
import { scopeOf } from '../core/fingerprint.js';

const MAX_HISTORY = 2000;
// The most keys one batch call accepts.
const BATCH = 25;
const PARALLEL_BATCHES = 20;

export const getProject = async (projectId) =>
  (await kvs.get(`rules:${projectId}`)) ?? { rules: [], requireSecondPerson: true };

export const saveProject = (projectId, project) => kvs.set(`rules:${projectId}`, project);

// One key per rule. With one shared record per issue, two people answering different
// rules at once could undo each other, and a flagged rule could go back to "holds".
const answerKey = (issueId, ruleId) => `answer:${issueId}:${ruleId}`;

// The key holds what the rule matches on, so narrowing a rule retires its old markers.
const shownKey = (issueId, rule) => `shown:${issueId}:${rule.id}:${scopeOf(rule)}`;

// A rule the agent raised after reading the issue. It did not come from the words the rule matches
// on, so unlike the markers above it stays when those words are edited.
const raisedKey = (issueId, ruleId) => `concern:${issueId}:${ruleId}`;

const chunks = (list, size) => Array.from({ length: Math.ceil(list.length / size) }, (_, i) => list.slice(i * size, (i + 1) * size));

const inBatches = async (items, work) => {
  for (const group of chunks(chunks(items, BATCH), PARALLEL_BATCHES)) await Promise.all(group.map(work));
};

// get() always returns current data, so one issue is read this way.
const readCurrent = async (keys) => new Map(await Promise.all(keys.map(async (key) => [key, await kvs.get(key)])));

// Batches keep a release of 200 issues inside the rate limits. Atlassian does not say
// whether they are always current, which is acceptable here: Jira search lags as well.
const readMany = async (keys) => {
  const found = new Map();
  await inBatches(keys, async (batch) => {
    const { successfulKeys, failedKeys } = await kvs.batchGet(batch.map((key) => ({ key })));
    // Only "not found" means there is no answer. Anything else must not look like one.
    const failure = failedKeys.find(({ error }) => error.code !== 'KEY_NOT_FOUND');
    if (failure) throw new Error(`App storage could not be read (${failure.error.code}).`);
    if (successfulKeys.length + failedKeys.length < batch.length) throw new Error('App storage did not report on every answer.');
    for (const { key, value } of successfulKeys) found.set(key, value);
  });
  return found;
};

/**
 * For each issue id: the answers by rule id, the ids of rules already shown, and what the agent raised.
 * asHint reads one issue as a batch too. That is one read against the limit instead of three per rule.
 */
export const getChecks = async (issueIds, rules, { asHint = false } = {}) => {
  const keys = issueIds.flatMap((id) => rules.flatMap((rule) => [answerKey(id, rule.id), shownKey(id, rule), raisedKey(id, rule.id)]));
  const stored = await (issueIds.length === 1 && !asHint ? readCurrent(keys) : readMany(keys));
  return new Map(
    issueIds.map((id) => [
      id,
      {
        answers: Object.fromEntries(rules.map((rule) => [rule.id, stored.get(answerKey(id, rule.id))])),
        shown: new Set(rules.filter((rule) => stored.get(shownKey(id, rule))).map((rule) => rule.id)),
        raised: Object.fromEntries(rules.map((rule) => [rule.id, stored.get(raisedKey(id, rule.id))])),
      },
    ]),
  );
};

export const saveAnswer = (issueId, ruleId, answer) => kvs.set(answerKey(issueId, ruleId), answer);

/** No account id here: the weekly report reads only answers and history. Who asked is in the history. */
export const saveRaised = (issueId, ruleId, reason) => kvs.set(raisedKey(issueId, ruleId), { reason });

/** Remember that these rules were shown, so that editing the issue cannot remove them. */
export const saveShown = (pairs) =>
  inBatches(pairs, async (batch) => {
    const { failedKeys } = await kvs.batchSet(batch.map(({ issueId, rule }) => ({ key: shownKey(issueId, rule), value: true })));
    if (failedKeys.length) throw new Error(`App storage could not be written (${failedKeys[0].error.code}).`);
  });

async function* scan(prefix) {
  let cursor;
  do {
    let query = kvs.query().where('key', WhereConditions.beginsWith(prefix)).limit(100);
    if (cursor) query = query.cursor(cursor);
    const page = await query.getMany();
    yield* page.results;
    cursor = page.nextCursor;
  } while (cursor);
}

/** History is append-only. The one exception is updateEntry, which erases closed accounts. */
export const record = (projectId, entry) =>
  kvs.set(`history:${projectId}:${entry.at}:${entry.issueId ?? 'rule'}:${entry.ruleId}`, entry);

/** The newest entries, oldest first. Storage cannot sort, so all of them are read. */
export const listHistory = async (projectId) => {
  const entries = [];
  for await (const { value } of scan(`history:${projectId}:`)) entries.push(value);
  entries.sort((a, b) => (a.at < b.at ? -1 : Number(a.at > b.at)));
  return { entries: entries.slice(-MAX_HISTORY), truncated: entries.length > MAX_HISTORY };
};

/** Every stored answer and history entry on this site, for the personal data report. */
export async function* scanEntries() {
  for (const prefix of ['answer:', 'history:']) yield* scan(prefix);
}

// Reads again just before writing, because the scan may be minutes old by now.
export const updateEntry = async (key, change) => {
  const entry = await kvs.get(key);
  if (entry) await kvs.set(key, change(entry));
};

export const getLastReport = () => kvs.get('privacy:lastReport');
export const saveLastReport = (at) => kvs.set('privacy:lastReport', at);

export const getSample = async (projectId) => (await kvs.get(`sample:${projectId}`)) ?? { created: {} };
export const saveSample = (projectId, sample) => kvs.set(`sample:${projectId}`, sample);
