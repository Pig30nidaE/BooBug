import {
  BoxGeometry, CylinderGeometry, Group, LatheGeometry, SphereGeometry, TorusGeometry, Vector2,
  Vector3,
} from 'three';
import type { CharacterStyle } from '../state/character-style.ts';
import { CHARACTER_CATALOG } from '../state/character-style.ts';
import { cloth, hatCrown, mesh } from './character-geometry.ts';
import type { FigureFit, FigureKit } from './character-figure.ts';

/** Garments use each body's measurements; panels remain separate from the body material. */
export function figureOutfit(kit: FigureKit, kind: CharacterStyle['coat'], fit: FigureFit): void {
  if (kind === 'none') return;
  const wearing = (style: CharacterStyle) => style.coat === kind;
  const depth = fit.depth + 0.032;
  const width = fit.halfWidth + 0.025;
  const center = (fit.top + fit.waist) / 2;
  const top = fit.top - center;
  const bottom = fit.waist - center;
  if (kind === 'apron') {
    const bib = mesh(new BoxGeometry(width * 1.35, fit.top - fit.waist, 0.024), kit.cloth);
    bib.name = kit.id + '-apron-bib';
    kit.part(bib, 'spine_03', 0, center, depth, wearing);
    const pocket = mesh(new BoxGeometry(width * 0.9, 0.09, 0.03), kit.lining);
    kit.part(pocket, 'spine_03', 0, center - 0.035, depth + 0.02, wearing);
    for (const side of [-1, 1]) {
      const strap = mesh(new BoxGeometry(0.026, fit.top - fit.waist, 0.025), kit.leather);
      strap.rotation.z = side * 0.25;
      kit.part(strap, 'spine_03', side * width * 0.5, center + 0.04, depth, wearing);
    }
  } else {
    const body = mesh(new LatheGeometry([
      new Vector2(width * 0.96, bottom - 0.035), new Vector2(width, bottom * 0.35),
      new Vector2(width * 1.04, top * 0.35), new Vector2(width * 0.94, top * 0.76),
      new Vector2(width * 0.48, top),
    ], 20), kit.cloth);
    body.scale.z = depth / width;
    body.name = kit.id + '-' + kind + '-bodice';
    kit.part(body, 'spine_03', 0, center, 0, wearing);
    for (const side of [-1, 1]) {
      const lapel = mesh(new BoxGeometry(width * 0.23, (fit.top - fit.waist) * 0.7, 0.018),
        kit.lining);
      lapel.rotation.z = side * -0.2;
      kit.part(lapel, 'spine_03', side * width * 0.29, center + 0.02, depth, wearing);
    }
    for (let index = 0; index < (kind === 'field-jacket' ? 4 : 3); index++) {
      const button = mesh(new SphereGeometry(0.01, 8, 6), kit.metal);
      button.scale.z = 0.4;
      kit.part(button, 'spine_03', 0.025, fit.top - 0.06 - index * 0.055,
        depth + 0.015, wearing);
    }
  }
  if (kind === 'field-jacket' || kind === 'patchwork' || kind === 'tailcoat' ||
    kind === 'scholar') {
    for (const side of ['l', 'r']) {
      const upper = kit.rig.position('upperarm_' + side);
      const elbow = kit.rig.position('lowerarm_' + side);
      const wrist = kit.rig.position('hand_' + side);
      const radius = fit.halfWidth * (kind === 'tailcoat' ? 0.34 : 0.46);
      const upperSleeve = mesh(new CylinderGeometry(radius, radius * 0.85,
        upper.distanceTo(elbow) + 0.04, 12), kit.cloth);
      upperSleeve.name = kit.id + '-' + kind + '-sleeve-upper-' + side;
      upperSleeve.quaternion.setFromUnitVectors(new Vector3(0, 1, 0),
        upper.clone().sub(elbow).normalize());
      const middle = upper.clone().add(elbow).multiplyScalar(0.5);
      kit.part(upperSleeve, 'upperarm_' + side, middle.x, middle.y, middle.z, wearing);
      const lowerSleeve = mesh(new CylinderGeometry(radius * 0.86, radius * 0.7,
        elbow.distanceTo(wrist) * 0.84, 12), kit.cloth);
      lowerSleeve.name = kit.id + '-' + kind + '-sleeve-lower-' + side;
      lowerSleeve.quaternion.setFromUnitVectors(new Vector3(0, 1, 0),
        elbow.clone().sub(wrist).normalize());
      middle.copy(elbow).lerp(wrist, 0.42);
      kit.part(lowerSleeve, 'lowerarm_' + side, middle.x, middle.y, middle.z, wearing);
    }
  }
  const belt = mesh(new CylinderGeometry(width * 0.98, width * 0.99, 0.035, 20, 1, true),
    kit.leather);
  belt.scale.z = depth / width;
  kit.part(belt, 'spine_01', 0, fit.waist, 0, wearing);
  const buckle = mesh(new BoxGeometry(0.044, 0.033, 0.018), kit.metal);
  kit.part(buckle, 'spine_01', 0.045, fit.waist, depth, wearing);
  if (kind === 'waistcoat') return;
  const length = fit.waist - fit.hem;
  if (kind === 'apron') {
    const panel = cloth(width * 1.5, length, 0.8, kit.cloth);
    panel.mesh.name = kit.id + '-apron-skirt';
    kit.part(panel.mesh, 'spine_01', 0, fit.waist, depth, wearing);
    for (let index = 0; index < panel.positions.count; index++) {
      const z = -panel.positions.getZ(index);
      panel.positions.setZ(index, z);
      panel.rest[index * 3 + 2] = z;
    }
    panel.mesh.geometry.computeVertexNormals();
    kit.panels.push(panel);
  } else {
    for (let index = 0; index < (kind === 'tailcoat' ? 2 : 4); index++) {
      const side = index % 2 === 0 ? -1 : 1;
      const back = index < 2;
      const panel = cloth(width * (kind === 'ghost-shroud' ? 1.25 : 1.1),
        length * (back ? 1 : 0.84), index * 1.4, kit.cloth);
      panel.mesh.name = kit.id + '-' + kind + '-hem-' + index;
      panel.mesh.rotation.y = side * (back ? -0.38 : 0.38);
      if (!back) {
        for (let vertex = 0; vertex < panel.positions.count; vertex++) {
          const z = -panel.positions.getZ(vertex);
          panel.positions.setZ(vertex, z);
          panel.rest[vertex * 3 + 2] = z;
        }
      }
      panel.mesh.geometry.computeVertexNormals();
      kit.part(panel.mesh, 'spine_01', side * width * 0.55, fit.waist,
        depth * (back ? -0.8 : 0.88), wearing);
      kit.panels.push(panel);
    }
  }
  if (kind === 'scholar') {
    for (const side of [-1, 1]) {
      const collar = mesh(new BoxGeometry(width * 0.58, 0.15, 0.035), kit.lining);
      collar.rotation.z = side * 0.32;
      kit.part(collar, 'spine_03', side * width * 0.55, fit.top + 0.04, -0.035, wearing);
    }
  }
  if (kind === 'patchwork' || kind === 'field-jacket') {
    for (const side of [-1, 1]) {
      const patch = mesh(new BoxGeometry(width * 0.48, 0.09, 0.018), kit.lining);
      patch.rotation.z = side * 0.09;
      kit.part(patch, 'spine_03', side * width * 0.55, center - 0.035, depth, wearing);
      if (kind !== 'patchwork') continue;
      for (let index = 0; index < 4; index++) {
        const stitch = mesh(new BoxGeometry(0.008, 0.026, 0.01), kit.accent);
        stitch.rotation.z = 0.25;
        kit.part(stitch, 'spine_03', side * width * 0.55 + (index - 1.5) * 0.023,
          center + 0.01, depth + 0.015, wearing);
      }
    }
  }
}

export function figureHeadwear(kit: FigureKit, fit: FigureFit): void {
  for (const hat of CHARACTER_CATALOG[kit.id].hats) {
    if (hat === 'none') continue;
    const group = new Group();
    group.name = kit.id + '-hat-' + hat;
    if (hat === 'hood') {
      const hood = mesh(new SphereGeometry(1, 18, 12, Math.PI * 0.74,
        Math.PI * 1.52, 0, Math.PI * 0.79), kit.cloth);
      hood.scale.set(fit.headRadius * 1.3, fit.headRadius * 1.55, fit.headRadius * 1.35);
      group.add(hood);
      kit.part(group, 'Head', 0, fit.headY, fit.headZ ?? 0, style => style.hat === hat);
      continue;
    }
    const brim = mesh(new CylinderGeometry(0.25, 0.255, 0.014, 24), kit.cloth);
    brim.scale.z = 0.85;
    group.add(brim);
    const height = hat === 'top-hat' ? 0.22 : 0.12;
    const crown = mesh(hat === 'witch' ? hatCrown()
      : new CylinderGeometry(0.115, 0.139, height, 20), kit.cloth);
    crown.position.y = hat === 'witch' ? 0.17 : height / 2;
    group.add(crown);
    const ribbon = mesh(new CylinderGeometry(0.136, 0.142, 0.032, 20, 1, true), kit.leather);
    ribbon.position.y = 0.03;
    const clasp = mesh(new BoxGeometry(0.035, 0.025, 0.01), kit.metal);
    clasp.position.set(-0.045, 0.032, 0.136);
    group.add(ribbon, clasp);
    group.scale.setScalar(fit.headRadius / 0.11);
    kit.part(group, 'Head', 0, fit.hatY ?? fit.headY + fit.headRadius * 0.8,
      fit.headZ ?? 0, style => style.hat === hat);
  }
}

export function figureAccessories(kit: FigureKit, fit: FigureFit): void {
  const scarf = new Group();
  scarf.name = kit.id + '-scarf';
  const wrap = mesh(new TorusGeometry(fit.halfWidth * 0.45, 0.022, 8, 18), kit.lining);
  wrap.rotation.x = Math.PI / 2;
  wrap.scale.y = fit.depth / fit.halfWidth;
  const tail = cloth(0.07, 0.26, 2.7, kit.lining);
  tail.mesh.position.set(0.07, -0.015, fit.depth * 0.5);
  tail.mesh.rotation.y = Math.PI;
  scarf.add(wrap, tail.mesh);
  kit.part(scarf, 'spine_03', 0, fit.top + 0.025, 0, style => style.scarf);
  kit.panels.push(tail);
  const bag = new Group();
  bag.name = kit.id + '-satchel';
  const pouch = mesh(new BoxGeometry(0.16, 0.17, 0.08), kit.leather);
  const flap = mesh(new BoxGeometry(0.17, 0.065, 0.085), kit.cloth);
  flap.position.y = 0.05;
  const clasp = mesh(new BoxGeometry(0.025, 0.025, 0.009), kit.metal);
  clasp.position.set(0, 0.025, 0.05);
  const pages = mesh(new BoxGeometry(0.11, 0.07, 0.04), kit.accent);
  pages.position.y = 0.1;
  bag.add(pouch, flap, clasp, pages);
  kit.part(bag, 'pelvis', -fit.halfWidth - 0.035, fit.waist - 0.12, 0,
    style => style.satchel);
  const strap = mesh(new BoxGeometry(0.026, fit.top - fit.waist + 0.1, 0.018), kit.leather);
  strap.rotation.z = -0.4;
  kit.part(strap, 'spine_03', -fit.halfWidth * 0.55, (fit.top + fit.waist) / 2,
    fit.depth + 0.025, style => style.satchel);
}
