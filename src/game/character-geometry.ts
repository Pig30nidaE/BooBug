import {
  BufferAttribute, BufferGeometry, CylinderGeometry, Mesh, MeshStandardMaterial,
} from 'three';

export const CLOTH_ROWS = 7;
export const CLOTH_COLUMNS = 6;

export interface ClothPanel {
  readonly mesh: Mesh;
  readonly positions: BufferAttribute;
  readonly rest: Float32Array;
  readonly phase: number;
}

export function mesh(geometry: BufferGeometry, material: MeshStandardMaterial): Mesh {
  const object = new Mesh(geometry, material);
  object.castShadow = true;
  object.receiveShadow = true;
  return object;
}

export function cloth(width: number, length: number, phase: number,
  material: MeshStandardMaterial): ClothPanel {
  const positions = new Float32Array(CLOTH_ROWS * CLOTH_COLUMNS * 3);
  const indices: number[] = [];
  for (let row = 0; row < CLOTH_ROWS; row++) {
    const v = row / (CLOTH_ROWS - 1);
    for (let column = 0; column < CLOTH_COLUMNS; column++) {
      const u = column / (CLOTH_COLUMNS - 1);
      const i = (row * CLOTH_COLUMNS + column) * 3;
      positions[i] = (u - 0.5) * width * (0.8 + v * 0.2);
      positions[i + 1] = -v * length + Math.sin(u * Math.PI) * 0.018 * v;
      positions[i + 2] = -v * 0.075 + Math.cos(u * Math.PI * 4) * 0.009 * v;
      if (row < CLOTH_ROWS - 1 && column < CLOTH_COLUMNS - 1) {
        const a = row * CLOTH_COLUMNS + column;
        indices.push(a, a + CLOTH_COLUMNS, a + 1,
          a + 1, a + CLOTH_COLUMNS, a + CLOTH_COLUMNS + 1);
      }
    }
  }
  const geometry = new BufferGeometry();
  const attribute = new BufferAttribute(positions, 3);
  geometry.setAttribute('position', attribute);
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const object = mesh(geometry, material);
  object.frustumCulled = false;
  return { mesh: object, positions: attribute, rest: positions.slice(), phase };
}

export function hatCrown(): BufferGeometry {
  // The crooked tip is part of the mesh, so the silhouette survives every camera angle.
  const geometry = new CylinderGeometry(0.008, 0.14, 0.35, 16, 7, false);
  const positions = geometry.getAttribute('position');
  for (let i = 0; i < positions.count; i++) {
    const height = (positions.getY(i) + 0.175) / 0.35;
    const bend = Math.max(0, height - 0.38);
    positions.setXYZ(i, positions.getX(i) + bend * bend * 0.27,
      positions.getY(i) - bend * bend * 0.10, positions.getZ(i) - height * height * 0.045);
  }
  geometry.computeVertexNormals();
  return geometry;
}
