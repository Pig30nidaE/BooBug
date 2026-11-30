import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contains, manorLayout, walkable, workbenchStand } from './manor-layout.ts';
import { isObjectClick, takeoverPoint } from './manor-takeover.ts';

test('manual takeover keeps the guide location in a different room', () => {
  const layout = manorLayout(['main', 'reserve', 'adjust']);
  const room = layout.rooms[2];
  const guide = workbenchStand(room);
  const position = takeoverPoint(layout, new Set(), guide, null);
  assert.deepEqual(position, guide);
  assert.notDeepEqual(position, workbenchStand(layout.rooms[0]));
});

test('takeover during a fault lands on walkable floor in the viewed room', () => {
  const layout = manorLayout(['main', 'reserve']);
  const room = layout.rooms[1];
  const pit = { x: room.x, z: room.z };
  const position = takeoverPoint(layout, new Set(), pit, pit);
  assert.ok(position);
  assert.ok(contains(room.bounds, position.x, position.z));
  assert.ok(walkable(layout, new Set(), position.x, position.z));
  assert.ok(Math.abs(position.x - pit.x) > 1.1 || Math.abs(position.z - pit.z) > 1.1);
});

test('an invalid guide position does not invent a landing point', () => {
  const layout = manorLayout(['main']);
  const point = takeoverPoint(layout, new Set(), { x: 999, z: 999 }, null);
  assert.equal(point, null);
});

test('orbit motion cannot become an object click, including out-and-back motion', () => {
  assert.equal(isObjectClick(0), true);
  assert.equal(isObjectClick(4), true);
  assert.equal(isObjectClick(6), false);
  assert.equal(isObjectClick(20 + 20), false);
});
