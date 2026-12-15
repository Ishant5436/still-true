// Forge storage. Rules and current answers are read with get(), which is strongly
// consistent. The history is only queried for export.
import { kvs, WhereConditions } from '@forge/kvs';

const MAX_HISTORY = 2000;

export const getProject = async (projectId) =>
  (await kvs.get(`rules:${projectId}`)) ?? { rules: [], requireSecondPerson: true };

export const saveProject = (projectId, project) => kvs.set(`rules:${projectId}`, project);

export const getAnswers = async (issueId) => (await kvs.get(`answers:${issueId}`)) ?? {};

// Two people answering different rules on one issue at the same instant can lose
// one current answer. That rule then reads as unanswered, so the gate stays closed,
// and both answers are still in the history.
export const saveAnswer = async (issueId, ruleId, answer) =>
  kvs.set(`answers:${issueId}`, { ...(await getAnswers(issueId)), [ruleId]: answer });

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

/** History is append-only. The one exception is updateEntries, which erases closed accounts. */
export const record = (projectId, entry) =>
  kvs.set(`history:${projectId}:${entry.at}:${entry.issueId ?? 'rule'}:${entry.ruleId}`, entry);

export const listHistory = async (projectId) => {
  const entries = [];
  for await (const { value } of scan(`history:${projectId}:`)) {
    if (entries.length === MAX_HISTORY) return { entries, truncated: true };
    entries.push(value);
  }
  return { entries, truncated: false };
};

const ANSWERS = 'answers:';

/** Every stored answer and history entry on this site, for the personal data report. */
export async function* scanAnswers() {
  for await (const { key, value } of scan(ANSWERS)) yield { key, entries: Object.values(value) };
  for await (const { key, value } of scan('history:')) yield { key, entries: [value] };
}

// Reads again just before writing, because the scan may be minutes old by now.
export const updateEntries = async (key, change) => {
  const value = await kvs.get(key);
  if (!value) return;
  const next = key.startsWith(ANSWERS)
    ? Object.fromEntries(Object.entries(value).map(([ruleId, answer]) => [ruleId, change(answer)]))
    : change(value);
  await kvs.set(key, next);
};

export const getLastReport = () => kvs.get('privacy:lastReport');
export const saveLastReport = (at) => kvs.set('privacy:lastReport', at);

export const getSample = async (projectId) => (await kvs.get(`sample:${projectId}`)) ?? { created: {} };
export const saveSample = (projectId, sample) => kvs.set(`sample:${projectId}`, sample);
