// Turns each C function's source lines into a spatial layout of 3D stations inside its manor room.
// Declarations become floor planks, calls become inner doors, loops become circular ring tracks,
// branches split into two paths, malloc/free drive in-room heap planks, and return marks the exit.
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
  readonly inLoop?: boolean;
  // Position of the 3D prop/station relative to the room center X (world z is absolute).
  readonly prop: Point;
  // Position where the execution actor stands when paused on this line.
  readonly stand: Point;
  // Facing angle (radians around Y) from stand toward prop.
  readonly face: number;
}

export interface LoopRing {
  readonly headerLine: number;
  readonly center: Point;
  readonly radiusX: number;
  readonly radiusZ: number;
}

export interface BranchFork {
  readonly headerLine: number;
  readonly origin: Point;
  readonly thenPoint: Point;
  readonly elsePoint: Point;
  readonly mergePoint: Point;
}

export interface RoomPlan {
  readonly room: string;
  readonly fn: string;
  readonly startLine: number;
  readonly endLine: number;
  // Interior room depth along -Z (minimum 7.8; grows automatically for longer functions).
  readonly depth: number;
  // Separate return exit door location (distinct from the front entrance doorway at z = -2).
  readonly exitDoor: Point;
  readonly stations: readonly RoomStation[];
  readonly loops: readonly LoopRing[];
  readonly branches: readonly BranchFork[];
  // Ordered points along the room's execution spine for drawing floor guide strips.
  readonly spine: readonly Point[];
}

interface ParsedStmt {
  line: number;
  code: string;
  kind: StationKind;
  label: string;
  varName?: string;
  callTarget?: string;
  group: 'main' | 'loop' | 'then' | 'else';
  loopHeader?: number;
  branchHeader?: number;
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

function classifyStatement(trimmed: string): { kind: StationKind; callTarget?: string } {
  if (/^return\b/.test(trimmed)) return { kind: 'return' };
  if (/^(?:while|for)\s*\(/.test(trimmed)) return { kind: 'loop' };
  if (/^if\s*\(/.test(trimmed)) return { kind: 'branch' };
  if (/\b(?:malloc|calloc|realloc)\s*\(/.test(trimmed)) return { kind: 'alloc' };
  if (/\bfree\s*\(/.test(trimmed)) return { kind: 'free' };

  // Detect user function calls like `sq = square(i);` or `int total = fill(3);`
  const callMatches = [...trimmed.matchAll(/\b([A-Za-z_][A-Za-z0-9_]*)\s*\(/g)];
  for (const m of callMatches) {
    const name = m[1];
    if (!CALL_KEYWORDS.has(name)) {
      return { kind: 'call', callTarget: name };
    }
  }

  if (/^(?:const\s+|static\s+|unsigned\s+|signed\s+|long\s+|short\s+)*(?:int|char|float|double|size_t|bool|struct\s+\w+)\b/.test(trimmed)) {
    return { kind: 'decl' };
  }
  return { kind: 'assign' };
}

function parseStatements(source: RoomSource): ParsedStmt[] {
  const result: ParsedStmt[] = [];
  let braceDepth = 0;
  let loopDepth: number | null = null;
  let loopHeader: number | undefined;
  let branchDepth: number | null = null;
  let branchHeader: number | undefined;
  let branchArm: 'then' | 'else' = 'then';
  let expectElse = false;

  for (let i = 0; i < source.lines.length; i += 1) {
    const lineNo = source.startLine + i;
    const raw = source.lines[i] ?? '';
    const noComment = raw.replace(/\/\/.*$/, '').trim();

    // Update brace depth on signature line without adding signature itself as a station.
    if (i === 0) {
      for (const ch of noComment) {
        if (ch === '{') braceDepth += 1;
        else if (ch === '}') braceDepth -= 1;
      }
      continue;
    }

    const opens = (noComment.match(/\{/g) ?? []).length;
    const closes = (noComment.match(/\}/g) ?? []).length;

    // Handle closing brace and `} else {`
    if (/^\}\s*else\b/.test(noComment) || /^else\b/.test(noComment)) {
      if (closes > 0) braceDepth -= closes;
      if (branchHeader !== undefined) {
        branchArm = 'else';
        branchDepth = braceDepth + opens;
      }
      if (opens > 0) braceDepth += opens;
      expectElse = false;
      continue;
    }

    if (noComment === '' || noComment === '{' || noComment === '}') {
      braceDepth += opens - closes;
      if (loopDepth !== null && braceDepth < loopDepth) {
        loopDepth = null;
        loopHeader = undefined;
      }
      if (branchDepth !== null && braceDepth < branchDepth) {
        expectElse = true;
        branchDepth = null;
      } else if (expectElse && noComment === '}') {
        expectElse = false;
        branchHeader = undefined;
      }
      continue;
    }

    const { kind, callTarget } = classifyStatement(noComment);
    const group: ParsedStmt['group'] =
      loopDepth !== null && braceDepth >= loopDepth
        ? 'loop'
        : branchDepth !== null && braceDepth >= branchDepth
          ? branchArm
          : 'main';

    result.push({
      line: lineNo,
      code: noComment,
      kind,
      label: compactLabel(noComment, kind, callTarget),
      varName: extractVarName(noComment, kind),
      callTarget,
      group,
      loopHeader: group === 'loop' ? loopHeader : kind === 'loop' ? lineNo : undefined,
      branchHeader: group === 'then' || group === 'else' ? branchHeader : kind === 'branch' ? lineNo : undefined,
    });

    braceDepth += opens - closes;
    if (kind === 'loop' && opens > 0) {
      loopDepth = braceDepth;
      loopHeader = lineNo;
    }
    if (kind === 'branch' && opens > 0) {
      branchDepth = braceDepth;
      branchHeader = lineNo;
      branchArm = 'then';
      expectElse = false;
    }
  }
  return result;
}

function makeStation(
  stmt: ParsedStmt,
  propPos: Point,
  standPos: Point,
): RoomStation {
  const dx = propPos.x - standPos.x;
  const dz = propPos.z - standPos.z;
  const face = Math.hypot(dx, dz) > 0.01 ? Math.atan2(dx, dz) : Math.PI;
  return {
    line: stmt.line,
    kind: stmt.kind,
    code: stmt.code,
    label: stmt.label,
    varName: stmt.varName,
    callTarget: stmt.callTarget,
    branchArm: stmt.group === 'then' || stmt.group === 'else' ? stmt.group : undefined,
    inLoop: stmt.group === 'loop' || stmt.kind === 'loop',
    prop: propPos,
    stand: standPos,
    face,
  };
}

// Lays out statements inside a room's interior coordinates:
// relative X in [-3.1, +3.1], absolute Z in [-9.1, -2.9] (doorway is at x=0, z=-2.0).
export function buildRoomPlan(source: RoomSource): RoomPlan {
  const stmts = parseStatements(source);
  const stations: RoomStation[] = [];
  const loops: LoopRing[] = [];
  const branches: BranchFork[] = [];
  const spine: Point[] = [];

  if (stmts.length === 0) {
    return {
      room: source.room,
      fn: source.fn,
      startLine: source.startLine,
      endLine: source.endLine,
      depth: 7.8,
      exitDoor: { x: 0, z: -9.6 },
      stations,
      loops,
      branches,
      spine,
    };
  }

  // Group statements into sequential top-level blocks:
  // - single statement
  // - loop block (header + body)
  // - branch block (header + then + else)
  type Block =
    | { type: 'single'; stmt: ParsedStmt }
    | { type: 'loop'; header: ParsedStmt; body: ParsedStmt[] }
    | { type: 'branch'; header: ParsedStmt; thenStmts: ParsedStmt[]; elseStmts: ParsedStmt[] };

  const blocks: Block[] = [];
  let idx = 0;
  while (idx < stmts.length) {
    const cur = stmts[idx];
    if (cur.kind === 'loop') {
      const body: ParsedStmt[] = [];
      idx += 1;
      while (idx < stmts.length && stmts[idx].loopHeader === cur.line) {
        body.push(stmts[idx]);
        idx += 1;
      }
      blocks.push({ type: 'loop', header: cur, body });
    } else if (cur.kind === 'branch') {
      const thenStmts: ParsedStmt[] = [];
      const elseStmts: ParsedStmt[] = [];
      idx += 1;
      while (idx < stmts.length && stmts[idx].branchHeader === cur.line) {
        if (stmts[idx].group === 'else') elseStmts.push(stmts[idx]);
        else thenStmts.push(stmts[idx]);
        idx += 1;
      }
      blocks.push({ type: 'branch', header: cur, thenStmts, elseStmts });
    } else {
      blocks.push({ type: 'single', stmt: cur });
      idx += 1;
    }
  }

  // Separate compact rooms (<= 12 statements, at most 1 loop or branch) from larger real-world
  // C functions that expand deeper along -Z so stations never crowd or overlap.
  const loopBlocks = blocks.filter((b) => b.type === 'loop');
  const branchBlocks = blocks.filter((b) => b.type === 'branch');
  const compact =
    stmts.length <= 12 && loopBlocks.length + branchBlocks.length <= 1;

  if (!compact) {
    // Expandable hall-room layout for larger C functions: flows cleanly from doorway (-3.8)
    // deeper into -Z, growing room depth to fit every statement, loop ring, and branch fork.
    let cursorZ = -3.85;
    let side = -1;
    for (const block of blocks) {
      if (block.type === 'single') {
        if (block.stmt.kind === 'return') {
          const propPos = { x: 0.9, z: cursorZ };
          const standPos = { x: 0, z: cursorZ + 0.55 };
          stations.push(makeStation(block.stmt, propPos, standPos));
          spine.push(standPos);
        } else {
          const propX = side < 0 ? -2.2 : 2.2;
          const standX = side < 0 ? -1.1 : 1.1;
          stations.push(makeStation(block.stmt, { x: propX, z: cursorZ }, { x: standX, z: cursorZ }));
          spine.push({ x: standX, z: cursorZ });
          side *= -1;
        }
        cursorZ -= 1.65;
      } else if (block.type === 'loop') {
        const ringMembers = [block.header, ...block.body];
        const radiusX = 2.05;
        const radiusZ = Math.max(1.5, Math.min(3.6, ringMembers.length * 0.42));
        const center = { x: 0, z: cursorZ - radiusZ - 0.35 };
        loops.push({ headerLine: block.header.line, center, radiusX, radiusZ });

        const baseAngle = Math.PI / 2; // front of ring facing doorway
        ringMembers.forEach((stmt, i) => {
          const angle = baseAngle - (i / ringMembers.length) * Math.PI * 2;
          const propPos = {
            x: center.x + Math.cos(angle) * radiusX,
            z: center.z + Math.sin(angle) * radiusZ,
          };
          const standPos = {
            x: center.x + Math.cos(angle) * (radiusX * 0.58),
            z: center.z + Math.sin(angle) * (radiusZ * 0.58),
          };
          stations.push(makeStation(stmt, propPos, standPos));
          spine.push(standPos);
        });
        cursorZ = center.z - radiusZ - 1.75;
        side = -1;
      } else {
        const forkOrigin = { x: 0, z: cursorZ };
        const armStartZ = cursorZ - 1.55;
        const thenPt = { x: -2.0, z: armStartZ };
        const elsePt = { x: 2.0, z: armStartZ };
        const maxArm = Math.max(1, block.thenStmts.length, block.elseStmts.length);
        const mergePoint = { x: 0, z: armStartZ - maxArm * 1.55 - 0.1 };
        branches.push({
          headerLine: block.header.line,
          origin: forkOrigin,
          thenPoint: thenPt,
          elsePoint: elsePt,
          mergePoint,
        });
        stations.push(makeStation(block.header, { x: 0, z: cursorZ - 0.35 }, { x: 0, z: cursorZ + 0.45 }));
        spine.push({ x: 0, z: cursorZ + 0.45 });

        block.thenStmts.forEach((stmt, i) => {
          const z = armStartZ - i * 1.55;
          stations.push(makeStation(stmt, { x: -2.25, z }, { x: -1.35, z }));
        });
        block.elseStmts.forEach((stmt, i) => {
          const z = armStartZ - i * 1.55;
          stations.push(makeStation(stmt, { x: 2.25, z }, { x: 1.35, z }));
        });
        cursorZ = mergePoint.z - 0.85;
        side = -1;
      }
    }
  } else if (loopBlocks.length === 1) {
    // Rich loop room layout (e.g. fill()):
    // - Leading statements (decls / malloc) along the left entrance lane (x = -2.4, z = -3.85 .. -8.45)
    // - Loop ring centered on the back-right quadrant (x = +1.05, z = -7.1, rx = 1.75, rz = 1.45)
    // - Trailing statements (free, return) on the right exit lane leading back to doorway
    const loopIdx = blocks.findIndex((b) => b.type === 'loop');
    const before = blocks.slice(0, loopIdx);
    const loopBlock = blocks[loopIdx] as Extract<Block, { type: 'loop' }>;
    const after = blocks.slice(loopIdx + 1);

    const beforeStmts = before.flatMap((b) => (b.type === 'single' ? [b.stmt] : []));
    const zTop = -3.85;
    const zBot = Math.min(-8.45, zTop - Math.max(0, beforeStmts.length - 1) * 1.45);
    beforeStmts.forEach((stmt, i) => {
      const t = beforeStmts.length === 1 ? 0.35 : i / Math.max(1, beforeStmts.length - 1);
      const z = zTop + (zBot - zTop) * t;
      const propPos = { x: -2.4, z };
      const standPos = { x: -1.45, z };
      stations.push(makeStation(stmt, propPos, standPos));
      spine.push(standPos);
    });

    // Loop ring on right-back area
    const center = { x: 1.05, z: -7.1 };
    const radiusX = 1.75;
    const radiusZ = 1.45;
    loops.push({ headerLine: loopBlock.header.line, center, radiusX, radiusZ });

    const ringMembers = [loopBlock.header, ...loopBlock.body];
    // Place header at West-South entry of the ring, body clockwise around North, East, South
    const baseAngle = Math.PI; // left side of ring (closest to leading decls)
    ringMembers.forEach((stmt, i) => {
      const angle = baseAngle - (i / ringMembers.length) * Math.PI * 2;
      const propPos = {
        x: center.x + Math.cos(angle) * radiusX,
        z: center.z + Math.sin(angle) * radiusZ,
      };
      const standPos = {
        x: center.x + Math.cos(angle) * (radiusX * 0.62),
        z: center.z + Math.sin(angle) * (radiusZ * 0.62),
      };
      stations.push(makeStation(stmt, propPos, standPos));
      spine.push(standPos);
    });

    const afterStmts = after.flatMap((b) => (b.type === 'single' ? [b.stmt] : []));
    afterStmts.forEach((stmt, i) => {
      if (stmt.kind === 'return') {
        // Place return at the separate back-right exit door (away from the front entrance at z=-2)
        const propPos = { x: 2.25, z: -9.35 };
        const standPos = { x: 1.65, z: -8.65 };
        stations.push(makeStation(stmt, propPos, standPos));
        spine.push(standPos);
      } else {
        const x = 1.65 - i * 0.7;
        const z = -4.55 + i * 0.4;
        const propPos = { x: x + 0.55, z };
        const standPos = { x, z };
        stations.push(makeStation(stmt, propPos, standPos));
        spine.push(standPos);
      }
    });
  } else if (branchBlocks.length === 1) {
    // Branching room layout (e.g. main()):
    // - Leading statements near front-left (call door, malloc plank)
    // - Y-shaped branch fork in center splitting LEFT (TRUE/then) and RIGHT (FALSE/else)
    // - Both arms merge into the separate back return exit door!
    const branchIdx = blocks.findIndex((b) => b.type === 'branch');
    const before = blocks.slice(0, branchIdx).flatMap((b) => (b.type === 'single' ? [b.stmt] : []));
    const branchBlock = blocks[branchIdx] as Extract<Block, { type: 'branch' }>;
    const after = blocks.slice(branchIdx + 1).flatMap((b) => (b.type === 'single' ? [b.stmt] : []));

    before.forEach((stmt, i) => {
      const z = -3.75 - i * 1.45;
      const propPos = { x: -2.2, z };
      const standPos = { x: -1.15, z };
      stations.push(makeStation(stmt, propPos, standPos));
      spine.push(standPos);
    });

    const forkOrigin = { x: 0, z: -6.35 };
    const thenPt = { x: -2.1, z: -8.15 };
    const elsePt = { x: 2.1, z: -8.15 };
    const maxArm = Math.max(1, branchBlock.thenStmts.length, branchBlock.elseStmts.length);
    const mergePoint = { x: 0, z: -8.15 - maxArm * 1.35 - 0.35 };
    branches.push({
      headerLine: branchBlock.header.line,
      origin: forkOrigin,
      thenPoint: thenPt,
      elsePoint: elsePt,
      mergePoint,
    });
    stations.push(makeStation(branchBlock.header, { x: 0, z: -6.65 }, { x: 0, z: -5.85 }));
    spine.push({ x: 0, z: -5.85 });

    branchBlock.thenStmts.forEach((stmt, i) => {
      const z = -8.15 - i * 1.35;
      stations.push(makeStation(stmt, { x: -2.25, z }, { x: -1.4, z }));
    });
    branchBlock.elseStmts.forEach((stmt, i) => {
      const z = -8.15 - i * 1.35;
      stations.push(makeStation(stmt, { x: 2.25, z }, { x: 1.4, z }));
    });

    after.forEach((stmt, i) => {
      const z = mergePoint.z - 0.55 - i * 1.25;
      const propPos = { x: 0, z };
      const standPos = { x: 0, z: z + 0.85 };
      stations.push(makeStation(stmt, propPos, standPos));
      spine.push(standPos);
    });
  } else {
    // Simple straight-line room layout (e.g. square(), small helpers):
    // Flow from front entrance (-3.8) straight toward the separate back exit door (-8.8).
    const count = stmts.length;
    stmts.forEach((stmt, i) => {
      const t = count === 1 ? 0.5 : i / (count - 1);
      const z = -4.2 - t * 4.4;
      const propPos = stmt.kind === 'return' ? { x: 0, z: -8.85 } : { x: -1.65, z };
      const standPos = stmt.kind === 'return' ? { x: 0, z: -7.95 } : { x: -0.6, z };
      stations.push(makeStation(stmt, propPos, standPos));
      spine.push(standPos);
    });
  }

  let deepestZ = -8.0;
  for (const s of stations) {
    if (s.prop.z < deepestZ) deepestZ = s.prop.z;
    if (s.stand.z < deepestZ) deepestZ = s.stand.z;
  }
  for (const loop of loops) {
    const edge = loop.center.z - loop.radiusZ;
    if (edge < deepestZ) deepestZ = edge;
  }
  for (const branch of branches) {
    if (branch.mergePoint.z < deepestZ) deepestZ = branch.mergePoint.z;
  }
  // Room interior starts at z = -2 (HALL_HALF); keep at least 1.5m margin behind the deepest item.
  const needed = -deepestZ - 2 + 1.5;
  const depth = needed <= 7.8 ? 7.8 : Math.ceil(needed * 2) / 2;
  const returnStation = stations.find((s) => s.kind === 'return');
  const exitDoor: Point = returnStation
    ? { x: returnStation.prop.x, z: returnStation.prop.z }
    : { x: 0, z: -2 - depth + 0.7 };

  return {
    room: source.room,
    fn: source.fn,
    startLine: source.startLine,
    endLine: source.endLine,
    depth,
    exitDoor,
    stations,
    loops,
    branches,
    spine,
  };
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
