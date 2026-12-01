import {
  BoxGeometry, BufferAttribute, Color, CylinderGeometry, DoubleSide,
  Group, LatheGeometry, Mesh, MeshStandardMaterial, PointLight, Quaternion, SphereGeometry,
  TorusGeometry, Vector2, Vector3,
} from 'three';
import type { Object3D } from 'three';
import { CLOTH_COLUMNS, CLOTH_ROWS, cloth, hatCrown, mesh } from './character-geometry.ts';
import type { ClothPanel } from './character-geometry.ts';
import { CHARACTER_PALETTES, CHARACTER_SKINS, DEFAULT_CHARACTER_STYLE } from '../state/character-style.ts';
import type { CharacterId, CharacterStyle } from '../state/character-style.ts';
import { PlagueDoctorCostume } from './plague-doctor-costume.ts';
import { FigureRig } from './character-figure.ts';
import type { CharacterFigure } from './character-figure.ts';
import { createNatureFigure } from './nature-figures.ts';
import { createCraftedFigure } from './crafted-figures.ts';
import { createVampireFigure } from './vampire-costume.ts';

const UP = new Vector3(0, 1, 0);
const FORWARD = new Vector3(0, 0, 1);
const SPECTRAL_SKIN = 0xb8ddd5;

interface BodyPaint {
  readonly positions: BufferAttribute;
  readonly colors: BufferAttribute;
}

/** Original Lantern Keeper costume. All attachments use the normalized 1.57-unit body. */
export class ExplorerCostume {
  private readonly coat = new MeshStandardMaterial({ roughness: 0.94, side: DoubleSide });
  private readonly lining = new MeshStandardMaterial({ roughness: 0.87, side: DoubleSide });
  private readonly scarfMaterial = new MeshStandardMaterial({ roughness: 0.98, side: DoubleSide });
  private readonly leather = new MeshStandardMaterial({ roughness: 0.8 });
  private readonly bootLeather = new MeshStandardMaterial({ color: 0x292932, roughness: 0.76 });
  private readonly sole = new MeshStandardMaterial({ color: 0x17191f, roughness: 0.96 });
  private readonly brass = new MeshStandardMaterial({ metalness: 0.62, roughness: 0.36 });
  private readonly hair = new MeshStandardMaterial({ color: 0x29232e, roughness: 0.95 });
  private readonly paper = new MeshStandardMaterial({ color: 0xdccaa6, roughness: 1 });
  private readonly lampGlass: MeshStandardMaterial;
  private readonly lampLight: PointLight;
  private readonly witch = new Group();
  private readonly hood = new Group();
  private readonly scarf = new Group();
  private readonly satchel = new Group();
  private readonly lantern = new Group();
  private readonly clothPanels: ClothPanel[] = [];
  private readonly keeperCoat: Object3D[] = [];
  private readonly humanBody: Object3D[] = [];
  private readonly humanHair: Object3D[] = [];
  private readonly humanBoots: Object3D[] = [];
  private readonly figureRig: FigureRig;
  private readonly figures = new Map<CharacterId, CharacterFigure>();
  private figure: CharacterFigure | null = null;
  private identity: CharacterId = 'lantern-keeper';
  private readonly physician: PlagueDoctorCostume;
  private readonly bodyPaint: BodyPaint[] = [];
  private readonly blinks: number[][] = [];
  private readonly bodyColor = new Color();
  private readonly inverseHand = new Quaternion();
  private readonly lanternFacing = new Quaternion();
  private readonly lanternSwing = new Quaternion();
  private readonly head: Object3D | undefined;
  private readonly spine: Object3D | undefined;
  private readonly hand: Object3D | undefined;
  private readonly root: Group;
  private readonly spectral: boolean;
  private strap: Mesh | undefined;
  private time = 0;
  private lastHeading = 0;
  private turnLean = 0;
  private hasHeading = false;

  constructor(root: Group, rig: Object3D, spectral: boolean) {
    this.root = root;
    this.spectral = spectral;
    root.updateMatrixWorld(true);
    this.figureRig = new FigureRig(root, rig);
    this.head = rig.getObjectByName('Head');
    this.spine = rig.getObjectByName('spine_03');
    this.hand = rig.getObjectByName('hand_l');
    this.lampGlass = new MeshStandardMaterial({
      color: spectral ? 0xa5ffdf : 0xffcf70,
      emissive: spectral ? 0x50d9bc : 0xffad34,
      emissiveIntensity: 1.6, roughness: 0.42,
    });
    this.lampLight = new PointLight(spectral ? 0x87f4dc : 0xffbd6a, 1.3, 2.4, 2);
    this.paintBody(rig);
    this.buildHair();
    this.buildHeadwear();
    this.buildCoat(rig);
    this.buildBoots(rig);
    this.buildScarf();
    this.buildSatchel(rig);
    this.buildLantern();
    this.physician = new PlagueDoctorCostume(rig, {
      coat: this.coat, lining: this.lining, leather: this.leather, brass: this.brass,
    }, (object, joint, x, y, z) => this.attach(object, joint, x, y, z),
    this.clothPanels, spectral);
    this.setStyle(DEFAULT_CHARACTER_STYLE);
  }

  private attach(object: Object3D, joint: Object3D | undefined,
    x: number, y: number, z: number): void {
    object.position.set(x, y, z);
    this.root.add(object);
    this.root.updateMatrixWorld(true);
    joint?.attach(object);
  }

  private paintBody(rig: Object3D): void {
    rig.traverse(object => {
      if (!(object instanceof Mesh)) return;
      this.humanBody.push(object);
      if (object.name === 'Eyes') this.prepareBlink(object);
      if (object.name !== 'Superhero_Female') return;
      object.geometry = object.geometry.clone();
      const positions = object.geometry.getAttribute('position');
      if (!(positions instanceof BufferAttribute)) return;
      const colors = new BufferAttribute(new Float32Array(positions.count * 3), 3);
      object.geometry.setAttribute('color', colors);
      object.material = new MeshStandardMaterial({
        vertexColors: true, roughness: 0.88,
        emissive: this.spectral ? 0x225c58 : 0x000000,
        emissiveIntensity: this.spectral ? 0.45 : 0,
      });
      this.bodyPaint.push({ positions, colors });
    });
  }

  private prepareBlink(eyes: Mesh): void {
    eyes.geometry = eyes.geometry.clone();
    const positions = eyes.geometry.getAttribute('position');
    const left = { min: Infinity, max: -Infinity };
    const right = { min: Infinity, max: -Infinity };
    for (let index = 0; index < positions.count; index++) {
      const half = positions.getX(index) < 0 ? left : right;
      half.min = Math.min(half.min, positions.getY(index));
      half.max = Math.max(half.max, positions.getY(index));
    }
    if (!Number.isFinite(left.min) || !Number.isFinite(right.min)) return;
    const target = new BufferAttribute(new Float32Array(positions.count * 3), 3);
    for (let index = 0; index < positions.count; index++) {
      const x = positions.getX(index);
      const half = x < 0 ? left : right;
      const center = (half.min + half.max) / 2;
      target.setXYZ(index, x, center + (positions.getY(index) - center) * 0.035,
        positions.getZ(index));
    }
    // Morph before skinning, around each eye rather than the body mesh origin.
    eyes.geometry.morphAttributes.position = [target];
    eyes.geometry.morphTargetsRelative = false;
    eyes.updateMorphTargets();
    if (eyes.morphTargetInfluences) this.blinks.push(eyes.morphTargetInfluences);
  }

  private buildHair(): void {
    const cap = mesh(new SphereGeometry(0.103, 16, 10, 0, Math.PI * 2, 0, 1.48), this.hair);
    cap.scale.set(0.87, 1, 1.04);
    this.attach(cap, this.head, 0, 1.475, -0.012);
    this.humanHair.push(cap);
    for (const side of [-1, 1]) {
      const lock = mesh(new SphereGeometry(1, 8, 8), this.hair);
      lock.scale.set(0.025, 0.081, 0.029);
      lock.rotation.z = side * -0.12;
      this.attach(lock, this.head, side * 0.067, 1.449, -0.035);
      this.humanHair.push(lock);
    }
    const fringe = mesh(new SphereGeometry(1, 10, 6), this.hair);
    fringe.scale.set(0.056, 0.021, 0.018);
    fringe.rotation.z = -0.25;
    this.attach(fringe, this.head, -0.028, 1.503, 0.068);
    this.humanHair.push(fringe);
  }

  private buildHeadwear(): void {
    const brim = mesh(new CylinderGeometry(0.267, 0.278, 0.018, 24), this.coat);
    brim.scale.z = 0.83;
    brim.rotation.z = -0.045;
    const piping = mesh(new TorusGeometry(0.266, 0.008, 5, 24), this.brass);
    piping.rotation.x = Math.PI / 2;
    piping.scale.y = 0.83;
    piping.position.y = -0.005;
    const crown = mesh(hatCrown(), this.coat);
    crown.position.y = 0.173;
    const band = mesh(new CylinderGeometry(0.128, 0.142, 0.05, 16, 1, true), this.scarfMaterial);
    band.position.y = 0.033;
    const moon = mesh(new TorusGeometry(0.027, 0.009, 6, 14, Math.PI * 1.55), this.brass);
    moon.position.set(-0.064, 0.075, 0.123);
    moon.rotation.z = 0.33;
    this.witch.add(brim, piping, crown, band, moon);
    this.attach(this.witch, this.head, 0, 1.562, -0.018);

    // The opening faces +Z, leaving the eyes and mouth readable in the hood variant.
    const hood = mesh(new SphereGeometry(0.137, 18, 12,
      Math.PI * 0.74, Math.PI * 1.52, 0, Math.PI * 0.79), this.coat);
    hood.scale.set(0.9, 1.08, 1.02);
    this.hood.add(hood);
    this.attach(this.hood, this.head, 0, 1.46, -0.024);
  }

  private buildCoat(rig: Object3D): void {
    const waist = rig.getObjectByName('spine_01');
    const attach = (object: Object3D, joint: Object3D | undefined,
      x: number, y: number, z: number) => {
      object.name = 'keeper-coat-part';
      this.keeperCoat.push(object);
      this.attach(object, joint, x, y, z);
    };
    const vest = mesh(new LatheGeometry([
      new Vector2(0.121, -0.135), new Vector2(0.134, -0.075),
      new Vector2(0.159, 0.015), new Vector2(0.151, 0.078),
      new Vector2(0.092, 0.145),
    ], 18), this.coat);
    vest.scale.z = 0.82;
    attach(vest, this.spine, 0, 1.143, 0.003);
    const tunic = mesh(new CylinderGeometry(0.117, 0.16, 0.29, 14, 1, true), this.coat);
    tunic.scale.z = 0.81;
    attach(tunic, waist, 0, 0.922, 0);
    const belt = mesh(new CylinderGeometry(0.127, 0.132, 0.048, 16, 1, true), this.leather);
    belt.scale.z = 0.87;
    attach(belt, waist, 0, 1.001, 0);
    const buckle = mesh(new BoxGeometry(0.053, 0.044, 0.016), this.brass);
    attach(buckle, waist, 0, 1.003, 0.115);
    const buckleInset = mesh(new BoxGeometry(0.031, 0.025, 0.017), this.leather);
    attach(buckleInset, waist, 0, 1.003, 0.119);
    const collar = mesh(new CylinderGeometry(0.071, 0.19, 0.11, 16, 1, true), this.lining);
    collar.scale.z = 0.76;
    attach(collar, this.spine, 0, 1.268, -0.014);
    for (const side of [-1, 1]) {
      const panel = cloth(0.23, 0.39, side * 1.8, this.coat);
      attach(panel.mesh, this.spine, side * 0.118, 1.265, -0.098);
      this.clothPanels.push(panel);
      const lapel = mesh(new BoxGeometry(0.045, 0.19, 0.016), this.lining);
      lapel.rotation.z = side * -0.22;
      attach(lapel, this.spine, side * 0.064, 1.163, 0.115);
    }
    const clasp = mesh(new SphereGeometry(0.027, 10, 6), this.brass);
    clasp.scale.z = 0.42;
    attach(clasp, this.spine, 0, 1.265, 0.111);
    for (let index = 0; index < 3; index++) {
      const button = mesh(new SphereGeometry(0.011, 8, 6), this.brass);
      button.scale.z = 0.4;
      attach(button, waist, 0, 1.165 - index * 0.058, 0.127);
    }
  }

  private buildBoots(rig: Object3D): void {
    const position = new Vector3();
    for (const side of ['l', 'r']) {
      const foot = rig.getObjectByName('foot_' + side);
      const calf = rig.getObjectByName('calf_' + side);
      if (!foot) continue;
      foot.getWorldPosition(position);
      this.root.worldToLocal(position);
      const x = position.x;
      const y = position.y;
      const z = position.z;
      const toe = mesh(new SphereGeometry(1, 12, 8), this.bootLeather);
      toe.scale.set(0.066, 0.054, 0.121);
      this.attach(toe, foot, x, 0.056, z + 0.061);
      const sole = mesh(new CylinderGeometry(1, 1, 0.022, 14), this.sole);
      sole.scale.set(0.069, 1, 0.126);
      this.attach(sole, foot, x, 0.014, z + 0.061);
      const heel = mesh(new BoxGeometry(0.093, 0.036, 0.073), this.sole);
      this.attach(heel, foot, x, 0.023, z - 0.018);
      const shaft = mesh(new CylinderGeometry(0.059, 0.046, 0.181, 12), this.bootLeather);
      shaft.scale.z = 0.88;
      this.attach(shaft, calf, x, y + 0.08, z + 0.01);
      const cuff = mesh(new CylinderGeometry(0.064, 0.063, 0.038, 12), this.leather);
      cuff.scale.z = 0.9;
      this.attach(cuff, calf, x, y + 0.167, z + 0.01);
      const strap = mesh(new CylinderGeometry(0.053, 0.051, 0.027, 12), this.leather);
      strap.scale.z = 0.9;
      this.attach(strap, calf, x, y + 0.055, z + 0.01);
      const buckle = mesh(new BoxGeometry(0.026, 0.026, 0.009), this.brass);
      this.attach(buckle, calf, x, y + 0.055, z + 0.059);
      const inset = mesh(new BoxGeometry(0.013, 0.013, 0.01), this.bootLeather);
      this.attach(inset, calf, x, y + 0.055, z + 0.061);
      this.humanBoots.push(toe, sole, heel, shaft, cuff, strap, buckle, inset);
    }
  }

  private buildScarf(): void {
    const wrap = mesh(new TorusGeometry(0.083, 0.027, 8, 18), this.scarfMaterial);
    wrap.rotation.x = Math.PI / 2;
    wrap.scale.y = 0.81;
    this.scarf.add(wrap);
    const knot = mesh(new SphereGeometry(0.035, 10, 7), this.scarfMaterial);
    knot.scale.set(0.9, 0.75, 0.7);
    knot.position.set(0.072, -0.014, 0.056);
    this.scarf.add(knot);
    const tail = cloth(0.075, 0.28, 3.1, this.scarfMaterial);
    tail.mesh.position.set(0.078, -0.025, 0.051);
    tail.mesh.rotation.z = -0.20;
    tail.mesh.rotation.y = Math.PI;
    this.scarf.add(tail.mesh);
    this.clothPanels.push(tail);
    this.attach(this.scarf, this.spine, 0, 1.307, -0.014);
  }

  private buildSatchel(rig: Object3D): void {
    const pouch = mesh(new BoxGeometry(0.16, 0.18, 0.073), this.leather);
    const flap = mesh(new BoxGeometry(0.174, 0.07, 0.081), this.coat);
    flap.position.set(0, 0.057, 0.008);
    const clasp = mesh(new SphereGeometry(0.014, 8, 6), this.brass);
    clasp.scale.z = 0.35;
    clasp.position.set(0, 0.029, 0.051);
    const pages = mesh(new BoxGeometry(0.112, 0.102, 0.039), this.paper);
    pages.position.set(-0.007, 0.104, -0.013);
    pages.rotation.z = -0.13;
    const notebook = mesh(new BoxGeometry(0.121, 0.112, 0.011), this.scarfMaterial);
    notebook.position.set(-0.007, 0.102, 0.013);
    notebook.rotation.z = -0.13;
    this.satchel.add(pouch, pages, notebook, flap, clasp);
    this.attach(this.satchel, rig.getObjectByName('pelvis'), -0.172, 0.883, -0.007);
    const strap = mesh(new BoxGeometry(0.025, 0.37, 0.016), this.leather);
    strap.rotation.z = -0.28;
    // The strap belongs to the bag group so the wardrobe toggle removes both.
    this.attach(strap, this.spine, -0.095, 1.112, 0.13);
    this.strap = strap;
  }

  private buildLantern(): void {
    const handle = mesh(new TorusGeometry(0.035, 0.006, 5, 12), this.brass);
    handle.position.y = -0.03;
    const top = mesh(new CylinderGeometry(0.034, 0.068, 0.043, 6), this.brass);
    top.position.y = -0.083;
    const glass = mesh(new CylinderGeometry(0.053, 0.047, 0.115, 6), this.lampGlass);
    glass.position.y = -0.16;
    glass.castShadow = false;
    const bottom = mesh(new CylinderGeometry(0.059, 0.047, 0.026, 6), this.brass);
    bottom.position.y = -0.226;
    for (let index = 0; index < 6; index++) {
      const angle = index * Math.PI / 3;
      const bar = mesh(new BoxGeometry(0.009, 0.131, 0.009), this.brass);
      bar.position.set(Math.cos(angle) * 0.052, -0.161, Math.sin(angle) * 0.052);
      this.lantern.add(bar);
    }
    this.lampLight.position.y = -0.15;
    this.lantern.add(handle, top, glass, bottom, this.lampLight);
    this.attach(this.lantern, this.hand, 0.571, 1.264, -0.048);
  }

  setStyle(style: CharacterStyle): void {
    this.identity = style.character;
    const human = style.character === 'lantern-keeper' || style.character === 'plague-doctor' ||
      style.character === 'vampire-librarian';
    this.figure?.setVisible(false);
    let figure = this.figures.get(style.character);
    if (!figure && style.character !== 'lantern-keeper' && style.character !== 'plague-doctor') {
      figure = (style.character === 'vampire-librarian'
        ? createVampireFigure(this.figureRig, this.spectral)
        : createNatureFigure(style.character, this.figureRig, this.spectral) ??
          createCraftedFigure(style.character, this.figureRig, this.spectral)) ?? undefined;
      if (figure) this.figures.set(style.character, figure);
    }
    this.figure = figure ?? null;
    this.figure?.setStyle(style);
    this.figure?.setVisible(true);
    for (const part of this.humanBody) part.visible = human;
    for (const part of this.humanBoots) part.visible = human;
    for (const part of this.humanHair) {
      part.visible = human && style.character !== 'vampire-librarian';
    }
    const palette = CHARACTER_PALETTES[style.palette];
    this.physician.setStyle(human ? style : { ...style, coat: 'none', hat: 'none', mask: 'none' });
    for (const part of this.keeperCoat) part.visible = human && style.coat === 'keeper';
    this.coat.color.setHex(this.spectral ? 0x3b6c71 : palette.coat);
    this.lining.color.setHex(this.spectral ? 0x88c3bc : palette.lining);
    this.scarfMaterial.color.setHex(this.spectral ? 0xb4e3d0 : palette.scarf);
    this.leather.color.setHex(this.spectral ? 0x365156 : palette.leather);
    this.bootLeather.color.setHex(this.spectral ? 0x304c54 : 0x292932);
    this.brass.color.setHex(this.spectral ? 0xa3dbca : palette.brass);
    this.witch.visible = human && style.hat === 'witch';
    this.hood.visible = human && style.hat === 'hood';
    this.scarf.visible = human && style.scarf;
    this.satchel.visible = human && style.satchel;
    if (this.strap) this.strap.visible = human && style.satchel;
    this.lantern.visible = style.lantern;
    for (const paint of this.bodyPaint) {
      for (let index = 0; index < paint.positions.count; index++) {
        const x = Math.abs(paint.positions.getX(index));
        const y = paint.positions.getY(index);
        let color = this.spectral ? 0x5b9290 : palette.coat;
        if ((y > 1.475 && x < 0.105) || x > 0.79) {
          color = this.spectral ? SPECTRAL_SKIN : CHARACTER_SKINS[style.skin].color;
        }
        else if (x > 0.635 || y < 0.32) color = this.spectral ? 0x314f57 : 0x28252f;
        else if (y < 0.99) color = this.spectral ? 0x43656a : 0x252938;
        this.bodyColor.setHex(color);
        paint.colors.setXYZ(index, this.bodyColor.r, this.bodyColor.g, this.bodyColor.b);
      }
      paint.colors.needsUpdate = true;
    }
  }

  update(dt: number, speed: number, heading: number, reduced: boolean, acting: boolean): void {
    if (dt <= 0) return;
    const elapsed = Math.max(0, Math.min(dt, 0.08));
    this.time += elapsed;
    this.figure?.update(this.time, speed, reduced, acting);
    const blinkTime = (this.time + (this.spectral ? 1.6 : 0)) % 4.7;
    const blink = !reduced && blinkTime > 4.52
      ? Math.sin((blinkTime - 4.52) / 0.18 * Math.PI) : 0;
    for (const influences of this.blinks) influences[0] = blink;
    const motion = Math.min(4.8, Math.max(0, speed));
    const angle = this.hasHeading ? heading - this.lastHeading : 0;
    const turn = elapsed > 0 ? Math.atan2(Math.sin(angle), Math.cos(angle)) / elapsed : 0;
    this.lastHeading = heading;
    this.hasHeading = true;
    const target = reduced ? 0 : Math.max(-0.095, Math.min(0.095, -turn * motion * 0.012));
    this.turnLean += (target - this.turnLean) * (1 - Math.exp(-elapsed * 12));
    if (this.spine && !acting && !reduced) {
      this.spine.rotation.z += this.turnLean;
      this.spine.rotation.x += motion * 0.012;
      if (this.identity === 'bigfoot') this.spine.rotation.x += 0.09;
      if (this.identity === 'werewolf-gardener') this.spine.rotation.x += 0.13;
      if (this.identity === 'swamp-collector') this.spine.rotation.z +=
        Math.sin(this.time * (motion > 0.1 ? 3.6 : 0.9)) * 0.025;
      if (this.identity === 'stitched-doll') this.spine.rotation.z +=
        Math.sin(this.time * 2.5) * 0.028;
    }
    if (this.head && !acting && motion < 0.1 && !reduced) {
      this.head.rotation.y += Math.sin(this.time * 0.61) * 0.055;
      this.head.rotation.x += Math.sin(this.time * 0.43) * 0.016;
      if (this.identity === 'clockwork-doll') {
        this.head.rotation.y += Math.round(Math.sin(this.time * 0.8) * 3) * 0.025;
      }
    }
    for (const panel of this.clothPanels) {
      if (!panel.mesh.visible) continue;
      for (let index = 0; index < panel.positions.count; index++) {
        const offset = index * 3;
        const drop = Math.floor(index / CLOTH_COLUMNS) / (CLOTH_ROWS - 1);
        const sway = reduced ? 0 : Math.sin(this.time * (2.8 + motion) +
          drop * 2.3 + panel.phase) * (0.005 + motion * 0.004) * drop * drop;
        panel.positions.setXYZ(index, (panel.rest[offset] ?? 0) + sway * 0.6,
          panel.rest[offset + 1] ?? 0, (panel.rest[offset + 2] ?? 0) + sway -
          (reduced ? 0 : motion * 0.008 * drop * drop));
      }
      panel.positions.needsUpdate = true;
    }
    if (this.hand && this.lantern.visible) {
      // Keep the cage hanging vertically while its handle follows the animated hand.
      this.hand.getWorldQuaternion(this.inverseHand).invert();
      this.lanternFacing.setFromAxisAngle(UP, heading);
      const swing = reduced ? 0 : Math.sin(this.time * (3.1 + motion)) * motion * 0.018;
      this.lanternSwing.setFromAxisAngle(FORWARD, swing);
      this.lantern.quaternion.copy(this.inverseHand).multiply(this.lanternFacing)
        .multiply(this.lanternSwing);
    }
    this.lampGlass.emissiveIntensity = reduced ? 1.6 : 1.6 + Math.sin(this.time * 3.4) * 0.07;
  }
}
