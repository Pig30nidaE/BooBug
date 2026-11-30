import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EMPTY_HISTORY, HISTORY_LIMIT, recordEdit, redoEdit, undoEdit } from './code-history.ts';

const A = 'int main() {\n  int x = 1;\n  if (x) {\n    x = 2;\n  }\n  return x;\n}\n';
const B = 'int main() {\n  int x = 1;\n  return x;\n}\n';
const C = 'int main() {\n  return x;\n}\n';

test('undo brings back a deleted block exactly, and redo deletes it again', () => {
  const files = new Map([['f', B]]);
  const textOf = (id: string) => files.get(id);
  let h = recordEdit(EMPTY_HISTORY, { fileId: 'f', before: A, after: B, label: 'Deleted line 3' });
  const undone = undoEdit(h, textOf);
  assert.deepEqual(undone.apply, { fileId: 'f', text: A, label: 'Deleted line 3' });
  h = undone.history;
  files.set('f', A);
  const redone = redoEdit(h, textOf);
  assert.deepEqual(redone.apply, { fileId: 'f', text: B, label: 'Deleted line 3' });
});

test('several edits undo newest first', () => {
  const files = new Map([['f', C]]);
  const textOf = (id: string) => files.get(id);
  let h = recordEdit(EMPTY_HISTORY, { fileId: 'f', before: A, after: B, label: 'one' });
  h = recordEdit(h, { fileId: 'f', before: B, after: C, label: 'two' });
  const first = undoEdit(h, textOf);
  assert.equal(first.apply?.text, B);
  files.set('f', B);
  const second = undoEdit(first.history, textOf);
  assert.equal(second.apply?.text, A);
  files.set('f', A);
  assert.equal(undoEdit(second.history, textOf).apply, null);
});

test('an edit whose file changed since is dropped instead of overwriting typing', () => {
  const files = new Map([['f', `${B}// typed later\n`]]);
  const h = recordEdit(EMPTY_HISTORY, { fileId: 'f', before: A, after: B, label: 'x' });
  const step = undoEdit(h, (id) => files.get(id));
  assert.equal(step.apply, null);
  assert.equal(step.history.undo.length, 0);
});

test('a new edit clears redo, no-op edits are not recorded, and the stack is bounded', () => {
  const files = new Map([['f', B]]);
  let h = recordEdit(EMPTY_HISTORY, { fileId: 'f', before: A, after: B, label: 'x' });
  h = undoEdit(h, (id) => files.get(id)).history;
  assert.equal(h.redo.length, 1);
  h = recordEdit(h, { fileId: 'f', before: A, after: C, label: 'y' });
  assert.equal(h.redo.length, 0);
  assert.equal(recordEdit(h, { fileId: 'f', before: A, after: A, label: 'z' }), h);
  for (let i = 0; i < HISTORY_LIMIT + 10; i++) {
    h = recordEdit(h, { fileId: 'f', before: `${i}`, after: `${i + 1}`, label: 'n' });
  }
  assert.equal(h.undo.length, HISTORY_LIMIT);
});
