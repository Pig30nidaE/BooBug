// While debugging or in a flow the manor shows only the rooms on the call stack. `main()` keeps
// its edit-layout place; each called room is attached beyond the caller's wall nearest the call,
// its entrance facing that wall. Pure, and computed from the front of the stack only, so the
// same stack always gives the same rooms in the same places (Q3).
import {
  callStationAt, HALL_HALF, roomDirection, roomPlacement, roomPoint,
} from './manor-layout.ts';
import type { Layout, Point, Room } from './manor-layout.ts';

export interface ChainFrame {
  readonly fn: string;
  readonly line?: number;
}

export interface ChainInstance {
  // 'main', 'main@23>fill', 'main@23>fill@14>square', …
  readonly key: string;
  readonly depth: number;
  readonly room: Room;
}

export interface RoomChain {
  readonly key: string;
  readonly instances: readonly ChainInstance[];
  // The base layout with only the stack's rooms: the top instance of each function.
  readonly layout: Layout;
}

// The space between a caller's wall and the called room's front wall.
export const CHAIN_GAP = 1.2;
const OVERLAP_MARGIN = 0.4;

type Wall = 'left' | 'right' | 'back';
const FALLBACK_ORDER: readonly Wall[] = ['right', 'left', 'back'];

function frameKey(previous: string, frame: ChainFrame, caller: ChainFrame | undefined): string {
  return caller === undefined ? frame.fn : `${previous}@${caller.line ?? '?'}>${frame.fn}`;
}

export function chainKey(frames: readonly ChainFrame[]): string {
  let key = '';
  for (let i = 0; i < frames.length; i++) key = frameKey(key, frames[i], frames[i - 1]);
  return key;
}

function wallNormal(wall: Wall): Point {
  return wall === 'left' ? { x: -1, z: 0 } : wall === 'right' ? { x: 1, z: 0 } : { x: 0, z: -1 };
}

// The caller-local point of a call, or the back of the room when there is no call station.
function callPoint(caller: Room, line: number | undefined): Point {
  const station = caller.plan && line !== undefined ? callStationAt(caller.plan, line) : undefined;
  return station?.stand ?? { x: 0, z: -HALL_HALF - caller.depth };
}

function nearestWall(caller: Room, at: Point): Wall {
  const back = -HALL_HALF - caller.depth;
  const gaps: readonly [Wall, number][] = [
    ['left', Math.abs(at.x + caller.half)],
    ['right', Math.abs(at.x - caller.half)],
    ['back', Math.abs(at.z - back)],
  ];
  let best = gaps[0];
  for (const gap of gaps) if (gap[1] < best[1]) best = gap;
  return best[0];
}

function clamp(value: number, low: number, high: number): number {
  return low > high ? (low + high) / 2 : Math.min(high, Math.max(low, value));
}

// `room` attached beyond `wall` of `caller`, entering opposite the call at `at`.
function attach(caller: Room, wall: Wall, at: Point, room: Room): Room {
  const back = -HALL_HALF - caller.depth;
  const along = wall === 'back'
    ? { x: clamp(at.x, -caller.half + 1, caller.half - 1), z: back }
    : { x: wall === 'left' ? -caller.half : caller.half, z: clamp(at.z, back + 1, -HALL_HALF - 1) };
  const n = wallNormal(wall);
  const door = roomPoint(caller, { x: along.x + n.x * CHAIN_GAP, z: along.z + n.z * CHAIN_GAP });
  const out = roomDirection(caller, n);
  // The called room's local -z (into the room) points away from the caller's wall.
  const yaw = Math.atan2(-out.x, -out.z);
  return roomPlacement(room, door.x - out.x * HALL_HALF, door.z - out.z * HALL_HALF, yaw);
}

type Bounds = Room['bounds'];

function overlaps(a: Bounds, b: Bounds): boolean {
  return a.left < b.right + OVERLAP_MARGIN && b.left < a.right + OVERLAP_MARGIN &&
    a.back < b.front + OVERLAP_MARGIN && b.back < a.front + OVERLAP_MARGIN;
}

// Rooms already on the chain and the garden, its stairs and the crypt, which stay visible.
function place(caller: Room, line: number | undefined, room: Room, taken: readonly Bounds[]): Room {
  const at = callPoint(caller, line);
  const first = nearestWall(caller, at);
  const tries = [first, ...FALLBACK_ORDER.filter(wall => wall !== first)];
  const firstPlace = attach(caller, first, at, room);
  for (const wall of tries) {
    const next = wall === first ? firstPlace : attach(caller, wall, at, room);
    if (!taken.some(other => overlaps(next.bounds, other))) return next;
  }
  return firstPlace;
}

export function roomChain(base: Layout, frames: readonly ChainFrame[]): RoomChain {
  const bottom = base.rooms.find(room => room.name === 'main') ?? base.rooms[0];
  const stack = frames.length > 0 ? frames : [{ fn: bottom?.name ?? 'main' }];
  const instances: ChainInstance[] = [];
  const taken: Bounds[] = [base.garden, base.stairs, base.crypt];
  let key = '';
  let caller: Room | undefined;
  for (let depth = 0; depth < stack.length; depth++) {
    const frame = stack[depth];
    key = frameKey(key, frame, stack[depth - 1]);
    const room = base.rooms.find(item => item.name === frame.fn);
    // Frames without a room (library code) keep their place in the key but add no room.
    if (!room) continue;
    const next = caller === undefined ? room : place(caller, stack[depth - 1]?.line, room, taken);
    instances.push({ key, depth, room: next });
    taken.push(next.bounds);
    caller = next;
  }
  const top = new Map<string, Room>();
  for (const instance of instances) top.set(instance.room.name, instance.room);
  return { key, instances, layout: { ...base, rooms: [...top.values()] } };
}
