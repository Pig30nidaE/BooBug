import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';
import { Box3, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import type { Object3D } from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { clone } from 'three/addons/utils/SkeletonUtils.js';
import { CHARACTER_CATALOG, CHARACTER_DEFAULTS, CHARACTER_SKINS }
  from '../state/character-style.ts';
import type { CharacterId } from '../state/character-style.ts';
import { FigureRig } from './character-figure.ts';
import { CharacterMotion } from './character-motion.ts';
import { createNatureFigure } from './nature-figures.ts';

const IDENTITIES: readonly CharacterId[] = [
  'bigfoot', 'pumpkin-scarecrow', 'werewolf-gardener', 'swamp-collector',
];

async function installedAsset(name: string) {
  const original = await readFile(new URL('../../public/assets/manor-3d/' + name + '.glb',
    import.meta.url));
  const jsonLength = original.readUInt32LE(12);
  const source: unknown = JSON.parse(original.subarray(20, 20 + jsonLength).toString('utf8'));
  assert(source && typeof source === 'object' && 'materials' in source);
  assert(Array.isArray(source.materials));
  // Preserve shipped vertices, skeleton and clips; Node does not decode texture images.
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

async function rigFixture() {
  const source = (await CHARACTER).scene;
  const rig = clone(source);
  const bounds = new Box3().setFromObject(rig);
  const scale = 1.57 / (bounds.max.y - bounds.min.y);
  rig.scale.multiplyScalar(scale);
  rig.position.y -= bounds.min.y * scale;
  rig.traverse(object => { if (object instanceof Mesh) object.visible = false; });
  const root = new Group();
  root.add(rig);
  const figureRig = new FigureRig(root, rig);
  const clips = new Map((await ANIMATIONS).animations.map(clip => [clip.name, clip]));
  return { root, rig, figureRig, clips };
}

async function fixture(id: CharacterId, spectral = false) {
  const actor = await rigFixture();
  const figure = createNatureFigure(id, actor.figureRig, spectral);
  assert(figure);
  figure.setStyle({ ...CHARACTER_DEFAULTS[id], coat: 'none', hat: 'none',
    scarf: false, satchel: false });
  figure.setVisible(true);
  actor.root.updateMatrixWorld(true);
  return { ...actor, figure };
}

function named(root: Object3D, name: string): Object3D {
  const object = root.getObjectByName(name);
  assert(object, 'Missing generated part: ' + name);
  return object;
}

function material(object: Object3D): MeshStandardMaterial {
  assert(object instanceof Mesh);
  assert(object.material instanceof MeshStandardMaterial);
  return object.material;
}

function shown(root: Object3D): Mesh[] {
  const result: Mesh[] = [];
  root.traverseVisible(object => { if (object instanceof Mesh) result.push(object); });
  return result;
}

function geometryResources(root: Object3D): Set<unknown> {
  const result = new Set<unknown>();
  root.traverse(object => {
    result.add(object);
    if (object instanceof Mesh) {
      result.add(object.geometry);
      result.add(object.material);
      result.add(object.geometry.getAttribute('position'));
    }
  });
  return result;
}

test('nature figures build distinct full bodies on the installed skeleton', async () => {
  const headWidths: number[] = [];
  for (const id of IDENTITIES) {
    const actor = await fixture(id);
    const head = named(actor.root, id + '-head');
    assert.equal(head.parent?.name, 'Head');
    const bounds = new Box3().setFromObject(head);
    headWidths.push(bounds.max.x - bounds.min.x);
    assert(bounds.max.y > 1.6 && bounds.max.y < 1.8, id + ' head height');
    assert(shown(actor.root).length > 30, id + ' complete body');
    for (const side of ['l', 'r']) {
      const foot = named(actor.root, id + '-foot-' + side);
      assert.equal(foot.parent?.name, 'foot_' + side);
      assert(Math.abs(new Box3().setFromObject(foot).min.y) < 0.001, id + ' sole on ground');
      assert.equal(named(actor.root, id + '-hand-' + side).parent?.name, 'hand_' + side);
      named(actor.root, id + '-upper-arm-' + side);
      named(actor.root, id + '-thigh-' + side);
    }
    for (const object of shown(actor.root)) {
      const positions = object.geometry.getAttribute('position');
      for (let index = 0; index < positions.count; index++) {
        assert(Number.isFinite(positions.getX(index)) && Number.isFinite(positions.getY(index)) &&
          Number.isFinite(positions.getZ(index)), id + ' finite vertices');
      }
    }
    actor.figure.setVisible(false);
    assert.equal(shown(actor.root).length, 0, id + ' fully hides');
  }
  assert.equal(new Set(headWidths.map(width => width.toFixed(3))).size, 4);
  const actor = await rigFixture();
  assert.equal(createNatureFigure('plague-doctor', actor.figureRig, false), null);
});

test('eyes remain in front of real creature faces instead of buried in the head', async () => {
  const eyes = [
    { id: 'bigfoot', y: 1.552, x: 0.071 },
    { id: 'pumpkin-scarecrow', y: 1.545, x: 0.078 },
    { id: 'werewolf-gardener', y: 1.542, x: 0.069 },
    { id: 'swamp-collector', y: 1.605, x: 0.132 },
  ] satisfies { id: CharacterId; y: number; x: number }[];
  for (const entry of eyes) {
    const actor = await fixture(entry.id);
    const ray = new Raycaster(new Vector3(entry.x, entry.y, 2), new Vector3(0, 0, -1));
    const hit = ray.intersectObjects(shown(actor.root), false)[0];
    assert(hit, entry.id + ' face ray');
    assert.equal(hit.object.parent?.name, entry.id + '-eye-1', entry.id + ' visible eye');
  }
});

test('bigfoot has broad limb masses and swamp feet keep articulated toe webs', async () => {
  const bigfoot = await fixture('bigfoot');
  const head = new Box3().setFromObject(named(bigfoot.root, 'bigfoot-head'));
  const headWidth = head.max.x - head.min.x;
  for (const side of ['l', 'r']) {
    const foot = new Box3().setFromObject(named(bigfoot.root, 'bigfoot-foot-' + side));
    const thigh = new Box3().setFromObject(named(bigfoot.root, 'bigfoot-thigh-mass-' + side));
    assert(foot.max.x - foot.min.x > headWidth * 0.65, 'Broad feet carry the heavy body');
    assert(thigh.max.x - thigh.min.x > headWidth * 0.7, 'Thighs are not narrow human tubes');
    assert.equal(named(bigfoot.root, 'bigfoot-calf-fur-' + side + '0').parent?.name,
      'calf_' + side);
  }
  const haunches = new Box3().setFromObject(named(bigfoot.root, 'bigfoot-haunches'));
  assert(haunches.min.y < 0.66, 'Low body mass shortens the visible leg proportion');
  const swamp = await fixture('swamp-collector');
  for (const side of ['l', 'r']) {
    const web = named(swamp.root, 'swamp-collector-foot-web-' + side);
    assert.equal(web.parent?.name, 'foot_' + side);
    assert(new Box3().setFromObject(web).min.y > 0, 'Webbing stays above the ground');
    for (let digit = -1; digit <= 1; digit++) {
      const toe = named(swamp.root, 'swamp-collector-toe-pad-' + side + digit);
      assert(Math.abs(new Box3().setFromObject(toe).min.y) < 0.001);
    }
  }
});

test('real walk and run clips move creature limbs while attachments stay finite', async () => {
  for (const id of IDENTITIES) {
    const actor = await fixture(id);
    const hand = named(actor.root, id + '-hand-l');
    const foot = named(actor.root, id + '-foot-r');
    const motion = new CharacterMotion(actor.rig, actor.clips, false);
    const initialHand = hand.getWorldPosition(new Vector3());
    const initialFoot = foot.getWorldPosition(new Vector3());
    let handTravel = 0;
    let footTravel = 0;
    try {
      for (let frame = 0; frame < 120; frame++) {
        const speed = frame < 60 ? 1.4 : 4.15;
        motion.animate(1 / 60, speed);
        actor.figure.update(frame / 60, speed, false, false);
        actor.root.updateMatrixWorld(true);
        handTravel = Math.max(handTravel, hand.getWorldPosition(new Vector3())
          .distanceTo(initialHand));
        footTravel = Math.max(footTravel, foot.getWorldPosition(new Vector3())
          .distanceTo(initialFoot));
        actor.root.traverse(object => {
          assert(object.matrixWorld.elements.every(Number.isFinite), id + ' finite pose');
        });
      }
      assert(handTravel > 0.08 && footTravel > 0.12, id + ' actual gait movement');
    } finally { motion.dispose(); }
  }
});

test('clothing and skin swaps reuse geometry and never recolor another creature', async () => {
  for (const id of IDENTITIES) {
    const actor = await fixture(id);
    const other = await fixture(id);
    const before = geometryResources(actor.root);
    const otherHead = material(named(other.root, id + '-head'));
    const otherColor = otherHead.color.getHex();
    for (let cycle = 0; cycle < 60; cycle++) {
      for (const skin of CHARACTER_CATALOG[id].skins) {
        for (const coat of CHARACTER_CATALOG[id].coats) {
          actor.figure.setStyle({ ...CHARACTER_DEFAULTS[id], skin, coat });
          actor.figure.update(cycle / 10, 1.4, false, false);
          assert.equal(material(named(actor.root, id + '-head')).color.getHex(),
            CHARACTER_SKINS[skin].color);
          assert.equal(otherHead.color.getHex(), otherColor);
        }
      }
    }
    assert.deepEqual(geometryResources(actor.root), before, id + ' bounded resources');
    for (const coat of CHARACTER_CATALOG[id].coats) {
      actor.figure.setStyle({ ...CHARACTER_DEFAULTS[id], coat });
      const garments = shown(actor.root).filter(object =>
        CHARACTER_CATALOG[id].coats.some(kind => kind !== 'none' &&
          object.name.startsWith(id + '-' + kind + '-') &&
          /-(bodice|bib|hem|skirt)$/.test(object.name)));
      if (coat === 'none') assert.equal(garments.length, 0);
      else assert(garments.length > 0, id + ' garment ' + coat);
    }
  }
});

test('creating a body during motion uses captured bind transforms', async () => {
  const first = await fixture('werewolf-gardener');
  const late = await rigFixture();
  const firstMotion = new CharacterMotion(first.rig, first.clips, false);
  const lateMotion = new CharacterMotion(late.rig, late.clips, false);
  try {
    for (let frame = 0; frame < 31; frame++) {
      firstMotion.animate(1 / 60, 4.15);
      lateMotion.animate(1 / 60, 4.15);
    }
    const lateFigure = createNatureFigure('werewolf-gardener', late.figureRig, false);
    assert(lateFigure);
    lateFigure.setStyle(CHARACTER_DEFAULTS['werewolf-gardener']);
    lateFigure.setVisible(true);
    first.root.updateMatrixWorld(true);
    late.root.updateMatrixWorld(true);
    for (const suffix of ['head', 'hand-l', 'foot-r', 'muzzle', 'tail']) {
      const name = 'werewolf-gardener-' + suffix;
      const before = named(first.root, name).matrixWorld.elements;
      const after = named(late.root, name).matrixWorld.elements;
      for (let index = 0; index < 16; index++) {
        assert(Math.abs((before[index] ?? 0) - (after[index] ?? 0)) < 0.000001,
          name + ' stable mount');
      }
    }
  } finally {
    firstMotion.dispose();
    lateMotion.dispose();
  }
});

test('reduced motion restores open eyes and still appendages; guide stays distinct', async () => {
  const actor = await fixture('werewolf-gardener');
  const guide = await fixture('werewolf-gardener', true);
  const tail = named(actor.root, 'werewolf-gardener-tail');
  const eye = named(actor.root, 'werewolf-gardener-eye-1');
  const rest = tail.quaternion.clone();
  const height = eye.scale.y;
  actor.figure.update(4.61, 1.4, false, false);
  assert(eye.scale.y < height * 0.1);
  assert(tail.quaternion.angleTo(rest) > 0.001);
  actor.figure.update(4.61, 1.4, true, false);
  assert.equal(eye.scale.y, height);
  assert(tail.quaternion.angleTo(rest) < 0.000001);
  assert.notEqual(material(named(actor.root, 'werewolf-gardener-head')).color.getHex(),
    material(named(guide.root, 'werewolf-gardener-head')).color.getHex());
});
