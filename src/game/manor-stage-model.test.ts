import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heapAppearance, ManorStageTargets, ManorValueSlots, observedCells } from './manor-stage-model.ts';
import type { HeapBlock, ObservedValue } from '../interp/types.ts';
import type { ExecutionChange } from '../state/manor-execution.ts';

test('value slots survive reordered changes, rewinds and separate calls', () => {
  const slots = new ManorValueSlots();
  assert.deepEqual(slots.select('call-1', ['a', 'b'], 4).slots,
    [{ name: 'a', slot: 0 }, { name: 'b', slot: 1 }]);
  assert.deepEqual(slots.select('call-1', ['b', 'a', 'c'], 4).slots,
    [{ name: 'b', slot: 1 }, { name: 'a', slot: 0 }, { name: 'c', slot: 2 }]);
  assert.deepEqual(slots.select('call-1', ['a'], 4).slots, [{ name: 'a', slot: 0 }]);
  assert.deepEqual(slots.select('call-2', ['b'], 4).slots, [{ name: 'b', slot: 0 }]);
  assert.equal(slots.select('call-1', ['a', 'b', 'c', 'd', 'e'], 4).hidden, 1);
  slots.clear();
  assert.deepEqual(slots.select('call-1', ['e'], 4).slots, [{ name: 'e', slot: 0 }]);
});

test('inspection targets include changed offscreen locals and aggregate children', () => {
  const targets = new ManorStageTargets();
  const scalar: ObservedValue = { kind: 'scalar', type: 'int', text: '7' };
  const values: Record<string, ObservedValue> = {
    a: scalar, b: scalar, c: scalar, d: scalar, e: scalar,
    items: { kind: 'aggregate', type: 'int[2]', text: '', children: { '[1]': scalar } },
  };
  const change = (name: string): ExecutionChange => ({
    id: name, kind: 'value', room: 'main', frameId: 'frame', name, after: '7',
  });
  targets.select('frame', 2, values, [], []);
  const selected = targets.select('frame', 2, values, [], [change('e'), change('items[1]')]);
  assert.deepEqual(selected.values.map(item => item.selection), [
    { frameIndex: 2, name: 'a' }, { frameIndex: 2, name: 'b' },
    { frameIndex: 2, name: 'e' }, { frameIndex: 2, name: 'items' },
  ]);
  assert.equal(selected.hiddenValues, 2);
  const allChanged = targets.select('frame', 2, values, [],
    ['a', 'b', 'c', 'd', 'e', 'items[1]'].map(change));
  assert.deepEqual(allChanged.values.map(item => item.selection.name), ['a', 'b', 'c', 'd']);
  assert.equal(allChanged.hiddenValues, 2);
});

test('changed and freed heap blocks take precedence over linked blocks for inspection', () => {
  const targets = new ManorStageTargets();
  const blocks: HeapBlock[] = [1, 2, 3, 4].map(id => ({
    id, size: 8, freed: id === 4, allocLine: 1, allocFn: 'main',
  }));
  const values: Record<string, ObservedValue> = {
    p: { kind: 'pointer', type: 'int*', text: 'p', target: { blockId: 1, offset: 0, freed: false } },
    q: { kind: 'pointer', type: 'int*', text: 'q', target: { blockId: 2, offset: 0, freed: false } },
  };
  const changes: ExecutionChange[] = [
    { id: 'write', kind: 'memory', room: 'main', frameId: '', name: 'Block #3', blockId: 3, after: '01' },
    { id: 'free', kind: 'release', room: 'main', frameId: '', name: 'Block #4', blockId: 4, after: 'Freed' },
  ];
  const initial = targets.select('frame', 0, values, blocks, []);
  assert.deepEqual(initial.blocks.map(item => item.selection.blockId), [1, 2]);
  const selected = targets.select('frame', -1, values, blocks, changes);
  assert.deepEqual(selected.blocks.map(item => item.selection), [
    { frameIndex: -1, blockId: 3 }, { frameIndex: -1, blockId: 4 },
  ]);
  assert.equal(selected.hiddenBlocks, 2);
});

test('inspection targets retain slots across reordering, rewind and recursive calls', () => {
  const targets = new ManorStageTargets();
  const value: ObservedValue = { kind: 'scalar', type: 'int', text: '1' };
  const initial = targets.select('outer', 0, { a: value, b: value }, [], []);
  const reordered = targets.select('outer', 0, { b: value, a: value }, [], []);
  assert.deepEqual(reordered.values, [initial.values[1], initial.values[0]]);
  targets.select('inner', 1, { b: value, a: value }, [], []);
  targets.select('outer', 0, { a: value }, [], []);
  const rewound = targets.select('outer', 0, { a: value, b: value }, [], []);
  assert.deepEqual(rewound.values, initial.values);
  const inner = targets.select('inner', 1, { a: value, b: value }, [], []);
  assert.deepEqual(inner.values.map(({ slot, selection }) => ({ slot, selection })), [
    { slot: 1, selection: { frameIndex: 1, name: 'a' } },
    { slot: 0, selection: { frameIndex: 1, name: 'b' } },
  ]);
});

test('aggregate cells contain only observations and keep partial status', () => {
  const scalar: ObservedValue = { kind: 'scalar', type: 'int', text: '7' };
  assert.deepEqual(observedCells({ kind: 'aggregate', type: 'int[3]', text: '',
    children: { '[1]': scalar }, truncated: true }, 4), {
    cells: [{ name: '[1]', text: '7' }], partial: true, unobserved: false,
  });
  assert.deepEqual(observedCells({ kind: 'aggregate', type: 'int[3]', text: '' }, 4),
    { cells: [], partial: false, unobserved: true });
  assert.equal(observedCells({ kind: 'aggregate', type: 'int[3]', text: '',
    children: { '[0]': scalar, '[1]': scalar, '[2]': scalar } }, 2).partial, true);
});

test('unknown pointers do not invent a destination; only termination proves a leak', () => {
  assert.equal(observedCells({
    kind: 'unavailable', type: 'int*', text: 'unavailable'
  }, 4).unobserved, true);
  const block: HeapBlock = { id: 1, size: 8, freed: false, allocLine: 3, allocFn: 'main' };
  assert.equal(heapAppearance(block, 'running'), 'live');
  assert.equal(heapAppearance(block, 'error'), 'live');
  assert.equal(heapAppearance(block, 'terminated'), 'leaked');
  assert.equal(heapAppearance({ ...block, freed: true }, 'terminated'), 'freed');
});
