import {
  BufferAttribute, BufferGeometry, CylinderGeometry, DoubleSide, Group, LatheGeometry,
  TorusGeometry, Vector2,
} from 'three';
import type { Mesh } from 'three';
import type { CharacterId, CharacterStyle } from '../state/character-style.ts';
import { FigureKit } from './character-figure.ts';
import type { CharacterFigure, FigureFit, FigureRig } from './character-figure.ts';
import { mesh } from './character-geometry.ts';
import {
  CRAFTED_SIDES, craftedBar, craftedBox, craftedClothing, craftedCurve, craftedFeet,
  craftedFingers, craftedLimbs,
} from './crafted-shapes.ts';

interface FlowingHem {
  mesh: Mesh;
  positions: BufferAttribute;
  rest: Float32Array;
}

class CraftedFigure extends FigureKit {
  winding: Group | null = null;
  hem: FlowingHem | null = null;
  private shown = false;

  override setVisible(visible: boolean): void {
    this.shown = visible;
    super.setVisible(visible);
  }

  override setStyle(style: CharacterStyle): void {
    super.setStyle(style);
    if (this.id !== 'ghost-keeper') return;
    this.skin.transparent = true;
    this.skin.opacity = this.spectral ? 0.7 : 0.88;
    this.skin.depthWrite = false;
    this.skin.side = DoubleSide;
    this.skin.emissive.copy(this.skin.color);
    this.skin.emissiveIntensity = 0.34;
    this.shadow.transparent = true;
    this.shadow.opacity = 0.7;
    this.shadow.depthWrite = false;
    this.shadow.emissive.copy(this.shadow.color);
    this.shadow.emissiveIntensity = 0.22;
  }

  override update(time: number, speed: number, reduced: boolean, acting: boolean): void {
    if (!this.shown) return;
    super.update(time, speed, reduced, acting);
    if (this.winding) this.winding.rotation.z = reduced ? 0 : time * 0.7;
    const hem = this.hem;
    if (!hem) return;
    for (let index = 0; index < hem.positions.count; index++) {
      const offset = index * 3;
      const x = hem.rest[offset] ?? 0;
      const y = hem.rest[offset + 1] ?? 0;
      const z = hem.rest[offset + 2] ?? 0;
      const weight = Math.max(0, (0.2 - y) / 0.8);
      const flutter = reduced ? 0 : Math.sin(time * 2.1 + index * 0.37) * weight * 0.018;
      hem.positions.setXYZ(index, x + flutter * 0.35, y + flutter, z + flutter * 0.5);
    }
    hem.positions.needsUpdate = true;
  }
}

function windingKey(kit: CraftedFigure): void {
  const holder = new Group();
  const key = new Group();
  key.name = kit.id + '-winding-key';
  const stem = mesh(new CylinderGeometry(0.013, 0.013, 0.11, 8), kit.metal);
  stem.rotation.x = Math.PI / 2;
  stem.position.z = -0.045;
  key.add(stem);
  for (const sign of [-1, 1]) {
    const wing = mesh(new TorusGeometry(0.047, 0.012, 6, 16), kit.metal);
    wing.position.set(sign * 0.052, 0, -0.105);
    wing.scale.y = 0.8;
    key.add(wing);
  }
  holder.add(key);
  kit.part(holder, 'spine_03', 0, 1.17, -0.11);
  kit.winding = key;
}

function createClockwork(rig: FigureRig, spectral: boolean): CraftedFigure {
  const kit = new CraftedFigure('clockwork-doll', rig, spectral);
  const fit: FigureFit = {
    halfWidth: 0.145, depth: 0.115, top: 1.29, waist: 0.94, hem: 0.57,
    headY: 1.48, headRadius: 0.125, hatY: 1.61,
  };
  const torso = mesh(new LatheGeometry([
    new Vector2(0.085, -0.17), new Vector2(0.095, -0.1), new Vector2(0.142, 0.075),
    new Vector2(0.105, 0.14), new Vector2(0.055, 0.17),
  ], 18), kit.skin);
  torso.name = kit.id + '-chest-shell';
  torso.scale.z = 0.72;
  kit.part(torso, 'spine_03', 0, 1.105, 0);
  kit.ellipsoid('pelvis', 'pelvis', [0, 0.865, -0.025], [0.12, 0.09, 0.09]);
  kit.joint('spine_01', 0.07, kit.metal);
  kit.link('neck-spindle', 'neck_01', 'Head', 0.034, 0.034, kit.metal);
  craftedLimbs(kit, 0.043, true);
  craftedFingers(kit, 0.009);
  craftedFeet(kit, 0.055, kit.shadow);
  const face = mesh(new LatheGeometry([
    new Vector2(0.025, -0.145), new Vector2(0.068, -0.12), new Vector2(0.103, -0.05),
    new Vector2(0.112, 0.025), new Vector2(0.103, 0.105), new Vector2(0.07, 0.14),
    new Vector2(0, 0.15),
  ], 22), kit.skin);
  face.name = kit.id + '-porcelain-face';
  face.scale.z = 0.86;
  kit.part(face, 'Head', 0, 1.48, 0.004);
  kit.ellipsoid('nose', 'Head', [0, 1.465, 0.099], [0.016, 0.03, 0.022]);
  for (const sign of [-1, 1]) {
    kit.ellipsoid('eye-' + sign, 'Head', [0.045 * sign, 1.501, 0.095],
      [0.026, 0.011, 0.007], kit.eye);
    kit.ellipsoid('eye-pin-' + sign, 'Head', [0.045 * sign, 1.501, 0.102],
      [0.008, 0.008, 0.003], kit.metal);
    craftedCurve(kit, 'brow-' + sign, 'Head', [
      [0.022 * sign, 1.523, 0.091], [0.046 * sign, 1.53, 0.087],
      [0.067 * sign, 1.523, 0.078],
    ], 0.0035, kit.eye);
    kit.ellipsoid('ear-hinge-' + sign, 'Head', [0.112 * sign, 1.476, 0],
      [0.018, 0.027, 0.025], kit.metal);
    craftedCurve(kit, 'paint-' + sign, 'Head', [
      [0.048 * sign, 1.484, 0.102], [0.053 * sign, 1.465, 0.095],
      [0.055 * sign, 1.45, 0.088],
    ], 0.003, kit.shadow);
  }
  craftedCurve(kit, 'mouth', 'Head', [
    [-0.024, 1.415, 0.079], [0, 1.411, 0.09], [0.024, 1.415, 0.079],
  ], 0.003, kit.eye);
  const gear = mesh(new TorusGeometry(0.038, 0.007, 6, 20), kit.metal);
  gear.name = kit.id + '-chest-gear';
  kit.part(gear, 'spine_03', 0, 1.155, 0.106);
  for (let tooth = 0; tooth < 10; tooth++) {
    const angle = tooth * Math.PI / 5;
    const object = craftedBox(kit, 'gear-tooth-' + tooth, 'spine_03',
      [Math.sin(angle) * 0.043, 1.155 + Math.cos(angle) * 0.043, 0.106],
      [0.01, 0.013, 0.012], kit.metal);
    object.rotateZ(-angle);
  }
  kit.ellipsoid('gear-axle', 'spine_03', [0, 1.155, 0.11], [0.009, 0.009, 0.009],
    kit.eye);
  windingKey(kit);
  craftedClothing(kit, fit, 'waistcoat', 'tailcoat');
  return kit;
}

function createStitched(rig: FigureRig, spectral: boolean): CraftedFigure {
  const kit = new CraftedFigure('stitched-doll', rig, spectral);
  const fit: FigureFit = {
    halfWidth: 0.19, depth: 0.135, top: 1.29, waist: 0.94, hem: 0.65,
    headY: 1.47, headRadius: 0.17, hatY: 1.62,
  };
  kit.ellipsoid('cloth-head', 'Head', [0, 1.47, 0], [0.17, 0.18, 0.135]);
  kit.ellipsoid('stuffed-chest', 'spine_03', [0, 1.105, -0.006], [0.18, 0.19, 0.12]);
  kit.ellipsoid('stuffed-belly', 'pelvis', [0, 0.875, -0.023], [0.145, 0.145, 0.105]);
  kit.link('cloth-neck', 'neck_01', 'Head', 0.055, 0.055);
  craftedLimbs(kit, 0.058);
  craftedFeet(kit, 0.071);
  for (const side of CRAFTED_SIDES) {
    const hand = rig.position('hand_' + side);
    const sign = side === 'l' ? 1 : -1;
    kit.ellipsoid('mitten-' + side, 'hand_' + side,
      [hand.x + sign * 0.079, hand.y, hand.z], [0.062, 0.032, 0.042]);
    kit.ellipsoid('thumb-' + side, 'hand_' + side,
      [hand.x + sign * 0.048, hand.y - 0.025, hand.z + 0.035],
      [0.027, 0.025, 0.02]);
    const button = mesh(new CylinderGeometry(0.028, 0.028, 0.012, 16), kit.shadow);
    button.rotation.x = Math.PI / 2;
    button.name = kit.id + '-button-eye-' + side;
    kit.part(button, 'Head', sign * 0.064, 1.492, 0.126);
    for (const offset of [-1, 1]) {
      craftedBar(kit, 'button-thread-' + side + offset, 'Head',
        [sign * 0.064 - 0.01, 1.492 + offset * 0.008, 0.135],
        [sign * 0.064 + 0.01, 1.492 - offset * 0.008, 0.135], 0.0028, kit.accent);
    }
  }
  craftedCurve(kit, 'smile-seam', 'Head', [
    [-0.068, 1.427, 0.116], [-0.035, 1.408, 0.126], [0, 1.401, 0.13],
    [0.035, 1.408, 0.126], [0.068, 1.427, 0.116],
  ], 0.0033, kit.shadow);
  for (let stitch = -3; stitch <= 3; stitch++) {
    const x = stitch * 0.018;
    const y = 1.402 + Math.abs(stitch) * 0.006;
    craftedBar(kit, 'mouth-stitch-' + stitch, 'Head',
      [x - 0.003, y - 0.008, 0.132], [x + 0.003, y + 0.008, 0.132],
      0.0025, kit.accent);
  }
  craftedCurve(kit, 'head-seam', 'Head', [
    [-0.1, 1.59, 0.075], [-0.078, 1.61, 0.065], [-0.044, 1.635, 0.044],
    [0, 1.648, 0.018], [0.04, 1.64, -0.035],
  ], 0.0035, kit.shadow);
  craftedCurve(kit, 'body-seam', 'spine_03', [
    [-0.013, 0.94, 0.078], [0.007, 1.03, 0.115], [-0.008, 1.12, 0.117],
    [0.013, 1.21, 0.093],
  ], 0.003, kit.shadow);
  for (let stitch = 0; stitch < 7; stitch++) {
    const y = 0.965 + stitch * 0.035;
    const z = y < 1.02 ? 0.106 : y > 1.18 ? 0.105 : 0.12;
    craftedBar(kit, 'body-stitch-' + stitch, 'spine_03',
      [-0.012, y - 0.005, z], [0.016, y + 0.005, z], 0.0024, kit.accent);
  }
  const patch = craftedBox(kit, 'cheek-patch', 'Head',
    [0.118, 1.43, 0.085], [0.05, 0.055, 0.009], kit.shadow);
  patch.rotateY(0.65);
  craftedBox(kit, 'knee-patch', 'calf_l', [0.0985, 0.43, 0.025],
    [0.055, 0.075, 0.009], kit.shadow);
  for (let index = 0; index < 4; index++) {
    const y = 0.405 + index * 0.016;
    craftedBar(kit, 'patch-stitch-' + index, 'calf_l',
      [0.068, y - 0.003, 0.031], [0.079, y + 0.003, 0.031], 0.0022, kit.accent);
  }
  craftedClothing(kit, fit, 'patchwork', 'waistcoat');
  return kit;
}

function skeletonSkull(kit: CraftedFigure): void {
  kit.ellipsoid('cranium', 'Head', [0, 1.497, -0.025], [0.127, 0.135, 0.105]);
  kit.ellipsoid('brow-bridge', 'Head', [0, 1.507, 0.065], [0.1, 0.034, 0.035]);
  kit.ellipsoid('mouth-cavity', 'Head', [0, 1.408, 0.075], [0.063, 0.032, 0.024],
    kit.eye);
  for (const sign of [-1, 1]) {
    kit.ellipsoid('eye-socket-' + sign, 'Head', [sign * 0.05, 1.481, 0.075],
      [0.037, 0.035, 0.027], kit.eye);
    craftedCurve(kit, 'orbital-bone-' + sign, 'Head', [
      [sign * 0.018, 1.479, 0.094], [sign * 0.028, 1.511, 0.095],
      [sign * 0.06, 1.52, 0.089], [sign * 0.089, 1.492, 0.073],
      [sign * 0.073, 1.454, 0.081],
    ], 0.009);
    kit.ellipsoid('cheekbone-' + sign, 'Head', [sign * 0.087, 1.439, 0.047],
      [0.024, 0.033, 0.027]);
    kit.ellipsoid('socket-light-' + sign, 'Head', [sign * 0.05, 1.479, 0.101],
      [0.009, 0.011, 0.004], kit.accent);
  }
  craftedCurve(kit, 'mandible', 'Head', [
    [-0.091, 1.442, 0.018], [-0.081, 1.392, 0.038], [-0.045, 1.375, 0.072],
    [0, 1.371, 0.086], [0.045, 1.375, 0.072], [0.081, 1.392, 0.038],
    [0.091, 1.442, 0.018],
  ], 0.014);
  for (let tooth = 0; tooth < 8; tooth++) {
    const x = (tooth - 3.5) * 0.012;
    const z = 0.098 - Math.abs(x) * 0.2;
    craftedBox(kit, 'upper-tooth-' + tooth, 'Head', [x, 1.419, z],
      [0.01, 0.022, 0.013]);
    craftedBox(kit, 'lower-tooth-' + tooth, 'Head', [x, 1.392, z],
      [0.009, 0.018, 0.012]);
  }
  const nose = new BufferGeometry();
  nose.setAttribute('position', new BufferAttribute(new Float32Array([
    0, 0.019, 0, -0.015, -0.015, 0, 0.015, -0.015, 0,
  ]), 3));
  nose.computeVertexNormals();
  const cavity = mesh(nose, kit.eye);
  cavity.name = kit.id + '-nasal-cavity';
  kit.part(cavity, 'Head', 0, 1.452, 0.102);
}

function skeletonLimbs(kit: CraftedFigure): void {
  for (const side of CRAFTED_SIDES) {
    kit.link('humerus-' + side, 'upperarm_' + side, 'lowerarm_' + side, 0.024, 0.019);
    kit.link('femur-' + side, 'thigh_' + side, 'calf_' + side, 0.031, 0.025);
    for (const bones of [['lowerarm', 'hand'], ['calf', 'foot']]) {
      const fromName = bones[0] + '_' + side;
      const toName = bones[1] + '_' + side;
      const from = kit.rig.position(fromName);
      const to = kit.rig.position(toName);
      for (const sign of [-1, 1]) {
        craftedBar(kit, bones[0] + '-bone-' + side + sign, fromName,
          [from.x, from.y, from.z + sign * 0.015],
          [to.x, to.y, to.z + sign * 0.012], 0.011);
      }
    }
    for (const bone of ['upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot']) {
      kit.joint(bone + '_' + side, bone === 'hand' ? 0.022 : 0.032);
    }
    const hand = kit.rig.position('hand_' + side);
    const sign = side === 'l' ? 1 : -1;
    for (let finger = 0; finger < 4; finger++) {
      craftedBar(kit, 'metacarpal-' + side + finger, 'hand_' + side,
        [hand.x, hand.y, hand.z + 0.023 - finger * 0.017],
        [hand.x + sign * 0.075, hand.y, hand.z + 0.023 - finger * 0.017], 0.007);
    }
    const foot = kit.rig.position('foot_' + side);
    kit.ellipsoid('heel-' + side, 'foot_' + side,
      [foot.x, 0.044, -0.041], [0.036, 0.044, 0.051]);
    for (let toe = 0; toe < 5; toe++) {
      const x = foot.x + (toe - 2) * 0.015;
      craftedBar(kit, 'foot-bone-' + side + toe, 'foot_' + side,
        [x, 0.039, -0.02], [x, 0.024, 0.105 - toe * 0.009], 0.009);
      kit.ellipsoid('toe-' + side + toe, 'ball_' + side,
        [x, 0.023, 0.12 - toe * 0.009], [0.01, 0.012, 0.02]);
    }
  }
  craftedFingers(kit, 0.008);
}

function createSkeleton(rig: FigureRig, spectral: boolean): CraftedFigure {
  const kit = new CraftedFigure('skeleton-butler', rig, spectral);
  const fit: FigureFit = {
    halfWidth: 0.16, depth: 0.12, top: 1.29, waist: 0.94, hem: 0.57,
    headY: 1.497, headRadius: 0.13, hatY: 1.61,
  };
  skeletonSkull(kit);
  skeletonLimbs(kit);
  for (let vertebra = 0; vertebra < 12; vertebra++) {
    const y = 0.9 + vertebra * 0.037;
    const bone = vertebra < 3 ? 'spine_01' : vertebra < 6 ? 'spine_02' : 'spine_03';
    kit.ellipsoid('vertebra-' + vertebra, bone, [0, y, -0.075], [0.026, 0.014, 0.022]);
    craftedBox(kit, 'spine-process-' + vertebra, bone,
      [0, y, -0.103], [0.014, 0.012, 0.038]);
  }
  kit.link('neck', 'neck_01', 'Head', 0.024, 0.027);
  for (const sign of [-1, 1]) {
    for (let rib = 0; rib < 5; rib++) {
      const y = 1.22 - rib * 0.041;
      const width = 0.12 + Math.sin(rib / 4 * Math.PI) * 0.025;
      craftedCurve(kit, 'rib-' + sign + '-' + rib, 'spine_03', [
        [0, y, -0.078], [sign * width * 0.7, y + 0.012, -0.086],
        [sign * width, y - 0.006, -0.012], [sign * width * 0.76, y - 0.027, 0.075],
        [sign * 0.016, y - 0.022, 0.091],
      ], 0.009);
    }
    craftedCurve(kit, 'clavicle-' + sign, 'spine_03', [
      [0, 1.263, 0.058], [sign * 0.072, 1.275, 0.025],
      [sign * 0.134, 1.262, -0.036],
    ], 0.013);
    const pelvis = mesh(new TorusGeometry(0.055, 0.013, 7, 15), kit.skin);
    pelvis.name = kit.id + '-pelvis-ring-' + sign;
    pelvis.scale.set(0.85, 1.2, 1);
    kit.part(pelvis, 'pelvis', sign * 0.066, 0.853, -0.024);
    kit.ellipsoid('ilium-' + sign, 'pelvis', [sign * 0.09, 0.9, -0.034],
      [0.042, 0.055, 0.016]);
  }
  craftedBar(kit, 'sternum', 'spine_03', [0, 1.237, 0.092],
    [0, 1.035, 0.092], 0.012);
  craftedClothing(kit, fit, 'tailcoat', 'waistcoat');
  return kit;
}

function ghostHem(kit: CraftedFigure): void {
  const sections = 24;
  const rings = [
    [0.13, 0.22], [0.225, 0.12], [0.19, -0.12], [0.195, -0.37], [0.24, -0.58],
  ];
  const vertices: number[] = [];
  const indices: number[] = [];
  for (let ring = 0; ring < rings.length; ring++) {
    const radius = rings[ring]?.[0] ?? 0;
    const y = rings[ring]?.[1] ?? 0;
    for (let side = 0; side <= sections; side++) {
      const angle = side / sections * Math.PI * 2;
      const tail = ring === rings.length - 1
        ? Math.pow((Math.cos(angle * 3) + 1) / 2, 4) * 0.15 : 0;
      vertices.push(Math.cos(angle) * radius, y - tail, Math.sin(angle) * radius * 0.65);
      if (ring === rings.length - 1 || side === sections) continue;
      const a = ring * (sections + 1) + side;
      const b = a + sections + 1;
      indices.push(a, b + 1, b, a, a + 1, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  const positions = new BufferAttribute(new Float32Array(vertices), 3);
  geometry.setAttribute('position', positions);
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  const object = mesh(geometry, kit.skin);
  object.name = kit.id + '-floating-hem';
  object.castShadow = false;
  kit.part(object, 'spine_03', 0, 1.1, 0);
  kit.hem = { mesh: object, positions, rest: new Float32Array(positions.array) };
}

function createGhost(rig: FigureRig, spectral: boolean): CraftedFigure {
  const kit = new CraftedFigure('ghost-keeper', rig, spectral);
  const fit: FigureFit = {
    halfWidth: 0.23, depth: 0.155, top: 1.32, waist: 0.94, hem: 0.48,
    headY: 1.47, headRadius: 0.14, hatY: 1.62,
  };
  ghostHem(kit);
  const head = kit.ellipsoid('spirit-face', 'Head', [0, 1.47, 0], [0.13, 0.18, 0.105]);
  head.castShadow = false;
  kit.ellipsoid('neck-wisp', 'neck_01', [0, 1.325, -0.015], [0.068, 0.075, 0.065]);
  for (const sign of [-1, 1]) {
    kit.ellipsoid('eye-hollow-' + sign, 'Head', [sign * 0.044, 1.49, 0.097],
      [0.025, 0.034, 0.008], kit.shadow);
    kit.ellipsoid('eye-light-' + sign, 'Head', [sign * 0.044, 1.496, 0.106],
      [0.009, 0.013, 0.003], kit.accent);
  }
  kit.ellipsoid('whisper', 'Head', [0, 1.414, 0.098], [0.013, 0.019, 0.005], kit.shadow);
  for (const side of CRAFTED_SIDES) {
    const hand = rig.position('hand_' + side);
    const sign = side === 'l' ? 1 : -1;
    const palm = kit.ellipsoid('floating-hand-' + side, 'hand_' + side,
      [hand.x + sign * 0.045, hand.y, hand.z], [0.06, 0.028, 0.037]);
    palm.castShadow = false;
    const cuff = mesh(new CylinderGeometry(0.008, 0.031, 0.13, 10), kit.skin);
    cuff.name = kit.id + '-wrist-wisp-' + side;
    cuff.rotation.z = sign * Math.PI / 2;
    cuff.castShadow = false;
    kit.part(cuff, 'hand_' + side, hand.x - sign * 0.04, hand.y, hand.z);
    for (let finger = 0; finger < 3; finger++) {
      kit.ellipsoid('spirit-finger-' + side + finger, 'hand_' + side,
        [hand.x + sign * (0.102 + (finger === 1 ? 0.008 : 0)), hand.y,
          hand.z + (finger - 1) * 0.021], [0.039, 0.013, 0.012]);
    }
    kit.ellipsoid('spirit-thumb-' + side, 'hand_' + side,
      [hand.x + sign * 0.046, hand.y - 0.02, hand.z + 0.039], [0.027, 0.015, 0.016]);
  }
  craftedClothing(kit, fit, 'ghost-shroud', 'scholar');
  return kit;
}

export function createCraftedFigure(id: CharacterId, rig: FigureRig,
  spectral: boolean): CharacterFigure | null {
  switch (id) {
    case 'clockwork-doll': return createClockwork(rig, spectral);
    case 'stitched-doll': return createStitched(rig, spectral);
    case 'skeleton-butler': return createSkeleton(rig, spectral);
    case 'ghost-keeper': return createGhost(rig, spectral);
    default: return null;
  }
}
