// Every Jira REST call lives here. Calls run as the current user, so nobody sees or
// changes anything through the app that Jira would refuse them. Two things run as the app:
// hasHiddenIssues, which returns only yes or no, and the workflow check, which names only rules.
import api, { route } from '@forge/api';
import { adfToText } from '../core/text.js';

const FIELDS = ['summary', 'description', 'components', 'labels', 'assignee', 'project'];
export const MAX_ISSUES = 200;

const call = async (path, { method = 'GET', body, as = api.asUser() } = {}) => {
  const response = await as.requestJira(path, {
    method,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...(body && { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    console.error(`Jira ${method} returned ${response.status}`);
    throw Object.assign(new Error(`Jira refused the request (${response.status}).`), { status: response.status });
  }
  return response.status === 204 ? null : response.json();
};

const toIssue = ({ id, key, fields }) => ({
  id,
  key,
  projectId: fields.project.id,
  summary: fields.summary ?? '',
  description: adfToText(fields.description),
  descriptionRaw: fields.description ?? null,
  labels: fields.labels ?? [],
  components: (fields.components ?? []).map((c) => c.name),
  assigneeId: fields.assignee?.accountId ?? null,
});

/** The parts of an issue that rules match on. */
export const EDITABLE = ['summary', 'description', 'components', 'labels'];

// Jira may list a field that was on the screen but not changed, so equal text keeps the saved value.
const withModified = (fields, modified) => {
  const changed = EDITABLE.filter((name) => name in modified)
    .filter((name) => name !== 'description' || adfToText(modified.description).trim() !== adfToText(fields.description).trim());
  return { ...fields, ...Object.fromEntries(changed.map((name) => [name, modified[name]])) };
};

/** modifiedFields: edits that Jira is about to save together with a transition. */
export const getIssue = async (idOrKey, { as, modifiedFields } = {}) => {
  const issue = await call(route`/rest/api/3/issue/${idOrKey}?fields=${FIELDS.join(',')}`, { as });
  return toIssue({ ...issue, fields: withModified(issue.fields, modifiedFields ?? {}) });
};

// Components are missing on purpose: Jira logs them one by one, so there is no before and after.
const TEXT_PARTS = ['summary', 'description', 'labels'];

// Every object has a built-in toString, so a missing one must not be read as text.
const textOf = (item, name) => (typeof item[name] === 'string' ? item[name] : '');

/** Every text edit in the issue's history. */
export const listEdits = async (issueId) => {
  const edits = [];
  let startAt = 0;
  let page;
  do {
    page = await call(route`/rest/api/3/issue/${issueId}/changelog?startAt=${startAt}&maxResults=100`);
    for (const { created, items } of page.values) {
      for (const item of items.filter(({ fieldId }) => TEXT_PARTS.includes(fieldId))) {
        edits.push({ at: Date.parse(created), part: item.fieldId, from: textOf(item, 'fromString'), to: textOf(item, 'toString') });
      }
    }
    startAt += page.values.length;
  } while (!page.isLast && page.values.length);
  return edits;
};

export const hasPermission = async (permission, { projectId, issueId }) => {
  const path = issueId
    ? route`/rest/api/3/mypermissions?issueId=${issueId}&permissions=${permission}`
    : route`/rest/api/3/mypermissions?projectId=${projectId}&permissions=${permission}`;
  return (await call(path)).permissions?.[permission]?.havePermission === true;
};

export const listVersions = async (projectId) =>
  (await call(route`/rest/api/3/project/${projectId}/versions`)).map(({ id, name }) => ({ id, name }));

/** False only when Jira says the issue is gone. Any other failure is thrown. */
export const issueExists = async (key) => {
  try {
    await call(route`/rest/api/3/issue/${key}?fields=project`);
    return true;
  } catch (error) {
    if (error.status === 404) return false;
    throw error;
  }
};

const search = async (jql, fields, as) => {
  const found = [];
  let nextPageToken;
  do {
    const page = await call(route`/rest/api/3/search/jql`, {
      method: 'POST',
      body: { jql, fields, maxResults: 100, ...(nextPageToken && { nextPageToken }) },
      as,
    });
    found.push(...page.issues);
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && found.length < MAX_ISSUES);
  return { found: found.slice(0, MAX_ISSUES), truncated: Boolean(nextPageToken) || found.length > MAX_ISSUES };
};

export const searchIssues = async (jql) => {
  const { found, truncated } = await search(jql, FIELDS);
  return { issues: found.map(toIssue), truncated };
};

/**
 * Whether the search matches issues this person cannot see. Never says which or how many.
 * If the app cannot find out, the answer is yes, so a release is not called ready by mistake.
 */
export const hasHiddenIssues = async (jql, visible) => {
  const seen = new Set(visible.map((issue) => issue.id));
  try {
    const { found } = await search(jql, ['project'], api.asApp());
    return found.some((issue) => !seen.has(issue.id));
  } catch (error) {
    console.error('hidden issue check', error.message);
    return true;
  }
};

export const pickIssueType = async (projectId) => {
  const data = await call(route`/rest/api/3/issue/createmeta/${projectId}/issuetypes`);
  const types = (data.issueTypes ?? data.values ?? []).filter((t) => !t.subtask);
  const type = types.find((t) => t.name === 'Task') ?? types[0];
  if (!type) throw new Error('This project has no issue type that sample data can use.');
  return type.id;
};

export const createIssue = (fields) => call(route`/rest/api/3/issue`, { method: 'POST', body: { fields } });

export const unassign = (key) => call(route`/rest/api/3/issue/${key}/assignee`, { method: 'PUT', body: { accountId: null } });
