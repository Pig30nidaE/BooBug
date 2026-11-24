import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { runLog } from '../interp/interpreter.ts';
import { parseProgram } from '../interp/parser.ts';
import { manorStepCue } from './manor-cue.ts';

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
