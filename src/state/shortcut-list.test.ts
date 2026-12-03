import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EDITOR_SHORTCUTS } from './shortcut-list.ts';

test('no shortcut key is listed twice', () => {
  const keys = EDITOR_SHORTCUTS.map((s) => s.keys);
  assert.equal(new Set(keys).size, keys.length);
});

test('group B has the five agreed editor shortcuts', () => {
  assert.deepEqual(
    EDITOR_SHORTCUTS.filter((s) => s.group === 'B').map((s) => s.keys),
    ['Mod+S', 'Mod+Alt+B', 'Mod+Alt+N', 'Mod+Alt+W', 'Mod+Alt+O'],
  );
});

test('group B keys do not reuse keys that CodeMirror or the browser already own', () => {
  const taken = ['Mod+Enter', 'Mod+Shift+\\', 'Mod+N', 'Mod+W', 'Mod+O'];
  for (const entry of EDITOR_SHORTCUTS.filter((s) => s.group === 'B')) {
    assert.ok(!taken.includes(entry.keys), entry.keys);
  }
});
test('group B names the project folder actions', () => {
  const b = EDITOR_SHORTCUTS.filter((s) => s.group === 'B');
  assert.equal(b.find((s) => s.keys === 'Mod+Alt+N')?.action, 'New file in project folder');
  assert.equal(b.find((s) => s.keys === 'Mod+Alt+O')?.action, 'Open folder');
});
