import assert from 'node:assert/strict';
import { test } from 'node:test';
import { AnimationClip, Group, NumberKeyframeTrack } from 'three';
import { CharacterMotion } from './character-motion.ts';

function clip(name: string, duration: number, value: number): AnimationClip {
  return new AnimationClip(name, duration, [
    new NumberKeyframeTrack('.position[x]', [0, duration], [value, value]),
  ]);
}

function fixture(resident = false) {
  const rig = new Group();
  const clips = new Map([
    ['Idle_Loop', clip('Idle_Loop', 2.5, 0)],
    ['Walk_Loop', clip('Walk_Loop', 4 / 3, 1)],
    ['Jog_Fwd_Loop', clip('Jog_Fwd_Loop', 14 / 15, 2)],
    ['Interact', clip('Interact', 2, 4)],
    ['Hit_Chest', clip('Hit_Chest', 1 / 3, 6)],
    ['Spell_Simple_Shoot', clip('Spell_Simple_Shoot', 0.5, 8)],
  ]);
  return { rig, clips, motion: new CharacterMotion(rig, clips, resident) };
}

function frames(motion: CharacterMotion, speed: number, count = 120): void {
  for (let frame = 0; frame < count; frame++) motion.animate(1 / 60, speed);
}

test('actual mixer blends from idle to walk and then run without a pose snap', () => {
  const { rig, motion } = fixture();
  assert.equal(rig.position.x, 0);
  motion.play('walk');
  motion.animate(1 / 60, 1.28);
  assert(rig.position.x > 0 && rig.position.x < 0.3);
  frames(motion, 1.28);
  assert(Math.abs(rig.position.x - 1) < 0.001);
  motion.play('run');
  motion.animate(1 / 60, 2.5);
  assert(rig.position.x > 1 && rig.position.x < 1.2);
  frames(motion, 2.5);
  assert(rig.position.x > 1.3 && rig.position.x < 1.7);
  frames(motion, 4.15);
  assert(Math.abs(rig.position.x - 2) < 0.001);
  assert.equal(motion.currentMotion, 'run');
  motion.dispose();
});

test('gait timing follows measured travel and keeps phase when changing requested gait', () => {
  const { motion } = fixture();
  motion.play('walk');
  motion.animate(0.1, 0.86);
  assert(Math.abs(motion.gaitPhase - 0.075) < 0.00001);
  const before = motion.gaitPhase;
  motion.play('run');
  assert.equal(motion.gaitPhase, before);
  motion.animate(0.1, 0.86);
  assert(Math.abs(motion.gaitPhase - 0.15) < 0.00001);
  motion.dispose();
});

test('a collision stops phase and footsteps while the pose settles into idle', () => {
  const { rig, motion } = fixture();
  frames(motion, 1.28);
  const before = motion.gaitPhase;
  for (let frame = 0; frame < 120; frame++) assert.equal(motion.animate(1 / 60, 0), false);
  assert.equal(motion.gaitPhase, before);
  assert(Math.abs(rig.position.x) < 0.001);
  assert.equal(motion.currentMotion, 'idle');
  motion.dispose();
});

test('contacts alternate feet without duplicate walk/run blend events', () => {
  const { motion } = fixture();
  const sides: string[] = [];
  for (let frame = 0; frame < 300; frame++) {
    if (motion.animate(1 / 60, 2.5)) sides.push(motion.contactSide);
  }
  assert(sides.length >= 8 && sides.length <= 14);
  for (let index = 1; index < sides.length; index++) {
    assert.notEqual(sides[index], sides[index - 1]);
  }
  motion.dispose();
});

test('pausing keeps the sampled pose, action and gait phase unchanged', () => {
  const { rig, motion } = fixture();
  motion.play('interact');
  motion.animate(0.2, 0);
  const x = rig.position.x;
  const phase = motion.gaitPhase;
  for (let frame = 0; frame < 10; frame++) assert.equal(motion.animate(0, 4.15), false);
  assert.equal(rig.position.x, x);
  assert.equal(motion.gaitPhase, phase);
  assert.equal(motion.currentMotion, 'interact');
  motion.dispose();
});

test('one-shot returns to idle and repeated frame requests never replay it', () => {
  const { rig, motion } = fixture();
  motion.play('interact', 0.6);
  motion.animate(0.3, 0);
  assert(rig.position.x > 3.9);
  for (let frame = 0; frame < 90; frame++) {
    motion.play('interact');
    motion.animate(1 / 60, 0);
  }
  assert.equal(motion.currentMotion, 'idle');
  assert(Math.abs(rig.position.x) < 0.001);
  motion.play('interact', 0.6);
  motion.animate(0.3, 0);
  assert(rig.position.x > 3.9);
  motion.dispose();
});

test('flinch takes priority over gestures while travel can still regain control', () => {
  const { rig, motion } = fixture();
  motion.play('flinch', 0.6);
  motion.animate(0.2, 0);
  motion.play('inscribe');
  motion.animate(0.05, 0);
  assert.equal(motion.currentMotion, 'flinch');
  assert(rig.position.x > 5.9);
  motion.play('walk');
  motion.animate(0.1, 1.28);
  assert.equal(motion.currentMotion, 'walk');
  assert(rig.position.x < 2);
  motion.dispose();
});

test('resident uses normal alternating arm swing even when carry clips arrive or after remount', () => {
  const { rig, clips, motion } = fixture(true);
  const left = new Group();
  left.name = 'leftArm';
  const right = new Group();
  right.name = 'rightArm';
  rig.add(left, right);
  const arms = (name: string, leftValues: number[], rightValues: number[]) =>
    new AnimationClip(name, 4 / 3, [
      new NumberKeyframeTrack('leftArm.rotation[x]', [0, 2 / 3, 4 / 3], leftValues),
      new NumberKeyframeTrack('rightArm.rotation[x]', [0, 2 / 3, 4 / 3], rightValues),
    ]);
  clips.set('Walk_Loop', arms('Walk_Loop', [0.6, -0.6, 0.6], [-0.6, 0.6, -0.6]));
  clips.set('Walk_Carry_Loop', arms('Walk_Carry_Loop', [1, 1, 1], [1, 1, 1]));
  clips.set('Idle_Lantern_Loop', arms('Idle_Lantern_Loop', [1, 1, 1], [1, 1, 1]));
  // Recreate the controller so its cached walk action sees the arm tracks.
  motion.dispose();
  const resident = new CharacterMotion(rig, clips, true);
  resident.animate(0.1, 1.24, true);
  assert(left.rotation.x > 0.2 && right.rotation.x < -0.2);
  const firstPhase = resident.gaitPhase;
  assert(Math.abs(firstPhase - 1.24 * 0.1 / (4 / 3 * 0.86)) < 0.00001);
  resident.animate((4 / 3 * 0.86) / (2 * 1.24), 1.24, true);
  assert(left.rotation.x < -0.2 && right.rotation.x > 0.2);
  resident.resetPose();
  assert.equal(resident.currentMotion, 'resident');
  assert.equal(left.rotation.x, 0);
  resident.dispose();
  const remounted = new CharacterMotion(rig, clips, true);
  remounted.animate(0.1, 1.24, true);
  assert(left.rotation.x > 0.2 && right.rotation.x < -0.2);
  remounted.dispose();
});

test('late carry clips do not change resident idle or gait', () => {
  const { rig, clips, motion } = fixture(true);
  frames(motion, 1.24);
  const before = motion.gaitPhase;
  clips.set('Idle_Lantern_Loop', clip('Idle_Lantern_Loop', 2.5, 3));
  clips.set('Walk_Carry_Loop', clip('Walk_Carry_Loop', 2, 5));
  motion.animate(0.01, 1.24);
  assert(Math.abs(motion.gaitPhase - before - 1.24 * 0.01 / (4 / 3 * 0.86)) < 0.00001);
  assert(Math.abs(rig.position.x - 1) < 0.001);
  motion.resetPose();
  assert.equal(rig.position.x, 0);
  motion.dispose();
});

test('reduced motion keeps essential walking and softens action emphasis', () => {
  const { rig, motion } = fixture();
  motion.play('interact', 0.6);
  motion.animate(0.3, 0, true);
  assert(Math.abs(rig.position.x - 2.6) < 0.00001);
  motion.play('walk');
  motion.animate(0.1, 1.28, true);
  assert(Math.abs(rig.position.x - 1) < 0.001);
  assert(motion.gaitPhase > 0);
  motion.dispose();
});

test('reset discards flinch immediately and allows the same gesture to play again', () => {
  const { rig, motion } = fixture();
  frames(motion, 1.28);
  motion.play('flinch');
  motion.animate(0.15, 0);
  assert.equal(motion.currentMotion, 'flinch');
  assert(rig.position.x > 5.9);
  assert(motion.gaitPhase > 0);
  motion.resetPose();
  assert.equal(motion.currentMotion, 'idle');
  assert.equal(motion.gaitPhase, 0);
  assert.equal(motion.contactSide, 'left');
  assert.equal(rig.position.x, 0);
  motion.animate(0, 0);
  assert.equal(rig.position.x, 0);
  motion.play('flinch');
  motion.animate(0.15, 0);
  assert.equal(motion.currentMotion, 'flinch');
  assert(rig.position.x > 5.9);
  motion.dispose();
});

test('reset clears cast and outgoing crossfade without changing resident identity', () => {
  const { rig, motion } = fixture(true);
  motion.play('inscribe');
  motion.animate(0.2, 0);
  assert(rig.position.x > 7.9);
  motion.play('interact');
  motion.animate(0.03, 0);
  assert(rig.position.x > 3);
  motion.resetPose();
  assert.equal(motion.currentMotion, 'resident');
  assert.equal(rig.position.x, 0);
  frames(motion, 0);
  assert.equal(rig.position.x, 0);
  motion.play('inscribe');
  motion.animate(0.2, 0);
  assert.equal(motion.currentMotion, 'inscribe');
  assert(rig.position.x > 7.9);
  motion.dispose();
});

test('disposal stops the mixer and ignores future motion requests', () => {
  const { rig, motion } = fixture();
  frames(motion, 4.15);
  motion.dispose();
  const x = rig.position.x;
  motion.resetPose();
  motion.play('interact');
  assert.equal(motion.animate(1, 4.15), false);
  assert.equal(rig.position.x, x);
  motion.dispose();
});
