import { Box3, CanvasTexture, Group, Mesh, Sprite, SpriteMaterial, SRGBColorSpace, Vector3 } from 'three';
import type { Material, Object3D } from 'three';
import { BAY, CRYPT_DEPTH, type Layout, type Point, type Room } from './manor-layout.ts';
import { prop } from './manor-models.ts';
import type { ManorAssets, Model, Size } from './manor-models.ts';
import { ROOM_PURPOSE_LABELS } from '../state/manor-rooms.ts';
import type { RoomPurpose } from '../state/manor-rooms.ts';

const WORK_AREAS: Record<RoomPurpose, readonly [string, string, string]> = {
  entry: ['INPUT', 'RESULT', 'VARIABLES & CALLS'],
  memory: ['SIZE', 'RETURN', 'ALLOCATE STORAGE'],
  control: ['CONDITION', 'RETURN', 'COMPARE & CHANGE'],
  output: ['VALUE', 'RETURN', 'WRITE OUTPUT'],
  study: ['INPUT', 'RETURN', 'EDIT FUNCTION'],
};

export interface Door {
  room: Room;
  panel: Object3D;
}

export interface Cutaway {
  bounds: Box3;
  materials: Material[];
  opacity: number;
}

export function buildManor(
  assets: ManorAssets, layout: Layout, purposes: ReadonlyMap<string, RoomPurpose>,
) {
  const root = new Group();
  const bays: { x: number; z: number; group: Group }[] = [];
  const doors: Door[] = [];
  const occluders: Object3D[] = [];
  const signs: Sprite[] = [];
  const lamps: Vector3[] = [];
  const hatches = new Map<string, Group>();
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
  const cutaway = <T extends Object3D>(object: T): T => {
    occluders.push(object);
    return object;
  };
  const wall = (parent: Group, x: number, z: number, w: number, turn = 0, h = 2.9) =>
    cutaway(place(parent, h < 1.5 ? 'lowWall' : 'wall', x, 0, z, [w, h, 0.37], turn));

  for (const wing of layout.wings) {
    for (let left = wing.bounds.left; left < wing.bounds.right; left += BAY) {
      const width = Math.min(BAY, wing.bounds.right - left);
      const x = left + width / 2;
      const group = new Group();
      root.add(group);
      bays.push({ x, z: wing.z, group });
      floor(group, 'stone', x, 0, wing.z, width, 4);
      place(group, 'medallion', x, 0.005, wing.z, [1.96, 0.026, 1.96]);
      if (!layout.rooms.some(room => room.wing === wing.index && room.side === -1 &&
          Math.abs(x - room.x) < BAY)) {
        lamp(group, x, 0, wing.z - 1.55);
      }
    }
    for (const x of [layout.west, east]) {
      const group = new Group();
      root.add(group);
      bays.push({ x, z: wing.z, group });
      const marker = manorSign(wing.index === 0 ? (x === east ? 'GARDEN ↓' : 'ENTRY WING') : 'WING ' + (wing.index + 1), true);
      marker.position.set(x, 2.28, wing.z);
      group.add(marker);
      signs.push(marker);
      place(group, 'standingLight', x + (x === east ? 1.55 : -1.55), 0, wing.z - 1.48, [0.38, 1.5]);
      lamps.push(new Vector3(x + (x === east ? 1.55 : -1.55), 1.37, wing.z - 1.48));
      if (wing.index === 0) continue;
      const center = (wing.z + layout.wings[wing.index - 1].z) / 2;
      for (const z of [center - 6, center, center + 6]) {
        const crossing = new Group();
        root.add(crossing);
        bays.push({ x, z, group: crossing });
        floor(crossing, 'stone', x, 0, z, 4, 6);
        for (const offset of [-2.05, 2.05]) {
          place(crossing, 'iron', x + offset, 0, z, [5.7, 0.66, 0.19], Math.PI / 2);
        }
        lamp(crossing, x - 1.54, 0, z);
      }
    }
  }

  for (const room of rooms) {
    const purpose = purposes.get(room.name) ?? 'study';
    const x = 0;
    const group = new Group();
    group.position.set(room.x, 0, layout.wings[room.wing].z);
    group.rotation.y = room.side === 1 ? Math.PI : 0;
    root.add(group);
    bays.push({ x: room.x, z: room.z, group });
    const material = purpose === 'memory' || purpose === 'control' ? 'stone' : 'wood';
    // Four floor sections leave a real shaft beneath the removable hatch.
    floor(group, material, -1.5125, 0, -5.9, 4.575, 7.8);
    floor(group, material, 3.1625, 0, -5.9, 1.275, 7.8);
    floor(group, material, 1.65, 0, -8.185, 1.75, 3.23);
    floor(group, material, 1.65, 0, -3.435, 1.75, 2.87);
    hatches.set(room.name, floor(group, material, 1.65, 0, -5.72, 1.75, 1.7));
    floor(group, 'dirt', 1.65, -2.9, -5.72, 1.75, 1.7);
    for (const z of [-6.62, -4.82]) {
      place(group, 'wall', 1.65, -2.9, z, [1.9, 2.9, 0.12]);
    }
    for (const x of [0.725, 2.575]) {
      place(group, 'wall', x, -2.9, -5.72, [0.12, 2.9, 1.8]);
    }
    wall(group, x - 2.72, -9.8, 2.15);
    wall(group, x + 2.72, -9.8, 2.15);
    cutaway(place(group, 'window', x, 0, -9.8, [3.3, 2.9, 0.42]));
    wall(group, x - 3.8, -5.9, 7.8, Math.PI / 2, 1.12);
    wall(group, x + 3.8, -5.9, 7.8, Math.PI / 2, 0.85);
    wall(group, x - 2.59, -2, 2.32, 0, 0.6);
    wall(group, x + 2.59, -2, 2.32, 0, 0.6);
    cutaway(place(group, 'doorway', x, 0, -2, [2.87, 2.8, 0.47]));
    place(group, 'column', x - 3.8, 0, -9.8, [0.72, 3.15]);
    place(group, 'column', x + 3.8, 0, -9.8, [0.72, 3.15]);
    const pivot = new Group();
    pivot.position.set(x - 0.86, 0, -1.96);
    group.add(pivot);
    place(pivot, 'iron', 0.86, 0, 0, [1.72, 1.92, 0.17]);
    cutaway(pivot);
    doors.push({ room, panel: pivot });
    const roomSign = manorSign(room.name + '()', false);
    roomSign.position.set(x, 2.54, -1.62);
    roomSign.scale.set(2.5, 0.625, 1);
    group.add(roomSign);
    signs.push(roomSign);
    const [inputArea, returnArea, workArea] = WORK_AREAS[purpose];
    for (const [label, sx, sz] of [
      [inputArea, -2.6, -2.7], [returnArea, 2.6, -2.7], [workArea, 0, -8.9]
    ] as const) {
      const marker = manorSign(label, true);
      marker.position.set(sx, 0.24, sz);
      marker.scale.set(sz < -8 ? 2.6 : 1.6, sz < -8 ? 0.65 : 0.4, 1);
      group.add(marker);
      signs.push(marker);
      place(group, 'medallion', sx, 0.006, sz, [0.9, 0.02, 0.9]);
    }
    place(group, purpose === 'memory' ? 'kitchen' : 'desk', x, 0, -7.5, [2.4, 1.07, 1.04]);
    place(group, 'shelf', x - 3.23, 0, -7.2, [1.75, 1.85, 0.52], -Math.PI / 2);
    place(group, 'chair', x + 3.32, 0, -8.45, [0.65], -0.65);
    place(group, purpose === 'control' ? 'banner' : 'blueBanner', 2.7, 0.95, -9.53, [0.98, 1.6]);
    const plaque = manorSign(ROOM_PURPOSE_LABELS[purpose], true);
    plaque.position.set(0, 2.3, -9.32);
    plaque.scale.set(3.3, 0.825, 1);
    group.add(plaque);
    signs.push(plaque);
    if (purpose === 'memory') {
      // A storage bay behind the bench; the door-to-bench aisle stays clear.
      place(group, 'lowWall', -2.75, 0, -8.9, [1.65, 0.72, 0.25]);
      for (const offset of [-2.8, 2.8]) {
        place(group, 'chest', offset, 0, -9.35, [0.8, 0.6]);
        place(group, 'cross', offset, 0.6, -9.4, [0.35, 0.5]);
      }
    } else if (purpose === 'control') {
      for (const side of [-1, 1]) {
        for (let step = 0; step < 4; step++) {
          place(group, 'medallion', side * (0.3 + step * 0.32), 0.012,
            -3.2 - step * 0.4, [0.55, 0.024, 0.55]);
        }
      }
      place(group, 'shield', -2.8, 0.15, -9.3, [1, 1.2]);
    } else if (purpose === 'output') {
      floor(group, 'stone', 0, 0.08, -8.9, 4.2, 1.2);
      place(group, 'bench', 0, 0.08, -9.2, [2.6, 0.75]);
    } else if (purpose === 'study') {
      place(group, 'shelf', 0, 0, -9.4, [3.2, 1.55, 0.5]);
    } else {
      place(group, 'medallion', 0, 0.012, -4.1, [2.35, 0.024, 2.35]);
    }
    const localLamp = (x: number, y: number, z: number) => {
      place(group, 'candle', x, y, z, [0.27, 0.48]);
      lamps.push(new Vector3(room.x - room.side * x, y + 0.51, layout.wings[room.wing].z - room.side * z));
    };
    localLamp(x + 0.74, 1.05, -7.42);
    localLamp(x - 2.7, 0, -2.5);
    place(group, 'torch', 2.95, 0.86, -9.53, [0.26, 0.76]);
    lamps.push(new Vector3(room.x - room.side * 2.95, 1.61, layout.wings[room.wing].z + room.side * 9.53));
    place(group, 'lantern', x - 2.6, 0.1, 1.65, [0.41]);
    lamps.push(new Vector3(room.x + 2.6 * room.side, 0.58, layout.wings[room.wing].z - 1.65 * room.side));
    if (room.name === 'main') {
      place(group, 'coffin', x - 3.1, 0, -4.25, [0.8, 0.32, 1.65], 0.15);
      place(group, 'pumpkin', x + 2.8, 0, -3.24, [0.64]);
    }
  }

  const outdoor = new Group();
  root.add(outdoor);
  bays.push({ x: east, z: 10, group: outdoor });
  floor(outdoor, 'dirt', east, 0, 4, 7, 4);
  place(outdoor, 'gardenArch', east, 0, 2.28, [3.4, 2.95, 0.68]);
  place(outdoor, 'tree', east - 3.4, -0.2, 4.5, [3.6, 5.3]);
  place(outdoor, 'tree', east + 3.8, -0.4, 7.4, [4.6, 6.4], 1.1);
  place(outdoor, 'orangePine', east + 4.5, -0.4, 4.0, [2.4, 3.7], 0.7);
  place(outdoor, 'pumpkin', east - 1.24, 0, 2.85, [0.62]);
  place(outdoor, 'yellowPumpkin', east + 1.3, 0, 2.88, [0.47]);
  place(outdoor, 'bench', east + 2.97, 0, 4.6, [1.8, 0.92], Math.PI / 2);
  place(outdoor, 'fence', east + 3.45, 0, 4.5, [3.5, 1.25, 0.2], Math.PI / 2);
  place(outdoor, 'fence', east - 3.45, 0, 4.5, [3.5, 1.25, 0.2], Math.PI / 2);
  place(outdoor, 'stairs', east, -CRYPT_DEPTH, 8, [3, CRYPT_DEPTH, 4]);
  place(outdoor, 'gardenArch', east, -CRYPT_DEPTH, 10.25, [3.4, 2.7, 0.72]);
  floor(outdoor, 'dirt', east, -CRYPT_DEPTH, 13, 9.6, 6);
  floor(outdoor, 'dirt', east, -CRYPT_DEPTH, 19, 9.6, 6);
  place(outdoor, 'tree', east + 5.3, -CRYPT_DEPTH - 0.45, 17.5, [4.1, 5.8], -0.8);
  place(outdoor, 'tree', east - 5.4, -CRYPT_DEPTH - 0.45, 21, [3.8, 5]);
  place(outdoor, 'shrine', east + 2.95, -CRYPT_DEPTH, 11.9, [1.55, 1.4]);
  place(outdoor, 'mausoleum', east, -CRYPT_DEPTH - 0.2, 22.5, [4.2, 4.3]);
  place(outdoor, 'memorial', east - 3.8, -CRYPT_DEPTH, 20.7, [1.22, 0.9]);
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
  root.updateMatrixWorld(true);
  const cutaways = occluders.map((part): Cutaway => {
    const materials: Material[] = [];
    part.traverse(object => {
      if (!(object instanceof Mesh)) return;
      const cloned = (Array.isArray(object.material) ? object.material : [object.material])
        .map(material => material.clone());
      object.material = Array.isArray(object.material) ? cloned : cloned[0];
      materials.push(...cloned);
    });
    return { bounds: new Box3().setFromObject(part), materials, opacity: 1 };
  });
  return { root, bays, doors, cutaways, lamps, signs, hatches };
}

export function manorSign(label: string, brass: boolean): Sprite {
  const canvas = document.createElement('canvas');
  canvas.width = 384;
  canvas.height = 96;
  const ink = canvas.getContext('2d')!;
  ink.font = '600 39px Georgia, serif';
  const width = Math.min(376, Math.ceil(ink.measureText(label).width) + 44);
  const left = (384 - width) / 2;
  ink.fillStyle = '#211b2a';
  ink.fillRect(left, 13, width, 70);
  ink.strokeStyle = brass ? '#daae69' : '#897186';
  ink.lineWidth = 2;
  ink.strokeRect(left + 3, 16, width - 6, 64);
  ink.fillStyle = brass ? '#ffdfa0' : '#f4ddbd';
  ink.textAlign = 'center';
  ink.textBaseline = 'middle';
  ink.fillText(label, 192, 49, width - 28);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map, depthWrite: false, fog: true, toneMapped: false }));
  sprite.scale.set(3.6, 0.9, 1);
  return sprite;
}

export function plotPosition(layout: Layout, index: number, firstRow: number): Point {
  return { x: layout.east + (index % 4 - 1.5) * 1.9, z: 14.3 + (Math.floor(index / 4) - firstRow) * 2.5 };
}
