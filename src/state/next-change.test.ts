import assert from 'node:assert/strict';
import { test } from 'node:test';
import { describeExecutionBeat } from './manor-execution.ts';
import { nativeSession } from './native/to-session.ts';
import type { NativeFrame, NativeStep } from './native/protocol.ts';
import { createController } from './session.ts';
import { createSessionActions, nextChangeSession } from './session-actions.ts';
import { createStore, initialWorkspace } from './store.ts';

const SOURCE = 'int helper(int n) {\n  int result = n + 1;\n  return result;\n}\n' +
  'int main() {\n  int n = 0;\n  while (n < 1) {\n    n = helper(n);\n  }\n' +
  '  int p = malloc(8);\n  if (n == 1) {\n    free(p);\n  }\n  return n;\n}\n';

function frame(line: number, text = '1', fn = 'main'): NativeFrame {
  return { fn, file: 'main.c', line, vars: { value: { num: null, type: 'double', text } } };
}

function observed(line: number, text = '1', output = ''): NativeStep {
  return { frames: [frame(line, text)], heap: [], output };
}

function recording(steps: readonly NativeStep[], error = false) {
  return nativeSession(SOURCE, 'main.c', { ok: true, ms: 1, warnings: [], steps,
    end: { status: error ? 'error' : 'terminated', exitCode: error ? null : 0,
      message: error ? 'memory access fault' : null, line: error ? 9 : null } });
}

function nativeStore(steps: readonly NativeStep[], error = false) {
  const store = createStore(initialWorkspace([{ name: 'main.c', text: SOURCE }]));
  const session = recording(steps, error);
  store.update(state => ({ ...state, session, mode: 'debug', debugFileId: state.openFileId }));
  return { store, actions: createSessionActions(store), session };
}

test('next change publishes once while skipping unchanged native observations', () => {
  const { store, actions, session } = nativeStore([
    observed(2), observed(3), observed(4), observed(5, '1.5'), observed(6, '1.5'),
  ]);
  let notifications = 0;
  store.subscribe(() => notifications++);
  actions.nextChange();
  assert.equal(notifications, 1);
  assert.equal(store.getState().session?.selected, 3);
  assert.equal(store.getState().session?.log, session.log);
  assert.equal(store.getState().session?.log.length, 6);
});

test('next change stops before a native breakpoint and can continue from it', () => {
  const { store, actions, session } = nativeStore([
    observed(2), observed(3), observed(4), observed(5),
  ]);
  actions.toggleBreakpoint(4);
  actions.nextChange();
  assert.equal(store.getState().session?.selected, 2);
  actions.nextChange();
  assert.equal(
    store.getState().session?.log[store.getState().session!.selected].status, 'terminated');
  assert.equal(store.getState().session?.log, session.log);
});

test('next change preserves native output, calls, returns, exit and faults as stops', () => {
  const { store, actions, session } = nativeStore([
    observed(2), observed(3), observed(4, '1', 'hello\n'), observed(5),
    { frames: [frame(5), frame(7, '1', 'helper')], heap: [], output: '' },
    { frames: [frame(5), frame(8, '1', 'helper')], heap: [], output: '' },
    observed(6), observed(9),
  ]);
  for (const expected of [2, 4, 6, 8]) {
    actions.nextChange();
    assert.equal(store.getState().session?.selected, expected);
    assert.equal(store.getState().session?.log, session.log);
  }
  assert.equal(store.getState().session?.log[2].stdout, 'hello\n');
  const fault = nativeStore([observed(2), observed(3), observed(4)], true);
  fault.actions.nextChange();
  assert.equal(fault.store.getState().session?.selected, 3);
  assert.equal(fault.store.getState().session?.log[3].status, 'error');
  assert.match(fault.store.getState().session?.log[3].error?.message ?? '', /memory access/);
});

test('next change stops on native heap bytes and retains allocation history', () => {
  const allocated: NativeStep = {
    ...observed(2), heap: [{ kind: 'alloc', ptr: '0x1000', size: 4, line: 2 }],
    memory: { '0x1000': { bytes: [0, 0, 0, 0], truncated: false } } };
  const unchanged: NativeStep = { ...observed(3), memory: allocated.memory };
  const written: NativeStep = { ...observed(4),
    memory: { '0x1000': { bytes: [1, 0, 0, 0], truncated: false } } };
  const { store, actions, session } = nativeStore([allocated, unchanged, written, observed(5)]);
  actions.nextChange();
  assert.equal(store.getState().session?.selected, 2);
  assert.equal(store.getState().session?.log, session.log);
  assert.deepEqual(session.log[0].heap[0].bytes, [0, 0, 0, 0]);
  assert.deepEqual(session.log[2].heap[0].bytes, [1, 0, 0, 0]);
});

test('next change stops when a native variable is no longer observed', () => {
  const empty: NativeStep = { ...observed(4), frames: [{ ...frame(4), vars: {} }] };
  const { store, actions, session } = nativeStore([
    observed(2), observed(3), empty,
    { ...empty, frames: [{ ...frame(5), vars: {} }] }, observed(6, '2'),
  ]);
  actions.nextChange();
  assert.equal(store.getState().session?.selected, 2);
  assert.equal(store.getState().session?.log, session.log);
  const removed = describeExecutionBeat(session.log[1], session.log[2], session.program);
  assert.equal(removed?.changes.length, 1);
  assert.equal(removed?.changes[0].name, 'value');
  assert.equal(removed?.changes[0].before, '1');
  assert.equal(removed?.changes[0].after, 'No longer observed');
  assert.equal(removed?.changes[0].value, undefined);
  actions.nextChange();
  assert.equal(store.getState().session?.selected, 4);
  assert.equal(store.getState().session?.log, session.log);
  const appeared = describeExecutionBeat(session.log[3], session.log[4], session.program);
  assert.equal(appeared?.changes[0].before, undefined);
  assert.equal(appeared?.changes[0].after, '2');
});

test('interpreter next change preserves every snapshot and stops at semantic events', () => {
  const initial = initialWorkspace([{ name: 'main.c', text: SOURCE }]);
  const created = createController().createSession(SOURCE);
  assert.ok(created.ok);
  const store = createStore({ ...initial, session: created.value });
  const actions = createSessionActions(store);
  let notifications = 0;
  store.subscribe(() => notifications++);
  const kinds = new Set<string>();
  for (let calls = 1; calls < 40; calls++) {
    const previous = store.getState().session;
    assert.ok(previous);
    actions.nextChange();
    const next = store.getState().session;
    assert.ok(next);
    assert.equal(notifications, calls);
    for (let i = 0; i < previous.log.length; i++) assert.equal(next.log[i], previous.log[i]);
    const beat = describeExecutionBeat(
      next.log[next.selected - 1], next.log[next.selected], next.program);
    assert.ok(beat);
    kinds.add(beat.kind);
    if (next.log[next.selected].status !== 'running') break;
  }
  for (const kind of [
    'declare', 'call', 'return', 'loop', 'branch', 'allocate', 'release', 'exit'
  ]) {
    assert.ok(kinds.has(kind), kind);
  }
  const ended = store.getState().session;
  assert.equal(ended?.log.at(-1)?.status, 'terminated');
  const count = notifications;
  actions.nextChange();
  assert.equal(store.getState().session, ended);
  assert.equal(notifications, count);
});

test('interpreter history navigation reuses snapshots and honors breakpoints', () => {
  const ctrl = createController();
  const created = ctrl.createSession(SOURCE);
  assert.ok(created.ok);
  const full = ctrl.runToEnd(created.value);
  const selected = ctrl.select(full, 0);
  const guarded = { ...ctrl, advance() { assert.fail('Recorded steps must not execute again'); } };
  const moved = nextChangeSession(guarded, selected, (_snapshot, line) => line === 7);
  assert.equal(moved.selected, 1);
  assert.equal(moved.log, full.log);
  assert.equal(moved.log[moved.selected], full.log[1]);
  assert.equal(moved.log.at(-1)?.returnValue, 1);
});

test('interpreter next change stops at a real runtime error', () => {
  const source = 'int main() {\n  int n = 3;\n  n = n / 0;\n  return n;\n}\n';
  const initial = initialWorkspace([{ name: 'fault.c', text: source }]);
  const created = createController().createSession(source);
  assert.ok(created.ok);
  const store = createStore({ ...initial, session: created.value });
  const actions = createSessionActions(store);
  actions.nextChange();
  actions.nextChange();
  const session = store.getState().session;
  assert.equal(session?.log[session.selected].status, 'error');
  assert.equal(session?.log[session.selected].error?.line, 3);
  assert.equal(session?.log.length, 3);
});
