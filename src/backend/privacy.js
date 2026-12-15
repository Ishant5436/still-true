// Atlassian requires apps to report, every week, whose personal data they hold,
// and to erase people whose account is closed.
import { privacy } from '@forge/api';
import { peopleIn, withoutPeople } from '../core/people.js';
import * as store from './store.js';

// Under a week, because the weekly trigger does not fire at exactly the same time.
const MIN_GAP = 6 * 24 * 60 * 60 * 1000;

const report = (accounts) =>
  privacy.reportPersonalData(accounts).catch((failure) => {
    // The library rejects with a bare response, which logs as an empty object.
    throw new Error(`Personal data report failed: ${failure.status ?? failure.message}`);
  });

export const reportAccounts = async (now = new Date()) => {
  const last = await store.getLastReport();
  // A deploy can fire the trigger early. Atlassian asks for no more than one report per week.
  if (last && now - new Date(last) < MIN_GAP) return;

  const people = new Map();
  for await (const { key, entries } of store.scanAnswers()) {
    for (const entry of entries) {
      for (const id of peopleIn(entry)) {
        const person = people.get(id) ?? { oldest: entry.at, keys: new Set() };
        if (entry.at < person.oldest) person.oldest = entry.at;
        person.keys.add(key);
        people.set(id, person);
      }
    }
  }

  // Only ids are stored and an id never changes, so the last report also confirmed them.
  const accounts = [...people].map(([accountId, { oldest }]) => ({
    accountId,
    updatedAt: last && last > oldest ? last : oldest,
  }));
  const replies = await report(accounts);

  // "updated" needs no work: the app keeps no name, email or picture to refresh.
  const gone = new Set(replies.filter((r) => r.status === 'closed').map((r) => r.accountId));
  const keys = new Set([...gone].flatMap((id) => [...(people.get(id)?.keys ?? [])]));
  for (const key of keys) await store.updateEntries(key, (entry) => withoutPeople(entry, gone));

  // Saved last, so a run that fails part way is repeated in full.
  await store.saveLastReport(now.toISOString());
  console.log(`Personal data report: ${accounts.length} accounts, ${gone.size} erased from ${keys.size} records`);
};

/** Entry point for the weekly trigger. */
export const reportPersonalData = () => reportAccounts();
