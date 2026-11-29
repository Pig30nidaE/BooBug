import assert from 'node:assert/strict';
import { test } from 'node:test';
import { computeDiagnostics, interpreterAccepts, maskLine } from './diagnostics.ts';
import { UNSUPPORTED_FEATURES } from './supported-features.ts';

const OK = 'int main() {\n  int x = 1;\n  return x;\n}\n';

test('supported code has no diagnostics', () => {
  assert.deepEqual(computeDiagnostics(OK), []);
});

test('for is a warning at its position with the reason, and stops the run in red', () => {
  const text = 'int main() {\n  for (;;) {\n  }\n  return 0;\n}\n';
  const [d] = computeDiagnostics(text);
  assert.equal(d.line, 2);
  assert.deepEqual([d.from, d.to], [2, 5]);
  assert.match(d.message, /`for` is not supported yet/);
  // The parser stops at the same spot, so the warning is the error (one message, red).
  assert.equal(d.severity, 'error');
});

test('#include is a warning but the file still runs', () => {
  const diags = computeDiagnostics(`#include <stdio.h>\n${OK}`);
  assert.equal(diags.length, 1);
  assert.equal(diags[0].severity, 'warning');
  assert.equal(diags[0].line, 1);
});

test('nothing inside // comments, block comments or strings is reported', () => {
  const text = `// for: done. x++ && y\n/* switch: 1.2\n   char */\n${OK}`;
  assert.deepEqual(computeDiagnostics(text), []);
  assert.equal(maskLine('a = 1; // for'), 'a = 1;       ');
  assert.equal(maskLine('"for"'), '"   "');
});

test('a syntax error is red on its line; every unsupported feature is listed', () => {
  const text = 'int main() {\n  int x = ;\n  x++;\n  return 0;\n}\n';
  const diags = computeDiagnostics(text);
  assert.deepEqual(
    diags.map((d) => [d.line, d.severity, d.source]),
    [
      [2, 'error', 'parse'],
      [3, 'warning', 'unsupported'],
    ],
  );
  assert.deepEqual([diags[0].from, diags[0].to], [10, 11]); // the ";" the parser names
});

test('every unsupported keyword is found by its own pattern', () => {
  for (const feature of UNSUPPORTED_FEATURES) {
    if (!/^\w+$/.test(feature.keyword)) continue;
    const diags = computeDiagnostics(`int main() {\n  ${feature.keyword} x;\n  return 0;\n}\n`);
    assert.ok(
      diags.some((d) => d.line === 2 && d.message === feature.label),
      feature.keyword,
    );
  }
});

test('a project file with a header comment: one red message on the for line', () => {
  const text =
    '/* game.c: v1.2. notes: see README.\n */\n#include <stdio.h>\n\nint main() {\n  for (;;) {\n  }\n  return 0;\n}\n';
  const diags = computeDiagnostics(text);
  assert.deepEqual(
    diags.map((d) => [d.line, d.severity]),
    [
      [3, 'warning'],
      [6, 'error'],
    ],
  );
});

test('typical C (printf strings, &, &&) gets a readable reason on the failing line', () => {
  const text =
    '#include <stdio.h>\nint main() {\n  int x = 1;\n  int y = 2;\n  if (x && y) {\n    printf("hi %d", x);\n  }\n  return 0;\n}\n';
  const errors = computeDiagnostics(text).filter((d) => d.severity === 'error');
  assert.equal(errors.length, 1);
  assert.equal(errors[0].line, 5);
  assert.match(errors[0].message, /`&&` and `\|\|` are not supported yet/);
});

test('the interpreter accepts its own subset and refuses real C such as argv[1]', () => {
  assert.equal(interpreterAccepts('int main() {\n  int a = 1;\n  return a;\n}\n'), true);
  assert.equal(
    interpreterAccepts('int main(int argc, char **argv) {\n  if (argc >= 2) return argv[1][0];\n  return 0;\n}\n'),
    false,
  );
});
