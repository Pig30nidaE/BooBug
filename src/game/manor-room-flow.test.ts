import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { callStationAt, contains, manorLayout, roomToWorld } from './manor-layout.ts';
import type { Layout, Point, Room } from './manor-layout.ts';
import { planResidentMove, residentTarget } from './manor-room-flow.ts';
import type { MoveFrame, ResidentMoveInput } from './manor-room-flow.ts';
import { buildRoomPlan, ROOM_DOOR } from './room-plan.ts';

const MAIN = [
  'int main() {',
  '  int x = 1;',
  '  int y = square(x);',
  '  x = x + fact(y);',
  '  return x;',
  '}',
];
const SQUARE = ['int square(int n) {', '  int r = n * n;', '  return r;', '}'];
const FACT = [
  'int fact(int n) {',
  '  if (n < 2) return 1;',
  '  int r = fact(n - 1);',
  '  return n * r;',
  '}',
];

interface Manor {
  readonly layout: Layout;
  readonly main: Room;
  readonly square: Room;
  readonly fact: Room;
}

function manor(): Manor {
  const plans = new Map([
    ['main', buildRoomPlan({ room: 'main', fn: 'main', startLine: 1, endLine: 6, lines: MAIN })],
    ['square', buildRoomPlan({
      room: 'square', fn: 'square', startLine: 8, endLine: 11, lines: SQUARE,
    })],
    ['fact', buildRoomPlan({ room: 'fact', fn: 'fact', startLine: 13, endLine: 17, lines: FACT })],
  ]);
  const layout = manorLayout(['main', 'square', 'fact'], undefined, plans);
  const find = (name: string): Room => {
    const room = layout.rooms.find(r => r.name === name);
    assert.ok(room?.plan);
    return room;
  };
  return { layout, main: find('main'), square: find('square'), fact: find('fact') };
}

const M = manor();

// Steps of a recorded run: frames (innermost last) and the line the step is on.
const STEPS: readonly { frames: readonly MoveFrame[]; line: number }[] = [
  { frames: [{ fn: 'main', line: 2 }], line: 2 },
  { frames: [{ fn: 'main', line: 3 }], line: 3 },
  { frames: [{ fn: 'main', line: 3 }, { fn: 'square', line: 9 }], line: 9 },
  { frames: [{ fn: 'main', line: 3 }, { fn: 'square', line: 10 }], line: 10 },
  { frames: [{ fn: 'main', line: 4 }], line: 4 },
  { frames: [{ fn: 'main', line: 4 }, { fn: 'fact', line: 14 }], line: 14 },
  { frames: [{ fn: 'main', line: 4 }, { fn: 'fact', line: 15 }], line: 15 },
  {
    frames: [{ fn: 'main', line: 4 }, { fn: 'fact', line: 15 }, { fn: 'fact', line: 14 }],
    line: 14,
  },
  { frames: [{ fn: 'main', line: 4 }, { fn: 'fact', line: 16 }], line: 16 },
  { frames: [{ fn: 'main', line: 5 }], line: 5 },
];

function room(name: string): Room {
  const found = M.layout.rooms.find(r => r.name === name);
  assert.ok(found);
  return found;
}

// The move from step `a` to step `b`, with the guide standing where step `a` put it.
function input(a: number, b: number, roomFlow: boolean, animate: boolean): ResidentMoveInput {
  const last = STEPS[a];
  const next = STEPS[b];
  const fromRoom = room(last.frames.at(-1)!.fn);
  return {
    layout: M.layout, roomFlow, animate,
    from: residentTarget(M.layout, fromRoom, last.line),
    fromRoom, fromLine: last.line, lastFrames: last.frames, lastLine: last.line,
    frames: next.frames, room: room(next.frames.at(-1)!.fn), line: next.line,
  };
}

function inRoom(r: Room, p: Point): boolean {
  return contains(r.bounds, p.x, p.z, -0.01);
}

const pair = fc.tuple(fc.nat(STEPS.length - 1), fc.nat(STEPS.length - 1));

test('the same step and layout always give the same move (Q3)', () => {
  fc.assert(fc.property(pair, fc.boolean(), fc.boolean(), ([a, b], roomFlow, animate) => {
    assert.deepStrictEqual(planResidentMove(input(a, b, roomFlow, animate)),
      planResidentMove(input(a, b, roomFlow, animate)));
  }));
});

test('in room flow every point of a move stays inside the room left or the room entered', () => {
  fc.assert(fc.property(pair, ([a, b]) => {
    const step = input(a, b, true, true);
    const move = planResidentMove(step);
    if (move.kind === 'transit') {
      assert.ok(move.transit.approach.every(p => inRoom(step.fromRoom!, p)));
      assert.ok(move.transit.arrive.every(p => inRoom(step.room, p)));
    } else if (move.kind === 'walk') {
      assert.ok(move.route.every(p => inRoom(step.room, p)));
    }
  }));
});

test('in room flow the guide never walks from one room to another', () => {
  fc.assert(fc.property(pair, ([a, b]) => {
    const step = input(a, b, true, true);
    if (step.fromRoom?.name === step.room.name) return;
    assert.ok(['transit', 'jump', 'place'].includes(planResidentMove(step).kind));
  }));
});

test('manual jumps place the guide at once, with a door effect only when the room changes', () => {
  fc.assert(fc.property(pair, ([a, b]) => {
    const step = input(a, b, true, false);
    const move = planResidentMove(step);
    assert.equal(move.kind, 'place');
    if (move.kind !== 'place') return;
    assert.deepEqual(move.to, residentTarget(M.layout, step.room, step.line));
    assert.equal(move.effect, step.fromRoom?.name === step.room.name ? 'none' : 'door');
  }));
});

test('a call goes through the call station into the callee entrance', () => {
  const move = planResidentMove(input(1, 2, true, true));
  assert.equal(move.kind, 'transit');
  if (move.kind !== 'transit') return;
  const call = callStationAt(M.main.plan!, 3)!;
  assert.deepEqual(move.transit.approach.at(-1), roomToWorld(M.layout, M.main, call.stand));
  assert.deepEqual(move.transit.arrive[0], roomToWorld(M.layout, M.square, ROOM_DOOR));
});

test('a return comes out of the caller call station', () => {
  const move = planResidentMove(input(3, 4, true, true));
  assert.equal(move.kind, 'transit');
  if (move.kind !== 'transit') return;
  const call = callStationAt(M.main.plan!, 3)!;
  assert.deepEqual(move.transit.arrive[0], roomToWorld(M.layout, M.main, call.stand));
});

test('a recursive call and return use the call station of the same room', () => {
  const into = planResidentMove(input(6, 7, true, true));
  assert.equal(into.kind, 'transit');
  if (into.kind === 'transit') {
    assert.deepEqual(into.transit.arrive[0], roomToWorld(M.layout, M.fact, ROOM_DOOR));
  }
  const back = planResidentMove(input(7, 8, true, true));
  assert.equal(back.kind, 'transit');
  if (back.kind === 'transit') {
    const call = callStationAt(M.fact.plan!, 15)!;
    assert.deepEqual(back.transit.arrive[0], roomToWorld(M.layout, M.fact, call.stand));
  }
});

test('a deeper step without a call station jumps with a door effect', () => {
  // main line 2 has no call, so there is no call door to go through.
  const step = {
    ...input(0, 2, true, true), lastLine: 2,
    frames: [{ fn: 'main', line: 2 }, { fn: 'square', line: 9 }],
  };
  const move = planResidentMove(step);
  assert.equal(move.kind, 'jump');
  if (move.kind === 'jump') assert.equal(move.effect, 'door');
});

test('a room change at the same depth jumps in room flow and walks the hall in edit mode', () => {
  const from = residentTarget(M.layout, M.fact, 14);
  const step = { ...input(2, 2, true, true), fromRoom: M.fact, from };
  const flow = planResidentMove(step);
  assert.equal(flow.kind, 'jump');
  if (flow.kind === 'jump') assert.equal(flow.effect, 'door');
  const edit = planResidentMove({ ...step, roomFlow: false });
  assert.equal(edit.kind, 'walk');
  if (edit.kind === 'walk') {
    assert.ok(edit.route.some(p => !inRoom(M.fact, p) && !inRoom(M.square, p)));
  }
});

test('a new line in the same room walks inside it', () => {
  const move = planResidentMove(input(0, 1, true, true));
  assert.equal(move.kind, 'walk');
  if (move.kind === 'walk') {
    assert.ok(move.route.every(p => inRoom(M.main, p)));
    assert.deepEqual(move.route.at(-1), residentTarget(M.layout, M.main, 3));
  }
});

test('showing the same place again keeps the walk in progress', () => {
  assert.equal(planResidentMove(input(1, 1, true, true)).kind, 'stay');
});
