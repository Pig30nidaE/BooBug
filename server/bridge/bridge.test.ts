import assert from 'node:assert/strict';
import { mkdtemp, realpath, rm } from 'node:fs/promises';
import type { IncomingMessage } from 'node:http';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { appendLiveSteps, liveNativeSession, nativeSession } from '../../src/state/native/to-session.ts';
import { DapClient } from './dap.ts';
import { isTrustedRequest } from './plugin.ts';
import { LiveLldbManager } from './live-session.ts';
import { type DapVariable, fnName } from './observe.ts';
import {
  checkNative,
  compileProject,
  objectSymbols,
  parseDiagnostics,
  pickObjects,
  runNative,
  toValue,
  tools,
} from './trace.ts';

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

test('lldb frame names lose their signature', () => {
  assert.equal(fnName({ name: 'main(int, char **)' }), 'main');
  assert.equal(fnName({ name: 'walk' }), 'walk');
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

    // setValue writes the local and returns one new step on the same line; no reply text.
    const edited = await mgr.command(started.sessionId, {
      kind: 'setValue', frame: 0, frames: 1, fn: 'main', path: 'x', value: '7',
    });
    assert.ok(edited.ok, JSON.stringify(edited));
    if (edited.ok) {
      assert.equal(edited.steps.length, 1);
      assert.equal(edited.steps[0]?.frames.at(-1)?.line, 3);
      assert.equal(edited.steps[0]?.frames.at(-1)?.vars.x?.num, 7);
      assert.equal(edited.reply, undefined);
    }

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

test('live termination retains pending heap events and output without inventing a stop', { timeout: 120_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null || have.lldbDap === null) {
    t.skip('clang or lldb-dap is not installed');
    return;
  }
  for (const scenario of [
    { free: true, targetStep: 1 },
    { free: true, targetStep: 0 },
    { free: false, targetStep: 0 },
    { free: true, targetStep: 100 },
  ]) {
    const source = [
      '#include <stdlib.h>',
      '#include <stdio.h>',
      'int main(void) {',
      '  int *block = malloc(sizeof(int));',
      '  puts("before");',
      scenario.free ? '  free(block);' : '  (void)block;',
      '  puts("after");',
      '  return 0;',
      '}',
      '',
    ].join('\n');
    const mgr = new LiveLldbManager();
    try {
      const started = await mgr.start({
        request: { main: { path: 'main.c', text: source }, files: [], stdin: '' },
        targetStep: scenario.targetStep,
      });
      assert.ok(started.ok, JSON.stringify(started));
      let session = liveNativeSession(source, 'main.c', started.steps, started.end);
      if (started.end === null) {
        const previous = session.log.at(-1);
        const done = await mgr.command(started.sessionId, { kind: 'step', mode: 'continue' });
        assert.ok(done.ok, JSON.stringify(done));
        assert.equal(done.end?.status, 'terminated');
        assert.equal(done.end?.exitCode, 0);
        assert.deepEqual(done.steps, []);
        session = appendLiveSteps(session, 'main.c', done.steps, done.end);
        assert.deepEqual(session.log.at(-2), previous);
      }
      const end = session.log.at(-1);
      assert.equal(end?.status, 'terminated');
      assert.deepEqual(end?.frames, []);
      assert.equal(end?.stdout, 'before\nafter\n');
      assert.deepEqual(end?.heap.map((block) => [block.size, block.freed]), [[4, scenario.free]]);
      assert.equal(end?.returnValue, 0);
    } finally {
      await mgr.stop();
    }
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

// Task 3.6 of inspector-value-edit: what lldb-dap gives for the Writable_Range of a variable.
// Result on lldb-2103 (Xcode lldb-dap, LLVM 21): `variables` carries `memoryReference` (the
// variable's address) without asking for `supportsMemoryReferences`, and no size field, so the
// size comes from `evaluate "sizeof(<path>)"` in the watch context. If this test starts failing
// because the response changed, revisit how live-session.ts fills `varSlots`.
test('lldb-dap variables carry an address, and sizeof gives the byte size', { timeout: 60_000 }, async (t) => {
  const have = await tools();
  if (have.clang === null || have.lldbDap === null) {
    t.skip('clang or lldb-dap is not installed');
    return;
  }
  const text = [
    'struct Pair { int a; char b; };',
    'int main(void) {',
    '  int n = 7;',
    "  char c = 'q';",
    '  int *p = &n;',
    "  struct Pair s = { 3, 'z' };",
    '  int arr[4] = { 1, 2, 3, 4 };',
    '  return n + c + *p + s.a + arr[2];',
    '}',
    '',
  ].join('\n');
  const work = await realpath(await mkdtemp(path.join(tmpdir(), 'boobug-slots-')));
  const dap = new DapClient(have.lldbDap);
  try {
    const built = await compileProject({ main: { path: 'main.c', text }, files: [], stdin: '' }, work);
    assert.ok(built.ok, JSON.stringify(built));
    if (!built.ok) return;
    // Same initialize arguments as the live session.
    const initialized = dap.waitFor(['initialized']);
    await dap.request('initialize', {
      adapterID: 'lldb-dap', clientID: 'boobug', pathFormat: 'path',
      linesStartAt1: true, columnsStartAt1: true, supportsRunInTerminalRequest: false,
    });
    const launch = dap.request('launch', { program: built.binary, cwd: work, stopOnEntry: false });
    await initialized;
    await dap.request('setBreakpoints', { source: { path: built.src }, breakpoints: [{ line: 8 }] });
    const stopped = dap.waitFor(['stopped', 'exited', 'terminated']);
    await dap.request('configurationDone');
    await launch;
    const stop = await stopped;
    assert.equal(stop.event, 'stopped');
    const threadId = Number(stop.body.threadId);
    const { stackFrames } = await dap.request<{ stackFrames: { id: number; line: number }[] }>(
      'stackTrace', { threadId, levels: 1 },
    );
    assert.equal(stackFrames[0]?.line, 8);
    const frameId = stackFrames[0].id;
    const { scopes } = await dap.request<{ scopes: { name: string; variablesReference: number }[] }>(
      'scopes', { frameId },
    );
    const locals = scopes.find((s) => s.name === 'Locals');
    assert.ok(locals !== undefined);
    const { variables } = await dap.request<{ variables: (DapVariable & Record<string, unknown>)[] }>(
      'variables', { variablesReference: locals.variablesReference },
    );
    const expected: Record<string, number> = { n: 4, c: 1, p: 8, s: 8, arr: 16 };
    assert.deepEqual(variables.map((v) => v.name).sort(), Object.keys(expected).sort());
    const evaluate = (expression: string) =>
      dap.request<{ result: string }>('evaluate', { expression, frameId, context: 'watch' });
    for (const v of variables) {
      // The address is there; no field tells the size.
      assert.match(String(v.memoryReference), /^0x[0-9a-f]+$/i, v.name);
      assert.deepEqual(Object.keys(v).filter((k) => /size|bytes/i.test(k)), [], v.name);
      const size = await evaluate(`sizeof(${v.name})`);
      assert.equal(Number(size.result), expected[v.name], v.name);
      // `&c` comes back as `0x... "q..."`: only the leading hex is the address.
      const address = await evaluate(`&${v.name}`);
      const hex = /^0x[0-9a-f]+/i.exec(address.result)?.[0];
      assert.ok(hex !== undefined, address.result);
      assert.equal(BigInt(hex), BigInt(String(v.memoryReference)), v.name);
    }
    // A path LLDB cannot size fails, so the bridge leaves it out of varSlots.
    await assert.rejects(evaluate('sizeof(missing)'));
  } finally {
    await dap.request('disconnect', { terminateDebuggee: true }, 2000).catch(() => {});
    dap.kill();
    await rm(work, { recursive: true, force: true });
  }
});
