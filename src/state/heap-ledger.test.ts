import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { parseProgram } from '../interp/parser.ts';
import { runLog } from '../interp/interpreter.ts';
import { heapRows, isLeak } from './heap-ledger.ts';

test('heapRows and isLeak identify live, freed, and leaked blocks', () => {
  const parsed = parseProgram(EXAMPLE_SOURCE);
  assert.ok(parsed.ok);
  const log = runLog(parsed.value);
  const running = log[10];
  const ended = log[log.length - 1];

  const rows = heapRows(ended);
  assert.equal(rows.length, 2);
  assert.equal(rows[0].status, 'freed');
  assert.equal(rows[1].status, 'leak');
  assert.equal(isLeak(ended.heap[1], ended), true);
  assert.equal(isLeak(ended.heap[1], running), false);
});
