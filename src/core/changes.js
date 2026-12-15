const CONTEXT = 5;
const MAX_LENGTH = 300;

const words = (text) => String(text ?? '').split(/\s+/).filter(Boolean);

/** The words that differ between two texts, with a few words around them. */
export const excerpt = (before, after) => {
  const [a, b] = [words(before), words(after)];
  const shortest = Math.min(a.length, b.length);
  let head = 0;
  while (head < shortest && a[head] === b[head]) head += 1;
  let tail = 0;
  while (tail < shortest - head && a.at(-1 - tail) === b.at(-1 - tail)) tail += 1;

  const cut = (list) => {
    const start = Math.max(0, head - CONTEXT);
    const end = Math.min(list.length, list.length - tail + CONTEXT);
    const text = list.slice(start, end).join(' ');
    const long = text.length > MAX_LENGTH;
    return `${start > 0 ? '... ' : ''}${long ? text.slice(0, MAX_LENGTH) : text}${long || end < list.length ? ' ...' : ''}`;
  };
  return { before: cut(a), after: cut(b) };
};

/** For each part, its text at the time of the answer and now. Edits that cancel out are left out. */
export const editsSince = (edits, since, parts) =>
  parts.flatMap((part) => {
    const later = edits.filter((edit) => edit.part === part && edit.at > since).sort((x, y) => x.at - y.at);
    if (!later.length) return [];
    const [from, to] = [later[0].from, later.at(-1).to];
    return from === to ? [] : [{ part, ...excerpt(from, to) }];
  });
