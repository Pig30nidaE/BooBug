import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
  createRange, moveEnd, nextSegment, rangeKeyFor, rangeReducer, segmentSpans,
} from './block-range.ts';
import { statementUnits } from './code-patch.ts';

const SAMPLE = [
  'int main() {',
  '  int x = 1;',
  '',
  '  // note',
  '  if (x > 0) {',
  '    x = x + 1;',
  '  } else {',
  '    x = 0;',
  '  }',
  '  x = x * 2;',
  '  return x;',
  '}',
].join('\n').split('\n');

test('statementUnits counts a whole if/else as one unit and skips blank and comment lines', () => {
  assert.deepEqual(statementUnits(SAMPLE, 2), [
    { startLine: 5, endLine: 9 },
    { startLine: 10, endLine: 10 },
    { startLine: 11, endLine: 11 },
  ]);
});

test('statementUnits from the function header starts at the first body statement', () => {
  assert.equal(statementUnits(SAMPLE, 1)[0].startLine, 2);
  assert.equal(statementUnits(SAMPLE, 1).length, 4);
});

test('statementUnits inside a body stops at the enclosing closing brace', () => {
  assert.deepEqual(statementUnits(SAMPLE, 6), []);
});

test('moveEnd stays between 0 and the statements left by the other bodies', () => {
  let state = createRange(2, 3);
  state = moveEnd(moveEnd(state, 1), 1);
  assert.deepEqual(state.segments, [2, 0]);
  const second = nextSegment(state);
  assert.ok(second !== null);
  const full = moveEnd(moveEnd(second, 1), 1);
  assert.deepEqual(full.segments, [2, 1]);
  assert.deepEqual(moveEnd(createRange(1, 2), -1).segments, [0]);
});

test('rangeReducer moves on with Enter, confirms after the last body, cancels with Escape', () => {
  const start = createRange(2, 4);
  const down = rangeReducer(start, 'down');
  assert.equal(down.kind, 'editing');
  if (down.kind !== 'editing') return;
  assert.deepEqual(down.state.segments, [1, 0]);
  const next = rangeReducer(down.state, 'next');
  assert.equal(next.kind, 'editing');
  if (next.kind !== 'editing') return;
  assert.equal(next.state.active, 1);
  const done = rangeReducer(next.state, 'next');
  assert.equal(done.kind, 'confirm');
  assert.deepEqual(rangeReducer(start, 'cancel'), { kind: 'cancel' });
});

test('rangeKeyFor maps W/S, arrows, Enter and Escape', () => {
  assert.equal(rangeKeyFor('KeyW'), 'up');
  assert.equal(rangeKeyFor('ArrowDown'), 'down');
  assert.equal(rangeKeyFor('Enter'), 'next');
  assert.equal(rangeKeyFor('Escape'), 'cancel');
  assert.equal(rangeKeyFor('KeyA'), null);
});

test('segmentSpans gives consecutive spans per body and null for empty bodies', () => {
  const units = statementUnits(SAMPLE, 2);
  const state = { segments: [1, 0, 2], active: 2, total: units.length };
  assert.deepEqual(segmentSpans(units, state), [
    { startLine: 5, endLine: 9 },
    null,
    { startLine: 10, endLine: 11 },
  ]);
});

test('property: any key sequence keeps counts within bounds', () => {
  const key = fc.constantFrom<'up' | 'down' | 'next'>('up', 'down', 'next');
  fc.assert(
    fc.property(fc.integer({ min: 1, max: 4 }), fc.integer({ min: 0, max: 8 }), fc.array(key), (n, total, keys) => {
      let state = createRange(n, total);
      for (const k of keys) {
        const result = rangeReducer(state, k);
        if (result.kind !== 'editing') break;
        state = result.state;
      }
      const sum = state.segments.reduce((a, b) => a + b, 0);
      assert.ok(sum <= total);
      assert.ok(state.segments.every((count) => count >= 0));
      assert.ok(state.active < n);
    }),
  );
});
