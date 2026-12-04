// Parts every screen shares: the top bar, the left rail of panel toggles, and resize handles.
import { type ReactNode, useEffect, useState } from 'react';
import { KEY } from '../state/keys.ts';
import { FLOW_SPEEDS } from '../state/flow.ts';
import type { DebugView, FlowSpeed, WorkspaceMode } from '../state/types.ts';
import { GhostMark, icons } from './icons.tsx';
import {
  DEFAULT_LAYOUT,
  type Layout,
  type PanelName,
  parseLayout,
  togglePanel,
} from './layout.ts';
import { railTip } from './rail-tip.ts';

const LAYOUT_KEY = 'boobug-layout';

function compactDemo(): boolean {
  return import.meta.env.MODE === 'demo' && window.innerWidth <= 700;
}

const COMPACT_LAYOUT: Layout = {
  ...DEFAULT_LAYOUT, files: false, code: false, inspector: false, timeline: false,
};

function readLayout(): Layout {
  if (import.meta.env.MODE === 'demo') return compactDemo() ? COMPACT_LAYOUT : DEFAULT_LAYOUT;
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
    if (import.meta.env.MODE === 'demo') return;
    try {
      localStorage.setItem(LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      // Storage full or blocked: the layout just is not remembered.
    }
  }, [layout]);
  return {
    layout,
    toggle: (name: PanelName) => setLayout((l) =>
      compactDemo() && !l[name]
        ? { ...COMPACT_LAYOUT, [name]: true, dockWidth: l.dockWidth, timelineHeight: l.timelineHeight }
        : togglePanel(l, name)),
    set: (change: Partial<Layout>) => setLayout((l) => ({ ...l, ...change })),
  };
}

export interface RunControls {
  running: boolean;
  sceneTransport: boolean;
  canStepBack: boolean;
  // The editor text differs from the source of the run.
  dirty: boolean;
  debugView: DebugView;
  onRun(): void;
  onRunToEnd(): void;
  // Tooltip of the run button ("Run to end", or Continue when breakpoints are set).
  runLabel?: string;
  onStep(): void;
  onStepIn(): void;
  onStepOut(): void;
  onStepBack(): void;
  onResume(): void;
  onToggleView(): void;
  onStop(): void;
}

// START (flow mode) in edit mode, and the speed and STOP while a flow plays.
export interface FlowControls {
  // START is offered (a .c file and the clang + lldb-dap bridge); the hint says why not.
  canStart: boolean;
  startHint: string;
  onStart(): void;
  speed: FlowSpeed;
  onSpeed(speed: FlowSpeed): void;
  // 'Playing', 'Finished', 'Stopped on error' or 'Updating flow…'.
  status: string;
  onStop(): void;
}

const SPEED_LABEL: Record<FlowSpeed, string> = { slow: 'Slow', normal: 'Normal', fast: 'Fast' };

interface TopBarProps {
  mode: WorkspaceMode;
  flow?: FlowControls | null;
  fileName: string | null;
  canDebug: boolean;
  onStartDebug: (() => void) | null;
  onOpenHelp?: () => void;
  // null in edit mode.
  run: RunControls | null;
  onReset: (() => void) | null;
  // Command-line arguments for the next run (argv[1..]); null hides the field.
  args?: { value: string; enabled: boolean; onChange: (value: string) => void } | null;
}

export function TopBar({
  mode, flow = null, fileName, canDebug, onStartDebug, onOpenHelp, run, onReset, args = null,
}: TopBarProps) {
  const modeLabel = mode === 'edit' ? 'EDIT · DAY' : mode === 'flow' ? 'FLOW'
    : run?.debugView === 'explore' ? 'DEBUG · EXPLORE' : 'DEBUG · PLAY';
  const modeTone = mode === 'edit' ? 'edit' : mode === 'flow' ? 'flow'
    : run?.debugView === 'explore' ? 'explore' : 'play';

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
        <span className={`mode-pill ${modeTone}`}>{modeLabel}</span>
        <div className="file-pill" title={fileName ?? undefined}>
          <span className="file-pill-name">{fileName ?? 'no file'}</span>
        </div>
      </div>

      {mode === 'edit' ? (
        <div className="deck">
          {args !== null && (
            <label className="args-field" title={args.enabled
              ? 'Arguments passed to main(argc, argv) on Start Debug. Quote an argument with spaces.'
              : 'Arguments need the clang + lldb-dap bridge (pnpm start with clang and lldb-dap installed)'}>
              <span>argv</span>
              <input
                type="text"
                value={args.value}
                disabled={!args.enabled}
                placeholder={args.enabled ? 'e.g. status --verbose' : 'needs clang + lldb-dap'}
                aria-label="Program arguments (argv)"
                spellCheck={false}
                onChange={(e) => args.onChange(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && canDebug && onStartDebug !== null) onStartDebug();
                }}
              />
            </label>
          )}
          {flow !== null && (
            <button
              type="button"
              className="btn-run btn-flow"
              onClick={flow.onStart}
              disabled={!flow.canStart}
              title={flow.startHint}
            >
              {icons.play}
              <span>START</span>
            </button>
          )}
          <button
            type="button"
            className="btn-run"
            onClick={onStartDebug ?? undefined}
            disabled={!canDebug || onStartDebug === null}
            title={canDebug ? import.meta.env.MODE === 'demo' ? 'Play the sample trace in Debug mode' : 'Build and enter Debug mode (night)' : 'Open a .c file to debug'}
          >
            {icons.play}
            <span>START DEBUG</span>
          </button>
        </div>
      ) : mode === 'flow' ? (
        <div className="deck">
          <span className="flow-status" role="status" aria-live="polite">{flow?.status ?? 'Playing'}</span>
          <div className="flow-speed" role="group" aria-label="Flow speed">
            {FLOW_SPEEDS.map((speed) => (
              <button
                key={speed}
                type="button"
                className={`btn-mode ${flow?.speed === speed ? 'on' : ''}`}
                aria-pressed={flow?.speed === speed}
                disabled={flow === null}
                onClick={() => flow?.onSpeed(speed)}
              >
                <span>{SPEED_LABEL[speed]}</span>
              </button>
            ))}
          </div>
          <button
            type="button"
            className="btn-stop"
            onClick={flow?.onStop}
            disabled={flow === null}
            title="Stop here and edit the code (START goes on from this step)"
          >
            {icons.stop}
            <span>STOP</span>
          </button>
        </div>
      ) : (
        <div className="deck">
          {!run?.sceneTransport && <>
          <button
            type="button"
            className="btn-run"
            onClick={run?.onRun}
            disabled={run === null || !run.running}
            title={`${run?.runLabel ?? 'Continue / Run to end'} (F5)`}
          >
            {icons.play}
            <span>{run?.runLabel?.startsWith('Continue') ? 'CONTINUE' : 'RUN'}</span>
          </button>
          <button
            type="button"
            className="btn-step"
            onClick={run?.onStep}
            disabled={run === null || !run.running}
            title="Step over (F10)"
          >
            {icons.step}
            <span>STEP OVER</span>
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={run?.onStepIn}
            disabled={run === null || !run.running}
            title="Step in (F11)"
            aria-label="Step in"
          >
            {icons.stepIn}
          </button>
          <button
            type="button"
            className="btn-icon"
            onClick={run?.onStepOut}
            disabled={run === null || !run.running}
            title="Step out (Shift+F11)"
            aria-label="Step out"
          >
            {icons.stepOut}
          </button>
          {run?.runLabel?.startsWith('Continue') && (
            <button
              type="button"
              className="btn-mode"
              onClick={run.onRunToEnd}
              disabled={!run.running}
              title="Run to end (ignore breakpoints)"
            >
              <span>END</span>
            </button>
          )}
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
          </>}
          <button
            type="button"
            className="btn-icon purple"
            title="Restart debug session"
            disabled={onReset === null}
            onClick={onReset ?? undefined}
          >
            {icons.replay}
          </button>
          <div className="divider short" />
          <button
            type="button"
            className={`btn-mode ${run?.debugView === 'explore' ? 'on' : ''}`}
            onClick={run?.onToggleView}
            disabled={run === null}
            title="Switch between Play (map focus) and Explore (editor focus) (F2)"
          >
            <span>{run?.debugView === 'explore' ? 'PLAY' : 'EXPLORE'}</span>
          </button>
          <button
            type="button"
            className="btn-stop"
            onClick={run?.onStop}
            disabled={run === null}
            title="Stop debugging and return to Edit mode (day)"
          >
            {icons.stop}
            <span>STOP</span>
          </button>
        </div>
      )}

      <div className="group">
        {mode === 'debug' && (
          <button
            type="button"
            className={`btn-resume ${run?.dirty ? 'dirty' : ''}`}
            onClick={run?.onResume}
            disabled={run === null || !run.dirty}
            title="Keep the history before the edit and continue"
          >
            {icons.edit}
            <span>Resume with edits</span>
          </button>
        )}
        {onOpenHelp !== undefined && (
          <button
            type="button"
            className="btn-icon"
            title="Help & shortcuts (F1)"
            aria-label="Help"
            onClick={onOpenHelp}
          >
            {icons.help}
          </button>
        )}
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

interface RailItem {
  name: PanelName;
  label: string;
  icon: ReactNode;
  tone: string;
  // Keyboard shortcut shown in the tip and as aria-keyshortcuts.
  shortcut?: string;
}

const RAIL: RailItem[] = [
  { name: 'code', label: 'Code panel', icon: icons.code, tone: '' },
  { name: 'inspector', label: 'Inspector', icon: icons.inspect, tone: 'purple', shortcut: 'I' },
  { name: 'console', label: 'Console', icon: icons.console, tone: '' },
  { name: 'timeline', label: 'Timeline', icon: icons.history, tone: 'gold' },
];

export function Rail({ layout, onToggle, available }: RailProps) {
  function button({ name, label, icon, tone, shortcut }: RailItem) {
    const on = layout[name] && available.has(name);
    return (
      <button
        key={name}
        type="button"
        className={`rail-btn ${tone} ${on ? 'on' : ''}`}
        aria-pressed={on}
        aria-keyshortcuts={shortcut}
        data-panel={name}
        disabled={!available.has(name)}
        onClick={() => onToggle(name)}
      >
        {icon}
        <span className="tip">{railTip(label, shortcut, available.has(name), on)}</span>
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
        {RAIL.map(button)}
        <div className="rail-sep" />
        {button({ name: 'files', label: 'Files', icon: icons.folder, tone: '' })}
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
    // A focusable div with role="separator" is the ARIA pattern for a resize handle;
    // <hr> cannot take focus.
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
        const keys: readonly string[] =
          axis === 'x' ? [KEY.ArrowLeft, KEY.ArrowRight] : [KEY.ArrowUp, KEY.ArrowDown];
        const i = keys.indexOf(e.key);
        if (i < 0) return;
        e.preventDefault();
        onStart();
        onDrag(i === 0 ? -16 : 16);
      }}
    />
  );
}
