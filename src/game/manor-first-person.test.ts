import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Vector3 } from 'three';
import { ManorFirstPersonCamera } from './manor-first-person.ts';
import { manorLayout, workbenchStand } from './manor-layout.ts';

const room = manorLayout(['main']).rooms[0];
const eye = workbenchStand(room);
const near = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-8,
  `${actual} should equal ${expected}`);

test('eye-level camera follows the next corner rather than looking through walls at the destination', () => {
  const camera = new ManorFirstPersonCamera();
  const corner = { x: eye.x + 2, z: eye.z };
  camera.updateView(eye, room, [eye, corner, room.door], true, 0, false, 1 / 60, false);
  near(camera.rotation.y, -Math.PI / 2);
  const direction = camera.getWorldDirection(new Vector3());
  assert.ok(direction.x > 0.99);
  near(direction.z, 0);
  camera.updateView(eye, room, [], true, 0, false, 1 / 60, true);
  near(camera.rotation.y, Math.atan2(eye.x - room.bench.x, eye.z - room.bench.z));
});

test('manual takeover preserves viewing direction and follows stair height without head bob', () => {
  const camera = new ManorFirstPersonCamera();
  camera.updateView(eye, room, [], true, 0, false, 0, false);
  camera.turn(0.4, 0.15);
  camera.updateView(eye, room, [], true, 0, false, 0, false);
  const heading = camera.rotation.y;
  const pitch = camera.rotation.x;
  const height = camera.position.y;
  camera.updateView(eye, room, [], false, -0.8, false, 1 / 60, false);
  near(camera.rotation.y, heading);
  near(camera.rotation.x, pitch);
  near(camera.position.y, height - 0.8);
  camera.turn(0.3, 0);
  camera.updateView(eye, room, [], false, -1.6, false, 1 / 60, false);
  near(camera.rotation.y, heading + 0.3);
  near(camera.position.y, height - 1.6);
});

test('reset and reduced motion immediately restore the workbench view, and fault tilt never flips it', () => {
  const camera = new ManorFirstPersonCamera();
  camera.updateView(eye, room, [], true, 0, false, 0, false);
  const heading = camera.rotation.y;
  camera.turn(1.4, -8);
  camera.updateView(eye, room, [], true, 0, true, 1 / 60, false);
  assert.ok(camera.rotation.x > -Math.PI / 2);
  near(camera.rotation.z, 0);
  camera.resetView();
  camera.updateView(eye, room, [], true, 0, false, 0, true);
  near(camera.rotation.y, heading);
  camera.resize(360, 640, 1);
  near(camera.aspect, 360 / 640);
  const center = new Vector3().copy(camera.position)
    .add(camera.getWorldDirection(new Vector3())).project(camera);
  near(center.x, 0);
  near(center.y, 0);
});

test('workbenches on either side stay centered above the playback strip', () => {
  const camera = new ManorFirstPersonCamera();
  for (const room of manorLayout(['main', 'scan']).rooms) {
    camera.resetView();
    camera.resize(1440, 910, 1);
    camera.updateView(workbenchStand(room), room, [], true, 0, false, 0, true);
    const bench = new Vector3(room.bench.x, 0.8, room.bench.z).project(camera);
    near(bench.x, 0);
    near(bench.y, 0);
    assert.ok(bench.z > -1 && bench.z < 1);
  }
});

test('changed value and heap tokens are centered on both sides at narrow aspect', () => {
  const camera = new ManorFirstPersonCamera();
  const layout = manorLayout(['main', 'scan']);
  camera.resize(360, 640, 1);
  for (const room of layout.rooms) {
    const stand = workbenchStand(room);
    const sign = room.side === 1 ? -1 : 1;
    for (const [x, y, z] of [[-1.65, 1.28, -7.2], [1.65, 1.28, -7.2],
      [-2.65, 0.28, -3.7], [2.65, 0.28, -3.7]]) {
      const target = new Vector3(room.x + sign * x, y, layout.wings[room.wing].z + sign * z);
      camera.updateView(stand, room, [], true, 0, false, 1 / 60, true, target);
      const projected = target.clone().project(camera);
      near(projected.x, 0);
      near(projected.y, 0);
      assert.ok(projected.z > -1 && projected.z < 1);
    }
  }
});

test('route corners take precedence over a changed target and manual look resets cleanly', () => {
  const camera = new ManorFirstPersonCamera();
  const target = new Vector3(eye.x - 2, 1.2, eye.z - 2);
  const corner = { x: eye.x + 2, z: eye.z };
  camera.resize(360, 640, 1);
  camera.updateView(eye, room, [eye, corner], true, 0, false, 0, true, target);
  near(new Vector3(corner.x, camera.position.y + Math.tan(-0.08) * 2, corner.z).project(camera).x, 0);
  assert.equal(camera.lookingAround, false);
  camera.turn(0.3, 0.1);
  assert.equal(camera.lookingAround, true);
  camera.updateView(eye, room, [], true, 0, false, 0, true, target);
  assert.ok(Math.abs(target.clone().project(camera).x) > 0.1);
  const heading = camera.rotation.y, pitch = camera.rotation.x;
  camera.updateView(eye, room, [], false, 0, false, 0, true, target);
  assert.equal(camera.lookingAround, false);
  near(camera.rotation.y, heading);
  near(camera.rotation.x, pitch);
  camera.updateView(eye, room, [], true, 0, false, 0, true, target);
  assert.equal(camera.lookingAround, false);
  camera.turn(0, 0.2);
  assert.equal(camera.lookingAround, true);
  camera.resetView();
  assert.equal(camera.lookingAround, false);
  camera.updateView(eye, room, [], true, 0, false, 0, true, target);
  const projected = target.clone().project(camera);
  near(projected.x, 0);
  near(projected.y, 0);
});
