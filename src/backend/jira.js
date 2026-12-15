// Every Jira REST call lives here. All calls run as the current user, so nobody
// sees or changes anything through the app that Jira would refuse them.
import api, { route } from '@forge/api';
import { adfToText } from '../core/text.js';

const FIELDS = ['summary', 'description', 'components', 'labels', 'assignee', 'project'];
export const MAX_ISSUES = 200;

const call = async (path, { method = 'GET', body } = {}) => {
  const response = await api.asUser().requestJira(path, {
    method,
    headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...(body && { body: JSON.stringify(body) }),
  });
  if (!response.ok) {
    console.error(`Jira ${method} returned ${response.status}`);
    throw new Error(`Jira refused the request (${response.status}).`);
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

export const searchIssues = async (jql) => {
  const issues = [];
  let nextPageToken;
  do {
    const page = await call(route`/rest/api/3/search/jql`, {
      method: 'POST',
      body: { jql, fields: FIELDS, maxResults: 100, ...(nextPageToken && { nextPageToken }) },
    });
    issues.push(...page.issues.map(toIssue));
    nextPageToken = page.nextPageToken;
  } while (nextPageToken && issues.length < MAX_ISSUES);
  return { issues: issues.slice(0, MAX_ISSUES), truncated: Boolean(nextPageToken) || issues.length > MAX_ISSUES };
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
