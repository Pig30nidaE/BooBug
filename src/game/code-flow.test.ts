import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { type FlowNode, flowLines, parseFlow } from './code-flow.ts';

const parse = (src: string) => parseFlow(src.split('\n'));

function kinds(nodes: readonly FlowNode[]): unknown[] {
  return nodes.map((n) =>
    n.kind === 'stmt'
      ? n.code
      : n.kind === 'if'
        ? { if: n.code, then: kinds(n.then), else: kinds(n.else) }
        : { loop: n.code, body: kinds(n.body) },
  );
}

test('the example main() reads as statements, an if/else fork and a return', () => {
  const nodes = parse(`int main() {
  int total = fill(3);
  int lost = malloc(32);
  if (total > 4) {
    total = total - 1;
  } else {
    total = total + 1;
  }
  return total;
}`);
  assert.deepEqual(kinds(nodes), [
    'int total = fill(3);',
    'int lost = malloc(32);',
    { if: 'if (total > 4)', then: ['total = total - 1;'], else: ['total = total + 1;'] },
    'return total;',
  ]);
  assert.deepEqual(flowLines(nodes), [2, 3, 4, 5, 7, 9]);
});

test('one-line ifs, else-if chains and braces on the next line nest correctly', () => {
  const nodes = parse(`void f(int x)
{
  if (x < 0) return;
  if (x == 1)
  {
    a();
  }
  else if (x == 2) b();
  else
    c();
}`);
  assert.deepEqual(kinds(nodes), [
    { if: 'if (x < 0)', then: ['return;'], else: [] },
    {
      if: 'if (x == 1)',
      then: ['a();'],
      else: [{ if: 'if (x == 2)', then: ['b();'], else: ['c();'] }],
    },
  ]);
});

test('for, do-while and switch become loops and forks; case labels are skipped', () => {
  const nodes = parse(`int g(int n) {
  for (int i = 0; i < n; i++) { sum += i; }
  do {
    n--;
  } while (n > 0);
  switch (n) {
    case 0: zero(); break;
    default: other();
  }
  while (n) n = next(n);
}`);
  assert.deepEqual(kinds(nodes), [
    { loop: 'for (int i = 0; i < n; i++)', body: ['sum += i;'] },
    { loop: 'do … while (n > 0)', body: ['n--;'] },
    { if: 'switch (n)', then: ['zero();', 'break;', 'other();'], else: [] },
    { loop: 'while (n)', body: ['n = next(n);'] },
  ]);
  assert.equal(nodes[1].line, 3);
});

test('comments, strings, preprocessor lines and initializer braces do not split statements', () => {
  const nodes = parse(`int h(void) {
  /* a; b; } */
  printf("a; b; }\\n"); // c; }
#define X 1;
  int a[3] = {1, 2, 3};
  char c = ';';
  return 0;
}`);
  assert.deepEqual(kinds(nodes), [
    'printf("a; b; }\\n");',
    'int a[3] = {1, 2, 3};',
    "char c = ';';",
    'return 0;',
  ]);
  assert.deepEqual(flowLines(nodes), [3, 5, 6, 7]);
});

test('broken input returns what it could read without throwing', () => {
  assert.deepEqual(kinds(parse('int f() { if (x { a(); ')), [
    { if: 'if (x)', then: ['a();'], else: [] },
  ]);
  assert.deepEqual(parse('no body here'), []);
  assert.deepEqual(kinds(parse('int f() { a(); } } b();')), ['a();']);
});

// Random structured C bodies with a known statement line for every node.
type Gen = { text: string[]; lines: number[] };

const stmtArb: fc.Arbitrary<string[]> = fc.letrec<{ block: string[] }>((tie) => ({
  block: fc.oneof(
    { depthSize: 'small', withCrossShrink: true },
    fc.constantFrom('x = x + 1;', 'f(x);', 'int y = 2;', 'return x;').map((l) => [l]),
    tie('block').map((b) => ['if (x > 0) {', ...b, '}']),
    fc.tuple(tie('block'), tie('block')).map(([a, b]) => ['if (x) {', ...a, '} else {', ...b, '}']),
    tie('block').map((b) => ['while (x < 9) {', ...b, '}']),
    tie('block').map((b) => ['for (i = 0; i < 3; i++) {', ...b, '}']),
  ),
})).block;

function render(blocks: string[][]): Gen {
  const text = ['int f(int x) {'];
  const lines: number[] = [];
  for (const b of blocks) {
    for (const l of b) {
      text.push(`  ${l}`);
      if (l !== '}' && !l.startsWith('} else')) lines.push(text.length);
    }
  }
  text.push('}');
  return { text, lines };
}

test('Feature: manor-flow, Property 1: every statement is read once, at its line', () => {
  fc.assert(
    fc.property(fc.array(stmtArb, { minLength: 1, maxLength: 6 }), (blocks) => {
      const { text, lines } = render(blocks);
      const read = flowLines(parseFlow(text)).sort((a, b) => a - b);
      assert.deepEqual(read, [...lines].sort((a, b) => a - b));
    }),
    { numRuns: 150 },
  );
});

test('Feature: manor-flow, Property 5: the reader never throws', () => {
  fc.assert(
    fc.property(fc.string({ unit: fc.constantFrom('{', '}', '(', ')', ';', 'if', 'else', 'while', 'x', ' ', '\n', '"', '/', '*', '#') }), (s) => {
      parse(`int f() {${s}`);
    }),
    { numRuns: 300 },
  );
});
