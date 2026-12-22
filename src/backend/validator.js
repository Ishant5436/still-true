// Runs when someone moves an issue, on every workflow step where an administrator added it.
import { checkAsApp } from './service.js';

const refuse = (errorMessage) => ({ result: false, errorMessage });

export const validateTransition = async ({ issue: moved, modifiedFields }) => {
  // An issue that is being created cannot have an answer yet.
  if (!moved?.id && !moved?.key) return { result: true };
  try {
    const { results } = await checkAsApp(moved.id ?? moved.key, { modifiedFields });
    const open = results.filter((r) => r.blocking).map((r) => r.rule.title);
    if (!open.length) return { result: true };
    return refuse(`Still True: ${open.length} open rule ${open.length === 1 ? 'check' : 'checks'} (${open.join('; ')}). Open Still True on this issue (apps button under the title), answer, then move it.`);
  } catch (error) {
    console.error('validateTransition', error.message);
    return refuse('Still True: the rules for this issue could not be checked, so it was not moved. Try again.');
  }
};
