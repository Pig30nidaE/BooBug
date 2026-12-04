import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../../example-program.ts';
import { createSessionActions, openFile } from '../session-actions.ts';
import { createStore, initialWorkspace } from '../store.ts';
import { createController } from '../session.ts';
import { exampleId } from './examples.ts';
import { resolveNewFilePath } from './file-ops.ts';
import type { WorkspaceFile } from '../types.ts';

const LEAK = 'int main() {\n  int p = malloc(8);\n  return 0;\n}\n';
const EXAMPLES = [
  { name: 'lantern-sample.c', text: EXAMPLE_SOURCE },
  { name: 'leak.c', text: LEAK },
];

function folderFile(name: string, text = LEAK): WorkspaceFile {
  return {
    id: `folder:f1/${name}`,
    name,
    origin: 'folder:f1',
    kind: 'c',
    text,
    savedText: text,
    readOnly: false,
    path: name,
    backing: 'download',
  };
}
function fresh(extra: readonly WorkspaceFile[] = []) {
  const base = initialWorkspace(EXAMPLES);
  const store = createStore({ ...base, files: [...base.files, ...extra] });
  return { store, actions: createSessionActions(store) };
}

test('lantern-sample.c on disk matches the built-in example source', () => {
  const disk = readFileSync(new URL('../../../examples/interp/lantern-sample.c', import.meta.url));
  assert.equal(disk.toString('utf8'), EXAMPLE_SOURCE);
});
test('initialWorkspace lists read-only examples and opens the first', () => {
  const { store } = fresh();
  const state = store.getState();
  assert.deepEqual(
    state.files.map((f) => [f.id, f.origin, f.readOnly]),
    [
      ['example:lantern-sample.c', 'example', true],
      ['example:leak.c', 'example', true],
    ],
  );
  assert.equal(state.openFileId, exampleId('lantern-sample.c'));
});
test('editing an example changes nothing: no copy, no new file, same state', () => {
  const { store, actions } = fresh();
  const before = store.getState();
  actions.editOpenFile(`${EXAMPLE_SOURCE}// x\n`);
  assert.equal(store.getState(), before);
  assert.equal(store.getState().files.length, 2);
  assert.equal(store.getState().files[0].text, EXAMPLE_SOURCE);
});
test('opening a file starts no run: C only runs on clang + lldb-dap after Start Debug', () => {
  const { store, actions } = fresh();
  actions.openFile('example:leak.c');
  assert.equal(openFile(store.getState())?.text, LEAK);
  assert.equal(store.getState().session, null);
  assert.equal(store.getState().sourceError, null);
});
test('editing a folder file changes its text and keeps savedText', () => {
  const { store, actions } = fresh([folderFile('a.c')]);
  actions.openFile('folder:f1/a.c');
  actions.editOpenFile(`${LEAK}// x\n`);
  const file = openFile(store.getState());
  assert.equal(file?.text, `${LEAK}// x\n`);
  assert.equal(file?.savedText, LEAK);
  assert.equal(store.getState().files.length, 3);
});
test('closeOpenFile keeps the file and its edits, and activates the neighbor tab', () => {
  const { store, actions } = fresh([folderFile('a.c')]);
  actions.openFile('folder:f1/a.c');
  actions.editOpenFile(`${LEAK}// kept\n`);
  assert.deepEqual(store.getState().openTabs, ['example:lantern-sample.c', 'folder:f1/a.c']);
  actions.closeOpenFile();
  const state = store.getState();
  assert.equal(state.openFileId, 'example:lantern-sample.c');
  assert.deepEqual(state.openTabs, ['example:lantern-sample.c']);
  assert.equal(state.files.find((f) => f.id === 'folder:f1/a.c')?.text, `${LEAK}// kept\n`);
  actions.closeOpenFile();
  assert.equal(store.getState().openFileId, null);
});
test('tabs open after the active tab, and closing activates the right neighbor', () => {
  const { store, actions } = fresh([folderFile('a.c')]);
  actions.openFile('folder:f1/a.c');
  actions.openFile('example:lantern-sample.c');
  actions.openFile('example:leak.c'); // after lantern, before a.c
  assert.deepEqual(store.getState().openTabs, [
    'example:lantern-sample.c',
    'example:leak.c',
    'folder:f1/a.c',
  ]);
  actions.closeTab('example:leak.c');
  assert.equal(store.getState().openFileId, 'folder:f1/a.c');
  actions.openFile('example:lantern-sample.c');
  actions.closeTab('folder:f1/a.c'); // an inactive tab: the active tab stays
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
  // Closing keeps the run, even while another tab is active.
  actions.openFile('example:leak.c');
  actions.closeTab('example:lantern-sample.c');
  actions.openFile('example:lantern-sample.c');
  assert.equal(store.getState().session, lanternRun);
});
test('revertFile throws away edits', () => {
  const { store, actions } = fresh([folderFile('a.c')]);
  actions.openFile('folder:f1/a.c');
  actions.editOpenFile('int main() {\n  return 3;\n}\n');
  actions.revertFile('folder:f1/a.c');
  assert.equal(openFile(store.getState())?.text, LEAK);
});
test('closing the only file leaves no open file', () => {
  const store = createStore(initialWorkspace([EXAMPLES[0]]));
  const actions = createSessionActions(store);
  actions.closeOpenFile();
  assert.equal(store.getState().openFileId, null);
  assert.equal(store.getState().session, null);
});
test('a file with a C error opens without any built-in interpreter error (clang reports it)', () => {
  const { store, actions } = fresh([folderFile('a.c')]);
  actions.openFile('folder:f1/a.c');
  actions.editOpenFile('int main() {\n  int x = ;\n  return 0;\n}\n');
  actions.closeTab('folder:f1/a.c');
  actions.openFile('folder:f1/a.c');
  const state = store.getState();
  assert.equal(state.session, null);
  assert.equal(state.sourceError, null);
});
test('resolveNewFilePath adds .c, keeps .h, and rejects unsafe or empty names', () => {
  assert.deepEqual(resolveNewFilePath('helper'), { path: 'helper.c' });
  assert.deepEqual(resolveNewFilePath(' lib/defs.h '), { path: 'lib/defs.h' });
  assert.deepEqual(resolveNewFilePath(''), { reason: 'File name is empty.' });
  assert.deepEqual(resolveNewFilePath('   '), { reason: 'File name is empty.' });
  for (const bad of ['../x.c', '/x.c', 'a/../b.c', 'a//b.c', 'a\\b.c', 'notes.txt.']) {
    assert.deepEqual(resolveNewFilePath(bad), { reason: 'Enter a valid relative .c or .h file path.' });
  }
});
