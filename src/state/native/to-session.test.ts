import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createController } from '../session.ts';
import { functionsOf } from './to-session.ts';
import { compilerDiagnostics } from './native-run.ts';
import { appendLiveSteps, liveNativeSession, nativeSession } from './to-session.ts';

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

test('a fault keeps the actual source file for the game source link', () => {
  const session = nativeSession('int main(void) { return read_value(); }', 'main.c', {
    ok: true, ms: 1, warnings: [],
    steps: [{ frames: [{ fn: 'read_value', file: 'lib/read.c', line: 7, vars: {} }],
      heap: [], output: '' }],
    end: { status: 'error', exitCode: null, message: 'EXC_BAD_ACCESS (address=0x0)', line: 7 },
  });
  assert.equal(session.log.at(-1)?.file, 'lib/read.c');
  assert.deepEqual(session.log.at(-1)?.error, {
    file: 'lib/read.c', line: 7, message: 'EXC_BAD_ACCESS (address=0x0)',
  });
});


test('typed observations retain floats, aggregate elements, aliases and freed addresses', () => {
  const scalar = (text: string, type: string) => ({ text, type, num: null });
  const pointer = { text: '0x0000600000001000', type: 'int *', num: 105553116270592 };
  const frame = (line: number) => ({ fn: 'main', file: 'm.c', line, vars: {
    p: pointer, q: pointer, pi: scalar('3.5', 'double'),
    items: { ...scalar('int[2]', 'int[2]'), children: { '[0]': scalar('7', 'int') }, truncated: true },
  } });
  const session = nativeSession('int main(void) { return 0; }', 'm.c', {
    ok: true, ms: 1, warnings: [], steps: [
      { frames: [frame(2)], output: '', heap: [{ kind: 'alloc', ptr: '0x600000001000', size: 16, line: 1 }] },
      { frames: [frame(3)], output: '', heap: [{ kind: 'free', ptr: '0x600000001000', size: 16, line: 2 }] },
      { frames: [frame(4)], output: '', heap: [{ kind: 'alloc', ptr: '0x600000001000', size: 16, line: 3 }] },
    ], end: { status: 'terminated', exitCode: 0, message: null, line: null },
  });
  const initial = session.log[0].frames[0].values;
  assert.equal(initial?.pi.text, '3.5');
  assert.equal(initial?.items.children?.['[0]'].text, '7');
  assert.equal(initial?.items.truncated, true);
  assert.equal(initial?.p.address, '0x600000001000');
  assert.deepEqual(initial?.p.target, initial?.q.target);
  assert.equal(session.log[1].frames[0].values?.p.target?.freed, true);
  assert.equal(session.log[2].frames[0].values?.p.target, undefined, 'address reuse without an observed write is ambiguous');
  assert.equal(session.log[0].frames[0].values?.p.target?.freed, false, 'rewind remains immutable');
});


test('observed bytes retain writes and immutable history without filling missing bytes', async () => {
  const { describeExecutionBeat } = await import('../manor-execution.ts');
  const frame = { fn: 'main', file: 'm.c', line: 2, vars: {} };
  const session = nativeSession('int main(void) { return 0; }', 'm.c', {
    ok: true, ms: 1, warnings: [], steps: [
      { frames: [frame], output: '', heap: [{ kind: 'alloc', ptr: '0x1000', size: 16, line: 1 }],
        memory: { '0x1000': { bytes: [0, 0, 0, 0], truncated: true } } },
      { frames: [{ ...frame, line: 3 }], output: '', heap: [],
        memory: { '0x1000': { bytes: [1, 0, 7, 0], truncated: true } } },
      { frames: [{ ...frame, line: 4 }], output: '', heap: [], memory: {} },
    ], end: { status: 'terminated', exitCode: 0, message: null, line: null },
  });
  const beat = describeExecutionBeat(session.log[0], session.log[1], { functions: [] });
  assert.equal(beat?.title, 'Memory bytes changed');
  assert.deepEqual(beat?.changes.map(change => [change.kind, change.before, change.after]),
    [['memory', '00 00', '01 07']]);
  assert.deepEqual(session.log[0].heap[0].bytes, [0, 0, 0, 0]);
  assert.equal(session.log[1].heap[0].bytesTruncated, true);
  assert.equal(session.log[2].heap[0].bytes, undefined);
});


test('typed float changes receive a visible action and allocations retain their source file', async () => {
  const { describeExecutionBeat } = await import('../manor-execution.ts');
  const frame = (text: string) => ({ fn: 'helper', file: 'worker.c', line: 3,
    vars: { ratio: { type: 'double', text, num: null } } });
  const session = nativeSession('int main(void) { return 0; }', 'main.c', {
    ok: true, ms: 1, warnings: [], steps: [
      { frames: [frame('1.5')], heap: [{ kind: 'alloc', ptr: '0x1000', size: 8, line: 2 }], output: '' },
      { frames: [frame('3.5')], heap: [], output: '' },
    ], end: { status: 'terminated', exitCode: 0, message: null, line: null },
  });
  const beat = describeExecutionBeat(session.log[0], session.log[1], { functions: [] });
  assert.equal(beat?.kind, 'write');
  assert.equal(beat?.changes[0].after, '3.5');
  assert.equal(session.log[0].heap[0].allocFile, 'worker.c');
});

test('a free in a live step marks the block allocated before it as freed', () => {
  const frame = (line: number) => ({ fn: 'main', file: 'main.c', line, vars: {} });
  const start = liveNativeSession('int main() {\n}\n', 'main.c', [
    { frames: [frame(2)], heap: [{ kind: 'alloc', ptr: '0x1000', size: 16, line: 2 }], output: '' },
  ], null);
  assert.equal(start.log.at(-1)?.heap[0].freed, false);
  const next = appendLiveSteps(start, 'main.c', [
    { frames: [frame(3)], heap: [{ kind: 'free', ptr: '0x1000', size: 0, line: 3 }], output: '' },
  ], null);
  assert.equal(next.log.at(-1)?.heap[0].freed, true);
  assert.equal(next.log.at(-1)?.heap.length, 1);
});

test('live termination applies unobserved heap and output only to the end snapshot', () => {
  const start = liveNativeSession('', 'main.c', [{
    frames: [{ fn: 'main', file: 'main.c', line: 3, vars: {} }],
    heap: [{ kind: 'alloc', ptr: '0x1000', size: 4, line: 2 }],
    output: 'first\r\n',
    memory: { '0x1000': { bytes: [1, 2, 3, 4], truncated: false } },
  }], null);
  const end = {
    status: 'terminated' as const, exitCode: 0, message: null, line: null,
    heap: [
      { kind: 'free' as const, ptr: '0x1000', size: 0, line: 4 },
      { kind: 'alloc' as const, ptr: '0x1000', size: 8, line: 5 },
    ],
    output: 'last\r\n',
  };
  const session = appendLiveSteps(start, 'main.c', [], end);
  assert.equal(session.log.length, 2);
  assert.equal(session.log[0].line, 3);
  assert.equal(session.log[0].stdout, 'first\n');
  assert.deepEqual(session.log[0].heap[0].bytes, [1, 2, 3, 4]);
  assert.equal(session.log[0].heap[0].freed, false);
  assert.deepEqual(session.log[1].heap.map((block) => [block.size, block.freed]), [[4, true], [8, false]]);
  assert.equal(session.log[1].stdout, 'first\nlast\n');
  assert.equal(session.log[1].line, undefined);
  assert.deepEqual(session.log[1].frames, []);
  assert.equal(session.log[1].heap[0].bytes, undefined);

  const noStops = liveNativeSession('', 'main.c', [], end);
  assert.equal(noStops.log.length, 1);
  assert.equal(noStops.log[0].status, 'terminated');
  assert.equal(noStops.log[0].stdout, 'last\n');
  assert.deepEqual(noStops.log[0].heap.map((block) => [block.size, block.freed]), [[8, false]]);
});
