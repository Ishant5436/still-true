// Two things Jira asks for by itself: what to show next to "Rule checks" on an issue, and
// what to do when an issue is created or edited. Neither comes from a person's click.
import { EDITABLE } from './jira.js';
import { checkAsApp, rememberMatches } from './service.js';
import { getProject } from './store.js';

const lozenge = (label, type) => ({ status: { type: 'lozenge', value: { label, type } } });

/** The count is all it shows, and only on an issue that the person can already open. */
export const issueStatus = async ({ extension }) => {
  try {
    const { ruleCount, results } = await checkAsApp(extension.issue.id, { asHint: true });
    const open = results.filter((r) => r.blocking).length;
    if (open) return lozenge(`${open} open`, 'removed');
    if (results.length) return lozenge('All answered', 'success');
    return lozenge(ruleCount ? 'None matched' : 'No rules yet', 'default');
  } catch (error) {
    console.error('issueStatus', error.message);
    // Never blank and never zero, which would look like an issue without risk.
    return lozenge('Not checked', 'moved');
  }
};

/** Lists the rules an issue matches as soon as it says so, so that a later edit cannot remove them. */
export const rememberRules = async ({ issue, changelog }) => {
  try {
    // A new issue has no list of changes. A moved one meets the rules of another space.
    const read = [...EDITABLE, 'project'];
    if (changelog?.items && !changelog.items.some(({ fieldId, field }) => read.includes(fieldId ?? field))) return;
    const project = await getProject(issue.fields.project.id);
    if (project.rules.length) await rememberMatches(issue.id, project);
  } catch (error) {
    // The panel, the release check and the workflow check still look for themselves.
    console.error('rememberRules', error.message);
  }
};
