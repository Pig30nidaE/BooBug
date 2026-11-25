import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { type LineEdit, mapBreakpoints, toggleBreakpoint } from './breakpoints.ts';
import { executedLines, functionRange, notExecutedLines, statementLines } from './executed-lines.ts';
import { formatLineValues, lineValues } from './line-values.ts';
import { createController } from './session.ts';
import { continueTo, createSessionActions } from './session-actions.ts';
import { createStore, initialWorkspace } from './store.ts';

const ctrl = createController();
const LOOP = 'int main() {\n  int i = 0;\n  while (i < 3) {\n    i = i + 1;\n  }\n  return i;\n}\n';

function session(source: string) {
  const created = ctrl.createSession(source);
  assert.ok(created.ok);
  return created.value;
}

test('executed lines: none at step 0, grow with steps, all statements at the end', () => {
  const s = ctrl.runToEnd(session(LOOP));
  assert.deepEqual([...executedLines(s, 0)], []);
  assert.deepEqual([...executedLines(s, 1)], [2]);
  assert.deepEqual([...statementLines(s.program)].sort(), [2, 3, 4, 6]);
  assert.deepEqual([...notExecutedLines(s, 2)].sort(), [4, 6]);
  assert.deepEqual([...notExecutedLines(s, s.log.length - 1)], []);
});

test('property: executed lines never shrink as the selected step grows', () => {
  const s = ctrl.runToEnd(session(EXAMPLE_SOURCE));
  fc.assert(
    fc.property(fc.nat(s.log.length - 1), fc.nat(s.log.length - 1), (a, b) => {
      const [lo, hi] = a <= b ? [a, b] : [b, a];
      const small = executedLines(s, lo);
      const big = executedLines(s, hi);
      return [...small].every((l) => big.has(l));
    }),
  );
});

test('functionRange spans a function header to the line before the next function', () => {
  const s = session(EXAMPLE_SOURCE);
  const main = s.program.functions.find((f) => f.name === 'main');
  const range = functionRange(s.program, 'main', 99);
  assert.equal(range?.from, main?.line);
  assert.equal(range?.to, 99);
  assert.equal(functionRange(s.program, 'nope', 99), null);
});

const edit = (e: Partial<LineEdit> & Pick<LineEdit, 'fromLine' | 'toLine'>): LineEdit => ({
  fromAtLineStart: false,
  toAtLineStart: false,
  addedLines: 0,
  ...e,
});

test('breakpoints follow their statement through inserts and joins, and vanish with it', () => {
  const bps = new Set([3, 5]);
  // Enter at the end of line 1: everything below moves down.
  assert.deepEqual([...mapBreakpoints(bps, [edit({ fromLine: 1, toLine: 1, addedLines: 1 })])], [4, 6]);
  // Enter at the very start of line 3: its statement moves down.
  assert.deepEqual(
    [...mapBreakpoints(bps, [edit({ fromLine: 3, toLine: 3, fromAtLineStart: true, toAtLineStart: true, addedLines: 1 })])],
    [4, 6],
  );
  // Typing inside line 3: it stays.
  assert.equal(mapBreakpoints(bps, [edit({ fromLine: 3, toLine: 3 })]), bps);
  // Deleting line 3 whole (start of 3 to start of 4): its breakpoint goes, 5 moves up.
  assert.deepEqual(
    [...mapBreakpoints(bps, [edit({ fromLine: 3, toLine: 4, fromAtLineStart: true, toAtLineStart: true })])],
    [4],
  );
  // Backspace at the start of line 5 joins it to line 4.
  assert.deepEqual([...mapBreakpoints(bps, [edit({ fromLine: 4, toLine: 5, toAtLineStart: true })])], [3, 4]);
  // A selection from the middle of line 2 to the middle of line 4 removes 3.
  assert.deepEqual([...mapBreakpoints(bps, [edit({ fromLine: 2, toLine: 4 })])], [3]);
  // Two edits in one change, given in any order.
  assert.deepEqual(
    [
      ...mapBreakpoints(bps, [
        edit({ fromLine: 4, toLine: 4, addedLines: 2 }),
        edit({ fromLine: 1, toLine: 1, addedLines: 1 }),
      ]),
    ],
    [4, 8],
  );
});

test('toggleBreakpoint adds and removes', () => {
  const on = toggleBreakpoint(new Set(), 4);
  assert.deepEqual([...on], [4]);
  assert.deepEqual([...toggleBreakpoint(on, 4)], []);
});

test('lineValues lists the frame variables a line uses, skipping comments', () => {
  const vars = { sum: 6, i: 2, unused: 1 };
  const values = lineValues('  sum = sum + i; // i is fine', vars);
  assert.equal(formatLineValues(values), 'sum = 6, i = 2');
  assert.deepEqual(lineValues('  return 0;', vars), []);
});

test('continueTo stops before each breakpoint line and ends like runToEnd', () => {
  const s = session(LOOP);
  const bps = new Set([4]);
  const stops: number[] = [];
  let cur = s;
  for (let guard = 0; guard < 20 && cur.log[cur.selected].status === 'running'; guard += 1) {
    cur = continueTo(ctrl, cur, bps);
    if (cur.log[cur.selected].status === 'running') stops.push(cur.selected);
  }
  assert.equal(stops.length, 3); // once per loop pass
  const end = ctrl.runToEnd(s);
  assert.deepEqual(cur.log[cur.selected], end.log[end.selected]);
  assert.equal(continueTo(ctrl, s, new Set()).selected, end.selected);
});

test('breakpoints survive Reset and move with line edits in the store', () => {
  const store = createStore(initialWorkspace());
  const actions = createSessionActions(store);
  actions.toggleBreakpoint(5);
  actions.reset();
  assert.deepEqual([...store.getState().breakpoints], [5]);
  actions.applyLineEdits([edit({ fromLine: 1, toLine: 1, addedLines: 2 })]);
  assert.deepEqual([...store.getState().breakpoints], [7]);
});
