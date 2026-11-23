// Runs real clang and lldb-dap. Skipped when Xcode Command Line Tools are missing.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { compile } = require('../../build.cjs');
const { probeReach, compareReach } = require('../reach.cjs');

let hasLldb = true;
try {
  execFileSync('xcrun', ['-f', 'lldb-dap'], { stdio: 'ignore' });
} catch {
  hasLldb = false;
}
const skip = hasLldb ? false : 'lldb-dap not available';

const PROGRAM = (limit) => `#include <stdio.h>
static void rare(int v)
{
\tprintf("rare %d\\n", v);
}
static int sum(int n)
{
\tint total = 0;
\tfor (int i = 0; i < n; i++)
\t\ttotal += i;
\treturn total;
}
int main(void)
{
\tint v = getchar() - '0';
\tint s = sum(5);
\tif (v > ${limit})
\t\trare(v);
\tprintf("sum %d\\n", s);
\treturn 0;
}
`;
const lineOf = (src, text) => src.split('\n').findIndex((l) => l.includes(text)) + 1;

/** Build one version, run it with the given stdin, probe the given points. */
async function run(source, input, pointsFor, timeoutMs) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bb-reach-'));
  const file = path.join(dir, 'main.c');
  fs.writeFileSync(file, source);
  fs.writeFileSync(path.join(dir, 'input.txt'), input);
  const build = await compile(source, file);
  try {
    return await probeReach({ build, cwd: dir, stdinFile: path.join(dir, 'input.txt'), points: pointsFor(build.src, source), timeoutMs });
  } finally {
    await build.clean();
    fs.rmSync(dir, { recursive: true, force: true });
  }
}

const POINTS = (file, src) => [
  { id: 'main', file, line: lineOf(src, "int s = sum(5);"), capture: true },
  { id: 'loop-3rd', file, line: lineOf(src, 'total += i;'), hitCondition: 3, capture: true },
  { id: 'rare', file, line: lineOf(src, 'printf("rare'), capture: true },
];

test('reached points stop once, unreached points are reported, the program runs to the end', { skip }, async () => {
  const r = await run(PROGRAM(8), '3', POINTS);
  assert.equal(r.status, 'exited');
  assert.equal(r.exitCode, 0);
  const by = Object.fromEntries(r.points.map((p) => [p.id, p]));
  assert.equal(by.main.reached, true);
  assert.equal(by.main.vars.v, '3');
  assert.equal(by.rare.reached, false);
  assert.equal(by.rare.verified, true, 'the breakpoint was valid, the code just never ran');
  // hitCondition 3 on a line run 5 times: stops on the third run, when i is 2.
  assert.equal(by['loop-3rd'].reached, true);
  assert.equal(by['loop-3rd'].vars.i, '2');
  // Temporary: one stop per reached point, even inside the loop.
  assert.equal(r.stops, 2);
  assert.match(r.output, /sum 10/);
});

test('a code change that makes a sleeping function run is seen, and compared with the old version', { skip }, async () => {
  const before = await run(PROGRAM(8), '3', POINTS);
  const after = await run(PROGRAM(2), '3', POINTS);
  const rare = after.points.find((p) => p.id === 'rare');
  assert.equal(rare.reached, true);
  assert.equal(rare.fn, 'rare');
  assert.equal(rare.vars.v, '3');
  assert.deepEqual(compareReach(before, after), [{ id: 'rare', change: 'now reached' }]);
  // And the other way round: a regression.
  assert.deepEqual(compareReach(after, before), [{ id: 'rare', change: 'no longer reached' }]);
});

test('a program that never ends is stopped at the time limit with what was reached so far', { skip }, async () => {
  const spin = '#include <stdio.h>\nint main(void)\n{\n\tvolatile int k = 0;\n\tfor (;;)\n\t\tk++;\n\treturn k;\n}\n';
  const t0 = Date.now();
  const r = await run(spin, '', (file, src) => [
    { id: 'loop', file, line: lineOf(src, 'k++;') },
    { id: 'end', file, line: lineOf(src, 'return k;') },
  ], 1500);
  assert.equal(r.status, 'timeout');
  assert.equal(r.points.find((p) => p.id === 'loop').reached, true);
  assert.equal(r.points.find((p) => p.id === 'end').reached, false);
  assert.ok(Date.now() - t0 < 8000);
});

test('a crash ends the probe and says why', { skip }, async () => {
  const crash = '#include <stddef.h>\nint main(void)\n{\n\tint *p = NULL;\n\t*p = 1;\n\treturn 0;\n}\n';
  const r = await run(crash, '', (file, src) => [{ id: 'after', file, line: lineOf(src, 'return 0;') }]);
  assert.equal(r.status, 'crashed');
  assert.ok(r.reason);
  assert.equal(r.points[0].reached, false);
});

test('many threads hitting breakpoints at once stop once per point and run to the end', { skip }, async () => {
  const src = `#include <pthread.h>
#include <stdio.h>
static int shared;
static pthread_mutex_t lock = PTHREAD_MUTEX_INITIALIZER;
static void *work(void *arg)
{
\tint id = *(int *)arg;
\tpthread_mutex_lock(&lock);
\tshared += id;
\tpthread_mutex_unlock(&lock);
\treturn NULL;
}
int main(void)
{
\tpthread_t t[8];
\tint ids[8];
\tfor (int i = 0; i < 8; i++)
\t{
\t\tids[i] = i;
\t\tpthread_create(&t[i], NULL, work, &ids[i]);
\t}
\tfor (int i = 0; i < 8; i++)
\t\tpthread_join(t[i], NULL);
\tprintf("shared %d\\n", shared);
\treturn 0;
}
`;
  for (let round = 0; round < 3; round++) {
    const r = await run(src, '', (file, s) => [
      { id: 'work', file, line: lineOf(s, 'int id = *(int *)arg;') },
      { id: 'add-5th', file, line: lineOf(s, 'shared += id;'), hitCondition: 5 },
      { id: 'end', file, line: lineOf(s, 'printf("shared') },
    ]);
    assert.equal(r.status, 'exited', `round ${round}: ${r.reason || ''}`);
    assert.ok(r.points.every((p) => p.reached), `round ${round}`);
    assert.match(r.output, /shared 28/);
  }
});
