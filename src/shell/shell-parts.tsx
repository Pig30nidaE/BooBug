// Parts every screen shares: the top bar, the left rail of panel toggles, and resize handles.
import { type ReactNode, useEffect, useState } from 'react';
import { GhostMark, icons } from './icons.tsx';
import {
  DEFAULT_LAYOUT,
  type Layout,
  type PanelName,
  parseLayout,
  togglePanel,
} from './layout.ts';

const LAYOUT_KEY = 'boobug-layout';

function readLayout(): Layout {
  try {
    const raw = localStorage.getItem(LAYOUT_KEY);
    return raw === null ? DEFAULT_LAYOUT : parseLayout(JSON.parse(raw));
  } catch {
    return DEFAULT_LAYOUT;
  }
}

// Panel layout, remembered across reloads.
export function useLayout() {
  const [layout, setLayout] = useState<Layout>(readLayout);
  useEffect(() => {
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      // Storage full or blocked: the layout just is not remembered.
    }
  }, [layout]);
  return {
    layout,
    toggle: (name: PanelName) => setLayout((l) => togglePanel(l, name)),
    set: (change: Partial<Layout>) => setLayout((l) => ({ ...l, ...change })),
  };
}

export interface RunControls {
  running: boolean;
  canStepBack: boolean;
  // The editor text differs from the source of the run.
  dirty: boolean;
  onRun(): void;
  // Tooltip of the run button ("Run to end", or Continue when breakpoints are set).
  runLabel?: string;
  onStep(): void;
  onStepBack(): void;
  onResume(): void;
}

interface TopBarProps {
  fileName: string | null;
  // null: no run session (nothing to run). Reset stays available when onReset is set.
  run: RunControls | null;
  onReset: (() => void) | null;
}

export function TopBar({ fileName, run, onReset }: TopBarProps) {
  return (
    <header className="topbar">
      <div className="group">
        <div className="brand">
          <div className="brand-mark">
            <GhostMark />
            <span className="brand-ping" />
          </div>
          <div className="brand-text">
            <div className="group" style={{ gap: 6 }}>
              <span className="brand-name">
                BooBug<span className="brand-cursor">_</span>
              </span>
              <span className="badge green">v2.5D</span>
            </div>
            <span className="brand-sub">dungeon.memory.crawler</span>
          </div>
        </div>
        <div className="divider" />
        <div className="file-pill" title={fileName ?? undefined}>
          <span className="level">L1</span>
          <span className="sep">/</span>
          <span className="file-pill-name">{fileName ?? 'no file'}</span>
        </div>
      </div>

      <div className="deck">
        <button
          type="button"
          className="btn-run"
          onClick={run?.onRun}
          disabled={run === null || !run.running}
          title={run?.runLabel ?? 'Run to end'}
        >
          {icons.play}
          <span>{run?.runLabel?.startsWith('Continue') ? 'CONTINUE' : 'RUN'}</span>
        </button>
        <button
          type="button"
          className="btn-step"
          onClick={run?.onStep}
          disabled={run === null || !run.running}
          title="Run one statement"
        >
          {icons.step}
          <span>STEP</span>
        </button>
        <div className="divider short" />
        <button
          type="button"
          className="btn-icon"
          title="Step back (rewind one snapshot)"
          disabled={run === null || !run.canStepBack}
          onClick={run?.onStepBack}
        >
          {icons.back}
        </button>
        <button
          type="button"
          className="btn-icon purple"
          title="Restart"
          disabled={onReset === null}
          onClick={onReset ?? undefined}
        >
          {icons.replay}
        </button>
      </div>

      <div className="group">
        <button
          type="button"
          className={`btn-resume ${run?.dirty ? 'dirty' : ''}`}
          onClick={run?.onResume}
          disabled={run === null}
          title="Keep the history before the edit and continue"
        >
          {icons.edit}
          <span>Resume with edits</span>
        </button>
      </div>
    </header>
  );
}

interface RailProps {
  layout: Layout;
  onToggle(name: PanelName): void;
  // Panels that exist on this screen (the map screen has all of them).
  available: ReadonlySet<PanelName>;
}

const RAIL: { name: PanelName; label: string; icon: ReactNode; tone: string }[] = [
  { name: 'code', label: 'Code panel', icon: icons.code, tone: '' },
  { name: 'inspector', label: 'Inspector', icon: icons.inspect, tone: 'purple' },
  { name: 'timeline', label: 'Timeline', icon: icons.history, tone: 'gold' },
];

export function Rail({ layout, onToggle, available }: RailProps) {
  function button(name: PanelName, label: string, icon: ReactNode, tone: string) {
    const on = layout[name] && available.has(name);
    return (
      <button
        key={name}
        type="button"
        className={`rail-btn ${tone} ${on ? 'on' : ''}`}
        aria-pressed={on}
        disabled={!available.has(name)}
        onClick={() => onToggle(name)}
      >
        {icon}
        <span className="tip">
          {label}
          {available.has(name) ? (on ? ' · hide' : ' · show') : ' · needs a running file'}
        </span>
      </button>
    );
  }
  return (
    <nav className="railbar" aria-label="Panels">
      <div className="rail-group">
        <div className="rail-btn on static" title="Dungeon map">
          {icons.map}
          <span className="tip">Dungeon map</span>
        </div>
        {RAIL.map((r) => button(r.name, r.label, r.icon, r.tone))}
        <div className="rail-sep" />
        {button('files', 'Files', icons.folder, '')}
      </div>
      <div className="rail-status" title="Interpreter ready">
        <span className="ping" />
      </div>
    </nav>
  );
}

interface ResizeHandleProps {
  axis: 'x' | 'y';
  // Called with the pointer movement since the drag started (px).
  onDrag(delta: number): void;
  onStart(): void;
  label: string;
}

// A 4px bar between two panels. Drag to resize; arrow keys move it by 16px.
export function ResizeHandle({ axis, onDrag, onStart, label }: ResizeHandleProps) {
  return (
    // biome-ignore lint/a11y/useSemanticElements: a focusable separator is the ARIA pattern
    <div
      className={`resize ${axis}`}
      role="separator"
      aria-orientation={axis === 'x' ? 'vertical' : 'horizontal'}
      aria-label={label}
      tabIndex={0}
      title={label}
      onPointerDown={(e) => {
        e.preventDefault();
        const start = axis === 'x' ? e.clientX : e.clientY;
        const target = e.currentTarget;
        target.setPointerCapture(e.pointerId);
        target.classList.add('dragging');
        onStart();
        const move = (ev: PointerEvent) => onDrag((axis === 'x' ? ev.clientX : ev.clientY) - start);
        const up = () => {
          target.classList.remove('dragging');
          target.removeEventListener('pointermove', move);
          target.removeEventListener('pointerup', up);
          target.removeEventListener('pointercancel', up);
        };
        target.addEventListener('pointermove', move);
        target.addEventListener('pointerup', up);
        target.addEventListener('pointercancel', up);
      }}
      onKeyDown={(e) => {
        const keys = axis === 'x' ? ['ArrowLeft', 'ArrowRight'] : ['ArrowUp', 'ArrowDown'];
        const i = keys.indexOf(e.key);
        if (i < 0) return;
        e.preventDefault();
        onStart();
        onDrag(i === 0 ? -16 : 16);
      }}
    />
  );
}
