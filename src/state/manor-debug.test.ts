import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runLog } from '../interp/interpreter.ts';
import { parseProgram } from '../interp/parser.ts';
import type { Snapshot } from '../interp/types.ts';
import { debugSourceLines, frameDebugInstruction, nextDebugInstruction } from './manor-debug.ts';

const source = [
  'int scan(int count) {', '  count = count + 1;', '  return count;', '}',
  'int main() {', '  int count = scan(2);', '  return count;', '}',
].join('\n');
const parsed = parseProgram(source);
if (!parsed.ok) throw new Error(parsed.error.message);
const program = parsed.value;
const log = runLog(program);
const sources = debugSourceLines(source);

const native: Snapshot = {
  step: 0, status: 'running', file: 'lib/scan.c', line: 2,
  frames: [{ fn: 'scan', file: 'lib/scan.c', vars: {}, cont: [], pending: null }],
  heap: [], nextBlockId: 1, returnValue: null, error: null,
};

test('next instruction follows calls, writes, returns and history without executing them', () => {
  const inspect = (step: number) => {
    const next = nextDebugInstruction(log[step], program, sources);
    return next && [next.room, next.line, next.source];
  };
  assert.deepEqual(inspect(0), ['main', 6, 'int count = scan(2);']);
  assert.deepEqual(inspect(1), ['scan', 2, 'count = count + 1;']);
  assert.deepEqual(inspect(2), ['scan', 3, 'return count;']);
  assert.deepEqual(inspect(3), ['main', 7, 'return count;']);
  assert.deepEqual(inspect(1), ['scan', 2, 'count = count + 1;']);
  assert.equal(log[1].frames.at(-1)?.vars.count, 2);
});

test('stopped and unresolved snapshots do not advertise a next instruction', () => {
  assert.equal(nextDebugInstruction(log.at(-1)!, program, sources), null);
  assert.equal(nextDebugInstruction({ ...native, status: 'error',
    error: { line: 2, message: 'Division by zero' } }, program, sources), null);
  assert.equal(nextDebugInstruction({ ...log[0], frames: [] }, program, sources), null);
  assert.equal(nextDebugInstruction({ ...native, line: 0 }, program, sources), null);
  assert.equal(nextDebugInstruction({ ...native, file: undefined, line: undefined },
    { functions: [] }, sources), null);
});

test('native previews use the accepted source belonging to the next frame', () => {
  const accepted = debugSourceLines('entry source is not the helper', [
    { fileId: 'entry', path: 'main.c', text: 'int main() {\n  return scan(2);\n}' },
    { fileId: 'helper', path: 'lib/scan.c', text: 'int scan(int count) {\n  count = count + 1;\n  return count;\n}' },
  ], 'main.c');
  assert.deepEqual(nextDebugInstruction(native, { functions: [] }, accepted), {
    room: 'scan', file: 'lib/scan.c', line: 2, source: 'count = count + 1;',
  });
  assert.equal(nextDebugInstruction({ ...native, file: 'main.c',
    frames: [{ ...native.frames[0], fn: 'main', file: 'main.c' }] },
  { functions: [] }, accepted)?.source, 'return scan(2);');
});

test('unknown native paths and uncaptured lines never substitute another file', () => {
  const accepted = debugSourceLines(source, [
    { fileId: 'first', path: 'lib/scan.c', text: 'int scan() {\n  return 1;\n}' },
    { fileId: 'second', path: 'other/scan.c', text: 'int scan() {\n  return 2;\n}' },
  ], 'main.c');
  assert.equal(nextDebugInstruction(native, program, accepted)?.source, 'return 1;');
  assert.equal(nextDebugInstruction({ ...native, file: 'other/scan.c' }, program, accepted)?.source, 'return 2;');
  for (const snapshot of [
    { ...native, file: 'scan.c' },
    { ...native, file: undefined, frames: [{ ...native.frames[0], file: undefined }] },
    { ...native, line: 50 },
  ]) {
    const next = nextDebugInstruction(snapshot, program, accepted);
    assert.equal(next?.line, snapshot.line);
    assert.equal(next?.source, undefined);
  }
});

test('single-file recordings resolve only their known entry source', () => {
  const accepted = debugSourceLines(source, undefined, 'capture.c');
  assert.equal(nextDebugInstruction({ ...native, file: 'capture.c', line: 6 },
    program, accepted)?.source, 'int count = scan(2);');
  assert.equal(nextDebugInstruction(native, program, accepted)?.source, undefined);
});

test('selected caller and recursive frames resolve their own accepted lines', () => {
  const recursiveSource = 'int recur(int n) {\n  if (n) {\n    return recur(n - 1);\n  }\n  return 0;\n}\nint main() {\n  return recur(2);\n}';
  const parsed = parseProgram(recursiveSource);
  if (!parsed.ok) throw new Error(parsed.error.message);
  const snapshot = runLog(parsed.value).find(item => item.frames.filter(frame => frame.fn === 'recur').length === 2)!;
  const accepted = debugSourceLines(recursiveSource);
  assert.equal(frameDebugInstruction(snapshot, parsed.value, accepted, 0, false)?.line, 8);
  assert.equal(frameDebugInstruction(snapshot, parsed.value, accepted, 1, false)?.line, 3);
  assert.equal(frameDebugInstruction(snapshot, parsed.value, accepted, 2, false)?.line, 2);
  assert.equal(frameDebugInstruction(snapshot, parsed.value, accepted, 3, false), null);
});

test('native frame observations do not borrow another frame or file', () => {
  const accepted = debugSourceLines('', [
    { fileId: 'a', path: 'a.c', text: 'caller();\nreturn 1;' },
    { fileId: 'b', path: 'b.c', text: 'callee();\nreturn 2;' },
  ]);
  const snapshot: Snapshot = { ...native, file: 'b.c', line: 2, frames: [
    { ...native.frames[0], fn: 'caller', file: 'a.c', line: 1 },
    { ...native.frames[0], fn: 'callee', file: 'b.c', line: 2 },
  ] };
  assert.deepEqual(frameDebugInstruction(snapshot, { functions: [] }, accepted, 0, true),
    { room: 'caller', file: 'a.c', line: 1, source: 'caller();' });
  assert.equal(frameDebugInstruction(snapshot, { functions: [] }, accepted, 1, true)?.source, 'return 2;');
  assert.equal(frameDebugInstruction({ ...snapshot, frames: [
    { ...snapshot.frames[0], line: undefined }, snapshot.frames[1],
  ] }, { functions: [] }, accepted, 0, true), null);
  assert.equal(frameDebugInstruction({ ...snapshot, frames: [
    { ...snapshot.frames[0], file: 'missing.c' }, snapshot.frames[1],
  ] }, { functions: [] }, accepted, 0, true)?.source, undefined);
});
