// Which panels are open and how big they are. Pure; layout-store.ts keeps it in localStorage.

export type PanelName = 'files' | 'code' | 'inspector' | 'timeline';

export interface Layout {
  readonly files: boolean;
  readonly code: boolean;
  readonly inspector: boolean;
  readonly timeline: boolean;
  // Code panel width and timeline height in px.
  readonly dockWidth: number;
  readonly timelineHeight: number;
}

export const DEFAULT_LAYOUT: Layout = {
  files: true,
  code: true,
  inspector: true,
  timeline: true,
  dockWidth: 470,
  timelineHeight: 176,
};

// Every panel and the map keep at least this much room (requirement 1.3).
export const MIN_PANEL = 120;
const MIN_DOCK = 280;
const MIN_MAP = 240;
const MIN_TIMELINE = 110;
const MIN_UPPER = 200;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

// The code panel never squeezes the map below MIN_MAP.
export function clampDockWidth(width: number, available: number): number {
  return Math.round(clamp(width, MIN_DOCK, available - MIN_MAP));
}

export function clampTimelineHeight(height: number, available: number): number {
  return Math.round(clamp(height, MIN_TIMELINE, available - MIN_UPPER));
}

// Reads a stored layout; anything missing or invalid falls back to the default.
export function parseLayout(value: unknown): Layout {
  if (typeof value !== 'object' || value === null) return DEFAULT_LAYOUT;
  const r = value as Record<string, unknown>;
  const flag = (key: PanelName) =>
    typeof r[key] === 'boolean' ? (r[key] as boolean) : DEFAULT_LAYOUT[key];
  const size = (key: 'dockWidth' | 'timelineHeight') =>
    typeof r[key] === 'number' && Number.isFinite(r[key]) && (r[key] as number) > 0
      ? (r[key] as number)
      : DEFAULT_LAYOUT[key];
  return {
    files: flag('files'),
    code: flag('code'),
    inspector: flag('inspector'),
    timeline: flag('timeline'),
    dockWidth: size('dockWidth'),
    timelineHeight: size('timelineHeight'),
  };
}

export function togglePanel(layout: Layout, name: PanelName): Layout {
  return { ...layout, [name]: !layout[name] };
}
