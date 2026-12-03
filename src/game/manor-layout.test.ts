import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
  contains, cryptLanding, explorerAreaAt, floorHeight, graveyardRoute, manorLayout, roomEntrance,
  roomRoute, roomToWorld, stationRoute, walkable, walkableInArea, workbenchRoute, workbenchStand,
} from './manor-layout.ts';
import type { Layout, Point } from './manor-layout.ts';
import { buildRoomPlan } from './room-plan.ts';

function assertRoute(layout: Layout, from: Point, path: Point[]) {
  const open = new Set(layout.rooms.map(room => room.name));
  for (const to of path) {
    const samples = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) * 10));
    for (let i = 1; i <= samples; i++) {
      const t = i / samples;
      const x = from.x + (to.x - from.x) * t;
      const z = from.z + (to.z - from.z) * t;
      assert.ok(walkable(layout, open, x, z), 'route blocked at ' + x + ', ' + z);
    }
    from = to;
  }
}

test('function rooms connect through their own door', () => {
  const manor = manorLayout(['helper', 'main']);
  assert.deepEqual(manor.rooms.map(room => room.name), ['main', 'helper']);
  assert.equal(walkable(manor, new Set(), 0, -2), false);
  assert.equal(walkable(manor, new Set(['main']), 0, -2), true);
  assert.equal(walkable(manor, new Set(['helper']), 0, -2), false);
  assert.equal(walkable(manor, new Set(['main']), 2, -2), false);
  assert.equal(walkable(manor, new Set(['main']), 0, 2), false);
  assert.equal(walkable(manor, new Set(['helper']), 0, 2), true);
  assert.equal(walkable(manor, new Set(), 0, -7.5), false);
});

test('the route from behind a desk crosses its doorway without hitting furniture', () => {
  const manor = manorLayout(['main', 'helper']);
  const from = { x: 0, z: -8.8 };
  assertRoute(manor, from, roomRoute(manor, from, manor.rooms[1]));
  const south = { x: 0, z: 8.8 };
  assertRoute(manor, south, roomRoute(manor, south, manor.rooms[0]));
});

test('40 function rooms share bounded wings and connect in both directions', () => {
  const manor = manorLayout(['main', ...Array.from({ length: 39 }, (_, i) => 'helper' + i)]);
  assert.equal(manor.wings.length, 5);
  assert.equal(new Set(manor.rooms.map(room => room.x)).size, 4);
  for (const from of manor.rooms) {
    for (const to of manor.rooms) assertRoute(manor, from, roomRoute(manor, from, to));
    const path = graveyardRoute(manor, from);
    assertRoute(manor, from, path);
    const graveyard = path[path.length - 1];
    assertRoute(manor, graveyard, roomRoute(manor, graveyard, from));
  }
});

test('execution routes can be redirected mid-walk to any function', () => {
  const manor = manorLayout(['main', ...Array.from({ length: 17 }, (_, i) => 'helper' + i)]);
  const origin = workbenchStand(manor.rooms[0]);
  for (const target of manor.rooms.slice(1)) {
    const route = workbenchRoute(manor, origin, target);
    assertRoute(manor, origin, route);
    assert.deepEqual(route.at(-1), workbenchStand(target));
    let from = origin;
    for (const point of route) {
      const mid = { x: (from.x + point.x) / 2, z: (from.z + point.z) / 2 };
      for (const next of manor.rooms) assertRoute(manor, mid, workbenchRoute(manor, mid, next));
      from = point;
    }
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


test('10, 50 and 100 rooms retain walkable cross-wing routes and stable slots after edits', () => {
  for (const count of [10, 50, 100]) {
    const names = ['main', ...Array.from({ length: count - 1 }, (_, index) => 'helper_' + index)];
    const original = manorLayout(names);
    const edited = manorLayout(['new_function', ...names.slice().reverse()], original);
    for (const room of original.rooms) {
      const same = edited.rooms.find(item => item.name === room.name);
      assert.deepEqual([same?.x, same?.z, same?.slot], [room.x, room.z, room.slot]);
    }
    for (const index of [0, Math.floor(count / 2), count - 1]) {
      const from = workbenchStand(edited.rooms[index]);
      const to = edited.rooms.at(-1)!;
      assertRoute(edited, from, workbenchRoute(edited, from, to));
    }
  }
});

test('flow rooms size dynamically and stay walkable on both north and south sides', () => {
  const mainPlan = buildRoomPlan({
    room: 'main',
    fn: 'main',
    startLine: 1,
    endLine: 12,
    lines: [
      'int main() {',
      '  int x = 1;',
      '  if (x > 0) {',
      '    x = x + 1;',
      '  } else {',
      '    x = x - 1;',
      '  }',
      '  return x;',
      '}',
    ],
  });
  const helperPlan = buildRoomPlan({
    room: 'helper',
    fn: 'helper',
    startLine: 1,
    endLine: 10,
    lines: [
      'int helper(int n) {',
      '  int s = 0;',
      '  while (n > 0) {',
      '    s = s + n;',
      '    n = n - 1;',
      '  }',
      '  return s;',
      '}',
    ],
  });
  const plans = new Map([['main', mainPlan], ['helper', helperPlan]]);
  const manor = manorLayout(['main', 'helper'], undefined, plans);
  const mainRoom = manor.rooms.find(r => r.name === 'main')!;
  const helperRoom = manor.rooms.find(r => r.name === 'helper')!;
  assert.equal(mainRoom.side, -1);
  assert.equal(helperRoom.side, 1);
  assert.ok(mainRoom.plan);
  assert.ok(helperRoom.plan);

  // Route from first station in main to last station in helper and back.
  const start = workbenchStand(mainRoom);
  const helperLast = helperPlan.stations.at(-1)!.stand;
  const toHelper = stationRoute(manor, start, helperRoom, helperLast);
  assertRoute(manor, start, toHelper);
  const atHelper = roomToWorld(manor, helperRoom, helperLast);
  const backToMain = stationRoute(manor, atHelper, mainRoom, mainPlan.stations.at(-1)!.stand);
  assertRoute(manor, atHelper, backToMain);
});

function areaManor(): Layout {
  const plans = new Map([
    ['main', buildRoomPlan({ room: 'main', fn: 'main', startLine: 1, endLine: 4,
      lines: ['int main() {', '  int x = helper(1);', '  return x;', '}'] })],
    ['helper', buildRoomPlan({ room: 'helper', fn: 'helper', startLine: 6, endLine: 9,
      lines: ['int helper(int n) {', '  int s = n + 1;', '  return s;', '}'] })],
  ]);
  // Planless rooms too, so both kinds of room and several wings are covered.
  const names = ['main', 'helper', ...Array.from({ length: 12 }, (_, i) => 'extra_' + i)];
  return manorLayout(names, undefined, plans);
}

test('while corridors are hidden the explorer can only stand inside its own room', () => {
  const layout = areaManor();
  const open = new Set(layout.rooms.map(room => room.name));
  let inside = 0;
  fc.assert(fc.property(
    fc.nat(layout.rooms.length - 1),
    fc.integer({ min: -20, max: 120 }),
    fc.integer({ min: -20, max: 120 }),
    (index, pu, pv) => {
      const u = pu / 100, v = pv / 100;
      // Points around the chosen room, its doorway and the hall in front of it.
      const room = layout.rooms[index];
      const { left, right, back, front } = room.bounds;
      const x = left + (right - left) * u;
      const z = back + (front - back) * v;
      if (walkableInArea(layout, { kind: 'room', room: room.name }, x, z)) inside++;
      if (!walkableInArea(layout, { kind: 'room', room: room.name }, x, z)) return;
      assert.ok(contains(room.bounds, x, z), 'outside ' + room.name + ' at ' + x + ', ' + z);
      assert.ok(walkable(layout, open, x, z));
      assert.ok(!layout.wings.some(wing => contains(wing.bounds, x, z)));
    },
  ), { numRuns: 500 });
  assert.ok(inside > 100, 'too few samples inside rooms: ' + inside);
});

test('the garden area never reaches a corridor', () => {
  const layout = areaManor();
  let outdoor = 0;
  fc.assert(fc.property(
    fc.integer({ min: Math.floor(layout.west - 4) * 10, max: Math.ceil(layout.east + 6) * 10 }),
    fc.integer({ min: -300, max: 240 }),
    (px, pz) => {
      const x = px / 10, z = pz / 10;
      if (!walkableInArea(layout, { kind: 'outdoor' }, x, z)) return;
      outdoor++;
      assert.ok(!layout.wings.some(wing => contains(wing.bounds, x, z)));
      assert.ok(!layout.spines.some(spine => contains(spine, x, z)));
    },
  ), { numRuns: 2000 });
  assert.ok(outdoor > 0);
  for (let z = -1; z <= 2; z += 0.25) {
    assert.ok(!walkableInArea(layout, { kind: 'outdoor' }, layout.east, z), 'hall at z ' + z);
  }
});

test('room entrances and the crypt landing are walkable in their areas', () => {
  const layout = areaManor();
  for (const room of layout.rooms) {
    const entrance = roomEntrance(layout, room);
    assert.deepEqual(explorerAreaAt(layout, entrance), { kind: 'room', room: room.name });
    assert.ok(walkableInArea(layout, { kind: 'room', room: room.name }, entrance.x, entrance.z),
      room.name + ' entrance');
  }
  const landing = cryptLanding(layout);
  assert.deepEqual(explorerAreaAt(layout, landing), { kind: 'outdoor' });
  assert.ok(walkableInArea(layout, { kind: 'outdoor' }, landing.x, landing.z));
  assert.equal(explorerAreaAt(layout, { x: layout.rooms[0].x, z: layout.wings[0].z }), null);
});
