import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeDebugSession, createSessionActions, executionFile, executionRun, openFile } from '../session-actions.ts';
import { acceptedSource, hasUnappliedEdits } from '../source-history.ts';
import { createStore, initialWorkspace } from '../store.ts';
import type { NativeRunRequest, NativeRunResult } from './protocol.ts';

const SOURCE = 'int main() {\n  int n = 1;\n  return n;\n}\n';

function success(value: number): NativeRunResult {
  return { ok: true, ms: 1, warnings: [], steps: [
    { frames: [{ fn: 'main', file: 'main.c', line: 3,
      vars: { n: { type: 'int', text: String(value), num: value } } }], heap: [], output: '' },
  ], end: { status: 'terminated', exitCode: value, message: null, line: null } };
}

function setup() {
  const pending: ((value: NativeRunResult) => void)[] = [];
  const requests: NativeRunRequest[] = [];
  const store = createStore(initialWorkspace());
  const actions = createSessionActions(store, undefined, null, null, {
    run: request => {
      requests.push(request);
      return new Promise<NativeRunResult>(resolve => pending.push(resolve));
    },
  });
  actions.setNativeAvailable(true);
  actions.openProject(
    { name: 'proj', access: 'readonly', notice: null, entries: [{ path: 'main.c', text: SOURCE }] },
    null,
  );
  return { store, actions, pending, requests };
}

test('a recording for an older draft cannot replace the accepted trace', async () => {
  const { store, actions, pending } = setup();
  const previous = store.getState().session;
  const run = actions.runNative();
  actions.editOpenFile(SOURCE.replace('n = 1', 'n = 2'));
  pending[0](success(1));
  await run;
  assert.equal(store.getState().session, previous);
  assert.equal(store.getState().native.status, 'failed');
  assert.match(store.getState().native.message ?? '', /Source changed/);
  assert.match(openFile(store.getState())?.text ?? '', /n = 2/);
});

test('a newer recording wins even if the older request finishes last', async () => {
  const { store, actions, pending } = setup();
  const first = actions.runNative();
  const second = actions.runNative();
  pending[1](success(2));
  await second;
  const accepted = store.getState().session;
  assert.equal(accepted?.log.at(-1)?.returnValue, 2);
  pending[0](success(1));
  await first;
  assert.equal(store.getState().session, accepted);
  assert.equal(store.getState().native.status, 'idle');
});

test('changing a sibling header invalidates a pending project recording', async () => {
  const { store, actions, pending } = setup();
  const folder = actions.openProject({ name: 'project', access: 'readonly', notice: null,
    entries: [{ path: 'main.c', text: SOURCE }, { path: 'value.h', text: '#define VALUE 1\n' }],
  }, null);
  const previous = store.getState().session;
  const run = actions.runNative();
  actions.refreshFolder(folder, [
    { path: 'main.c', text: SOURCE }, { path: 'value.h', text: '#define VALUE 2\n' },
  ], {});
  pending[0](success(1));
  await run;
  assert.equal(store.getState().session, previous);
  assert.equal(store.getState().native.status, 'failed');
});

test('compile failure retains the native trace and discard clears failed-draft diagnostics',
  async () => {
  const { store, actions, pending } = setup();
  const first = actions.runNative();
  pending[0](success(1));
  await first;
  const previous = store.getState().session;
  const invalid = SOURCE.replace('n = 1', 'n = ');
  actions.editOpenFile(invalid);
  const second = actions.runNative();
  pending[1]({ ok: false, stage: 'compile', message: 'expected expression', diagnostics: [
    { line: 2, column: 11, severity: 'error', message: 'expected expression' },
  ] });
  await second;
  assert.equal(store.getState().session, previous);
  assert.equal(openFile(store.getState())?.text, invalid);
  assert.equal(store.getState().mode, 'debug');
  assert.equal(store.getState().sourceError?.message, 'expected expression');
  assert.ok(store.getState().native.diagnostics.length > 0);
  actions.editOpenFile(SOURCE);
  assert.equal(store.getState().sourceError, null);
  assert.equal(store.getState().native.status, 'idle');
  assert.deepEqual(store.getState().native.diagnostics, []);
  assert.equal(store.getState().session, previous);
});

test('stopDebug invalidates an unfinished recording without re-entering debug', async () => {
  const { store, actions, pending } = setup();
  actions.startDebug();
  const accepted = store.getState().session;
  const run = actions.runNative();
  actions.stopDebug();
  pending[0](success(9));
  await run;
  assert.equal(store.getState().mode, 'edit');
  assert.equal(store.getState().debugFileId, null);
  assert.equal(store.getState().session, accepted);
  assert.equal(store.getState().native.status, 'idle');
});

test('Start Debug leaves startup to live LLDB and invalidates an older recording', async () => {
  const { store, actions, pending } = setup();
  const run = actions.runNative();
  actions.startDebug();
  const accepted = store.getState().session;
  pending[0](success(9));
  await run;
  assert.equal(store.getState().session, accepted);
  assert.equal(store.getState().native.status, 'idle');
});

for (const action of ['reset', 'resumeWithEdits'] as const) {
  test(`${action} starts a new native recording and rejects an obsolete result`, async () => {
    const { store, actions, pending } = setup();
    const run = actions.runNative();
    actions[action]();
    assert.equal(pending.length, 2);
    pending[0](success(9));
    await run;
    assert.equal(store.getState().native.status, 'running');
    pending[1](success(3));
    await Promise.resolve();
    assert.equal(store.getState().session?.log.at(-1)?.returnValue, 3);
    assert.equal(store.getState().native.status, 'idle');
  });
}

test('a new recording after stop wins over both old successes and old compile failures',
  async () => {
  const { store, actions, pending } = setup();
  const obsolete = actions.runNative();
  actions.stopDebug();
  const current = actions.runNative();
  pending[1](success(2));
  await current;
  const accepted = store.getState();
  pending[0]({ ok: false, stage: 'compile', diagnostics: [], message: 'obsolete error' });
  await obsolete;
  assert.equal(store.getState(), accepted);
  assert.equal(accepted.session?.log.at(-1)?.returnValue, 2);
  assert.equal(accepted.native.status, 'idle');
});

const PROJECT_MAIN = '#include "value.h"\nint main(void) {\n  return helper();\n}\n';
const PROJECT_HELPER = 'int helper(void) {\n  return 2;\n}\n';

function projectSetup() {
  const test = setup();
  const folder = test.actions.openProject({ name: 'project', access: 'readonly', notice: null,
    entries: [{ path: 'main.c', text: PROJECT_MAIN },
      { path: 'helper.c', text: PROJECT_HELPER }, { path: 'value.h', text: 'int helper(void);\n' }],
  }, null);
  const entryId = `folder:${folder}/main.c`;
  const helperId = `folder:${folder}/helper.c`;
  test.actions.openFile(helperId);
  return { ...test, folder, entryId, helperId };
}

test('a helper-tab recording belongs to the entry and records each accepted source', async () => {
  const { store, actions, pending, entryId, helperId } = projectSetup();
  const run = actions.runNative();
  pending[0](success(2));
  await run;
  const state = store.getState();
  const session = activeDebugSession(state);
  assert.ok(session);
  assert.equal(state.openFileId, helperId, 'keep the edited source tab');
  assert.equal(state.debugFileId, entryId, 'the project entry owns the trace');
  assert.equal(session.source, PROJECT_MAIN);
  assert.equal(session.entryFileId, entryId);
  assert.equal(session.sourceFiles?.length, 3);
  assert.equal(hasUnappliedEdits(state, session), false);
  const helper = openFile(state);
  assert.ok(helper);
  assert.equal(acceptedSource(state, helper), PROJECT_HELPER);
  actions.openFile(entryId);
  assert.equal(activeDebugSession(store.getState()), session);
  actions.openFile(helperId);
  assert.equal(activeDebugSession(store.getState()), session);
  actions.stepIn();
  assert.equal(store.getState().debugFileId, entryId);
  assert.equal(activeDebugSession(store.getState())?.selected, 1);
});

test('a live session update stays under its entry when a helper tab is open', async () => {
  const { store, actions, pending, entryId, helperId } = projectSetup();
  const run = actions.runNative();
  pending[0](success(2));
  await run;
  const previous = activeDebugSession(store.getState());
  assert.ok(previous);
  const updated = { ...previous, selected: previous.log.length - 1 };
  actions.replaceSession(updated, entryId);
  const state = store.getState();
  assert.equal(state.openFileId, helperId);
  assert.equal(state.debugFileId, entryId);
  assert.equal(state.session, null);
  assert.equal(activeDebugSession(state), updated);
  assert.equal(hasUnappliedEdits(state, updated), false);
});

test('closing the entry and remaining tabs preserves execution, console and breakpoints', async () => {
  const { store, actions, pending, entryId, helperId } = projectSetup();
  actions.openFile(entryId);
  actions.toggleBreakpoint(3);
  actions.openFile(helperId);
  const run = actions.runNative();
  pending[0](success(2));
  await run;
  actions.closeTab(entryId);
  actions.closeTab(helperId);
  assert.equal(store.getState().openFileId, null);
  assert.equal(store.getState().mode, 'debug');
  assert.equal(executionFile(store.getState())?.id, entryId);
  assert.ok(executionRun(store.getState()).breakpoints.has(3));
  actions.stepIn();
  assert.equal(executionRun(store.getState()).session?.selected, 1);
  actions.select(0);
  actions.continueRun();
  actions.select(0);
  actions.appendConsoleLine('message');
  assert.deepEqual(executionRun(store.getState()).output, ['message']);
  actions.clearConsole();
  assert.deepEqual(executionRun(store.getState()).output, []);
  assert.equal(store.getState().openFileId, null);
  actions.openFile(entryId);
  assert.ok(store.getState().breakpoints.has(3));
});

test('recording completes under its entry after the initiating tab closes', async () => {
  const { store, actions, pending, entryId, helperId } = projectSetup();
  const run = actions.runNative();
  actions.closeTab(helperId);
  actions.closeTab(entryId);
  pending[0](success(2));
  await run;
  assert.equal(store.getState().openFileId, null);
  assert.equal(store.getState().debugFileId, entryId);
  assert.equal(executionRun(store.getState()).session?.entryFileId, entryId);
});

test('removing the project ends its closed entry run', async () => {
  const { store, actions, pending, folder, entryId } = projectSetup();
  const run = actions.runNative();
  pending[0](success(2));
  await run;
  actions.closeTab(entryId);
  actions.closeFolder(folder);
  assert.equal(store.getState().mode, 'edit');
  assert.equal(store.getState().debugFileId, null);
  assert.equal(store.getState().parked.has(entryId), false);
});

test('closing the active entry parks its run while another tab stays open', async () => {
  const { store, actions, pending, entryId, helperId } = projectSetup();
  const run = actions.runNative();
  pending[0](success(2));
  await run;
  actions.openFile(entryId);
  actions.closeTab(entryId);
  assert.equal(store.getState().openFileId, helperId);
  actions.stepIn();
  assert.equal(executionRun(store.getState()).session?.selected, 1);
  assert.equal(store.getState().openFileId, helperId);
  assert.equal(store.getState().openTabs.includes(entryId), false);
});

test('closing a project invalidates its pending recording even if reopened', async () => {
  const { store, actions, pending } = setup();
  const folder = store.getState().folders[0].id;
  const run = actions.runNative();
  actions.closeFolder(folder);
  actions.openProject({ name: 'proj', access: 'readonly', notice: null,
    entries: [{ path: 'main.c', text: SOURCE }] }, null);
  pending[0](success(2));
  await run;
  assert.equal(store.getState().mode, 'edit');
  assert.equal(store.getState().native.status, 'idle');
  assert.equal(activeDebugSession(store.getState()), null);
});

test('helper changes, added files and header changes are project drafts', async () => {
  const { store, actions, pending, folder } = projectSetup();
  const run = actions.runNative();
  pending[0](success(2));
  await run;
  const accepted = activeDebugSession(store.getState());
  assert.ok(accepted);
  actions.editOpenFile(PROJECT_HELPER.replace('2', '3'));
  assert.equal(hasUnappliedEdits(store.getState(), accepted), true);
  const helper = openFile(store.getState());
  assert.ok(helper);
  assert.equal(acceptedSource(store.getState(), helper), PROJECT_HELPER);
  actions.editOpenFile(PROJECT_HELPER);
  assert.equal(hasUnappliedEdits(store.getState(), accepted), false);
  actions.refreshFolder(folder, [
    { path: 'main.c', text: PROJECT_MAIN }, { path: 'helper.c', text: PROJECT_HELPER },
    { path: 'value.h', text: 'int helper(void);\n// revised\n' },
  ], {});
  assert.equal(hasUnappliedEdits(store.getState(), accepted), true);
  actions.refreshFolder(folder, [
    { path: 'main.c', text: PROJECT_MAIN }, { path: 'helper.c', text: PROJECT_HELPER },
    { path: 'value.h', text: 'int helper(void);\n' }, { path: 'new.c', text: 'int other;\n' },
  ], {});
  assert.equal(hasUnappliedEdits(store.getState(), accepted), true);
});

test('helper compile failure preserves the parked trace and discard clears its error', async () => {
  const { store, actions, pending, entryId } = projectSetup();
  const first = actions.runNative();
  pending[0](success(2));
  await first;
  const accepted = activeDebugSession(store.getState());
  actions.editOpenFile(PROJECT_HELPER.replace('2', ''));
  actions.resumeWithEdits();
  assert.equal(pending.length, 2);
  assert.equal(store.getState().sourceError, null,
    'do not parse a native helper as a standalone program');
  pending[1]({ ok: false, stage: 'compile', message: 'expected expression', diagnostics: [
    { file: 'helper.c', line: 2, column: 10, severity: 'error', message: 'expected expression' },
  ] });
  await Promise.resolve();
  assert.equal(activeDebugSession(store.getState()), accepted);
  assert.equal(store.getState().debugFileId, entryId);
  assert.equal(store.getState().mode, 'debug');
  assert.ok(executionRun(store.getState()).sourceError);
  actions.editOpenFile(PROJECT_HELPER);
  assert.equal(executionRun(store.getState()).sourceError, null);
  assert.equal(hasUnappliedEdits(store.getState(), accepted), false);
  assert.equal(activeDebugSession(store.getState()), accepted);
});

test('successful helper apply updates its accepted source without confusing it with the entry',
  async () => {
  const { store, actions, pending } = projectSetup();
  const first = actions.runNative();
  pending[0](success(2));
  await first;
  const edited = PROJECT_HELPER.replace('2', '3');
  actions.editOpenFile(edited);
  actions.resumeWithEdits();
  pending[1](success(3));
  await Promise.resolve();
  const state = store.getState();
  const helper = openFile(state);
  assert.ok(helper);
  assert.equal(acceptedSource(state, helper), edited);
  assert.equal(activeDebugSession(state)?.source, PROJECT_MAIN);
  assert.equal(hasUnappliedEdits(state, activeDebugSession(state)), false);
});

for (const action of ['resumeWithEdits', 'reset'] as const) {
  test(`${action} records helper edits while a project header is the active tab`, async () => {
    const { store, actions, pending, requests, folder, entryId, helperId } = projectSetup();
    const first = actions.runNative();
    pending[0](success(2));
    await first;
    const edited = PROJECT_HELPER.replace('2', '3');
    actions.editOpenFile(edited);
    const headerId = `folder:${folder}/value.h`;
    actions.openFile(headerId);
    assert.equal(hasUnappliedEdits(store.getState(), activeDebugSession(store.getState())), true);
    actions[action]();
    assert.equal(pending.length, 2);
    assert.equal(requests[1].main.path, 'main.c');
    assert.equal(requests[1].files.find(file => file.path === 'helper.c')?.text, edited);
    pending[1](success(3));
    await Promise.resolve();
    const state = store.getState();
    assert.equal(state.openFileId, headerId);
    assert.equal(state.debugFileId, entryId);
    assert.equal(state.native.status, 'idle');
    assert.equal(state.session, null, 'a header does not own an executable session');
    assert.equal(activeDebugSession(state)?.log.at(-1)?.returnValue, 3);
    assert.equal(hasUnappliedEdits(state, activeDebugSession(state)), false);
    const helper = state.files.find(file => file.id === helperId);
    assert.ok(helper);
    assert.equal(acceptedSource(state, helper), edited);
  });

  test(`${action} from a header replaces a pending recording without getting stuck`, async () => {
    const { store, actions, pending, folder } = projectSetup();
    const first = actions.runNative();
    pending[0](success(2));
    await first;
    actions.editOpenFile(PROJECT_HELPER.replace('2', '3'));
    const obsolete = actions.runNative();
    actions.openFile(`folder:${folder}/value.h`);
    actions[action]();
    assert.equal(pending.length, 3);
    pending[1](success(2));
    await obsolete;
    assert.equal(store.getState().native.status, 'running');
    pending[2](success(3));
    await Promise.resolve();
    assert.equal(store.getState().native.status, 'idle');
    assert.equal(activeDebugSession(store.getState())?.log.at(-1)?.returnValue, 3);
    assert.equal(hasUnappliedEdits(store.getState(), activeDebugSession(store.getState())), false);
  });
}

test('header Apply sends an incomplete entry to the compiler and retains the accepted trace',
  async () => {
  const { store, actions, pending, requests, folder, entryId } = projectSetup();
  const first = actions.runNative();
  pending[0](success(2));
  await first;
  const accepted = activeDebugSession(store.getState());
  actions.openFile(entryId);
  actions.editOpenFile('int broken(');
  actions.openFile(`folder:${folder}/value.h`);
  actions.resumeWithEdits();
  assert.equal(pending.length, 2);
  assert.equal(requests[1].main.path, 'main.c');
  assert.equal(requests[1].main.text, 'int broken(');
  pending[1]({ ok: false, stage: 'compile', diagnostics: [], message: 'expected declaration' });
  await Promise.resolve();
  assert.equal(store.getState().native.status, 'failed');
  assert.equal(activeDebugSession(store.getState()), accepted);
  assert.match(executionRun(store.getState()).sourceError?.message ?? '', /expected declaration/);
});

import type { WorkspaceState } from '../types.ts';
import { applySyntaxCheck, checkRequest } from './native-run.ts';

function withBridge(): WorkspaceState {
  const s = initialWorkspace();
  return { ...s, native: { ...s.native, available: true } };
}

test('a clang check becomes the open file problems', () => {
  const s = withBridge();
  const file = s.files[0];
  const next = applySyntaxCheck(s, file.id, file.text, [
    { line: 2, column: 3, severity: 'error', message: 'expected expression' },
  ]);
  assert.equal(next.native.fileId, file.id);
  assert.equal(next.native.status, 'idle');
  assert.equal(next.native.diagnostics.length, 1);
  assert.equal(next.native.diagnostics[0].line, 2);
  assert.equal(next.native.diagnostics[0].source, 'compiler');
});

test('a check for text that has changed since, or during a run, is ignored', () => {
  const s = withBridge();
  const file = s.files[0];
  const found = [{ line: 1, column: 1, severity: 'error' as const, message: 'x' }];
  assert.equal(applySyntaxCheck(s, file.id, `${file.text} `, found), s);
  const running = { ...s, native: { ...s.native, status: 'running' as const } };
  assert.equal(applySyntaxCheck(running, file.id, file.text, found), running);
});

test('a check asks about the open file itself, not the entry file', () => {
  const s = withBridge();
  const file = s.files[0];
  const req = checkRequest(s, file);
  assert.equal(req.main.text, file.text);
  assert.deepEqual(req.files, []);
});
