// The only personal data kept in a structured field: who answered, and who was assigned.
const FIELDS = ['accountId', 'assigneeId'];

/** Stands in for an erased person. Not blank, because a blank assignee means nobody was assigned. */
export const FORMER_USER = 'former-user';

// Jira returns "unknown" for some accounts, and Atlassian asks apps never to report it.
export const peopleIn = (entry) =>
  FIELDS.map((field) => entry[field]).filter((id) => id && id !== 'unknown' && id !== FORMER_USER);

export const withoutPeople = (entry, gone) => {
  const erased = FIELDS.filter((field) => gone.has(entry[field])).map((field) => [field, FORMER_USER]);
  return { ...entry, ...Object.fromEntries(erased) };
};
