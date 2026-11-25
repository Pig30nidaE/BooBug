import { lazy, Suspense, useCallback, useMemo, useRef, useState } from 'react';
import manorTour from '../examples/interp/manor-asset-tour.c?raw';
import { type RewindBench, runRewindBench } from './bench.ts';
import { Editor } from './editor.tsx';
import { EXAMPLE_SOURCE } from './example-program.ts';
import { ManorPlay } from './game/manor-play.tsx';
import { Inspector } from './inspector.tsx';
import { peekNextLine, peekNextStmt } from './interp/interpreter.ts';
import type { SourceError } from './interp/types.ts';
import { roomLinks } from './map-model.ts';
import { createController, type Session } from './session.ts';
import { manorPatchCue, manorStepCue, watchedValue } from './state/manor-cue.ts';
import type { ManorCue, ManorMapHandle, ManorWatch } from './state/manor-cue.ts';
import { Timeline } from './timeline.tsx';
import { buildEvents, liveHeapBytes } from './timeline-events.ts';

const MapView = lazy(async () => ({ default: (await import('./game/map-view.tsx')).MapView }));
const CTRL = createController();
const BENCH_COUNT = 100;
const IS_MANOR_TOUR = new URLSearchParams(window.location.search).get('example') === 'manor';
const FILE_NAME = IS_MANOR_TOUR ? 'manor-asset-tour.c' : 'lantern_crypt.c';
const START_SOURCE = IS_MANOR_TOUR ? manorTour : EXAMPLE_SOURCE;
const GALLERY_URL = `${import.meta.env.BASE_URL}manor-assets.html`;
const ZOOM_STEPS = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5];

type Panel = 'code' | 'inspector' | 'timeline';

function initialSession(): Session {
  const result = CTRL.createSession(START_SOURCE);
  if (!result.ok) throw new Error(`Example does not parse: ${result.error.message}`);
  return result.value;
}

export function App() {
  const [session, setSession] = useState(initialSession);
  const [editorText, setEditorText] = useState(START_SOURCE);
  const [sourceError, setSourceError] = useState<SourceError | null>(null);
  const [lastRewindMs, setLastRewindMs] = useState<number | null>(null);
  const [bench, setBench] = useState<RewindBench | null>(null);
  const [zoomIndex, setZoomIndex] = useState(ZOOM_STEPS.indexOf(1));
  const [hover, setHover] = useState<string | null>(null);
  const [cue, setCue] = useState<ManorCue | null>(null);
  const [muted, setMuted] = useState(true);
  const [view, setView] = useState<'manor' | 'map'>('manor');
  const [sourceTarget, setSourceTarget] = useState<{
    fn: string;
    line?: number;
    request: number;
  } | null>(null);
  const manorHandle = useRef<Pick<ManorMapHandle, 'resetView' | 'showSnapshot'> | null>(null);
  const [breakpoint, setBreakpoint] = useState<number | null>(null);
  const [watch, setWatch] = useState<ManorWatch | null>(null);
  const [panels, setPanels] = useState<Record<Panel, boolean>>({
    code: true,
    inspector: false,
    timeline: true,
  });
  const rewindStart = useRef<number | null>(null);
  const scene = useRef<ManorMapHandle | null>(null);

  const current = session.log[session.selected];
  const lastStep = session.log.length - 1;
  const running = current.status === 'running';
  const rooms = useMemo(() => session.program.functions.map((fn) => fn.name), [session.program]);
  const links = useMemo(() => roomLinks(session.program), [session.program]);
  const visited = useMemo(() => {
    const names = new Set<string>();
    for (let i = 0; i <= session.selected; i += 1) {
      for (const frame of session.log[i].frames) names.add(frame.fn);
    }
    return names;
  }, [session.log, session.selected]);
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
  const manorMode = dirty || current.step === 0 ? 'day' : 'night';
  const topFn = current.frames[current.frames.length - 1]?.fn ?? 'main';
  const sourceLine = sourceTarget?.line
    ?? session.program.functions.find(fn => fn.name === sourceTarget?.fn)?.line;
  const atBreakpoint = !dirty && breakpoint !== null && breakpoint === nextLine;
  const watchValue = watchedValue(current, watch);
  const watchInRoom = watch?.fn === topFn && watchValue !== undefined;
  const statement = peekNextStmt(current, session.program);
  const route = statement?.kind === 'if' ? 'choice' : statement?.kind === 'while' ? 'loop' : null;
  const patchState = sourceError !== null ? 'rejected' : dirty ? 'proposed' : null;

  const onDrawn = useCallback(() => {
    if (rewindStart.current === null) return;
    setLastRewindMs(performance.now() - rewindStart.current);
    rewindStart.current = null;
  }, []);

  const onScene = useCallback((created: ManorMapHandle | null) => {
    scene.current = created;
  }, []);

  const onManorReady = useCallback((handle: typeof manorHandle.current) => {
    manorHandle.current = handle;
  }, []);
  const onManorSource = useCallback((fn: string, line?: number) => {
    setSourceTarget(previous => ({ fn, line, request: (previous?.request ?? 0) + 1 }));
    setPanels(previous => ({ ...previous, code: true }));
  }, []);
  const onManorInspect = useCallback((value: string) => {
    setHover(value);
    setPanels(previous => ({ ...previous, inspector: true }));
  }, []);

  function togglePanel(name: Panel): void {
    setPanels((p) => ({ ...p, [name]: !p[name] }));
  }

  function rewindTo(step: number): void {
    setCue(null);
    rewindStart.current = performance.now();
    setSession((s) => CTRL.select(s, step));
  }

  function onReset(): void {
    setCue(null);
    const result = CTRL.reset(session, editorText);
    if (!result.ok) {
      setSourceError(result.error);
      setCue({ kind: 'patch-rejected' });
      return;
    }
    setSourceError(null);
    setSourceTarget(null);
    if (dirty) setBreakpoint(null);
    setSession(result.value);
  }

  function onResume(): void {
    const result = CTRL.resume(session, editorText);
    if (!result.ok) {
      setSourceError(result.error);
      setCue({ kind: 'patch-rejected' });
      return;
    }
    setSourceError(null);
    setSourceTarget(null);
    const { session: accepted, report } = result.value;
    const line = report.firstChangedLine;
    setCue(line === null ? null : manorPatchCue(session.program, accepted.program, line, topFn));
    if (line !== null) setBreakpoint(null);
    setSession(accepted);
  }

  function onEdit(text: string): void {
    setEditorText(text);
    setSourceError(null);
    setCue(null);
  }

  function onStep(): void {
    const next = CTRL.advance(session);
    const selected = next.log[next.selected];
    const stopped = breakpoint !== null && !dirty
      && peekNextLine(selected, session.program) === breakpoint;
    setCue(stopped ? { kind: 'breakpoint' } : manorStepCue(current, selected, session.program, watch));
    setSession(next);
  }

  function onContinue(): void {
    if (breakpoint === null || dirty) return;
    const next = CTRL.runToBreakpoint(session, breakpoint);
    const stopped = peekNextLine(next.log[next.selected], next.program) === breakpoint;
    setCue(stopped ? { kind: 'breakpoint' } : null);
    setSession(next);
  }

  function onRun(): void {
    setCue(null);
    setSession(CTRL.runToEnd(session));
  }

  function onBench(): void {
    const target = view === 'manor' ? manorHandle.current : scene.current;
    if (target === null) return;
    setCue(null);
    const full = CTRL.runToEnd(CTRL.select(session, lastStep));
    setBench(runRewindBench(CTRL, full, (s) => target.showSnapshot(s), BENCH_COUNT));
    setSession(full);
    target.showSnapshot(full.log[full.selected]);
  }

  return (
    <div className="shell" data-view={view}>
      <header className="topbar">
        <div className="group">
          <div className="brand-mark">👻</div>
          <div>
            <div className="group" style={{ gap: 6 }}>
              <span className="pixel brand-name">BooBug</span>
            </div>
            <div className="brand-sub">Haunted Manor</div>
          </div>
          <div className="divider" />
          <div className="file-pill">
            <span>{FILE_NAME}</span>
          </div>
        </div>

        <div className="group">
          <div className="deck">
            <button
              type="button"
              className="btn-run"
              onClick={onRun}
              disabled={!running}
              title="Run to end"
            >
              ▶ <span className="pixel">Run to end</span>
            </button>
            <button
              type="button"
              className="btn-text gold"
              onClick={onStep}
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
          <button type="button" className="rail-btn on" title="Reset manor view"
            onClick={() => view === 'manor' ? manorHandle.current?.resetView() : scene.current?.resetView()}>
            ◈<span className="tip">Reset view</span>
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
                  <span className="pixel stage-title">Haunted manor</span>
                  <span className="chip">
                    {current.status === 'terminated' ? 'exit' : `${topFn}()`} · line{' '}
                    {highlightLine ?? '—'}
                  </span>
                </div>
                <div className="group">
                  <button type="button" className="btn-text" onClick={() => {
                    setView(view === 'manor' ? 'map' : 'manor');
                    setHover(null);
                  }}>{view === 'manor' ? 'Call map' : 'Explore manor'}</button>
                  {view === 'map' && <>
                  <a className="asset-gallery-link" href={GALLERY_URL} target="_blank"
                    rel="noopener">Asset gallery</a>
                  <span className="chip plain">{manorMode === 'day' ? 'Day' : 'Night'}</span>
                  <div className="zoom" aria-label="Map rooms">
                    <button
                      type="button"
                      aria-label="Pan map left"
                      onClick={() => scene.current?.pan(-1)}
                    >‹</button>
                    <button
                      type="button"
                      aria-label="Pan map right"
                      onClick={() => scene.current?.pan(1)}
                    >›</button>
                  </div>
                  <button
                    type="button"
                    className="btn-text"
                    aria-label="Manor sound"
                    aria-pressed={!muted}
                    onClick={() => setMuted((value) => !value)}
                  >
                    Sound {muted ? 'off' : 'on'}
                  </button>
                  </>}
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
                    onClick={() => {
                      if (view === 'map') scene.current?.resetView();
                      else manorHandle.current?.resetView();
                      setZoomIndex(ZOOM_STEPS.indexOf(1));
                    }}
                  >
                    ⌖
                  </button>
                </div>
              </div>

              <div className="stage-canvas manor-stage">
                <div className="manor-map-frame">
                  {view === 'manor' ? (
                    <ManorPlay
                      rooms={rooms}
                      snapshot={current}
                      mode={manorMode}
                      zoom={ZOOM_STEPS[zoomIndex]}
                      onDrawn={onDrawn}
                      onReady={onManorReady}
                      onSource={onManorSource}
                      onInspect={onManorInspect}
                      onFallback={() => setView('map')}
                    />
                  ) : (
                    <Suspense fallback={<p className="manor-loading" role="status">Opening the call map…</p>}>
                      <MapView
                        rooms={rooms}
                        links={links}
                        visited={visited}
                        snapshot={current}
                        cue={cue}
                        mode={manorMode}
                        muted={muted}
                        patchState={patchState}
                        atBreakpoint={atBreakpoint}
                        watching={watchInRoom}
                        route={route}
                        zoom={ZOOM_STEPS[zoomIndex]}
                        onDrawn={onDrawn}
                        onScene={onScene}
                        onHover={setHover}
                      />
                    </Suspense>
                  )}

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

                  {view === 'map' && (
                    <div className="legend">
                      <div>
                        <span className="dot green" />
                        Lit room: the function running now
                      </div>
                      <div>
                        <span className="dot purple" />
                        Planks: allocated memory
                      </div>
                      <div>
                        <span className="dot" />
                        Outline: released memory
                      </div>
                      <div>
                        <span className="dot orange" />
                        Loose pile: a block still allocated at exit
                      </div>
                    </div>
                  )}
                </div>
                {panels.inspector && (
                  <Inspector
                    snapshot={current}
                    nextLine={nextLine}
                    hover={hover}
                    watch={watch}
                    watchValue={watchValue}
                    onWatch={(name) => setWatch(
                      watch?.fn === topFn && watch.name === name ? null : { fn: topFn, name },
                    )}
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
                  <div className="breakpoint-controls">
                    <label>
                      Breakpoint
                      <input type="number" min={1} max={editorText.split('\n').length}
                        placeholder="Line" value={breakpoint ?? ''} disabled={dirty}
                        onChange={(event) => {
                          const line = event.target.valueAsNumber;
                          setBreakpoint(event.target.validity.valid && Number.isInteger(line)
                            ? line
                            : null);
                        }} />
                    </label>
                    <button type="button" onClick={onContinue}
                      disabled={dirty || breakpoint === null || !running}>
                      Continue to breakpoint
                    </button>
                  </div>
                  <div className="editor-wrap">
                    <Editor
                      initialText={editorText}
                      highlightLine={highlightLine}
                      highlightKind={runtimeError !== null ? 'error' : 'next'}
                      sourceLine={sourceLine}
                      sourceRequest={sourceTarget?.request}
                      breakpoint={dirty ? null : breakpoint}
                      onChange={onEdit}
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
