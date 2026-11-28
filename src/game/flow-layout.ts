// Lays out a function's Flow_Tree as floor space: a sequence is a straight corridor, an if is
// a fork into a left (then) and right (else) lane that merge again, a loop is its header, the
// body, a return lane on the right and an exit lane on the left. Shapes nest. A long body
// folds into columns that alternate down and up. Pure geometry, room coordinates: x is across
// the room (0 = door centre), z runs from the front door (z = -2) into the room (more negative).
import type { FlowNode } from './code-flow.ts';
import type { Point } from './manor-layout.ts';

export const ROW = 1.5;
export const PROP = 0.85;
export const GAP = 1.6;
export const FORK = 1.6;
export const MERGE = 1.3;
export const LOOP_PAD = 0.9;
export const COLUMN = 10.5;
export const COL_GAP = 0.9;
export const DOOR: Point = { x: 0, z: -2.25 };
const TOP = -3.0;
const LINK = 0.5;
const MIN_HALF = 2.8;
const MIN_DEPTH = 7.8;
const SIDE_MARGIN = 0.7;
const BACK_MARGIN = 0.9;

export type Side = 'left' | 'right';

export interface Edge {
  readonly a: Point;
  readonly b: Point;
}

export interface PlacedNode {
  readonly node: FlowNode;
  readonly stand: Point;
  readonly prop: Point;
  readonly arm?: 'then' | 'else';
  readonly branchHeader?: number;
  readonly inLoop: boolean;
}

export interface LoopGeo {
  readonly headerLine: number;
  // Back from the end of the body to the header.
  readonly lane: readonly Point[];
  // From the header around the body to the loop's exit.
  readonly exitLane: readonly Point[];
  readonly corner: Point;
}

export interface BranchGeo {
  readonly headerLine: number;
  readonly origin: Point;
  readonly thenPoint: Point;
  readonly elsePoint: Point;
  readonly mergePoint: Point;
  readonly divider: { readonly x: number; readonly top: number; readonly bottom: number };
  readonly thenWidth: number;
  readonly elseWidth: number;
  // Each arm from the fork to the merge, for drawing (and lighting) the two roads.
  readonly thenPath: readonly Point[];
  readonly elsePath: readonly Point[];
}

export interface FlowLayout {
  readonly placed: readonly PlacedNode[];
  readonly edges: readonly Edge[];
  readonly loops: readonly LoopGeo[];
  readonly branches: readonly BranchGeo[];
  readonly halfWidth: number;
  readonly depth: number;
}

// A laid-out piece in its own frame: entry (0, 0), exit (0, -h), l/r room left/right of x = 0.
interface Box {
  l: number;
  r: number;
  h: number;
  placed: PlacedNode[];
  edges: Edge[];
  loops: LoopGeo[];
  branches: BranchGeo[];
}

interface Ctx {
  side: Side;
  arm?: 'then' | 'else';
  branchHeader?: number;
  inLoop: boolean;
}

type Map2 = (p: Point) => Point;

const p = (x: number, z: number): Point => ({ x, z });

function mapBox(box: Box, f: Map2): Box {
  return {
    ...box,
    placed: box.placed.map((n) => ({ ...n, stand: f(n.stand), prop: f(n.prop) })),
    edges: box.edges.map((e) => ({ a: f(e.a), b: f(e.b) })),
    loops: box.loops.map((l) => ({
      ...l,
      lane: l.lane.map(f),
      exitLane: l.exitLane.map(f),
      corner: f(l.corner),
    })),
    branches: box.branches.map((b) => {
      const top = f(p(b.divider.x, b.divider.top));
      const bottom = f(p(b.divider.x, b.divider.bottom));
      return {
        ...b,
        origin: f(b.origin),
        thenPoint: f(b.thenPoint),
        elsePoint: f(b.elsePoint),
        mergePoint: f(b.mergePoint),
        thenPath: b.thenPath.map(f),
        elsePath: b.elsePath.map(f),
        divider: { x: top.x, top: Math.max(top.z, bottom.z), bottom: Math.min(top.z, bottom.z) },
      };
    }),
  };
}

const shift = (dx: number, dz: number): Map2 => (q) => p(q.x + dx, q.z + dz);

function path(points: readonly Point[]): Edge[] {
  const out: Edge[] = [];
  for (let i = 1; i < points.length; i++) out.push({ a: points[i - 1], b: points[i] });
  return out;
}

function station(node: FlowNode, ctx: Ctx, z: number): PlacedNode {
  const dx = ctx.side === 'left' ? -PROP : PROP;
  return {
    node,
    stand: p(0, z),
    prop: p(dx, z),
    ...(ctx.arm === undefined ? {} : { arm: ctx.arm }),
    ...(ctx.branchHeader === undefined ? {} : { branchHeader: ctx.branchHeader }),
    inLoop: ctx.inLoop,
  };
}

function sideExtents(side: Side): { l: number; r: number } {
  return side === 'left' ? { l: 1.4, r: 0.6 } : { l: 0.6, r: 1.4 };
}

function stmtBox(node: FlowNode, ctx: Ctx): Box {
  const mid = -ROW / 2;
  return {
    ...sideExtents(ctx.side),
    h: ROW,
    placed: [station(node, ctx, mid)],
    edges: path([p(0, 0), p(0, mid), p(0, -ROW)]),
    loops: [],
    branches: [],
  };
}

function seqBox(nodes: readonly FlowNode[], ctx: Ctx): Box {
  if (nodes.length === 0) {
    const edges = path([p(0, 0), p(0, -0.6)]);
    return { l: 0.5, r: 0.5, h: 0.6, placed: [], edges, loops: [], branches: [] };
  }
  const out: Box = { l: 0, r: 0, h: 0, placed: [], edges: [], loops: [], branches: [] };
  for (const node of nodes) {
    const child = mapBox(nodeBox(node, ctx), shift(0, -out.h));
    out.l = Math.max(out.l, child.l);
    out.r = Math.max(out.r, child.r);
    out.h += child.h;
    out.placed.push(...child.placed);
    out.edges.push(...child.edges);
    out.loops.push(...child.loops);
    out.branches.push(...child.branches);
  }
  return out;
}

// An if is a fork in the road: the header stands on the corridor, its signpost sits in the
// split, and two roads run diagonally out to the then lane (left) and the else lane (right),
// down side by side, and diagonally back into one corridor after the longer lane.
function ifBox(node: Extract<FlowNode, { kind: 'if' }>, ctx: Ctx): Box {
  const forkZ = -ROW;
  const armTop = forkZ - FORK;
  const head: PlacedNode = {
    ...station(node, ctx, -ROW / 2),
    // The signpost stands in the middle of the split, just past the fork.
    prop: p(0, forkZ - FORK * 0.55),
  };
  const inner = { inLoop: ctx.inLoop, branchHeader: node.line };
  const thenBox = seqBox(node.then, { ...inner, side: 'left', arm: 'then' });
  const elseBox = seqBox(node.else, { ...inner, side: 'right', arm: 'else' });
  const tx = -(thenBox.r + GAP / 2);
  const ex = elseBox.l + GAP / 2;
  const armH = Math.max(thenBox.h, elseBox.h);
  const mergeZ = armTop - armH - MERGE;
  const thenPlaced = mapBox(thenBox, shift(tx, armTop));
  const elsePlaced = mapBox(elseBox, shift(ex, armTop));
  const headSide = sideExtents(ctx.side);
  const origin = p(0, forkZ);
  const merge = p(0, mergeZ);
  const thenEnd = p(tx, armTop - thenBox.h);
  const elseEnd = p(ex, armTop - elseBox.h);
  // A shorter lane runs on straight down to the level of the longer one before merging,
  // so both roads rejoin at the same angle.
  const thenTail = p(tx, armTop - armH);
  const elseTail = p(ex, armTop - armH);
  const thenPath = [origin, p(tx, armTop), thenEnd, thenTail, merge];
  const elsePath = [origin, p(ex, armTop), elseEnd, elseTail, merge];
  return {
    l: Math.max(headSide.l, -tx + thenBox.l),
    r: Math.max(headSide.r, ex + elseBox.r),
    h: -mergeZ,
    placed: [head, ...thenPlaced.placed, ...elsePlaced.placed],
    edges: [
      ...path([p(0, 0), head.stand, origin]),
      ...path([origin, p(tx, armTop)]),
      ...thenPlaced.edges,
      ...path([thenEnd, thenTail, merge]),
      ...path([origin, p(ex, armTop)]),
      ...elsePlaced.edges,
      ...path([elseEnd, elseTail, merge]),
    ],
    loops: [...thenPlaced.loops, ...elsePlaced.loops],
    branches: [
      {
        headerLine: node.line,
        origin,
        thenPoint: p(tx, armTop),
        elsePoint: p(ex, armTop),
        mergePoint: merge,
        divider: { x: 0, top: armTop, bottom: armTop - armH },
        thenWidth: thenBox.l + thenBox.r,
        elseWidth: elseBox.l + elseBox.r,
        thenPath,
        elsePath,
      },
      ...thenPlaced.branches,
      ...elsePlaced.branches,
    ],
  };
}

function loopBox(node: Extract<FlowNode, { kind: 'loop' }>, ctx: Ctx): Box {
  const inner: Ctx = { ...ctx, inLoop: true };
  const head = station(node, inner, -ROW / 2);
  const body = seqBox(node.body, inner);
  const bodyTop = -ROW - 0.3;
  const bodyEnd = bodyTop - body.h;
  const back = bodyEnd - 0.45;
  const bottom = bodyEnd - 0.9;
  const rx = body.r + LOOP_PAD;
  const lx = -(body.l + LOOP_PAD);
  const enter = p(0, -0.2);
  const placedBody = mapBox(body, shift(0, bodyTop));
  const lane = [p(0, bodyEnd), p(0, back), p(rx, back), p(rx, enter.z), enter];
  const exitLane = [p(0, -ROW), p(lx, -ROW), p(lx, bottom), p(0, bottom)];
  const headSide = sideExtents(ctx.side);
  return {
    l: Math.max(headSide.l, -lx + 0.4),
    r: Math.max(headSide.r, rx + 0.4),
    h: -bottom,
    placed: [head, ...placedBody.placed],
    edges: [
      ...path([p(0, 0), enter, head.stand, p(0, -ROW), p(0, bodyTop)]),
      ...placedBody.edges,
      ...path(lane),
      ...path(exitLane),
    ],
    loops: [{ headerLine: node.line, lane, exitLane, corner: p(rx, enter.z) }, ...placedBody.loops],
    branches: placedBody.branches,
  };
}

function nodeBox(node: FlowNode, ctx: Ctx): Box {
  if (node.kind === 'if') return ifBox(node, ctx);
  if (node.kind === 'loop') return loopBox(node, ctx);
  return stmtBox(node, ctx);
}

// Top-level nodes cut into columns no longer than COLUMN (each column holds at least one node).
function columnsOf(boxes: readonly Box[]): Box[][] {
  const cols: Box[][] = [];
  let cur: Box[] = [];
  let h = 0;
  for (const box of boxes) {
    if (cur.length > 0 && h + box.h > COLUMN) {
      cols.push(cur);
      cur = [];
      h = 0;
    }
    cur.push(box);
    h += box.h;
  }
  if (cur.length > 0) cols.push(cur);
  return cols;
}

function stack(boxes: readonly Box[]): Box {
  const out: Box = { l: 0, r: 0, h: 0, placed: [], edges: [], loops: [], branches: [] };
  for (const b of boxes) {
    const child = mapBox(b, shift(0, -out.h));
    out.l = Math.max(out.l, child.l);
    out.r = Math.max(out.r, child.r);
    out.h += child.h;
    out.placed.push(...child.placed);
    out.edges.push(...child.edges);
    out.loops.push(...child.loops);
    out.branches.push(...child.branches);
  }
  return out;
}

export function layoutFlow(nodes: readonly FlowNode[]): FlowLayout {
  const top: Ctx = { side: 'left', inLoop: false };
  if (nodes.length === 0) {
    const empty = { placed: [], edges: [], loops: [], branches: [] };
    return { ...empty, halfWidth: MIN_HALF, depth: MIN_DEPTH };
  }
  const cols = columnsOf(nodes.map((n) => nodeBox(n, top))).map(stack);
  const centers: number[] = [];
  cols.forEach((c, i) => {
    centers.push(i === 0 ? 0 : centers[i - 1] + cols[i - 1].r + COL_GAP + c.l);
  });
  const minX = centers[0] - cols[0].l;
  const maxX = centers[cols.length - 1] + cols[cols.length - 1].r;
  const offset = -(minX + maxX) / 2;
  const height = Math.max(...cols.map((c) => c.h));
  const bottom = TOP - height;
  const topLink = TOP + LINK;
  const bottomLink = bottom - LINK;
  const out: Box = { l: 0, r: 0, h: 0, placed: [], edges: [], loops: [], branches: [] };
  cols.forEach((col, i) => {
    const cx = centers[i] + offset;
    const down = i % 2 === 0;
    const place: Map2 = down ? (q) => p(cx + q.x, TOP + q.z) : (q) => p(cx + q.x, bottom - q.z);
    const placed = mapBox(col, place);
    out.placed.push(...placed.placed);
    out.edges.push(...placed.edges);
    out.loops.push(...placed.loops);
    out.branches.push(...placed.branches);
    const entry = down ? p(cx, TOP) : p(cx, bottom);
    if (i === 0) {
      const fromDoor = cx === 0 ? [DOOR, entry] : [DOOR, p(0, topLink), p(cx, topLink), entry];
      out.edges.push(...path(fromDoor));
    }
    if (i + 1 < cols.length) {
      const nx = centers[i + 1] + offset;
      const exit = down ? p(cx, TOP - col.h) : p(cx, bottom + col.h);
      out.edges.push(
        ...path(
          down
            ? [exit, p(cx, bottomLink), p(nx, bottomLink), p(nx, bottom)]
            : [exit, p(cx, topLink), p(nx, topLink), p(nx, TOP)],
        ),
      );
    }
  });
  let widest = 0;
  for (const n of out.placed) widest = Math.max(widest, Math.abs(n.stand.x), Math.abs(n.prop.x));
  for (const e of out.edges) widest = Math.max(widest, Math.abs(e.a.x), Math.abs(e.b.x));
  const halfWidth = Math.max(MIN_HALF, Math.ceil((widest + SIDE_MARGIN) * 10) / 10);
  const depth = Math.max(MIN_DEPTH, Math.ceil((-(bottomLink - BACK_MARGIN) - 2) * 2) / 2);
  return {
    placed: out.placed,
    edges: out.edges.filter((e) => Math.hypot(e.a.x - e.b.x, e.a.z - e.b.z) > 1e-6),
    loops: out.loops,
    branches: out.branches,
    halfWidth,
    depth,
  };
}

// --- Routing along the flow path -----------------------------------------------------------

const keyOf = (q: Point) => `${Math.round(q.x * 100)},${Math.round(q.z * 100)}`;
const BACKWARD = 3;

// Shortest walk along the edges from the node nearest `from` to the node nearest `to`.
// Walking with the flow costs the length; against it, three times the length.
export function routeOnEdges(edges: readonly Edge[], from: Point, to: Point): Point[] {
  const nodes = new Map<string, Point>();
  const out = new Map<string, { to: string; cost: number }[]>();
  const link = (a: Point, b: Point, cost: number) => {
    const ka = keyOf(a);
    const list = out.get(ka) ?? [];
    list.push({ to: keyOf(b), cost });
    out.set(ka, list);
  };
  for (const e of edges) {
    nodes.set(keyOf(e.a), e.a);
    nodes.set(keyOf(e.b), e.b);
    const len = Math.hypot(e.a.x - e.b.x, e.a.z - e.b.z);
    link(e.a, e.b, len);
    link(e.b, e.a, len * BACKWARD);
  }
  if (nodes.size === 0) return [to];
  const nearest = (q: Point) => {
    let best = '';
    let dist = Infinity;
    for (const [k, n] of nodes) {
      const d = Math.hypot(n.x - q.x, n.z - q.z);
      if (d < dist) {
        dist = d;
        best = k;
      }
    }
    return best;
  };
  const start = nearest(from);
  const goal = nearest(to);
  const dist = new Map<string, number>([[start, 0]]);
  const prev = new Map<string, string>();
  const open = new Set<string>([start]);
  while (open.size > 0) {
    let cur = '';
    let curDist = Infinity;
    for (const k of open) {
      const d = dist.get(k) ?? Infinity;
      if (d < curDist) {
        curDist = d;
        cur = k;
      }
    }
    open.delete(cur);
    if (cur === goal) break;
    for (const step of out.get(cur) ?? []) {
      const d = curDist + step.cost;
      if (d < (dist.get(step.to) ?? Infinity)) {
        dist.set(step.to, d);
        prev.set(step.to, cur);
        open.add(step.to);
      }
    }
  }
  if (!dist.has(goal)) return [to];
  const keys: string[] = [];
  for (let k: string | undefined = goal; k !== undefined; k = prev.get(k)) {
    keys.push(k);
    if (k === start) break;
  }
  keys.reverse();
  const points = keys.map((k) => nodes.get(k) as Point);
  // Drop the start node if we are already standing on it, and end exactly at `to`.
  const near = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.z - b.z) < 0.05;
  if (points.length > 0 && near(points[0], from)) points.shift();
  if (points.length === 0 || !near(points[points.length - 1], to)) {
    points.push(to);
  }
  return points;
}
