// Runs when someone moves an issue, on every workflow step where an administrator added it.
// The caller is Jira, not a person, so the issue is read as the app.
import api from '@forge/api';
import { getIssue } from './jira.js';
import { evaluateAndRemember } from './service.js';
import { getProject } from './store.js';

const refuse = (errorMessage) => ({ result: false, errorMessage });

export const validateTransition = async ({ issue: moved, modifiedFields }) => {
  // An issue that is being created cannot have an answer yet.
  if (!moved?.id && !moved?.key) return { result: true };
  try {
    const issue = await getIssue(moved.id ?? moved.key, { as: api.asApp(), modifiedFields });
    const [{ results }] = await evaluateAndRemember([issue], await getProject(issue.projectId));
    const open = results.filter((r) => r.blocking).map((r) => r.rule.title);
    if (!open.length) return { result: true };
    return refuse(`Still True: ${open.length} open rule ${open.length === 1 ? 'check' : 'checks'} (${open.join('; ')}). Open Still True on this issue (apps button under the title), answer, then move it.`);
  } catch (error) {
    console.error('validateTransition', error.message);
    return refuse('Still True: the rules for this issue could not be checked, so it was not moved. Try again.');
  }
};
