import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../../example-program.ts';
import { createController } from '../session.ts';
import { createSessionActions, type DiskBridge } from '../session-actions.ts';
import { createStore, initialWorkspace } from '../store.ts';
import type { WorkspaceFile } from '../types.ts';
import { getHandle, hasHandle } from './handles.ts';
import { isPathContained, limitEntries, skippedNotice } from './limit-entries.ts';
import {
  classifyDrop,
  projectFolder,
  replaceBlockers,
} from './local-sources.ts';
import { createMemoryPersistence } from './memory-persistence.ts';
import { restoreWorkspace, startAutosave } from './persistence.ts';

const MAIN = 'int main() {\n  return 0;\n}\n';

function setup() {
  const written: WorkspaceFile[] = [];
  const downloaded: string[] = [];
  let fail: string | null = null;
  const disk: DiskBridge = {
    async write(file) {
      if (fail !== null) return { ok: false, reason: fail };
      written.push(file);
      return { ok: true };
    },
    download: (file) => downloaded.push(file.name),
  };
  const store = createStore(initialWorkspace());
  const actions = createSessionActions(store, createController(), null, disk);
  return { store, actions, written, downloaded, failWith: (r: string | null) => (fail = r) };
}

const ENTRIES = [
  { path: 'main.c', text: MAIN },
  { path: 'lib/util.h', text: 'int f();\n' },
];

test('isPathContained rejects paths that leave the folder', () => {
  for (const bad of ['', '/etc/x.c', '../x.c', 'a/../../x.c', 'a//b.c', 'C:/x.c', 'a\\b.c', './a.c']) {
    assert.equal(isPathContained(bad), false, bad);
  }
  assert.equal(isPathContained('src/main.c'), true);
});

test('limitEntries keeps source/text files, skips binaries, and cuts at the file and byte limits', () => {
  const many = Array.from({ length: 501 }, (_, i) => ({ path: `f${String(i).padStart(3, '0')}.c`, size: 1 }));
  const files = limitEntries([...many, { path: 'logo.png', size: 1 }, { path: 'app.o', size: 1 }]);
  assert.equal(files.kept.length, 500);
  assert.equal(files.notice, skippedNotice(500));
  const docs = limitEntries([
    { path: 'README.md', size: 12 },
    { path: 'Makefile', size: 12 },
    { path: 'notes.txt', size: 12 },
    { path: 'bin.exe', size: 12 },
  ]);
  assert.deepEqual(docs.kept.map((d) => d.path), ['Makefile', 'README.md', 'notes.txt']);
  assert.equal(docs.notice, null);
  const bytes = limitEntries(
    [
      { path: 'a.c', size: 3_000_000 },
      { path: 'b.c', size: 3_000_000 },
    ],
  );
  assert.deepEqual(bytes.kept.map((e) => e.path), ['a.c']);
  assert.equal(limitEntries([{ path: 'a.h', size: 1 }]).notice, null);
});

test('openProject opens the entry file even when the example is open', () => {
  const { store, actions } = setup();
  const id = actions.openProject(
    {
      name: 'proj',
      access: 'readwrite',
      notice: null,
      entries: [
        { path: 'a_helpers.c', text: 'int helper() {\n  return 1;\n}\n' },
        { path: 'src/game.c', text: MAIN },
      ],
    },
    {},
  );
  const state = store.getState();
  assert.equal(state.openFileId, `folder:${id}/src/game.c`);
  assert.equal(state.files.find((f) => f.id === state.openFileId)?.text, MAIN);
});

test('openProject lists the files, opens main.c, and makes headers read-only', () => {
  const { store, actions } = setup();
  const handle = { kind: 'directory' };
  const id = actions.openProject({ name: 'lab', access: 'readwrite', notice: null, entries: ENTRIES }, handle);
  const state = store.getState();
  assert.deepEqual(state.folders, [{ id, name: 'lab', access: 'readwrite', notice: null }]);
  const files = state.files.filter((f) => f.origin === `folder:${id}`);
  assert.deepEqual(files.map((f) => [f.name, f.path, f.readOnly, f.backing]), [
    ['main.c', 'main.c', false, 'handle'],
    ['util.h', 'lib/util.h', true, 'handle'],
  ]);
  assert.equal(state.openFileId, `folder:${id}/main.c`);
  assert.equal(getHandle(id), handle);
});

test('saving a folder file writes to disk and clears the dirty state', async () => {
  const { store, actions, written, failWith } = setup();
  const id = actions.openProject({ name: 'lab', access: 'readwrite', notice: null, entries: ENTRIES }, {});
  actions.openFile(`folder:${id}/main.c`);
  actions.editOpenFile('int main() {\n  return 1;\n}\n');
  failWith('denied');
  assert.equal((await actions.saveFile(`folder:${id}/main.c`)).ok, false);
  assert.match(store.getState().notice ?? '', /Could not write main\.c to disk: denied/);
  failWith(null);
  assert.deepEqual(await actions.saveFile(`folder:${id}/main.c`), { ok: true });
  const file = store.getState().files.find((f) => f.id === `folder:${id}/main.c`);
  assert.equal(file?.savedText, file?.text);
  assert.equal(written.at(-1)?.text, 'int main() {\n  return 1;\n}\n');
  assert.equal(store.getState().notice, null);
});

test('a file in a folder without a handle downloads on save', async () => {
  const { store, actions, downloaded } = setup();
  const folder = actions.openProject(
    { name: 'up', access: 'readonly', notice: null, entries: [{ path: 'mine.c', text: MAIN }] },
    null,
  );
  const id = `folder:${folder}/mine.c`;
  assert.equal(store.getState().openFileId, id);
  actions.editOpenFile('int main() {\n  return 2;\n}\n');
  await actions.saveFile(id);
  assert.deepEqual(downloaded, ['mine.c']);
  const file = store.getState().files.find((f) => f.id === id);
  assert.equal(file?.savedText, file?.text);
});

test('closeFolder removes its files and tabs; refreshFolder merges a new scan', () => {
  const { store, actions } = setup();
  const id = actions.openProject({ name: 'lab', access: 'prompt', notice: null, entries: ENTRIES }, {});
  actions.openFile(`folder:${id}/main.c`);
  actions.editOpenFile('int main() {\n  return 5;\n}\n');
  actions.refreshFolder(
    id,
    [
      { path: 'main.c', text: 'int main() {\n  return 9;\n}\n' },
      { path: 'new.c', text: MAIN },
    ],
    { access: 'readwrite' },
  );
  let state = store.getState();
  const main = state.files.find((f) => f.id === `folder:${id}/main.c`);
  assert.equal(main?.text, 'int main() {\n  return 5;\n}\n'); // edits kept
  assert.equal(main?.savedText, 'int main() {\n  return 9;\n}\n'); // compared to new disk text
  assert.ok(state.files.some((f) => f.id === `folder:${id}/new.c`));
  assert.ok(!state.files.some((f) => f.id === `folder:${id}/lib/util.h`)); // gone from disk
  assert.equal(state.folders[0].access, 'readwrite');
  actions.closeFolder(id);
  state = store.getState();
  assert.equal(state.folders.length, 0);
  assert.ok(!state.files.some((f) => f.origin === `folder:${id}`));
  // Opening the folder closed the example tabs, so no tab is left; the examples are back in Files.
  assert.deepEqual(state.openTabs, []);
});

test('the project folder, its tabs and its handle survive a reload', async () => {
  const store = createStore(initialWorkspace());
  const persistence = createMemoryPersistence();
  const autosave = startAutosave(store, persistence);
  const actions = createSessionActions(store, createController(), autosave);
  const dirHandle = { kind: 'directory' };
  const rw = actions.openProject({ name: 'lab', access: 'readwrite', notice: null, entries: ENTRIES }, dirHandle);
  actions.openFile(`folder:${rw}/main.c`);
  actions.editOpenFile('int main() {\n  return 7;\n}\n');
  await autosave.flush();
  autosave.stop();
  const edited = store.getState().files.find((f) => f.id === `folder:${rw}/main.c`);
  assert.notEqual(edited?.savedText, edited?.text); // storage does not mark disk files saved
  const next = createStore(initialWorkspace([{ name: 'lantern-sample.c', text: EXAMPLE_SOURCE }]));
  assert.equal(await restoreWorkspace(next, persistence, createController()), true);
  const state = next.getState();
  assert.deepEqual(state.folders.map((f) => [f.name, f.access, f.notice]), [['lab', 'prompt', null]]);
  assert.deepEqual(state.openTabs, store.getState().openTabs);
  assert.equal(state.openFileId, `folder:${rw}/main.c`);
  const restored = state.files.find((f) => f.id === `folder:${rw}/main.c`);
  assert.equal(restored?.text, 'int main() {\n  return 7;\n}\n');
  assert.equal(restored?.savedText, MAIN);
  assert.ok(hasHandle(rw));
});
test('opening another folder replaces the project and never reuses its id', () => {
  const { store, actions } = setup();
  const first = actions.openProject({ name: 'lab', access: 'readwrite', notice: null, entries: ENTRIES }, {});
  actions.openFile(`folder:${first}/main.c`);
  actions.editOpenFile('int main() {\n  return 3;\n}\n');
  assert.deepEqual(replaceBlockers(store.getState()).map((f) => f.id), [`folder:${first}/main.c`]);
  const second = actions.openProject(
    { name: 'up', access: 'readonly', notice: null, entries: [{ path: 'other.c', text: MAIN }] },
    null,
  );
  const state = store.getState();
  assert.notEqual(second, first);
  assert.deepEqual(state.folders.map((f) => f.id), [second]);
  assert.equal(projectFolder(state)?.name, 'up');
  assert.ok(!state.files.some((f) => f.origin === `folder:${first}`));
  assert.ok(!state.openTabs.some((id) => id.startsWith(`folder:${first}/`)));
  assert.equal(state.openFileId, `folder:${second}/other.c`);
  assert.deepEqual(replaceBlockers(state), []);
});
test('replaceBlockers is empty without a project, and ignores examples', () => {
  const { store, actions } = setup();
  assert.equal(projectFolder(store.getState()), null);
  actions.openFile(store.getState().files[0].id);
  actions.editOpenFile('int main() {\n  return 4;\n}\n');
  assert.deepEqual(replaceBlockers(store.getState()), []);
});
test('classifyDrop opens the first folder and explains what it refused', () => {
  const rejected = 'Drop a folder to open it as the project. Single files cannot be opened.';
  assert.deepEqual(classifyDrop(['directory'], ['a']), { open: 0, notice: null });
  assert.deepEqual(classifyDrop(['directory', 'directory'], ['a', 'b']), {
    open: 0,
    notice: 'Only one folder can be the project. Opened a.',
  });
  assert.deepEqual(classifyDrop(['file', 'file'], ['x.c', 'y.c']), { open: null, notice: rejected });
  assert.deepEqual(classifyDrop(['file', 'directory'], ['x.c', 'b']), { open: 1, notice: rejected });
  assert.deepEqual(classifyDrop(['directory', 'file', 'directory'], ['a', 'x.c', 'c']), {
    open: 0,
    notice: `Only one folder can be the project. Opened a. ${rejected}`,
  });
});
