import { useCallback, useMemo, useRef, useState } from 'react';
import { type RewindBench, runRewindBench } from './bench.ts';
import { Editor } from './editor.tsx';
import { EXAMPLE_SOURCE } from './example-program.ts';
import { peekNextLine } from './interp/interpreter.ts';
import type { SourceError } from './interp/types.ts';
import { roomLinks } from './map-model.ts';
import type { MapScene } from './map-scene.ts';
import { MapView } from './map-view.tsx';
import { createController, type Session } from './session.ts';

const CTRL = createController();
const BENCH_COUNT = 100;

function initialSession(): Session {
  const result = CTRL.createSession(EXAMPLE_SOURCE);
  if (!result.ok) throw new Error(`Example does not parse: ${result.error.message}`);
  return result.value;
}

function formatMs(ms: number): string {
  return `${ms.toFixed(3)} ms`;
}

export function App() {
  const [session, setSession] = useState(initialSession);
  const [editorText, setEditorText] = useState(EXAMPLE_SOURCE);
  const [sourceError, setSourceError] = useState<SourceError | null>(null);
  const [lastRewindMs, setLastRewindMs] = useState<number | null>(null);
  const [bench, setBench] = useState<RewindBench | null>(null);
  const rewindStart = useRef<number | null>(null);
  const scene = useRef<MapScene | null>(null);

  const current = session.log[session.selected];
  const lastStep = session.log.length - 1;
  const running = current.status === 'running';
  const rooms = useMemo(() => session.program.functions.map((fn) => fn.name), [session.program]);
  const links = useMemo(() => roomLinks(session.program), [session.program]);
  const next = peekNextLine(current, session.program);
  const highlightLine =
    current.status === 'error' && current.error !== null
      ? current.error.line
      : typeof next === 'number'
        ? next
        : null;
  const runtimeError = current.status === 'error' ? current.error : null;
  const shownError = sourceError ?? runtimeError;
  const dirty = editorText !== session.source;

  const onDrawn = useCallback(() => {
    if (rewindStart.current === null) return;
    setLastRewindMs(performance.now() - rewindStart.current);
    rewindStart.current = null;
  }, []);

  const onScene = useCallback((created: MapScene | null) => {
    scene.current = created;
  }, []);

  function applyResult(result: ReturnType<typeof CTRL.reset>): void {
    if (!result.ok) {
      setSourceError(result.error);
      return;
    }
    setSourceError(null);
    setSession(result.value);
  }

  function onRewind(value: number): void {
    rewindStart.current = performance.now();
    setSession((s) => CTRL.select(s, value));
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
    <div className="app">
      <header className="toolbar">
        <strong>BooBug spike</strong>
        <button type="button" onClick={() => setSession(CTRL.advance(session))} disabled={!running}>
          Step
        </button>
        <button
          type="button"
          onClick={() => setSession(CTRL.runToEnd(session))}
          disabled={!running}
        >
          Run to end
        </button>
        <button type="button" onClick={() => applyResult(CTRL.reset(session, editorText))}>
          Reset
        </button>
        <button type="button" onClick={onResume}>
          Resume with edits
        </button>
        <button type="button" onClick={onBench}>
          Run {BENCH_COUNT} rewinds
        </button>
        <span className="status" data-testid="status">
          Step {session.selected} / {lastStep} · {current.status}
          {current.status === 'terminated' ? ` · returned ${current.returnValue}` : ''}
        </span>
      </header>

      <div className="timeline">
        <label htmlFor="timeline">Timeline</label>
        <input
          id="timeline"
          type="range"
          min={0}
          max={lastStep}
          value={session.selected}
          onChange={(e) => onRewind(Number(e.target.value))}
        />
        <span data-testid="rewind">
          Last rewind: {lastRewindMs === null ? '-' : formatMs(lastRewindMs)}
        </span>
      </div>

      {shownError !== null && (
        <div className="error" role="alert" data-testid="error">
          Line {shownError.line}: {shownError.message}
        </div>
      )}
      {session.notice !== null && (
        <div className="notice" data-testid="notice">
          {session.notice}
        </div>
      )}
      {dirty && (
        <div className="dirty" data-testid="dirty">
          Editor has unapplied edits
        </div>
      )}
      {bench !== null && (
        <div className="bench" data-testid="bench">
          {bench.count} rewinds: median {formatMs(bench.medianMs)}, min{' '}
          {formatMs(bench.minMs)}, max {formatMs(bench.maxMs)}, total{' '}
          {formatMs(bench.totalMs)}
        </div>
      )}

      <main className="panes">
        <section className="pane">
          <MapView
            rooms={rooms}
            links={links}
            snapshot={current}
            onDrawn={onDrawn}
            onScene={onScene}
          />
          <ul className="frames" data-testid="frames">
            {current.frames.map((frame, i) => (
              <li key={`${frame.fn}-${i}`}>
                {frame.fn}(
                {Object.entries(frame.vars)
                  .map(([k, v]) => `${k}=${v}`)
                  .join(', ')}
                )
              </li>
            ))}
          </ul>
        </section>
        <section className="pane">
          <Editor
            initialText={EXAMPLE_SOURCE}
            highlightLine={highlightLine}
            onChange={setEditorText}
          />
        </section>
      </main>
    </div>
  );
}
