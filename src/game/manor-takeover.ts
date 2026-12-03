import { contains, walkable, workbenchStand } from './manor-layout.ts';
import type { Layout, Point } from './manor-layout.ts';

const SAFE_OFFSETS = [
  [1.5, 0], [-1.5, 0], [0, 1.5], [0, -1.5],
  [1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-1.5, -1.5],
] as const;

// Preserve the viewed position unless a trap or obstacle needs a nearby safe landing.
export function takeoverPoint(
  layout: Layout,
  open: ReadonlySet<string>,
  guide: Point,
  pit: Point | null,
): Point | null {
  const room = layout.rooms.find(item => contains(item.bounds, guide.x, guide.z));
  const safe = (point: Point): boolean =>
    walkable(layout, open, point.x, point.z) &&
    (!room || contains(room.bounds, point.x, point.z)) &&
    (!pit || Math.abs(point.x - pit.x) > 1.1 || Math.abs(point.z - pit.z) > 1.1);
  if (safe(guide)) return { x: guide.x, z: guide.z };
  for (const [x, z] of SAFE_OFFSETS) {
    const point = { x: guide.x + x, z: guide.z + z };
    if (safe(point)) return point;
  }
  if (room) {
    const stand = workbenchStand(room);
    if (safe(stand)) return stand;
  }
  return null;
}

export function isObjectClick(distance: number): boolean {
  return distance <= 5;
}
