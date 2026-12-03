import assert from 'node:assert/strict';
import { test } from 'node:test';
import { heapAppearance, ManorValueSlots, observedCells } from './manor-stage-model.ts';
import type { HeapBlock, ObservedValue } from '../interp/types.ts';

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
