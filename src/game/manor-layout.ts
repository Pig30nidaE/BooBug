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
}

export const BAY = 8;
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

export function manorLayout(names: readonly string[], depths?: ReadonlyMap<string, number>) {
  const ordered = names.includes('main') ? ['main', ...names.filter(n => n !== 'main')] : names;
  const rooms = ordered.map((name, index): Room => {
    const x = index * BAY;
    const depth = Math.max(7.8, depths?.get(name) ?? 7.8);
    const back = -HALL_HALF - depth;
    return {
      name, x, z: -5.25,
      bounds: { left: x - 3.8, right: x + 3.8, back, front: -HALL_HALF },
      door: { x, z: -HALL_HALF },
      bench: { x, z: -7.5 },
    };
  });
  const east = Math.max(0, rooms.length - 1) * BAY + 6;
  const hall = { left: -4, right: east + 3.5, back: -HALL_HALF, front: HALL_HALF };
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
      const bench = Math.abs(x - room.bench.x) < 1.2 && Math.abs(z - room.bench.z) < 0.52;
      const shelves = Math.abs(x - room.x + 2.8) < 0.55 && Math.abs(z + 7.2) < 1;
      const coffin = room.name === 'main' && Math.abs(x + 2.47) < 0.55 && Math.abs(z + 4.25) < 1;
      const chair = Math.abs(x - room.x - 2.5) < 0.44 && Math.abs(z + 8.45) < 0.44;
      return !bench && !shelves && !coffin && !chair;
    }
  }
  return false;
}

export function roomExit(from: Point): Point[] {
  const x = Math.round(from.x / BAY) * BAY;
  if (from.z >= -6.75) return [{ x, z: from.z }, { x, z: 0 }];
  const side = x + (from.x < x ? -1.65 : 1.65);
  return [{ x: side, z: from.z }, { x: side, z: -6.55 }, { x, z: -6.55 }, { x, z: 0 }];
}

export function roomRoute(from: Point, to: Room): Point[] {
  if (Math.abs(from.x - to.x) < 3.8 && from.z < -HALL_HALF) {
    return from.z < -6.75 ? [...roomExit(from).slice(0, -1), to] : [to];
  }
  const path: Point[] = [];
  if (from.z < -HALL_HALF) {
    path.push(...roomExit(from));
  } else if (from.z > HALL_HALF) {
    path.push({ x: from.x, z: 0 });
  }
  path.push({ x: to.x, z: 0 }, to);
  return path;
}
