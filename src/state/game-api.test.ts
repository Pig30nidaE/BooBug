import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { createGameApi } from './game-api.ts';
import { createController } from './session.ts';
import { createSessionActions } from './session-actions.ts';
import { createStore, initialWorkspace } from './store.ts';
import { parseRunArgs } from './native/native-run.ts';

test('game-api exposes location, selection, breakpoints, incremental run events and unsubscribes', () => {
  const store = createStore(initialWorkspace());
  const actions = createSessionActions(store);
  const made = createController().createSession(EXAMPLE_SOURCE);
  if (!made.ok) throw new Error(made.error.message);
  actions.replaceSession(made.value);
  const api = createGameApi(store);
  const loc0 = api.getExecutionLocation();
  assert.equal(loc0?.fn, 'main');
  assert.equal(loc0?.step, 0);

  const bpChanges: { added: readonly number[]; removed: readonly number[] }[] = [];
  const stopBp = api.onBreakpointsChanged((c) => bpChanges.push(c));
  actions.toggleBreakpoint(10);
  actions.toggleBreakpoint(10);
  stopBp();
  actions.toggleBreakpoint(12);
  assert.deepEqual(bpChanges, [
    { added: [10], removed: [] },
    { added: [], removed: [10] },
  ]);

  const events: string[] = [];
  const stopEvents = api.onRunEvent((e) => events.push(`${e.step}:${e.kind}`));
  actions.stepIn();
  actions.stepIn();
  stopEvents();
  actions.stepIn();
  assert.equal(events.length, 2);
  assert.equal(events[0], '1:call');
});

test('game API keeps its execution location, breakpoint set and events when all tabs close', () => {
  const store = createStore(initialWorkspace());
  const actions = createSessionActions(store);
  const made = createController().createSession(EXAMPLE_SOURCE);
  if (!made.ok) throw new Error(made.error.message);
  actions.replaceSession(made.value);
  actions.toggleBreakpoint(10);
  actions.appendConsoleLine('debug output');
  const api = createGameApi(store);
  const breakpoints: unknown[] = [];
  const events: number[] = [];
  const stopBreakpoints = api.onBreakpointsChanged(change => breakpoints.push(change));
  const stopEvents = api.onRunEvent(event => events.push(event.step));
  actions.closeOpenFile();
  assert.equal(store.getState().openFileId, null);
  assert.deepEqual([...api.getBreakpoints()], [10]);
  assert.deepEqual(api.getOutput(), ['debug output']);
  assert.equal(api.getExecutionLocation()?.step, 0);
  actions.stepIn();
  assert.equal(api.getExecutionLocation()?.step, 1);
  assert.deepEqual(events, [1]);
  assert.deepEqual(breakpoints, []);
  stopBreakpoints();
  stopEvents();
});

test('parseRunArgs splits arguments respecting quotes', () => {
  assert.deepEqual(parseRunArgs(''), []);
  assert.deepEqual(parseRunArgs('status --verbose "hello world" \'a b\''), [
    'status',
    '--verbose',
    'hello world',
    'a b',
  ]);
});
