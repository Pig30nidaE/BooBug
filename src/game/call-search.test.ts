import assert from 'node:assert/strict';
import { test } from 'node:test';
import { callSignature, callTarget, searchCallTargets } from './call-search.ts';
import type { RoomSource } from './room-plan.ts';

function room(fn: string, header: string, extra: string[] = []): RoomSource {
  const lines = [header, ...extra, '  return 0;', '}'];
  return { room: fn, fn, startLine: 1, endLine: lines.length, lines };
}

const TARGETS = [
  callTarget(room('main', 'int main(void) {')),
  callTarget(room('read_line', 'static char *read_line(FILE *in, int max) {'), 'io.c'),
  callTarget(room('line_count', 'int line_count(const char *text)', ['{'])),
  callTarget(room('sum', 'int sum(int values[], int n) {')),
  callTarget(room('reset', 'void reset(void) {'), 'state.c'),
];

test('targets read the return type, parameters and parameter names', () => {
  assert.deepEqual(
    { ...TARGETS[1] },
    { room: 'read_line', fn: 'read_line', returnType: 'char *', params: 'FILE *in, int max',
      paramNames: ['in', 'max'], file: 'io.c' },
  );
  assert.deepEqual(TARGETS[3].paramNames, ['values', 'n']);
  assert.equal(TARGETS[2].params, 'const char *text');
  assert.equal(TARGETS[4].params, '');
  assert.deepEqual(TARGETS[4].paramNames, []);
  assert.equal(callSignature(TARGETS[1]), 'char *read_line(FILE *in, int max)');
  assert.equal(callSignature(TARGETS[4]), 'void reset()');
});

test('search ranks exact, prefix, word start, contains, then other text', () => {
  const names = (query: string) => searchCallTargets(TARGETS, query).map(t => t.fn);
  assert.deepEqual(names(''), ['main', 'read_line', 'line_count', 'sum', 'reset']);
  assert.deepEqual(names('sum'), ['sum']);
  assert.deepEqual(names('LINE'), ['line_count', 'read_line']);
  assert.deepEqual(names('re'), ['read_line', 'reset']);
  assert.deepEqual(names('ou'), ['line_count']);
  assert.deepEqual(names('state'), ['reset']);
  assert.deepEqual(names('char'), ['read_line', 'line_count']);
  assert.deepEqual(names('zzz'), []);
});
