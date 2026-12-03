import { BoxGeometry, ExtrudeGeometry, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Shape } from 'three';
import { BAY, HALL_HALF } from './manor-layout.ts';
import type { Layout } from './manor-layout.ts';

type Box = readonly [x: number, y: number, z: number, width: number, height: number, depth: number];

// Only the elevated shell is new in rooms: the furnished, cutaway lower walls stay intact.
export function buildFirstPersonInterior(layout: Layout) {
  const root = new Group();
  root.visible = false;
  const masonry: Box[] = [];
  const timber: Box[] = [];
  const height = 3.75;
  const box = (list: Box[], x: number, bottom: number, z: number, width: number, h: number, depth: number) => {
    list.push([x, bottom + h / 2, z, width, h, depth]);
  };

  for (const room of layout.rooms) {
    const hall = layout.wings[room.wing].z;
    const at = (list: Box[], x: number, bottom: number, z: number, width: number, h: number, depth: number) =>
      box(list, room.x - room.side * x, bottom, hall - room.side * z, width, h, depth);

    // The two side walls have different cutaway heights; meet each without a seam.
    at(masonry, -3.8, 1.12, -5.9, 0.37, height - 1.12, 7.8);
    at(masonry, 3.8, 0.85, -5.9, 0.37, height - 0.85, 7.8);
    at(masonry, -2.59, 0.6, -2, 2.32, height - 0.6, 0.37);
    at(masonry, 2.59, 0.6, -2, 2.32, height - 0.6, 0.37);
    // Leave the doorway and its existing pointed arch unobstructed.
    at(masonry, 0, 3.4, -2, 2.86, height - 3.4, 0.37);
    at(masonry, 0, 2.9, -9.8, 7.6, height - 2.9, 0.37);
    at(masonry, 0, height, -5.9, 7.6, 0.18, 7.8);
    for (const z of [-3.6, -6.2, -8.8]) {
      at(timber, 0, 3.48, z, 7.6, 0.27, 0.2);
    }
    // Uprights frame the work area without intruding into the desk or its approach.
    for (const x of [-3.62, 3.62]) {
      at(timber, x, 1.2, -9.55, 0.22, 2.55, 0.22);
    }
  }

  for (const wing of layout.wings) {
    const { left, right } = wing.bounds;
    box(masonry, (left + right) / 2, height, wing.z, right - left, 0.18, HALL_HALF * 2);
    for (let x = left + BAY / 2; x < right; x += BAY) {
      box(timber, x, 3.48, wing.z, 0.2, 0.27, HALL_HALF * 2);
    }
    for (const side of [-1, 1] as const) {
      // Room fronts, cross-wing passages, and the garden exit must remain open.
      const openings: [number, number][] = layout.rooms
        .filter(room => room.wing === wing.index && room.side === side)
        .map(room => [room.x - 3.8, room.x + 3.8]);
      const hasSpine = side === -1 ? wing.index < layout.wings.length - 1 : wing.index > 0;
      if (hasSpine) {
        for (const x of [layout.west, layout.east]) openings.push([x - HALL_HALF, x + HALL_HALF]);
      }
      if (wing.index === 0 && side === 1) openings.push([layout.east - 1.8, layout.east + 1.8]);
      openings.sort((a, b) => a[0] - b[0]);
      let cursor = left;
      for (const [start, end] of openings) {
        const edge = Math.min(right, start);
        if (edge > cursor) box(masonry, (cursor + edge) / 2, 0, wing.z + side * HALL_HALF, edge - cursor, height, 0.25);
        cursor = Math.max(cursor, end);
      }
      if (cursor < right) box(masonry, (cursor + right) / 2, 0, wing.z + side * HALL_HALF, right - cursor, height, 0.25);
    }
  }

  for (let index = 1; index < layout.wings.length; index++) {
    const back = layout.wings[index].z + HALL_HALF;
    const front = layout.wings[index - 1].z - HALL_HALF;
    const depth = front - back;
    for (const x of [layout.west, layout.east]) {
      box(masonry, x, height, (back + front) / 2, HALL_HALF * 2, 0.18, depth);
      for (const side of [-1, 1]) {
        box(masonry, x + side * HALL_HALF, 0, (back + front) / 2, 0.25, height, depth);
      }
      for (let z = back + 3; z < front; z += 6) {
        box(timber, x, 3.48, z, HALL_HALF * 2, 0.27, 0.2);
      }
    }
  }

  const geometry = new BoxGeometry(1, 1, 1);
  const materials = [
    new MeshStandardMaterial({ color: 0x556d82, roughness: 0.95 }),
    new MeshStandardMaterial({ color: 0x71492f, roughness: 0.9 }),
  ];
  const transform = new Matrix4();
  const meshes = [masonry, timber].map((boxes, index) => {
    const mesh = new InstancedMesh(geometry, materials[index], boxes.length);
    boxes.forEach(([x, y, z, width, h, depth], instance) => {
      transform.makeScale(width, h, depth);
      transform.setPosition(x, y, z);
      mesh.setMatrixAt(instance, transform);
    });
    mesh.instanceMatrix.needsUpdate = true;
    root.add(mesh);
    return mesh;
  });
  const profile = new Shape();
  profile.moveTo(-1.37, 0);
  profile.lineTo(-1.37, 1.91);
  profile.quadraticCurveTo(-1.37, 2.68, 0, 3.33);
  profile.quadraticCurveTo(1.37, 2.68, 1.37, 1.91);
  profile.lineTo(1.37, 0);
  profile.lineTo(1.18, 0);
  profile.lineTo(1.18, 1.91);
  profile.quadraticCurveTo(1.18, 2.54, 0, 3.08);
  profile.quadraticCurveTo(-1.18, 2.54, -1.18, 1.91);
  profile.lineTo(-1.18, 0);
  profile.closePath();
  const archGeometry = new ExtrudeGeometry(profile, { depth: 0.16, bevelEnabled: false });
  const arches = new InstancedMesh(archGeometry, materials[0], layout.rooms.length * 2);
  let archIndex = 0;
  for (const room of layout.rooms) {
    for (const back of [false, true]) {
      transform.makeScale(back ? 1.47 : 1, back ? 1.07 : 1, 1);
      transform.setPosition(room.x, 0, back ? room.bench.z + 2.18 * room.side : room.door.z);
      arches.setMatrixAt(archIndex++, transform);
    }
  }
  arches.instanceMatrix.needsUpdate = true;
  root.add(arches);
  return {
    root,
    dispose: () => {
      for (const mesh of meshes) mesh.dispose();
      geometry.dispose();
      for (const material of materials) material.dispose();
      arches.dispose();
      archGeometry.dispose();
    },
  };
}
