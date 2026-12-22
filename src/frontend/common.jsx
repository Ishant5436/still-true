import React, { useCallback, useEffect, useState } from 'react';
import { Lozenge, SectionMessage, Text } from '@forge/react';
import { invoke } from '@forge/bridge';
import { newestOnly } from '../core/newest.js';

export const call = async (name, payload = {}) => {
  const response = await invoke(name, payload);
  if (response?.error) throw new Error(response.error);
  return response?.data;
};

/**
 * Load on mount and whenever the payload changes. reload() keeps the old data on screen.
 * refresh() is for checks nobody asked for: if one fails, the screen stays as it is.
 */
export const useLoad = (name, payload) => {
  const [state, setState] = useState({ loading: true });
  const [request] = useState(newestOnly);
  const key = JSON.stringify(payload ?? {});
  const run = useCallback((report) => request(() => call(name, JSON.parse(key)), report), [request, name, key]);
  const reload = useCallback(() => run(setState), [run]);
  const refresh = useCallback(() => run((outcome) => outcome.data && setState(outcome)), [run]);
  useEffect(() => {
    setState({ loading: true });
    reload();
  }, [reload]);
  return { ...state, reload, refresh, setData: (data) => setState({ data }) };
};

const STATUS = {
  unanswered: ['Not answered', 'removed'],
  voided: ['Answer voided', 'moved'],
  changes: ['Changes the rule', 'removed'],
  holds: ['Holds', 'success'],
  not_relevant: ['Not relevant', 'default'],
};

export const labelOf = (status) => STATUS[status][0];

export const StatusLozenge = ({ status }) => (
  <Lozenge appearance={STATUS[status][1]}>{STATUS[status][0]}</Lozenge>
);

export const Failure = ({ title, message }) => (
  <SectionMessage appearance="error" title={title}>
    <Text>{message}</Text>
  </SectionMessage>
);
