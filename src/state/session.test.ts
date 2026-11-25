import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { initialSnapshot, runLog, step, validateSnapshot } from '../interp/interpreter.ts';
import { parseProgram } from '../interp/parser.ts';
import type { Program, Snapshot } from '../interp/types.ts';
import { createController, firstChangedLine, type Session } from './session.ts';
import { editPairArb, sourceArb } from '../test-support/mutate-source.ts';

const RUNS = { numRuns: 100 };
const ctrl = createController();

function countingController(): { calls: () => number; ctrl: ReturnType<typeof createController> } {
  let count = 0;
  const counted = (prev: Snapshot, program: Program): Snapshot => {
    count += 1;
    return step(prev, program);
  };
  return { calls: () => count, ctrl: createController(counted) };
}

function open(source: string, c = ctrl): Session {
  const result = c.createSession(source);
  if (!result.ok) assert.fail(`line ${result.error.line}: ${result.error.message}`);
  return result.value;
}

function replaceLine(source: string, line: number, text: string): string {
  const lines = source.split('\n');
  lines[line - 1] = text;
  return lines.join('\n');
}

function insertLine(source: string, line: number, text: string): string {
  const lines = source.split('\n');
  lines.splice(line - 1, 0, text);
  return lines.join('\n');
}

function freshLog(source: string): Snapshot[] {
  const parsed = parseProgram(source);
  if (!parsed.ok) assert.fail(parsed.error.message);
  return runLog(parsed.value);
}

function resumeOk(s: Session, source: string, c = ctrl) {
  const result = c.resume(s, source);
  if (!result.ok) assert.fail(`line ${result.error.line}: ${result.error.message}`);
  return result.value;
}

test('advance, runToEnd and reset move through the example', () => {
  const s0 = open(EXAMPLE_SOURCE);
  const s1 = ctrl.advance(s0);
  assert.equal(s1.log.length, 2);
  assert.equal(s1.selected, 1);
  assert.equal(s1.log[1].frames.at(-1)?.fn, 'fill');
  const end = ctrl.runToEnd(s1);
  assert.equal(end.log.length, 31);
  assert.equal(end.selected, 30);
  assert.equal(ctrl.advance(end), end);
  const again = ctrl.reset(end, EXAMPLE_SOURCE);
  assert.ok(again.ok);
  if (again.ok) assert.deepEqual(again.value.log, [end.log[0]]);
});

test('rewind with select never calls the step function', () => {
  const counter = countingController();
  const full = counter.ctrl.runToEnd(open(EXAMPLE_SOURCE, counter.ctrl));
  const callsAfterRun = counter.calls();
  assert.equal(callsAfterRun, 30);
  for (const n of [0, 7, 30, 12, 1, 29, 15]) {
    const picked = counter.ctrl.select(full, n);
    assert.equal(picked.selected, n);
    assert.equal(picked.log, full.log);
    assert.equal(picked.log[picked.selected], full.log[n]);
  }
  assert.equal(counter.ctrl.select(full, 99).selected, 30);
  assert.equal(counter.ctrl.select(full, -4).selected, 0);
  assert.equal(counter.calls(), callsAfterRun);
});

test('resume after editing an executed line keeps the prefix before it (9.3)', () => {
  const full = ctrl.runToEnd(open(EXAMPLE_SOURCE));
  const edited = replaceLine(EXAMPLE_SOURCE, 13, '    sum = sum + sq + 1;');
  const { session, report } = resumeOk(full, edited);
  assert.deepEqual(report, {
    firstChangedLine: 13,
    kept: 10,
    dropped: 21,
    restarted: false,
    reason: null,
  });
  assert.equal(session.notice, 'Kept 10 snapshots, dropped 21 (first changed line 13).');
  assert.deepStrictEqual(session.log.slice(0, 10), full.log.slice(0, 10));
  assert.deepStrictEqual(session.log, freshLog(edited));
  assert.equal(session.log.at(-1)?.returnValue, 7);
});

test('resume after editing a function that never ran keeps everything (9.4)', () => {
  const base = `${EXAMPLE_SOURCE}\nint unused(int a) {\n  return a;\n}\n`;
  const full = ctrl.runToEnd(open(base));
  const edited = replaceLine(base, 32, '  return a + 1;');
  const { session, report } = resumeOk(full, edited);
  assert.deepEqual(report, {
    firstChangedLine: 32,
    kept: 31,
    dropped: 0,
    restarted: false,
    reason: null,
  });
  assert.deepStrictEqual(session.log, full.log);
});

test('resume after editing the first statement restarts at step 0 (9.5)', () => {
  const full = ctrl.runToEnd(open(EXAMPLE_SOURCE));
  const edited = replaceLine(EXAMPLE_SOURCE, 21, '  int total = fill(2);');
  const { session, report } = resumeOk(full, edited);
  assert.equal(report.restarted, true);
  assert.equal(report.kept, 0);
  assert.equal(report.dropped, 31);
  assert.equal(report.reason, 'The first changed statement runs at step 0');
  assert.equal(
    session.notice,
    'Restarted from step 0: The first changed statement runs at step 0. Dropped 31 snapshots.',
  );
  assert.deepStrictEqual(session.log, freshLog(edited));
});

test('resume with a parse error leaves the session unchanged (9.6)', () => {
  const full = ctrl.runToEnd(open(EXAMPLE_SOURCE));
  const frozenCopy = JSON.stringify(full);
  const result = ctrl.resume(full, replaceLine(EXAMPLE_SOURCE, 13, '    sum = sum +;'));
  assert.deepEqual(result, {
    ok: false,
    error: { line: 13, message: 'Expected an expression but found ";"' },
  });
  assert.equal(JSON.stringify(full), frozenCopy);
});

test('resume restarts when a frame on the call stack no longer resolves (9.7)', () => {
  const full = ctrl.runToEnd(open(EXAMPLE_SOURCE));
  const edited = insertLine(EXAMPLE_SOURCE, 16, '  sum = sum + 0;');
  const { session, report } = resumeOk(full, edited);
  assert.equal(report.restarted, true);
  assert.equal(report.reason, 'Line 20 in "main" no longer holds the same block');
  assert.deepStrictEqual(session.log, freshLog(edited));
});

test('validateSnapshot names a function on the stack that was deleted (9.7)', () => {
  const full = ctrl.runToEnd(open(EXAMPLE_SOURCE));
  const insideSquare = full.log.find((s) => s.frames.at(-1)?.fn === 'square');
  assert.ok(insideSquare !== undefined);
  const withoutSquare = parseProgram(
    EXAMPLE_SOURCE.replace(/int square[\s\S]*?\n}\n/, '').replace('square(i)', 'count'),
  );
  assert.ok(withoutSquare.ok);
  if (withoutSquare.ok) {
    assert.equal(
      validateSnapshot(insideSquare, withoutSquare.value),
      'Function "square" no longer exists',
    );
  }
});

test('resume after a line added at the end of a loop body matches a fresh run', () => {
  const base =
    'int main() {\n  int i = 0;\n  while (i < 3) {\n    i = i + 1;\n  }\n  return i;\n}\n';
  const full = ctrl.runToEnd(open(base));
  const edited = insertLine(base, 5, '    i = i + 2;');
  const { session, report } = resumeOk(full, edited);
  assert.deepEqual(report, {
    firstChangedLine: 5,
    kept: 4,
    dropped: 6,
    restarted: false,
    reason: null,
  });
  assert.deepStrictEqual(session.log, freshLog(edited));
  assert.equal(session.log.at(-1)?.returnValue, 3);
});

test('resume after editing a line past the current point keeps all snapshots', () => {
  let partial = open(EXAMPLE_SOURCE);
  for (let i = 0; i < 9; i += 1) partial = ctrl.advance(partial);
  const edited = replaceLine(EXAMPLE_SOURCE, 24, '    total = total - 2;');
  const { session, report } = resumeOk(partial, edited);
  assert.deepEqual(report, {
    firstChangedLine: 24,
    kept: 10,
    dropped: 0,
    restarted: false,
    reason: null,
  });
  assert.deepStrictEqual(session.log.slice(0, 10), partial.log);
  assert.deepStrictEqual(session.log, freshLog(edited));
  assert.equal(session.log.at(-1)?.returnValue, 3);
});

test('resume with identical source reports no changes', () => {
  const full = ctrl.runToEnd(open(EXAMPLE_SOURCE));
  const { session, report } = resumeOk(full, EXAMPLE_SOURCE);
  assert.equal(session.notice, 'No changes');
  assert.equal(session.log, full.log);
  assert.equal(report.firstChangedLine, null);
});

function openParsed(source: string): Session | null {
  const result = ctrl.createSession(source);
  return result.ok ? ctrl.runToEnd(result.value) : null;
}

// Feature: codemirror-spike, Property 6: rewind round trip, no step calls
test('Property 6: any select sequence returns log[m] by reference without stepping', () => {
  const counter = countingController();
  fc.assert(
    fc.property(
      sourceArb,
      fc.array(fc.integer({ min: -5, max: 12_000 }), { minLength: 1 }),
      (source, picks) => {
        const opened = counter.ctrl.createSession(source);
        fc.pre(opened.ok);
        if (!opened.ok) return;
        const full = counter.ctrl.runToEnd(opened.value);
        const before = counter.calls();
        let s = full;
        for (const n of picks) {
          s = counter.ctrl.select(s, n);
          const expected = Math.min(Math.max(n, 0), full.log.length - 1);
          assert.equal(s.selected, expected);
          assert.equal(s.log[s.selected], full.log[expected]);
        }
        assert.equal(counter.calls(), before);
      },
    ),
    RUNS,
  );
});

// Feature: codemirror-spike, Property 7: stepping after a rewind truncates the log
test('Property 7: advance after select(n) keeps log[0..n] and adds one snapshot', () => {
  fc.assert(
    fc.property(sourceArb, fc.nat(), (source, pick) => {
      const full = openParsed(source);
      fc.pre(full !== null && full.log.length > 1);
      if (full === null) return;
      const n = pick % (full.log.length - 1);
      const next = ctrl.advance(ctrl.select(full, n));
      assert.equal(next.log.length, n + 2);
      assert.equal(next.selected, n + 1);
      assert.deepStrictEqual(next.log, full.log.slice(0, n + 2));
    }),
    RUNS,
  );
});

// Feature: codemirror-spike, Property 8: first changed line
test('Property 8: firstChangedLine finds the first differing line', () => {
  const lineArb = fc.constantFrom('a', 'b', 'c', '');
  const textArb = fc.array(lineArb, { maxLength: 6 }).map((lines) => lines.join('\n'));
  fc.assert(
    fc.property(textArb, textArb, (a, b) => {
      const line = firstChangedLine(a, b);
      if (a === b) {
        assert.equal(line, null);
        return;
      }
      assert.ok(line !== null);
      const al = a.split('\n');
      const bl = b.split('\n');
      assert.deepEqual(al.slice(0, line - 1), bl.slice(0, line - 1));
      assert.ok(al[line - 1] !== bl[line - 1]);
    }),
    { numRuns: 300 },
  );
});

// Feature: codemirror-spike, Property 9: the prefix kept by resume
test('Property 9: resume keeps an unchanged prefix or restarts with a reason', () => {
  fc.assert(
    fc.property(editPairArb, ([before, after]) => {
      const full = openParsed(before);
      fc.pre(full !== null && before !== after && parseProgram(after).ok);
      if (full === null) return;
      const { session, report } = resumeOk(full, after);
      assert.equal(report.kept + report.dropped, full.log.length);
      if (report.restarted) {
        const parsed = parseProgram(after);
        assert.ok(parsed.ok);
        if (parsed.ok) assert.deepStrictEqual(session.log[0], initialSnapshot(parsed.value));
        assert.ok((report.reason ?? '').length > 0);
      } else {
        assert.deepStrictEqual(session.log.slice(0, report.kept), full.log.slice(0, report.kept));
      }
    }),
    RUNS,
  );
});

// Feature: codemirror-spike, Property 10: resume equals a fresh run
test('Property 10: resuming T into T2 gives the same log as running T2 from the start', () => {
  fc.assert(
    fc.property(editPairArb, ([before, after]) => {
      const full = openParsed(before);
      const parsedAfter = parseProgram(after);
      fc.pre(full !== null && parsedAfter.ok);
      if (full === null || !parsedAfter.ok) return;
      const { session } = resumeOk(full, after);
      assert.deepStrictEqual(session.log, runLog(parsedAfter.value));
    }),
    { numRuns: 300 },
  );
});

// Feature: codemirror-spike, Property 11: parse failures never change the session
test('Property 11: resume and reset with unparsable source return errors only', () => {
  fc.assert(
    fc.property(editPairArb, ([before, after]) => {
      const full = openParsed(before);
      fc.pre(full !== null && !parseProgram(after).ok);
      if (full === null) return;
      const snapshot = JSON.stringify(full);
      const resumed = ctrl.resume(full, after);
      const reset = ctrl.reset(full, after);
      assert.equal(resumed.ok, false);
      assert.equal(reset.ok, false);
      if (!resumed.ok) assert.ok(resumed.error.line >= 1);
      assert.equal(JSON.stringify(full), snapshot);
    }),
    RUNS,
  );
});

test('#include and #pragma lines are skipped when running, line numbers stay', () => {
  const ctrl = createController();
  const source = '#include <stdio.h>\n#pragma once\nint main() {\n  int x = ;\n  return 0;\n}\n';
  const broken = ctrl.createSession(source);
  assert.equal(broken.ok, false);
  if (!broken.ok) assert.equal(broken.error.line, 4);
  const fixed = ctrl.createSession(source.replace('int x = ;', 'int x = 1;'));
  assert.ok(fixed.ok);
  if (fixed.ok) assert.equal(fixed.value.source.startsWith('#include'), true);
});

test('block comments are skipped when running, line numbers stay', () => {
  const ctrl = createController();
  const source =
    '/* game.c: main loop.\n * Notes: v1.2 */\nint main() { /* start */\n  int x = 1; // ok: fine.\n  return x;\n}\n';
  const created = ctrl.createSession(source);
  assert.ok(created.ok);
  const broken = ctrl.createSession(`${source}/* tail\nint y = ;\n*/\nint f( {\n`);
  assert.equal(broken.ok, false);
  if (!broken.ok) assert.equal(broken.error.line, 10);
});

test('blank lines and block comments above #include keep later line numbers', () => {
  const ctrl = createController();
  const source = '/* a\n * b\n */\n\n#include <stdio.h>\n\nint main() {\n  int x = ;\n  return 0;\n}\n';
  const broken = ctrl.createSession(source);
  assert.equal(broken.ok, false);
  if (!broken.ok) assert.equal(broken.error.line, 8);
});
