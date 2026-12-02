import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EDITOR_SHORTCUTS } from '../../state/shortcut-list.ts';
import { KEY_CODE } from '../../state/keys.ts';
import { DEBUGGER_SHORTCUTS, matchDebuggerShortcut } from './shortcuts.ts';

test('matchDebuggerShortcut maps F5, F10, F11, Shift+F11, F2 and ignores modified or unknown keys', () => {
  const base = { metaKey: false, ctrlKey: false, altKey: false, shiftKey: false };
  assert.equal(matchDebuggerShortcut({ ...base, code: KEY_CODE.F5 }), 'continue');
  assert.equal(matchDebuggerShortcut({ ...base, code: KEY_CODE.F10 }), 'stepOver');
  assert.equal(matchDebuggerShortcut({ ...base, code: KEY_CODE.F11 }), 'stepIn');
  assert.equal(matchDebuggerShortcut({ ...base, code: KEY_CODE.F11, shiftKey: true }), 'stepOut');
  assert.equal(matchDebuggerShortcut({ ...base, code: KEY_CODE.F2 }), 'toggleView');

  assert.equal(matchDebuggerShortcut({ ...base, code: KEY_CODE.F5, ctrlKey: true }), null);
  assert.equal(matchDebuggerShortcut({ ...base, code: KEY_CODE.F10, shiftKey: true }), null);
  assert.equal(matchDebuggerShortcut({ ...base, code: KEY_CODE.KeyS, metaKey: true }), null);
});

test('DEBUGGER_SHORTCUTS never collide with EDITOR_SHORTCUTS', () => {
  const editorKeys = new Set(EDITOR_SHORTCUTS.map((s) => s.keys.toLowerCase()));
  for (const s of DEBUGGER_SHORTCUTS) {
    assert.equal(editorKeys.has(s.keys.toLowerCase()), false, `collision on ${s.keys}`);
  }
});
