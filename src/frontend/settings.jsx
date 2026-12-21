import React, { useState } from 'react';
import ForgeReconciler, { Box, Button, ButtonGroup, CodeBlock, DynamicTable, Heading, Inline, Label, SectionMessage, Select, Spinner, Stack, Text, TextArea, Textfield, Toggle } from '@forge/react';
import { call, Failure, useLoad } from './common.jsx';

const EMPTY = { title: '', statement: '', owner: '', severity: 'high', labels: '', components: '', keywords: '', risks: '' };
const SEVERITIES = ['critical', 'high', 'medium'].map((value) => ({ label: value, value }));
const asForm = (rule) => ({
  ...rule,
  labels: rule.labels.join(', '),
  components: rule.components.join(', '),
  keywords: rule.keywords.join(', '),
  risks: (rule.risks ?? []).join(', '),
});

// The edit form shows the full lists. Here the first few are enough to recognise the rule.
const brief = (words) => (words.length > 4 ? `${words.slice(0, 3).join(', ')} (+${words.length - 3})` : words.join(', '));
const scopeText = (rule) => {
  const tags = [...new Set([...rule.labels, ...rule.components])];
  const words = [rule.keywords, rule.risks ?? []].filter((list) => list.length).map(brief).join(' with ');
  return [tags.length && `is tagged ${brief(tags)}`, words && `mentions ${words}`].filter(Boolean).join(', or ');
};

const Field = ({ id, label, children }) => (
  <Box>
    <Label labelFor={id}>{label}</Label>
    {children}
  </Box>
);

const Settings = () => {
  const { loading, data, error, setData } = useLoad('settings.load');
  const [form, setForm] = useState(EMPTY);
  const [deleting, setDeleting] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState(null);
  const [csv, setCsv] = useState('');

  if (loading) return <Spinner />;
  if (error) return <Failure title="Rules could not be loaded" message={error} />;

  const run = async (work, done, place = 'rules') => {
    setBusy(true);
    setNotice(null);
    try {
      const result = await work();
      if (done) setNotice({ place, appearance: 'success', text: done(result) });
    } catch (failure) {
      setNotice({ place, appearance: 'error', text: failure.message });
    }
    setBusy(false);
  };
  // The page is long, so each message appears next to the button that caused it. Above the button, because
  // the window often ends just below it.
  const noticeAt = (place) =>
    notice?.place === place && (
      <SectionMessage appearance={notice.appearance}>
        <Text>{notice.text}</Text>
      </SectionMessage>
    );
  const update = async (name, payload) => setData(await call(name, payload));

  const field = (name) => ({
    id: name,
    value: form[name],
    onChange: (event) => setForm({ ...form, [name]: event.target.value }),
  });

  return (
    <Stack space="space.300">
      <Text>Write down what must never break. Each issue that touches a rule then needs an answer.</Text>

      <ButtonGroup>
        <Button isDisabled={busy} onClick={() => run(() => update('settings.addTemplates'), () => 'Finance controls added.')}>
          Add finance controls
        </Button>
        <Button
          isDisabled={busy}
          onClick={() =>
            run(
              async () => {
                const result = await call('settings.loadSample');
                setData(result.project);
                return result.keys;
              },
              (keys) => `Sample data is ready. Start with ${keys[0]}.`,
            )
          }
        >
          Load sample data
        </Button>
      </ButtonGroup>

      <Inline space="space.100" alignBlock="center">
        <Toggle
          id="second-person"
          isChecked={data.requireSecondPerson}
          onChange={() => run(() => update('settings.setSecondPerson', { value: !data.requireSecondPerson }))}
        />
        <Label labelFor="second-person">The assignee cannot clear rules on their own issue</Label>
      </Inline>
      {noticeAt('rules')}

      {data.rules.length === 0 ? (
        <Text>No rules yet.</Text>
      ) : (
        <DynamicTable
          rowsPerPage={20}
          head={{ cells: ['Rule', 'Statement', 'Applies when an issue', ''].map((content) => ({ key: content, content })) }}
          rows={data.rules.map((rule) => ({
            key: rule.id,
            cells: [
              { key: 'title', content: rule.title },
              { key: 'statement', content: rule.statement },
              { key: 'scope', content: scopeText(rule) },
              {
                key: 'actions',
                content: (
                  <ButtonGroup>
                    <Button
                      appearance="subtle"
                      onClick={() => {
                        setForm(asForm(rule));
                        setNotice({ place: 'rules', appearance: 'information', text: `Edit "${rule.title}" in the form below the table, then press Save rule.` });
                      }}
                    >
                      Edit
                    </Button>
                    <Button
                      appearance={deleting === rule.id ? 'danger' : 'subtle'}
                      isDisabled={busy}
                      onClick={() =>
                        deleting === rule.id
                          ? run(
                              async () => {
                                // A rule added again keeps its id, and must ask again before it is deleted.
                                setDeleting('');
                                await update('settings.deleteRule', { ruleId: rule.id });
                              },
                              () => 'Rule deleted.',
                            )
                          : setDeleting(rule.id)
                      }
                    >
                      {deleting === rule.id ? 'Confirm delete' : 'Delete'}
                    </Button>
                  </ButtonGroup>
                ),
              },
            ],
          }))}
        />
      )}

      <Stack space="space.100">
        <Heading size="medium">{form.id ? 'Edit rule' : 'Add a rule'}</Heading>
        <Field id="title" label="Title"><Textfield {...field('title')} /></Field>
        <Field id="statement" label="What must stay true"><TextArea {...field('statement')} /></Field>
        <Field id="owner" label="Owner (a team or role, not a person's name)"><Textfield {...field('owner')} /></Field>
        <Field id="labels" label="Labels, comma separated"><Textfield {...field('labels')} /></Field>
        <Field id="components" label="Components, comma separated"><Textfield {...field('components')} /></Field>
        <Field id="keywords" label="Keywords, comma separated: what the rule is about, such as payout or balance"><Textfield {...field('keywords')} /></Field>
        <Field id="risks" label="Risk words, comma separated: what could break it, such as skip or delete"><Textfield {...field('risks')} /></Field>
        <Text>An issue must mention one keyword and one risk word. Without risk words, it must mention two keywords, or the only one.</Text>
        <Field id="severity" label="Severity">
          <Select
            inputId="severity"
            options={SEVERITIES}
            value={SEVERITIES.find((o) => o.value === form.severity)}
            onChange={(option) => setForm({ ...form, severity: option.value })}
          />
        </Field>
        {noticeAt('form')}
        <ButtonGroup>
          <Button
            appearance="primary"
            isDisabled={busy}
            onClick={() =>
              run(
                async () => {
                  await update('settings.saveRule', { rule: form });
                  setForm(EMPTY);
                },
                () => 'Rule saved.',
                'form',
              )
            }
          >
            Save rule
          </Button>
          <Button
            appearance="subtle"
            onClick={() => {
              setForm(EMPTY);
              setNotice(null);
            }}
          >
            Clear
          </Button>
        </ButtonGroup>
      </Stack>

      <Stack space="space.100">
        <Heading size="medium">Audit record</Heading>
        <Text>Every answer and rule change, as CSV.</Text>
        {noticeAt('record')}
        <Box>
          <Button
            isDisabled={busy}
            onClick={() =>
              run(
                async () => {
                  const result = await call('settings.export');
                  setCsv(result.csv);
                  return result;
                },
                (r) => (r.truncated ? `The newest ${r.count} entries. Older ones are stored but not shown.` : `${r.count} entries.`),
                'record',
              )
            }
          >
            Show record
          </Button>
        </Box>
        {csv && <CodeBlock language="text" text={csv} />}
      </Stack>
    </Stack>
  );
};

ForgeReconciler.render(
  <React.StrictMode>
    <Settings />
  </React.StrictMode>,
);
