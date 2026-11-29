import { type FloorGrid, isOpenAt } from './flow-grid.ts';

export interface Point {
  x: number;
  z: number;
}

interface Bounds {
  left: number;
  right: number;
  back: number;
  front: number;
}

export interface Room extends Point {
  name: string;
  bounds: Bounds;
  door: Point;
  bench: Point;
  // Half the interior width; rooms with a flow plan size themselves to it.
  half: number;
  // True for rooms without a plan: they keep the workbench, shelf, chair (and coffin).
  furnished: boolean;
  // Flow rooms: which floor cells are corridor (room coordinates, x relative to the centre).
  grid?: FloorGrid;
}

export interface RoomSize {
  depth: number;
  half: number;
  grid?: FloorGrid;
}

// Default (furnished) room size: 7.6 m wide inside, 7.8 m deep.
export const ROOM_HALF = 3.8;
export const ROOM_DEPTH = 7.8;
// Gap between neighbouring room walls along the hall.
export const ROOM_GAP = 0.4;
export const HALL_HALF = 2;
export const DOOR_HALF = 0.84;
export const RADIUS = 0.22;
export const STAIRS_TOP = 6;
export const STAIRS_BOTTOM = 10;
export const CRYPT_DEPTH = 1.6;

export function contains(area: Bounds, x: number, z: number, margin = 0): boolean {
  return x > area.left + margin && x < area.right - margin &&
    z > area.back + margin && z < area.front - margin;
}

// Rooms side by side along the hall, each at its own width. Without sizes every room is the
// default furnished room. `main` comes first; the caller passes the rest in call order.
export function manorLayout(names: readonly string[], sizes?: ReadonlyMap<string, RoomSize>) {
  const ordered = names.includes('main') ? ['main', ...names.filter(n => n !== 'main')] : names;
  const halfOf = (name: string) => Math.max(2.8, sizes?.get(name)?.half ?? ROOM_HALF);
  // The first room is centred on x = 0.
  let right = ordered.length > 0 ? -halfOf(ordered[0]) - ROOM_GAP : 0;
  const rooms = ordered.map((name, index): Room => {
    const size = sizes?.get(name);
    const half = halfOf(name);
    const depth = Math.max(ROOM_DEPTH, size?.depth ?? ROOM_DEPTH);
    const x = index === 0 ? 0 : right + ROOM_GAP + half;
    right = x + half;
    const back = -HALL_HALF - depth;
    return {
      name, x, z: -5.25,
      bounds: { left: x - half, right: x + half, back, front: -HALL_HALF },
      door: { x, z: -HALL_HALF },
      bench: { x, z: -7.5 },
      half,
      furnished: size === undefined,
      ...(size?.grid === undefined ? {} : { grid: size.grid }),
    };
  });
  const last = rooms[rooms.length - 1];
  const east = (last ? last.bounds.right : 0) + 2.2;
  const west = (rooms[0]?.bounds.left ?? -ROOM_HALF) - 0.2;
  const hall = { left: west, right: east + 3.5, back: -HALL_HALF, front: HALL_HALF };
  const garden = { left: east - 3.5, right: east + 3.5, back: 2, front: STAIRS_TOP };
  const stairs = { left: east - 1.5, right: east + 1.5, back: 6, front: 10 };
  const crypt = { left: east - 4.8, right: east + 4.8, back: 10, front: 22 };
  return { rooms, hall, garden, stairs, crypt, east };
}

export type Layout = ReturnType<typeof manorLayout>;

export function floorHeight(layout: Layout, x: number, z: number): number {
  if (Math.abs(x - layout.east) > 4.9 || z <= STAIRS_TOP) return 0;
  return -CRYPT_DEPTH * Math.min(1, (z - STAIRS_TOP) / (STAIRS_BOTTOM - STAIRS_TOP));
}

export function walkable(layout: Layout, open: Set<string>, x: number, z: number): boolean {
  if (contains(layout.hall, x, z, RADIUS)) return true;
  if (contains(layout.garden, x, z, RADIUS) || contains(layout.stairs, x, z, RADIUS)) return true;
  if (contains(layout.crypt, x, z, RADIUS)) return true;
  if (Math.abs(x - layout.east) < 1.25 && z > 1.7 && z < 10.3) return true;
  for (const room of layout.rooms) {
    if (Math.abs(x - room.x) < DOOR_HALF && Math.abs(z - room.door.z) < 0.35) {
      return open.has(room.name);
    }
    if (contains(room.bounds, x, z, RADIUS)) {
      if (!room.furnished) return room.grid === undefined || isOpenAt(room.grid, x - room.x, z);
      const bench = Math.abs(x - room.bench.x) < 1.2 && Math.abs(z - room.bench.z) < 0.52;
      const shelves = Math.abs(x - room.x + 2.8) < 0.55 && Math.abs(z + 7.2) < 1;
      const coffin = room.name === 'main' && Math.abs(x + 2.47) < 0.55 && Math.abs(z + 4.25) < 1;
      const chair = Math.abs(x - room.x - 2.5) < 0.44 && Math.abs(z + 8.45) < 0.44;
      return !bench && !shelves && !coffin && !chair;
    }
  }
  return false;
}

function roomAt(layout: Layout, from: Point): Room | undefined {
  const inside = layout.rooms.find(
    r => from.x >= r.bounds.left - 0.1 && from.x <= r.bounds.right + 0.1,
  );
  if (inside) return inside;
  let best: Room | undefined;
  for (const r of layout.rooms) {
    if (best === undefined || Math.abs(r.x - from.x) < Math.abs(best.x - from.x)) best = r;
  }
  return best;
}

// The walk from inside a room out through its door into the hall.
export function roomExit(layout: Layout, from: Point): Point[] {
  const room = roomAt(layout, from);
  const x = room?.x ?? from.x;
  if (!room?.furnished || from.z >= -6.75) return [{ x, z: from.z }, { x, z: 0 }];
  const side = x + (from.x < x ? -1.65 : 1.65);
  return [{ x: side, z: from.z }, { x: side, z: -6.55 }, { x, z: -6.55 }, { x, z: 0 }];
}

export function roomRoute(layout: Layout, from: Point, to: Room): Point[] {
  if (Math.abs(from.x - to.x) < to.half && from.z < -HALL_HALF) {
    return from.z < -6.75 ? [...roomExit(layout, from).slice(0, -1), to] : [to];
  }
  const path: Point[] = [];
  if (from.z < -HALL_HALF) {
    path.push(...roomExit(layout, from));
  } else if (from.z > HALL_HALF) {
    path.push({ x: from.x, z: 0 });
  }
  path.push({ x: to.x, z: 0 }, to);
  return path;
}
