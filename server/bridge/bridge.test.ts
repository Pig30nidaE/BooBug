import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { test } from 'node:test';
import { nativeSession } from '../../src/state/native/to-session.ts';
import { isTrustedRequest } from './plugin.ts';
import { LiveLldbManager } from './live-session.ts';
import { checkNative, objectSymbols, parseDiagnostics, pickObjects, runNative, toValue, tools } from './trace.ts';

const req = (headers: Record<string, string>) => ({ headers }) as unknown as IncomingMessage;

test('only the app itself may use the bridge', () => {
  const host = '127.0.0.1:5173';
  assert.equal(isTrustedRequest(req({ host, 'x-boobug': '1', origin: `http://${host}` })), true);
  assert.equal(isTrustedRequest(req({ host, 'x-boobug': '1' })), true);
  assert.equal(isTrustedRequest(req({ host, origin: `http://${host}` })), false);
  assert.equal(isTrustedRequest(req({ host, 'x-boobug': '1', origin: 'https://evil.example' })), false);
  assert.equal(isTrustedRequest(req({ host, 'x-boobug': '1', origin: 'http://127.0.0.1:9999' })), false);
});

test('clang messages for the main file become diagnostics', () => {
  const stderr = [
    '/tmp/w/src/main.c:4:12: error: use of undeclared identifier \'x\'',
    '/tmp/w/src/lib.h:2:1: warning: something in a header',
    '/tmp/w/src/main.c:7:3: warning: unused variable \'y\' [-Wunused-variable]',
  ].join('\n');
  assert.deepEqual(
    parseDiagnostics(stderr, 'main.c').map((d) => [d.line, d.column, d.severity]),
    [
      [4, 12, 'error'],
      [7, 3, 'warning'],
    ],
  );
});

test('lldb values become numbers where they are integers', () => {
  assert.equal(toValue('42', 'int').num, 42);
  assert.equal(toValue('-3', 'long').num, -3);
  assert.equal(toValue("97 'a'", 'char').num, 97);
  assert.equal(toValue("'a'", 'char').num, 97);
  assert.equal(toValue('0x10', 'int *').num, 16);
  assert.equal(toValue('1.5', 'double').num, null);
  assert.equal(toValue('{...}', 'struct Room').num, null);
});

const CODE = `#include <stdio.h>
#include <stdlib.h>
#include "helpers.h"

struct Room { int level; struct Room *next; };

int main(void) {
  int total = 0;
  for (int i = 0; i < 3; i++) {
    total += twice(i);
  }
  struct Room *r = malloc(sizeof(struct Room));
  r->level = total;
  int *lost = malloc(16);
  printf("total=%d\\n", total);
  free(r);
  return total;
}
`;

test('real C runs on clang + lldb-dap and becomes a session', { timeout: 60_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null || have.lldbDap === null) {
    t.skip('clang or lldb-dap is not installed');
    return;
  }
  const result = await runNative({
    main: { path: 'main.c', text: CODE },
    files: [{ path: 'helpers.h', text: 'static int twice(int n) { return n * 2; }\n' }],
    stdin: '',
  });
  assert.ok(result.ok, JSON.stringify(result));
  if (!result.ok) return;
  assert.deepEqual(result.end, { status: 'terminated', exitCode: 6, message: null, line: null });
  const session = nativeSession(CODE, 'main.c', result);
  const end = session.log[session.log.length - 1];
  assert.equal(end.status, 'terminated');
  assert.equal(end.returnValue, 6);
  assert.equal(end.stdout, 'total=6\n');
  // Two blocks, one freed: the 16 bytes leak.
  assert.deepEqual(end.heap.map((b) => [b.size, b.freed, b.allocLine]), [
    [16, true, 12],
    [16, false, 14],
  ]);
  assert.equal(session.log[0].line, 8);
  assert.ok(session.log.some((s) => s.frames.at(-1)?.fn === 'twice'));
  assert.ok(session.program.functions.some((f) => f.name === 'main'));
});

test('a compile error comes back with its line', { timeout: 60_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null || have.lldbDap === null) {
    t.skip('clang or lldb-dap is not installed');
    return;
  }
  const result = await runNative({ main: { path: 'bad.c', text: 'int main(void) {\n  return x;\n}\n' }, files: [], stdin: '' });
  assert.equal(result.ok, false);
  if (result.ok || result.stage !== 'compile') return;
  assert.equal(result.diagnostics[0].line, 2);
});

test('a crash ends the run with an error at its line', { timeout: 60_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null || have.lldbDap === null) {
    t.skip('clang or lldb-dap is not installed');
    return;
  }
  const text = '#include <stddef.h>\nint main(void) {\n  int *p = NULL;\n  *p = 3;\n  return 0;\n}\n';
  const result = await runNative({ main: { path: 'crash.c', text }, files: [], stdin: '' });
  assert.ok(result.ok);
  if (!result.ok) return;
  assert.equal(result.end.status, 'error');
  assert.equal(result.end.line, 4);
});

test('nm output splits into defined and undefined symbols', () => {
  const out = '0000000000000000 T _push\n                 U _malloc\n0000000000000040 S _table\n';
  const { defined, undefined: undef } = objectSymbols(out);
  assert.deepEqual([...defined], ['_push', '_table']);
  assert.deepEqual([...undef], ['_malloc']);
});

test('only the objects main needs are linked, and a bonus copy is left out', () => {
  const unit = (object: string, defined: string[], undef: string[] = []) => ({
    object,
    defined: new Set(defined),
    undefined: new Set(undef),
  });
  const main = unit('main.o', ['_main'], ['_push', '_printf']);
  const picked = pickObjects(main, [
    unit('list.o', ['_push'], ['_node_new']),
    unit('list_bonus.o', ['_push']),
    unit('node.o', ['_node_new']),
    unit('unused.o', ['_other']),
  ]);
  assert.deepEqual(picked, ['list.o', 'node.o']);
});

test('a folder program links its other .c files', { timeout: 60_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null || have.lldbDap === null) {
    t.skip('clang or lldb-dap is not installed');
    return;
  }
  const main = '#include <stdlib.h>\n#include "list.h"\n\nint main(void)\n{\n  int *p = make(5);\n  int v = *p;\n  free(p);\n  return v;\n}\n';
  const result = await runNative({
    main: { path: 'main.c', text: main },
    files: [
      { path: 'list.h', text: 'int *make(int v);\n' },
      { path: 'list.c', text: '#include <stdlib.h>\n#include "list.h"\n\nint *make(int v)\n{\n  int *p = malloc(sizeof(int));\n  *p = v;\n  return p;\n}\n' },
      { path: 'list_bonus.c', text: '#include <stdlib.h>\nint *make(int v)\n{\n  return 0;\n}\n' },
      { path: 'tests/test_main.c', text: 'int main(void)\n{\n  return 1;\n}\n' },
    ],
    stdin: '',
  });
  assert.ok(result.ok, JSON.stringify(result));
  if (!result.ok) return;
  assert.equal(result.end.exitCode, 5, JSON.stringify(result.end));
  const session = nativeSession(main, 'main.c', result);
  assert.ok(session.log.some((s) => s.frames.at(-1)?.fn === 'make'));
  const end = session.log[session.log.length - 1];
  assert.deepEqual(end.heap.map((b) => [b.size, b.freed]), [[4, true]]);
});

test('LiveLldbManager supports targetStep re-entry, expr mutation, and thread jump', { timeout: 60_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null || have.lldbDap === null) {
    t.skip('clang or lldb-dap is not installed');
    return;
  }
  const source = [
    'int main(void) {',
    '  int x = 1;',
    '  x = 2;',
    '  x = 99;',
    '  return x;',
    '}',
    '',
  ].join('\n');
  const mgr = new LiveLldbManager();
  try {
    // Fast-forward to step 1 (after `int x = 1;` has executed, stopped at `x = 2;`).
    const started = await mgr.start({
      request: { main: { path: 'main.c', text: source }, files: [], stdin: '' },
      targetStep: 1,
    });
    assert.ok(started.ok, JSON.stringify(started));
    if (!started.ok) return;
    assert.equal(started.steps.length, 2);

    // Mutate x = 42 via expr, then jump over `x = 2;` and `x = 99;` directly to `return x;` (line 5).
    const mutated = await mgr.command(started.sessionId, { kind: 'expr', expression: 'x = 42' });
    assert.ok(mutated.ok, JSON.stringify(mutated));
    const jumped = await mgr.command(started.sessionId, { kind: 'jump', line: 5 });
    assert.ok(jumped.ok, JSON.stringify(jumped));
    if (jumped.ok) {
      assert.equal(jumped.steps[0]?.frames.at(-1)?.line, 5);
    }
    const done = await mgr.command(started.sessionId, { kind: 'step', mode: 'continue' });
    assert.ok(done.ok, JSON.stringify(done));
    if (done.ok) {
      assert.equal(done.end?.status, 'terminated');
      assert.equal(done.end?.exitCode, 42);
    }
  } finally {
    await mgr.stop();
  }
});

test('LiveLldbManager supports native-speed hitCondition re-entry and breakpoints on Continue', { timeout: 60_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null || have.lldbDap === null) {
    t.skip('clang or lldb-dap is not installed');
    return;
  }
  const source = [
    'int main(void) {',
    '  int sum = 0;',
    '  for (int i = 1; i <= 5000; i++) {',
    '    sum += i;',
    '  }',
    '  return sum > 0 ? 7 : 0;',
    '}',
    '',
  ].join('\n');
  const mgr = new LiveLldbManager();
  try {
    // Re-enter directly at the 100th arrival on line 4 (`sum += i;`) at native speed via hitCondition.
    const started = await mgr.start({
      request: { main: { path: 'main.c', text: source }, files: [], stdin: '' },
      target: { file: 'main.c', line: 4, hitCount: 100 },
      breakpoints: { 'main.c': [6] },
    });
    assert.ok(started.ok, JSON.stringify(started));
    if (!started.ok) return;
    assert.equal(started.steps[0]?.frames.at(-1)?.line, 4);
    assert.equal(started.steps[0]?.frames.at(-1)?.vars.i?.num, 100);

    // Continue at native speed past all 5,000 loop iterations straight to breakpoint on line 6.
    const hitBp = await mgr.command(started.sessionId, { kind: 'step', mode: 'continue' });
    assert.ok(hitBp.ok, JSON.stringify(hitBp));
    if (hitBp.ok) {
      assert.equal(hitBp.steps[0]?.frames.at(-1)?.line, 6);
    }
  } finally {
    await mgr.stop();
  }
});

test('a syntax check accepts real C with argv and reports clang errors', { timeout: 60_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null) {
    t.skip('clang is not installed');
    return;
  }
  const good = await checkNative({
    main: {
      path: 'src/main.c',
      text: '#include <string.h>\nint main(int argc, char **argv) {\n  if (argc >= 2 && strcmp(argv[1], "x") == 0) return 1;\n  return 0;\n}\n',
    },
    files: [],
    stdin: '',
  });
  assert.ok(good.ok, JSON.stringify(good));
  if (good.ok) assert.deepEqual(good.diagnostics.filter((d) => d.severity === 'error'), []);
  const bad = await checkNative({
    main: { path: 'src/main.c', text: 'int main(void) {\n  int x = ;\n  return 0;\n}\n' },
    files: [],
    stdin: '',
  });
  assert.ok(bad.ok);
  if (bad.ok) {
    const error = bad.diagnostics.find((d) => d.severity === 'error');
    assert.equal(error?.line, 2);
    assert.equal(error?.file, 'src/main.c');
  }
});

test('a recorded run reads the stdin given on launch', { timeout: 60_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null || have.lldbDap === null) {
    t.skip('clang or lldb-dap is not installed');
    return;
  }
  const text = '#include <stdio.h>\nint main(void) {\n  int n = -7;\n  int r = scanf("%d", &n);\n  printf("r=%d n=%d\\n", r, n);\n  return 0;\n}\n';
  const res = await runNative({ main: { path: 'main.c', text }, files: [], stdin: '21\n' });
  assert.equal(res.ok, true);
  if (!res.ok) return;
  assert.equal(res.steps.map((s) => s.output).join('').replace(/\r\n/g, '\n'), 'r=1 n=21\n');
  assert.equal(res.end.exitCode, 0);
});
