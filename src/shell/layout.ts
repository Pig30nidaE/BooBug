// Which panels are open and how big they are. Pure; layout-store.ts keeps it in localStorage.
import type { DebugView } from '../state/types.ts';

export type PanelName = 'files' | 'code' | 'inspector' | 'timeline' | 'console';

export interface Layout {
  readonly files: boolean;
  readonly code: boolean;
  readonly inspector: boolean;
  readonly timeline: boolean;
  readonly console: boolean;
  // Code panel width and timeline height in px.
  readonly dockWidth: number;
  readonly timelineHeight: number;
}

export const DEFAULT_LAYOUT: Layout = {
  files: true,
  code: true,
  inspector: true,
  timeline: true,
  console: false,
  dockWidth: 470,
  timelineHeight: 176,
};

// Every panel and the map keep at least this much room (requirement 1.3).
export const MIN_PANEL = 120;
const MIN_DOCK = 120;
const MIN_MAP = 120;
const MIN_TIMELINE = 110;
const MIN_UPPER = 180;

export function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), Math.max(min, max));
}

// Both the code panel and the map stay >= 120 px and never overlap (requirements 1.3, 1.5).
export function clampDockWidth(width: number, available: number): number {
  const maxDock = Math.max(MIN_DOCK, available - MIN_MAP);
  return Math.round(clamp(width, MIN_DOCK, maxDock));
}

// Target code panel width when switching Play (map >= 60%) vs Explore (editor >= 60%) (1.4).
export function dockWidthForDebugView(view: DebugView, available: number): number {
  const target = view === 'explore' ? available * 0.62 : available * 0.36;
  return clampDockWidth(target, available);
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
    console: flag('console'),
    dockWidth: size('dockWidth'),
    timelineHeight: size('timelineHeight'),
  };
}

export function togglePanel(layout: Layout, name: PanelName): Layout {
  return { ...layout, [name]: !layout[name] };
}
