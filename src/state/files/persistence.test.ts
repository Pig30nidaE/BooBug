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

// Examples are read-only, so edits happen in a project folder file.
function addProject(actions: ReturnType<typeof createSessionActions>): void {
  actions.openProject(
    {
      name: 'lab',
      access: 'readwrite',
      notice: null,
      entries: [{ path: 'a.c', text: EXAMPLE_SOURCE }],
    },
    null,
  );
}
function setup() {
  const store = createStore(initialWorkspace(EXAMPLES));
  const persistence = createMemoryPersistence();
  const clock = fakeTimers();
  const autosave = startAutosave(store, persistence, { timers: clock.timers });
  const actions = createSessionActions(store, createController(), autosave);
  addProject(actions);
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
  await autosave.flush();
  assert.equal(store.getState().notice, null);
  assert.equal(openText(store).text, EDITED);
});

test('successful autosave preserves a notice from a separate workspace operation', async () => {
  const { store, actions, autosave, persistence } = setup();
  actions.editOpenFile(EDITED);
  actions.setNotice('main.c already exists. Choose another file name.');
  await autosave.flush();
  assert.equal(persistence.files.get(openText(store).id)?.text, EDITED);
  assert.equal(store.getState().notice, 'main.c already exists. Choose another file name.');
  autosave.stop();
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
  addProject(actions);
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

test('closing the folder removes its files from storage', async () => {
  const { persistence, autosave, actions } = setup();
  actions.editOpenFile(EDITED);
  await autosave.flush();
  assert.equal(persistence.files.size, 1);
  actions.closeFolder('f1');
  await autosave.flush();
  assert.equal(persistence.files.size, 0);
});
test('a new store restores stored files and reopens the last open file', async () => {
  const first = setup();
  first.actions.editOpenFile(EDITED);
  await first.autosave.flush();
  const savedOpen = openText(first.store);
  const store = createStore(initialWorkspace(EXAMPLES));
  assert.equal(await restoreWorkspace(store, first.persistence, createController()), true);
  const state = store.getState();
  assert.equal(state.files.length, 2);
  assert.equal(state.openFileId, savedOpen.id);
  assert.equal(openText(store).text, EDITED);
  assert.equal(state.session, null);
  assert.equal(state.files[0].text, EXAMPLE_SOURCE);
  assert.equal(state.files[0].readOnly, true);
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
function legacyRecord(id: string, origin: string): unknown {
  return { id, name: 'a.c', origin, kind: 'c', text: EDITED, savedText: EDITED };
}
test('records of older versions are deleted from storage and leave the tabs', async () => {
  const persistence = createMemoryPersistence();
  persistence.legacy.set('local:1', legacyRecord('local:1', 'local'));
  persistence.legacy.set('user:1', legacyRecord('user:1', 'user'));
  persistence.folders.set('local:1', {});
  persistence.openTabs = ['local:1', 'user:1'];
  persistence.openFileId = 'user:1';
  const store = createStore(initialWorkspace(EXAMPLES));
  assert.equal(await restoreWorkspace(store, persistence, createController()), true);
  const { files, folders, openTabs, openFileId } = store.getState();
  assert.deepEqual(files.filter((f) => f.origin !== 'example'), []);
  assert.deepEqual(folders, []);
  assert.deepEqual(openTabs.filter((id) => !id.startsWith('example')), []);
  assert.equal(openFileId?.startsWith('example') ?? true, true);
  assert.equal(persistence.legacy.size, 0);
  assert.equal(persistence.folders.size, 0);
  assert.deepEqual(persistence.openTabs, []);
  assert.equal(persistence.openFileId, null);
});
test('two stored folders leave one: the folder of the open file', async () => {
  const persistence = createMemoryPersistence();
  const file = (id: string, origin: `folder:${string}`): WorkspaceFile => ({
    id: `${origin}/${id}`,
    name: id,
    origin,
    kind: 'c',
    text: EDITED,
    savedText: EDITED,
    path: id,
    backing: 'download',
    readOnly: false,
  });
  await persistence.saveFile(file('a.c', 'folder:f1'));
  await persistence.saveFile(file('b.c', 'folder:f2'));
  await persistence.saveFolderSources([
    { id: 'f1', name: 'one', access: 'readonly' },
    { id: 'f2', name: 'two', access: 'readonly' },
  ]);
  await persistence.saveFolderHandle('f1', {});
  await persistence.saveFolderHandle('f2', {});
  await persistence.saveOpenTabs(['folder:f1/a.c', 'folder:f2/b.c']);
  await persistence.saveOpenFileId('folder:f1/a.c');
  const store = createStore(initialWorkspace(EXAMPLES));
  await restoreWorkspace(store, persistence, createController());
  const state = store.getState();
  assert.deepEqual(state.folders.map((f) => f.id), ['f1']);
  assert.deepEqual(state.files.filter((f) => f.origin !== 'example').map((f) => f.id), [
    'folder:f1/a.c',
  ]);
  assert.deepEqual(state.openTabs, ['folder:f1/a.c']);
  assert.deepEqual([...persistence.files.keys()], ['folder:f1/a.c']);
  assert.deepEqual([...persistence.folders.keys()], ['f1']);
  assert.deepEqual(persistence.folderSources.map((f) => f.id), ['f1']);
  assert.deepEqual(persistence.openTabs, ['folder:f1/a.c']);
});
