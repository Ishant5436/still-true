/** Plain text of an Atlassian Document Format tree. */
export const adfToText = (node) => {
  if (!node) return '';
  if (typeof node === 'string') return node;
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'mention') return node.attrs?.text ?? '';
  if (node.type === 'inlineCard') return node.attrs?.url ?? '';
  const inner = (node.content ?? []).map(adfToText).join('');
  return ['paragraph', 'heading', 'listItem', 'tableCell', 'tableHeader', 'codeBlock', 'hardBreak'].includes(node.type)
    ? `${inner}\n`
    : inner;
};

const wordsOf = (text) => String(text ?? '').toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** True when these words stand in the text, in this order. Case, punctuation and line breaks do not count. */
export const isQuoteFrom = (quote, text) => {
  const quoted = wordsOf(quote);
  return quoted.length > 1 && ` ${wordsOf(text).join(' ')} `.includes(` ${quoted.join(' ')} `);
};

// A cell that starts with one of these is run as a formula by spreadsheet programs.
const csvCell = (value) => {
  const text = String(value ?? '');
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text;
  return `"${safe.replaceAll('"', '""')}"`;
};

export const toCsv = (records) => {
  const columns = ['at', 'issueKey', 'ruleTitle', 'verdict', 'reason', 'accountId', 'assigneeId'];
  return [columns, ...records.map((r) => columns.map((c) => r[c]))].map((row) => row.map(csvCell).join(',')).join('\n');
};
