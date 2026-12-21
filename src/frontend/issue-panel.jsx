import React, { useEffect, useState } from 'react';
import ForgeReconciler, { Box, Button, ButtonGroup, Heading, Inline, Lozenge, SectionMessage, Spinner, Stack, Strong, Text, TextArea, User } from '@forge/react';
import { rovo } from '@forge/bridge';
import { FORMER_USER } from '../core/people.js';
import { call, Failure, labelOf, StatusLozenge, useLoad } from './common.jsx';

const AGENT = { type: 'forge', agentKey: 'still-true-agent', agentName: 'Still True Rule Breaker' };

/** Shown only where Rovo is active. The agent argues against the change; it cannot answer a rule. */
const AskAgent = ({ issueKey }) => {
  const [enabled, setEnabled] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => {
    rovo.isEnabled().then(setEnabled, () => setEnabled(false));
  }, []);
  if (!enabled) return null;
  const ask = () =>
    rovo.open({ ...AGENT, prompt: `How could ${issueKey} break the rules that are still open?` }).catch((failure) => setError(failure.message));
  return (
    <>
      <Button onClick={ask}>Ask how this could break a rule</Button>
      {error && <Failure title="The agent could not be opened" message={error} />}
    </>
  );
};

const TITLES = { summary: 'Summary', description: 'Description', labels: 'Labels' };

const Edit = ({ part, before, after }) => (
  <Box>
    <Text><Strong>{TITLES[part]} before:</Strong> {before || '(empty)'}</Text>
    <Text><Strong>{TITLES[part]} now:</Strong> {after || '(empty)'}</Text>
  </Box>
);

const RuleCard = ({ result, onDone }) => {
  const { rule, status, reasons, answer, changed, edits = [], current, blocking } = result;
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
          {rule.owner && rule.owner !== 'Unassigned' ? ` Owner: ${rule.owner}.` : ''}
        </Text>
        {status === 'voided' && <Text>Answer again. Changed since the last answer: {changed.join(', ')}.</Text>}
        {edits.map((edit) => <Edit key={edit.part} {...edit} />)}
        {answer && (
          <Inline space="space.050" alignBlock="center" shouldWrap>
            {answer.accountId === FORMER_USER ? <Text>Former user</Text> : <User accountId={answer.accountId} />}
            <Text>
              answered "{labelOf(answer.verdict)}" on {answer.at.slice(0, 10)}: {answer.reason}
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

  const { issueKey, results, ruleCount } = data;
  const open = results.filter((r) => r.blocking).length;
  return (
    <Stack space="space.200">
      {!ruleCount && (
        <SectionMessage appearance="information" title="No rules yet">
          <Text>An administrator can add them in Space settings, under Apps, Still True rules.</Text>
        </SectionMessage>
      )}
      {ruleCount > 0 && !results.length && (
        <Text>
          No rule matched this issue ({ruleCount} checked). Matching compares words, labels and components, not meaning, so it
          can miss a risk. If a rule applies here, add one of its labels to the issue.
        </Text>
      )}
      {results.length > 0 && (
        <SectionMessage appearance={open ? 'warning' : 'success'}>
          <Text>{open ? `${open} of ${results.length} rule checks still open.` : 'Every rule check is answered.'}</Text>
        </SectionMessage>
      )}
      {results.map((result) => (
        <RuleCard key={result.rule.id} result={result} onDone={reload} />
      ))}
      <Inline space="space.100" alignBlock="center" shouldWrap>
        {open > 0 && <AskAgent issueKey={issueKey} />}
        <Button appearance="subtle" onClick={reload}>Check again</Button>
      </Inline>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Panel />
  </React.StrictMode>,
);
