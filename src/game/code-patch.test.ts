import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
  returnValueOf,
  withReturnValue,
  blockRows, deleteStatementAt, deletionRange, unwrapBlockAt, unwrapPlan, findBlockEndLine, insertSnippetAfter, replaceLineAt,
  wrapSegmentsAfter, wrapStatementsAfter,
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

const CHAIN = {
  segments: [
    { header: 'if (x > 0) {', count: 1 },
    { header: '} else if (x == 0) {', count: 0 },
    { header: '} else {', count: 1 },
  ],
  closing: '}',
};

test('wrapSegmentsAfter wraps each body in turn and leaves empty bodies without blank lines', () => {
  const src = ['int f(int x) {', '  int a = 1;', '  a = a + 1;', '  a = a * 2;', '  return a;', '}'].join('\n');
  const { text, insertedLine } = wrapSegmentsAfter(src, 2, CHAIN);
  assert.equal(insertedLine, 3);
  assert.equal(text, [
    'int f(int x) {',
    '  int a = 1;',
    '  if (x > 0) {',
    '    a = a + 1;',
    '  } else if (x == 0) {',
    '  } else {',
    '    a = a * 2;',
    '  }',
    '  return a;',
    '}',
  ].join('\n'));
});

test('wrapSegmentsAfter with no statements inserts an empty block', () => {
  const src = ['int f(void) {', '  return 0;', '}'].join('\n');
  const { text } = wrapSegmentsAfter(src, 2, { segments: [{ header: '{', count: 0 }], closing: '}' });
  assert.equal(text, ['int f(void) {', '  return 0;', '  {', '  }', '}'].join('\n'));
  assert.equal(text.split('\n').some((line) => line !== '' && line.trim() === ''), false);
});

test('blockRows tags headers and bodies by segment', () => {
  const lines = LOOP.split('\n');
  const { rows } = blockRows(lines, 2, { segments: [{ header: '{', count: 1 }], closing: '}' });
  assert.deepEqual(
    rows.filter((row) => row.kind !== 'context').map((row) => [row.kind, row.segment ?? null]),
    [['header', 0], ['body', 0], ['body', 0], ['body', 0], ['closing', null]],
  );
});

function braceBalance(text: string): number {
  let depth = 0;
  for (const ch of text) {
    if (ch === '{') depth += 1;
    else if (ch === '}') depth -= 1;
  }
  return depth;
}

test('property: wrapping keeps braces balanced and every statement exactly once', () => {
  const stmt = fc.constantFrom('a = a + 1;', 'b = 2;', 'if (a) {\n    a = 0;\n  }', 'while (a) {\n    a--;\n  }');
  fc.assert(
    fc.property(
      fc.array(stmt, { maxLength: 5 }),
      fc.array(fc.integer({ min: 0, max: 5 }), { minLength: 1, maxLength: 3 }),
      fc.integer({ min: 1, max: 3 }),
      (body, counts, after) => {
        const src = ['int f(int a) {', '  int b = 0;', ...body.map((s) => '  ' + s), '  return a;', '}'].join('\n');
        const headers = ['if (a) {', '} else if (b) {', '} else {'];
        const block = {
          segments: counts.map((count, i) => ({ header: headers[i] ?? '} else {', count })),
          closing: '}',
        };
        const aim = Math.min(after, src.split('\n').length);
        const { text } = wrapSegmentsAfter(src, aim, block);
        assert.equal(braceBalance(text), 0);
        const { rows } = blockRows(src.split('\n'), aim, block);
        const kept = rows.filter((row) => row.kind === 'context' || row.kind === 'body');
        assert.deepEqual(kept.map((row) => row.text.trim()), src.split('\n').map((l) => l.trim()));
        assert.equal(rows.filter((row) => row.kind === 'header').length, block.segments.length);
      },
    ),
  );
});

test('deletionRange matches what deleteStatementAt removes', () => {
  const lines = SAMPLE.split('\n');
  assert.deepEqual(deletionRange(lines, 2), { startLine: 2, endLine: 2, keepsClose: false });
  assert.deepEqual(deletionRange(lines, 3), { startLine: 3, endLine: 7, keepsClose: false });
  assert.equal(deletionRange(lines, 99), null);
  const chain = ['int f(int x) {', '  if (x) {', '    x = 1;', '  } else if (x == 2) {', '    x = 2;', '  }', '}'];
  assert.deepEqual(deletionRange(chain, 4), { startLine: 4, endLine: 6, keepsClose: true });
});

test('unwrapBlockAt removes only the if/else lines and keeps every body', () => {
  const lines = SAMPLE.split('\n');
  assert.deepEqual(unwrapPlan(lines, 3), { kind: 'if', startLine: 3, endLine: 7, removed: [3, 5, 7], kept: 2 });
  assert.equal(unwrapBlockAt(SAMPLE, 3), [
    'int main() {', '  int x = 1;', '  x = x + 1;', '  x = 0;', '  return x;', '}',
  ].join('\n'));
  assert.equal(unwrapPlan(lines, 2), null);
});

test('unwrapBlockAt keeps nested blocks, and handles while, do-while and one-line ifs', () => {
  const loop = ['int f(int n) {', '  while (n > 0) {', '    if (n == 2) {', '      n--;', '    }', '    n--;', '  }', '  return n;', '}'].join('\n');
  assert.equal(unwrapBlockAt(loop, 2), ['int f(int n) {', '  if (n == 2) {', '    n--;', '  }', '  n--;', '  return n;', '}'].join('\n'));
  const doLoop = ['int g(int n) {', '  do {', '    n--;', '  } while (n > 0);', '  return n;', '}'].join('\n');
  assert.equal(unwrapBlockAt(doLoop, 2), ['int g(int n) {', '  n--;', '  return n;', '}'].join('\n'));
  const inline = ['int h(int n) {', '  if (n) n = 0;', '  return n;', '}'].join('\n');
  assert.equal(unwrapBlockAt(inline, 2), ['int h(int n) {', '  n = 0;', '  return n;', '}'].join('\n'));
  const next = ['int k(int n) {', '  for (int i = 0; i < 3; i++)', '    n++;', '  return n;', '}'].join('\n');
  assert.equal(unwrapBlockAt(next, 2), ['int k(int n) {', '  n++;', '  return n;', '}'].join('\n'));
});

test('a return line reads and rewrites its value, keeping a trailing comment', () => {
  assert.equal(returnValueOf('return x + 1;'), 'x + 1');
  assert.equal(returnValueOf('  return ;'), '');
  assert.equal(returnValueOf('return (a > b) ? a : b; // larger'), '(a > b) ? a : b');
  assert.equal(returnValueOf('int v = 0;'), null);
  assert.equal(returnValueOf('returned = 1;'), null);
  assert.equal(withReturnValue('return 0;', 'total'), 'return total;');
  assert.equal(withReturnValue('return 0; // done', 'n * 2;'), 'return n * 2; // done');
  assert.equal(withReturnValue('return 1;', '  '), 'return;');
});
