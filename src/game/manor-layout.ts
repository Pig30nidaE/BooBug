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
  slot: number;
  name: string;
  wing: number;
  side: -1 | 1;
  bounds: Bounds;
  door: Point;
  bench: Point;
}

export const BAY = 8;
const WING_GAP = 22;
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

export function manorLayout(names: readonly string[], previous?: Layout): Layout {
  const ordered = names.includes('main') ? ['main', ...names.filter(n => n !== 'main')] : names;
  const columns = previous?.rooms.length ? previous.columns : Math.max(2, Math.min(4, Math.ceil(ordered.length / 2)));
  const capacity = columns * 2;
  const west = -6;
  const east = (columns - 1) * BAY + 6;
  const retained = new Map(previous?.rooms.filter(room => names.includes(room.name)).map(room => [room.name, room.slot]));
  const used = new Set(retained.values());
  const slots = ordered.map(name => {
    const old = retained.get(name);
    if (old !== undefined) return old;
    let slot = 0;
    while (used.has(slot)) slot++;
    used.add(slot);
    return slot;
  });
  const wings = Array.from({ length: Math.max(1, Math.ceil((Math.max(0, ...slots) + 1) / capacity)) }, (_, index) => {
    const z = -index * WING_GAP;
    return { index, z, bounds: { left: west - 2, right: east + 2, back: z - HALL_HALF, front: z + HALL_HALF } };
  });
  const rooms = ordered.map((name, index): Room => {
    const slot = slots[index];
    const wing = Math.floor(slot / capacity);
    const x = Math.floor(slot % capacity / 2) * BAY;
    const side = slot % 2 === 0 ? -1 : 1;
    const hall = wings[wing].z;
    const inner = hall + side * HALL_HALF, outer = hall + side * 9.8;
    return {
      name, slot, wing, side, x, z: hall + side * 5.25,
      bounds: { left: x - 3.8, right: x + 3.8, back: Math.min(inner, outer), front: Math.max(inner, outer) },
      door: { x, z: inner },
      bench: { x, z: hall + side * 7.5 },
    };
  });
  const spines = wings.length > 1 ? [west, east].map(x => ({
    left: x - 2, right: x + 2, back: wings[wings.length - 1].z - 1, front: 1,
  })) : [];
  const garden = { left: east - 3.5, right: east + 3.5, back: 2, front: STAIRS_TOP };
  const stairs = { left: east - 1.5, right: east + 1.5, back: 6, front: 10 };
  const crypt = { left: east - 4.8, right: east + 4.8, back: 10, front: 22 };
  return { rooms, wings, columns, spines, garden, stairs, crypt, east, west };
}

export interface Layout {
  rooms: Room[];
  wings: { index: number; z: number; bounds: Bounds }[];
  columns: number;
  spines: Bounds[];
  garden: Bounds;
  stairs: Bounds;
  crypt: Bounds;
  east: number;
  west: number;
}

export function floorHeight(layout: Layout, x: number, z: number): number {
  if (Math.abs(x - layout.east) > 4.9 || z <= STAIRS_TOP) return 0;
  return -CRYPT_DEPTH * Math.min(1, (z - STAIRS_TOP) / (STAIRS_BOTTOM - STAIRS_TOP));
}

export function walkable(layout: Layout, open: ReadonlySet<string>, x: number, z: number): boolean {
  if (layout.wings.some(wing => contains(wing.bounds, x, z, RADIUS))) return true;
  if (layout.spines.some(spine => contains(spine, x, z, RADIUS))) return true;
  if (contains(layout.garden, x, z, RADIUS) || contains(layout.stairs, x, z, RADIUS)) return true;
  if (contains(layout.crypt, x, z, RADIUS)) return true;
  if (Math.abs(x - layout.east) < 1.25 && z > 1.7 && z < 10.3) return true;
  for (const room of layout.rooms) {
    if (Math.abs(x - room.x) < DOOR_HALF && Math.abs(z - room.door.z) < 0.35) {
      return open.has(room.name);
    }
    if (contains(room.bounds, x, z, RADIUS)) {
      const xx = (x - room.x) * -room.side;
      const zz = (z - layout.wings[room.wing].z) * -room.side;
      const bench = Math.abs(xx) < 1.2 && Math.abs(zz + 7.5) < 0.52;
      const shelves = xx < -2.68 && Math.abs(zz + 7.2) < 1;
      const coffin = room.name === 'main' && xx < -2.55 && Math.abs(zz + 4.25) < 1;
      const chair = xx > 2.88 && Math.abs(zz + 8.45) < 0.44;
      return !bench && !shelves && !coffin && !chair;
    }
  }
  return false;
}

export function wingAt(layout: Layout, point: Point): number {
  return Math.max(0, Math.min(layout.wings.length - 1, Math.round(-point.z / WING_GAP)));
}

function accessHall(layout: Layout, from: Point) {
  const wing = wingAt(layout, from);
  const hall = layout.wings[wing].z;
  const room = layout.rooms.find(room => room.wing === wing &&
    Math.abs(room.x - from.x) < 3.8 &&
    (from.z - hall) * room.side >= HALL_HALF - 0.22 &&
    (from.z - hall) * room.side < 9.8);
  if (room) {
    const aisle = room.x + (from.x < room.x ? -1.65 : 1.65);
    const turn = hall + room.side * 6.55;
    const path = (from.z - hall) * room.side > 6.75
      ? [{ x: aisle, z: from.z }, { x: aisle, z: turn }, { x: room.x, z: turn }]
      : [{ x: room.x, z: from.z }];
    return { wing, x: room.x, path: [...path, { x: room.x, z: hall }] };
  }
  if (contains(layout.garden, from.x, from.z) ||
      contains(layout.stairs, from.x, from.z) || contains(layout.crypt, from.x, from.z) ||
      (from.z > HALL_HALF && Math.abs(from.x - layout.east) < 1.25)) {
    return { wing: 0, x: layout.east,
      path: [{ x: layout.east, z: from.z }, { x: layout.east, z: 0 }] };
  }
  return { wing, x: from.x, path: [{ x: from.x, z: hall }] };
}

function hallRoute(layout: Layout, from: Point, wing: number, destination: number): Point[] {
  const access = accessHall(layout, from);
  const z = layout.wings[wing].z;
  if (wing === access.wing) return [...access.path, { x: destination, z }];
  const span = (x: number) => Math.abs(x - access.x) + Math.abs(x - destination);
  const spine = span(layout.west) <= span(layout.east) ? layout.west : layout.east;
  return [...access.path, { x: spine, z: layout.wings[access.wing].z },
    { x: spine, z }, { x: destination, z }];
}

export function roomRoute(layout: Layout, from: Point, to: Room): Point[] {
  if (contains(to.bounds, from.x, from.z)) {
    return [...accessHall(layout, from).path.slice(0, -1), to];
  }
  return [...hallRoute(layout, from, to.wing, to.x), to];
}

export function workbenchStand(room: Room): Point {
  return { x: room.x - room.side * 1.65, z: room.z + room.side * 0.47 };
}

export function workbenchRoute(layout: Layout, from: Point, room: Room): Point[] {
  return [...roomRoute(layout, from, room), workbenchStand(room)];
}

export function graveyardRoute(layout: Layout, from: Point): Point[] {
  const access = accessHall(layout, from);
  const path = from.z > HALL_HALF && access.x === layout.east && access.path.length === 2
    ? access.path.slice(0, 1) : hallRoute(layout, from, 0, layout.east);
  return [...path, { x: layout.east, z: 13.45 }];
}
