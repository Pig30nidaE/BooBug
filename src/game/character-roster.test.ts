import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Box3, Group, Mesh, Scene, Vector3 } from 'three';
import type { Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { CHARACTERS, CHARACTER_DEFAULTS } from '../state/character-style.ts';
import { ExplorerCostume } from './character-costume.ts';
import { CharacterMotion } from './character-motion.ts';
import { ManorActor } from './manor-actor.ts';

async function asset(name: string) {
  const bytes = await readFile(new URL('../../public/assets/manor-3d/' + name + '.glb',
    import.meta.url));
  const jsonLength = bytes.readUInt32LE(12);
  const document: unknown = JSON.parse(bytes.subarray(20, 20 + jsonLength).toString());
  assert(document && typeof document === 'object' && 'materials' in document);
  assert(Array.isArray(document.materials));
  document.materials = document.materials.map(() => ({
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1] },
  }));
  const json = Buffer.from(JSON.stringify(document));
  const length = Math.ceil(json.length / 4) * 4;
  const binary = bytes.subarray(20 + jsonLength);
  const glb = Buffer.alloc(20 + length + binary.length, 0x20);
  glb.writeUInt32LE(0x46546c67, 0);
  glb.writeUInt32LE(2, 4);
  glb.writeUInt32LE(glb.length, 8);
  glb.writeUInt32LE(length, 12);
  glb.writeUInt32LE(0x4e4f534a, 16);
  json.copy(glb, 20);
  binary.copy(glb, 20 + length);
  return new GLTFLoader().parseAsync(new Uint8Array(glb).buffer, '');
}
const BODY = asset('character');
const CLIPS = asset('ual1');

async function fixture() {
  const rig = clone((await BODY).scene);
  const bounds = new Box3().setFromObject(rig);
  const scale = 1.57 / (bounds.max.y - bounds.min.y);
  rig.scale.multiplyScalar(scale);
  rig.position.y -= bounds.min.y * scale;
  const root = new Group();
  root.add(rig);
  const costume = new ExplorerCostume(root, rig, false);
  const motion = new CharacterMotion(rig,
    new Map((await CLIPS).animations.map(clip => [clip.name, clip])), false);
  return { root, rig, costume, motion };
}

function meshes(root: Object3D): Mesh[] {
  const result: Mesh[] = [];
  root.traverseVisible(object => { if (object instanceof Mesh) result.push(object); });
  return result;
}

test('every roster identity has a visible body and compatible fitted wardrobe', async () => {
  const { root, rig, costume, motion } = await fixture();
  try {
    const original = rig.getObjectByName('Superhero_Female');
    assert(original);
    for (const character of CHARACTERS) {
      const style = CHARACTER_DEFAULTS[character.id];
      costume.setStyle(style);
      const human = ['lantern-keeper', 'plague-doctor', 'vampire-librarian'].includes(character.id);
      assert.equal(original.visible, human, character.id + ' hides incompatible human mesh');
      const visible = meshes(root);
      assert(visible.length > 12, character.id + ' has a complete body');
      if (!human) {
        assert(visible.some(part => part.userData.character === character.id), character.id);
        assert(!visible.some(part => part.name === 'keeper-coat-part'), character.id);
      }
      for (const skin of character.skins) {
        for (const coat of character.coats) {
          costume.setStyle({ ...style, skin, coat, hat: 'none', scarf: false, satchel: false });
          motion.animate(1 / 60, 1.4);
          costume.update(1 / 60, 1.4, 0, false, false);
          root.updateMatrixWorld(true);
          for (const part of meshes(root)) {
            assert(part.matrixWorld.elements.every(Number.isFinite), character.id + ' transform');
          }
        }
      }
    }
  } finally { motion.dispose(); }
});

test('lazy body construction uses captured bind pose during motion', async () => {
  for (const character of CHARACTERS.slice(2)) {
    const early = await fixture();
    const late = await fixture();
    try {
      const style = CHARACTER_DEFAULTS[character.id];
      early.costume.setStyle(style);
      for (let frame = 0; frame < 19; frame++) {
        early.motion.animate(1 / 60, 2.2);
        late.motion.animate(1 / 60, 2.2);
      }
      late.costume.setStyle(style);
      early.root.updateMatrixWorld(true);
      late.root.updateMatrixWorld(true);
      for (const part of meshes(early.root)) {
        if (!part.name || !part.name.startsWith(character.id)) continue;
        const counterpart = late.root.getObjectByName(part.name);
        assert(counterpart, part.name);
        const distance = part.getWorldPosition(new Vector3()).distanceTo(
          counterpart.getWorldPosition(new Vector3()));
        assert(distance < 1e-5, part.name + ' moved ' + distance);
      }
    } finally { early.motion.dispose(); late.motion.dispose(); }
  }
});

test('visiting the roster repeatedly reuses geometry and preserves other actors', async () => {
  const first = await fixture();
  const other = await fixture();
  try {
    for (const character of CHARACTERS) first.costume.setStyle(CHARACTER_DEFAULTS[character.id]);
    const objects: Object3D[] = [];
    first.root.traverse(object => objects.push(object));
    const original = meshes(other.root);
    for (let round = 0; round < 4; round++) {
      for (const character of CHARACTERS) {
        first.costume.setStyle({ ...CHARACTER_DEFAULTS[character.id], palette: 'wine' });
      }
    }
    const revisited: Object3D[] = [];
    first.root.traverse(object => revisited.push(object));
    assert.deepEqual(revisited, objects);
    assert.deepEqual(meshes(other.root), original);
    assert.equal(other.rig.getObjectByName('Superhero_Female')?.visible, true);
  } finally { first.motion.dispose(); other.motion.dispose(); }
});

test('the floating ghost suppresses ground contacts and switching back restores them', async () => {
  const actor = new ManorActor({ explorer: (await BODY).scene,
    clips: new Map((await CLIPS).animations.map(clip => [clip.name, clip])),
  }, new Scene(), false);
  try {
    const contacts = () => {
      let count = 0;
      for (let frame = 0; frame < 120; frame++) {
        if (actor.animate(1 / 60, 1.4)) count++;
      }
      return count;
    };
    assert(contacts() > 0);
    actor.setStyle(CHARACTER_DEFAULTS['ghost-keeper']);
    assert.equal(contacts(), 0);
    actor.setStyle(CHARACTER_DEFAULTS.bigfoot);
    assert(contacts() > 0);
  } finally { actor.dispose(); }
});
