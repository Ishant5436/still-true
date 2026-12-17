import { createHash } from 'node:crypto';

// Key order must not change the hash, so objects are serialised with sorted keys.
const stable = (value) => {
  if (Array.isArray(value)) return `[${value.map(stable).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable(value[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value ?? null);
};

const hash = (value) => createHash('sha256').update(stable(value)).digest('hex');

/**
 * What a sign-off was given against. An answer stays valid only while every part
 * still matches. Comments, status and assignee are left out on purpose.
 */
export const fingerprint = (rule, issue) => ({
  rule: hash([rule.title, rule.statement]),
  summary: hash(issue.summary),
  description: hash(issue.descriptionRaw ?? issue.description),
  labels: hash([...issue.labels].sort()),
  components: hash([...issue.components].sort()),
});

/** Short id for what a rule matches on. Rules saved before risk words existed keep their id. */
export const scopeOf = (rule) => {
  const lists = [rule.labels, rule.components, rule.keywords, ...(rule.risks?.length ? [rule.risks] : [])];
  return hash(lists.map((list) => [...list].sort())).slice(0, 16);
};

export const changedParts = (then, now) => Object.keys(now).filter((part) => then?.[part] !== now[part]);
