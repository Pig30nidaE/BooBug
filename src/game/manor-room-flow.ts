// Where the execution guide goes for a new step, and how: through the call door, a jump with a
// door effect, a walk inside one room, or straight there (history seeks, manual steps). Pure, so
// the same trace and layout always give the same moves (Q3).
import {
  callTransit, contains, returnTransit, roomToWorld, stationRoute, workbenchRoute, workbenchStand,
} from './manor-layout.ts';
import type { DoorTransit, Layout, Point, Room } from './manor-layout.ts';
import { ROOM_DOOR, stationForLine } from './room-plan.ts';

export interface MoveFrame {
  readonly fn: string;
  readonly line?: number;
}

export interface ResidentMoveInput {
  readonly layout: Layout;
  // Debug or flow: corridors are hidden, so the guide never walks between rooms.
  readonly roomFlow: boolean;
  // False for history seeks, manual steps, skipped steps, the first placement and reduced motion.
  readonly animate: boolean;
  readonly from: Point;
  readonly fromRoom: Room | undefined;
  readonly fromLine: number | null;
  readonly lastFrames: readonly MoveFrame[] | undefined;
  readonly lastLine: number | null;
  readonly frames: readonly MoveFrame[];
  readonly room: Room;
  readonly line: number | null;
}

// 'door': the room changed while corridors are hidden. 'flash': the edit-mode teleport.
export type MoveEffect = 'none' | 'flash' | 'door';

export type ResidentMove =
  | { readonly kind: 'stay' }
  | { readonly kind: 'place'; readonly to: Point; readonly effect: MoveEffect }
  | { readonly kind: 'transit'; readonly transit: DoorTransit }
  | { readonly kind: 'jump'; readonly to: Point; readonly effect: MoveEffect }
  | { readonly kind: 'walk'; readonly route: readonly Point[] };

const STAY: ResidentMove = { kind: 'stay' };

// The room-local stand of `line`: its station, the first station, or the entrance.
function localTarget(room: Room, line: number | null): Point {
  const station = room.plan && line !== null
    ? stationForLine(room.plan, line) : room.plan?.stations[0];
  return station?.stand ?? ROOM_DOOR;
}

// Where the guide stands for `line` in `room`, in world coordinates.
export function residentTarget(layout: Layout, room: Room, line: number | null): Point {
  return room.plan ? roomToWorld(layout, room, localTarget(room, line)) : workbenchStand(room);
}

// The door walk of a call (one frame deeper) or a return (one frame shallower), or null.
export function doorTransitFor(input: ResidentMoveInput): DoorTransit | null {
  const { layout, from, fromRoom, lastFrames, lastLine, frames, room, line } = input;
  if (!fromRoom || !lastFrames) return null;
  const target = localTarget(room, line);
  if (frames.length === lastFrames.length + 1) {
    const caller = frames[frames.length - 2];
    const callLine = caller?.line ?? lastLine ?? lastFrames.at(-1)?.line;
    if (caller?.fn !== fromRoom.name || callLine === undefined) return null;
    return callTransit(layout, from, fromRoom, callLine, room, target);
  }
  if (frames.length === lastFrames.length - 1) {
    const caller = lastFrames[lastFrames.length - 2];
    if (caller?.fn !== room.name || caller.line === undefined) return null;
    const returnLine = lastLine ?? lastFrames.at(-1)?.line ?? null;
    return returnTransit(layout, from, fromRoom, returnLine, room, caller.line, target);
  }
  return null;
}

export function planResidentMove(input: ResidentMoveInput): ResidentMove {
  const { layout, roomFlow, animate, from, fromRoom, fromLine, lastFrames, frames } = input;
  const { room, line } = input;
  const sameRoom = fromRoom?.name === room.name;
  if (!animate || fromRoom === undefined) {
    // Always snaps to the stand, so skipping an animation also ends a walk in progress.
    const stays = sameRoom && fromLine === line;
    const effect: MoveEffect = fromRoom === undefined || stays ? 'none'
      : roomFlow ? (sameRoom ? 'none' : 'door') : 'flash';
    return { kind: 'place', to: residentTarget(layout, room, line), effect };
  }
  const jumpEffect: MoveEffect = roomFlow ? 'door' : 'flash';
  const depthChanged = lastFrames !== undefined && frames.length !== lastFrames.length;
  if (depthChanged && room.plan && fromRoom.plan) {
    const transit = doorTransitFor(input);
    if (transit) return { kind: 'transit', transit };
    if (sameRoom && fromLine === line) return STAY;
    return { kind: 'jump', to: residentTarget(layout, room, line), effect: jumpEffect };
  }
  if (!sameRoom) {
    if (roomFlow || (depthChanged && room.plan)) {
      return { kind: 'jump', to: residentTarget(layout, room, line), effect: jumpEffect };
    }
    const route = room.plan
      ? stationRoute(layout, from, room, localTarget(room, line))
      : workbenchRoute(layout, from, room);
    return { kind: 'walk', route };
  }
  if (room.plan && line !== fromLine) {
    // Inside one room; a guide that is somehow outside it jumps instead of crossing a corridor.
    if (roomFlow && !contains(room.bounds, from.x, from.z)) {
      return { kind: 'jump', to: residentTarget(layout, room, line), effect: 'none' };
    }
    return { kind: 'walk', route: stationRoute(layout, from, room, localTarget(room, line)) };
  }
  return STAY;
}
