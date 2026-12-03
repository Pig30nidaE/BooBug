import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ExecutionBeat } from '../state/manor-execution.ts';
import { executionPose } from './manor-execution-motion.ts';

const beat = (kind: ExecutionBeat['kind'], title = '', breakpoint = false): ExecutionBeat => ({
  changes: [], fromRoom: 'main', toRoom: 'main', step: 1, kind, room: 'main', file: undefined,
  line: 3, title, detail: '', heap: [], breakpoint,
});

test('a branch nods when taken and shakes its head when not', () => {
  assert.equal(executionPose(beat('branch', 'True branch')), 'affirm');
  assert.equal(executionPose(beat('branch', 'False branch')), 'refuse');
});

test('a breakpoint stop waits; a fault knocks back; a free tosses the block', () => {
  assert.equal(executionPose(beat('write', '', true)), 'wait');
  assert.equal(executionPose(beat('fault')), 'knockback');
  assert.equal(executionPose(beat('release')), 'toss');
  assert.equal(executionPose(beat('call')), undefined);
});
