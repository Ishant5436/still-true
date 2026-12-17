/**
 * Decides whether a rule is put at risk by an issue.
 *
 *   rule  = { title, statement, labels: [], components: [], keywords: [], risks: [] }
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

// "retry", "retries", "retried" and "retrying" share one stem. Only the endings s, es, ed, ing
// and e are dropped, so "custom" does not find "customer".
const stem = (word) => {
  const drop = (text, ending, put = '') =>
    text.endsWith(ending) && text.length - ending.length >= 3 ? text.slice(0, -ending.length) + put : text;
  let base = drop(drop(word, 'ies', 'y'), 'ied', 'y');
  if (!/(ss|us|is)$/.test(base)) base = drop(base, 's');
  base = drop(drop(drop(base, 'ed'), 'ing'), 'e');
  return base.replace(/([b-df-hj-np-tv-z])\1$/, '$1');
};
const stems = (text) => (text.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) ?? []).map(stem);
const key = (phrase) => stems(phrase).join(' ');

const prepare = (text) => ({ text, words: ` ${key(text)} ` });
const finder = (keywords = []) => {
  const keyed = keywords.map((word) => [word, key(word)]);
  return ({ text, words }) =>
    keyed.filter(([word, k]) => (k ? words.includes(` ${k} `) : text.includes(word))).map(([word]) => word);
};

/** The keywords, single words or phrases, that a text contains as whole words in any form. */
export const mentioned = (keywords, text = '') => finder(keywords)(prepare(text));

// "Payout" and "payouts" are one word, so a single mention never counts twice.
const distinct = (words = []) => new Set(words.map(key)).size;

// The summary together with each sentence of the description. Two words far apart in a long
// description say little, so a pair has to share a sentence or have one half in the summary.
const passages = (issue) =>
  (issue.description ?? '').split(/[.!?]\s|\n/).map((part) => prepare(`${issue.summary}\n${part}`));

// Each issue is checked against every rule, so its text is prepared once and dropped with it.
const prepared = new WeakMap();
const textOf = (issue) => {
  if (!prepared.has(issue)) {
    prepared.set(issue, { whole: prepare(`${issue.summary}\n${issue.description}`), passages: passages(issue) });
  }
  return prepared.get(issue);
};

// A keyword names the thing, a risk word names what is done to it: "delete" + "ledger".
const pairs = (rule, issue) => {
  const findRisks = finder(rule.risks);
  const findWords = finder(rule.keywords);
  const found = textOf(issue).passages.flatMap((text) => {
    const risks = findRisks(text);
    const words = findWords(text).filter((word) => risks.some((risk) => key(risk) !== key(word)));
    return words.length ? [...words, ...risks] : [];
  });
  return [...new Set(found)];
};

// Without risk words, two different keywords must appear, or the only one the rule has.
const enough = (rule, issue) => {
  const words = finder(rule.keywords)(textOf(issue).whole);
  return words.length > 0 && distinct(words) >= Math.min(2, distinct(rule.keywords)) ? words : [];
};

// Someone chose a label or component on purpose, so one is enough. Words are weaker evidence.
export function ruleApplies(rule, issue) {
  const labels = shared(rule.labels, issue.labels);
  const components = shared(rule.components, issue.components);
  const words = rule.risks?.length ? pairs(rule, issue) : enough(rule, issue);
  return [
    ...labels.map((x) => `label "${x}"`),
    ...components.map((x) => `component "${x}"`),
    ...words.map((x) => `mentions "${x}"`),
  ];
}
