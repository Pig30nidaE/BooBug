import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../../example-program.ts';
import { createSessionActions, openFile } from '../session-actions.ts';
import { createStore, initialWorkspace } from '../store.ts';
import { createController } from '../session.ts';
import { exampleId } from './examples.ts';
import { NEW_FILE_TEMPLATE } from './new-file-template.ts';

const LEAK = 'int main() {\n  int p = malloc(8);\n  return 0;\n}\n';
const EXAMPLES = [
  { name: 'lantern-sample.c', text: EXAMPLE_SOURCE },
  { name: 'leak.c', text: LEAK },
];

function fresh() {
  const store = createStore(initialWorkspace(EXAMPLES));
  return { store, actions: createSessionActions(store) };
}

test('the new file template parses and runs to a clean exit', () => {
  const ctrl = createController();
  const created = ctrl.createSession(NEW_FILE_TEMPLATE);
  assert.ok(created.ok);
  const end = ctrl.runToEnd(created.value);
  assert.equal(end.log[end.log.length - 1].status, 'terminated');
});

test('lantern-sample.c on disk matches the built-in example source', () => {
  const disk = readFileSync(new URL('../../../examples/interp/lantern-sample.c', import.meta.url));
  assert.equal(disk.toString('utf8'), EXAMPLE_SOURCE);
});

test('initialWorkspace lists the examples and opens the first', () => {
  const { store } = fresh();
  const state = store.getState();
  assert.deepEqual(
    state.files.map((f) => [f.id, f.origin]),
    [
      ['example:lantern-sample.c', 'example'],
      ['example:leak.c', 'example'],
    ],
  );
  assert.equal(state.openFileId, exampleId('lantern-sample.c'));
});

test('editing an example creates a user copy and keeps the original and the session', () => {
  const { store, actions } = fresh();
  const sessionBefore = store.getState().session;
  actions.editOpenFile(`${EXAMPLE_SOURCE}// x\n`);
  const state = store.getState();
  const original = state.files[0];
  const copy = openFile(state);
  assert.equal(original.text, EXAMPLE_SOURCE);
  assert.equal(copy?.origin, 'user');
  assert.equal(copy?.name, 'lantern-sample (copy).c');
  assert.equal(copy?.copyOfId, original.id);
  assert.equal(copy?.text, `${EXAMPLE_SOURCE}// x\n`);
  assert.equal(copy?.savedText, EXAMPLE_SOURCE);
  assert.equal(state.files.length, 3);
  assert.equal(state.session, sessionBefore);
  actions.editOpenFile(`${EXAMPLE_SOURCE}// y\n`);
  assert.equal(store.getState().files.length, 3);
});

test('opening an example that has a copy opens the copy', () => {
  const { store, actions } = fresh();
  actions.editOpenFile(`${EXAMPLE_SOURCE}// x\n`);
  const copyId = store.getState().openFileId;
  actions.openFile('example:leak.c');
  assert.equal(store.getState().openFileId, 'example:leak.c');
  actions.openFile(exampleId('lantern-sample.c'));
  assert.equal(store.getState().openFileId, copyId);
  assert.equal(openFile(store.getState())?.text, `${EXAMPLE_SOURCE}// x\n`);
});

test('opening a file starts no run: C only runs on clang + lldb-dap after Start Debug', () => {
  const { store, actions } = fresh();
  actions.openFile('example:leak.c');
  assert.equal(openFile(store.getState())?.text, LEAK);
  assert.equal(store.getState().session, null);
  assert.equal(store.getState().sourceError, null);
});

test('createFile adds untitled-N.c with the template and opens it', () => {
  const { store, actions } = fresh();
  actions.createFile();
  actions.createFile();
  const files = store.getState().files;
  assert.deepEqual(
    files.slice(2).map((f) => [f.id, f.name, f.origin, f.text]),
    [
      ['user:1', 'untitled-1.c', 'user', NEW_FILE_TEMPLATE],
      ['user:2', 'untitled-2.c', 'user', NEW_FILE_TEMPLATE],
    ],
  );
  assert.equal(store.getState().openFileId, 'user:2');
  assert.equal(store.getState().session, null);
});

test('closeOpenFile keeps the file and its edits, and activates the neighbor tab', () => {
  const { store, actions } = fresh();
  actions.openFile('example:leak.c');
  actions.editOpenFile(`${LEAK}// kept\n`);
  const copyId = store.getState().openFileId as string;
  // The copy takes the example's tab.
  assert.deepEqual(store.getState().openTabs, ['example:lantern-sample.c', copyId]);
  actions.closeOpenFile();
  const state = store.getState();
  assert.equal(state.openFileId, 'example:lantern-sample.c');
  assert.deepEqual(state.openTabs, ['example:lantern-sample.c']);
  assert.equal(state.files.find((f) => f.id === copyId)?.text, `${LEAK}// kept\n`);
  actions.closeOpenFile();
  assert.equal(store.getState().openFileId, null);
});

test('tabs open after the active tab, and closing activates the right neighbor', () => {
  const { store, actions } = fresh();
  actions.createFile(); // user:1 after lantern
  actions.openFile('example:lantern-sample.c');
  actions.openFile('example:leak.c'); // after lantern, before user:1
  assert.deepEqual(store.getState().openTabs, [
    'example:lantern-sample.c',
    'example:leak.c',
    'user:1',
  ]);
  actions.closeTab('example:leak.c');
  assert.equal(store.getState().openFileId, 'user:1');
  actions.openFile('example:lantern-sample.c');
  actions.closeTab('user:1'); // an inactive tab: the active tab stays
  assert.equal(store.getState().openFileId, 'example:lantern-sample.c');
  actions.moveTab('example:lantern-sample.c', 5);
  assert.deepEqual(store.getState().openTabs, ['example:lantern-sample.c']);
});

test('switching tabs keeps each tab run where it was', () => {
  const { store, actions } = fresh();
  const made = createController().createSession(EXAMPLE_SOURCE);
  if (!made.ok) throw new Error(made.error.message);
  actions.replaceSession(made.value);
  actions.stepOver();
  actions.stepOver();
  const lanternRun = store.getState().session;
  actions.openFile('example:leak.c');
  assert.equal(store.getState().session, null);
  actions.openFile('example:lantern-sample.c');
  assert.equal(store.getState().session, lanternRun);
  // Closing drops the parked run; reopening starts with no run.
  actions.openFile('example:leak.c');
  actions.closeTab('example:lantern-sample.c');
  actions.openFile('example:lantern-sample.c');
  assert.equal(store.getState().session, null);
});

test('revertFile throws away edits', () => {
  const { store, actions } = fresh();
  actions.createFile();
  actions.editOpenFile('int main() {\n  return 3;\n}\n');
  actions.revertFile('user:1');
  assert.equal(openFile(store.getState())?.text, NEW_FILE_TEMPLATE);
});

test('closing the only file leaves no open file', () => {
  const store = createStore(initialWorkspace([EXAMPLES[0]]));
  const actions = createSessionActions(store);
  actions.closeOpenFile();
  assert.equal(store.getState().openFileId, null);
  assert.equal(store.getState().session, null);
});

test('a file with a C error opens without any built-in interpreter error (clang reports it)', () => {
  const { store, actions } = fresh();
  actions.createFile();
  actions.editOpenFile('int main() {\n  int x = ;\n  return 0;\n}\n');
  actions.closeTab('user:1');
  actions.openFile('user:1');
  const state = store.getState();
  assert.equal(state.session, null);
  assert.equal(state.sourceError, null);
});

test('deleteFile removes user files, moves the open file, and refuses examples', () => {
  const { store, actions } = fresh();
  assert.deepEqual(actions.deleteFile('example:leak.c'), {
    ok: false,
    reason: 'This file cannot be deleted.',
  });
  actions.createFile();
  assert.deepEqual(actions.deleteFile('user:1'), { ok: true });
  assert.equal(store.getState().files.length, 2);
  assert.equal(store.getState().openFileId, 'example:lantern-sample.c');
  assert.deepEqual(store.getState().openTabs, ['example:lantern-sample.c']);
});

test('renameFile keeps the extension and rejects empty, duplicate and path names', () => {
  const { store, actions } = fresh();
  actions.createFile();
  actions.createFile();
  assert.deepEqual(actions.renameFile('user:1', 'game'), { ok: true });
  assert.equal(store.getState().files.find((f) => f.id === 'user:1')?.name, 'game.c');
  assert.equal(actions.renameFile('user:2', 'game.c').ok, false);
  assert.equal(actions.renameFile('user:2', '  ').ok, false);
  assert.equal(actions.renameFile('user:2', 'a/b.c').ok, false);
  assert.equal(actions.renameFile('user:2', 'x.h').ok, false);
  assert.equal(actions.renameFile('example:leak.c', 'z.c').ok, false);
  assert.equal(store.getState().files.find((f) => f.id === 'user:2')?.name, 'untitled-2.c');
});
