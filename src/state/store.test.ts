import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { createController } from './session.ts';
import { createSessionActions, openFile } from './session-actions.ts';
import { createStore, initialWorkspace } from './store.ts';
import type { WorkspaceFile } from './types.ts';

function fresh() {
  const store = createStore(initialWorkspace());
  return { store, actions: createSessionActions(store) };
}

// Examples are read-only, so tests that edit text open a project folder file first.
function freshProject() {
  const t = fresh();
  t.actions.openProject(
    {
      name: 'lab',
      access: 'readwrite',
      notice: null,
      entries: [{ path: 'a.c', text: EXAMPLE_SOURCE }],
    },
    null,
  );
  return t;
}
// A recorded run to step through. The app gets these from clang + lldb-dap; tests build one with
// the controller so they need no toolchain.
function running() {
  const t = fresh();
  const made = createController().createSession(EXAMPLE_SOURCE);
  if (!made.ok) throw new Error(made.error.message);
  t.actions.replaceSession(made.value);
  return t;
}

test('subscribe fires on change and stops after unsubscribe', () => {
  const { store, actions } = running();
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
  const { store, actions } = freshProject();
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

test('runToEnd and select move through the run', () => {
  const { store, actions } = running();
  actions.runToEnd();
  assert.equal(store.getState().session?.log.length, 31);
  actions.select(5);
  assert.equal(store.getState().session?.selected, 5);
});

test('without clang + lldb-dap, Reset and Resume with edits run nothing and report no C errors', () => {
  const { store, actions } = running();
  const before = store.getState().session;
  actions.editOpenFile(EXAMPLE_SOURCE.replace('sum = sum + sq;', 'sum = sum +;'));
  actions.reset();
  actions.resumeWithEdits();
  assert.equal(store.getState().sourceError, null);
  assert.equal(store.getState().session, before);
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
  const base = initialWorkspace();
  const project: WorkspaceFile = {
    id: 'folder:f1/a.c',
    name: 'a.c',
    origin: 'folder:f1',
    kind: 'c',
    text: EXAMPLE_SOURCE,
    savedText: EXAMPLE_SOURCE,
    readOnly: false,
    path: 'a.c',
    backing: 'download',
  };
  const store = createStore({
    ...base,
    files: [project, ...base.files],
    openFileId: project.id,
    openTabs: [project.id],
    folders: [{ id: 'f1', name: 'lab', access: 'readwrite', notice: null }],
  });
  const actions = createSessionActions(store);
  assert.equal(store.getState().mode, 'edit');
  assert.equal(store.getState().debugFileId, null);
  // The app enters debug mode when live LLDB hands over its first steps.
  const made = createController().createSession(EXAMPLE_SOURCE);
  if (!made.ok) throw new Error(made.error.message);
  actions.replaceSession(made.value);
  assert.equal(store.getState().mode, 'debug');
  assert.equal(store.getState().debugView, 'play');
  assert.equal(store.getState().debugFileId, store.getState().openFileId);

  // Editing while in debug play view switches to explore view and keeps following the file.
  actions.editOpenFile(`${EXAMPLE_SOURCE}// patch\n`);
  assert.equal(store.getState().mode, 'debug');
  assert.equal(store.getState().debugView, 'explore');
  assert.equal(store.getState().debugFileId, store.getState().openFileId);

  // Switching to another tab keeps debug mode active.
  actions.openFile(base.files[0].id);
  assert.equal(store.getState().mode, 'debug');
  assert.notEqual(store.getState().debugFileId, store.getState().openFileId);

  actions.toggleDebugView();
  assert.equal(store.getState().debugView, 'play');

  actions.stopDebug();
  assert.equal(store.getState().mode, 'edit');
  assert.equal(store.getState().debugFileId, null);
});

test('stepIn enters calls, stepOver returns to start depth, stepOut returns to caller', () => {
  const { store, actions } = running();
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
  actions.select(0);
  actions.stepOver();
  const s3 = store.getState().session!;
  assert.equal(s3.log[s3.selected].frames.at(-1)?.fn, 'main');
  assert.equal(s3.log[s3.selected].frames.length, 1);
  assert.ok(s3.selected > 1);
});

const REAL_C = 'int main(int argc, char **argv) {\n  if (!argv[0]) return 1;\n  return 0;\n}\n';

test('C never goes through the built-in interpreter: no session or C error until a real run', () => {
  const { store, actions } = fresh();
  assert.equal(store.getState().session, null, 'startup');
  actions.editOpenFile(REAL_C);
  actions.startDebug();
  assert.equal(store.getState().sourceError, null, 'Start Debug');
  assert.equal(store.getState().session, null);
  assert.equal(store.getState().mode, 'edit');
  actions.reset();
  actions.resumeWithEdits();
  assert.equal(store.getState().sourceError, null, 'Reset and Resume');
});

test('without clang + lldb-dap, Start Debug says what is needed', () => {
  const { store, actions } = fresh();
  actions.startDebug();
  assert.match(store.getState().output.at(-1) ?? '', /clang \+ lldb-dap/);
});

test('with the bridge connected, Start Debug leaves the start to live LLDB', () => {
  const { store, actions } = fresh();
  actions.setNativeAvailable(true);
  actions.startDebug();
  assert.deepEqual(store.getState().output, []);
  assert.equal(store.getState().session, null);
});
