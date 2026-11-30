// Turns each C function's source into the floor plan of its manor room. The body is read as a
// control-flow tree (code-flow.ts) and laid out as corridors (flow-layout.ts): statements are
// stations along the path, if/else forks into two lanes, loops get a return lane, calls are
// inner doors, malloc/free drive in-room heap planks, and return marks the exit.
import { type FlowNode, parseFlow } from './code-flow.ts';
import { buildFloorGrid, type FloorGrid } from './flow-grid.ts';
import {
  type BranchGeo, CORRIDOR, DOOR, type Edge, type LoopGeo, layoutFlow, routeOnEdges,
} from './flow-layout.ts';
import type { Point } from './manor-layout.ts';

export type StationKind =
  | 'decl'
  | 'assign'
  | 'alloc'
  | 'free'
  | 'loop'
  | 'branch'
  | 'call'
  | 'return';

export interface RoomSource {
  readonly room: string;
  readonly fn: string;
  readonly startLine: number;
  readonly endLine: number;
  readonly lines: readonly string[];
}

export interface RoomStation {
  readonly line: number;
  readonly kind: StationKind;
  readonly code: string;
  readonly label: string;
  readonly varName?: string;
  readonly callTarget?: string;
  readonly branchArm?: 'then' | 'else';
  // Header line of the innermost if/else this station sits in.
  readonly branchHeader?: number;
  readonly inLoop?: boolean;
  // Position of the 3D prop/station relative to the room center X (world z is absolute).
  readonly prop: Point;
  // Position where the execution actor stands when paused on this line.
  readonly stand: Point;
  // Facing angle (radians around Y) from stand toward prop.
  readonly face: number;
}

export type LoopLane = LoopGeo;
export type BranchFork = BranchGeo;

export interface RoomPlan {
  readonly room: string;
  readonly fn: string;
  readonly startLine: number;
  readonly endLine: number;
  // Interior room depth along -Z (minimum 7.8; follows the flow).
  readonly depth: number;
  // Half the interior width (minimum 2.8; follows the flow).
  readonly halfWidth: number;
  // Separate return exit door location (distinct from the front entrance doorway at z = -2).
  readonly exitDoor: Point;
  readonly stations: readonly RoomStation[];
  readonly loops: readonly LoopLane[];
  readonly branches: readonly BranchFork[];
  // The floor path in flow direction, from the front door through every station.
  readonly edges: readonly Edge[];
  // Corridor cells around the floor path; everything else in the room is solid wall.
  readonly grid: FloorGrid;
}

function extractVarName(trimmed: string, kind: StationKind): string | undefined {
  if (kind !== 'decl' && kind !== 'assign' && kind !== 'alloc') return undefined;
  const noType = trimmed
    .replace(/^(?:const\s+|static\s+|unsigned\s+|signed\s+|long\s+|short\s+)*(?:int|char|float|double|size_t|bool|struct\s+\w+)\s*\*?\s*/, '')
    .trim();
  const m = noType.match(/^([A-Za-z_][A-Za-z0-9_]*)\s*(?:=|\+=|-=|\*=|\/=)/);
  return m?.[1];
}

const CALL_KEYWORDS = new Set([
  'if', 'else', 'while', 'for', 'switch', 'return', 'sizeof', 'malloc', 'calloc', 'realloc', 'free',
]);

function compactLabel(code: string, kind: StationKind, callTarget?: string): string {
  const clean = code.replace(/;$/, '').replace(/\{\s*$/, '').trim();
  if (kind === 'call' && callTarget) return `→ ${callTarget}()`;
  if (kind === 'alloc') {
    const m = clean.match(/malloc\s*\(([^)]*)\)/);
    return m ? `malloc(${m[1].trim()})` : 'malloc()';
  }
  if (kind === 'free') {
    const m = clean.match(/free\s*\(([^)]*)\)/);
    return m ? `free(${m[1].trim()})` : 'free()';
  }
  if (kind === 'loop') {
    const m = clean.match(/^(?:while|for)\s*\(([^)]*)\)/);
    return m ? `while (${m[1].trim()})` : clean.slice(0, 18);
  }
  if (kind === 'branch') {
    const m = clean.match(/^if\s*\(([^)]*)\)/);
    return m ? `if (${m[1].trim()})` : 'if (...)';
  }
  if (kind === 'return') {
    const expr = clean.replace(/^return\b/, '').trim();
    return expr ? `return ${expr}` : 'return';
  }
  const stripped = clean
    .replace(/^(?:const\s+|static\s+|unsigned\s+|signed\s+|long\s+|short\s+)*(?:int|char|float|double|void|size_t|bool)\s*\*?\s*/, '')
    .trim();
  return stripped.length > 18 ? `${stripped.slice(0, 17)}…` : stripped;
}

function findUserCall(trimmed: string): string | undefined {
  const callMatches = [...trimmed.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)];
  for (const m of callMatches) {
    const name = m[1];
    if (!CALL_KEYWORDS.has(name)) return name;
  }
  return undefined;
}

function classifyStatement(trimmed: string): { kind: StationKind; callTarget?: string } {
  if (/^return\b/.test(trimmed)) {
    const callTarget = findUserCall(trimmed);
    return callTarget ? { kind: 'return', callTarget } : { kind: 'return' };
  }
  if (/^(?:while|for)\s*\(/.test(trimmed)) return { kind: 'loop' };
  if (/^if\s*\(/.test(trimmed)) return { kind: 'branch' };
  if (/\b(?:malloc|calloc|realloc)\s*\(/.test(trimmed)) return { kind: 'alloc' };
  if (/\bfree\s*\(/.test(trimmed)) return { kind: 'free' };

  // Detect user function calls like `sq = square(i);` or `int total = fill(3);`
  const callTarget = findUserCall(trimmed);
  if (callTarget) return { kind: 'call', callTarget };

  if (/^(?:const\s+|static\s+|unsigned\s+|signed\s+|long\s+|short\s+)*(?:int|char|float|double|size_t|bool|struct\s+\w+)\b/.test(trimmed)) {
    return { kind: 'decl' };
  }
  return { kind: 'assign' };
}

type BareStation = Omit<RoomStation, 'branchArm' | 'branchHeader' | 'inLoop'>;

function stationOf(node: FlowNode, stand: Point, prop: Point): BareStation {
  const dx = prop.x - stand.x;
  const dz = prop.z - stand.z;
  const face = Math.hypot(dx, dz) > 0.01 ? Math.atan2(dx, dz) : Math.PI;
  if (node.kind === 'if') {
    const kind: StationKind = 'branch';
    return { line: node.line, kind, code: node.code, label: node.label, prop, stand, face };
  }
  if (node.kind === 'loop') {
    const kind: StationKind = 'loop';
    return { line: node.line, kind, code: node.code, label: node.label, prop, stand, face };
  }
  const code = node.code;
  const { kind, callTarget } = classifyStatement(code);
  const varName = extractVarName(code, kind);
  return {
    line: node.line,
    kind,
    code,
    label: compactLabel(code, kind, callTarget),
    ...(varName === undefined ? {} : { varName }),
    ...(callTarget === undefined ? {} : { callTarget }),
    prop,
    stand,
    face,
  };
}

export function buildRoomPlan(source: RoomSource): RoomPlan {
  const flow = layoutFlow(parseFlow(source.lines, source.startLine));
  const stations: RoomStation[] = flow.placed.map((p) => ({
    ...stationOf(p.node, p.stand, p.prop),
    ...(p.arm === undefined ? {} : { branchArm: p.arm }),
    ...(p.branchHeader === undefined ? {} : { branchHeader: p.branchHeader }),
    inLoop: p.inLoop,
  }));
  const returns = stations.filter((s) => s.kind === 'return');
  const lastReturn = returns[returns.length - 1];
  const exitDoor: Point = lastReturn
    ? { x: lastReturn.prop.x, z: lastReturn.prop.z }
    : { x: 0, z: -2 - flow.depth + 0.7 };
  return {
    room: source.room,
    fn: source.fn,
    startLine: source.startLine,
    endLine: source.endLine,
    depth: flow.depth,
    halfWidth: flow.halfWidth,
    exitDoor,
    stations,
    loops: flow.loops,
    branches: flow.branches,
    edges: flow.edges,
    grid: buildFloorGrid(flow.edges, flow.halfWidth, flow.depth, CORRIDOR),
  };
}

// The walk between two points of a room (room coordinates) along its floor path.
export function routeInRoom(plan: RoomPlan | undefined, from: Point, to: Point): Point[] {
  if (!plan || plan.edges.length === 0) return [to];
  return routeOnEdges(plan.edges, from, to);
}

export const ROOM_DOOR = DOOR;

// Room names in call order: main first, then each room the first time it is called, depth
// first. A call matches a room named like the callee or ending in `:<callee>`. Rooms never
// reached from main keep their original order at the end.
export function callOrder(
  names: readonly string[],
  plans: ReadonlyMap<string, RoomPlan>,
): string[] {
  const byCallee = (callee: string) =>
    names.find((n) => n === callee) ?? names.find((n) => n.endsWith(`:${callee}`));
  const seen = new Set<string>();
  const out: string[] = [];
  const visit = (name: string) => {
    if (seen.has(name)) return;
    seen.add(name);
    out.push(name);
    for (const s of plans.get(name)?.stations ?? []) {
      if (s.callTarget === undefined) continue;
      const target = byCallee(s.callTarget);
      if (target !== undefined) visit(target);
    }
  };
  const main = byCallee('main');
  if (main !== undefined) visit(main);
  for (const n of names) visit(n);
  return out;
}

// Finds the best station in a room plan for a given 1-based source line.
export function stationForLine(plan: RoomPlan | undefined, line: number): RoomStation | undefined {
  if (!plan || plan.stations.length === 0) return undefined;
  const exact = plan.stations.find((s) => s.line === line);
  if (exact) return exact;
  // Nearest station within the function body
  let best = plan.stations[0];
  let bestDist = Math.abs(best.line - line);
  for (const s of plan.stations) {
    const d = Math.abs(s.line - line);
    if (d < bestDist) {
      best = s;
      bestDist = d;
    }
  }
  return best;
}
