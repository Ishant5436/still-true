import React, { useState } from 'react';
import ForgeReconciler, { Box, Button, DynamicTable, Link, SectionMessage, Select, Spinner, Stack, Text } from '@forge/react';
import { Failure, StatusLozenge, useLoad } from './common.jsx';

const ALL = { label: 'All issues in this space', value: '' };

const verdictOf = ({ open, rows, truncated, hidden }) => {
  if (open) return ['warning', `Not ready: ${open} rule ${open === 1 ? 'check is' : 'checks are'} open`];
  if (truncated) return ['warning', 'Incomplete: too many issues to check them all'];
  if (hidden) return ['warning', 'Incomplete: not every issue could be checked'];
  if (!rows.length) return ['information', 'No rule matched these issues'];
  return ['success', `Ready: every rule check is answered (${rows.length})`];
};

const Report = ({ versionId }) => {
  const { loading, data, error, reload } = useLoad('release.check', { versionId });
  if (loading) return <Spinner />;
  if (error) return <Failure title="Release could not be checked" message={`${error} Treat it as not ready.`} />;

  const [appearance, title] = verdictOf(data);
  return (
    <Stack space="space.200">
      <SectionMessage appearance={appearance} title={title}>
        <Text>
          {data.checked} {data.checked === 1 ? 'issue' : 'issues'} checked.{data.truncated ? ' Only the most recently updated ones were read.' : ''}
          {data.hidden ? ' Some may be hidden from you. Ask someone who can see every issue to run this check.' : ''}
        </Text>
      </SectionMessage>
      {data.rows.length > 0 && (
        <DynamicTable
          rowsPerPage={20}
          head={{ cells: ['Issue', 'Summary', 'Rule', 'Status'].map((content) => ({ key: content, content })) }}
          rows={data.rows.map((row) => ({
            key: `${row.key}-${row.rule}`,
            cells: [
              { key: 'issue', content: <Link href={`/browse/${row.key}`}>{row.key}</Link> },
              { key: 'summary', content: row.summary },
              { key: 'rule', content: row.rule },
              { key: 'status', content: <StatusLozenge status={row.status} /> },
            ],
          }))}
        />
      )}
      <Box>
        <Button onClick={reload}>Check again</Button>
      </Box>
    </Stack>
  );
};

const Page = () => {
  const [version, setVersion] = useState(ALL);
  const { data: versions, error } = useLoad('release.versions');
  return (
    <Stack space="space.200">
      <Text>A release is ready when every rule it puts at risk has an answer that is still valid.</Text>
      {error && <Failure title="Versions could not be listed" message={error} />}
      <Select value={version} onChange={setVersion} options={[ALL, ...(versions ?? []).map((v) => ({ label: v.name, value: v.id }))]} />
      <Report versionId={version.value} />
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Page />
  </React.StrictMode>,
);
