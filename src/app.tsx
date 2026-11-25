import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import type { RewindBench } from './state/bench.ts';
import { Editor } from './panels/editor/editor.tsx';
import { Notebook } from './panels/notebook/notebook.tsx';
import { peekNextLine } from './interp/interpreter.ts';
import { roomLinks } from './game/map-model.ts';
import type { MapScene } from './game/map-scene.ts';
import { MapView } from './game/map-view.tsx';
import type { Session } from './state/session.ts';
import { actions, openFile } from './state/session-actions.ts';
import { store } from './state/store.ts';
import type { WorkspaceFile, WorkspaceState } from './state/types.ts';
import { Timeline } from './panels/timeline/timeline.tsx';
import { buildEvents, liveHeapBytes } from './state/timeline-events.ts';

const BENCH_COUNT = 100;
const ZOOM_STEPS = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5];

type Panel = 'code' | 'inspector' | 'timeline';

export function App() {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const file = openFile(state);
  if (state.session === null || file === null) {
    return <p className="toast error">No file is open.</p>;
  }
  return <Workbench state={state} session={state.session} file={file} />;
}

interface WorkbenchProps {
  state: WorkspaceState;
  session: Session;
  file: WorkspaceFile;
}

function Workbench({ state, session, file }: WorkbenchProps) {
  const editorText = file.text;
  const sourceError = state.sourceError;
  const [lastRewindMs, setLastRewindMs] = useState<number | null>(null);
  const [bench, setBench] = useState<RewindBench | null>(null);
  const [zoomIndex, setZoomIndex] = useState(ZOOM_STEPS.indexOf(1));
  const [hover, setHover] = useState<string | null>(null);
  const [panels, setPanels] = useState<Record<Panel, boolean>>({
    code: true,
    inspector: true,
    timeline: true,
  });
  const rewindStart = useRef<number | null>(null);
  const scene = useRef<MapScene | null>(null);

  const current = session.log[session.selected];
  const running = current.status === 'running';
  const rooms = useMemo(() => session.program.functions.map((fn) => fn.name), [session.program]);
  const links = useMemo(() => roomLinks(session.program), [session.program]);
  const events = useMemo(
    () => buildEvents(session.log, session.program),
    [session.log, session.program],
  );
  const next = peekNextLine(current, session.program);
  const nextLine = typeof next === 'number' ? next : null;
  const runtimeError = current.status === 'error' ? current.error : null;
  const shownError = sourceError ?? runtimeError;
  const highlightLine = runtimeError !== null ? runtimeError.line : nextLine;
  const dirty = editorText !== session.source;
  const topFn = current.frames[current.frames.length - 1]?.fn ?? 'main';

  const onDrawn = useCallback(() => {
    if (rewindStart.current === null) return;
    setLastRewindMs(performance.now() - rewindStart.current);
    rewindStart.current = null;
  }, []);

  const onScene = useCallback((created: MapScene | null) => {
    scene.current = created;
  }, []);

  function togglePanel(name: Panel): void {
    setPanels((p) => ({ ...p, [name]: !p[name] }));
  }

  function rewindTo(step: number): void {
    rewindStart.current = performance.now();
    actions.select(step);
  }

  function onReset(): void {
    actions.reset();
  }

  function onResume(): void {
    actions.resumeWithEdits();
  }

  function onBench(): void {
    const target = scene.current;
    if (target === null) return;
    setBench(actions.benchmarkRewinds((s) => target.showSnapshot(s), BENCH_COUNT));
    const after = store.getState().session;
    if (after !== null) target.showSnapshot(after.log[after.selected]);
  }

  return (
    <div className="shell">
      <header className="topbar">
        <div className="group">
          <div className="brand-mark">👻</div>
          <div>
            <div className="group" style={{ gap: 6 }}>
              <span className="pixel brand-name">BooBug</span>
              <span className="badge purple">v2.5D</span>
            </div>
            <div className="brand-sub">Dungeon Memory Crawler</div>
          </div>
          <div className="divider" />
          <div className="file-pill">
            <span className="level">Level 1:</span>
            <span>{file.name}</span>
          </div>
        </div>

        <div className="group">
          <div className="deck">
            <button
              type="button"
              className="btn-run"
              onClick={actions.runToEnd}
              disabled={!running}
              title="Run to end"
            >
              ▶ <span className="pixel">Run to end</span>
            </button>
            <button
              type="button"
              className="btn-text gold"
              onClick={actions.stepOver}
              disabled={!running}
              title="Run one statement"
            >
              ⏵ Step
            </button>
            <div className="divider" />
            <button
              type="button"
              className="btn-icon"
              title="Step back (rewind one snapshot)"
              disabled={session.selected === 0}
              onClick={() => rewindTo(session.selected - 1)}
            >
              ⏮
            </button>
            <button type="button" className="btn-text purple" onClick={onReset} title="Restart">
              ↺ Reset
            </button>
          </div>
        </div>

        <div className="group">
          <button
            type="button"
            className={`btn-resume ${dirty ? 'dirty' : ''}`}
            onClick={onResume}
            title="Keep the history before the edit and continue"
          >
            ✎ Resume with edits
          </button>
        </div>
      </header>

      <div className="body">
        <nav className="railbar">
          <button type="button" className="rail-btn on" title="Dungeon map">
            ◈<span className="tip">Dungeon map</span>
          </button>
          <button
            type="button"
            className={`rail-btn ${panels.code ? 'on' : ''}`}
            onClick={() => togglePanel('code')}
          >
            {'</>'}
            <span className="tip">Code panel</span>
          </button>
          <button
            type="button"
            className={`rail-btn purple ${panels.inspector ? 'on' : ''}`}
            onClick={() => togglePanel('inspector')}
          >
            ⌕<span className="tip">Inspector</span>
          </button>
          <button
            type="button"
            className={`rail-btn gold ${panels.timeline ? 'on' : ''}`}
            onClick={() => togglePanel('timeline')}
          >
            ⏱<span className="tip">Timeline</span>
          </button>
        </nav>

        <div className="workbench">
          <div className="upper">
            <main className="stage">
              <div className="stage-head">
                <div className="group">
                  <span className="pixel stage-title">Dungeon stage: 2.5D crypt</span>
                  <span className="chip">
                    {current.status === 'terminated' ? 'exit' : `${topFn}()`} · line{' '}
                    {highlightLine ?? '—'}
                  </span>
                </div>
                <div className="group">
                  <span className="chip plain">ISOMETRIC · 2:1</span>
                  <div className="zoom">
                    <button
                      type="button"
                      title="Zoom out"
                      onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
                    >
                      −
                    </button>
                    <span>{Math.round(ZOOM_STEPS[zoomIndex] * 100)}%</span>
                    <button
                      type="button"
                      title="Zoom in"
                      onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
                    >
                      +
                    </button>
                  </div>
                  <button
                    type="button"
                    className="btn-icon"
                    title="Reset view"
                    onClick={() => setZoomIndex(ZOOM_STEPS.indexOf(1))}
                  >
                    ⌖
                  </button>
                </div>
              </div>

              <div className="stage-canvas">
                <div className="glow purple" />
                <div className="glow green" />
                <MapView
                  rooms={rooms}
                  links={links}
                  snapshot={current}
                  zoom={ZOOM_STEPS[zoomIndex]}
                  onDrawn={onDrawn}
                  onScene={onScene}
                  onHover={setHover}
                />

                <div className="toasts">
                  {shownError !== null && (
                    <div className="toast error" role="alert" data-testid="error">
                      Line {shownError.line}: {shownError.message}
                    </div>
                  )}
                  {session.notice !== null && (
                    <div className="toast notice" data-testid="notice">
                      {session.notice}
                    </div>
                  )}
                  {dirty && (
                    <div className="toast dirty" data-testid="dirty">
                      Editor has unapplied edits
                    </div>
                  )}
                </div>

                <div className="legend">
                  <div>
                    <span className="dot green" />
                    Green room: the function running now
                  </div>
                  <div>
                    <span className="dot purple" />
                    Grave: a live malloc block
                  </div>
                  <div>
                    <span className="dot orange" />
                    Ghost: a block never freed at exit
                  </div>
                </div>

                {panels.inspector && (
                  <Notebook
                    snapshot={current}
                    nextLine={nextLine}
                    hover={hover}
                    onClose={() => togglePanel('inspector')}
                  />
                )}
              </div>
            </main>

            {panels.code && (
              <>
                <div className="splitter" />
                <aside className="dock">
                  <div className="dock-head">
                    <span className="tab">{file.name}</span>
                    <div className="group">
                      <span className="badge green">C subset</span>
                      {shownError !== null && <span className="badge orange">⚠ 1</span>}
                      <button
                        type="button"
                        className="btn-icon"
                        title="Close code panel"
                        onClick={() => togglePanel('code')}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                  <div className="editor-wrap">
                    <Editor
                      initialText={file.text}
                      highlightLine={highlightLine}
                      highlightKind={runtimeError !== null ? 'error' : 'next'}
                      onChange={actions.editOpenFile}
                      onSave={actions.saveOpenFile}
                    />
                  </div>
                  <div className="regs">
                    <span>
                      <b>PC:</b>{' '}
                      <span style={{ color: 'var(--green)' }}>line {highlightLine ?? '—'}</span>
                    </span>
                    <span>
                      <b>FN:</b> {topFn}() · <b>DEPTH:</b> {current.frames.length} ·{' '}
                      <b>HEAP:</b>{' '}
                      <span style={{ color: 'var(--purple)' }}>{liveHeapBytes(current)} B</span>
                    </span>
                  </div>
                </aside>
              </>
            )}
          </div>

          {panels.timeline && (
            <>
              <div className="hsplit" />
              <Timeline
                events={events}
                log={session.log}
                selected={session.selected}
                pcLine={highlightLine}
                lastRewindMs={lastRewindMs}
                bench={bench}
                onSelect={rewindTo}
                onBench={onBench}
              />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
