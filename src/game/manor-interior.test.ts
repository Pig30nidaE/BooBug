import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Raycaster, Vector3 } from 'three';
import { buildFirstPersonInterior } from './manor-interior.ts';
import { graveyardRoute, manorLayout, workbenchRoute, workbenchStand } from './manor-layout.ts';
import type { Point } from './manor-layout.ts';
import { buildRoomPlan } from './room-plan.ts';

test('eye-level shell leaves both room sides, cross-wing routes and the garden exit clear', () => {
  const layout = manorLayout(['main', ...Array.from({ length: 11 }, (_, i) => 'room' + i)]);
  const interior = buildFirstPersonInterior(layout);
  try {
    interior.root.updateMatrixWorld(true);
    const ray = new Raycaster();
    const from = new Vector3();
    const direction = new Vector3();
    const checkRoute = (start: Point, route: readonly Point[]) => {
      let previous = start;
      for (const next of route) {
        from.set(previous.x, 1.52, previous.z);
        direction.set(next.x - previous.x, 0, next.z - previous.z);
        const distance = direction.length();
        if (distance > 0.1) {
          ray.set(from, direction.normalize());
          ray.near = 0.02;
          ray.far = distance - 0.02;
          assert.equal(ray.intersectObjects(interior.root.children, true).length, 0,
            `interior blocks ${previous.x},${previous.z} → ${next.x},${next.z}`);
        }
        previous = next;
      }
    };
    const start = workbenchStand(layout.rooms[0]);
    for (const room of layout.rooms.slice(1)) {
      checkRoute(start, workbenchRoute(layout, start, room));
      const stand = workbenchStand(room);
      checkRoute(stand, workbenchRoute(layout, stand, layout.rooms[0]));
    }
    checkRoute(start, graveyardRoute(layout, start));
    ray.set(new Vector3(0, 1.52, -5.25), new Vector3(0, 1, 0));
    ray.near = 0;
    ray.far = 3;
    assert.ok(ray.intersectObjects(interior.root.children, true).length > 0,
      'the workbench room must have an overhead enclosure');
  } finally {
    interior.dispose();
  }
});

test('variable-sized flow rooms retain clear entrances and full overhead enclosure', () => {
  const source = { room: 'main', fn: 'main', startLine: 1, endLine: 2, lines: ['int main() {', '}'] };
  const plan = buildRoomPlan(source);
  const plans = new Map([
    ['main', { ...plan, halfWidth: 6, depth: 14 }],
    ['other', { ...plan, room: 'other', fn: 'other', halfWidth: 5, depth: 11 }],
  ]);
  const layout = manorLayout(['main', 'other'], undefined, plans);
  const interior = buildFirstPersonInterior(layout);
  try {
    interior.root.updateMatrixWorld(true);
    const ray = new Raycaster();
    for (const room of layout.rooms) {
      ray.set(new Vector3(room.x, 1.52, room.door.z - room.side),
        new Vector3(0, 0, room.side));
      ray.near = 0;
      ray.far = 2;
      assert.equal(ray.intersectObjects(interior.root.children, true).length, 0,
        `${room.name} entrance must stay open`);
      ray.set(new Vector3(room.x + room.half - 0.7, 1.52,
        layout.wings[room.wing].z + room.side * (2 + room.depth - 1)), new Vector3(0, 1, 0));
      ray.far = 3;
      assert.ok(ray.intersectObjects(interior.root.children, true).length > 0,
        `${room.name} outer corner must be enclosed`);
    }
  } finally {
    interior.dispose();
  }
});
