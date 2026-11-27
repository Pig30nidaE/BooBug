import { useEffect, useRef, useState } from 'react';
import type { Snapshot } from '../interp/types.ts';
import type { ManorMapHandle } from '../state/manor-cue.ts';
import { ManorWorld } from './manor-world.ts';
import type { ManorHud } from './manor-world.ts';
import type { RoomSource } from './room-plan.ts';
import './manor-play.css';

interface Props {
  rooms: readonly string[];
  roomSources?: readonly RoomSource[];
  snapshot: Snapshot;
  activeLine?: number | null;
  zoom: number;
  mode: 'day' | 'night';
  // Room containing the editor cursor (edit or debug-explore mode); explorer walks there
  // without stealing focus from the editor.
  cursorRoom?: string | null;
  // Automatically follows execution while in debug play view.
  followExecution?: boolean;
  onDrawn: () => void;
  onSource: (fn: string, line?: number) => void;
  onInspect: (text: string) => void;
  onReady: (handle: Pick<ManorMapHandle, 'resetView' | 'showSnapshot'> | null) => void;
  onFallback: () => void;
}

export function ManorPlay({
  rooms, roomSources, snapshot, activeLine = null, zoom, mode, cursorRoom = null, followExecution = false,
  onDrawn, onSource, onInspect, onReady, onFallback,
}: Props) {
  const host = useRef<HTMLDivElement>(null);
  const scene = useRef<ManorWorld | null>(null);
  const lastCursorRoom = useRef<string | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [follow, setFollow] = useState(followExecution);
  const [hud, setHud] = useState<ManorHud>({ where: '', offer: '', page: 0, pages: 1, heaps: 0 });

  useEffect(() => {
    if (!host.current) return;
    const controller = new AbortController();
    const fail = () => setState('error');
    void ManorWorld.open(host.current, {
      hud: setHud, source: onSource, inspect: onInspect, explore: () => setFollow(false), fail,
    }, controller.signal).then(world => {
      if (controller.signal.aborted) {
        world.dispose();
        return;
      }
      scene.current = world;
      onReady({
        resetView: () => { setFollow(false); world.resetView(); },
        showSnapshot: value => world.showSnapshot(value),
      });
      setState('ready');
    }).catch((error: unknown) => {
      if (controller.signal.aborted) return;
      console.error('Manor could not start', error);
      fail();
    });
    return () => {
      controller.abort();
      scene.current?.dispose();
      scene.current = null;
      onReady(null);
    };
  }, [onInspect, onReady, onSource]);

  useEffect(() => {
    if (state !== 'ready') return;
    scene.current?.setRooms(rooms, roomSources);
    scene.current?.showSnapshot(snapshot, onDrawn, activeLine);
  }, [state, rooms, roomSources, snapshot, activeLine, onDrawn]);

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
    scene.current?.placeInRoom(cursorRoom);
  }, [state, follow, cursorRoom, rooms]);

  return (
    <section className="map manor-play" aria-label="Haunted manor">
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
          <div className="manor-location">
            <span className="manor-kicker">{follow ? 'Following execution' : 'Exploration'}</span>
            <strong aria-live="polite">{hud.where}</strong>
          </div>
          <div className="manor-hud">
            <div className="manor-hud-controls">
              <select
                aria-label="Walk to a function room"
                value=""
                onChange={event => scene.current?.goTo(event.currentTarget.value)}
              >
                <option value="" disabled>Find a room</option>
                {rooms.map(room => <option key={room} value={room}>{room}()</option>)}
              </select>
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
            <span id="manor-controls"><kbd>W A S D</kbd> Move <kbd>Shift</kbd> Run <kbd>E</kbd> Interact</span>
          </div>
          {hud.offer && (
            <button
              type="button"
              className="manor-offer"
              onClick={() => {
                scene.current?.interact();
                if (/door$/.test(hud.offer)) host.current?.focus({ preventScroll: true });
              }}
            ><kbd>E</kbd> {hud.offer}</button>
          )}
          {hud.where === 'Heap graveyard' && hud.pages > 1 && (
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
