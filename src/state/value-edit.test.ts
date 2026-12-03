import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Frame, ObservedValue, Snapshot } from '../interp/types.ts';
import {
  buildSetValue,
  childPath,
  childRows,
  consoleLinesForValue,
  type EditContext,
  type SetValueCommand,
  editCheck,
  editTargetOf,
  keepInspectedFrame,
  nullSafe,
  parseSetValue,
  READ_ONLY_TITLE,
  scanExpression,
  VALUE_TEXT_ERROR,
  variableRows,
} from './value-edit.ts';

const scalar = (text: string): ObservedValue => ({ kind: 'scalar', type: 'int', text });

const point: ObservedValue = {
  kind: 'aggregate',
  type: 'struct point',
  text: '{...}',
  children: { x: scalar('1'), y: scalar('2') },
};
const arr: ObservedValue = {
  kind: 'aggregate',
  type: 'int[20]',
  text: '{...}',
  children: { '[0]': scalar('7'), '[1]': point },
  truncated: true,
};
const odd: ObservedValue = {
  kind: 'aggregate',
  type: 'struct s',
  text: '{...}',
  children: { '(anonymous)': scalar('3') },
};

function frame(fn: string, id?: string, extra: Partial<Frame> = {}): Frame {
  return { id, fn, vars: {}, cont: [], pending: null, ...extra };
}

function snapshot(frames: Frame[]): Snapshot {
  return {
    step: 0, status: 'running', frames, heap: [], nextBlockId: 1, returnValue: null, error: null,
  };
}

const native = frame('main', 'f0', {
  vars: { n: 4, extra: 9 },
  values: {
    p: { kind: 'pointer', type: 'int *', text: '0x1000' },
    n: scalar('4'),
    arr,
    odd,
    gone: { kind: 'unavailable', type: 'int', text: '<unavailable>' },
  },
});

test('variableRows lists values names first, then vars-only names, vars numbers first', () => {
  const rows = variableRows(native);
  assert.deepEqual(rows.map((r) => r.name), ['p', 'n', 'arr', 'odd', 'gone', 'extra']);
  assert.deepEqual(
    rows.map((r) => r.text),
    ['0x1000', '4', '{...}', '{...}', '<unavailable>', '9'],
  );
  assert.equal(rows[2].value, arr);
  assert.equal(rows[5].value, undefined);
});

test('childRows labels fields and elements and reports truncation', () => {
  const { rows, more } = childRows(arr);
  assert.deepEqual(rows.map((r) => [r.label, r.text]), [['[0]', '7'], ['[1]', '{...}']]);
  assert.equal(more, true);
  assert.equal(childRows(point).more, false);
  assert.deepEqual(childRows(scalar('1')), { rows: [], more: false });
  assert.equal(childPath('arr', '[1]'), 'arr[1]');
  assert.equal(childPath('arr[1]', 'y'), 'arr[1].y');
});

test('editTargetOf follows paths and fills kind, leaf and labelOk', () => {
  const snap = snapshot([native, frame('f', 'f1', { vars: { k: 2 } })]);
  assert.deepEqual(editTargetOf(snap, 0, 'arr[1].y'), {
    frame: 0, frames: 2, fn: 'main', path: 'arr[1].y', kind: 'scalar', leaf: true, labelOk: true,
  });
  assert.equal(editTargetOf(snap, 0, 'p')?.kind, 'pointer');
  assert.equal(editTargetOf(snap, 0, 'p')?.leaf, true);
  const container = editTargetOf(snap, 0, 'arr');
  assert.equal(container?.leaf, false);
  assert.equal(container?.labelOk, true);
  assert.equal(editTargetOf(snap, 0, 'odd.(anonymous)')?.labelOk, false);
  assert.equal(editTargetOf(snap, 0, 'gone')?.kind, 'unavailable');
  assert.equal(editTargetOf(snap, 0, 'gone')?.leaf, false);
  // Interpreter-style frame without values: the vars number is a scalar.
  assert.deepEqual(editTargetOf(snap, 1, 'k'), {
    frame: 1, frames: 2, fn: 'f', path: 'k', kind: 'scalar', leaf: true, labelOk: true,
  });
  assert.equal(editTargetOf(snap, 2, 'k'), null);
  assert.equal(editTargetOf(snap, 0, 'missing'), null);
  assert.equal(editTargetOf(snap, 0, 'arr[5]'), null);
  assert.equal(editTargetOf(snap, 0, 'n.x'), null);
  assert.equal(editTargetOf(snap, 0, 'pp'), null);
});

test('keepInspectedFrame keeps the frame only when the stack up to it is unchanged', () => {
  const before = [frame('main', 'a'), frame('f', 'b'), frame('f', 'c')];
  const topChanged = [frame('main', 'a'), frame('f', 'b'), frame('f', 'x')];
  const middleChanged = [frame('main', 'a'), frame('f', 'x'), frame('f', 'c')];
  assert.equal(keepInspectedFrame(before, topChanged, 1), 1);
  assert.equal(keepInspectedFrame(before, middleChanged, 1), null);
  assert.equal(keepInspectedFrame(before, before.slice(0, 2), 1), null);
  assert.equal(keepInspectedFrame(before, before, null), null);
  assert.equal(keepInspectedFrame([frame('main')], [frame('main')], 0), null);
});

const openTail: EditContext = {
  live: 'open', selected: 3, tail: 3, tailStatus: 'running', busy: false,
};

test('editCheck reports the first failed condition in the design order', () => {
  const snap = snapshot([native]);
  const leaf = editTargetOf(snap, 0, 'arr[0]');
  const gone = editTargetOf(snap, 0, 'gone');
  const container = editTargetOf(snap, 0, 'arr');
  const odd = editTargetOf(snap, 0, 'odd.(anonymous)');
  assert.ok(leaf && gone && container && odd);
  assert.deepEqual(editCheck(openTail, leaf), { editable: true });
  const reason = (c: EditContext, t = leaf) => {
    const r = editCheck(c, t);
    return r.editable ? null : r.reason;
  };
  assert.equal(reason({ ...openTail, live: 'none', busy: true }), 'no-live');
  assert.equal(reason({ ...openTail, live: 'ended', selected: 0 }), 'finished');
  assert.equal(reason({ ...openTail, tailStatus: 'terminated', selected: 0 }), 'finished');
  assert.equal(reason({ ...openTail, selected: 0, busy: true }), 'past-step');
  assert.equal(reason({ ...openTail, busy: true }, gone), 'busy');
  assert.equal(reason(openTail, gone), 'unavailable');
  assert.equal(reason(openTail, container), 'container');
  assert.equal(reason(openTail, odd), 'bad-label');
  assert.equal(READ_ONLY_TITLE.busy, 'Waiting for LLDB…');
});

test('scanExpression rejects assignments, ++/--, calls and separators outside literals', () => {
  for (const ok of ['n + 1', '&other', 'NULL', '(int*)0x1000', 'a == b', 'a <= b', 'a != b',
    'sizeof(int)', 'x >> 2', '"a=b,c;"', "'='", 'p->x', 'a && !b', 'c']) {
    assert.equal(scanExpression(ok).ok, true, ok);
  }
  for (const bad of ['x = 1', 'x += 1', 'x <<= 1', 'x >>= 1', 'x |= 1', 'x++', '--x', 'f(x)',
    'free (p)', 'a; b', '0, y', '{1}', '}', '', ' ', 'a\nb', '"open', 'x'.repeat(201)]) {
    assert.equal(scanExpression(bad).ok, false, JSON.stringify(bad));
  }
});

test('nullSafe rewrites only lone NULL tokens outside literals', () => {
  assert.equal(nullSafe('NULL'), '((void*)0)');
  assert.equal(nullSafe('p == NULL ? NULLX : "NULL"'), 'p == ((void*)0) ? NULLX : "NULL"');
});

test('buildSetValue takes the target fields and passes the bridge check', () => {
  const target = editTargetOf(snapshot([native]), 0, 'p');
  assert.ok(target);
  const built = buildSetValue(target, '  NULL ');
  assert.deepEqual(built, {
    ok: true,
    command: { kind: 'setValue', frame: 0, frames: 1, fn: 'main', path: 'p', value: '((void*)0)' },
  });
  assert.ok(built.ok);
  assert.deepEqual(parseSetValue(JSON.parse(JSON.stringify(built.command))), built.command);
  for (const text of ['', 'a\r', 'x = 1', 'x'.repeat(201)]) {
    assert.deepEqual(buildSetValue(target, text), { ok: false, message: VALUE_TEXT_ERROR });
  }
  const base = built.command;
  for (const bad of [
    null, [], { ...base, kind: 'expr' }, { ...base, frame: -1 }, { ...base, frame: 1 },
    { ...base, frames: 65, frame: 0 }, { ...base, fn: '' }, { ...base, path: 'odd.(anonymous)' },
    { ...base, value: 'free(p)' }, { ...base, value: 7 },
  ]) {
    assert.equal(parseSetValue(bad), null, JSON.stringify(bad));
  }
});

test('consoleLinesForValue prints the command and the value read back', () => {
  const snap = snapshot([native, frame('f', 'f1', { vars: { k: 2 } })]);
  const cmd: SetValueCommand = {
    kind: 'setValue', frame: 0, frames: 2, fn: 'main', path: 'arr[0]', value: '9',
  };
  assert.deepEqual(consoleLinesForValue(cmd, snap), [
    'expr arr[0] = 9', 'main().arr[0] = 7',
  ]);
  assert.deepEqual(
    consoleLinesForValue({ ...cmd, frame: 1, fn: 'f', path: 'k' }, snap),
    ['expr k = 9', 'f().k = 2'],
  );
  assert.deepEqual(
    consoleLinesForValue({ ...cmd, path: 'missing' }, snap)[1],
    'main().missing = ?',
  );
});
