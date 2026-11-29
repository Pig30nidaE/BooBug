import { CylinderGeometry, DoubleSide, Mesh, MeshStandardMaterial, SphereGeometry } from 'three';
import type { Group, Object3D } from 'three';

export function dressExplorer(root: Group, rig: Object3D): void {
  root.updateMatrixWorld(true);
  const head = rig.getObjectByName('Head');
  const spine = rig.getObjectByName('spine_03');
  const velvet = new MeshStandardMaterial({ color: 0x3f2a65, roughness: 0.93, side: DoubleSide });
  const collar = new MeshStandardMaterial({ color: 0x6c427c, roughness: 0.88, side: DoubleSide });
  const brass = new MeshStandardMaterial({ color: 0xd99448, metalness: 0.38, roughness: 0.6 });
  const fit = (object: Mesh, joint: Object3D | undefined, y: number, z: number) => {
    object.position.set(0, y, z);
    object.castShadow = true;
    root.add(object);
    joint?.attach(object);
  };
  // Leave the face uncovered. The silhouette turns with the head and upper body.
  const hood = new Mesh(new SphereGeometry(0.155, 14, 10, Math.PI / 2, Math.PI * 1.48, 0, Math.PI * 0.78), velvet);
  hood.scale.set(0.88, 1.06, 1.05);
  fit(hood, head, 1.45, -0.038);
  const mantle = new Mesh(new CylinderGeometry(0.20, 0.24, 0.62, 12, 1, true, Math.PI * 0.32, Math.PI * 1.36), velvet);
  mantle.scale.set(1.04, 1, 0.66);
  fit(mantle, spine, 0.99, -0.055);
  const tunic = new Mesh(new CylinderGeometry(0.15, 0.205, 0.44, 12, 1, true), velvet);
  tunic.scale.z = 0.81;
  fit(tunic, rig.getObjectByName('spine_01'), 0.89, 0.015);
  const shoulder = new Mesh(new CylinderGeometry(0.07, 0.23, 0.22, 12, 1, true), collar);
  shoulder.scale.z = 0.8;
  fit(shoulder, spine, 1.235, 0.015);
  const fastener = new Mesh(new SphereGeometry(0.034, 8, 6), brass);
  fastener.scale.z = 0.48;
  fit(fastener, spine, 1.22, 0.126);
}
