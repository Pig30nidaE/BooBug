import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  callStationAt, callTransit, contains, manorLayout, returnTransit, roomToWorld,
} from './manor-layout.ts';
import type { Layout, Point, Room } from './manor-layout.ts';
import { buildRoomPlan, ROOM_DOOR } from './room-plan.ts';

const MAIN = [
  'int main() {',
  '  int x = 1;',
  '  int y = square(x);',
  '  x = x + y;',
  '  return x;',
  '}',
];
const SQUARE = ['int square(int n) {', '  int r = n * n;', '  return r;', '}'];

function manor(): { layout: Layout; main: Room; square: Room } {
  const plans = new Map([
    ['main', buildRoomPlan({ room: 'main', fn: 'main', startLine: 1, endLine: 6, lines: MAIN })],
    ['square', buildRoomPlan({ room: 'square', fn: 'square', startLine: 8, endLine: 11, lines: SQUARE })],
  ]);
  const layout = manorLayout(['main', 'square'], undefined, plans);
  const main = layout.rooms.find(r => r.name === 'main');
  const square = layout.rooms.find(r => r.name === 'square');
  assert.ok(main?.plan && square?.plan);
  return { layout, main, square };
}

// Inside the room, or on its door line (the doorway at the hallway edge).
function inRoom(room: Room, p: Point): boolean {
  return contains(room.bounds, p.x, p.z, -0.01);
}

function inHallway(layout: Layout, p: Point): boolean {
  return layout.wings.some(w => contains(w.bounds, p.x, p.z, 0.01)) ||
    layout.spines.some(s => contains(s, p.x, p.z, 0.01));
}

test('callStationAt finds the call station on a line and nothing on other lines', () => {
  const { main } = manor();
  assert.equal(callStationAt(main.plan!, 3)?.callTarget, 'square');
  assert.equal(callStationAt(main.plan!, 2), undefined);
});

test('a call walks to the call door in the caller and arrives at the callee entrance', () => {
  const { layout, main, square } = manor();
  const from = roomToWorld(layout, main, main.plan!.stations[0].stand);
  const target = square.plan!.stations[0].stand;
  const transit = callTransit(layout, from, main, 3, square, target);
  assert.ok(transit !== null);
  assert.ok(transit.approach.every(p => inRoom(main, p) && !inHallway(layout, p)));
  assert.ok(transit.arrive.every(p => inRoom(square, p) && !inHallway(layout, p)));
  assert.deepEqual(transit.arrive[0], roomToWorld(layout, square, ROOM_DOOR));
  assert.deepEqual(transit.approach.at(-1), roomToWorld(layout, main, callStationAt(main.plan!, 3)!.stand));
  assert.deepEqual(transit.arrive.at(-1), roomToWorld(layout, square, target));
});

test('a return walks out of the callee and appears at the caller call door', () => {
  const { layout, main, square } = manor();
  const from = roomToWorld(layout, square, square.plan!.stations[0].stand);
  const next = main.plan!.stations.find(s => s.line === 4)!.stand;
  const transit = returnTransit(layout, from, square, 10, main, 3, next);
  assert.ok(transit !== null);
  assert.ok(transit.approach.every(p => inRoom(square, p) && !inHallway(layout, p)));
  assert.ok(transit.arrive.every(p => inRoom(main, p) && !inHallway(layout, p)));
  assert.deepEqual(transit.arrive[0], roomToWorld(layout, main, callStationAt(main.plan!, 3)!.stand));
});

test('without a call station on the line there is no transit (the guide teleports)', () => {
  const { layout, main, square } = manor();
  const from = roomToWorld(layout, main, main.plan!.stations[0].stand);
  assert.equal(callTransit(layout, from, main, 2, square, ROOM_DOOR), null);
  assert.equal(returnTransit(layout, from, square, 10, main, 4, ROOM_DOOR), null);
});

test('the same step gives the same transit', () => {
  const { layout, main, square } = manor();
  const from = roomToWorld(layout, main, main.plan!.stations[0].stand);
  const target = square.plan!.stations[0].stand;
  assert.deepEqual(callTransit(layout, from, main, 3, square, target),
    callTransit(layout, from, main, 3, square, target));
});
const FACT = [
  'int fact(int n) {',
  '  if (n < 2) return 1;',
  '  int r = fact(n - 1);',
  '  return n * r;',
  '}',
];
test('a recursive call and return go through the call station of the same room', () => {
  const plans = new Map([
    ['fact', buildRoomPlan({ room: 'fact', fn: 'fact', startLine: 1, endLine: 5, lines: FACT })],
  ]);
  const layout = manorLayout(['fact'], undefined, plans);
  const fact = layout.rooms[0];
  assert.ok(fact.plan);
  const call = callStationAt(fact.plan, 3);
  assert.ok(call);
  const from = roomToWorld(layout, fact, fact.plan.stations[0].stand);
  const into = callTransit(layout, from, fact, 3, fact, fact.plan.stations[0].stand);
  assert.ok(into !== null);
  assert.deepEqual(into.approach.at(-1), roomToWorld(layout, fact, call.stand));
  assert.deepEqual(into.arrive[0], roomToWorld(layout, fact, ROOM_DOOR));
  const back = returnTransit(layout, from, fact, 2, fact, 3, call.stand);
  assert.ok(back !== null);
  assert.deepEqual(back.arrive[0], roomToWorld(layout, fact, call.stand));
  assert.ok([...into.approach, ...into.arrive, ...back.approach, ...back.arrive]
    .every(p => inRoom(fact, p) && !inHallway(layout, p)));
});
