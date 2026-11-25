import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createController } from '../session.ts';
import { functionsOf } from './to-session.ts';
import { compilerDiagnostics } from './native-run.ts';
import { nativeSession } from './to-session.ts';

test('functionsOf finds C function definitions, not calls or prototypes', () => {
  const src =
    '/* x(y) { */\nstatic long count_lines(const char *path)\n{\n  if (x) {\n  }\n}\nint helper(int a, int b[]);\nint main(void) {\n  return helper(1, 0);\n}\n';
  assert.deepEqual(
    functionsOf(src).map((f) => [f.name, f.line, f.params]),
    [
      ['count_lines', 2, ['path']],
      ['main', 8, []],
    ],
  );
});

test('a recorded run steps, runs to end and rewinds like an interpreter session', () => {
  const v = (num: number) => ({ text: String(num), num, type: 'int' });
  const session = nativeSession('int main(void) {\n  int x = 1;\n  return x;\n}\n', 'm.c', {
    ok: true,
    ms: 1,
    warnings: [],
    steps: [
      { frames: [{ fn: 'main', file: 'm.c', line: 2, vars: { x: v(77) } }], heap: [], output: '' },
      { frames: [{ fn: 'main', file: 'm.c', line: 3, vars: { x: v(1) } }], heap: [], output: 'hi\r\n' },
    ],
    end: { status: 'terminated', exitCode: 1, message: null, line: null },
  });
  const ctrl = createController();
  assert.equal(session.log.length, 3);
  const stepped = ctrl.advance(session);
  assert.equal(stepped.selected, 1);
  assert.equal(stepped.log[1].line, 3);
  assert.equal(stepped.log[1].stdout, 'hi\n');
  const end = ctrl.runToEnd(stepped);
  assert.equal(end.log[end.selected].returnValue, 1);
  assert.equal(ctrl.advance(end), end);
  assert.equal(ctrl.select(end, 0).log[0].frames[0].vars.x, 77);
});

test('clang diagnostics underline the word at the column', () => {
  const [d] = compilerDiagnostics('int main(void) {\n  return xyz;\n}\n', [
    { line: 2, column: 10, severity: 'error', message: "use of undeclared identifier 'xyz'" },
  ]);
  assert.deepEqual([d.line, d.from, d.to, d.source], [2, 9, 12, 'compiler']);
});
