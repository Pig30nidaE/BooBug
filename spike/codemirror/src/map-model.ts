// Pure mapping from one Snapshot to what the map should draw.
import type { Snapshot } from './interp/types.ts';

export const MAP_COLUMNS = 3;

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
