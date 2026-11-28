import assert from 'node:assert/strict';
import { test } from 'node:test';
import { floorHeight, manorLayout, roomExit, walkable } from './manor-layout.ts';

test('function rooms connect through their own door', () => {
  const manor = manorLayout(['helper', 'main']);
  assert.deepEqual(manor.rooms.map(room => room.name), ['main', 'helper']);
  assert.equal(walkable(manor, new Set(), 0, -2), false);
  assert.equal(walkable(manor, new Set(['main']), 0, -2), true);
  assert.equal(walkable(manor, new Set(['helper']), 0, -2), false);
  assert.equal(walkable(manor, new Set(['main']), 2, -2), false);
  assert.equal(walkable(manor, new Set(), 0, -7.5), false);
});

test('the route from behind a desk crosses its doorway without hitting furniture', () => {
  const manor = manorLayout(['main']);
  let from = { x: 0, z: -8.8 };
  const open = new Set(['main']);
  for (const to of roomExit(manor, from)) {
    for (let i = 1; i <= 20; i++) {
      const t = i / 20;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      assert.ok(walkable(manor, open, x, z), `route blocked at ${x}, ${z}`);
    }
    from = to;
  }
});

test('only the stair opening crosses between garden and graveyard', () => {
  const manor = manorLayout(['main', 'helper']);
  const { east } = manor;
  for (let z = 1.5; z <= 12; z += 0.1) {
    assert.equal(walkable(manor, new Set(), east, z), true);
  }
  assert.equal(walkable(manor, new Set(), east + 2, 8), false);
  assert.equal(floorHeight(manor, east, 6), 0);
  assert.equal(floorHeight(manor, east, 8), -0.8);
  assert.equal(floorHeight(manor, east, 12), -1.6);
});
test('rooms with a plan take their own width and sit side by side without overlapping', () => {
  const sizes = new Map([
    ['main', { depth: 12, half: 5.2 }],
    ['helper', { depth: 7.8, half: 2.8 }],
  ]);
  const manor = manorLayout(['main', 'helper', 'other'], sizes);
  const [main, helper, other] = manor.rooms;
  assert.equal(main.x, 0);
  assert.equal(main.half, 5.2);
  assert.equal(helper.half, 2.8);
  assert.equal(other.half, 3.8);
  assert.equal(main.furnished, false);
  assert.equal(other.furnished, true);
  assert.ok(Math.abs(helper.bounds.left - main.bounds.right - 0.4) < 1e-9);
  assert.ok(Math.abs(other.bounds.left - helper.bounds.right - 0.4) < 1e-9);
  assert.equal(main.bounds.back, -2 - 12);
  assert.ok(Math.abs(manor.east - (other.bounds.right + 2.2)) < 1e-9);
});
test('a room with a plan has no hidden furniture in the way', () => {
  const manor = manorLayout(['main'], new Map([['main', { depth: 7.8, half: 3.8 }]]));
  assert.equal(walkable(manor, new Set(['main']), 0, -7.5), true);
  assert.deepEqual(roomExit(manor, { x: 0.5, z: -8.8 }), [{ x: 0, z: -8.8 }, { x: 0, z: 0 }]);
});
