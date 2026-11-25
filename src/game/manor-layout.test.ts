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
  for (const to of roomExit(from)) {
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
