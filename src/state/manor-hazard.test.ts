import assert from 'node:assert/strict';
import { test } from 'node:test';
import { FALL_SECONDS, manorHazard, pitDescent, pitElapsedAtDepth, PIT_DEPTH } from './manor-hazard.ts';
import { projectRoomPurposes, roomPurposes } from './manor-rooms.ts';

test('only a proven null access is labelled NULL', () => {
  const classify = (message: string) => manorHazard({ line: 3, message });
  assert.equal(classify('EXC_BAD_ACCESS (code=1, address=0x0)')?.kind, 'null');
  assert.equal(classify('Access violation reading address=0x00000000')?.kind, 'null');
  assert.equal(classify('null pointer dereference')?.kind, 'null');
  assert.equal(classify('EXC_BAD_ACCESS (code=1, address=0x10)')?.kind, 'invalid-access');
  assert.equal(classify('SIGSEGV')?.kind, 'invalid-access');
  assert.equal(classify('Division by zero')?.pit, false);
  assert.equal(classify('Step limit reached (1000 steps)')?.pit, false);
  assert.equal(classify('Variable address=0 is unknown')?.pit, false);
  assert.equal(manorHazard({ line: 1, message: 'released', hazard: 'double-free' })?.kind, 'double-free');
  assert.equal(manorHazard(null), null);
});

test('the pit fall is continuous, bounded and disabled for reduced motion', () => {
  let last = 0;
  for (let t = 0; t <= FALL_SECONDS + 1; t += 0.01) {
    const depth = pitDescent(t, false);
    assert.ok(depth <= last);
    assert.ok(depth >= -PIT_DEPTH);
    assert.ok(last - depth < 0.06);
    assert.equal(pitDescent(t, true), 0);
    last = depth;
  }
  assert.equal(pitDescent(FALL_SECONDS, false), -PIT_DEPTH);
  for (const depth of [-0.1, -0.7, -2, -PIT_DEPTH]) {
    assert.ok(Math.abs(pitDescent(pitElapsedAtDepth(depth), false) - depth) < 0.000001);
  }
});

test('room landmarks follow source features and ignore strings and comments', () => {
  const source = [
    'int main() { return 0; }',
    'int heap() { int p = malloc(8); free(p); return 0; }',
    'int decide() { if (1) { return 1; } return 0; }',
    'int print() { printf("free(p)"); return 0; }',
    'int plain() { /* malloc(8); */ // if (1)', '  return 1; }',
  ].join('\n');
  assert.deepEqual([...roomPurposes(source)], [
    ['main', 'entry'], ['heap', 'memory'], ['decide', 'control'],
    ['print', 'output'], ['plain', 'study'],
  ]);
});

test('same-named functions in different files keep their own room purpose', () => {
  const purposes = projectRoomPurposes({
    name: 'demo', isFolder: true, entryFileId: 'a', rooms: ['a.c:helper', 'b.c:helper'],
    symbols: ['a', 'b'].map(id => ({ room: id + '.c:helper', fn: 'helper',
      fileId: id, fileName: id + '.c', path: id + '.c', line: 1, endLine: 1 })),
  }, [
    { id: 'a', text: 'int helper() { int p = malloc(8); return p; }' },
    { id: 'b', text: 'int helper() { printf("hello"); return 0; }' },
  ]);
  assert.equal(purposes.get('a.c:helper'), 'memory');
  assert.equal(purposes.get('b.c:helper'), 'output');
});
