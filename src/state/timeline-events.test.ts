import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { runLog } from '../interp/interpreter.ts';
import { parseProgram } from '../interp/parser.ts';
import { buildEvents, liveHeapBytes } from './timeline-events.ts';

const parsed = parseProgram(EXAMPLE_SOURCE);
if (!parsed.ok) throw new Error(parsed.error.message);
const program = parsed.value;
const log = runLog(program);
const events = buildEvents(log, program);

test('one event per snapshot, numbered by step', () => {
  assert.equal(events.length, log.length);
  assert.deepEqual(
    events.map((e) => e.step),
    log.map((s) => s.step),
  );
});

test('the example reads as calls, allocations, a free and an exit with one leak', () => {
  assert.deepEqual(events.slice(0, 3), [
    { step: 0, kind: 'start', fn: 'main', line: null, text: 'Enter main' },
    { step: 1, kind: 'call', fn: 'main', line: 21, text: 'main calls fill(count=3)' },
    {
      step: 2,
      kind: 'alloc',
      fn: 'fill',
      line: 7,
      text: 'malloc(16) → block #1 in fill',
    },
  ]);
  assert.deepEqual(events[3], { step: 3, kind: 'line', fn: 'fill', line: 8, text: 'i = 0' });
  const free = events.find((e) => e.kind === 'free');
  assert.deepEqual(free, {
    step: 25,
    kind: 'free',
    fn: 'fill',
    line: 16,
    text: 'free(block #1) · 16 bytes back',
  });
  const back = events.find((e) => e.kind === 'return' && e.fn === 'fill');
  assert.equal(back?.text, 'fill returns to main · total = 5');
  assert.deepEqual(events.at(-1), {
    step: 30,
    kind: 'exit',
    fn: 'main',
    line: 28,
    text: 'main returned 4 · 1 block(s) never freed',
  });
});

test('runtime errors become error events on their line', () => {
  const bad = parseProgram('int main() {\n  int a = 0;\n  return 4 / a;\n}\n');
  assert.ok(bad.ok);
  if (!bad.ok) return;
  const last = buildEvents(runLog(bad.value), bad.value).at(-1);
  assert.deepEqual(last, { step: 2, kind: 'error', fn: 'main', line: 3, text: 'Division by zero' });
});

test('liveHeapBytes counts only unfreed blocks', () => {
  assert.deepEqual(
    [log[1], log[2], log[25], log[27]].map(liveHeapBytes),
    [0, 16, 0, 32],
  );
});
