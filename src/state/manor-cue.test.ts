import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { leakedBlocks, peekNextLine, runLog } from '../interp/interpreter.ts';
import { parseProgram } from '../interp/parser.ts';
import { createController } from '../session.ts';
import { manorPatchCue, manorStepCue, watchedValue } from './manor-cue.ts';

test('manor cues follow adjacent call and memory transitions', () => {
  const parsed = parseProgram(EXAMPLE_SOURCE);
  if (!parsed.ok) assert.fail(parsed.error.message);
  const log = runLog(parsed.value);
  const cues = log.slice(1).map((snapshot, index) => manorStepCue(log[index], snapshot));
  assert.deepEqual(cues.filter((cue) => cue?.kind === 'allocate' || cue?.kind === 'release'), [
    { kind: 'allocate', blockId: 1 },
    { kind: 'release', blockId: 1 },
    { kind: 'allocate', blockId: 2 },
  ]);
  assert(cues.some((cue) => cue?.kind === 'call'));
  assert(cues.some((cue) => cue?.kind === 'return'));
  assert.deepEqual(cues.at(-1), { kind: 'failed-exit' });
  assert.equal(manorStepCue(log[0], log[0]), null);
  assert.equal(manorStepCue(log[0], log.at(-1) ?? log[0]), null);
  assert.equal(manorStepCue(log[2], log[1]), null);
});

test('exit and fault cues are independent of unfreed blocks', () => {
  for (const [statement, kind, unfreedCount] of [
    ['return 0;', 'exit', 1],
    ['free(boards);\n  return 1;', 'failed-exit', 0],
    ['return 1 / 0;', 'fault', 1],
  ] as const) {
    const parsed = parseProgram(`int main() {\n  int boards = malloc(16);\n  ${statement}\n}`);
    if (!parsed.ok) assert.fail(parsed.error.message);
    const log = runLog(parsed.value);
    const previous = log[log.length - 2];
    const final = log[log.length - 1];
    assert.deepEqual(manorStepCue(previous, final), { kind });
    assert.equal(leakedBlocks(final).length, unfreedCount);
    assert.equal(manorStepCue(final, previous), null);
  }
});

test('breakpoint stops before execution and can be hit again in a loop', () => {
  const controller = createController();
  const source = [
    'int main() {', '  int n = 0;', '  while (n < 2) {', '    n = n + 1;',
    '  }', '  return n;', '}',
  ].join('\n');
  const created = controller.createSession(source);
  if (!created.ok) assert.fail(created.error.message);
  const first = controller.runToBreakpoint(created.value, 4);
  const before = first.log[first.selected];
  assert.equal(peekNextLine(before, first.program), 4);
  const watch = { fn: 'main', name: 'n' };
  assert.equal(watchedValue(before, watch), 0);
  const stepped = controller.advance(first);
  const after = stepped.log[stepped.selected];
  assert.deepEqual(manorStepCue(before, after, first.program, watch), { kind: 'watch' });
  assert.deepEqual(manorStepCue(before, after, first.program), { kind: 'loop' });
  const second = controller.runToBreakpoint(first, 4);
  assert.equal(watchedValue(second.log[second.selected], watch), 1);
  assert.strictEqual(second.log[first.selected], before);
  const ended = controller.runToBreakpoint(second, 4);
  assert.equal(ended.log[ended.selected].returnValue, 2);
  assert.equal(watchedValue(ended.log[ended.selected], watch), undefined);
});

test('accepted patches identify added and removed rooms', () => {
  const parse = (source: string) => {
    const program = parseProgram(source);
    if (!program.ok) assert.fail(program.error.message);
    return program.value;
  };
  const main = parse('int main() {\n  return 0;\n}');
  const extra = parse('int new_room() {\n  return 0;\n}\nint main() {\n  return 0;\n}');
  assert.deepEqual(manorPatchCue(main, extra, 1, 'main'),
    { kind: 'patch', room: 'new_room', change: 'add' });
  assert.deepEqual(manorPatchCue(extra, main, 1, 'main'),
    { kind: 'patch', room: 'new_room', change: 'remove' });
  assert.deepEqual(manorPatchCue(extra, extra, 2, 'main'),
    { kind: 'patch', room: 'new_room', change: 'edit' });
});
