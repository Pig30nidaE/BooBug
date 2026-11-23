import { useCallback, useMemo, useRef, useState } from 'react';
import { type RewindBench, runRewindBench } from './bench.ts';
import { Editor } from './editor.tsx';
import { EXAMPLE_SOURCE } from './example-program.ts';
import { Inspector } from './inspector.tsx';
import { peekNextLine } from './interp/interpreter.ts';
import type { SourceError } from './interp/types.ts';
import { roomLinks } from './map-model.ts';
import type { MapScene } from './map-scene.ts';
import { MapView } from './map-view.tsx';
import { createController, type Session } from './session.ts';
import { Timeline } from './timeline.tsx';
import { buildEvents, liveHeapBytes } from './timeline-events.ts';

const CTRL = createController();
const BENCH_COUNT = 100;
const FILE_NAME = 'lantern_crypt.c';
const ZOOM_STEPS = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5];

type Panel = 'code' | 'inspector' | 'timeline';

function initialSession(): Session {
  const result = CTRL.createSession(EXAMPLE_SOURCE);
  if (!result.ok) throw new Error(`Example does not parse: ${result.error.message}`);
  return result.value;
}

export function App() {
  const [session, setSession] = useState(initialSession);
  const [editorText, setEditorText] = useState(EXAMPLE_SOURCE);
  const [sourceError, setSourceError] = useState<SourceError | null>(null);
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
  const lastStep = session.log.length - 1;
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
    setSession((s) => CTRL.select(s, step));
  }

  function onReset(): void {
    const result = CTRL.reset(session, editorText);
    if (!result.ok) {
      setSourceError(result.error);
      return;
    }
    setSourceError(null);
    setSession(result.value);
  }

  function onResume(): void {
    const result = CTRL.resume(session, editorText);
    if (!result.ok) {
      setSourceError(result.error);
      return;
    }
    setSourceError(null);
    setSession(result.value.session);
  }

  function onBench(): void {
    const target = scene.current;
    if (target === null) return;
    const full = CTRL.runToEnd(CTRL.select(session, lastStep));
    setBench(runRewindBench(CTRL, full, (s) => target.showSnapshot(s), BENCH_COUNT));
    setSession(full);
    target.showSnapshot(full.log[full.selected]);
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
            <span>{FILE_NAME}</span>
          </div>
        </div>

        <div className="group">
          <div className="deck">
            <button
              type="button"
              className="btn-run"
              onClick={() => setSession(CTRL.runToEnd(session))}
              disabled={!running}
              title="Run to end"
            >
              ▶ <span className="pixel">Run to end</span>
            </button>
            <button
              type="button"
              className="btn-text gold"
              onClick={() => setSession(CTRL.advance(session))}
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
                  <Inspector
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
                    <span className="tab">{FILE_NAME}</span>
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
                      initialText={EXAMPLE_SOURCE}
                      highlightLine={highlightLine}
                      highlightKind={runtimeError !== null ? 'error' : 'next'}
                      onChange={setEditorText}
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
