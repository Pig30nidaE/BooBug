import assert from 'node:assert/strict';
import { test } from 'node:test';
import { approachSpeed, crossedContact, GAITS, speedBeforeStop, steerFacing } from './manor-locomotion.ts';

test('walking accelerates from rest and brakes without moving backwards', () => {
  const first = approachSpeed(0, GAITS.walk.speed, 1 / 60);
  assert(first > 0 && first < GAITS.walk.speed);
  assert(approachSpeed(GAITS.walk.speed, 0, 1 / 60) > 0);
  assert.equal(approachSpeed(GAITS.walk.speed, 0, 1), 0);
  assert.equal(speedBeforeStop(0), 0);
  assert(speedBeforeStop(0.04) < GAITS.walk.speed);
});

test('the actor turns toward its new heading before moving at full speed', () => {
  assert.equal(steerFacing(0, Math.PI, 1 / 60).alignment, 0);
  const acrossNorth = steerFacing(Math.PI - 0.01, -Math.PI + 0.01, 1 / 60);
  assert(Math.abs(acrossNorth.heading - Math.PI) < 0.02);
  assert.equal(acrossNorth.alignment, 1);
});

test('footsteps use the clip contact points and handle the end of the loop', () => {
  assert.equal(crossedContact('walk', 0.01, 0.06), true);
  assert.equal(crossedContact('walk', 0.06, 0.2), false);
  assert.equal(crossedContact('walk', 0.97, 0.06), true);
  assert.equal(crossedContact('walk', 0.97, 0.01), false);
  assert.equal(crossedContact('walk', 0.04, 0.04), false);
});
