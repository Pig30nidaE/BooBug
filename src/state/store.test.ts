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
  actions.stepIn();
  assert.equal(calls, 1);
  stop();
  actions.stepIn();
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

test('setCursor updates cursor without redundant notifications and bumps request on jump', () => {
  const { store, actions } = fresh();
  let calls = 0;
  store.subscribe(() => {
    calls += 1;
  });
  actions.setCursor(1, null);
  assert.equal(calls, 0);

  actions.setCursor(12, { kind: 'variable', name: 'sum' });
  assert.equal(calls, 1);
  assert.deepEqual(store.getState().cursor, { line: 12, selection: { kind: 'variable', name: 'sum' } });

  actions.setCursor(12, { kind: 'variable', name: 'sum' });
  assert.equal(calls, 1);

  actions.setCursor(20, { kind: 'stackFrame', index: 0 });
  assert.equal(calls, 2);
  assert.deepEqual(store.getState().cursor, {
    line: 20,
    selection: { kind: 'stackFrame', index: 0 },
    request: 1,
  });

  // Clicking the same stack frame again increments request so the editor scrolls again.
  actions.setCursor(20, { kind: 'stackFrame', index: 0 });
  assert.equal(calls, 3);
  assert.equal(store.getState().cursor.request, 2);
});

test('startDebug, toggleDebugView, editing in debug, and stopDebug manage app-wide mode', () => {
  const { store, actions } = fresh();
  assert.equal(store.getState().mode, 'edit');
  assert.equal(store.getState().debugFileId, null);

  actions.startDebug();
  assert.equal(store.getState().mode, 'debug');
  assert.equal(store.getState().debugView, 'play');
  assert.equal(store.getState().debugFileId, store.getState().openFileId);

  // Editing while in debug play view switches to explore view and follows the user copy.
  actions.editOpenFile(`${EXAMPLE_SOURCE}// patch\n`);
  assert.equal(store.getState().mode, 'debug');
  assert.equal(store.getState().debugView, 'explore');
  assert.equal(store.getState().debugFileId, store.getState().openFileId);

  // Switching to another tab keeps debug mode active.
  actions.createFile();
  assert.equal(store.getState().mode, 'debug');
  assert.notEqual(store.getState().debugFileId, store.getState().openFileId);

  actions.toggleDebugView();
  assert.equal(store.getState().debugView, 'play');

  actions.stopDebug();
  assert.equal(store.getState().mode, 'edit');
  assert.equal(store.getState().debugFileId, null);
});

test('stepIn enters calls, stepOver returns to start depth, stepOut returns to caller', () => {
  const { store, actions } = fresh();
  // Step 0 is `int total = fill(3);` in main (depth 1).
  actions.stepIn();
  const s1 = store.getState().session!;
  assert.equal(s1.log[s1.selected].frames.at(-1)?.fn, 'fill');
  assert.equal(s1.log[s1.selected].frames.length, 2);

  // Step out from fill returns to main (depth 1).
  actions.stepOut();
  const s2 = store.getState().session!;
  assert.equal(s2.log[s2.selected].frames.at(-1)?.fn, 'main');
  assert.equal(s2.log[s2.selected].frames.length, 1);

  // From step 0, stepOver executes fill(3) as a single step and stays in main.
  actions.reset();
  actions.stepOver();
  const s3 = store.getState().session!;
  assert.equal(s3.log[s3.selected].frames.at(-1)?.fn, 'main');
  assert.equal(s3.log[s3.selected].frames.length, 1);
  assert.ok(s3.selected > 1);
});
