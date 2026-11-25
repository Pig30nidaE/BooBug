import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { parseProgram } from '../interp/parser.ts';
import { initialSnapshot, step } from '../interp/interpreter.ts';
import { changedLines, frameLine, variableAtColumn } from './changed-lines.ts';

test('changedLines returns empty set when texts match', () => {
  assert.deepEqual([...changedLines(EXAMPLE_SOURCE, EXAMPLE_SOURCE)], []);
});

test('changedLines marks a single modified line', () => {
  const edited = EXAMPLE_SOURCE.replace('sum = sum + sq;', 'sum = sum + sq + 1;');
  assert.deepEqual([...changedLines(EXAMPLE_SOURCE, edited)], [13]);
});

test('changedLines marks only inserted lines, not shifted lines below', () => {
  const before = 'a\nb\nc\nd\n';
  const after = 'a\nb\nnew1\nnew2\nc\nd\n';
  assert.deepEqual([...changedLines(before, after)], [3, 4]);
});

test('changedLines marks multiple separate edits', () => {
  const before = '1\n2\n3\n4\n5\n';
  const after = '1\n2x\n3\n4\n5x\n';
  assert.deepEqual([...changedLines(before, after)], [2, 5]);
});

test('frameLine returns next line for top frame and call line for caller frames', () => {
  const parsed = parseProgram(EXAMPLE_SOURCE);
  assert.ok(parsed.ok);
  let snap = initialSnapshot(parsed.value);
  // Step 0: main is about to call fill(3) on line 21.
  assert.equal(frameLine(snap, parsed.value, 0), 21);
  // Step 1: entered fill(); main is waiting on line 21, fill is at line 7.
  snap = step(snap, parsed.value);
  assert.equal(snap.frames.length, 2);
  assert.equal(frameLine(snap, parsed.value, 0), 21);
  assert.equal(frameLine(snap, parsed.value, 1), 7);
});

test('variableAtColumn finds frame variables and ignores comments, strings, and keywords', () => {
  const vars = { sum: 10, sq: 4 };
  const line = '  sum = sum + sq; // sq in comment';
  assert.equal(variableAtColumn(line, 2, vars), 'sum');
  assert.equal(variableAtColumn(line, 5, vars), 'sum');
  assert.equal(variableAtColumn(line, 14, vars), 'sq');
  assert.equal(variableAtColumn(line, 0, vars), null);
  assert.equal(variableAtColumn(line, 22, vars), null);
  assert.equal(variableAtColumn('int x = sum;', 1, { ...vars, int: 1 }), 'int');
  assert.equal(variableAtColumn('int x = sum;', 1, vars), null);
});
