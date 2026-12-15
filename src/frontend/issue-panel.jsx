import React, { useState } from 'react';
import ForgeReconciler, { Box, Button, ButtonGroup, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Text, TextArea, User } from '@forge/react';
import { FORMER_USER } from '../core/people.js';
import { call, Failure, StatusLozenge, useLoad } from './common.jsx';

const RuleCard = ({ result, onDone }) => {
  const { rule, status, reasons, answer, changed, current, blocking } = result;
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [reopened, setReopened] = useState(false);

  const submit = async (verdict) => {
    setBusy(true);
    setError('');
    try {
      await call('panel.answer', { ruleId: rule.id, verdict, reason, seen: current });
      setReason('');
      setReopened(false);
      await onDone();
    } catch (failure) {
      setError(failure.message);
    }
    setBusy(false);
  };

  return (
    <Box>
      <Stack space="space.100">
        <Inline space="space.100" alignBlock="center" shouldWrap>
          <Heading size="small">{rule.title}</Heading>
          <StatusLozenge status={status} />
          <Lozenge appearance={rule.severity === 'critical' ? 'removed' : 'default'}>{rule.severity}</Lozenge>
        </Inline>
        <Text>{rule.statement}</Text>
        <Text>
          {reasons.length ? `Why it is here: ${reasons.join(', ')}.` : 'No longer matches this issue. Confirm that this is right.'}
          {rule.owner ? ` Owner: ${rule.owner}.` : ''}
        </Text>
        {status === 'voided' && <Text>Answer again. Changed since the last answer: {changed.join(', ')}.</Text>}
        {answer && (
          <Inline space="space.050" alignBlock="center" shouldWrap>
            {answer.accountId === FORMER_USER ? <Text>Former user</Text> : <User accountId={answer.accountId} />}
            <Text>
              answered "{answer.verdict.replace('_', ' ')}" on {answer.at.slice(0, 10)}: {answer.reason}
            </Text>
          </Inline>
        )}
        {blocking || reopened ? (
          <Stack space="space.100">
            <TextArea placeholder="What did you check? Leave out people's names." value={reason} onChange={(event) => setReason(event.target.value)} />
            <ButtonGroup>
              <Button appearance="primary" isDisabled={busy} onClick={() => submit('holds')}>Still holds</Button>
              <Button isDisabled={busy} onClick={() => submit('changes')}>Changes the rule</Button>
              <Button appearance="subtle" isDisabled={busy} onClick={() => submit('not_relevant')}>Not relevant</Button>
            </ButtonGroup>
          </Stack>
        ) : (
          <Box>
            <Button appearance="subtle" onClick={() => setReopened(true)}>Answer again</Button>
          </Box>
        )}
        {error && <Failure title="Not saved" message={error} />}
      </Stack>
    </Box>
  );
};

const Panel = () => {
  const { loading, data, error, reload } = useLoad('panel.load');
  if (loading) return <Spinner />;
  if (error) return <Failure title="Rules could not be checked" message={`${error} Treat this issue as not cleared.`} />;

  const { results, ruleCount } = data;
  const open = results.filter((r) => r.blocking).length;
  return (
    <Stack space="space.200">
      {!ruleCount && (
        <SectionMessage appearance="information" title="No rules yet">
          <Text>An administrator can add them in Space settings, under Apps, Still True rules.</Text>
        </SectionMessage>
      )}
      {ruleCount > 0 && !results.length && <Text>None of the {ruleCount} rules is put at risk by this issue.</Text>}
      {results.length > 0 && (
        <SectionMessage appearance={open ? 'warning' : 'success'}>
          <Text>{open ? `${open} of ${results.length} rule checks still open.` : `All ${results.length} rule checks are answered.`}</Text>
        </SectionMessage>
      )}
      {results.map((result) => (
        <RuleCard key={result.rule.id} result={result} onDone={reload} />
      ))}
      <Box>
        <Button appearance="subtle" onClick={reload}>Check again</Button>
      </Box>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Panel />
  </React.StrictMode>,
);
