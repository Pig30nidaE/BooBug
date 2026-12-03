import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { HeapBlock } from '../interp/types.ts';
import {
  ADDRESS_ERROR,
  BYTE_TEXT_ERROR,
  buildAddressWrite,
  buildHeapWrite,
  byteRows,
  consoleLineForWrite,
  formatBytes,
  HEAP_READ_ONLY_TITLE,
  heapEditCheck,
  insideOneRange,
  memoryEditCheck,
  OUTSIDE_ERROR,
  parseByteText,
  parseWriteMemory,
} from './mem-edit.ts';
import type { EditContext } from './value-edit.ts';

const block = (over: Partial<HeapBlock> = {}): HeapBlock => ({
  id: 1,
  size: 16,
  freed: false,
  allocLine: 3,
  allocFn: 'main',
  address: '0x1000',
  bytes: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
  ...over,
});

const live: EditContext = {
  live: 'open',
  selected: 4,
  tail: 4,
  tailStatus: 'running',
  busy: false,
};

test('parseByteText accepts 0x and bare tokens of one or two hex digits', () => {
  assert.deepEqual(parseByteText(' 0x07 ff 1A\tA '), { ok: true, bytes: [7, 255, 26, 10] });
});

test('parseByteText rejects empty text, bad tokens and more than 32 bytes', () => {
  const bad = { ok: false, message: BYTE_TEXT_ERROR };
  assert.deepEqual(parseByteText('   '), bad);
  assert.deepEqual(parseByteText('0x100'), bad);
  assert.deepEqual(parseByteText('0x'), bad);
  assert.deepEqual(parseByteText('zz'), bad);
  assert.deepEqual(parseByteText(Array(33).fill('00').join(' ')), bad);
  assert.equal(parseByteText(Array(32).fill('00').join(' ')).ok, true);
});

test('formatBytes writes lowercase two-digit 0x bytes and parses back', () => {
  assert.equal(formatBytes([7, 255, 0]), '0x07 0xff 0x00');
  assert.deepEqual(parseByteText(formatBytes([7, 255, 0])), { ok: true, bytes: [7, 255, 0] });
});

test('byteRows groups eight bytes with their offset', () => {
  const rows = byteRows([0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);
  assert.deepEqual(rows, [
    { offset: 0, bytes: [0, 1, 2, 3, 4, 5, 6, 7] },
    { offset: 8, bytes: [8, 9] },
  ]);
  assert.deepEqual(byteRows([]), []);
});

test('buildHeapWrite adds the offset to the block address', () => {
  assert.deepEqual(buildHeapWrite(block(), 8, '0a 0b'), {
    ok: true,
    command: { kind: 'writeMemory', address: '0x1008', bytes: [10, 11] },
  });
});

test('buildHeapWrite rejects writes past the observed bytes', () => {
  const outside = { ok: false, message: OUTSIDE_ERROR };
  assert.deepEqual(buildHeapWrite(block(), 9, '0a 0b'), outside);
  assert.deepEqual(buildHeapWrite(block({ bytes: undefined }), 0, '00'), outside);
  assert.deepEqual(buildHeapWrite(block(), 0, 'xyz'), { ok: false, message: BYTE_TEXT_ERROR });
});

test('buildAddressWrite normalizes the address and rejects non-hex addresses', () => {
  assert.deepEqual(buildAddressWrite(' 0X16FDFF0A8 ', '07'), {
    ok: true,
    command: { kind: 'writeMemory', address: '0x16fdff0a8', bytes: [7] },
  });
  assert.deepEqual(buildAddressWrite('16fdff0a8', '07'), { ok: false, message: ADDRESS_ERROR });
  assert.deepEqual(buildAddressWrite('0xzz', '07'), { ok: false, message: ADDRESS_ERROR });
  assert.deepEqual(buildAddressWrite('0x10', ''), { ok: false, message: BYTE_TEXT_ERROR });
});

test('parseWriteMemory accepts only a hex address and 1-32 bytes of 0-255', () => {
  const good = { kind: 'writeMemory', address: '0x10', bytes: [0, 255] };
  assert.deepEqual(parseWriteMemory(JSON.parse(JSON.stringify(good))), good);
  assert.equal(parseWriteMemory({ ...good, kind: 'setValue' }), null);
  assert.equal(parseWriteMemory({ ...good, address: '16' }), null);
  assert.equal(parseWriteMemory({ ...good, bytes: [] }), null);
  assert.equal(parseWriteMemory({ ...good, bytes: [256] }), null);
  assert.equal(parseWriteMemory({ ...good, bytes: [1.5] }), null);
  assert.equal(parseWriteMemory({ ...good, bytes: Array(33).fill(0) }), null);
  assert.equal(parseWriteMemory(null), null);
});

test('insideOneRange needs the whole write inside a single range', () => {
  const ranges = [
    { address: '0x1000', size: 8 },
    { address: '0x1008', size: 8 },
  ];
  assert.equal(insideOneRange(ranges, 0x1000n, 8), true);
  assert.equal(insideOneRange(ranges, 0x1001n, 8), false); // spans two ranges
  assert.equal(insideOneRange(ranges, 0x1008n, 8), true);
  assert.equal(insideOneRange(ranges, 0x100fn, 2), false); // one byte past the end
  assert.equal(insideOneRange(ranges, 0xfffn, 1), false);
  assert.equal(insideOneRange([], 0x1000n, 1), false);
});

test('consoleLineForWrite shows the address and formatted bytes', () => {
  const line = consoleLineForWrite({ kind: 'writeMemory', address: '0x1008', bytes: [7, 255] });
  assert.equal(line, 'memory write 0x1008 0x07 0xff');
});

test('heapEditCheck runs the session checks first, then rejects freed blocks', () => {
  assert.deepEqual(heapEditCheck(live, block()), { editable: true });
  assert.deepEqual(heapEditCheck(live, block({ freed: true })), {
    editable: false,
    reason: 'freed',
  });
  assert.deepEqual(heapEditCheck({ ...live, busy: true }, block({ freed: true })), {
    editable: false,
    reason: 'busy',
  });
  assert.deepEqual(heapEditCheck({ ...live, live: 'none' }, block()), {
    editable: false,
    reason: 'no-live',
  });
  assert.equal(HEAP_READ_ONLY_TITLE.freed, 'Freed block. Bytes are read-only.');
});

test('memoryEditCheck runs only the session checks', () => {
  assert.deepEqual(memoryEditCheck(live), { editable: true });
  assert.deepEqual(memoryEditCheck({ ...live, busy: true }), { editable: false, reason: 'busy' });
  assert.deepEqual(memoryEditCheck({ ...live, live: 'none' }), {
    editable: false,
    reason: 'no-live',
  });
});
