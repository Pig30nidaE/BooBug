import type { NativeRunRequest, NativeRunResult } from './native/protocol.ts';
import { hasUnappliedEdits } from './source-history.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { listCodingTargets, replaceCodingTarget } from './coding-targets.ts';
import { createSessionActions, openFile } from './session-actions.ts';
import { createStore, initialWorkspace } from './store.ts';
import type { WorkspaceFile } from './types.ts';

const SOURCE = '#include <stdlib.h>\n/* 999 👻 */\nint main() {\n' +
  '  int count = 3; // 444\n  int p = malloc(16);\n' +
  '  if (count < 7) {\n    count = count + 1;\n  }\n' +
  '  free(p);\n  return count;\n}\n';

function file(text = SOURCE): WorkspaceFile {
  return { id: 'test', name: 'main.c', origin: 'folder:f1', kind: 'c', text,
    savedText: text, readOnly: false };
}

test('coding targets use parsed literal offsets through includes, comments and Unicode', () => {
  const source = file();
  const targets = listCodingTargets(source);
  assert.deepEqual(targets.map(t => [t.kind, t.name, t.room, t.line, t.value]), [
    ['declaration', 'count', 'main', 4, 3],
    ['allocation', 'p', 'main', 5, 16],
    ['comparison', 'count', 'main', 6, 7],
  ]);
  for (const target of targets) {
    assert.equal(source.text.slice(target.from, target.to), target.original);
    const changed = replaceCodingTarget(source, target, 21);
    assert.ok(changed.ok);
    assert.equal(changed.text, SOURCE.slice(0, target.from) + '21' + SOURCE.slice(target.to));
  }
});

test('unsupported and ambiguous expressions remain direct-editor only', () => {
  for (const source of [
    'int main() {\n  int x = 1 + 2;\n  int p = malloc(2 * 4);\n' +
      '  if (x < 3 + 4) {\n    x = x + 1;\n  }\n  return x;\n}\n',
    'int main() {\n  int x = 012;\n  return x;\n}\n',
    'int main() {\n  int x = 2147483648;\n  return x;\n}\n',
    'int main() {\n  printf("int x = 3;");\n  return 0;\n}\n',
    'int main(void) {\n  int *p = malloc(16);\n  return 0;\n}\n',
  ]) assert.deepEqual(listCodingTargets(file(source)), [], source);
});

test('replacement rejects stale files, forged ranges and values outside the supported range',
  () => {
  const source = file();
  const target = listCodingTargets(source)[0];
  assert.ok(target);
  assert.equal(replaceCodingTarget({
    ...source, text: SOURCE + '// changed\n'
  }, target, 5).ok, false);
  assert.equal(replaceCodingTarget({ ...source, id: 'another' }, target, 5).ok, false);
  assert.equal(replaceCodingTarget(source, {
    ...target, from: 0, to: 3, original: '#in'
  }, 5).ok, false);
  assert.equal(replaceCodingTarget({ ...source, readOnly: true }, target, 5).ok, false);
  for (const value of [-1, 1.5, NaN, Infinity, 2_147_483_648]) {
    assert.equal(replaceCodingTarget(source, target, value).ok, false);
  }
});

// The product uses clang. A controlled bridge response exercises the draft/accept contract.
function codingStore() {
  const base = initialWorkspace([{ name: 'coding.c', text: SOURCE }]);
  const project: WorkspaceFile = {
    id: 'folder:f1/coding.c', name: 'coding.c', origin: 'folder:f1', kind: 'c', text: SOURCE,
    savedText: SOURCE, readOnly: false, path: 'coding.c', backing: 'download',
  };
  const store = createStore({
    ...base,
    files: [project],
    openFileId: project.id,
    openTabs: [project.id],
    folders: [{ id: 'f1', name: 'lab', access: 'readwrite', notice: null }],
  });
  const actions = createSessionActions(store, undefined, null, null, {
    async run(request: NativeRunRequest): Promise<NativeRunResult> {
      if (request.main.text.includes('count = ;')) {
        return { ok: false, stage: 'compile', message: 'expected expression', diagnostics: [
          { line: 2, column: 15, severity: 'error', message: 'expected expression' },
        ] };
      }
      const value = request.main.text.includes('count = 4') ? 5 : 4;
      return { ok: true, ms: 1, warnings: [], steps: [2, 3, 4].map(line => ({
        frames: [{ fn: 'main', file: request.main.path, line, vars: {} }], heap: [], output: '',
      })), end: { status: 'terminated', exitCode: value, message: null, line: null } };
    },
  });
  actions.setNativeAvailable(true);
  return { store, actions };
}
test('structured editing edits the project file in place and keeps the trace until apply', async () => {
  const { store, actions } = codingStore();
  await actions.runNative();
  const original = openFile(store.getState());
  assert.ok(original);
  const before = store.getState().session;
  const target = listCodingTargets(original)[0];
  assert.ok(target);
  const edit = replaceCodingTarget(original, target, 4);
  assert.ok(edit.ok);
  actions.editOpenFile(edit.text);
  const edited = openFile(store.getState());
  assert.ok(edited);
  assert.equal(edited.id, original.id);
  assert.equal(edited.savedText, SOURCE);
  assert.equal(edited.text, edit.text);
  assert.equal(store.getState().session, before);
  assert.equal(hasUnappliedEdits(store.getState(), before), true);
  await actions.runNative();
  assert.equal(store.getState().session?.source, edit.text);
  assert.equal(store.getState().session?.log.at(-1)?.returnValue, 5);
});

test('invalid direct edits retain the accepted native trace', async () => {
  const { store, actions } = codingStore();
  await actions.runNative();
  actions.runToEnd();
  const previous = store.getState().session;
  const invalid = SOURCE.replace('count = 3', 'count = ');
  actions.editOpenFile(invalid);
  await actions.runNative();
  assert.equal(store.getState().session, previous);
  assert.equal(openFile(store.getState())?.text, invalid);
  assert.ok(store.getState().sourceError);
});

test('discarding an invalid draft clears its error without replacing the accepted trace', async () => {
  const { store, actions } = codingStore();
  await actions.runNative();
  actions.runToEnd();
  actions.select(2);
  const accepted = store.getState().session;
  assert.ok(accepted);
  actions.editOpenFile(SOURCE.replace('count = 3', 'count = '));
  await actions.runNative();
  assert.ok(store.getState().sourceError);
  actions.editOpenFile(accepted.source);
  assert.equal(store.getState().sourceError, null);
  assert.equal(store.getState().session, accepted);
  assert.equal(store.getState().session?.selected, 2);
  assert.equal(openFile(store.getState())?.text, accepted.source);
  assert.equal(store.getState().mode, 'debug');
  assert.equal(hasUnappliedEdits(store.getState(), accepted), false);
});
