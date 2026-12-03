import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
  callStationAt, contains, HALL_HALF, manorLayout, roomDirection, roomPlacement, roomPoint,
  roomToWorld, walkableInRoom, worldToRoom,
} from './manor-layout.ts';
import type { Layout, Room } from './manor-layout.ts';
import { CHAIN_GAP, chainKey, roomChain } from './manor-room-chain.ts';
import type { ChainFrame } from './manor-room-chain.ts';
import { buildRoomPlan, ROOM_DOOR } from './room-plan.ts';

const SOURCES: Record<string, readonly string[]> = {
  main: ['int main() {', '  int a = left(1);', '  int b = right(2);', '  int c = fact(3);',
    '  return a + b + c;', '}'],
  left: ['int left(int n) {', '  int r = right(n);', '  return r;', '}'],
  right: ['int right(int n) {', '  int r = n * 2;', '  return r;', '}'],
  fact: ['int fact(int n) {', '  if (n < 2) return 1;', '  int r = fact(n - 1);',
    '  return n * r;', '}'],
};
// The call lines of each function, by callee.
const CALLS: Record<string, Record<string, number>> = {
  main: { left: 2, right: 3, fact: 4 },
  left: { right: 2 },
  fact: { fact: 3 },
};

function manor(): Layout {
  const plans = new Map(Object.entries(SOURCES).map(([fn, lines]) => [fn, buildRoomPlan({
    room: fn, fn, startLine: 1, endLine: lines.length, lines: [...lines],
  })]));
  return manorLayout(Object.keys(SOURCES), undefined, plans);
}

const BASE = manor();

// A call stack reachable from main: each frame calls one of the functions its caller calls.
const stackArb = fc.array(fc.nat(10), { maxLength: 7 }).map(choices => {
  const frames: ChainFrame[] = [{ fn: 'main' }];
  for (const choice of choices) {
    const caller = frames[frames.length - 1];
    const callees = Object.entries(CALLS[caller.fn] ?? {});
    if (callees.length === 0) break;
    const [callee, line] = callees[choice % callees.length];
    frames[frames.length - 1] = { fn: caller.fn, line };
    frames.push({ fn: callee });
  }
  return frames;
});

function overlap(a: Room, b: Room): boolean {
  return a.bounds.left < b.bounds.right && b.bounds.left < a.bounds.right &&
    a.bounds.back < b.bounds.front && b.bounds.back < a.bounds.front;
}

test('room frames turn both ways for every quarter turn', () => {
  const room = BASE.rooms[0];
  fc.assert(fc.property(
    fc.integer({ min: 0, max: 3 }), fc.integer({ min: -100, max: 100 }),
    fc.integer({ min: -100, max: 100 }),
    (turn, px, pz) => {
      const placed = roomPlacement(room, 3, -7, turn * Math.PI / 2);
      const p = { x: px / 10, z: pz / 10 };
      const back = worldToRoom(BASE, placed, roomToWorld(BASE, placed, p));
      assert.ok(Math.abs(back.x - p.x) < 1e-9 && Math.abs(back.z - p.z) < 1e-9);
    },
  ));
});

test('the edit layout keeps its old room frame', () => {
  for (const room of BASE.rooms) {
    const hall = BASE.wings[room.wing].z;
    const p = { x: 1.25, z: -3.5 };
    const old = { x: room.x - room.side * p.x, z: hall - room.side * p.z };
    assert.deepEqual(roomToWorld(BASE, room, p), old);
  }
});

test('a placed room keeps its walkable floor in its own frame', () => {
  const room = BASE.rooms.find(r => r.name === 'left')!;
  const placed = roomPlacement(room, 10, 4, Math.PI / 2);
  for (const station of room.plan!.stations) {
    const before = roomToWorld(BASE, room, station.stand);
    const after = roomToWorld(BASE, placed, station.stand);
    assert.equal(walkableInRoom(BASE, placed, after.x, after.z),
      walkableInRoom(BASE, room, before.x, before.z));
  }
});

test('the same stack gives the same rooms, and a shared front keeps its places (Q3)', () => {
  fc.assert(fc.property(stackArb, fc.nat(7), (frames, cut) => {
    const chain = roomChain(BASE, frames);
    assert.deepStrictEqual(roomChain(BASE, frames), chain);
    assert.equal(chain.key, chainKey(frames));
    const front = frames.slice(0, Math.max(1, Math.min(cut, frames.length)));
    const shorter = roomChain(BASE, front.map((f, i) => i === front.length - 1 ? { fn: f.fn } : f));
    shorter.instances.forEach((instance, i) => {
      assert.deepEqual(instance.room, chain.instances[i].room);
    });
  }));
});

test('main stays where the edit layout put it', () => {
  const chain = roomChain(BASE, []);
  assert.equal(chain.instances.length, 1);
  assert.deepEqual(chain.instances[0].room, BASE.rooms.find(r => r.name === 'main'));
  assert.deepEqual(chain.layout.rooms.map(r => r.name), ['main']);
});

test('rooms on the chain do not overlap', () => {
  fc.assert(fc.property(stackArb, frames => {
    const rooms = roomChain(BASE, frames).instances.map(instance => instance.room);
    for (let i = 0; i < rooms.length; i++) {
      for (let j = 0; j < i; j++) assert.ok(!overlap(rooms[i], rooms[j]), `${j} and ${i} overlap`);
    }
  }));
});

test('a called room opens toward its caller and reaches away from it', () => {
  fc.assert(fc.property(stackArb, frames => {
    const { instances } = roomChain(BASE, frames);
    for (let i = 1; i < instances.length; i++) {
      const caller = instances[i - 1].room;
      const room = instances[i].room;
      const door = roomToWorld(BASE, room, { x: 0, z: -HALL_HALF });
      const inward = roomDirection(room, { x: 0, z: -1 });
      // The door is outside the caller, a gap away, and the room grows away from the caller.
      assert.ok(!contains(caller.bounds, door.x, door.z));
      const back = roomPoint(room, { x: 0, z: -HALL_HALF - room.depth });
      const toCaller = { x: caller.x - door.x, z: caller.z - door.z };
      assert.ok(inward.x * toCaller.x + inward.z * toCaller.z < 0);
      assert.ok(Math.hypot(back.x - caller.x, back.z - caller.z) >
        Math.hypot(door.x - caller.x, door.z - caller.z));
      const local = worldToRoom(BASE, caller, door);
      const gap = Math.min(Math.abs(Math.abs(local.x) - caller.half),
        Math.abs(local.z + HALL_HALF + caller.depth));
      assert.ok(Math.abs(gap - CHAIN_GAP) < 1e-9, 'gap ' + gap);
    }
  }));
});

test('a call attaches beyond the wall nearest the call station', () => {
  const chain = roomChain(BASE, [{ fn: 'main', line: 2 }, { fn: 'left' }]);
  const main = chain.instances[0].room;
  const left = chain.instances[1].room;
  const call = callStationAt(main.plan!, 2)!;
  const walls = [
    Math.abs(call.stand.x + main.half), Math.abs(call.stand.x - main.half),
    Math.abs(call.stand.z + HALL_HALF + main.depth),
  ];
  const nearest = walls.indexOf(Math.min(...walls));
  const local = worldToRoom(BASE, main, roomToWorld(BASE, left, ROOM_DOOR));
  if (nearest === 0) assert.ok(local.x < -main.half);
  if (nearest === 1) assert.ok(local.x > main.half);
  if (nearest === 2) assert.ok(local.z < -HALL_HALF - main.depth);
});

test('recursion stacks a new room per call and the layout keeps the top one', () => {
  const frames: ChainFrame[] = [
    { fn: 'main', line: 4 }, { fn: 'fact', line: 3 }, { fn: 'fact', line: 3 }, { fn: 'fact' },
  ];
  const chain = roomChain(BASE, frames);
  assert.equal(chain.instances.length, 4);
  assert.equal(chain.layout.rooms.filter(r => r.name === 'fact').length, 1);
  assert.deepEqual(chain.layout.rooms.find(r => r.name === 'fact'), chain.instances[3].room);
  assert.notDeepEqual(chain.instances[2].room.bounds, chain.instances[3].room.bounds);
});

test('frames without a room add no room', () => {
  const chain = roomChain(BASE, [{ fn: 'main', line: 2 }, { fn: 'printf' }]);
  assert.deepEqual(chain.instances.map(i => i.room.name), ['main']);
  assert.equal(chain.key, 'main@2>printf');
});
