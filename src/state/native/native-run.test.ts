import assert from 'node:assert/strict';
import { test } from 'node:test';
import { initialWorkspace } from '../store.ts';
import type { WorkspaceState } from '../types.ts';
import { applySyntaxCheck, checkRequest } from './native-run.ts';

function withBridge(): WorkspaceState {
  const s = initialWorkspace();
  return { ...s, native: { ...s.native, available: true } };
}

test('a clang check becomes the open file problems', () => {
  const s = withBridge();
  const file = s.files[0];
  const next = applySyntaxCheck(s, file.id, file.text, [
    { line: 2, column: 3, severity: 'error', message: 'expected expression' },
  ]);
  assert.equal(next.native.fileId, file.id);
  assert.equal(next.native.status, 'idle');
  assert.equal(next.native.diagnostics.length, 1);
  assert.equal(next.native.diagnostics[0].line, 2);
  assert.equal(next.native.diagnostics[0].source, 'compiler');
});

test('a check for text that has changed since, or during a run, is ignored', () => {
  const s = withBridge();
  const file = s.files[0];
  const found = [{ line: 1, column: 1, severity: 'error' as const, message: 'x' }];
  assert.equal(applySyntaxCheck(s, file.id, `${file.text} `, found), s);
  const running = { ...s, native: { ...s.native, status: 'running' as const } };
  assert.equal(applySyntaxCheck(running, file.id, file.text, found), running);
});

test('a check asks about the open file itself, not the entry file', () => {
  const s = withBridge();
  const file = s.files[0];
  const req = checkRequest(s, file);
  assert.equal(req.main.text, file.text);
  assert.deepEqual(req.files, []);
});
