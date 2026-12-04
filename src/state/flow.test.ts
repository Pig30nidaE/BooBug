import assert from 'node:assert/strict';
import { test } from 'node:test';
import { findResumeStep, mapLine, reenterStepFor } from './flow.ts';
import type { NativeRunRequest, NativeRunResult, NativeStep } from './native/protocol.ts';
import { createController } from './session.ts';
import { createSessionActions, executionRun, openFile } from './session-actions.ts';
import { createStore, initialWorkspace } from './store.ts';
import type { WorkspaceFile } from './types.ts';

const PROGRAM = [
  'int main(void) {',
  '  int x = 0;',
  '  x = x + 1; // x3',
  '  x = x * 2;',
  '  return x;',
  '}',
].join('\n');

// A stand-in for clang + lldb-dap: one step per statement line of main, in order. A line marked
// `// x3` runs three times, like a loop body.
function fakeRun(request: NativeRunRequest): NativeRunResult {
  const steps: NativeStep[] = [];
  request.main.text.split('\n').forEach((text, i) => {
    if (!/;/.test(text)) return;
    const times = text.includes('// x3') ? 3 : 1;
    for (let k = 0; k < times; k += 1) {
      steps.push({
        frames: [{ fn: 'main', file: request.main.path, line: i + 1, vars: {} }],
        heap: [],
        output: '',
      });
    }
  });
  return { ok: true, steps, end: { status: 'terminated', exitCode: 0, message: null, line: null }, warnings: [], ms: 1 };
}

function flowWorkspace() {
  const base = initialWorkspace();
  const project: WorkspaceFile = {
    id: 'folder:f1/main.c',
    name: 'main.c',
    origin: 'folder:f1',
    kind: 'c',
    text: PROGRAM,
    savedText: PROGRAM,
    readOnly: false,
    path: 'main.c',
    backing: 'download',
  };
  const store = createStore({
    ...base,
    files: [project],
    openFileId: project.id,
    openTabs: [project.id],
    folders: [{ id: 'f1', name: 'lab', access: 'readwrite', notice: null }],
  });
  let runs = 0;
  const runner = { run: async (request: NativeRunRequest) => { runs += 1; return fakeRun(request); } };
  const actions = createSessionActions(store, createController(), null, null, runner);
  actions.setNativeAvailable(true);
  return { store, actions, runs: () => runs };
}

function lineAt(store: ReturnType<typeof createStore>): number | undefined {
  const s = store.getState().session;
  return s === null ? undefined : s.log[s.selected].line;
}

test('mapLine follows lines moved by an edit and drops changed ones', () => {
  const before = 'a\nb\nc\nd';
  assert.equal(mapLine(before, before, 3), 3);
  assert.equal(mapLine(before, 'a\nnew\nb\nc\nd', 3), 4);
  assert.equal(mapLine(before, 'a\nc\nd', 3), 2);
  assert.equal(mapLine(before, 'a\nB\nc\nd', 2), null);
  assert.equal(mapLine(before, 'a\nB\nc\nd', 4), 4);
});

test('START records the open file into flow mode; STOP keeps the step in edit mode', async () => {
  const { store, actions } = flowWorkspace();
  await actions.startFlow();
  assert.equal(store.getState().mode, 'flow');
  assert.equal(store.getState().session?.selected, 0);
  actions.stepIn();
  actions.stepIn();
  actions.stopFlow();
  const state = store.getState();
  assert.equal(state.mode, 'edit');
  assert.equal(state.session?.selected, 2);
  assert.equal(state.flowResume?.line, 3);
  assert.equal(state.flowResume?.hitCount, 2);
});

test('START with unchanged code goes on in the same recording without a new run', async () => {
  const { store, actions, runs } = flowWorkspace();
  await actions.startFlow();
  actions.stepIn();
  actions.stopFlow();
  const session = store.getState().session;
  await actions.startFlow();
  assert.equal(runs(), 1);
  assert.equal(store.getState().mode, 'flow');
  assert.equal(store.getState().session, session);
  assert.equal(store.getState().session?.selected, 1);
});

for (const change of ['helper edit', 'header edit', 'source added', 'header removed'] as const) {
  test(`START re-records after a project ${change}`, async () => {
    const { store, actions, runs } = flowWorkspace();
    const main = store.getState().files[0];
    const helper: WorkspaceFile = { ...main, id: 'folder:f1/util.c', name: 'util.c',
      path: 'util.c', text: 'int util(void) { return 1; }', savedText: 'int util(void) { return 1; }' };
    const header: WorkspaceFile = { ...main, id: 'folder:f1/util.h', name: 'util.h',
      path: 'util.h', kind: 'h', text: 'int util(void);', savedText: 'int util(void);' };
    store.update(s => ({ ...s, files: [...s.files, helper, header] }));
    await actions.startFlow();
    actions.stepIn();
    actions.stopFlow();
    assert.equal(reenterStepFor(store.getState()), 1);
    if (change === 'helper edit' || change === 'header edit') {
      const file = change === 'helper edit' ? helper : header;
      actions.openFile(file.id);
      actions.editOpenFile(`${file.text}\n// changed`);
      actions.openFile(main.id);
    } else if (change === 'source added') {
      store.update(s => ({ ...s, files: [...s.files, { ...helper, id: 'folder:f1/other.c',
        name: 'other.c', path: 'other.c' }] }));
    } else {
      store.update(s => ({ ...s, files: s.files.filter(file => file.id !== header.id) }));
    }
    assert.equal(reenterStepFor(store.getState()), null);
    await actions.startFlow();
    assert.equal(runs(), 2);
    assert.equal(store.getState().mode, 'flow');
    assert.equal(store.getState().session?.selected, 1);
  });
}

test('changes outside the recorded project do not invalidate flow', async () => {
  const { store, actions, runs } = flowWorkspace();
  const main = store.getState().files[0];
  const other: WorkspaceFile = { ...main, id: 'folder:f2/other.c', origin: 'folder:f2',
    name: 'other.c', path: 'other.c', text: 'int other(void) { return 1; }' };
  store.update(s => ({ ...s, files: [...s.files, other] }));
  await actions.startFlow();
  actions.stepIn();
  actions.stopFlow();
  store.update(s => ({ ...s, files: s.files.map(file =>
    file.id === other.id ? { ...file, text: 'int other(void) { return 2; }' } : file) }));
  assert.equal(reenterStepFor(store.getState()), 1);
  const session = store.getState().session;
  await actions.startFlow();
  assert.equal(runs(), 1);
  assert.equal(store.getState().session, session);
});

test('START after an edit above the stop re-records and finds the same line and visit', async () => {
  const { store, actions, runs } = flowWorkspace();
  await actions.startFlow();
  actions.stepIn();
  actions.stepIn(); // second visit of line 3
  actions.stopFlow();
  const file = openFile(store.getState());
  assert.ok(file !== null);
  actions.editOpenFile(file.text.replace('  int x = 0;', '  int x = 0;\n  int y = 1;'));
  assert.equal(reenterStepFor(store.getState()), null);
  await actions.startFlow();
  assert.equal(runs(), 2);
  assert.equal(store.getState().mode, 'flow');
  assert.equal(lineAt(store), 4);
  const s = store.getState().session;
  assert.ok(s !== null);
  assert.equal(s.log.slice(0, s.selected + 1).filter((snap) => snap.line === 4).length, 2);
});

test('START after editing the stopped line goes on before the first edited line', async () => {
  const { store, actions } = flowWorkspace();
  await actions.startFlow();
  for (let i = 0; i < 4; i += 1) actions.stepIn(); // line 4
  assert.equal(lineAt(store), 4);
  actions.stopFlow();
  const file = openFile(store.getState());
  assert.ok(file !== null);
  actions.editOpenFile(file.text.replace('x = x * 2;', 'x = x * 3;'));
  await actions.startFlow();
  assert.equal(lineAt(store), 3);
  assert.match(store.getState().output.at(-1) ?? '', /goes on from step 3/);
});

test('reenterStepFor gives the stopped step only while the code is unchanged', async () => {
  const { store, actions } = flowWorkspace();
  assert.equal(reenterStepFor(store.getState()), null);
  await actions.startFlow();
  actions.stepIn();
  assert.equal(reenterStepFor(store.getState()), null, 'not while the flow plays');
  actions.stopFlow();
  assert.equal(reenterStepFor(store.getState()), 1);
});

test('editing while a flow plays stops it at the current step', async () => {
  const { store, actions } = flowWorkspace();
  await actions.startFlow();
  actions.stepIn();
  actions.editOpenFile(`${PROGRAM}\n`);
  assert.equal(store.getState().mode, 'edit');
  assert.equal(store.getState().flowResume?.step, 1);
});

test('findResumeStep falls back to the stopped step when no edited line runs', () => {
  const made = createController().createSession('int main() {\n  return 0;\n}\n');
  if (!made.ok) throw new Error(made.error.message);
  const found = findResumeStep(made.value, {
    fileId: 'x', fn: 'gone', line: 9, hitCount: 1, source: 'other', step: 5,
  });
  assert.equal(found.exact, false);
  assert.ok(found.step >= 0 && found.step < made.value.log.length);
});

test('setFlowSpeed changes the speed once', () => {
  const store = createStore(initialWorkspace());
  const actions = createSessionActions(store);
  let calls = 0;
  store.subscribe(() => { calls += 1; });
  actions.setFlowSpeed('fast');
  actions.setFlowSpeed('fast');
  assert.equal(store.getState().flowSpeed, 'fast');
  assert.equal(calls, 1);
});

test('a flow started from another file keeps that editor tab active', async () => {
  const store = createStore(initialWorkspace());
  const runner = { run: async (request: NativeRunRequest) => fakeRun(request) };
  const actions = createSessionActions(store, createController(), null, null, runner);
  actions.setNativeAvailable(true);
  actions.openProject({ name: 'demo', access: 'readwrite', notice: null, entries: [
    { path: 'main.c', text: PROGRAM }, { path: 'util.c', text: 'int util(void) {\n  return 1;\n}\n' },
  ] }, null);
  const util = store.getState().files.find((f) => f.path === 'util.c');
  assert.ok(util !== undefined);
  actions.openFile(util.id);
  await actions.startFlow();
  const s = store.getState();
  assert.equal(s.mode, 'flow');
  assert.equal(s.openFileId, util.id);
  assert.ok((executionRun(s).session?.log.length ?? 0) > 1);
});

test('flow keeps advancing after its entry tab closes and resumes after explicit stop', async () => {
  const { store, actions, runs } = flowWorkspace();
  const entry = store.getState().openFileId!;
  await actions.startFlow();
  actions.closeTab(entry);
  assert.equal(store.getState().openFileId, null);
  assert.equal(store.getState().mode, 'flow');
  actions.stepIn();
  assert.equal(executionRun(store.getState()).session?.selected, 1);
  actions.stopFlow();
  assert.equal(store.getState().mode, 'edit');
  actions.openFile(entry);
  await actions.startFlow();
  assert.equal(runs(), 1);
  assert.equal(executionRun(store.getState()).session?.selected, 1);
});

test('editing a recorded sibling stops flow without activating its entry', async () => {
  const { store, actions } = flowWorkspace();
  const main = store.getState().files[0];
  const helper = { ...main, id: 'folder:f1/helper.c', name: 'helper.c', path: 'helper.c', text: 'int helper;', savedText: 'int helper;' };
  store.update(state => ({ ...state, files: [...state.files, helper] }));
  await actions.startFlow();
  actions.openFile(helper.id);
  assert.equal(store.getState().mode, 'flow');
  actions.stepIn();
  actions.editOpenFile('int helper = 1;');
  assert.equal(store.getState().mode, 'edit');
  assert.equal(store.getState().flowResume?.step, 1);
  assert.equal(store.getState().openFileId, helper.id);
});
