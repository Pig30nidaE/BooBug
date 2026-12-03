import assert from 'node:assert/strict';
import { test } from 'node:test';
import { runLog } from '../interp/interpreter.ts';
import { parseProgram } from '../interp/parser.ts';
import type { Snapshot } from '../interp/types.ts';
import { describeExecutionBeat } from './manor-execution.ts';

test('executed C events identify their source and effects, including assignment to the same value', () => {
  const parsed = parseProgram([
    'int helper(int n) {', '  return n;', '}',
    'int main() {', '  int n = 0;', '  while (n < 1) {', '    n = n + 1;', '  }',
    '  n = n;', '  if (n == 1) {', '    n = n + 2;', '  }',
    '  int p = malloc(24);', '  free(p);', '  int result = helper(n);', '  return result;', '}',
  ].join('\n'));
  if (!parsed.ok) assert.fail(parsed.error.message);
  const log = runLog(parsed.value);
  const events = log.slice(1).map((snapshot, index) => describeExecutionBeat(log[index], snapshot, parsed.value));
  assert.deepEqual(events.map(event => event?.kind), [
    'declare', 'loop', 'write', 'loop', 'write', 'branch', 'write',
    'allocate', 'release', 'call', 'return', 'exit',
  ]);
  assert.equal(events[0]?.detail, 'n = 0');
  assert.equal(events[3]?.title, 'Loop ends');
  assert.equal(events[4]?.title, 'Value assigned');
  assert.equal(events[7]?.line, 13);
  assert.equal(events[7]?.heap[0].block.size, 24);
  assert.equal(events[7]?.detail, 'Block #1 · 24 B reserved');
  assert.equal(events[8]?.heap[0].block.id, events[7]?.heap[0].block.id);
  assert.equal(events[8]?.detail, 'Block #1 · 24 B freed');
  assert.equal(events[9]?.title, 'Call to helper()');
  assert.equal(events[10]?.room, 'helper');
  assert.equal(events[10]?.detail, 'result = 3');
  assert.equal(events[11]?.title, 'Returned 3');
  assert(events.every(event => event?.changes.every(change =>
    change.after !== 'No longer observed')));
  assert.equal(describeExecutionBeat(log[2], log[1], parsed.value), null);
  assert.equal(describeExecutionBeat(log[0], log[2], parsed.value), null);
  assert.equal(describeExecutionBeat(log[0], log[1], parsed.value, true)?.breakpoint, true);
});

test('native snapshot changes use observed locals, output and heap events', () => {
  const base: Snapshot = {
    step: 0, status: 'running', frames: [{ fn: 'main', vars: {}, file: 'main.c', cont: [], pending: null }],
    file: 'main.c', line: 4, stdout: '', heap: [], nextBlockId: 1, returnValue: null, error: null,
  };
  const program = { functions: [] };
  const nested = { ...base, step: 1, frames: [...base.frames, base.frames[0]] };
  assert.equal(describeExecutionBeat(base, nested, program)?.title, 'main() calls itself');
  const locals = [{ ...base.frames[0], vars: { count: 3 } }];
  assert.equal(describeExecutionBeat(base, { ...base, step: 1, frames: locals }, program)?.title, 'Local value appears');
  assert.equal(describeExecutionBeat(base, { ...base, step: 1, stdout: 'hello\n' }, program)?.detail, 'hello');
  const block = { id: 1, size: 32, freed: true, allocFn: 'main', allocLine: 4 };
  assert.deepEqual(describeExecutionBeat(base, { ...base, step: 1, heap: [block] }, program)?.heap, [
    { kind: 'allocate', block }, { kind: 'release', block },
  ]);
  const fault = { ...base, step: 1, status: 'error', error: { line: 5, message: 'Division by zero' } } as const;
  assert.equal(describeExecutionBeat(base, fault, program)?.line, 5);
});

test('removed native observations report absence without inventing replacement values', () => {
  const before: Snapshot = {
    step: 0, status: 'running',
    frames: [{ id: 'main:1', fn: 'main', vars: { count: 7 }, file: 'main.c',
      cont: [], pending: null, values: {
        count: { kind: 'scalar', type: 'int', text: '7' },
        buffer: { kind: 'aggregate', type: 'int[2]', text: '[2]', children: {
          '[0]': { kind: 'scalar', type: 'int', text: '3' },
          '[1]': { kind: 'scalar', type: 'int', text: '9' },
        } },
      } }],
    file: 'main.c', line: 4, stdout: '', heap: [], nextBlockId: 1,
    returnValue: null, error: null,
  };
  const after: Snapshot = { ...before, step: 1, line: 5,
    frames: [{ ...before.frames[0], vars: {}, values: {
      buffer: { kind: 'aggregate', type: 'int[2]', text: '[2]', truncated: true, children: {
        '[0]': { kind: 'scalar', type: 'int', text: '3' },
      } },
    } }],
  };
  const beat = describeExecutionBeat(before, after, { functions: [] });
  assert.ok(beat);
  assert.equal(beat.kind, 'write');
  assert.equal(beat.title, 'Observed values changed');
  assert.deepEqual(beat.changes.map(change => [change.name, change.before, change.after]), [
    ['count', '7', 'No longer observed'],
    ['buffer[1]', '9', 'No longer observed'],
  ]);
  for (const change of beat.changes) {
    assert.equal(change.frameId, 'main:1');
    assert.equal(change.room, 'main');
    assert.equal(change.kind, 'value');
    assert.equal(change.value, undefined);
  }
  const unrelated: Snapshot = { ...after,
    frames: [{ ...after.frames[0], id: 'main:2', values: {} }],
  };
  assert.deepEqual(describeExecutionBeat(before, unrelated, { functions: [] })?.changes, []);
});


test('compound allocation keeps the variable result and call frames have stable unique IDs', () => {
  const parsed = parseProgram('int f(int n) {\n  if (n > 0) {\n    int result = f(n - 1);\n    return result;\n  }\n  int p = malloc(16);\n  free(p);\n  return n;\n}\nint main() {\n  int result = f(2);\n  return result;\n}');
  if (!parsed.ok) assert.fail(parsed.error.message);
  const log = runLog(parsed.value);
  const deep = log.find(snapshot => snapshot.frames.length === 4);
  assert.equal(new Set(deep?.frames.map(frame => frame.id)).size, 4);
  const index = log.findIndex(snapshot => snapshot.heap.length > 0);
  const beat = describeExecutionBeat(log[index - 1], log[index], parsed.value);
  assert.deepEqual(beat?.changes.map(change => change.kind), ['allocate', 'value']);
  assert.equal(beat?.changes[1].name, 'p');
  assert.equal(beat?.changes[1].after, '1');
  assert.equal(log[index - 1].frames[0].id, log[index].frames[0].id);
  assert.equal(log[index - 1].heap.length, 0);
});
