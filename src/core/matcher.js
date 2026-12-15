/**
 * Decides whether a rule is put at risk by an issue.
 *
 *   rule  = { title, statement, labels: [], components: [], keywords: [] }
 *   issue = { summary, description, labels: [], components: [] }   (description is plain text)
 *
 * Return a list of short reasons shown to the person, for example
 * ['label "withdrawals"', 'mentions "payout"']. Return [] when the rule does not apply.
 */

// Helpers you can use. Both ignore letter case.
export const shared = (a = [], b = []) => {
  const wanted = new Set(b.map((x) => x.toLowerCase()));
  return a.filter((x) => wanted.has(x.toLowerCase()));
};

// Whole-word search that also accepts a plural "s": "limit" matches "limits", not "unlimited".
export const mentioned = (keywords = [], text = '') =>
  keywords.filter((word) => {
    const safe = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return new RegExp(`(^|[^\\p{L}\\p{N}])${safe}s?($|[^\\p{L}\\p{N}])`, 'iu').test(text);
  });

// "Payout" and "payouts" are one word, so a single mention never counts twice.
const distinct = (words = []) => new Set(words.map((w) => w.toLowerCase().replace(/s$/, ''))).size;

// Someone chose a label or component on purpose, so one is enough. Words in free text are
// weaker evidence: two different keywords must appear, or the only one the rule has.
export function ruleApplies(rule, issue) {
  const labels = shared(rule.labels, issue.labels);
  const components = shared(rule.components, issue.components);
  const words = mentioned(rule.keywords, `${issue.summary}\n${issue.description}`);
  const enoughWords = words.length > 0 && distinct(words) >= Math.min(2, distinct(rule.keywords));
  if (!labels.length && !components.length && !enoughWords) return [];
  return [
    ...labels.map((x) => `label "${x}"`),
    ...components.map((x) => `component "${x}"`),
    ...words.map((x) => `mentions "${x}"`),
  ];
}
