// Read-only & incremental subscription API for the game layer (Task 13, requirements 10.1-10.8).
// Imports no React, Phaser, CodeMirror, or DOM (boundary rule A1).
import { peekNextLine } from '../interp/interpreter.ts';
import type { Status } from '../interp/types.ts';
import { executionRun } from './session-actions.ts';
import type { Store } from './store.ts';
import { buildEvents, type TimelineEvent } from './timeline-events.ts';
import type { CursorState, WorkspaceState } from './types.ts';

export interface ExecutionLocation {
  readonly fn: string;
  readonly file: string | null;
  readonly line: number | null;
  readonly step: number;
  readonly status: Status;
}

export interface BreakpointChange {
  readonly added: readonly number[];
  readonly removed: readonly number[];
}

export interface GameApi {
  getExecutionLocation(): ExecutionLocation | null;
  getSelection(): CursorState;
  getBreakpoints(): ReadonlySet<number>;
  getOutput(): readonly string[];
  // Fires `listener` only when `selector(state)` changes (Object.is). Returns unsubscribe.
  subscribe<T>(selector: (state: WorkspaceState) => T, listener: (value: T) => void): () => void;
  onBreakpointsChanged(listener: (change: BreakpointChange) => void): () => void;
  // Emits incremental timeline events as new steps are appended to the active session log.
  onRunEvent(listener: (event: TimelineEvent) => void): () => void;
}

export function executionLocationOf(state: WorkspaceState): ExecutionLocation | null {
  const session = executionRun(state).session;
  if (session === null) return null;
  const snap = session.log[session.selected];
  if (snap === undefined) return null;
  const top = snap.frames[snap.frames.length - 1];
  const next = peekNextLine(snap, session.program);
  const line = snap.status === 'error' ? (snap.error?.line ?? null) : typeof next === 'number' ? next : null;
  return {
    fn: top?.fn ?? 'main',
    file: snap.file ?? null,
    line,
    step: snap.step,
    status: snap.status,
  };
}

export function createGameApi(store: Store): GameApi {
  return {
    getExecutionLocation: () => executionLocationOf(store.getState()),
    getSelection: () => store.getState().cursor,
    getBreakpoints: () => executionRun(store.getState()).breakpoints,
    getOutput: () => executionRun(store.getState()).output,

    subscribe<T>(selector: (state: WorkspaceState) => T, listener: (value: T) => void): () => void {
      let prev = selector(store.getState());
      return store.subscribe(() => {
        const next = selector(store.getState());
        if (Object.is(prev, next)) return;
        prev = next;
        listener(next);
      });
    },

    onBreakpointsChanged(listener: (change: BreakpointChange) => void): () => void {
      let prev = new Set(executionRun(store.getState()).breakpoints);
      return store.subscribe(() => {
        const cur = executionRun(store.getState()).breakpoints;
        const added = [...cur].filter((line) => !prev.has(line));
        const removed = [...prev].filter((line) => !cur.has(line));
        if (added.length === 0 && removed.length === 0) return;
        prev = new Set(cur);
        listener({ added, removed });
      });
    },

    onRunEvent(listener: (event: TimelineEvent) => void): () => void {
      let lastSession = executionRun(store.getState()).session;
      let emitted = lastSession === null ? 0 : lastSession.log.length;
      return store.subscribe(() => {
        const session = executionRun(store.getState()).session;
        if (session === null) {
          lastSession = null;
          emitted = 0;
          return;
        }
        const sameLog =
          lastSession !== null &&
          session.source === lastSession.source &&
          session.log.length >= emitted;
        const from = sameLog ? emitted : 0;
        lastSession = session;
        emitted = session.log.length;
        if (from >= session.log.length) return;
        const events = buildEvents(session.log, session.program);
        for (let i = from; i < events.length; i += 1) listener(events[i]);
      });
    },
  };
}
