import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Box3, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import type { Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { CHARACTER_CATALOG, CHARACTER_DEFAULTS } from '../state/character-style.ts';
import type { CharacterId, CharacterStyle } from '../state/character-style.ts';
import { FigureRig } from './character-figure.ts';
import { createCraftedFigure } from './crafted-figures.ts';

const CRAFTED_IDS = [
  'clockwork-doll', 'stitched-doll', 'skeleton-butler', 'ghost-keeper',
] as const;

async function installedCharacter() {
  const original = await readFile(new URL('../../public/assets/manor-3d/character.glb',
    import.meta.url));
  const jsonLength = original.readUInt32LE(12);
  const source: unknown = JSON.parse(original.subarray(20, 20 + jsonLength).toString('utf8'));
  assert(source && typeof source === 'object' && 'materials' in source);
  assert(Array.isArray(source.materials));
  // Keep the shipped skeleton; texture decoding is not needed for geometry assertions.
  source.materials = source.materials.map(() => ({
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] },
  }));
  const json = Buffer.from(JSON.stringify(source));
  const paddedLength = Math.ceil(json.length / 4) * 4;
  const binary = original.subarray(20 + jsonLength);
  const glb = Buffer.alloc(20 + paddedLength + binary.length, 0x20);
  glb.writeUInt32LE(0x46546c67, 0);
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(paddedLength, 12);
  glb.writeUInt32LE(0x4e4f534a, 16);
  json.copy(glb, 20);
  binary.copy(glb, 20 + paddedLength);
  return new GLTFLoader().parseAsync(new Uint8Array(glb).buffer, '');
}

const CHARACTER = installedCharacter();

function baseStyle(id: CharacterId): CharacterStyle {
  return { ...CHARACTER_DEFAULTS[id], coat: 'none', hat: 'none',
    scarf: false, satchel: false, lantern: false };
}

async function fixture(id: CharacterId, spectral = false) {
  const rig = clone((await CHARACTER).scene);
  const bounds = new Box3().setFromObject(rig);
  const scale = 1.57 / (bounds.max.y - bounds.min.y);
  rig.scale.multiplyScalar(scale);
  rig.position.y -= bounds.min.y * scale;
  rig.traverse(object => { if (object instanceof Mesh) object.visible = false; });
  const root = new Group();
  root.add(rig);
  const bind = new FigureRig(root, rig);
  const figure = createCraftedFigure(id, bind, spectral);
  assert(figure);
  figure.setStyle(baseStyle(id));
  figure.setVisible(true);
  root.updateMatrixWorld(true);
  return { root, rig, bind, figure };
}

function namedMesh(root: Object3D, name: string): Mesh {
  const object = root.getObjectByName(name);
  assert(object instanceof Mesh, name + ' must be real geometry');
  return object;
}

function visibleMeshes(root: Object3D): Mesh[] {
  const result: Mesh[] = [];
  root.traverseVisible(object => { if (object instanceof Mesh) result.push(object); });
  return result;
}

function visibleBounds(root: Object3D): Box3 {
  const bounds = new Box3();
  for (const object of visibleMeshes(root)) bounds.union(new Box3().setFromObject(object));
  return bounds;
}

test('crafted identities have full owned bodies with finite bounds on the shipped skeleton', async () => {
  for (const id of CRAFTED_IDS) {
    const { root, figure, bind } = await fixture(id);
    const objects = visibleMeshes(root);
    assert(objects.length > 18);
    const bounds = visibleBounds(root);
    assert(bounds.max.y > 1.6 && bounds.max.y < 1.8, id + ' has its own full head');
    assert(bounds.min.x < -0.6 && bounds.max.x > 0.6, id + ' has both hands');
    assert(bounds.min.y >= -0.015);
    if (id === 'ghost-keeper') {
      assert(bounds.min.y > 0.3, 'Spirit tails float above the floor');
      assert(!objects.some(object => object.name.includes('foot-')));
    } else {
      assert(bounds.min.y < 0.02, id + ' has ground-level feet');
    }
    for (const object of objects) {
      assert(object.matrixWorld.elements.every(Number.isFinite));
      const positions = object.geometry.getAttribute('position');
      for (let index = 0; index < positions.count; index++) {
        assert(Number.isFinite(positions.getX(index)));
        assert(Number.isFinite(positions.getY(index)));
        assert(Number.isFinite(positions.getZ(index)));
      }
    }
    assert.equal(createCraftedFigure('plague-doctor', bind, false), null);
    figure.setVisible(false);
    assert.equal(visibleMeshes(root).length, 0);
  }
});

test('skeleton has open ribs, separate teeth and articulated hand and foot bones', async () => {
  const { root } = await fixture('skeleton-butler');
  const ribs = visibleMeshes(root).filter(object => object.name.includes('-rib-'));
  assert.equal(ribs.length, 10);
  assert.equal(visibleMeshes(root).filter(object => object.name.includes('-upper-tooth-')).length, 8);
  assert.equal(visibleMeshes(root).filter(object => object.name.includes('-lower-tooth-')).length, 8);
  assert.equal(visibleMeshes(root).filter(object => object.name.includes('-foot-bone-')).length, 10);
  const finger = namedMesh(root, 'skeleton-butler-index-l-2');
  assert.equal(finger.parent?.name, 'index_02_l');
  const ray = new Raycaster(new Vector3(0.055, 1.137, 0.5), new Vector3(0, 0, -1));
  assert(!ray.intersectObjects(ribs, false).some(hit => hit.point.z > 0.02),
    'Space between the front ribs must remain open');
});

test('clockwork key winds around its axle and reduced motion restores a still key', async () => {
  const { root, figure } = await fixture('clockwork-doll');
  const key = root.getObjectByName('clockwork-doll-winding-key');
  assert(key);
  const at = key.position.toArray();
  figure.update(2, 1.8, false, false);
  assert.equal(key.rotation.z, 1.4);
  assert.deepEqual(key.position.toArray(), at);
  figure.update(8, 0, true, false);
  assert.equal(key.rotation.z, 0);
  const head = namedMesh(root, 'clockwork-doll-porcelain-face');
  const headBounds = new Box3().setFromObject(head);
  assert(headBounds.max.y - headBounds.min.y > headBounds.max.x - headBounds.min.x,
    'The theatrical face stays long, with adult proportions');
});

test('ghost tails animate from a fixed rest shape without accumulating drift', async () => {
  const { root, figure } = await fixture('ghost-keeper');
  const hem = namedMesh(root, 'ghost-keeper-floating-hem');
  const attribute = hem.geometry.getAttribute('position');
  const rest = Array.from(attribute.array);
  assert(hem.material instanceof MeshStandardMaterial);
  assert.equal(hem.material.depthWrite, false);
  assert(hem.material.transparent && hem.material.opacity > 0.5);
  figure.update(4, 0, false, false);
  const animated = Array.from(attribute.array);
  assert.notDeepEqual(animated, rest);
  figure.update(100, 4, false, true);
  figure.update(4, 0, false, false);
  assert.deepEqual(Array.from(attribute.array), animated);
  figure.update(4, 0, true, false);
  assert.deepEqual(Array.from(attribute.array), rest);
});

test('cloth doll seams are real parts and its mitten follows the existing hand bone', async () => {
  const { root, bind } = await fixture('stitched-doll');
  namedMesh(root, 'stitched-doll-button-eye-l');
  namedMesh(root, 'stitched-doll-body-seam');
  namedMesh(root, 'stitched-doll-knee-patch');
  const hand = namedMesh(root, 'stitched-doll-mitten-l');
  const before = new Vector3().setFromMatrixPosition(hand.matrixWorld);
  const bone = bind.bone('hand_l');
  bone.rotateZ(0.5);
  root.updateMatrixWorld(true);
  const after = new Vector3().setFromMatrixPosition(hand.matrixWorld);
  assert(before.distanceTo(after) > 0.005, 'The cloth hand follows its animated joint');
});

test('skin changes keep separate actor materials and reuse geometry for every crafted identity', async () => {
  for (const id of CRAFTED_IDS) {
    const first = await fixture(id);
    const second = await fixture(id);
    const firstMeshes = visibleMeshes(first.root);
    const secondMeshes = visibleMeshes(second.root);
    const firstBody = firstMeshes.find(object => object.name === secondMeshes[0]?.name);
    const secondBody = secondMeshes[0];
    assert(firstBody && secondBody);
    assert.notEqual(firstBody.material, secondBody.material);
    assert(secondBody.material instanceof MeshStandardMaterial);
    const originalColor = secondBody.material.color.getHex();
    for (const skin of CHARACTER_CATALOG[id].skins) {
      first.figure.setStyle({ ...baseStyle(id), skin });
      first.figure.update(1, 1, false, false);
    }
    assert.equal(secondBody.material.color.getHex(), originalColor);
    assert.deepEqual(visibleMeshes(first.root), firstMeshes);
  }
});
