import assert from 'node:assert/strict';
import { test } from 'node:test';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { buildRoomPlan, stationForLine } from './room-plan.ts';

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

  // Every station stands at a distinct position inside the room interior
  for (const s of plan.stations) {
    assert.ok(s.stand.x > -3.5 && s.stand.x < 3.5, `line ${s.line} stand.x out of bounds: ${s.stand.x}`);
    assert.ok(s.stand.z > -9.5 && s.stand.z < -2.3, `line ${s.line} stand.z out of bounds: ${s.stand.z}`);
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

test('square() room plan lays out decl and return on distinct stations with a back exit door', () => {
  const plan = buildRoomPlan(sliceRoom('square', 'square', 1, 4));
  assert.equal(plan.stations.length, 2);
  assert.ok(plan.depth >= 7.8);
  assert.equal(plan.stations[0].kind, 'decl');
  assert.equal(plan.stations[0].varName, 'result');
  assert.equal(plan.stations[1].kind, 'return');
  assert.ok(plan.exitDoor.z < -7, 'return exit door sits at the far end away from entrance');
  assert.notEqual(plan.stations[0].stand.z, plan.stations[1].stand.z);
});

test('long functions automatically grow room depth so every station fits inside bounds', () => {
  const lines = [
    'int big_fn(int n) {',
    ...Array.from({ length: 24 }, (_, i) => `  int v${i} = ${i};`),
    '  return v0;',
    '}',
  ];
  const plan = buildRoomPlan({ room: 'big_fn', fn: 'big_fn', startLine: 1, endLine: lines.length, lines });
  assert.ok(plan.depth > 20, `expected expanded depth > 20, got ${plan.depth}`);
  const back = -2 - plan.depth;
  for (const s of plan.stations) {
    assert.ok(s.prop.z > back + 0.8, `line ${s.line} prop.z=${s.prop.z} exceeds back=${back}`);
  }
});
