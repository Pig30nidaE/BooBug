import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  deleteStatementAt, findBlockEndLine, insertSnippetAfter, replaceLineAt, wrapStatementsAfter,
} from './code-patch.ts';

const SAMPLE = [
  'int main() {',
  '  int x = 1;',
  '  if (x > 0) {',
  '    x = x + 1;',
  '  } else {',
  '    x = 0;',
  '  }',
  '  return x;',
  '}',
].join('\n');

test('deleteStatementAt removes a single statement line', () => {
  const next = deleteStatementAt(SAMPLE, 2);
  assert.equal(next.includes('int x = 1;'), false);
  assert.equal(next.includes('if (x > 0)'), true);
});

test('deleteStatementAt removes a full if/else block', () => {
  const lines = SAMPLE.split('\n');
  assert.equal(findBlockEndLine(lines, 3), 7);
  const next = deleteStatementAt(SAMPLE, 3);
  assert.equal(next, ['int main() {', '  int x = 1;', '  return x;', '}'].join('\n'));
});

test('insertSnippetAfter matches indentation and inserts after a statement', () => {
  const { text, insertedLine } = insertSnippetAfter(SAMPLE, 2, ['int y = 2;']);
  assert.equal(insertedLine, 3);
  assert.equal(text.split('\n')[2], '  int y = 2;');
});

test('replaceLineAt preserves indentation', () => {
  const next = replaceLineAt(SAMPLE, 2, 'int x = 42;');
  assert.equal(next.split('\n')[1], '  int x = 42;');
});

test('deleteStatementAt preserves preceding closing brace on else-if chains', () => {
  const chain = [
    'int f(int x) {',
    '  if (x == 1) {',
    '    return 1;',
    '  } else if (x == 2) {',
    '    return 2;',
    '  }',
    '  return 0;',
    '}',
  ].join('\n');
  const next = deleteStatementAt(chain, 4);
  assert.equal(next, [
    'int f(int x) {',
    '  if (x == 1) {',
    '    return 1;',
    '  }',
    '  return 0;',
    '}',
  ].join('\n'));
});

test('wrapStatementsAfter wraps the next N statements inside an if/else-if/else block', () => {
  const src = [
    'int f(int x) {',
    '  int a = 1;',
    '  a = a + 1;',
    '  a = a * 2;',
    '  return a;',
    '}',
  ].join('\n');
  const { text } = wrapStatementsAfter(src, 2, 2, 'if (x > 0) {', [
    '} else if (x == 0) {',
    '  a = 0;',
    '} else {',
    '  a = -1;',
    '}',
  ]);
  assert.equal(text, [
    'int f(int x) {',
    '  int a = 1;',
    '  if (x > 0) {',
    '    a = a + 1;',
    '    a = a * 2;',
    '  } else if (x == 0) {',
    '    a = 0;',
    '  } else {',
    '    a = -1;',
    '  }',
    '  return a;',
    '}',
  ].join('\n'));
});

const LOOP = ['int f(int n) {', '  int i = 0;', '  while (i < n) {', '    i = i + 1;', '  }', '  return i;', '}'].join('\n');

test('aiming at a while header inserts after the whole loop, not inside it', () => {
  const { text, insertedLine } = insertSnippetAfter(LOOP, 3, ['return 0;']);
  assert.deepEqual(text.split('\n').slice(2, 7), ['  while (i < n) {', '    i = i + 1;', '  }', '  return 0;', '  return i;']);
  assert.equal(insertedLine, 6);
});

test('aiming at the last statement of a loop body inserts inside the loop', () => {
  const { text } = insertSnippetAfter(LOOP, 4, ['return 0;']);
  assert.deepEqual(text.split('\n').slice(2, 6), ['  while (i < n) {', '    i = i + 1;', '    return 0;', '  }']);
});

test('for headers with their brace on the next line and do-while loops keep their bodies', () => {
  const forNext = ['int g(int n) {', '  for (int i = 0; i < n; i++)', '  {', '    n--;', '  }', '  return n;', '}'].join('\n');
  assert.deepEqual(insertSnippetAfter(forNext, 2, ['n = 0;']).text.split('\n').slice(1, 6),
    ['  for (int i = 0; i < n; i++)', '  {', '    n--;', '  }', '  n = 0;']);
  const doLoop = ['int h(int n) {', '  do {', '    n--;', '  } while (n > 0);', '  return n;', '}'].join('\n');
  assert.deepEqual(insertSnippetAfter(doLoop, 2, ['n = 1;']).text.split('\n').slice(1, 5),
    ['  do {', '    n--;', '  } while (n > 0);', '  n = 1;']);
});

test('aiming at the function header still inserts at the top of its body', () => {
  const { text } = insertSnippetAfter(LOOP, 1, ['int j = 0;']);
  assert.equal(text.split('\n')[1], '  int j = 0;');
});

test('wrapping from a loop header wraps the statements after the loop', () => {
  const { text } = wrapStatementsAfter(LOOP, 3, 1, 'if (i) {', ['}']);
  assert.deepEqual(text.split('\n').slice(2, 9),
    ['  while (i < n) {', '    i = i + 1;', '  }', '  if (i) {', '    return i;', '  }', '}']);
});
