// Pure mapping from one Snapshot to what the map should draw.
import type { CallExpr, Expr, Program, Snapshot, Stmt } from '../interp/types.ts';

export const MAP_COLUMNS = 2;

export interface MapRoom {
  name: string;
  col: number;
  row: number;
  active: boolean;
}

export interface MapItem {
  blockId: number;
  room: string;
  slot: number;
  leak: boolean;
  tooltip: string;
}

export interface MapModel {
  rooms: MapRoom[];
  resident: { room: string } | null;
  items: MapItem[];
}

function userCalls(stmts: Stmt[], out: string[]): string[] {
  for (const stmt of stmts) {
    const rhs: (Expr | CallExpr)[] = [];
    if (stmt.kind === 'call') rhs.push(stmt.call);
    if (stmt.kind === 'decl') rhs.push(stmt.init);
    if (stmt.kind === 'assign' || stmt.kind === 'return') rhs.push(stmt.value);
    for (const value of rhs) {
      if (value.kind === 'call' && value.callee !== 'malloc' && value.callee !== 'free') {
        out.push(value.callee);
      }
    }
    if (stmt.kind === 'if') {
      userCalls(stmt.thenBlock, out);
      userCalls(stmt.elseBlock, out);
    }
    if (stmt.kind === 'while') userCalls(stmt.body, out);
  }
  return out;
}

// Caller-callee pairs between rooms, for drawing corridors. Static layout, not state.
export function roomLinks(program: Program): [string, string][] {
  const seen = new Set<string>();
  const links: [string, string][] = [];
  for (const fn of program.functions) {
    for (const callee of userCalls(fn.body, [])) {
      const key = [fn.name, callee].sort().join('\u0000');
      if (callee === fn.name || seen.has(key)) continue;
      seen.add(key);
      links.push([fn.name, callee]);
    }
  }
  return links;
}

export function buildMapModel(s: Snapshot, roomNames: readonly string[]): MapModel {
  const ended = s.status === 'terminated';
  const current = ended ? null : (s.frames[s.frames.length - 1]?.fn ?? null);
  const rooms = roomNames.map((name, i) => ({
    name,
    col: i % MAP_COLUMNS,
    row: Math.floor(i / MAP_COLUMNS),
    active: name === current,
  }));
  const slots = new Map<string, number>();
  const items: MapItem[] = [];
  for (const block of s.heap) {
    if (block.freed) continue;
    const slot = slots.get(block.allocFn) ?? 0;
    slots.set(block.allocFn, slot + 1);
    items.push({
      blockId: block.id,
      room: block.allocFn,
      slot,
      leak: ended,
      tooltip: `block #${block.id} · ${block.size} bytes · line ${block.allocLine}`,
    });
  }
  return { rooms, resident: current === null ? null : { room: current }, items };
}
