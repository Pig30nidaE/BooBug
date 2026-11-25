import assert from 'node:assert/strict';
import type { IncomingMessage } from 'node:http';
import { test } from 'node:test';
import { nativeSession } from '../../src/state/native/to-session.ts';
import { isTrustedRequest } from './plugin.ts';
import { parseDiagnostics, runNative, toValue, tools } from './trace.ts';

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
