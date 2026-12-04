import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
  functionLines, functionSpecError, insertFunction, normalizeParams, prototypeHelps,
} from './function-create.ts';
import type { FunctionSpec } from './function-create.ts';
import { functionsOf } from './native/to-session.ts';

const SOURCE = [
  '#include <stdio.h>',
  '',
  '// Adds one.',
  'int inc(int x) {',
  '  return x + 1;',
  '}',
  '',
  'int main(void) {',
  '  printf("{ %d }\\n", inc(1));',
  '  return 0;',
  '}',
  '',
].join('\n');

function spec(over: Partial<FunctionSpec> = {}): FunctionSpec {
  return {
    returnType: 'int', name: 'twice', params: 'int n', placement: { kind: 'end' },
    prototype: false, ...over,
  };
}

test('function lines return a value that matches the return type', () => {
  assert.deepEqual(functionLines(spec()), ['int twice(int n) {', '  return 0;', '}']);
  assert.deepEqual(functionLines(spec({ returnType: 'void', params: '' })), ['void twice(void) {', '}']);
  assert.deepEqual(functionLines(spec({ returnType: 'double' }))[1], '  return 0.0;');
  assert.deepEqual(functionLines(spec({ returnType: 'char *' }), SOURCE)[0], 'char *twice(int n) {');
  assert.deepEqual(functionLines(spec({ returnType: 'char *' }), SOURCE)[1], '  return NULL;');
  assert.deepEqual(functionLines(spec({ returnType: 'int *' }), 'int main(void) {\n}')[1], '  return 0;');
});

test('parameters are normalized and an empty list becomes void', () => {
  assert.equal(normalizeParams(''), 'void');
  assert.equal(normalizeParams(' void '), 'void');
  assert.equal(normalizeParams('int  a,char *s'), 'int a, char *s');
});

test('spec errors name the first problem', () => {
  const names = ['inc', 'main'];
  assert.equal(functionSpecError(spec(), names), null);
  assert.equal(functionSpecError(spec({ params: 'const char *s, int values[], int grid[3]' }), names), null);
  assert.match(functionSpecError(spec({ name: '' }), names) ?? '', /Name the function/);
  assert.match(functionSpecError(spec({ name: '2x' }), names) ?? '', /letters, digits/);
  assert.match(functionSpecError(spec({ name: 'while' }), names) ?? '', /keyword/);
  assert.match(functionSpecError(spec({ name: 'inc' }), names) ?? '', /already exists/);
  assert.match(functionSpecError(spec({ params: 'count' }), names) ?? '', /type and a name/);
  assert.match(functionSpecError(spec({ params: 'int a, int a' }), names) ?? '', /twice/);
  assert.match(functionSpecError(spec({ params: 'int for' }), names) ?? '', /keyword/);
  assert.match(functionSpecError(spec({ returnType: '1nt' }), names) ?? '', /not a C type/);
});

test('end of file keeps one blank line before the function and the trailing newline', () => {
  const made = insertFunction(SOURCE, spec());
  assert.ok(made);
  const lines = made.text.split('\n');
  assert.equal(lines[made.line - 1], 'int twice(int n) {');
  assert.equal(lines[made.line - 2], '');
  assert.equal(lines[made.line - 3], '}');
  assert.ok(made.text.endsWith('}\n'));
});

test('before a function goes above its comment; after goes past its closing brace', () => {
  const before = insertFunction(SOURCE, spec({ placement: { kind: 'before', fn: 'inc' } }));
  assert.ok(before);
  assert.equal(before.line, 3);
  assert.deepEqual(before.text.split('\n').slice(2, 7),
    ['int twice(int n) {', '  return 0;', '}', '', '// Adds one.']);
  const after = insertFunction(SOURCE, spec({ placement: { kind: 'after', fn: 'inc' } }));
  assert.ok(after);
  assert.deepEqual(after.text.split('\n').slice(5, 10), ['}', '', 'int twice(int n) {', '  return 0;', '}']);
  assert.equal(after.line, 8);
  // A brace inside a string does not end the function early.
  const afterMain = insertFunction(SOURCE, spec({ placement: { kind: 'after', fn: 'main' } }));
  assert.ok(afterMain);
  assert.equal(afterMain.text.split('\n')[afterMain.line - 3], '}');
  assert.equal(insertFunction(SOURCE, spec({ placement: { kind: 'after', fn: 'nope' } })), null);
});

test('a prototype goes above the first function so earlier code can call the new one', () => {
  const made = insertFunction(SOURCE, spec({ prototype: true }));
  assert.ok(made);
  const lines = made.text.split('\n');
  assert.deepEqual(lines.slice(0, 5), ['#include <stdio.h>', '', 'int twice(int n);', '', '// Adds one.']);
  assert.equal(lines[made.line - 1], 'int twice(int n) {');
  // Not needed when the function becomes the first one.
  const first = insertFunction(SOURCE, spec({ prototype: true, placement: { kind: 'before', fn: 'inc' } }));
  assert.ok(first);
  assert.ok(!first.text.includes('int twice(int n);'));
  assert.equal(prototypeHelps(SOURCE, { kind: 'before', fn: 'inc' }), false);
  assert.equal(prototypeHelps(SOURCE, { kind: 'before', fn: 'main' }), true);
  assert.equal(prototypeHelps(SOURCE, { kind: 'end' }), true);
  assert.equal(prototypeHelps('', { kind: 'end' }), false);
});

test('an empty file gets just the function', () => {
  const made = insertFunction('', spec({ returnType: 'void', params: '' }));
  assert.deepEqual(made, { text: 'void twice(void) {\n}\n', line: 1 });
});

test('every placement adds exactly one new function room, found on the reported line', () => {
  const placements = [
    { kind: 'end' as const },
    { kind: 'before' as const, fn: 'inc' }, { kind: 'before' as const, fn: 'main' },
    { kind: 'after' as const, fn: 'inc' }, { kind: 'after' as const, fn: 'main' },
  ];
  fc.assert(fc.property(
    fc.constantFrom(...placements), fc.boolean(), fc.constantFrom('void', 'int', 'char *', 'double'),
    (placement, prototype, returnType) => {
      const made = insertFunction(SOURCE, spec({ placement, prototype, returnType }));
      assert.ok(made);
      const defs = functionsOf(made.text);
      assert.deepEqual(defs.map((d) => d.name).sort(), ['inc', 'main', 'twice']);
      assert.equal(defs.find((d) => d.name === 'twice')?.line, made.line);
      // The old functions keep their bodies.
      for (const old of ['  return x + 1;', '  printf("{ %d }\\n", inc(1));']) {
        assert.ok(made.text.includes(old));
      }
    },
  ));
});
