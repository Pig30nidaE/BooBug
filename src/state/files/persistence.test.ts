import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../../example-program.ts';
import { createController } from '../session.ts';
import { createSessionActions } from '../session-actions.ts';
import { createStore, initialWorkspace } from '../store.ts';
import type { WorkspaceFile } from '../types.ts';
import { createMemoryPersistence } from './memory-persistence.ts';
import {
  type Persistence,
  restoreWorkspace,
  SAVE_FAILED_NOTICE,
  startAutosave,
  type Timers,
} from './persistence.ts';

const EXAMPLES = [{ name: 'lantern-sample.c', text: EXAMPLE_SOURCE }];
const EDITED = 'int main() {\n  return 1;\n}\n';

function fakeTimers() {
  let pending: (() => void) | null = null;
  const timers: Timers = {
    set: (fn) => {
      pending = fn;
      return 1;
    },
    clear: () => {
      pending = null;
    },
  };
  return {
    timers,
    armed: () => pending !== null,
    fire() {
      const fn = pending;
      pending = null;
      fn?.();
    },
  };
}

function setup() {
  const store = createStore(initialWorkspace(EXAMPLES));
  const persistence = createMemoryPersistence();
  const clock = fakeTimers();
  const autosave = startAutosave(store, persistence, { timers: clock.timers });
  const actions = createSessionActions(store, createController(), autosave);
  return { store, persistence, clock, autosave, actions };
}

function openText(store: ReturnType<typeof createStore>): WorkspaceFile {
  const state = store.getState();
  return state.files.find((f) => f.id === state.openFileId) as WorkspaceFile;
}

test('nothing is written before the timer fires, and many edits make one write', async () => {
  const { store, persistence, clock, autosave, actions } = setup();
  actions.editOpenFile(EDITED);
  actions.editOpenFile(`${EDITED}// more\n`);
  assert.equal(persistence.files.size, 0);
  assert.ok(clock.armed());
  clock.fire();
  await autosave.flush();
  assert.equal(persistence.files.size, 1);
  const file = openText(store);
  assert.equal(persistence.files.get(file.id)?.text, `${EDITED}// more\n`);
  assert.equal(file.savedText, file.text);
  assert.equal(persistence.openFileId, file.id);
});

test('a write failure sets a notice, keeps the text, and does not retry in a loop', async () => {
  const { store, persistence, clock, autosave, actions } = setup();
  persistence.failWrites = true;
  actions.editOpenFile(EDITED);
  clock.fire();
  await autosave.flush();
  const state = store.getState();
  assert.equal(state.notice, SAVE_FAILED_NOTICE);
  assert.equal(openText(store).text, EDITED);
  assert.notEqual(openText(store).savedText, EDITED);
  assert.equal(clock.armed(), false);
  persistence.failWrites = false;
  actions.saveOpenFile();
  await autosave.flush();
  assert.equal(store.getState().notice, null);
  assert.equal(openText(store).savedText, EDITED);
});

test('text typed during a write stays unsaved', async () => {
  const store = createStore(initialWorkspace(EXAMPLES));
  const inner = createMemoryPersistence();
  let release: () => void = () => {};
  const gate = new Promise<void>((resolve) => {
    release = resolve;
  });
  const slow: Persistence = {
    ...inner,
    saveFile: async (file) => {
      await gate;
      return inner.saveFile(file);
    },
  };
  const clock = fakeTimers();
  const autosave = startAutosave(store, slow, { timers: clock.timers });
  const actions = createSessionActions(store);
  actions.editOpenFile(EDITED);
  const writing = autosave.flush();
  await new Promise((resolve) => setImmediate(resolve)); // the write has started and waits
  actions.editOpenFile(`${EDITED}// later\n`);
  release();
  await writing;
  const file = openText(store);
  assert.equal(inner.files.get(file.id)?.text, EDITED);
  assert.notEqual(file.savedText, file.text);
  assert.ok(clock.armed());
});

test('saveOpenFile writes at once without waiting for the timer', async () => {
  const { store, persistence, actions } = setup();
  actions.editOpenFile(EDITED);
  actions.saveOpenFile();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(persistence.files.get(openText(store).id)?.text, EDITED);
  assert.equal(openText(store).savedText, EDITED);
});

test('deleting a file removes it from storage', async () => {
  const { persistence, autosave, actions } = setup();
  actions.createFile();
  await autosave.flush();
  assert.equal(persistence.files.size, 1);
  const id = [...persistence.files.keys()][0];
  actions.deleteFile(id);
  await autosave.flush();
  assert.equal(persistence.files.size, 0);
});

test('a new store restores stored files and reopens the last open file', async () => {
  const first = setup();
  first.actions.editOpenFile(EDITED);
  first.actions.createFile();
  first.actions.editOpenFile('int main() {\n  return 2;\n}\n');
  await first.autosave.flush();
  const savedOpen = openText(first.store);

  const store = createStore(initialWorkspace(EXAMPLES));
  assert.equal(await restoreWorkspace(store, first.persistence, createController()), true);
  const state = store.getState();
  assert.equal(state.files.length, 3);
  assert.equal(state.openFileId, savedOpen.id);
  assert.equal(openText(store).text, savedOpen.text);
  assert.equal(openText(store).savedText, savedOpen.text);
  assert.ok(state.session !== null);
  const copy = state.files.find((f) => f.copyOfId !== undefined);
  assert.equal(copy?.copyOfId, 'example:lantern-sample.c');
  assert.equal(state.files[0].text, EXAMPLE_SOURCE);
});

test('a failed load sets a notice and reports false', async () => {
  const store = createStore(initialWorkspace(EXAMPLES));
  const broken: Persistence = {
    ...createMemoryPersistence(),
    loadAll: () => Promise.reject(new Error('blocked')),
  };
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    assert.equal(await restoreWorkspace(store, broken, createController()), false);
  } finally {
    console.warn = originalWarn;
  }
  assert.ok(store.getState().notice?.startsWith('Saved files could not be loaded'));
});
