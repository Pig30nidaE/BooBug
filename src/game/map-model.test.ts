import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { runLog } from '../interp/interpreter.ts';
import { parseProgram } from '../interp/parser.ts';
import type { Program } from '../interp/types.ts';
import { buildMapModel, roomLinks } from './map-model.ts';
import { sourceArb } from '../test-support/mutate-source.ts';

function parseOk(source: string): Program {
  const result = parseProgram(source);
  if (!result.ok) assert.fail(result.error.message);
  return result.value;
}

const program = parseOk(EXAMPLE_SOURCE);
const rooms = program.functions.map((fn) => fn.name);
const log = runLog(program);

test('final snapshot shows exactly one leak item with its tooltip', () => {
  const model = buildMapModel(log[log.length - 1], rooms);
  assert.equal(model.resident, null);
  assert.deepEqual(
    model.rooms.map((r) => r.active),
    [false, false, false],
  );
  assert.deepEqual(model.items, [
    { blockId: 2, room: 'main', slot: 0, leak: true, tooltip: 'block #2 · 32 bytes · line 22' },
  ]);
});

test('resident moves to the called room and freed blocks disappear', () => {
  assert.deepEqual(buildMapModel(log[0], rooms).resident, { room: 'main' });
  assert.deepEqual(buildMapModel(log[1], rooms).resident, { room: 'fill' });
  const inSquare = log.findIndex((s) => s.frames.at(-1)?.fn === 'square');
  assert.deepEqual(buildMapModel(log[inSquare], rooms).resident, { room: 'square' });
  const freedAt = log.findIndex((s) => s.heap.some((b) => b.freed));
  const beforeFree = buildMapModel(log[freedAt - 1], rooms);
  const afterFree = buildMapModel(log[freedAt], rooms);
  assert.deepEqual(
    beforeFree.items.map((i) => [i.blockId, i.room, i.leak]),
    [[1, 'fill', false]],
  );
  assert.deepEqual(afterFree.items, []);
});

test('roomLinks lists caller-callee pairs once, without malloc or free', () => {
  assert.deepEqual(roomLinks(program), [
    ['fill', 'square'],
    ['main', 'fill'],
  ]);
});

// Feature: codemirror-spike, Property 12: map model invariants
test('Property 12: rooms, resident and items follow the snapshot', () => {
  fc.assert(
    fc.property(sourceArb, fc.nat(), (source, pick) => {
      const parsed = parseProgram(source);
      fc.pre(parsed.ok);
      if (!parsed.ok) return;
      const names = parsed.value.functions.map((fn) => fn.name);
      const runs = runLog(parsed.value);
      const s = runs[pick % runs.length];
      const model = buildMapModel(s, names);
      assert.equal(model.rooms.length, names.length);
      if (s.status === 'terminated') {
        assert.equal(model.resident, null);
        assert.ok(model.rooms.every((r) => !r.active));
      } else {
        const top = s.frames[s.frames.length - 1].fn;
        assert.deepEqual(model.resident, { room: top });
        assert.deepEqual(
          model.rooms.filter((r) => r.active).map((r) => r.name),
          [top],
        );
      }
      const open = s.heap.filter((b) => !b.freed);
      assert.deepEqual(
        model.items.map((i) => [i.blockId, i.room]),
        open.map((b) => [b.id, b.allocFn]),
      );
      for (const item of model.items) {
        assert.equal(item.leak, s.status === 'terminated');
        const block = open.find((b) => b.id === item.blockId);
        assert.ok(block !== undefined);
        assert.ok(item.tooltip.includes(`#${block.id}`));
        assert.ok(item.tooltip.includes(`${block.size} bytes`));
        assert.ok(item.tooltip.includes(`line ${block.allocLine}`));
      }
    }),
    { numRuns: 100 },
  );
});
