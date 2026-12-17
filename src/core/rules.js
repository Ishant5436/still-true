export const SEVERITIES = ['critical', 'high', 'medium'];
export const MAX_RULES = 100;

export const toList = (value) =>
  [...new Set((Array.isArray(value) ? value : String(value ?? '').split(',')).map((x) => String(x).trim()).filter(Boolean))].slice(0, 20);

/** Returns a clean rule, or throws with a message that is safe to show. */
export const cleanRule = (input) => {
  const text = (value, max) => String(value ?? '').trim().slice(0, max);
  const rule = {
    id: /^[a-z0-9-]{1,60}$/.test(input.id ?? '') ? input.id : null,
    title: text(input.title, 80),
    statement: text(input.statement, 500),
    owner: text(input.owner, 80),
    severity: SEVERITIES.includes(input.severity) ? input.severity : 'high',
    labels: toList(input.labels),
    components: toList(input.components),
    keywords: toList(input.keywords),
    risks: toList(input.risks),
  };
  if (!rule.title || !rule.statement) throw new Error('A rule needs a title and a statement.');
  if (!rule.labels.length && !rule.components.length && !rule.keywords.length) {
    throw new Error('Add at least one label, component or keyword, or the rule can never match.');
  }
  if (rule.risks.length && !rule.keywords.length) throw new Error('Risk words need at least one keyword to go with.');
  return rule;
};
