import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Box3, Group, Mesh, PointLight, Quaternion, Raycaster, Vector3 } from 'three';
import type { BufferAttribute, InterleavedBufferAttribute, Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { DEFAULT_CHARACTER_STYLE, PLAGUE_DOCTOR_STYLE } from '../state/character-style.ts';
import type { CharacterStyle } from '../state/character-style.ts';
import { CharacterMotion } from './character-motion.ts';
import { ExplorerCostume } from './character-costume.ts';

async function installedAsset(name: string) {
  const file = new URL('../../public/assets/manor-3d/' + name + '.glb', import.meta.url);
  const original = await readFile(file);
  const jsonLength = original.readUInt32LE(12);
  const source: unknown = JSON.parse(original.subarray(20, 20 + jsonLength).toString('utf8'));
  assert(source && typeof source === 'object' && 'materials' in source);
  assert(Array.isArray(source.materials));
  // Keep the shipped mesh, skin and clips. Node needs no image decoder for these assertions.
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

const CHARACTER = installedAsset('character');
const ANIMATIONS = installedAsset('ual1');

function namedMesh(root: Object3D, name: string): Mesh {
  const object = root.getObjectByName(name);
  assert(object instanceof Mesh, 'The installed character must contain ' + name);
  return object;
}

function namedObject(root: Object3D, name: string): Object3D {
  const object = root.getObjectByName(name);
  assert(object, 'The installed character must contain ' + name);
  return object;
}

function values(attribute: BufferAttribute | InterleavedBufferAttribute): number[] {
  const result: number[] = [];
  for (let index = 0; index < attribute.count; index++) {
    result.push(attribute.getX(index), attribute.getY(index), attribute.getZ(index));
  }
  return result;
}

async function fixture(spectral = false) {
  const source = await CHARACTER;
  const rig = clone(source.scene);
  const bounds = new Box3().setFromObject(rig);
  const scale = 1.57 / (bounds.max.y - bounds.min.y);
  rig.scale.multiplyScalar(scale);
  rig.position.y -= bounds.min.y * scale;
  const root = new Group();
  root.add(rig);
  const costume = new ExplorerCostume(root, rig, spectral);
  const clips = new Map((await ANIMATIONS).animations.map(clip => [clip.name, clip]));
  const motion = new CharacterMotion(rig, clips, spectral);
  return { root, rig, costume, motion };
}

function visibleMeshes(root: Object3D): Set<Object3D> {
  const meshes = new Set<Object3D>();
  root.traverseVisible(object => { if (object instanceof Mesh) meshes.add(object); });
  return meshes;
}

function visible(object: Object3D): boolean {
  for (let parent: Object3D | null = object; parent; parent = parent.parent) {
    if (!parent.visible) return false;
  }
  return true;
}

test('real character costumes own geometry and colors without mutating another actor', async () => {
  const source = (await CHARACTER).scene;
  const sourceBody = namedMesh(source, 'Superhero_Female');
  const sourceEyes = namedMesh(source, 'Eyes');
  const originalPositions = values(sourceBody.geometry.getAttribute('position'));
  const originalColors = values(sourceBody.geometry.getAttribute('color'));
  const sourceMaterial = sourceBody.material;
  const first = await fixture();
  const second = await fixture();
  try {
    const firstBody = namedMesh(first.rig, 'Superhero_Female');
    const secondBody = namedMesh(second.rig, 'Superhero_Female');
    const secondColors = values(secondBody.geometry.getAttribute('color'));
    assert.notEqual(firstBody.geometry, sourceBody.geometry);
    assert.notEqual(firstBody.geometry, secondBody.geometry);
    assert.notEqual(firstBody.material, secondBody.material);
    assert.notEqual(namedMesh(first.rig, 'Eyes').geometry, sourceEyes.geometry);
    first.costume.setStyle({ ...DEFAULT_CHARACTER_STYLE, palette: 'moss', hat: 'hood' });
    assert.notDeepEqual(values(firstBody.geometry.getAttribute('color')), secondColors);
    assert.deepEqual(values(secondBody.geometry.getAttribute('color')), secondColors);
    assert.deepEqual(values(sourceBody.geometry.getAttribute('position')), originalPositions);
    assert.deepEqual(values(sourceBody.geometry.getAttribute('color')), originalColors);
    assert.equal(sourceBody.material, sourceMaterial);
    assert.equal(sourceEyes.geometry.morphAttributes.position, undefined);
    assert.deepEqual(values(firstBody.geometry.getAttribute('position')), originalPositions);
    const position = firstBody.geometry.getAttribute('position');
    const firstColor = firstBody.geometry.getAttribute('color');
    const secondColor = secondBody.geometry.getAttribute('color');
    let faceVertices = 0;
    for (let index = 0; index < position.count; index++) {
      if (position.getY(index) < 1.6 || Math.abs(position.getX(index)) > 0.08) continue;
      faceVertices++;
      assert.equal(firstColor.getX(index), secondColor.getX(index));
      assert.equal(firstColor.getY(index), secondColor.getY(index));
      assert.equal(firstColor.getZ(index), secondColor.getZ(index));
    }
    assert(faceVertices > 0, 'Palette changes must leave the actual face unchanged');
  } finally {
    first.motion.dispose();
    second.motion.dispose();
  }
});

test('real eye morph closes each eye about its own center before skinning', async () => {
  const actor = await fixture();
  try {
    const eyes = namedMesh(actor.rig, 'Eyes');
    const positions = eyes.geometry.getAttribute('position');
    const target = eyes.geometry.morphAttributes.position?.[0];
    assert(target, 'The installed eye mesh must receive a blink morph');
    for (const sign of [-1, 1]) {
      let min = Infinity;
      let max = -Infinity;
      let targetMin = Infinity;
      let targetMax = -Infinity;
      for (let index = 0; index < positions.count; index++) {
        if (Math.sign(positions.getX(index)) !== sign) continue;
        assert.equal(positions.getX(index), target.getX(index));
        assert.equal(positions.getZ(index), target.getZ(index));
        min = Math.min(min, positions.getY(index));
        max = Math.max(max, positions.getY(index));
        targetMin = Math.min(targetMin, target.getY(index));
        targetMax = Math.max(targetMax, target.getY(index));
      }
      assert(Number.isFinite(min) && max > min);
      assert(targetMin >= min && targetMax <= max);
      assert(targetMax - targetMin < (max - min) * 0.2);
      assert(Math.abs((targetMin + targetMax) - (min + max)) < 0.000001);
    }
  } finally { actor.motion.dispose(); }
});

test('paused gaze stays fixed and reduced motion opens blinking eyes', async () => {
  const actor = await fixture();
  try {
    const eyes = namedMesh(actor.rig, 'Eyes');
    const influences = eyes.morphTargetInfluences;
    assert(influences);
    for (let frame = 0; frame < 600 && (influences[0] ?? 0) < 0.5; frame++) {
      actor.motion.animate(1 / 60, 0);
      actor.costume.update(1 / 60, 0, 0, false, false);
    }
    assert((influences[0] ?? 0) >= 0.5, 'The real eyes should blink during idle');
    const head = namedObject(actor.rig, 'Head');
    const spine = namedObject(actor.rig, 'spine_03');
    const headPose = head.quaternion.toArray();
    const spinePose = spine.quaternion.toArray();
    const blink = influences[0];
    for (let frame = 0; frame < 120; frame++) {
      actor.motion.animate(0, 4.15);
      actor.costume.update(0, 4.15, frame, false, false);
    }
    assert.deepEqual(head.quaternion.toArray(), headPose);
    assert.deepEqual(spine.quaternion.toArray(), spinePose);
    assert.equal(influences[0], blink);
    actor.motion.animate(1 / 60, 0, true);
    actor.costume.update(1 / 60, 0, 0, true, false);
    assert.equal(influences[0], 0);
  } finally { actor.motion.dispose(); }
});

test('wardrobe toggles remove accessories while boots stay attached and visible', async () => {
  const actor = await fixture();
  try {
    const baseline = visibleMeshes(actor.root);
    const styles: CharacterStyle[] = [
      { ...DEFAULT_CHARACTER_STYLE, hat: 'none' },
      { ...DEFAULT_CHARACTER_STYLE, scarf: false },
      { ...DEFAULT_CHARACTER_STYLE, satchel: false },
      { ...DEFAULT_CHARACTER_STYLE, lantern: false },
    ];
    for (const style of styles) {
      actor.costume.setStyle(style);
      const shown = visibleMeshes(actor.root);
      assert(shown.size < baseline.size);
      for (const object of shown) assert(baseline.has(object));
      for (const side of ['l', 'r']) {
        for (const boneName of ['foot_', 'calf_']) {
          const bone = namedObject(actor.rig, boneName + side);
          const bootParts = bone.children.filter(child => child instanceof Mesh);
          assert(bootParts.length > 0, 'Boot parts must be attached to ' + bone.name);
          for (const part of bootParts) assert(visible(part));
        }
      }
      actor.costume.setStyle(DEFAULT_CHARACTER_STYLE);
      assert.deepEqual(visibleMeshes(actor.root), baseline);
    }
    actor.costume.setStyle({ ...DEFAULT_CHARACTER_STYLE, hat: 'hood' });
    const hood = visibleMeshes(actor.root);
    assert([...hood].some(object => !baseline.has(object)));
    assert([...baseline].some(object => !hood.has(object)));
    let light: PointLight | undefined;
    actor.root.traverse(object => { if (object instanceof PointLight) light = object; });
    assert(light && visible(light));
    actor.costume.setStyle({ ...DEFAULT_CHARACTER_STYLE, lantern: false });
    assert(!visible(light));
  } finally { actor.motion.dispose(); }
});

test('installed gaits keep attachments finite and lantern upright', async () => {
  const actor = await fixture();
  try {
    let light: PointLight | undefined;
    actor.root.traverse(object => { if (object instanceof PointLight) light = object; });
    assert(light?.parent);
    const lantern = light.parent;
    const rotation = new Quaternion();
    const up = new Vector3();
    const footPosition = new Vector3();
    const bootPosition = new Vector3();
    for (const gait of ['walk', 'run'] as const) {
      actor.motion.play(gait);
      const speed = gait === 'walk' ? 1.28 : 4.15;
      for (let frame = 0; frame < 150; frame++) {
        const heading = frame / 60;
        actor.root.rotation.y = heading;
        actor.motion.animate(1 / 60, speed);
        actor.costume.update(1 / 60, speed, heading, false, false);
        actor.root.updateMatrixWorld(true);
        actor.root.traverse(object => {
          assert(object.matrixWorld.elements.every(Number.isFinite));
        });
        lantern.getWorldQuaternion(rotation);
        up.set(0, 1, 0).applyQuaternion(rotation);
        assert(up.y > 0.98, 'The lantern must hang down through real arm swings');
        for (const side of ['l', 'r']) {
          const foot = namedObject(actor.rig, 'foot_' + side);
          foot.getWorldPosition(footPosition);
          for (const child of foot.children) {
            if (!(child instanceof Mesh)) continue;
            child.getWorldPosition(bootPosition);
            assert(footPosition.distanceTo(bootPosition) < 0.2);
          }
        }
      }
    }
  } finally { actor.motion.dispose(); }
});


test('plague doctor mask, hat and physician coat are independent parts', async () => {
  const actor = await fixture();
  try {
    actor.costume.setStyle(PLAGUE_DOCTOR_STYLE);
    const mask = namedObject(actor.root, 'physician-mask');
    const brim = namedObject(actor.root, 'physician-wide-brim');
    const topHat = namedObject(actor.root, 'physician-top-hat');
    const coat = namedObject(actor.root, 'physician-coat-part');
    const keeperCoat = namedObject(actor.root, 'keeper-coat-part');
    assert(visible(mask) && visible(brim) && visible(coat));
    assert(!visible(topHat) && !visible(keeperCoat));
    actor.costume.setStyle({ ...PLAGUE_DOCTOR_STYLE, mask: 'none', hat: 'top-hat' });
    assert(!visible(mask) && !visible(brim) && visible(topHat) && visible(coat));
    actor.costume.setStyle({ ...PLAGUE_DOCTOR_STYLE, coat: 'keeper' });
    assert(visible(mask) && visible(brim) && !visible(coat) && visible(keeperCoat));
    actor.costume.setStyle(DEFAULT_CHARACTER_STYLE);
    assert(!visible(mask) && !visible(brim) && !visible(topHat) && !visible(coat));
  } finally { actor.motion.dispose(); }
});

test('doctor choices reuse meshes and preserve skin independently from cloth dye', async () => {
  const actor = await fixture();
  const other = await fixture();
  try {
    const body = namedMesh(actor.rig, 'Superhero_Female');
    const positions = body.geometry.getAttribute('position');
    const colors = body.geometry.getAttribute('color');
    const originalOther = values(namedMesh(other.rig, 'Superhero_Female')
      .geometry.getAttribute('color'));
    const objects = new Set<Object3D>();
    actor.root.traverse(object => objects.add(object));
    actor.costume.setStyle({ ...PLAGUE_DOCTOR_STYLE, skin: 'umber' });
    const skinColors = values(colors);
    actor.costume.setStyle({ ...PLAGUE_DOCTOR_STYLE, skin: 'umber', palette: 'wine' });
    let faceVertices = 0;
    for (let index = 0; index < positions.count; index++) {
      if (positions.getY(index) < 1.6 || Math.abs(positions.getX(index)) > 0.08) continue;
      faceVertices++;
      assert.equal(colors.getX(index), skinColors[index * 3]);
      assert.equal(colors.getY(index), skinColors[index * 3 + 1]);
      assert.equal(colors.getZ(index), skinColors[index * 3 + 2]);
    }
    assert(faceVertices > 0);
    actor.costume.setStyle({ ...PLAGUE_DOCTOR_STYLE, skin: 'porcelain' });
    assert.notDeepEqual(values(colors), skinColors);
    for (let index = 0; index < 100; index++) {
      actor.costume.setStyle(index % 2 === 0 ? DEFAULT_CHARACTER_STYLE : PLAGUE_DOCTOR_STYLE);
    }
    const after = new Set<Object3D>();
    actor.root.traverse(object => after.add(object));
    assert.deepEqual(after, objects, 'Selection must not allocate new scene parts');
    assert.deepEqual(values(namedMesh(other.rig, 'Superhero_Female')
      .geometry.getAttribute('color')), originalOther);
  } finally {
    actor.motion.dispose();
    other.motion.dispose();
  }
});

test('real doctor gait keeps mask on the head and its beak points forward', async () => {
  const actor = await fixture();
  const guide = await fixture(true);
  try {
    actor.costume.setStyle(PLAGUE_DOCTOR_STYLE);
    guide.costume.setStyle(PLAGUE_DOCTOR_STYLE);
    const beak = namedMesh(actor.root, 'physician-beak');
    const guideBeak = namedMesh(guide.root, 'physician-beak');
    assert(!Array.isArray(beak.material) && !Array.isArray(guideBeak.material));
    assert('color' in beak.material && 'color' in guideBeak.material);
    assert.notDeepEqual(beak.material.color, guideBeak.material.color);
    const position = beak.geometry.getAttribute('position');
    const normal = beak.geometry.getAttribute('normal');
    assert(normal.getY(0) > 0, 'Beak surface normals face outwards');
    assert(position.getZ(position.count - 1) > 0.3, 'The hooked beak remains a clear silhouette');
    const mask = namedObject(actor.root, 'physician-mask');
    const original = mask.matrix.toArray();
    const head = namedObject(actor.root, 'Head');
    assert.equal(mask.parent, head);
    for (const gait of ['walk', 'run'] as const) {
      actor.motion.play(gait);
      const speed = gait === 'walk' ? 1.28 : 4.15;
      for (let frame = 0; frame < 90; frame++) {
        actor.motion.animate(1 / 60, speed);
        actor.costume.update(1 / 60, speed, 0, false, false);
        actor.root.updateMatrixWorld(true);
        actor.root.traverseVisible(part => {
          assert(part.matrixWorld.elements.every(Number.isFinite));
        });
        assert.deepEqual(mask.matrix.toArray(), original);
      }
    }
  } finally {
    actor.motion.dispose();
    guide.motion.dispose();
  }
});


test('physician shell covers the real cheeks from front and side views', async () => {
  const actor = await fixture();
  try {
    actor.costume.setStyle(PLAGUE_DOCTOR_STYLE);
    actor.root.updateMatrixWorld(true);
    const body = namedMesh(actor.root, 'Superhero_Female');
    const shell = namedMesh(actor.root, 'physician-face-shell');
    const probes = [
      { origin: new Vector3(0.065, 1.43, 2), direction: new Vector3(0, 0, -1) },
      { origin: new Vector3(-0.065, 1.43, 2), direction: new Vector3(0, 0, -1) },
      { origin: new Vector3(2, 1.43, 0.04), direction: new Vector3(-1, 0, 0) },
      { origin: new Vector3(-2, 1.43, 0.04), direction: new Vector3(1, 0, 0) },
    ];
    for (const probe of probes) {
      const ray = new Raycaster(probe.origin, probe.direction);
      const hits = ray.intersectObjects([body, shell]);
      assert.equal(hits[0]?.object, shell, 'The mask must sit outside the real cheek');
    }
  } finally { actor.motion.dispose(); }
});
