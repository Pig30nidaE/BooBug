import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Mesh, MeshBasicMaterial, Scene, Vector3 } from 'three';
import type { BufferGeometry } from 'three';
import { CharacterEffects } from './character-effects.ts';

test('contacts reuse a bounded pool and place left/right marks at actual feet', () => {
  const scene = new Scene();
  const effects = new CharacterEffects(scene, false);
  const position = new Vector3(3, 2, 5);
  const original = [...effects.object.children];
  effects.contact(position, 0, 'left', 1.28, false);
  const left = effects.object.getObjectByName('footprint-0');
  assert(left);
  assert.equal(left.position.x, 2.9);
  assert.equal(left.position.y, 2.025);
  assert.equal(left.position.z, 5.05);
  effects.contact(position, Math.PI / 2, 'right', 4.15, false);
  const right = effects.object.getObjectByName('footprint-1');
  assert(right);
  assert.equal(right.position.x, 3.05);
  assert.equal(right.position.z, 4.9);
  for (let index = 0; index < 200; index++) {
    effects.contact(position, 0, 'left', 4.15, false);
  }
  assert.equal(effects.object.children.length, 29);
  assert.deepEqual(effects.object.children, original);
  assert.equal(scene.children.length, 1);
  effects.dispose();
});

test('footprints stay in scene space while the caller position moves', () => {
  const effects = new CharacterEffects(new Scene(), false);
  const position = new Vector3(1, 0, 2);
  effects.contact(position, 0, 'left', 1.28, false);
  const footprint = effects.object.getObjectByName('footprint-0');
  assert(footprint);
  const before = footprint.position.clone();
  position.set(20, 4, 40);
  effects.update(0.1, false, true);
  assert(footprint.position.equals(before));
  effects.dispose();
});

test('pause freezes active accents and elapsed time expires them', () => {
  const effects = new CharacterEffects(new Scene(), true);
  const position = new Vector3();
  effects.contact(position, 0, 'left', 4.15, false);
  effects.pulse(position, 0xff9944, false);
  const mote = effects.object.getObjectByName('mote-0');
  const ring = effects.object.getObjectByName('action-ring');
  assert(mote);
  assert(ring);
  const before = mote.position.clone();
  effects.update(0, false, true);
  assert(mote.position.equals(before));
  assert.equal(ring.scale.x, 1);
  effects.update(0.1, false, true);
  assert(mote.position.y > before.y);
  assert(ring.scale.x > 1);
  effects.update(1, false, true);
  assert(effects.object.children.every(child => !child.visible));
  effects.dispose();
});

test('reduced motion suppresses accents and clears effects already in flight', () => {
  const effects = new CharacterEffects(new Scene(), false);
  const position = new Vector3();
  effects.contact(position, 0, 'left', 4.15, true);
  effects.pulse(position, 0xffffff, true);
  assert(effects.object.children.every(child => !child.visible));
  effects.contact(position, 0, 'right', 4.15, false);
  effects.pulse(position, 0xffffff, false);
  assert(effects.object.children.some(child => child.visible));
  effects.update(0, true, true);
  assert.equal(effects.object.visible, false);
  effects.update(0, false, true);
  assert.equal(effects.object.visible, true);
  assert(effects.object.children.every(child => !child.visible));
  effects.dispose();
});

test('hiding and clearing never resurrect old trails', () => {
  const effects = new CharacterEffects(new Scene(), false);
  const position = new Vector3();
  effects.contact(position, 0, 'left', 1.28, false);
  effects.update(0.1, false, false);
  effects.update(0.1, false, true);
  assert(effects.object.children.every(child => !child.visible));
  effects.pulse(position, 0xffffff, false);
  effects.clear();
  assert(effects.object.children.every(child => !child.visible));
  effects.dispose();
});

test('clearing resets the deterministic dust pattern for replay', () => {
  const effects = new CharacterEffects(new Scene(), false);
  const position = new Vector3(1, 0, 2);
  effects.contact(position, 0, 'left', 4.15, false);
  effects.update(0.1, false, true);
  const mote = effects.object.getObjectByName('mote-0');
  assert(mote);
  const first = mote.position.clone();
  effects.clear();
  effects.contact(position, 0, 'left', 4.15, false);
  effects.update(0.1, false, true);
  assert(mote.position.equals(first));
  effects.dispose();
});

test('all accents test depth and owned resources are disposed exactly once', () => {
  const scene = new Scene();
  const effects = new CharacterEffects(scene, false);
  let geometries = 0;
  let materials = 0;
  const seen = new Set<BufferGeometry>();
  for (const child of effects.object.children) {
    assert(child instanceof Mesh);
    assert(child.material instanceof MeshBasicMaterial);
    assert.equal(child.material.depthTest, true);
    assert.equal(child.material.depthWrite, false);
    child.material.addEventListener('dispose', () => { materials++; });
    if (seen.has(child.geometry)) continue;
    seen.add(child.geometry);
    child.geometry.addEventListener('dispose', () => { geometries++; });
  }
  effects.dispose();
  effects.dispose();
  assert.equal(scene.children.length, 0);
  assert.equal(geometries, 3);
  assert.equal(materials, 29);
  effects.contact(new Vector3(), 0, 'left', 4.15, false);
  effects.pulse(new Vector3(), 0xffffff, false);
  effects.update(0.1, false, true);
  assert(effects.object.children.every(child => !child.visible));
});
