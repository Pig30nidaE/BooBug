import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from './example-program.ts';
import { parseProgram } from './interp/parser.ts';
import type { CallExpr, Program, Stmt } from './interp/types.ts';

function parseOk(source: string): Program {
  const result = parseProgram(source);
  if (!result.ok) {
    assert.fail(`Expected parse to succeed: line ${result.error.line}: ${result.error.message}`);
  }
  return result.value;
}

function walk(stmts: Stmt[], out: Stmt[]): Stmt[] {
  for (const stmt of stmts) {
    out.push(stmt);
    if (stmt.kind === 'if') {
      walk(stmt.thenBlock, out);
      walk(stmt.elseBlock, out);
    }
    if (stmt.kind === 'while') walk(stmt.body, out);
  }
  return out;
}

function callsOf(stmt: Stmt): CallExpr[] {
  if (stmt.kind === 'call') return [stmt.call];
  if (stmt.kind === 'decl' && stmt.init.kind === 'call') return [stmt.init];
  if (stmt.kind === 'assign' && stmt.value.kind === 'call') return [stmt.value];
  if (stmt.kind === 'return' && stmt.value.kind === 'call') return [stmt.value];
  return [];
}

test('example program parses into square, fill and main', () => {
  const program = parseOk(EXAMPLE_SOURCE);
  assert.deepEqual(
    program.functions.map((fn) => [fn.name, fn.line, fn.params]),
    [
      ['square', 1, ['n']],
      ['fill', 6, ['count']],
      ['main', 20, []],
    ],
  );
});

test('example program has the statements required by Req 3.4', () => {
  const program = parseOk(EXAMPLE_SOURCE);
  const stmts = program.functions.flatMap((fn) => walk(fn.body, []));
  const calls = stmts.flatMap(callsOf);
  assert.deepEqual(
    calls.map((call) => `${call.callee}@${call.line}`),
    ['malloc@7', 'square@12', 'free@16', 'fill@21', 'malloc@22'],
  );
  assert.deepEqual(
    stmts.filter((s) => s.kind === 'if').map((s) => s.line),
    [23],
  );
  assert.deepEqual(
    stmts.filter((s) => s.kind === 'while').map((s) => s.line),
    [11],
  );
});

test('if without else gets an empty else block', () => {
  const program = parseOk('int main() {\n  int x = 1;\n  if (x) {\n    x = 2;\n  }\n  return x;\n}\n');
  const ifStmt = program.functions[0].body[1];
  assert.equal(ifStmt.kind, 'if');
  if (ifStmt.kind === 'if') assert.deepEqual(ifStmt.elseBlock, []);
});

test('operator precedence: comparison below addition below multiplication', () => {
  const program = parseOk('int main() {\n  return 1 + 2 * 3 < 8;\n}\n');
  const ret = program.functions[0].body[0];
  assert.equal(ret.kind, 'return');
  if (ret.kind !== 'return') return;
  assert.deepEqual(JSON.parse(JSON.stringify(ret.value, ['kind', 'op', 'left', 'right', 'value'])), {
    kind: 'bin',
    op: '<',
    left: {
      kind: 'bin',
      op: '+',
      left: { kind: 'num', value: 1 },
      right: { kind: 'bin', op: '*', left: { kind: 'num', value: 2 }, right: { kind: 'num', value: 3 } },
    },
    right: { kind: 'num', value: 8 },
  });
});

const UNSUPPORTED: [string, string, number, string][] = [
  ['for loop', 'int main() {\n  for (;;) {\n  }\n  return 0;\n}\n', 2, 'Unsupported keyword "for"'],
  ['pointer', 'int main() {\n  int *p = 0;\n  return 0;\n}\n', 2, 'Expected a name but found "*"'],
  ['two statements on a line', 'int main() {\n  int a = 1; int b = 2;\n  return a;\n}\n', 2, 'Only one statement per line is supported'],
  ['missing return at the end', 'int main() {\n  int a = 1;\n}\n', 2, 'Function "main" must end with a return statement'],
  ['call inside an expression', 'int f() {\n  return 1;\n}\nint main() {\n  return f() + 1;\n}\n', 5, 'A call must be the whole right-hand side'],
  ['else if', 'int main() {\n  int a = 1;\n  if (a) {\n    a = 2;\n  } else if (a) {\n    a = 3;\n  }\n  return a;\n}\n', 5, '"else if" is not supported'],
  ['string literal', 'int main() {\n  int a = "x";\n  return 0;\n}\n', 2, 'Unsupported character """'],
  ['unknown function', 'int main() {\n  int a = g(1);\n  return a;\n}\n', 2, 'Unknown function "g"'],
  ['missing main', 'int f() {\n  return 1;\n}\n', 1, 'Missing function "main"'],
  ['statement split across lines', 'int main() {\n  int a =\n    1;\n  return a;\n}\n', 2, 'A statement must fit on one line'],
  ['free used as a value', 'int main() {\n  int p = malloc(4);\n  int q = free(p);\n  return 0;\n}\n', 3, 'free can only be used as a statement'],
];

for (const [label, source, line, message] of UNSUPPORTED) {
  test(`reports unsupported syntax: ${label}`, () => {
    const result = parseProgram(source);
    assert.equal(result.ok, false);
    if (!result.ok) assert.deepEqual(result.error, { line, message });
  });
}
