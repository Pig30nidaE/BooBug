import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { buildRoomPlan, callOrder, routeInRoom, stationForLine } from './room-plan.ts';

function sliceRoom(room: string, fn: string, startLine: number, endLine: number) {
  const all = EXAMPLE_SOURCE.split('\n');
  return {
    room,
    fn,
    startLine,
    endLine,
    lines: all.slice(startLine - 1, endLine),
  };
}

test('fill() room plan classifies alloc, decls, while loop ring, call, free, and return', () => {
  const plan = buildRoomPlan(sliceRoom('fill', 'fill', 6, 18));
  assert.equal(plan.loops.length, 1);
  assert.equal(plan.loops[0].headerLine, 11);

  const byLine = new Map(plan.stations.map((s) => [s.line, s]));
  assert.equal(byLine.get(7)?.kind, 'alloc');
  assert.equal(byLine.get(8)?.kind, 'decl');
  assert.equal(byLine.get(9)?.kind, 'decl');
  assert.equal(byLine.get(10)?.kind, 'decl');
  assert.equal(byLine.get(11)?.kind, 'loop');
  assert.equal(byLine.get(12)?.kind, 'call');
  assert.equal(byLine.get(12)?.callTarget, 'square');
  assert.equal(byLine.get(12)?.inLoop, true);
  assert.equal(byLine.get(13)?.kind, 'assign');
  assert.equal(byLine.get(14)?.kind, 'assign');
  assert.equal(byLine.get(16)?.kind, 'free');
  assert.equal(byLine.get(17)?.kind, 'return');

  // Every station stands inside the room's own walls
  const back = -2 - plan.depth;
  for (const s of plan.stations) {
    assert.ok(Math.abs(s.stand.x) < plan.halfWidth - 0.3, `line ${s.line} stand.x out of bounds: ${s.stand.x}`);
    assert.ok(s.stand.z > back && s.stand.z < -2.3, `line ${s.line} stand.z out of bounds: ${s.stand.z}`);
  }
  assert.equal(stationForLine(plan, 12)?.callTarget, 'square');
});

test('main() room plan builds call, alloc, if/else branch fork, and return', () => {
  const plan = buildRoomPlan(sliceRoom('main', 'main', 20, 29));
  assert.equal(plan.branches.length, 1);
  assert.equal(plan.branches[0].headerLine, 23);

  const byLine = new Map(plan.stations.map((s) => [s.line, s]));
  assert.equal(byLine.get(21)?.kind, 'call');
  assert.equal(byLine.get(21)?.callTarget, 'fill');
  assert.equal(byLine.get(22)?.kind, 'alloc');
  assert.equal(byLine.get(23)?.kind, 'branch');
  assert.equal(byLine.get(24)?.branchArm, 'then');
  assert.equal(byLine.get(26)?.branchArm, 'else');
  assert.equal(byLine.get(28)?.kind, 'return');

  // then and else sit on opposite sides of the room
  assert.ok((byLine.get(24)?.prop.x ?? 0) < 0);
  assert.ok((byLine.get(26)?.prop.x ?? 0) > 0);
});

test('square() room plan lays out decl and return on distinct stations ending at the exit', () => {
  const plan = buildRoomPlan(sliceRoom('square', 'square', 1, 4));
  assert.equal(plan.stations.length, 2);
  assert.ok(plan.depth >= 7.8);
  assert.equal(plan.stations[0].kind, 'decl');
  assert.equal(plan.stations[0].varName, 'result');
  assert.equal(plan.stations[1].kind, 'return');
  assert.deepEqual(plan.exitDoor, plan.stations[1].prop, 'the exit door is where the path ends, at return');
  assert.ok(plan.stations[1].stand.z < plan.stations[0].stand.z, 'return comes after the declaration');
  assert.notEqual(plan.stations[0].stand.z, plan.stations[1].stand.z);
});

test('long functions make a deeper room along one road, with every station inside', () => {
  const lines = [
    'int big_fn(int n) {',
    ...Array.from({ length: 24 }, (_, i) => `  int v${i} = ${i};`),
    '  return v0;',
    '}',
  ];
  const plan = buildRoomPlan({ room: 'big_fn', fn: 'big_fn', startLine: 1, endLine: lines.length, lines });
  assert.ok(plan.depth > 30, `expected a long room, got depth ${plan.depth}`);
  assert.ok(plan.halfWidth <= 2.8, `a straight function should stay narrow, got ${plan.halfWidth}`);
  const back = -2 - plan.depth;
  for (const s of plan.stations) {
    assert.ok(s.prop.z > back + 0.3, `line ${s.line} prop.z=${s.prop.z} exceeds back=${back}`);
    assert.ok(Math.abs(s.prop.x) < plan.halfWidth - 0.3, `line ${s.line} prop.x=${s.prop.x}`);
  }
});

test('stations in each lane know which if they belong to', () => {
  const plan = buildRoomPlan(sliceRoom('main', 'main', 20, 29));
  const byLine = new Map(plan.stations.map((s) => [s.line, s]));
  assert.equal(byLine.get(24)?.branchHeader, 23);
  assert.equal(byLine.get(26)?.branchHeader, 23);
  assert.equal(byLine.get(28)?.branchHeader, undefined);
});

test('the resident walks the floor path from the door to a station', () => {
  const plan = buildRoomPlan(sliceRoom('main', 'main', 20, 29));
  const target = plan.stations.find((s) => s.line === 26);
  assert.ok(target);
  const route = routeInRoom(plan, { x: 0, z: -2.05 }, target.stand);
  assert.deepEqual(route.at(-1), target.stand);
  assert.ok(route.length > 2, 'route bends through the fork');
});

test('rooms are ordered by calls from main, depth first', () => {
  const plans = new Map(
    [
      sliceRoom('square', 'square', 1, 4),
      sliceRoom('fill', 'fill', 6, 18),
      sliceRoom('main', 'main', 20, 29),
    ].map((src) => [src.room, buildRoomPlan(src)]),
  );
  assert.deepEqual(callOrder(['square', 'fill', 'main', 'unused'], plans), ['main', 'fill', 'square', 'unused']);
});
