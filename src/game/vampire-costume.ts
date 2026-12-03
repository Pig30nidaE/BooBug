import { ConeGeometry, SphereGeometry } from 'three';
import { FigureKit } from './character-figure.ts';
import type { FigureRig } from './character-figure.ts';
import { mesh } from './character-geometry.ts';

/** Original librarian silhouette: swept hair, widow's peak, pointed ears and high collar. */
export function createVampireFigure(rig: FigureRig, spectral: boolean): FigureKit {
  const kit = new FigureKit('vampire-librarian', rig, spectral);
  const cap = mesh(new SphereGeometry(1, 18, 12, 0, Math.PI * 2, 0, 1.55), kit.leather);
  const hairline = cap.geometry.getAttribute('position');
  for (let index = 0; index < hairline.count; index++) {
    if (hairline.getZ(index) > 0.1) {
      hairline.setY(index, Math.max(0.62, hairline.getY(index)));
    }
  }
  cap.geometry.computeVertexNormals();
  cap.scale.set(0.094, 0.116, 0.112);
  kit.part(cap, 'Head', 0, 1.469, -0.02);
  const peak = mesh(new ConeGeometry(0.032, 0.04, 3), kit.leather);
  peak.rotation.z = Math.PI;
  peak.scale.z = 0.25;
  kit.part(peak, 'Head', 0, 1.551, 0.085);
  for (const side of [-1, 1]) {
    const ear = mesh(new ConeGeometry(0.034, 0.112, 4), kit.skin);
    ear.rotation.z = -side * 0.56;
    ear.scale.z = 0.4;
    kit.part(ear, 'Head', side * 0.094, 1.488, -0.004);
    const fang = mesh(new ConeGeometry(0.008, 0.024, 6), kit.accent);
    fang.rotation.z = Math.PI;
    kit.part(fang, 'Head', side * 0.022, 1.427, 0.087, style => style.mask === 'none');
  }
  kit.outfit('scholar', {
    halfWidth: 0.165, depth: 0.133, top: 1.29, waist: 1, hem: 0.57,
    headY: 1.47, headRadius: 0.11,
  });
  return kit;
}
