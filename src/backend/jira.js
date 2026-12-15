// Every Jira REST call lives here. Calls run as the current user, so nobody sees or
// changes anything through the app that Jira would refuse them. The one exception is
// hasHiddenIssues, which runs as the app and returns only yes or no.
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

export const getIssue = async (idOrKey) => toIssue(await call(route`/rest/api/3/issue/${idOrKey}?fields=${FIELDS.join(',')}`));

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
