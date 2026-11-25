import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import fc from 'fast-check';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import {
  initialSnapshot,
  leakedBlocks,
  MAX_CALL_DEPTH,
  MAX_STEPS,
  peekNextLine,
  runLog,
  step,
} from './interpreter.ts';
import { parseProgram } from './parser.ts';
import type { Program, Snapshot, SourceError } from './types.ts';
import { applyMutation, sourceArb } from '../test-support/mutate-source.ts';

const RUNS = { numRuns: 100 };

function parseOk(source: string): Program {
  const result = parseProgram(source);
  if (!result.ok) assert.fail(`line ${result.error.line}: ${result.error.message}`);
  return result.value;
}

function isDeepFrozen(value: unknown): boolean {
  if (typeof value !== 'object' || value === null) return true;
  if (!Object.isFrozen(value)) return false;
  return Object.values(value).every(isDeepFrozen);
}

const MAIN = (body: string): string => `int main() {\n${body}\n}\n`;

test('example runs to termination in 30 steps and returns 4', () => {
  const log = runLog(parseOk(EXAMPLE_SOURCE));
  const last = log[log.length - 1];
  assert.equal(log.length, 31);
  assert.equal(last.step, 30);
  assert.equal(last.status, 'terminated');
  assert.equal(last.returnValue, 4);
});

test('example leaves exactly one unfreed block: 32 bytes from line 22', () => {
  const log = runLog(parseOk(EXAMPLE_SOURCE));
  const leaks = leakedBlocks(log[log.length - 1]);
  assert.deepEqual(leaks, [{ id: 2, size: 32, freed: false, allocLine: 22, allocFn: 'main' }]);
});

test('peekNextLine follows the example through the first call', () => {
  const program = parseOk(EXAMPLE_SOURCE);
  const log = runLog(program);
  assert.deepEqual(
    log.slice(0, 6).map((s) => peekNextLine(s, program)),
    [21, 7, 8, 9, 10, 11],
  );
  assert.equal(peekNextLine(log[log.length - 1], program), null);
});

const RUNTIME_ERRORS: [string, string, number, string, SourceError['hazard']?][] = [
  ['division by zero', MAIN('  int a = 0;\n  int b = 4 / a;\n  return b;'), 3, 'Division by zero'],
  [
    'double free',
    MAIN('  int p = malloc(4);\n  free(p);\n  free(p);\n  return 0;'),
    4,
    'Double free of block #1',
    'double-free',
  ],
  [
    'stack overflow',
    MAIN('  return main();'),
    2,
    `Call depth limit exceeded (${MAX_CALL_DEPTH})`,
    'stack-overflow',
  ],
  ['unknown variable', MAIN('  int a = b + 1;\n  return a;'), 2, 'Unknown variable "b"'],
  [
    'step limit',
    MAIN('  int a = 0;\n  while (1) {\n    a = a + 1;\n  }\n  return a;'),
    3,
    `Step limit exceeded (${MAX_STEPS})`,
  ],
];

for (const [label, source, line, message, hazard] of RUNTIME_ERRORS) {
  test(`runtime error stops with line and message: ${label}`, () => {
    const log = runLog(parseOk(source));
    const last = log[log.length - 1];
    assert.equal(last.status, 'error');
    assert.deepEqual(last.error, { line, message, ...(hazard === undefined ? {} : { hazard }) });
    assert.ok(log.length <= MAX_STEPS + 1);
  });
}

test('interpreter modules import no UI or Node code', () => {
  const dir = new URL('./', import.meta.url);
  const files = readdirSync(dir).filter(
    (name) => name.endsWith('.ts') && !name.endsWith('.test.ts'),
  );
  assert.deepEqual(files.sort(), ['interpreter.ts', 'parser.ts', 'types.ts']);
  for (const name of files) {
    const text = readFileSync(new URL(name, dir), 'utf8');
    assert.doesNotMatch(
      text,
      /from '(react|react-dom|phaser|codemirror|@codemirror\/[a-z]+|node:[a-z]+)'/,
    );
  }
});

test('snapshot size diagnostic for the example', (t) => {
  const log = runLog(parseOk(EXAMPLE_SOURCE));
  const sizes = log.map((s) => JSON.stringify(s).length);
  const total = sizes.reduce((a, b) => a + b, 0);
  t.diagnostic(
    `steps=${log.length - 1} snapshots=${log.length} avgBytes=${Math.round(total / log.length)} ` +
      `maxBytes=${Math.max(...sizes)} totalBytes=${total}`,
  );
  assert.ok(Math.max(...sizes) < 3000);
});

test('applyMutation is deterministic for the same mutation', () => {
  const mutated = applyMutation(EXAMPLE_SOURCE, { kind: 'number', nth: 0, value: 5 });
  assert.equal(mutated, applyMutation(EXAMPLE_SOURCE, { kind: 'number', nth: 0, value: 5 }));
  assert.ok(mutated.includes('malloc(5)'));
});

// Feature: codemirror-spike, Property 1: deterministic execution
test('Property 1: stepping n times from the start equals log[n]', () => {
  fc.assert(
    fc.property(sourceArb, fc.nat(), (source, pick) => {
      const parsed = parseProgram(source);
      fc.pre(parsed.ok);
      if (!parsed.ok) return;
      const program = parsed.value;
      const log = runLog(program);
      const n = pick % log.length;
      let s: Snapshot = initialSnapshot(program);
      for (let i = 0; i < n; i += 1) s = step(s, program);
      assert.deepStrictEqual(s, log[n]);
      assert.deepStrictEqual(runLog(program), log);
    }),
    RUNS,
  );
});

// Feature: codemirror-spike, Property 2: log shape
test('Property 2: log steps are numbered and only the last is not running', () => {
  fc.assert(
    fc.property(sourceArb, (source) => {
      const parsed = parseProgram(source);
      fc.pre(parsed.ok);
      if (!parsed.ok) return;
      const log = runLog(parsed.value);
      assert.ok(log.length <= MAX_STEPS + 1);
      log.forEach((s, k) => {
        assert.equal(s.step, k);
        if (k < log.length - 1) assert.equal(s.status, 'running');
      });
      const last = log[log.length - 1];
      assert.notEqual(last.status, 'running');
      if (log.length === MAX_STEPS + 1) {
        assert.match(last.error?.message ?? '', /Step limit exceeded/);
      }
    }),
    RUNS,
  );
});

// Feature: codemirror-spike, Property 3: heap invariants and leak list
test('Property 3: block ids grow from 1 and freed never goes back', () => {
  fc.assert(
    fc.property(sourceArb, (source) => {
      const parsed = parseProgram(source);
      fc.pre(parsed.ok);
      if (!parsed.ok) return;
      const log = runLog(parsed.value);
      for (let k = 0; k < log.length; k += 1) {
        assert.deepEqual(
          log[k].heap.map((b) => b.id),
          log[k].heap.map((_, i) => i + 1),
        );
        if (k > 0) {
          for (const before of log[k - 1].heap) {
            const after = log[k].heap.find((b) => b.id === before.id);
            assert.ok(after !== undefined);
            if (before.freed) assert.equal(after.freed, true);
          }
        }
      }
      const last = log[log.length - 1];
      assert.deepEqual(
        leakedBlocks(last),
        last.heap.filter((b) => b.freed === false),
      );
    }),
    RUNS,
  );
});

// Feature: codemirror-spike, Property 4: snapshot immutability
test('Property 4: step never changes its input and returns frozen snapshots', () => {
  fc.assert(
    fc.property(sourceArb, fc.nat(), (source, pick) => {
      const parsed = parseProgram(source);
      fc.pre(parsed.ok);
      if (!parsed.ok) return;
      const log = runLog(parsed.value);
      const running = log.filter((s) => s.status === 'running');
      fc.pre(running.length > 0);
      const p = running[pick % running.length];
      const before = JSON.stringify(p);
      const next = step(p, parsed.value);
      assert.equal(JSON.stringify(p), before);
      assert.ok(isDeepFrozen(p));
      assert.ok(isDeepFrozen(next));
    }),
    RUNS,
  );
});

// Feature: codemirror-spike, Property 5: errors are returned as values
test('Property 5: parse and run never throw on mutated or random sources', () => {
  fc.assert(
    fc.property(fc.oneof(sourceArb, fc.string()), (source) => {
      const parsed = parseProgram(source);
      if (!parsed.ok) {
        assert.ok(Number.isInteger(parsed.error.line) && parsed.error.line >= 1);
        assert.ok(parsed.error.message.length > 0);
        return;
      }
      const last = runLog(parsed.value).at(-1);
      assert.ok(last !== undefined);
      assert.ok(last.status === 'terminated' || last.status === 'error');
      if (last.status === 'error') assert.ok((last.error?.line ?? 0) >= 1);
    }),
    { numRuns: 200 },
  );
});
