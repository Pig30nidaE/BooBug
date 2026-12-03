import {
  CylinderGeometry, DoubleSide, Matrix4, MeshStandardMaterial, SphereGeometry,
  Vector3,
} from 'three';
import type { Group, Mesh, Object3D } from 'three';
import { CHARACTER_PALETTES, CHARACTER_SKINS } from '../state/character-style.ts';
import type { CharacterId, CharacterStyle } from '../state/character-style.ts';
import { CLOTH_COLUMNS, CLOTH_ROWS, mesh } from './character-geometry.ts';
import type { ClothPanel } from './character-geometry.ts';
import { figureAccessories, figureHeadwear, figureOutfit } from './character-garments.ts';

export interface CharacterFigure {
  setVisible(visible: boolean): void;
  setStyle(style: CharacterStyle): void;
  update(time: number, speed: number, reduced: boolean, acting: boolean): void;
}
export interface FigureFit {
  halfWidth: number;
  depth: number;
  top: number;
  waist: number;
  hem: number;
  headY: number;
  headRadius: number;
  headZ?: number;
  hatY?: number;
}
export type FigurePoint = readonly [number, number, number];
type Condition = (style: CharacterStyle) => boolean;
interface MountedPart { object: Object3D; when?: Condition }
const UP = new Vector3(0, 1, 0);

/** Capture bind transforms once; lazy figures never attach against an animated pose. */
export class FigureRig {
  readonly root: Group;
  private readonly bones = new Map<string, Object3D>();
  private readonly inverseBind = new Map<string, Matrix4>();
  private readonly positions = new Map<string, Vector3>();
  constructor(root: Group, rig: Object3D) {
    this.root = root;
    root.updateMatrixWorld(true);
    const inverseRoot = root.matrixWorld.clone().invert();
    rig.traverse(bone => {
      if (!bone.name) return;
      const bind = new Matrix4().multiplyMatrices(inverseRoot, bone.matrixWorld);
      this.bones.set(bone.name, bone);
      this.positions.set(bone.name, new Vector3().setFromMatrixPosition(bind));
      this.inverseBind.set(bone.name, bind.invert());
    });
  }
  bone(name: string): Object3D {
    const bone = this.bones.get(name);
    if (!bone) throw new Error('Missing character joint: ' + name);
    return bone;
  }
  position(name: string): Vector3 {
    const position = this.positions.get(name);
    if (!position) throw new Error('Missing character joint: ' + name);
    return position.clone();
  }
  mount(object: Object3D, joint: string): void {
    const inverse = this.inverseBind.get(joint);
    if (!inverse) throw new Error('Missing character joint: ' + joint);
    object.updateMatrix();
    object.applyMatrix4(inverse);
    this.bone(joint).add(object);
  }
}

/** Owned, body-specific geometry. Shared meshes are never recolored or rescaled. */
export class FigureKit implements CharacterFigure {
  readonly id: CharacterId;
  readonly rig: FigureRig;
  readonly spectral: boolean;
  readonly skin = new MeshStandardMaterial({ roughness: 0.9 });
  readonly shadow = new MeshStandardMaterial({ roughness: 0.94 });
  readonly cloth = new MeshStandardMaterial({ roughness: 0.96, side: DoubleSide });
  readonly lining = new MeshStandardMaterial({ roughness: 0.9, side: DoubleSide });
  readonly leather = new MeshStandardMaterial({ roughness: 0.85 });
  readonly metal = new MeshStandardMaterial({ metalness: 0.62, roughness: 0.38 });
  readonly eye = new MeshStandardMaterial({ color: 0x181923, roughness: 0.38 });
  readonly accent = new MeshStandardMaterial({ color: 0xe9c990, roughness: 0.7 });
  readonly panels: ClothPanel[] = [];
  private readonly mounted: MountedPart[] = [];
  private visible = false;
  private style: CharacterStyle | null = null;

  constructor(id: CharacterId, rig: FigureRig, spectral: boolean) {
    this.id = id;
    this.rig = rig;
    this.spectral = spectral;
  }

  part<T extends Object3D>(object: T, joint: string, x: number, y: number, z: number,
    when?: Condition): T {
    object.position.set(x, y, z);
    object.userData.character = this.id;
    this.rig.mount(object, joint);
    this.mounted.push({ object, when });
    object.visible = false;
    return object;
  }

  ellipsoid(name: string, joint: string, at: FigurePoint, size: FigurePoint,
    material = this.skin, when?: Condition): Mesh {
    const object = mesh(new SphereGeometry(1, 14, 10), material);
    object.name = this.id + '-' + name;
    object.scale.set(...size);
    return this.part(object, joint, ...at, when);
  }

  link(name: string, from: string, to: string, radiusTop: number, radiusBottom: number,
    material = this.skin): Mesh {
    const start = this.rig.position(from);
    const end = this.rig.position(to);
    const length = start.distanceTo(end);
    const object = mesh(new CylinderGeometry(radiusTop, radiusBottom, length, 12), material);
    object.name = this.id + '-' + name;
    object.quaternion.setFromUnitVectors(UP, start.clone().sub(end).normalize());
    start.add(end).multiplyScalar(0.5);
    return this.part(object, from, start.x, start.y, start.z);
  }

  joint(name: string, radius: number, material = this.skin): Mesh {
    const at = this.rig.position(name);
    return this.ellipsoid(name + '-joint', name, [at.x, at.y, at.z],
      [radius, radius, radius], material);
  }

  outfit(kind: CharacterStyle['coat'], fit: FigureFit): void { figureOutfit(this, kind, fit); }
  headwear(fit: FigureFit): void { figureHeadwear(this, fit); }
  accessories(fit: FigureFit): void { figureAccessories(this, fit); }

  setVisible(visible: boolean): void {
    this.visible = visible;
    for (const part of this.mounted) {
      part.object.visible = visible && (!part.when || !!this.style && part.when(this.style));
    }
  }

  setStyle(style: CharacterStyle): void {
    this.style = style;
    const skin = CHARACTER_SKINS[style.skin];
    const palette = CHARACTER_PALETTES[style.palette];
    this.skin.color.setHex(this.spectral ? 0x9bcfc8 : skin.color);
    this.shadow.color.setHex(this.spectral ? 0x527f83 : skin.secondary);
    this.skin.roughness = skin.roughness;
    this.skin.metalness = skin.metalness;
    this.skin.emissive.setHex(this.spectral ? 0x214c4d : skin.emissive);
    this.skin.emissiveIntensity = this.spectral ? 0.3 : skin.emissive ? 0.25 : 0;
    this.cloth.color.setHex(this.spectral ? 0x385e68 : palette.coat);
    this.lining.color.setHex(this.spectral ? 0x769d9b : palette.lining);
    this.leather.color.setHex(this.spectral ? 0x344b56 : palette.leather);
    this.metal.color.setHex(this.spectral ? 0x91c8b5 : palette.brass);
    this.setVisible(this.visible);
  }

  update(time: number, speed: number, reduced: boolean, _acting: boolean): void {
    const motion = Math.min(4.8, Math.max(0, speed));
    for (const panel of this.panels) {
      if (!panel.mesh.visible) continue;
      for (let index = 0; index < panel.positions.count; index++) {
        const offset = index * 3;
        const drop = Math.floor(index / CLOTH_COLUMNS) / (CLOTH_ROWS - 1);
        const sway = reduced ? 0 : Math.sin(time * (2.8 + motion) +
          drop * 2.3 + panel.phase) * (0.004 + motion * 0.003) * drop * drop;
        panel.positions.setXYZ(index, (panel.rest[offset] ?? 0) + sway * 0.6,
          panel.rest[offset + 1] ?? 0, (panel.rest[offset + 2] ?? 0) + sway);
      }
      panel.positions.needsUpdate = true;
    }
  }
}
