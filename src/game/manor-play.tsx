import { useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import type { Snapshot } from '../interp/types.ts';
import type { ManorMapHandle } from '../state/manor-cue.ts';
import { frameValues, valueLabel } from '../state/manor-execution.ts';
import type { ExecutionBeat } from '../state/manor-execution.ts';
import { manorHazard } from '../state/manor-hazard.ts';
import type { RoomPurpose } from '../state/manor-rooms.ts';
import { ManorMinimap } from './manor-minimap.tsx';
import type { Layout } from './manor-layout.ts';
import { BAY, manorLayout } from './manor-layout.ts';
import { ManorWorld } from './manor-world.ts';
import type { ManorHud } from './manor-world.ts';
import './manor-play.css';

export interface ManorPlayHandle extends Pick<ManorMapHandle, 'resetView' | 'showSnapshot'> {
  isPresenting(): boolean;
}

interface Props {
  rooms: readonly string[];
  purposes: ReadonlyMap<string, RoomPurpose>;
  snapshot: Snapshot;
  execution: ExecutionBeat | null;
  sourcePreview?: string;
  progress: {
    atBreakpoint: boolean;
    reviewing: boolean;
    advancedBy: number;
    total: number | null;
    nextLine: number | null;
    onStep: () => void;
    onBack: () => void;
  } | null;
  canAnimate: boolean;
  animating: boolean;
  onToggleAnimation: () => void;
  zoom: number;
  mode: 'day' | 'night';
  muted: boolean;
  // Room containing the editor cursor (edit or debug-explore mode); explorer walks there
  // without stealing focus from the editor.
  cursorRoom?: string | null;
  // Automatically follows execution while in debug play view.
  followExecution?: boolean;
  onDrawn: () => void;
  onSource: (fn: string, line?: number, file?: string) => void;
  onInspect: (text: string) => void;
  onReady: (handle: ManorPlayHandle | null) => void;
  onFallback: () => void;
}

export function ManorPlay({
  rooms, purposes, snapshot, execution, sourcePreview, progress, canAnimate, animating, onToggleAnimation,
  zoom, mode, muted, cursorRoom = null, followExecution = false,
  onDrawn, onSource, onInspect, onReady, onFallback,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ManorWorld | null>(null);
  const mutedRef = useRef(muted);
  const audio = useRef(new Map<string, HTMLAudioElement>());
  const lastCursorRoom = useRef<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [follow, setFollow] = useState(followExecution);
  const [mapOpen, setMapOpen] = useState(false);
  const [compact, setCompact] = useState(false);
  const [details, setDetails] = useState(false);
  const [search, setSearch] = useState('');
  const [inspection, setInspection] = useState('');
  const [hud, setHud] = useState<ManorHud>({
    phase: 'ready', paused: false, shownStep: 0, where: '', wing: 0, room: undefined, destination: '', offer: '', page: 0, pages: 1, heaps: 0,
    executionDestination: '',
    map: { player: { x: 0, z: 0 }, guide: null, heading: 0, route: [], hazard: null },
  });
  const layoutRef = useRef<Layout | undefined>(undefined);
  const map = useMemo(() => {
    const next = manorLayout(rooms, layoutRef.current);
    layoutRef.current = next;
    return next;
  }, [rooms]);
  const hazard = snapshot.status === 'error' ? manorHazard(snapshot.error) : null;
  const runningRoom = snapshot.status === 'terminated' ? undefined : snapshot.frames.at(-1)?.fn;
  const stack = snapshot.frames.map(frame => frame.fn + '()');
  const stackPath = stack.length > 3
    ? [stack[0], '…', ...stack.slice(-2)].join(' → ') : stack.join(' → ');
  const liveHeap = snapshot.heap.filter(block => !block.freed);
  const liveBytes = liveHeap.reduce((bytes, block) => bytes + block.size, 0);
  const stdout = snapshot.stdout?.trimEnd();
  const latestOutput = stdout?.slice(stdout.lastIndexOf('\n') + 1);
  const hasTrace = progress !== null;
  const reviewing = progress?.reviewing ?? false;
  const traceStatus = reviewing ? 'History' : snapshot.status === 'terminated' ? 'Finished'
    : snapshot.status === 'error' ? 'Stopped on error' : progress?.atBreakpoint ? 'Breakpoint'
      : animating ? 'Playing' : 'Paused';

  useEffect(() => {
    mutedRef.current = muted;
    if (muted) for (const sample of audio.current.values()) sample.pause();
  }, [muted]);

  useEffect(() => {
    const element = host.current;
    if (!element) return;
    const measure = () => setCompact(element.clientWidth < 440);
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    measure();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!host.current) return;
    const controller = new AbortController();
    const samples = audio.current;
    const fail = () => setState('error');
    void ManorWorld.open(host.current, {
      hud: setHud, source: onSource, inspect: text => {
        onInspect(text); setInspection(text); setDetails(true);
      }, explore: () => setFollow(false), fail,
      sound: cue => {
        if (mutedRef.current) return;
        let sample = samples.get(cue);
        if (!sample) {
          sample = new Audio(import.meta.env.BASE_URL + 'assets/haunted-manor/audio/' + cue + '.wav');
          sample.volume = cue === 'wood-step' ? 0.18 : 0.32;
          samples.set(cue, sample);
        }
        sample.currentTime = 0;
        void sample.play().catch(() => {});
      },
    }, controller.signal).then(world => {
      if (controller.signal.aborted) {
        world.dispose();
        return;
      }
      scene.current = world;
      onReady({
        resetView: () => world.resetCamera(),
        showSnapshot: value => world.showSnapshot(value),
        isPresenting: () => world.isPresenting(),
      });
      setState('ready');
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      console.error('Manor could not start', error);
      fail();
    });
    return () => {
      controller.abort();
      for (const sample of samples.values()) sample.pause();
      samples.clear();
      scene.current?.dispose();
      scene.current = null;
      onReady(null);
    };
  }, [onInspect, onReady, onSource]);

  useEffect(() => {
    if (state !== 'ready') return;
    scene.current?.setRooms(rooms, purposes);
    scene.current?.showSnapshot(snapshot, {
      active: hasTrace,
      onDrawn,
      execution: reviewing ? null : execution,
    });
  }, [state, rooms, purposes, snapshot, onDrawn, execution, hasTrace, reviewing]);

  useEffect(() => {
    setFollow(followExecution);
  }, [followExecution]);

  useEffect(() => {
    if (state !== 'ready') return;
    scene.current?.setPresentation(follow, zoom, mode);
  }, [state, follow, zoom, mode]);

  useEffect(() => {
    if (state !== 'ready' || follow || cursorRoom === null) return;
    if (cursorRoom === lastCursorRoom.current) return;
    lastCursorRoom.current = cursorRoom;
    scene.current?.walkToRoom(cursorRoom);
  }, [state, follow, cursorRoom, rooms]);

  const adjustView = (yaw: number, pitch: number) => {
    scene.current?.turnCamera(yaw, pitch);
    host.current?.focus({ preventScroll: true });
  };

  return (
    <section className="map manor-play" aria-label="Haunted manor" data-compact={compact} data-details={details}>
      <div
        ref={host}
        className="manor-viewport"
        tabIndex={0}
        role="region"
        aria-label="3D manor controls"
        aria-describedby={state === 'ready' ? 'manor-controls' : undefined}
        onPointerDown={event => event.currentTarget.focus({ preventScroll: true })}
      />
      {state === 'loading' && <p className="manor-loading" role="status">Opening the manor…</p>}
      {state === 'error' && (
        <div className="manor-loading" role="alert">
          The 3D manor could not open. <button type="button" onClick={onFallback}>Open call map</button>
        </div>
      )}
      {state === 'ready' && (
        <>
          {progress && <section className="manor-action" aria-label="Current action" data-phase={hud.phase}>
            <div className="manor-action-meta">
              <span>{hud.paused ? 'Paused presentation' : hud.phase === 'travel' ? 'Walking to target'
                : hud.phase === 'prepare' ? 'Preparing action' : hud.phase === 'apply' ? 'Applying change'
                  : hud.phase === 'result' ? 'Result' : traceStatus}</span>
              <span>Step {snapshot.step}</span>
              <button type="button" aria-expanded={details}
                aria-label={details ? 'Hide execution details' : 'Show execution details'}
                onClick={() => { setDetails(value => !value); setMapOpen(false); }}>
                {details ? 'Close details' : 'Details'}
              </button>
            </div>
            <button className="manor-action-source" type="button" onClick={() => onSource(
              execution?.room ?? runningRoom ?? 'main', execution?.line ?? progress.nextLine ?? undefined,
              execution?.file ?? snapshot.file,
            )}>{execution?.room ?? runningRoom ?? 'main'}() · L{execution?.line ?? progress.nextLine ?? '—'}</button>
            <nav className="manor-call-path" aria-label="Recorded call path" title={stack.join(' → ')}>{stackPath}</nav>
            <strong>{hud.executionDestination ? (execution?.fromRoom ?? '') + '() → ' + hud.executionDestination + '()'
              : execution?.title ?? 'Ready for the next line'}</strong>
            {hud.shownStep !== snapshot.step ? <small>Showing step {hud.shownStep} until arrival and preparation finish</small>
              : execution && <div className="manor-change-strip" aria-label="Observed changes">
                {execution.changes.slice(0, compact ? 1 : 3).map(change => (
                  <span key={change.id} title={change.name + ': ' + (change.before ?? 'Observed') + ' → ' + change.after}>
                    <b>{change.name}</b> {change.before !== undefined ? change.before + ' → ' : ''}{change.after}
                  </span>
                ))}
                {execution.changes.length > (compact ? 1 : 3) && <button type="button"
                  onClick={() => setDetails(true)}>All {execution.changes.length} changes</button>}
                {!hazard && execution.changes.length === 0 && <span>{execution.detail || sourcePreview || 'Source step observed'}</span>}
              </div>}
            {hazard && hud.shownStep === snapshot.step && <div className="manor-action-error" role="alert">
              <strong>{hazard.title}</strong><span>{hazard.detail}</span>
              <button type="button" onClick={progress.onBack}>Rewind before fault</button>
              <button type="button" onClick={() => onSource(runningRoom ?? 'main', snapshot.error?.line,
                snapshot.error?.file ?? snapshot.file)}>Open failing line</button>
            </div>}
          </section>}
          <div className="manor-heading">
            <div className="manor-location">
              <span className="manor-kicker">
                {follow ? 'Execution guide' : hud.wing ? 'Wing ' + (hud.wing + 1) : 'Entry wing'}
              </span>
              <strong aria-live="polite">{hud.where}</strong>
            </div>
            {progress && details && (
              <section className="manor-journal" aria-label="Execution in the manor"
                data-expanded={details}>
                <header className="manor-journal-step">
                  <strong>
                    Step {snapshot.step}{progress.total === null ? '' : ' / ' + progress.total}
                  </strong>
                  <span>{traceStatus}</span>
                  {false && <button type="button" aria-expanded={details}
                    aria-label={details ? 'Hide execution details' : 'Show execution details'}
                    onClick={() => setDetails(value => !value)}>{details ? 'Close' : 'Details'}</button>}
                </header>
                {details && <>
                {stackPath && (
                  <div className="manor-journal-stack" title={stack.join(' → ')}>
                    <span>Calls</span> {stackPath}
                  </div>
                )}
                {follow && hud.executionDestination && (
                  <div className="manor-journal-travel" role="status">
                    Walking to {hud.executionDestination}()
                  </div>
                )}
                {progress.advancedBy > 1 && (
                  <div className="manor-journal-skip">Advanced {progress.advancedBy} steps</div>
                )}
                {hazard ? <p>{snapshot.error?.message}</p> : execution ? (
                  <div className="manor-execution" data-event={execution.kind}>
                    <div className="manor-execution-copy">
                      <strong>{execution.title}</strong>
                      {sourcePreview && <code className="manor-execution-detail">{sourcePreview}</code>}
                      {execution.detail && (
                        <span className="manor-execution-detail">{execution.detail}</span>
                      )}
                    </div>
                    <button
                      type="button"
                      className="manor-execution-place"
                      title={execution.file ?? execution.room + '()'}
                      onClick={() => onSource(execution.room, execution.line ?? undefined, execution.file)}
                    >
                      {execution.room}(){execution.line !== null ? ' · L' + execution.line : ''}
                      {' · Open source'}
                    </button>
                  </div>
                ) : progress.nextLine !== null && (
                  <div className="manor-journal-next">Next line {progress.nextLine}</div>
                )}
                <div className="manor-journal-heap">
                  <span>Heap</span>
                  <strong>{liveHeap.length} live · {liveBytes} B</strong>
                </div>
                {latestOutput && (
                  <div className="manor-journal-output">
                    <span>Output</span><code title={latestOutput}>{latestOutput}</code>
                  </div>
                )}
                {inspection && <p className="manor-inspection">{inspection}</p>}
                <details className="manor-recorded-values"><summary>All recorded values</summary>
                  {snapshot.frames.map((frame, index) => <section key={frame.id ?? index}>
                    <strong>{frame.fn}() · Call {index + 1}</strong>
                    {Object.entries(frameValues(frame)).map(([name, value]) => <p key={name}>
                      <code>{name}: {value.type}</code><br />{valueLabel(value)}
                    </p>)}
                  </section>)}
                </details>
                {execution && <ol className="manor-change-list" aria-label="All observed changes">
                  {execution.changes.map(change => <li key={change.id}>
                    <strong>{change.name}</strong>
                    <span>{change.before ?? 'First observed'} → {change.after}</span>
                    <small>{change.room}() · {change.frameId || change.kind}</small>
                  </li>)}
                </ol>}
                </>}
              </section>
            )}
            {hud.destination && !follow && (
              <button type="button" className="manor-route" onClick={() => {
                scene.current?.cancelWalk();
                host.current?.focus({ preventScroll: true });
              }} aria-label={'Cancel route to ' + hud.destination}>
                <span>Walking to {hud.destination}</span><kbd>Esc</kbd>
              </button>
            )}
          </div>
          {progress && <div className="manor-transport" aria-label="Trace playback">
            <button type="button" disabled={snapshot.step === 0} onClick={progress.onBack}>Back one step</button>
            <button type="button" disabled={!canAnimate || hud.phase !== 'ready' && !hud.paused}
              onClick={() => { scene.current?.setPaused(false); setFollow(true); progress.onStep(); }}>Next step</button>
            <button type="button" disabled={!canAnimate} aria-pressed={animating} onClick={() => {
              scene.current?.setPaused(animating); setFollow(true); onToggleAnimation();
            }}>{animating ? 'Pause trace' : 'Play trace'}</button>
            {(hud.paused || hud.phase !== 'ready') && !animating && <button type="button"
              onClick={() => scene.current?.setPaused(!hud.paused)}>{hud.paused ? 'Resume scene' : 'Pause scene'}</button>}
          </div>}
          {!mapOpen && !details && <ManorMinimap key={compact ? 'compact' : 'wide'}
            compact={compact} layout={map} position={hud.map} following={follow}
            activeRoom={runningRoom} fault={hazard?.title ?? null}
            onRoom={name => { setFollow(false); scene.current?.goTo(name); }}
            onGraveyard={() => { setFollow(false); scene.current?.goToGraveyard(); }} />}
          <div className="manor-camera" aria-label="Camera controls">
            <button type="button" aria-label="Rotate camera left" onClick={() => adjustView(-Math.PI / 4, 0)}>↶</button>
            <button type="button" aria-label="Rotate camera right" onClick={() => adjustView(Math.PI / 4, 0)}>↷</button>
            <button type="button" aria-label="Raise camera" onClick={() => adjustView(0, 0.2)}>↑</button>
            <button type="button" aria-label="Lower camera" onClick={() => adjustView(0, -0.2)}>↓</button>
            <button type="button" aria-label="Reset manor camera" onClick={() => {
              scene.current?.resetCamera();
              host.current?.focus({ preventScroll: true });
            }}>⌖</button>
          </div>
          <div className="manor-hud">
            <div className="manor-hud-controls">
              <button type="button" aria-expanded={mapOpen} aria-controls="manor-floor-plan"
                onClick={() => { setMapOpen(value => !value); setDetails(false); }}>Floor plan</button>
              <button
                type="button"
                aria-pressed={follow}
                onClick={() => {
                  setFollow(value => !value);
                  host.current?.focus({ preventScroll: true });
                }}
              >Follow execution</button>
              <button
                type="button"
                onClick={() => scene.current?.goToGraveyard()}
              >Graveyard{hud.heaps ? ' · ' + hud.heaps : ''}</button>
            </div>
            <span id="manor-controls"><kbd>W A S D</kbd> Move <kbd>E</kbd> Use <span>Drag to orbit · Scroll to zoom</span></span>
          </div>
          {mapOpen && (
            <div id="manor-floor-plan" className="manor-floor-plan" aria-label="Floor plan" onKeyDown={event => {
              if (event.key !== 'Escape') return;
              setMapOpen(false);
              host.current?.focus({ preventScroll: true });
            }}>
              <div className="manor-plan-header">
                <strong>Floor plan</strong>
                <button type="button" aria-label="Close floor plan" onClick={() => {
                  setMapOpen(false);
                  host.current?.focus({ preventScroll: true });
                }}>×</button>
              </div>
              <label className="manor-search">Find a function
                <input type="search" value={search} placeholder="Full name…"
                  onChange={event => setSearch(event.currentTarget.value)} />
              </label>
              <p><span>You are here</span><span>Execution</span></p>
              <small>{map.rooms.filter(room => room.name.toLowerCase().includes(search.toLowerCase())).length} / {map.rooms.length} rooms</small>
              <div className="manor-wings" style={{ '--rooms-per-side': map.columns } as CSSProperties}>
                {map.wings.filter(wing => map.rooms.some(room => room.wing === wing.index &&
                  room.name.toLowerCase().includes(search.toLowerCase()))).map(wing => (
                  <div className="manor-wing" key={wing.index} data-current={hud.wing === wing.index}>
                    <div className="manor-wing-title">{wing.index ? 'Wing ' + (wing.index + 1) : 'Entry wing'}</div>
                    {map.rooms.filter(room => room.wing === wing.index && room.name.toLowerCase().includes(search.toLowerCase())).map(room => (
                      <button
                        key={room.name}
                        type="button"
                        title={room.name + '()'}
                        aria-label={'Walk to ' + room.name + '()'}
                        aria-current={hud.room === room.name ? 'location' : undefined}
                        data-running={runningRoom === room.name}
                        style={{ gridColumn: room.x / BAY + 1, gridRow: room.side === -1 ? 2 : 4 }}
                        onClick={() => { setMapOpen(false); scene.current?.goTo(room.name); }}
                      >{room.slot + 1} · {room.name}()</button>
                    ))}
                    <div className="manor-hall" />
                  </div>
                ))}
              </div>
              <button type="button" onClick={() => {
                setMapOpen(false);
                scene.current?.goToGraveyard();
              }}>↓ Garden stairs · Heap graveyard</button>
            </div>
          )}
          {hud.offer && !mapOpen && (
            <button
              type="button"
              className="manor-offer"
              onClick={() => {
                scene.current?.interact();
                if (/door$/.test(hud.offer)) host.current?.focus({ preventScroll: true });
              }}
            ><kbd>E</kbd> {hud.offer}</button>
          )}
          {hud.where === 'Heap graveyard' && hud.pages > 1 && !mapOpen && (
            <div className="manor-plot-pages" aria-label="Graveyard pages">
              <button type="button" disabled={!hud.page} onClick={() => scene.current?.editPage(-1)}>
                Previous
              </button>
              <span>{hud.page + 1} / {hud.pages}</span>
              <button
                type="button"
                disabled={hud.page === hud.pages - 1}
                onClick={() => scene.current?.editPage(1)}
              >Next</button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
