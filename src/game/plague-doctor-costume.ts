import {
  BoxGeometry, BufferAttribute, BufferGeometry, CylinderGeometry, Group,
  LatheGeometry, MeshStandardMaterial, SphereGeometry, TorusGeometry, Vector2,
} from 'three';
import type { Object3D } from 'three';
import type { CharacterStyle } from '../state/character-style.ts';
import { cloth, mesh } from './character-geometry.ts';
import type { ClothPanel } from './character-geometry.ts';

interface Materials {
  readonly coat: MeshStandardMaterial;
  readonly lining: MeshStandardMaterial;
  readonly leather: MeshStandardMaterial;
  readonly brass: MeshStandardMaterial;
}

type Attach = (object: Object3D, joint: Object3D | undefined,
  x: number, y: number, z: number) => void;

// Ring sections form the hooked beak, keeping a continuous profile on both sides.
function beakGeometry(): BufferGeometry {
  const sections = [
    { z: 0.075, y: -0.018, width: 0.071, height: 0.057 },
    { z: 0.136, y: -0.022, width: 0.062, height: 0.047 },
    { z: 0.211, y: -0.046, width: 0.042, height: 0.031 },
    { z: 0.276, y: -0.082, width: 0.019, height: 0.018 },
    { z: 0.309, y: -0.105, width: 0.003, height: 0.004 },
  ];
  const sides = 12;
  const positions: number[] = [];
  const indices: number[] = [];
  for (let row = 0; row < sections.length; row++) {
    const section = sections[row];
    if (!section) continue;
    for (let column = 0; column < sides; column++) {
      const angle = column / sides * Math.PI * 2;
      positions.push(Math.sin(angle) * section.width,
        section.y + Math.cos(angle) * section.height, section.z);
      if (row === sections.length - 1) continue;
      const a = row * sides + column;
      const b = row * sides + (column + 1) % sides;
      indices.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  const tip = positions.length / 3;
  positions.push(0, -0.108, 0.312);
  const last = (sections.length - 1) * sides;
  for (let column = 0; column < sides; column++) {
    indices.push(last + column, tip, last + (column + 1) % sides);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** Original, detachable physician parts. Coordinates match the existing normalized rig. */
export class PlagueDoctorCostume {
  private readonly mask = new Group();
  private readonly wideBrim = new Group();
  private readonly topHat = new Group();
  private readonly coatParts: Object3D[] = [];
  private readonly bone = new MeshStandardMaterial({ roughness: 0.76 });
  private readonly lenses = new MeshStandardMaterial({
    color: 0x17262b, roughness: 0.28, metalness: 0.18,
  });
  private readonly seam = new MeshStandardMaterial({ color: 0x51473b, roughness: 0.92 });
  private readonly spectral: boolean;

  constructor(rig: Object3D, materials: Materials, attach: Attach,
    panels: ClothPanel[], spectral: boolean) {
    this.spectral = spectral;
    const head = rig.getObjectByName('Head');
    const spine = rig.getObjectByName('spine_03');
    const waist = rig.getObjectByName('spine_01');
    this.mask.name = 'physician-mask';
    this.wideBrim.name = 'physician-wide-brim';
    this.topHat.name = 'physician-top-hat';
    this.buildMask(materials);
    attach(this.mask, head, 0, 1.481, 0.018);
    this.buildHat(this.wideBrim, 0.125, materials);
    this.buildHat(this.topHat, 0.237, materials);
    attach(this.wideBrim, head, 0, 1.571, -0.016);
    attach(this.topHat, head, 0, 1.571, -0.016);

    const addCoat: Attach = (object, joint, x, y, z) => {
      object.name = 'physician-coat-part';
      this.coatParts.push(object);
      attach(object, joint, x, y, z);
    };
    const bodice = mesh(new LatheGeometry([
      new Vector2(0.126, -0.155), new Vector2(0.131, -0.09),
      new Vector2(0.168, 0.025), new Vector2(0.158, 0.085),
      new Vector2(0.077, 0.156),
    ], 20), materials.coat);
    bodice.scale.z = 0.85;
    addCoat(bodice, spine, 0, 1.132, 0.002);

    const collar = mesh(new CylinderGeometry(0.076, 0.083, 0.078, 18, 1, true),
      materials.leather);
    collar.scale.z = 0.88;
    addCoat(collar, spine, 0, 1.304, 0);
    const belt = mesh(new CylinderGeometry(0.137, 0.141, 0.043, 20, 1, true),
      materials.leather);
    belt.scale.z = 0.88;
    addCoat(belt, waist, 0, 1.009, 0);
    const beltClasp = mesh(new BoxGeometry(0.037, 0.028, 0.013), materials.brass);
    addCoat(beltClasp, waist, 0.05, 1.009, 0.127);

    // Open front and split rear panels leave space for the actual walking stride.
    for (const side of [-1, 1]) {
      const lapel = mesh(new BoxGeometry(0.04, 0.2, 0.012), materials.lining);
      lapel.rotation.z = side * -0.26;
      addCoat(lapel, spine, side * 0.062, 1.182, 0.133);
      const front = cloth(0.18, 0.48, side * 1.7, materials.coat);
      front.mesh.rotation.y = side * 0.45;
      addCoat(front.mesh, waist, side * 0.116, 0.997, 0.125);
      // Front hems flare forward, away from the thigh during the rest pose.
      for (let index = 0; index < front.positions.count; index++) {
        const z = -front.positions.getZ(index);
        front.positions.setZ(index, z);
        front.rest[index * 3 + 2] = z;
      }
      front.mesh.geometry.computeVertexNormals();
      panels.push(front);
      const back = cloth(0.22, 0.53, side * 2.2, materials.coat);
      back.mesh.rotation.y = side * -0.37;
      addCoat(back.mesh, waist, side * 0.108, 0.998, -0.108);
      panels.push(back);
      const shoulder = cloth(0.265, 0.255, side * 1.3, materials.coat);
      shoulder.mesh.rotation.z = side * -0.34;
      shoulder.mesh.rotation.y = side * -0.55;
      addCoat(shoulder.mesh, spine, side * 0.125, 1.29, -0.046);
      panels.push(shoulder);
      const clasp = mesh(new SphereGeometry(0.012, 8, 6), materials.brass);
      clasp.scale.z = 0.42;
      addCoat(clasp, spine, side * 0.061, 1.252, 0.105);
    }
    for (let index = 0; index < 4; index++) {
      const button = mesh(new SphereGeometry(0.009, 8, 6), materials.brass);
      button.scale.z = 0.45;
      addCoat(button, spine, 0.028, 1.235 - index * 0.056, 0.142);
    }
  }

  private buildMask(materials: Materials): void {
    // A jaw-shaped shell keeps its width below the eyes; an ellipsoid exposed the cheeks.
    const face = mesh(new LatheGeometry([
      new Vector2(0.045, -0.135), new Vector2(0.08, -0.11),
      new Vector2(0.109, -0.055), new Vector2(0.111, 0.015),
      new Vector2(0.099, 0.07), new Vector2(0.083, 0.09),
    ], 24, -Math.PI * 0.65, Math.PI * 1.3), this.bone);
    face.name = 'physician-face-shell';
    face.scale.z = 1.05;
    const beak = mesh(beakGeometry(), this.bone);
    beak.name = 'physician-beak';
    this.mask.add(face, beak);
    for (const side of [-1, 1]) {
      const eye = new Group();
      eye.name = side < 0 ? 'physician-lens-left' : 'physician-lens-right';
      eye.position.set(side * 0.063, 0.028, 0.139);
      eye.rotation.y = side * 0.32;
      const rim = mesh(new TorusGeometry(0.0275, 0.005, 6, 18), materials.brass);
      const lens = mesh(new SphereGeometry(1, 16, 10), this.lenses);
      lens.scale.set(0.0255, 0.0255, 0.008);
      lens.position.z = 0.001;
      eye.add(rim, lens);
      this.mask.add(eye);
      const strap = mesh(new BoxGeometry(0.018, 0.025, 0.155), materials.leather);
      strap.position.set(side * 0.114, 0.022, -0.015);
      strap.rotation.y = side * -0.12;
      this.mask.add(strap);
      // The two air holes sit on the wider beak section, not at its fragile tip.
      for (let index = 0; index < 2; index++) {
        const vent = mesh(new SphereGeometry(1, 8, 6), this.seam);
        vent.scale.set(0.002, 0.004, 0.008);
        vent.position.set(side * (0.05 - index * 0.006), -0.031 - index * 0.007,
          0.168 + index * 0.025);
        this.mask.add(vent);
      }
    }
  }

  private buildHat(group: Group, height: number, materials: Materials): void {
    const brimGeometry = new CylinderGeometry(0.248, 0.253, 0.014, 32, 1);
    const positions = brimGeometry.getAttribute('position');
    for (let index = 0; index < positions.count; index++) {
      const x = positions.getX(index);
      const z = positions.getZ(index);
      positions.setY(index, positions.getY(index) + x * x * 0.3 - z * 0.025);
    }
    brimGeometry.computeVertexNormals();
    const brim = mesh(brimGeometry, materials.coat);
    brim.scale.z = 0.86;
    const crown = mesh(new CylinderGeometry(0.115, 0.139, height, 24, 3), materials.coat);
    crown.scale.z = 0.85;
    crown.position.y = height / 2;
    const ribbon = mesh(new CylinderGeometry(0.135, 0.14, 0.034, 24, 1, true),
      materials.leather);
    ribbon.scale.z = 0.86;
    ribbon.position.y = 0.024;
    const clasp = mesh(new BoxGeometry(0.036, 0.026, 0.009), materials.brass);
    clasp.position.set(-0.051, 0.028, 0.111);
    const inset = mesh(new BoxGeometry(0.022, 0.014, 0.01), materials.leather);
    inset.position.copy(clasp.position);
    inset.position.z += 0.003;
    group.add(brim, crown, ribbon, clasp, inset);
  }

  setStyle(style: CharacterStyle): void {
    this.mask.visible = style.mask !== 'none';
    this.wideBrim.visible = style.hat === 'wide-brim';
    this.topHat.visible = style.hat === 'top-hat';
    for (const part of this.coatParts) part.visible = style.coat === 'physician';
    this.bone.color.setHex(this.spectral ? 0xb4d8d1
      : style.mask === 'obsidian-beak' ? 0x343b42 : 0xd8cbb1);
    this.lenses.color.setHex(this.spectral ? 0x244c51 : 0x17262b);
    this.lenses.emissive.setHex(this.spectral ? 0x265d5a : 0x000000);
    this.lenses.emissiveIntensity = this.spectral ? 0.35 : 0;
  }
}
