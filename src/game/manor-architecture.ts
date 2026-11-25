import { Group, Mesh, Vector3 } from 'three';
import type { Material, Object3D } from 'three';
import { CRYPT_DEPTH, type Layout, type Point, type Room } from './manor-layout.ts';
import { prop } from './manor-models.ts';
import type { ManorAssets, Model, Size } from './manor-models.ts';

export interface Door {
  room: Room;
  panel: Object3D;
  cutaway: Material[];
  opacity: number;
}

export function buildManor(assets: ManorAssets, layout: Layout) {
  const root = new Group();
  const bays: { x: number; group: Group }[] = [];
  const doors: Door[] = [];
  const lamps: Vector3[] = [];
  const { east, rooms } = layout;
  const place = (
    parent: Group, model: Model, x: number, y: number, z: number, size: Size, turn = 0,
  ) => {
    const object = prop(assets, model, size);
    object.position.set(x, y, z);
    object.rotation.y = turn;
    parent.add(object);
    return object;
  };
  const floor = (
    parent: Group, model: Model, x: number, y: number, z: number, w: number, depth: number,
  ) => place(parent, model, x, y - 0.17, z, [w, 0.17, depth]);
  const lamp = (parent: Group, x: number, y: number, z: number) => {
    place(parent, 'candle', x, y, z, [0.27, 0.48]);
    lamps.push(new Vector3(x, y + 0.51, z));
  };
  const wall = (parent: Group, x: number, z: number, w: number, turn = 0, h = 2.9) =>
    place(parent, h < 1.5 ? 'lowWall' : 'wall', x, 0, z, [w, h, 0.37], turn);

  for (const [i, room] of rooms.entries()) {
    const x = room.x;
    const group = new Group();
    root.add(group);
    bays.push({ x, group });
    place(group, 'tree', x - 3.9, -0.6, 4.4, [3.4, 3.9], i * 1.3);
    place(group, 'iron', x, -0.23, 2.65, [7.8, 0.85, 0.2]);
    floor(group, 'stone', x, 0, 0, 8, 4);
    floor(group, 'wood', x, 0, -5.9, 7.6, 7.8);
    wall(group, x - 2.72, -9.8, 2.15);
    wall(group, x + 2.72, -9.8, 2.15);
    place(group, 'window', x, 0, -9.8, [3.3, 2.9, 0.42]);
    wall(group, x - 3.8, -5.9, 7.8, Math.PI / 2, 1.12);
    wall(group, x + 3.8, -5.9, 7.8, Math.PI / 2, 0.85);
    wall(group, x - 2.59, -2, 2.32, 0, 0.6);
    wall(group, x + 2.59, -2, 2.32, 0, 0.6);
    const frame = place(group, 'doorway', x, 0, -2, [2.87, 2.8, 0.47]);
    place(group, 'column', x - 3.8, 0, -9.8, [0.72, 3.15]);
    place(group, 'column', x + 3.8, 0, -9.8, [0.72, 3.15]);
    const pivot = new Group();
    pivot.position.set(x - 0.86, 0, -1.96);
    group.add(pivot);
    place(pivot, 'iron', 0.86, 0, 0, [1.72, 1.92, 0.17]);
    const cutaway: Material[] = [];
    for (const part of [frame, pivot]) {
      part.traverse(object => {
        if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
        const material = object.material.clone();
        material.transparent = true;
        object.material = material;
        cutaway.push(material);
      });
    }
    doors.push({ room, panel: pivot, cutaway, opacity: 1 });
    place(group, i % 2 ? 'kitchen' : 'desk', x, 0, -7.5, [2.4, 1.07, 1.04]);
    place(group, 'shelf', x - 2.8, 0, -7.2, [1.75, 1.85, 0.52], -Math.PI / 2);
    place(group, 'chair', x + 2.5, 0, -8.45, [0.65], -0.65);
    place(group, i % 2 ? 'banner' : 'blueBanner', x + 2.7, 0.95, -9.53, [0.98, 1.6]);
    lamp(group, x + 0.74, 1.05, -7.42);
    lamp(group, x - 2.7, 0, -2.5);
    place(group, 'lantern', x - 2.6, 0.1, 1.65, [0.41]);
    lamps.push(new Vector3(x - 2.6, 0.58, 1.65));
    if (i === 0) {
      place(group, 'coffin', x - 2.47, 0, -4.25, [0.8, 0.32, 1.65], 0.15);
      place(group, 'pumpkin', x + 2.8, 0, -3.24, [0.64]);
    }
  }

  const outdoor = new Group();
  root.add(outdoor);
  bays.push({ x: east, group: outdoor });
  floor(outdoor, 'stone', east + 0.75, 0, 0, 5.5, 4);
  floor(outdoor, 'dirt', east, 0, 4, 7, 4);
  place(outdoor, 'gardenArch', east, 0, 2.28, [3.4, 2.95, 0.68]);
  place(outdoor, 'tree', east - 3.4, -0.2, 4.5, [3.6, 5.3]);
  place(outdoor, 'tree', east + 3.8, -0.4, 7.4, [4.6, 6.4], 1.1);
  place(outdoor, 'pumpkin', east - 1.24, 0, 2.85, [0.62]);
  place(outdoor, 'pumpkin', east + 1.3, 0, 2.88, [0.47]);
  place(outdoor, 'fence', east + 3.45, 0, 4.5, [3.5, 1.25, 0.2], Math.PI / 2);
  place(outdoor, 'fence', east - 3.45, 0, 4.5, [3.5, 1.25, 0.2], Math.PI / 2);
  place(outdoor, 'stairs', east, -CRYPT_DEPTH, 8, [3, CRYPT_DEPTH, 4]);
  place(outdoor, 'gardenArch', east, -CRYPT_DEPTH, 10.25, [3.4, 2.7, 0.72]);
  floor(outdoor, 'dirt', east, -CRYPT_DEPTH, 13, 9.6, 6);
  floor(outdoor, 'dirt', east, -CRYPT_DEPTH, 19, 9.6, 6);
  place(outdoor, 'tree', east + 5.3, -CRYPT_DEPTH - 0.45, 17.5, [4.1, 5.8], -0.8);
  place(outdoor, 'tree', east - 5.4, -CRYPT_DEPTH - 0.45, 21, [3.8, 5]);
  place(outdoor, 'shrine', east + 2.95, -CRYPT_DEPTH, 11.9, [1.55, 1.4]);
  place(outdoor, 'round', east - 3.6, -CRYPT_DEPTH, 12.5, [0.83]);
  for (const z of [12, 16, 20]) {
    for (const sign of [-1, 1]) {
      place(outdoor, 'iron', east + sign * 4.65, -CRYPT_DEPTH, z, [4, 1.3, 0.2], Math.PI / 2);
    }
  }
  for (const sign of [-1, 1]) {
    place(outdoor, 'pumpkin', east + 4.18 * sign, -CRYPT_DEPTH, 19.9, [0.72]);
    lamp(outdoor, east + 1.9 * sign, -CRYPT_DEPTH, 10.9);
    lamp(outdoor, east + 4.02 * sign, -CRYPT_DEPTH, 16.5);
  }
  return { root, bays, doors, lamps };
}

export function plotPosition(layout: Layout, index: number, firstRow: number): Point {
  return { x: layout.east + (index % 4 - 1.5) * 1.9, z: 14.3 + (Math.floor(index / 4) - firstRow) * 2.5 };
}
