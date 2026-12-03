import {
  BoxGeometry, CatmullRomCurve3, CylinderGeometry, TubeGeometry, Vector3,
} from 'three';
import type { MeshStandardMaterial } from 'three';
import type { FigureFit, FigurePoint } from './character-figure.ts';
import { FigureKit } from './character-figure.ts';
import { mesh } from './character-geometry.ts';

export const CRAFTED_SIDES = ['l', 'r'] as const;
const FINGERS = ['index', 'middle', 'ring', 'pinky', 'thumb'];
const UP = new Vector3(0, 1, 0);

export function craftedCurve(kit: FigureKit, name: string, joint: string,
  points: readonly FigurePoint[], radius: number, material = kit.skin) {
  const curve = new CatmullRomCurve3(points.map(point => new Vector3(...point)));
  const object = mesh(new TubeGeometry(curve, Math.max(8, points.length * 4), radius, 6),
    material);
  object.name = kit.id + '-' + name;
  return kit.part(object, joint, 0, 0, 0);
}

export function craftedBar(kit: FigureKit, name: string, joint: string,
  from: FigurePoint, to: FigurePoint, radius: number, material = kit.skin) {
  const start = new Vector3(...from);
  const end = new Vector3(...to);
  const object = mesh(new CylinderGeometry(radius, radius * 0.85,
    start.distanceTo(end), 8), material);
  object.name = kit.id + '-' + name;
  object.quaternion.setFromUnitVectors(UP, start.clone().sub(end).normalize());
  start.add(end).multiplyScalar(0.5);
  return kit.part(object, joint, start.x, start.y, start.z);
}

export function craftedBox(kit: FigureKit, name: string, joint: string,
  at: FigurePoint, size: FigurePoint, material = kit.skin) {
  const object = mesh(new BoxGeometry(...size), material);
  object.name = kit.id + '-' + name;
  return kit.part(object, joint, ...at);
}

export function craftedFingers(kit: FigureKit, radius: number): void {
  for (const side of CRAFTED_SIDES) {
    for (const finger of FINGERS) {
      for (let segment = 1; segment <= 3; segment++) {
        const from = finger + '_0' + segment + '_' + side;
        const to = finger + (segment === 3 ? '_04_leaf_' : '_0' + (segment + 1) + '_') + side;
        kit.link(finger + '-' + side + '-' + segment, from, to,
          radius, radius * 0.78);
      }
    }
  }
}

export function craftedFeet(kit: FigureKit, radius: number,
  material: MeshStandardMaterial = kit.skin): void {
  for (const side of CRAFTED_SIDES) {
    const at = kit.rig.position('foot_' + side);
    kit.ellipsoid('foot-' + side, 'foot_' + side,
      [at.x, 0.055, 0.028], [radius, 0.055, 0.12], material);
  }
}

export function craftedLimbs(kit: FigureKit, radius: number, mechanical = false): void {
  for (const side of CRAFTED_SIDES) {
    kit.link('upper-arm-' + side, 'upperarm_' + side, 'lowerarm_' + side,
      radius, radius * 0.78);
    kit.link('forearm-' + side, 'lowerarm_' + side, 'hand_' + side,
      radius * 0.76, radius * 0.62);
    kit.link('thigh-' + side, 'thigh_' + side, 'calf_' + side,
      radius * 1.35, radius * 0.9);
    kit.link('shin-' + side, 'calf_' + side, 'foot_' + side,
      radius * 0.84, radius * 0.6);
    const hand = kit.rig.position('hand_' + side);
    kit.ellipsoid('palm-' + side, 'hand_' + side,
      [hand.x + (side === 'l' ? 0.037 : -0.037), hand.y, hand.z],
      [0.045, radius * 0.48, 0.036]);
    for (const joint of ['upperarm', 'lowerarm', 'hand', 'thigh', 'calf', 'foot']) {
      kit.joint(joint + '_' + side, radius * (joint === 'hand' ? 0.67 : 0.94),
        mechanical ? kit.metal : kit.skin);
    }
  }
}

export function craftedClothing(kit: FigureKit, fit: FigureFit,
  first: Parameters<FigureKit['outfit']>[0], second: Parameters<FigureKit['outfit']>[0]): void {
  kit.outfit(first, fit);
  kit.outfit(second, fit);
  kit.headwear(fit);
  kit.accessories(fit);
}
