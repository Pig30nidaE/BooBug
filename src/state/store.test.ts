import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { createSessionActions, openFile } from './session-actions.ts';
import { createStore, initialWorkspace } from './store.ts';

function fresh() {
  const store = createStore(initialWorkspace());
  return { store, actions: createSessionActions(store) };
}

test('subscribe fires on change and stops after unsubscribe', () => {
  const { store, actions } = fresh();
  let calls = 0;
  const stop = store.subscribe(() => {
    calls += 1;
  });
  actions.stepOver();
  assert.equal(calls, 1);
  stop();
  actions.stepOver();
  assert.equal(calls, 1);
  assert.equal(store.getState().session?.selected, 2);
});

test('editOpenFile with the same text does not notify', () => {
  const { store, actions } = fresh();
  let calls = 0;
  store.subscribe(() => {
    calls += 1;
  });
  actions.editOpenFile(EXAMPLE_SOURCE);
  assert.equal(calls, 0);
  actions.editOpenFile(`${EXAMPLE_SOURCE}// edit\n`);
  assert.equal(calls, 1);
  const file = openFile(store.getState());
  assert.equal(file?.text, `${EXAMPLE_SOURCE}// edit\n`);
  assert.equal(file?.savedText, EXAMPLE_SOURCE);
});

test('runToEnd, select and resumeWithEdits go through the controller', () => {
  const { store, actions } = fresh();
  actions.runToEnd();
  assert.equal(store.getState().session?.log.length, 31);
  actions.select(5);
  assert.equal(store.getState().session?.selected, 5);
  actions.editOpenFile(EXAMPLE_SOURCE.replace('sum = sum + sq;', 'sum = sum + sq + 1;'));
  actions.resumeWithEdits();
  assert.equal(
    store.getState().session?.notice,
    'Kept 10 snapshots, dropped 21 (first changed line 13).',
  );
});

test('a parse error on reset is kept as sourceError and the session stays', () => {
  const { store, actions } = fresh();
  const before = store.getState().session;
  actions.editOpenFile(EXAMPLE_SOURCE.replace('sum = sum + sq;', 'sum = sum +;'));
  actions.reset();
  assert.deepEqual(store.getState().sourceError, {
    line: 13,
    message: 'Expected an expression but found ";"',
  });
  assert.equal(store.getState().session, before);
});

test('saveOpenFile marks the open file as saved', () => {
  const { store, actions } = fresh();
  actions.editOpenFile(`${EXAMPLE_SOURCE}// note\n`);
  actions.saveOpenFile();
  const file = openFile(store.getState());
  assert.equal(file?.savedText, `${EXAMPLE_SOURCE}// note\n`);
  assert.equal(file?.text, file?.savedText);
});
