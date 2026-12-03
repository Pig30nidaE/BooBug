import {
  BoxGeometry, BufferAttribute, BufferGeometry, CatmullRomCurve3, ConeGeometry, DoubleSide,
  Group, MeshStandardMaterial, Quaternion, SphereGeometry, TubeGeometry, Vector3,
} from 'three';
import type { Object3D } from 'three';
import type { CharacterId, CharacterStyle } from '../state/character-style.ts';
import { FigureKit } from './character-figure.ts';
import type {
  CharacterFigure, FigureFit, FigurePoint, FigureRig,
} from './character-figure.ts';
import { mesh } from './character-geometry.ts';

interface MovingPart {
  object: Object3D;
  rest: Quaternion;
  axis: Vector3;
  amplitude: number;
  phase: number;
}
interface BlinkingEye { object: Group; height: number }

const FITS = {
  bigfoot: { halfWidth: 0.31, depth: 0.205, top: 1.34, waist: 0.94, hem: 0.63,
    headY: 1.5, headRadius: 0.21, headZ: 0.025 },
  pumpkin: { halfWidth: 0.12, depth: 0.10, top: 1.29, waist: 0.97, hem: 0.66,
    headY: 1.5, headRadius: 0.23, headZ: 0.015 },
  wolf: { halfWidth: 0.21, depth: 0.14, top: 1.30, waist: 0.99, hem: 0.68,
    headY: 1.49, headRadius: 0.18, headZ: 0.02 },
  swamp: { halfWidth: 0.20, depth: 0.15, top: 1.29, waist: 0.98, hem: 0.67,
    headY: 1.47, headRadius: 0.22, headZ: 0.035 },
} satisfies Record<string, FigureFit>;

/** Original creature bodies mounted to the shipped CC0 animation skeleton. */
class NatureFigure extends FigureKit {
  readonly whites = new MeshStandardMaterial({ color: 0xeee2c4, roughness: 0.78 });
  readonly wood = new MeshStandardMaterial({ color: 0x62503e, roughness: 0.99 });
  readonly straw = new MeshStandardMaterial({ color: 0xc9ac64, roughness: 1 });
  private readonly moving: MovingPart[] = [];
  private readonly eyes: BlinkingEye[] = [];
  private readonly rotation = new Quaternion();

  constructor(id: CharacterId, rig: FigureRig, spectral: boolean) {
    super(id, rig, spectral);
    this.shadow.side = DoubleSide;
    if (spectral) {
      this.whites.color.setHex(0xc6e4dc);
      this.wood.color.setHex(0x507b79);
      this.straw.color.setHex(0x8eb7a7);
    }
  }

  cone(name: string, joint: string, at: FigurePoint, radius: number, height: number,
    rotation: FigurePoint, material = this.skin): Object3D {
    const object = mesh(new ConeGeometry(radius, height, 7), material);
    object.name = this.id + '-' + name;
    object.rotation.set(...rotation);
    return this.part(object, joint, ...at);
  }

  curve(name: string, joint: string, start: FigurePoint, rest: readonly FigurePoint[],
    radius: number, material = this.shadow): Object3D {
    const origin = new Vector3(...start);
    const points = [new Vector3(), ...rest.map(point => new Vector3(...point).sub(origin))];
    const object = mesh(new TubeGeometry(new CatmullRomCurve3(points), 12, radius, 6, false),
      material);
    object.name = this.id + '-' + name;
    return this.part(object, joint, ...start);
  }

  sway(object: Object3D, axis: FigurePoint, amplitude: number, phase: number): void {
    this.moving.push({ object, rest: object.quaternion.clone(), axis: new Vector3(...axis),
      amplitude, phase });
  }

  limbVolume(name: string, from: string, to: string, radius: number): void {
    const start = this.rig.position(from);
    const end = this.rig.position(to);
    const object = mesh(new SphereGeometry(1, 14, 10), this.skin);
    object.name = this.id + '-' + name;
    object.scale.set(radius, start.distanceTo(end) * 0.60, radius * 0.92);
    object.quaternion.setFromUnitVectors(new Vector3(0, 1, 0),
      start.clone().sub(end).normalize());
    start.add(end).multiplyScalar(0.5);
    this.part(object, from, start.x, start.y, start.z);
  }

  eyePair(y: number, z: number, separation: number, width: number, height: number,
    pupilWidth: number): void {
    for (const side of [-1, 1]) {
      const group = new Group();
      group.name = this.id + '-eye-' + side;
      const socket = mesh(new SphereGeometry(1, 12, 8), this.eye);
      socket.scale.set(width * 1.18, height * 1.18, 0.019);
      const white = mesh(new SphereGeometry(1, 14, 10), this.whites);
      white.scale.set(width, height, 0.018);
      white.position.z = 0.006;
      const pupil = mesh(new SphereGeometry(1, 12, 8), this.eye);
      pupil.scale.set(pupilWidth, height * 0.74, 0.008);
      pupil.position.set(-side * width * 0.1, 0, 0.025);
      const shine = mesh(new SphereGeometry(0.004, 6, 4), this.whites);
      shine.position.set(-side * width * 0.1 - 0.003, height * 0.3, 0.033);
      group.add(socket, white, pupil, shine);
      this.part(group, 'Head', side * separation, y, z);
      this.eyes.push({ object: group, height: group.scale.y });
      this.ellipsoid('brow-' + side, 'Head', [side * separation, y + height * 0.88, z],
        [width * 1.25, height * 0.44, 0.032], this.skin);
    }
  }

  limbs(upper: number, lower: number, leg: number, hand: number, foot: FigurePoint,
    material = this.skin): void {
    this.ellipsoid('hips', 'pelvis', [0, 0.86, 0], [leg * 2.2, 0.14, leg * 1.5], material);
    for (const side of ['l', 'r']) {
      const sign = side === 'l' ? 1 : -1;
      this.link('upper-arm-' + side, 'upperarm_' + side, 'lowerarm_' + side,
        upper, upper * 0.83, material);
      this.link('forearm-' + side, 'lowerarm_' + side, 'hand_' + side,
        lower, lower * 1.14, material);
      this.joint('lowerarm_' + side, lower, material);
      const wrist = this.rig.position('hand_' + side);
      this.ellipsoid('hand-' + side, 'hand_' + side, [wrist.x, wrist.y, wrist.z],
        [hand * 1.35, hand, hand * 0.7], material);
      for (let digit = -1; digit <= 1; digit++) {
        this.ellipsoid('finger-' + side + digit, 'hand_' + side,
          [wrist.x + sign * hand * 1.3, wrist.y + digit * hand * 0.48, wrist.z],
          [hand * 0.72, hand * 0.26, hand * 0.40], material);
      }
      this.ellipsoid('thumb-' + side, 'hand_' + side,
        [wrist.x + sign * hand * 0.45, wrist.y - hand * 0.85, wrist.z + hand * 0.12],
        [hand * 0.38, hand * 0.6, hand * 0.36], material);
      this.link('thigh-' + side, 'thigh_' + side, 'calf_' + side,
        leg, leg * 0.85, material);
      this.link('shin-' + side, 'calf_' + side, 'foot_' + side,
        leg * 0.83, leg * 0.61, material);
      this.joint('calf_' + side, leg * 0.85, material);
      const ankle = this.rig.position('foot_' + side);
      this.ellipsoid('foot-' + side, 'foot_' + side,
        [ankle.x, foot[1], ankle.z + foot[2] * 0.4], foot, material);
    }
  }

  claws(length: number): void {
    for (const side of ['l', 'r']) {
      const ankle = this.rig.position('foot_' + side);
      for (let digit = -1; digit <= 1; digit++) {
        this.cone('claw-' + side + digit, 'foot_' + side,
          [ankle.x + digit * 0.035, 0.045, ankle.z + 0.19], 0.014, length,
          [Math.PI / 2, 0, 0], this.whites);
      }
    }
  }

  dress(fit: FigureFit, first: CharacterStyle['coat'], second: CharacterStyle['coat']): void {
    this.outfit(first, fit);
    this.outfit(second, fit);
    this.headwear(fit);
    this.accessories(fit);
  }

  update(time: number, speed: number, reduced: boolean, acting: boolean): void {
    super.update(time, speed, reduced, acting);
    const blinkTime = (time + (this.spectral ? 1.3 : 0)) % 4.7;
    const blink = !reduced && blinkTime > 4.52
      ? Math.sin((blinkTime - 4.52) / 0.18 * Math.PI) : 0;
    for (const eye of this.eyes) eye.object.scale.y = eye.height * (1 - blink * 0.94);
    for (const part of this.moving) {
      const angle = reduced ? 0 : Math.sin(time * (1.2 + speed * 0.18) + part.phase) *
        part.amplitude * (acting ? 0.35 : 1);
      this.rotation.setFromAxisAngle(part.axis, angle);
      part.object.quaternion.copy(part.rest).multiply(this.rotation);
    }
  }
}

function bigfoot(figure: NatureFigure): void {
  figure.ellipsoid('chest', 'spine_03', [0, 1.14, -0.015], [0.30, 0.275, 0.195]);
  figure.ellipsoid('belly', 'spine_01', [0, 0.98, 0.018], [0.27, 0.24, 0.18]);
  figure.ellipsoid('haunches', 'pelvis', [0, 0.84, -0.025], [0.273, 0.20, 0.175]);
  figure.ellipsoid('chest-bib', 'spine_03', [0, 1.17, 0.139], [0.20, 0.21, 0.058],
    figure.shadow);
  figure.limbs(0.12, 0.125, 0.137, 0.12, [0.143, 0.085, 0.223]);
  for (const side of ['l', 'r']) {
    figure.limbVolume('upper-arm-mass-' + side, 'upperarm_' + side, 'lowerarm_' + side,
      0.142);
    figure.limbVolume('forearm-mass-' + side, 'lowerarm_' + side, 'hand_' + side, 0.15);
    figure.limbVolume('thigh-mass-' + side, 'thigh_' + side, 'calf_' + side, 0.158);
    figure.limbVolume('calf-mass-' + side, 'calf_' + side, 'foot_' + side, 0.131);
    const sign = side === 'l' ? 1 : -1;
    const shin = figure.rig.position('calf_' + side)
      .lerp(figure.rig.position('foot_' + side), 0.4);
    const forearm = figure.rig.position('lowerarm_' + side)
      .lerp(figure.rig.position('hand_' + side), 0.55);
    for (let index = 0; index < 3; index++) {
      const lowerTuft = figure.cone('calf-fur-' + side + index, 'calf_' + side,
        [shin.x + sign * (0.115 - index * 0.008), shin.y - index * 0.035, shin.z - 0.015],
        0.045, 0.125, [0, 0, sign * 2.88]);
      lowerTuft.scale.z *= 0.55;
      const armTuft = figure.cone('forearm-fur-' + side + index, 'lowerarm_' + side,
        [forearm.x + sign * index * 0.03, forearm.y - 0.11, forearm.z - 0.02],
        0.045, 0.13, [0, 0, sign * -1.85]);
      armTuft.scale.z *= 0.55;
    }
  }
  figure.ellipsoid('head', 'Head', [0, 1.49, 0.005], [0.205, 0.235, 0.16]);
  figure.ellipsoid('muzzle', 'Head', [0, 1.432, 0.145], [0.134, 0.087, 0.075],
    figure.shadow);
  figure.ellipsoid('nose', 'Head', [0, 1.48, 0.208], [0.057, 0.031, 0.023], figure.eye);
  figure.eyePair(1.552, 0.149, 0.071, 0.044, 0.027, 0.014);
  figure.curve('mouth', 'Head', [-0.07, 1.41, 0.207],
    [[0, 1.397, 0.219], [0.07, 1.41, 0.207]], 0.006, figure.eye);
  for (const side of [-1, 1]) {
    figure.ellipsoid('ear-' + side, 'Head', [side * 0.191, 1.51, -0.012],
      [0.048, 0.073, 0.031]);
    figure.ellipsoid('inner-ear-' + side, 'Head', [side * 0.199, 1.51, 0.014],
      [0.026, 0.046, 0.009], figure.shadow);
    for (let index = 0; index < 4; index++) {
      figure.cone('shoulder-fur-' + side + index, 'spine_03',
        [side * (0.24 + index * 0.018), 1.30 - index * 0.045, -0.018],
        0.065, 0.16, [0, 0, side * 2.52]);
    }
    for (let index = 0; index < 3; index++) {
      figure.cone('jaw-fur-' + side + index, 'Head',
        [side * (0.145 + index * 0.012), 1.43 + index * 0.046, 0.03],
        0.048, 0.12, [0, 0, side * 2.67]);
    }
  }
  figure.dress(FITS.bigfoot, 'field-jacket', 'patchwork');
}

function pumpkin(figure: NatureFigure): void {
  figure.ellipsoid('chest', 'spine_03', [0, 1.1, 0], [0.12, 0.23, 0.085], figure.wood);
  figure.limbs(0.026, 0.022, 0.032, 0.035, [0.055, 0.035, 0.11], figure.wood);
  figure.ellipsoid('head', 'Head', [0, 1.49, 0.015], [0.202, 0.208, 0.195]);
  for (let index = 0; index < 10; index++) {
    const angle = index / 10 * Math.PI * 2;
    figure.ellipsoid('pumpkin-rib-' + index, 'Head',
      [Math.sin(angle) * 0.104, 1.49, 0.015 + Math.cos(angle) * 0.099],
      [0.121, 0.221, 0.126]);
  }
  const stem = figure.curve('stem', 'Head', [0, 1.68, 0.01],
    [[0.014, 1.755, 0.005], [0.05, 1.775, -0.005]], 0.026, figure.wood);
  figure.sway(stem, [0, 0, 1], 0.018, 0.3);
  figure.eyePair(1.545, 0.222, 0.078, 0.047, 0.032, 0.013);
  figure.curve('carved-grin', 'Head', [-0.125, 1.438, 0.196],
    [[-0.072, 1.4, 0.22], [0, 1.385, 0.23], [0.072, 1.4, 0.22],
      [0.125, 1.438, 0.196]], 0.013, figure.eye);
  for (const side of [-1, 1]) {
    const tooth = mesh(new BoxGeometry(0.023, 0.028, 0.016), figure.skin);
    figure.part(tooth, 'Head', side * 0.052, 1.414, 0.23);
  }
  for (const side of ['l', 'r']) {
    const sign = side === 'l' ? 1 : -1;
    const wrist = figure.rig.position('hand_' + side);
    for (let index = 0; index < 4; index++) {
      figure.cone('straw-cuff-' + side + index, 'hand_' + side,
        [wrist.x - sign * 0.015, wrist.y + (index - 1.5) * 0.018, wrist.z + 0.025],
        0.007, 0.125, [0, 0, sign * Math.PI / 2 + (index - 1.5) * 0.1], figure.straw);
    }
    const ankle = figure.rig.position('foot_' + side);
    for (let index = -1; index <= 1; index++) {
      figure.cone('straw-ankle-' + side + index, 'foot_' + side,
        [ankle.x + index * 0.022, 0.14, ankle.z], 0.008, 0.15,
        [0.17, 0, index * 0.12], figure.straw);
    }
  }
  figure.dress(FITS.pumpkin, 'patchwork', 'apron');
}

function wolf(figure: NatureFigure): void {
  figure.ellipsoid('chest', 'spine_03', [0, 1.16, -0.025], [0.213, 0.25, 0.145]);
  figure.ellipsoid('waist', 'spine_01', [0, 0.99, 0], [0.145, 0.2, 0.106]);
  figure.ellipsoid('throat', 'spine_03', [0, 1.25, 0.105], [0.122, 0.17, 0.055],
    figure.shadow);
  figure.limbs(0.073, 0.065, 0.075, 0.066, [0.095, 0.06, 0.173]);
  for (const side of ['l', 'r']) {
    figure.limbVolume('thigh-mass-' + side, 'thigh_' + side, 'calf_' + side, 0.108);
    figure.limbVolume('calf-mass-' + side, 'calf_' + side, 'foot_' + side, 0.079);
    const ankle = figure.rig.position('foot_' + side);
    const sign = side === 'l' ? 1 : -1;
    for (let index = 0; index < 2; index++) {
      figure.cone('ankle-fur-' + side + index, 'foot_' + side,
        [ankle.x + sign * 0.061, ankle.y + 0.045 + index * 0.045, ankle.z - 0.035],
        0.027, 0.09, [0.25, 0, sign * 2.7], figure.shadow);
    }
  }
  figure.claws(0.053);
  figure.ellipsoid('head', 'Head', [0, 1.49, 0], [0.155, 0.19, 0.135]);
  figure.ellipsoid('muzzle', 'Head', [0, 1.449, 0.157], [0.078, 0.067, 0.137],
    figure.shadow);
  figure.ellipsoid('nose', 'Head', [0, 1.466, 0.281], [0.05, 0.031, 0.021], figure.eye);
  figure.eyePair(1.542, 0.127, 0.069, 0.037, 0.023, 0.011);
  figure.curve('muzzle-line', 'Head', [-0.059, 1.425, 0.17],
    [[0, 1.414, 0.269], [0.059, 1.425, 0.17]], 0.005, figure.eye);
  for (const side of [-1, 1]) {
    figure.cone('ear-' + side, 'Head', [side * 0.103, 1.695, -0.012],
      0.068, 0.18, [0, 0, side * -0.2]);
    figure.cone('inner-ear-' + side, 'Head', [side * 0.103, 1.692, 0.031],
      0.038, 0.12, [0, 0, side * -0.2], figure.shadow);
    figure.cone('fang-' + side, 'Head', [side * 0.044, 1.416, 0.218],
      0.01, 0.038, [Math.PI, 0, 0], figure.whites);
    for (let index = 0; index < 4; index++) {
      figure.cone('mane-' + side + index, 'spine_03',
        [side * (0.14 + index * 0.018), 1.34 - index * 0.058, -0.078],
        0.054, 0.15, [0.35, 0, side * 2.5], figure.shadow);
    }
  }
  const tail = figure.curve('tail', 'pelvis', [0, 0.88, -0.095],
    [[0.045, 0.79, -0.25], [0.10, 0.67, -0.36], [0.12, 0.58, -0.37]], 0.052);
  figure.sway(tail, [0, 1, 0], 0.13, 0);
  figure.dress(FITS.wolf, 'field-jacket', 'apron');
}

function webbedHand(figure: NatureFigure, side: string): void {
  const sign = side === 'l' ? 1 : -1;
  const wrist = figure.rig.position('hand_' + side);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([
    0, 0, 0, sign * 0.10, 0.065, 0.008, sign * 0.145, 0.035, 0.009,
    sign * 0.16, 0, 0.009, sign * 0.145, -0.035, 0.009, sign * 0.10, -0.065, 0.008,
  ]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
  geometry.computeVertexNormals();
  const web = mesh(geometry, figure.shadow);
  web.name = figure.id + '-web-' + side;
  figure.part(web, 'hand_' + side, wrist.x, wrist.y, wrist.z + 0.025);
  for (let digit = -1; digit <= 1; digit++) {
    figure.ellipsoid('finger-pad-' + side + digit, 'hand_' + side,
      [wrist.x + sign * 0.14, wrist.y + digit * 0.035, wrist.z + 0.035],
      [0.023, 0.015, 0.016]);
  }
}

function webbedFoot(figure: NatureFigure, side: string): void {
  const ankle = figure.rig.position('foot_' + side);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([
    0, 0, 0, -0.085, 0, 0.065, -0.095, 0, 0.125,
    0, 0, 0.15, 0.095, 0, 0.125, 0.085, 0, 0.065,
  ]), 3));
  geometry.setIndex([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5]);
  geometry.computeVertexNormals();
  const web = mesh(geometry, figure.shadow);
  web.name = figure.id + '-foot-web-' + side;
  figure.part(web, 'foot_' + side, ankle.x, 0.025, ankle.z + 0.075);
  for (let digit = -1; digit <= 1; digit++) {
    figure.ellipsoid('toe-pad-' + side + digit, 'foot_' + side,
      [ankle.x + digit * 0.09, 0.024, ankle.z + (digit === 0 ? 0.225 : 0.2)],
      [0.028, 0.024, 0.04]);
  }
}

function swamp(figure: NatureFigure): void {
  figure.ellipsoid('chest', 'spine_03', [0, 1.13, -0.018], [0.205, 0.26, 0.156]);
  figure.ellipsoid('belly', 'spine_01', [0, 0.97, 0.02], [0.19, 0.2, 0.15]);
  figure.ellipsoid('belly-patch', 'spine_01', [0, 1.02, 0.145], [0.132, 0.20, 0.033],
    figure.shadow);
  figure.limbs(0.061, 0.055, 0.067, 0.055, [0.095, 0.04, 0.14]);
  figure.ellipsoid('head', 'Head', [0, 1.465, 0.027], [0.235, 0.145, 0.17]);
  figure.ellipsoid('jaw', 'Head', [0, 1.397, 0.08], [0.19, 0.069, 0.14], figure.shadow);
  for (const side of [-1, 1]) {
    figure.ellipsoid('eye-socket-' + side, 'Head', [side * 0.132, 1.589, 0.085],
      [0.071, 0.072, 0.071]);
    figure.ellipsoid('nostril-' + side, 'Head', [side * 0.038, 1.479, 0.194],
      [0.009, 0.006, 0.004], figure.eye);
    for (let index = 0; index < 3; index++) {
      figure.cone('gill-' + side + index, 'Head',
        [side * (0.21 + index * 0.005), 1.47 - index * 0.031, 0.004],
        0.028, 0.086, [0, 0, side * -1.12], figure.shadow);
    }
  }
  figure.eyePair(1.605, 0.162, 0.132, 0.044, 0.037, 0.018);
  figure.curve('mouth', 'Head', [-0.15, 1.427, 0.15],
    [[-0.075, 1.409, 0.196], [0, 1.405, 0.215], [0.075, 1.409, 0.196],
      [0.15, 1.427, 0.15]], 0.006, figure.eye);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array([
    0, 0.28, 0, 0, 0.20, -0.11, 0, 0.10, 0,
    0, 0.10, 0, 0, 0.05, -0.14, 0, -0.08, 0,
    0, -0.08, 0, 0, -0.15, -0.10, 0, -0.23, 0,
  ]), 3));
  geometry.computeVertexNormals();
  const fin = mesh(geometry, figure.shadow);
  fin.name = figure.id + '-dorsal-fin';
  figure.part(fin, 'spine_03', 0, 1.08, -0.16);
  figure.sway(fin, [0, 1, 0], 0.055, 1.1);
  webbedHand(figure, 'l');
  webbedHand(figure, 'r');
  webbedFoot(figure, 'l');
  webbedFoot(figure, 'r');
  figure.dress(FITS.swamp, 'apron', 'field-jacket');
}

export function createNatureFigure(id: CharacterId, rig: FigureRig,
  spectral: boolean): CharacterFigure | null {
  switch (id) {
    case 'bigfoot': {
      const figure = new NatureFigure(id, rig, spectral);
      bigfoot(figure);
      return figure;
    }
    case 'pumpkin-scarecrow': {
      const figure = new NatureFigure(id, rig, spectral);
      pumpkin(figure);
      return figure;
    }
    case 'werewolf-gardener': {
      const figure = new NatureFigure(id, rig, spectral);
      wolf(figure);
      return figure;
    }
    case 'swamp-collector': {
      const figure = new NatureFigure(id, rig, spectral);
      swamp(figure);
      return figure;
    }
    default: return null;
  }
}
