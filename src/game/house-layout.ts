// Pure layout of the whole program as one haunted house: every function is a room sized
// to its body, rooms sit side by side inside one floor plan with one-tile hallways between
// them, every room has a door onto each hallway beside it, and every statement is a station
// (a prop) on a tile inside its room.
//
// Tiles use the map's (u, v) grid: u runs down-right on screen, v down-left.
import type { CallExpr, Expr, Program, Stmt } from '../interp/types.ts';

export type StationKind = 'var' | 'malloc' | 'free' | 'call' | 'if' | 'loop' | 'return';

export interface Station {
  line: number;
  kind: StationKind;
  // Short text for a tooltip, such as `sum = …` or `square()`.
  label: string;
  // The variable a decl or assignment writes, for showing its value.
  name?: string;
  // Nesting depth inside if/while blocks; 0 for the function body.
  depth: number;
  u: number;
  v: number;
}

// Which edge of the room a door is in: ne is the -v side, nw -u, se +u, sw +v.
export type Side = 'ne' | 'nw' | 'se' | 'sw';

export interface Door {
  side: Side;
  // The room tile the door is in, and the hallway tile it opens onto.
  u: number;
  v: number;
  hall: { u: number; v: number };
}

export interface RoomLayout {
  name: string;
  // Back corner tile and size in tiles.
  u: number;
  v: number;
  w: number;
  d: number;
  stations: Station[];
  doors: Door[];
  // Room tiles with no station or door, front first, for heap items.
  free: { u: number; v: number }[];
}

export interface HouseLayout {
  rooms: RoomLayout[];
  w: number;
  d: number;
}

export const MIN_ROOM = 3;
export const MAX_ROOM = 7;
// Hallway between neighbouring rooms, in tiles.
export const HALL = 1;

function callOf(value: Expr | CallExpr): CallExpr | null {
  return value.kind === 'call' ? value : null;
}

function kindOf(stmt: Stmt): { kind: StationKind; label: string; name?: string } {
  switch (stmt.kind) {
    case 'decl':
    case 'assign': {
      const value = stmt.kind === 'decl' ? stmt.init : stmt.value;
      const call = callOf(value);
      const name = stmt.name;
      if (call?.callee === 'malloc') return { kind: 'malloc', label: `${name} = malloc()`, name };
      if (call !== null) return { kind: 'call', label: `${name} = ${call.callee}()`, name };
      return { kind: 'var', label: `${name} = …`, name };
    }
    case 'call':
      if (stmt.call.callee === 'free') return { kind: 'free', label: 'free()' };
      if (stmt.call.callee === 'malloc') return { kind: 'malloc', label: 'malloc()' };
      return { kind: 'call', label: `${stmt.call.callee}()` };
    case 'return': {
      const call = callOf(stmt.value);
      return { kind: call !== null ? 'call' : 'return', label: call !== null ? `return ${call.callee}()` : 'return' };
    }
    case 'if':
      return { kind: 'if', label: 'if' };
    case 'while':
      return { kind: 'loop', label: 'while' };
  }
}

type Flat = Omit<Station, 'u' | 'v'>;

// Statements in source order, blocks after the statement that opens them.
export function flattenBody(body: Stmt[], depth = 0, out: Flat[] = []): Flat[] {
  for (const stmt of body) {
    out.push({ line: stmt.line, depth, ...kindOf(stmt) });
    if (stmt.kind === 'if') {
      flattenBody(stmt.thenBlock, depth + 1, out);
      flattenBody(stmt.elseBlock, depth + 1, out);
    }
    if (stmt.kind === 'while') flattenBody(stmt.body, depth + 1, out);
  }
  return out;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

// Room size for n stations: about square, with one spare tile per row to walk in.
export function roomSize(n: number): { w: number; d: number } {
  const w = clamp(Math.ceil(Math.sqrt(n + 1)) + 1, MIN_ROOM, MAX_ROOM);
  const d = clamp(Math.ceil((n + 1) / (w - 1)), MIN_ROOM, MAX_ROOM);
  return { w, d };
}

// Station tiles snake through the room: along u on even rows, back on odd rows, leaving
// the first column free to walk along (the resident stands there beside a station) and
// leaving the door tiles clear.
function stationTiles(w: number, d: number, doors: Set<string>): { u: number; v: number }[] {
  const tiles: { u: number; v: number }[] = [];
  for (let v = 0; v < d; v++) {
    const row: { u: number; v: number }[] = [];
    for (let u = 1; u < w; u++) if (!doors.has(`${u},${v}`)) row.push({ u, v });
    tiles.push(...(v % 2 === 0 ? row : row.reverse()));
  }
  return tiles;
}

interface Planned {
  name: string;
  flat: Flat[];
  w: number;
  d: number;
}

// Rooms in source order, cut into rows no wider than `width` tiles (hallways included).
function rowsFor(planned: Planned[], width: number): Planned[][] {
  const rows: Planned[][] = [];
  let row: Planned[] = [];
  let used = 0;
  for (const room of planned) {
    const need = row.length === 0 ? room.w : used + HALL + room.w;
    if (row.length > 0 && need > width) {
      rows.push(row);
      row = [];
      used = room.w;
    } else {
      used = need;
    }
    row.push(room);
  }
  if (row.length > 0) rows.push(row);
  return rows;
}

// Every row is stretched to the house's width and every room to its row's depth, so the
// only floor outside the rooms is the one-tile hallway between them. The row width is the
// one that wastes the least floor on stretching while keeping the house close to square.
function packRows(planned: Planned[]): { rows: Planned[][]; width: number } {
  const widest = Math.max(MIN_ROOM, ...planned.map((r) => r.w));
  const total = planned.reduce((sum, r) => sum + r.w + HALL, 0);
  const natural = planned.reduce((sum, r) => sum + r.w * r.d, 0);
  let best = { rows: [planned], width: widest, score: Infinity };
  for (let width = widest; width <= Math.max(widest, total); width++) {
    const rows = rowsFor(planned, width);
    let area = 0;
    let depth = -HALL;
    for (const row of rows) {
      const rowDepth = Math.max(...row.map((r) => r.d));
      area += (width - HALL * (row.length - 1)) * rowDepth;
      depth += rowDepth + HALL;
    }
    const score = area - natural + 2 * Math.abs(width - depth);
    if (score < best.score) best = { rows, width, score };
  }
  return best;
}

export function layoutHouse(program: Program): HouseLayout {
  const planned = program.functions.map((fn) => {
    const flat = flattenBody(fn.body);
    return { name: fn.name, flat, ...roomSize(flat.length) };
  });
  if (planned.length === 0) return { rooms: [], w: 1, d: 1 };
  const { rows, width } = packRows(planned);
  const rects: { room: Planned; u: number; v: number; w: number; d: number }[] = [];
  let v = 0;
  for (const row of rows) {
    const d = Math.max(...row.map((r) => r.d));
    // Hand out the row's spare columns one at a time, smallest room first.
    const widths = row.map((r) => r.w);
    let spare = width - HALL * (row.length - 1) - widths.reduce((a, b) => a + b, 0);
    while (spare > 0) {
      const i = widths.indexOf(Math.min(...widths));
      widths[i]++;
      spare--;
    }
    let u = 0;
    row.forEach((room, i) => {
      rects.push({ room, u, v, w: widths[i], d });
      u += widths[i] + HALL;
    });
    v += d + HALL;
  }
  const house = { w: width, d: v - HALL };
  const rooms = rects.map((r) => placeRoom(r.room, r.u, r.v, r.w, r.d, house));
  return { rooms, ...house };
}

// A door in the middle of every side of the room that faces a hallway (any tile inside
// the house and outside the room is hallway).
function doorsOf(u: number, v: number, w: number, d: number, house: { w: number; d: number }): Door[] {
  const midU = u + Math.floor(w / 2);
  const midV = v + Math.floor(d / 2);
  const all: Door[] = [
    { side: 'ne', u: midU, v, hall: { u: midU, v: v - 1 } },
    { side: 'nw', u, v: midV, hall: { u: u - 1, v: midV } },
    { side: 'se', u: u + w - 1, v: midV, hall: { u: u + w, v: midV } },
    { side: 'sw', u: midU, v: v + d - 1, hall: { u: midU, v: v + d } },
  ];
  return all.filter((door) => door.hall.u >= 0 && door.hall.v >= 0 && door.hall.u < house.w && door.hall.v < house.d);
}

function placeRoom(
  room: Planned,
  u: number,
  v: number,
  w: number,
  d: number,
  house: { w: number; d: number },
): RoomLayout {
  const doors = doorsOf(u, v, w, d, house);
  const slots = stationTiles(w, d, new Set(doors.map((door) => `${door.u - u},${door.v - v}`)));
  const stations = room.flat
    .slice(0, slots.length)
    .map((s, i) => ({ ...s, u: u + slots[i].u, v: v + slots[i].v }));
  const used = new Set(stations.map((s) => `${s.u},${s.v}`));
  const free: { u: number; v: number }[] = [];
  for (let dv = d - 1; dv >= 0; dv--) {
    for (let du = w - 1; du >= 0; du--) {
      const t = { u: u + du, v: v + dv };
      const isDoor = doors.some((door) => door.u === t.u && door.v === t.v);
      if (!used.has(`${t.u},${t.v}`) && !isDoor) free.push(t);
    }
  }
  return { name: room.name, u, v, w, d, stations, doors, free };
}

export function roomOfTile(house: HouseLayout, u: number, v: number): RoomLayout | undefined {
  return house.rooms.find((r) => u >= r.u && u < r.u + r.w && v >= r.v && v < r.v + r.d);
}

// Which way a hallway tile runs: along u between two rows of rooms, along v between two
// rooms of a row, or 'x' where hallways meet.
export function hallwayRun(house: HouseLayout, u: number, v: number): 'u' | 'v' | 'x' {
  const room = (du: number, dv: number) => roomOfTile(house, u + du, v + dv) !== undefined;
  if (room(-1, 0) && room(1, 0)) return 'v';
  if (room(0, -1) && room(0, 1)) return 'u';
  return 'x';
}

function canStep(house: HouseLayout, a: { u: number; v: number }, b: { u: number; v: number }): boolean {
  const ra = roomOfTile(house, a.u, a.v);
  const rb = roomOfTile(house, b.u, b.v);
  if (ra === rb) return true;
  // Rooms never touch, so this is a room tile beside a hallway: only a door lets you through.
  const [room, inside, outside] = ra !== undefined ? [ra, a, b] : [rb as RoomLayout, b, a];
  return room.doors.some(
    (door) => door.u === inside.u && door.v === inside.v && door.hall.u === outside.u && door.hall.v === outside.v,
  );
}

// The shortest walk from one tile to another that stays inside the house and enters and
// leaves rooms only through doors. Excludes the start, ends at the goal; [] when already
// there or when the goal cannot be reached.
export function findPath(
  house: HouseLayout,
  from: { u: number; v: number },
  to: { u: number; v: number },
): { u: number; v: number }[] {
  const key = (t: { u: number; v: number }) => `${t.u},${t.v}`;
  const prev = new Map<string, { u: number; v: number } | null>([[key(from), null]]);
  const queue = [from];
  while (queue.length > 0) {
    const cur = queue.shift() as { u: number; v: number };
    if (cur.u === to.u && cur.v === to.v) break;
    for (const [du, dv] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const next = { u: cur.u + du, v: cur.v + dv };
      if (next.u < 0 || next.v < 0 || next.u >= house.w || next.v >= house.d) continue;
      if (prev.has(key(next)) || !canStep(house, cur, next)) continue;
      prev.set(key(next), cur);
      queue.push(next);
    }
  }
  if (!prev.has(key(to))) return [];
  const path: { u: number; v: number }[] = [];
  for (let t: { u: number; v: number } | null = to; t !== null && key(t) !== key(from); t = prev.get(key(t)) ?? null) {
    path.unshift(t);
  }
  return path;
}
