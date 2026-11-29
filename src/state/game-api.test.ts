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

test('parseRunArgs splits arguments respecting quotes', () => {
  assert.deepEqual(parseRunArgs(''), []);
  assert.deepEqual(parseRunArgs('status --verbose "hello world" \'a b\''), [
    'status',
    '--verbose',
    'hello world',
    'a b',
  ]);
});
