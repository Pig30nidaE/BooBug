import { isOpenAt } from './flow-grid.ts';
import { ROOM_DOOR, routeInRoom, stationForLine } from './room-plan.ts';
import type { RoomPlan, RoomStation } from './room-plan.ts';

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
  col: number;
  name: string;
  wing: number;
  side: -1 | 1;
  half: number;
  depth: number;
  bounds: Bounds;
  door: Point;
  bench: Point;
  plan?: RoomPlan;
  // The room's local frame: its origin (the hall edge in front of the door is local z = -2) and
  // its turn, as Three.js `rotation.y`, in quarter turns. The edit layout uses 0 (north) or π.
  originX: number;
  originZ: number;
  yaw: number;
}

export const BAY = 8;
const ROOM_GAP = 0.4;
const WING_BACK_GAP = 2.4;
const DEFAULT_HALF = 3.8;
const DEFAULT_DEPTH = 7.8;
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

// Exact cosine and sine of a quarter turn, so turned rooms do not pick up rounding noise.
const QUARTER_COS = [1, 0, -1, 0];
const QUARTER_SIN = [0, 1, 0, -1];
function quarter(yaw: number): number {
  return ((Math.round(yaw / (Math.PI / 2)) % 4) + 4) % 4;
}

function localToWorldRaw(originX: number, originZ: number, yaw: number, p: Point): Point {
  const q = quarter(yaw);
  const cos = QUARTER_COS[q], sin = QUARTER_SIN[q];
  return { x: originX + p.x * cos + p.z * sin, z: originZ - p.x * sin + p.z * cos };
}

// `layout` stays in the signature so every caller names the arrangement the room belongs to.
export function roomToWorld(_layout: Layout, room: Room, p: Point): Point {
  return roomPoint(room, p);
}

// A point of the room's frame in the world.
export function roomPoint(room: Room, p: Point): Point {
  return localToWorldRaw(room.originX, room.originZ, room.yaw, p);
}

export function worldToRoom(_layout: Layout, room: Room, p: Point): Point {
  return toLocal(room, p);
}

function toLocal(room: Room, p: Point): Point {
  const q = quarter(room.yaw);
  const cos = QUARTER_COS[q], sin = QUARTER_SIN[q];
  const dx = p.x - room.originX, dz = p.z - room.originZ;
  return { x: dx * cos - dz * sin, z: dx * sin + dz * cos };
}

// A direction in the room's frame, turned into the world (no translation).
export function roomDirection(room: Room, p: Point): Point {
  return localToWorldRaw(0, 0, room.yaw, p);
}

// The same room with its local frame at another origin and turn (debug and flow call chains).
export function roomPlacement(base: Room, originX: number, originZ: number, yaw: number): Room {
  const a = localToWorldRaw(originX, originZ, yaw, { x: -base.half, z: -HALL_HALF });
  const b = localToWorldRaw(originX, originZ, yaw, { x: base.half, z: -HALL_HALF - base.depth });
  const center = localToWorldRaw(originX, originZ, yaw, toLocal(base, base));
  const benchLocal = base.plan && base.plan.stations.length > 0
    ? base.plan.stations[0].stand : { x: 0, z: -7.5 };
  return {
    ...base, originX, originZ, yaw, x: center.x, z: center.z,
    bounds: {
      left: Math.min(a.x, b.x), right: Math.max(a.x, b.x),
      back: Math.min(a.z, b.z), front: Math.max(a.z, b.z),
    },
    door: localToWorldRaw(originX, originZ, yaw, { x: 0, z: -HALL_HALF }),
    bench: localToWorldRaw(originX, originZ, yaw, benchLocal),
  };
}

export function manorLayout(
  names: readonly string[],
  previous?: Layout,
  plans?: ReadonlyMap<string, RoomPlan>,
): Layout {
  const ordered = names.includes('main') ? ['main', ...names.filter(n => n !== 'main')] : names;
  const columns = previous?.rooms.length ? previous.columns : Math.max(2, Math.min(4, Math.ceil(ordered.length / 2)));
  const capacity = columns * 2;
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

  const wingCount = Math.max(1, Math.ceil((Math.max(0, ...slots) + 1) / capacity));
  const colHalf = Array.from({ length: columns }, () => DEFAULT_HALF);
  const northReach = Array.from({ length: wingCount }, () => HALL_HALF + DEFAULT_DEPTH);
  const southReach = Array.from({ length: wingCount }, () => HALL_HALF + DEFAULT_DEPTH);

  const dims = ordered.map((name, index) => {
    const slot = slots[index];
    const wing = Math.floor(slot / capacity);
    const col = Math.floor((slot % capacity) / 2);
    const side: -1 | 1 = slot % 2 === 0 ? -1 : 1;
    const plan = plans?.get(name);
    const half = plan ? Math.max(DEFAULT_HALF, plan.halfWidth) : DEFAULT_HALF;
    const depth = plan ? Math.max(DEFAULT_DEPTH, plan.depth) : DEFAULT_DEPTH;
    if (half > colHalf[col]) colHalf[col] = half;
    const reach = HALL_HALF + depth;
    if (side === -1 && reach > northReach[wing]) northReach[wing] = reach;
    if (side === 1 && reach > southReach[wing]) southReach[wing] = reach;
    return { name, slot, wing, col, side, half, depth, plan };
  });

  const colX = Array.from({ length: columns }, () => 0);
  for (let c = 1; c < columns; c++) {
    colX[c] = colX[c - 1] + colHalf[c - 1] + colHalf[c] + ROOM_GAP;
  }
  const west = colX[0] - colHalf[0] - 2.2;
  const east = colX[columns - 1] + colHalf[columns - 1] + 2.2;

  const wingZ = Array.from({ length: wingCount }, () => 0);
  for (let w = 1; w < wingCount; w++) {
    wingZ[w] = wingZ[w - 1] - (northReach[w - 1] + southReach[w] + WING_BACK_GAP);
  }

  const wings = wingZ.map((z, index) => ({
    index, z, bounds: { left: west - 2, right: east + 2, back: z - HALL_HALF, front: z + HALL_HALF },
  }));

  const rooms = dims.map(({ name, slot, wing, col, side, half, depth, plan }): Room => {
    const x = colX[col];
    const hall = wings[wing].z;
    const inner = hall + side * HALL_HALF;
    const outer = hall + side * (HALL_HALF + depth);
    const centerZ = depth === DEFAULT_DEPTH ? hall + side * 5.25 : hall + side * (HALL_HALF + depth / 2);
    const yaw = side === 1 ? Math.PI : 0;
    const bench = plan && plan.stations.length > 0
      ? localToWorldRaw(x, hall, yaw, plan.stations[0].stand)
      : { x, z: hall + side * 7.5 };
    return {
      name, slot, col, wing, side, x, z: centerZ, half, depth, originX: x, originZ: hall, yaw,
      bounds: { left: x - half, right: x + half, back: Math.min(inner, outer), front: Math.max(inner, outer) },
      door: { x, z: inner },
      bench,
      ...(plan ? { plan } : {}),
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
  // A room placed on a call chain can stand south of the hall; its floor stays level.
  for (let i = 0; i < layout.rooms.length; i++) {
    if (contains(layout.rooms[i].bounds, x, z)) return 0;
  }
  return -CRYPT_DEPTH * Math.min(1, (z - STAIRS_TOP) / (STAIRS_BOTTOM - STAIRS_TOP));
}

export function walkable(layout: Layout, open: ReadonlySet<string>, x: number, z: number): boolean {
  if (layout.wings.some(wing => contains(wing.bounds, x, z, RADIUS))) return true;
  if (layout.spines.some(spine => contains(spine, x, z, RADIUS))) return true;
  if (contains(layout.garden, x, z, RADIUS) || contains(layout.stairs, x, z, RADIUS)) return true;
  if (contains(layout.crypt, x, z, RADIUS)) return true;
  if (Math.abs(x - layout.east) < 1.25 && z > 1.7 && z < 10.3) return true;
  for (const room of layout.rooms) {
    // The doorway strip in the room's frame, computed inline: this runs for every step.
    const q = quarter(room.yaw);
    const dx = x - room.originX, dz = z - room.originZ;
    const localX = dx * QUARTER_COS[q] - dz * QUARTER_SIN[q];
    const localZ = dx * QUARTER_SIN[q] + dz * QUARTER_COS[q];
    if (Math.abs(localX) < DOOR_HALF && Math.abs(localZ + HALL_HALF) < 0.35) {
      return open.has(room.name);
    }
    if (contains(room.bounds, x, z, RADIUS)) return walkableInRoom(layout, room, x, z);
  }
  return false;
}

// Inside `room` away from its walls: its flow grid, or the furniture of a room without a plan.
// The doorway strip is not part of it.
export function walkableInRoom(_layout: Layout, room: Room, x: number, z: number): boolean {
  if (!contains(room.bounds, x, z, RADIUS)) return false;
  const q = quarter(room.yaw);
  const dx = x - room.originX, dz = z - room.originZ;
  const xx = dx * QUARTER_COS[q] - dz * QUARTER_SIN[q];
  const zz = dx * QUARTER_SIN[q] + dz * QUARTER_COS[q];
  if (room.plan) return isOpenAt(room.plan.grid, xx, zz);
  const bench = Math.abs(xx) < 1.2 && Math.abs(zz + 7.5) < 0.52;
  const shelves = xx < -2.68 && Math.abs(zz + 7.2) < 1;
  const coffin = room.name === 'main' && xx < -2.55 && Math.abs(zz + 4.25) < 1;
  const chair = xx > 2.88 && Math.abs(zz + 8.45) < 0.44;
  return !bench && !shelves && !coffin && !chair;
}

// Where the explorer may walk while corridors are hidden: one room, or the garden, its stairs
// and the crypt.
export type ExplorerArea =
  | { readonly kind: 'room'; readonly room: string }
  | { readonly kind: 'outdoor' };

function outdoorAt(layout: Layout, x: number, z: number): boolean {
  if (z <= HALL_HALF) return false;
  return contains(layout.garden, x, z, RADIUS) || contains(layout.stairs, x, z, RADIUS) ||
    contains(layout.crypt, x, z, RADIUS) ||
    (Math.abs(x - layout.east) < 1.25 && z > 1.7 && z < 10.3);
}

// The area holding `point`, or null in a corridor or a doorway.
export function explorerAreaAt(layout: Layout, point: Point): ExplorerArea | null {
  const room = layout.rooms.find(r => contains(r.bounds, point.x, point.z));
  if (room) return { kind: 'room', room: room.name };
  return outdoorAt(layout, point.x, point.z) ? { kind: 'outdoor' } : null;
}

export function walkableInArea(layout: Layout, area: ExplorerArea, x: number, z: number): boolean {
  if (area.kind === 'outdoor') return outdoorAt(layout, x, z);
  const room = layout.rooms.find(r => r.name === area.room);
  return room !== undefined && walkableInRoom(layout, room, x, z);
}

// The entrance just inside a room's door.
export function roomEntrance(layout: Layout, room: Room): Point {
  return roomToWorld(layout, room, room.plan ? ROOM_DOOR : { x: 0, z: -HALL_HALF - 0.9 });
}

// The foot of the garden stairs, in the crypt.
export function cryptLanding(layout: Layout): Point {
  return { x: layout.east, z: STAIRS_BOTTOM + 1.2 };
}

export function wingAt(layout: Layout, point: Point): number {
  let best = 0;
  let bestDist = Infinity;
  for (const wing of layout.wings) {
    const d = Math.abs(point.z - wing.z);
    if (d < bestDist) {
      best = wing.index;
      bestDist = d;
    }
  }
  return best;
}

function accessHall(layout: Layout, from: Point) {
  const room = layout.rooms.find(r => {
    const hall = layout.wings[r.wing].z;
    return Math.abs(r.x - from.x) < r.half &&
      (from.z - hall) * r.side >= HALL_HALF - 0.22 &&
      (from.z - hall) * r.side < HALL_HALF + r.depth;
  });
  if (room) {
    const hall = layout.wings[room.wing].z;
    if (room.plan) {
      const localFrom = worldToRoom(layout, room, from);
      const pts = routeInRoom(room.plan, localFrom, ROOM_DOOR).map(p => roomToWorld(layout, room, p));
      return { wing: room.wing, x: room.x, path: [...pts, { x: room.x, z: hall }] };
    }
    const aisle = room.x + (from.x < room.x ? -1.65 : 1.65);
    const turn = hall + room.side * 6.55;
    const path = (from.z - hall) * room.side > 6.75
      ? [{ x: aisle, z: from.z }, { x: aisle, z: turn }, { x: room.x, z: turn }]
      : [{ x: room.x, z: from.z }];
    return { wing: room.wing, x: room.x, path: [...path, { x: room.x, z: hall }] };
  }
  if (contains(layout.garden, from.x, from.z) ||
      contains(layout.stairs, from.x, from.z) || contains(layout.crypt, from.x, from.z) ||
      (from.z > HALL_HALF && Math.abs(from.x - layout.east) < 1.25)) {
    return { wing: 0, x: layout.east,
      path: [{ x: layout.east, z: from.z }, { x: layout.east, z: 0 }] };
  }
  const wing = wingAt(layout, from);
  const hall = layout.wings[wing].z;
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

export function stationRoute(layout: Layout, from: Point, to: Room, localTarget: Point): Point[] {
  if (!to.plan) return roomRoute(layout, from, to);
  if (contains(to.bounds, from.x, from.z)) {
    return routeInRoom(to.plan, worldToRoom(layout, to, from), localTarget).map(p => roomToWorld(layout, to, p));
  }
  const hallPts = hallRoute(layout, from, to.wing, to.x);
  const doorWorld = roomToWorld(layout, to, ROOM_DOOR);
  const inside = routeInRoom(to.plan, ROOM_DOOR, localTarget).map(p => roomToWorld(layout, to, p));
  return [...hallPts, doorWorld, ...inside];
}

export function roomRoute(layout: Layout, from: Point, to: Room): Point[] {
  if (to.plan) {
    const target = to.plan.stations[0]?.stand ?? ROOM_DOOR;
    return stationRoute(layout, from, to, target);
  }
  if (contains(to.bounds, from.x, from.z)) {
    return [...accessHall(layout, from).path.slice(0, -1), to];
  }
  return [...hallRoute(layout, from, to.wing, to.x), to];
}

export function workbenchStand(room: Room): Point {
  if (room.plan) return room.bench;
  // Beside the workbench, in the room's own frame.
  const center = toLocal(room, room);
  return localToWorldRaw(room.originX, room.originZ, room.yaw, { x: 1.65, z: center.z - 0.47 });
}

export function workbenchRoute(layout: Layout, from: Point, room: Room): Point[] {
  if (room.plan) {
    const target = room.plan.stations[0]?.stand ?? ROOM_DOOR;
    return stationRoute(layout, from, room, target);
  }
  return [...roomRoute(layout, from, room), workbenchStand(room)];
}

export function graveyardRoute(layout: Layout, from: Point): Point[] {
  const access = accessHall(layout, from);
  const path = from.z > HALL_HALF && access.x === layout.east && access.path.length === 2
    ? access.path.slice(0, 1) : hallRoute(layout, from, 0, layout.east);
  return [...path, { x: layout.east, z: 13.45 }];
}

// A call or return in flow mode: walk inside the room being left to its door (`approach`), then
// appear at the door of the room being entered and walk to the station (`arrive`). Neither
// part uses a hallway.
export interface DoorTransit {
  readonly approach: readonly Point[];
  readonly arrive: readonly Point[];
}

// The station of a call on `line`: a call statement, or `return f(x)`.
export function callStationAt(plan: RoomPlan, line: number): RoomStation | undefined {
  return plan.stations.find(s => s.line === line && s.callTarget !== undefined &&
    (s.kind === 'call' || s.kind === 'return'));
}

function inRoomPath(layout: Layout, room: Room, plan: RoomPlan, from: Point, to: Point): Point[] {
  return routeInRoom(plan, from, to).map(p => roomToWorld(layout, room, p));
}

// Into a callee: through the call door at `callLine` of the caller room, out of the callee's
// entrance (the same room's entrance for a recursive call). Null when the caller has no call
// station on that line (then the guide jumps).
export function callTransit(
  layout: Layout, from: Point, caller: Room, callLine: number, callee: Room, targetLocal: Point,
): DoorTransit | null {
  if (!caller.plan || !callee.plan) return null;
  const call = callStationAt(caller.plan, callLine);
  if (!call) return null;
  const approach = inRoomPath(layout, caller, caller.plan, worldToRoom(layout, caller, from), call.stand);
  const arrive = [roomToWorld(layout, callee, ROOM_DOOR),
    ...inRoomPath(layout, callee, callee.plan, ROOM_DOOR, targetLocal)];
  return { approach, arrive };
}

// Back to the caller: to the callee's return line, then out of the caller's call door at
// `callLine` and on to the caller's next line. A recursive return stays in the same room.
export function returnTransit(
  layout: Layout, from: Point, callee: Room, returnLine: number | null, caller: Room, callLine: number,
  targetLocal: Point,
): DoorTransit | null {
  if (!caller.plan || !callee.plan) return null;
  const call = callStationAt(caller.plan, callLine);
  if (!call) return null;
  const exit = (returnLine === null ? undefined : stationForLine(callee.plan, returnLine))?.stand
    ?? worldToRoom(layout, callee, from);
  const approach = inRoomPath(layout, callee, callee.plan, worldToRoom(layout, callee, from), exit);
  const arrive = [roomToWorld(layout, caller, call.stand),
    ...inRoomPath(layout, caller, caller.plan, call.stand, targetLocal)];
  return { approach, arrive };
}
