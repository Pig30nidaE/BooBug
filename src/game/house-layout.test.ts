import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { parseProgram } from '../interp/parser.ts';
import type { Program } from '../interp/types.ts';
import { sourceArb } from '../test-support/mutate-source.ts';
import {
  findPath,
  flattenBody,
  layoutHouse,
  MAX_ROOM,
  MIN_ROOM,
  roomOfTile,
  roomSize,
} from './house-layout.ts';

function parseOk(source: string): Program {
  const result = parseProgram(source);
  if (!result.ok) assert.fail(result.error.message);
  return result.value;
}

const program = parseOk(EXAMPLE_SOURCE);

test('statements become stations of the right kind, nested blocks after their opener', () => {
  const fill = program.functions.find((fn) => fn.name === 'fill');
  assert.ok(fill !== undefined);
  assert.deepEqual(
    flattenBody(fill.body).map((s) => [s.line, s.kind, s.depth]),
    [
      [7, 'malloc', 0],
      [8, 'var', 0],
      [9, 'var', 0],
      [10, 'var', 0],
      [11, 'loop', 0],
      [12, 'call', 1],
      [13, 'var', 1],
      [14, 'var', 1],
      [16, 'free', 0],
      [17, 'return', 0],
    ],
  );
});

test('a bigger body gets a bigger room', () => {
  const house = layoutHouse(program);
  const size = (name: string) => {
    const r = house.rooms.find((room) => room.name === name);
    assert.ok(r !== undefined);
    return r.w * r.d;
  };
  assert.ok(size('fill') > size('square'));
  assert.deepEqual(roomSize(0), { w: MIN_ROOM, d: MIN_ROOM });
  const big = roomSize(1000);
  assert.ok(big.w <= MAX_ROOM && big.d <= MAX_ROOM);
});

// Feature: haunted house layout, rooms never overlap and stations stay inside their room
test('rooms never overlap and every station sits on its own tile in its room', () => {
  fc.assert(
    fc.property(sourceArb, (source) => {
      const parsed = parseProgram(source);
      fc.pre(parsed.ok);
      if (!parsed.ok) return;
      const house = layoutHouse(parsed.value);
      assert.equal(house.rooms.length, parsed.value.functions.length);
      const taken = new Set<string>();
      for (const room of house.rooms) {
        assert.ok(room.w >= MIN_ROOM && room.d >= MIN_ROOM);
        assert.ok(room.u + room.w <= house.w && room.v + room.d <= house.d);
        for (let u = room.u; u < room.u + room.w; u++) {
          for (let v = room.v; v < room.v + room.d; v++) {
            assert.ok(!taken.has(`${u},${v}`), `rooms overlap at ${u},${v}`);
            taken.add(`${u},${v}`);
          }
        }
        const tiles = new Set<string>();
        for (const st of room.stations) {
          assert.equal(roomOfTile(house, st.u, st.v)?.name, room.name);
          assert.ok(!tiles.has(`${st.u},${st.v}`));
          tiles.add(`${st.u},${st.v}`);
          // The resident stands one tile up-left of the station, still in the room.
          assert.equal(roomOfTile(house, st.u - 1, st.v)?.name, room.name);
        }
        for (const t of room.free) assert.ok(!tiles.has(`${t.u},${t.v}`));
      }
      // No empty floor: every tile outside a room is a one-tile hallway between two rooms.
      const inRoom = (u: number, v: number) => roomOfTile(house, u, v) !== undefined;
      for (let u = 0; u < house.w; u++) {
        for (let v = 0; v < house.d; v++) {
          if (inRoom(u, v)) continue;
          const betweenU = inRoom(u - 1, v) && inRoom(u + 1, v);
          const betweenV = inRoom(u, v - 1) && inRoom(u, v + 1);
          const crossing = !inRoom(u - 1, v) && !inRoom(u, v - 1) && inRoom(u + 1, v + 1);
          assert.ok(betweenU || betweenV || crossing, `empty floor at ${u},${v}`);
        }
      }
    }),
    { numRuns: 100 },
  );
});

// Feature: haunted house layout, hallways join every room through its doors
test('every room can walk to every other, entering and leaving only through doors', () => {
  fc.assert(
    fc.property(sourceArb, (source) => {
      const parsed = parseProgram(source);
      fc.pre(parsed.ok);
      if (!parsed.ok) return;
      const house = layoutHouse(parsed.value);
      for (const room of house.rooms) {
        for (const door of room.doors) {
          assert.equal(roomOfTile(house, door.u, door.v)?.name, room.name);
          assert.equal(roomOfTile(house, door.hall.u, door.hall.v), undefined);
          assert.ok(!room.stations.some((st) => st.u === door.u && st.v === door.v));
        }
        if (house.rooms.length > 1) assert.ok(room.doors.length > 0, `${room.name} has no door`);
      }
      for (const a of house.rooms) {
        for (const b of house.rooms) {
          if (a === b) continue;
          const path = findPath(house, { u: a.u, v: a.v }, { u: b.u, v: b.v });
          assert.ok(path.length > 0, `no way from ${a.name} to ${b.name}`);
          let prev = { u: a.u, v: a.v };
          for (const t of path) {
            assert.equal(Math.abs(t.u - prev.u) + Math.abs(t.v - prev.v), 1);
            const from = roomOfTile(house, prev.u, prev.v);
            const to = roomOfTile(house, t.u, t.v);
            if (from !== to) {
              const room = (from ?? to)!;
              const inside = from !== undefined ? prev : t;
              assert.ok(room.doors.some((d) => d.u === inside.u && d.v === inside.v), 'walked through a wall');
            }
            prev = t;
          }
        }
      }
    }),
    { numRuns: 100 },
  );
});
