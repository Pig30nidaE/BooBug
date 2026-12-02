// Which parts of a flow room are corridor and which are solid wall. The room floor is cut into
// small square cells; a cell is open when its centre is within CORRIDOR of a flow-path segment.
// Everything else inside the room walls is solid, so an if really splits into two corridors
// and a loop's return lane is a corridor of its own. Pure; room coordinates as in flow-layout.
import type { Edge } from './flow-layout.ts';
import type { Point } from './manor-layout.ts';

export const CELL = 0.125;

export interface FloorGrid {
  readonly cell: number;
  // Centre of cell (0, 0): the front-left corner of the room interior plus half a cell.
  readonly x0: number;
  readonly z0: number;
  readonly cols: number;
  readonly rows: number;
  // 1 = corridor, 0 = solid; row-major, row 0 at the front (z = -2), col 0 at the left.
  readonly open: Uint8Array;
}

function distanceToSegment(q: Point, a: Point, b: Point): number {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  const t = len2 === 0 ? 0 : Math.max(0, Math.min(1, ((q.x - a.x) * dx + (q.z - a.z) * dz) / len2));
  return Math.hypot(q.x - (a.x + dx * t), q.z - (a.z + dz * t));
}

export function buildFloorGrid(
  edges: readonly Edge[],
  halfWidth: number,
  depth: number,
  radius: number,
  cell = CELL,
): FloorGrid {
  const cols = Math.max(1, Math.round((2 * halfWidth) / cell));
  const rows = Math.max(1, Math.round(depth / cell));
  const x0 = -halfWidth + cell / 2;
  const z0 = -2 - cell / 2;
  const open = new Uint8Array(cols * rows);
  // Each segment only touches the cells inside its own bounding box (grown by the radius),
  // so the cost follows the corridor area, not room area x segment count.
  for (const e of edges) {
    const c0 = Math.max(0, Math.floor((Math.min(e.a.x, e.b.x) - radius - x0) / cell));
    const c1 = Math.min(cols - 1, Math.ceil((Math.max(e.a.x, e.b.x) + radius - x0) / cell));
    const r0 = Math.max(0, Math.floor((z0 - Math.max(e.a.z, e.b.z) - radius) / cell));
    const r1 = Math.min(rows - 1, Math.ceil((z0 - Math.min(e.a.z, e.b.z) + radius) / cell));
    for (let r = r0; r <= r1; r++) {
      const z = z0 - r * cell;
      for (let c = c0; c <= c1; c++) {
        const i = r * cols + c;
        if (open[i] === 1) continue;
        if (distanceToSegment({ x: x0 + c * cell, z }, e.a, e.b) <= radius) open[i] = 1;
      }
    }
  }
  return { cell, x0, z0, cols, rows, open };
}

// Whether the room point (x, z) is on a corridor. Points outside the grid count as open, so the
// doorway in front of the room and anything beyond the grid stay walkable.
export function isOpenAt(grid: FloorGrid, x: number, z: number): boolean {
  const c = Math.floor((x - grid.x0) / grid.cell + 0.5);
  const r = Math.floor((grid.z0 - z) / grid.cell + 0.5);
  if (c < 0 || r < 0 || c >= grid.cols || r >= grid.rows) return true;
  return grid.open[r * grid.cols + c] === 1;
}

// Solid cells merged into runs along each row, so the walls can be drawn as a few long blocks.
export function solidRuns(grid: FloorGrid): { x: number; z: number; width: number }[] {
  const runs: { x: number; z: number; width: number }[] = [];
  for (let r = 0; r < grid.rows; r++) {
    let start = -1;
    for (let c = 0; c <= grid.cols; c++) {
      const solid = c < grid.cols && grid.open[r * grid.cols + c] === 0;
      if (solid && start < 0) start = c;
      if (!solid && start >= 0) {
        const n = c - start;
        runs.push({ x: grid.x0 + (start + (n - 1) / 2) * grid.cell, z: grid.z0 - r * grid.cell, width: n * grid.cell });
        start = -1;
      }
    }
  }
  return runs;
}

// Solid cells that touch a corridor cell (4-neighbour): the curb along the corridor edges.
export function curbCells(grid: FloorGrid): { x: number; z: number }[] {
  const out: { x: number; z: number }[] = [];
  const at = (r: number, c: number) =>
    r >= 0 && c >= 0 && r < grid.rows && c < grid.cols && grid.open[r * grid.cols + c] === 1;
  for (let r = 0; r < grid.rows; r++) {
    for (let c = 0; c < grid.cols; c++) {
      if (grid.open[r * grid.cols + c] === 1) continue;
      if (at(r - 1, c) || at(r + 1, c) || at(r, c - 1) || at(r, c + 1)) {
        out.push({ x: grid.x0 + c * grid.cell, z: grid.z0 - r * grid.cell });
      }
    }
  }
  return out;
}
