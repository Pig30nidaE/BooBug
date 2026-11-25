// Actions that change the run state. Panels call these instead of session.ts.
import type { Snapshot } from '../interp/types.ts';
import { type RewindBench, runRewindBench } from './bench.ts';
import { type Controller, createController, type Session } from './session.ts';
import { type Store, store as defaultStore } from './store.ts';
import type { WorkspaceFile, WorkspaceState } from './types.ts';

export interface SessionActions {
  stepOver(): void;
  runToEnd(): void;
  reset(): void;
  resumeWithEdits(): void;
  select(step: number): void;
  editOpenFile(text: string): void;
  // Marks the open file as saved. Disk and IndexedDB writes are added in workspace-tools task 3.
  saveOpenFile(): void;
  benchmarkRewinds(show: (s: Snapshot) => void, count: number): RewindBench | null;
}

export function openFile(state: WorkspaceState): WorkspaceFile | null {
  return state.files.find((f) => f.id === state.openFileId) ?? null;
}

function withSession(state: WorkspaceState, session: Session): WorkspaceState {
  return { ...state, session, sourceError: null };
}

export function createSessionActions(
  target: Store,
  ctrl: Controller = createController(),
): SessionActions {
  function onSession(change: (session: Session) => Session): void {
    target.update((state) => {
      if (state.session === null) return state;
      const next = change(state.session);
      return next === state.session ? state : { ...state, session: next };
    });
  }

  return {
    stepOver: () => onSession((s) => ctrl.advance(s)),
    runToEnd: () => onSession((s) => ctrl.runToEnd(s)),
    select: (step) => onSession((s) => ctrl.select(s, step)),
    reset() {
      target.update((state) => {
        const file = openFile(state);
        if (file === null) return state;
        const result =
          state.session === null
            ? ctrl.createSession(file.text)
            : ctrl.reset(state.session, file.text);
        return result.ok
          ? withSession(state, result.value)
          : { ...state, sourceError: result.error };
      });
    },
    resumeWithEdits() {
      target.update((state) => {
        const file = openFile(state);
        if (file === null || state.session === null) return state;
        const result = ctrl.resume(state.session, file.text);
        return result.ok
          ? withSession(state, result.value.session)
          : { ...state, sourceError: result.error };
      });
    },
    editOpenFile(text) {
      target.update((state) => {
        const file = openFile(state);
        if (file === null || file.readOnly || file.text === text) return state;
        const files = state.files.map((f) => (f.id === file.id ? { ...f, text } : f));
        return { ...state, files };
      });
    },
    saveOpenFile() {
      target.update((state) => {
        const file = openFile(state);
        if (file === null || file.text === file.savedText) return state;
        const files = state.files.map((f) => (f.id === file.id ? { ...f, savedText: f.text } : f));
        return { ...state, files };
      });
    },
    benchmarkRewinds(show, count) {
      const session = target.getState().session;
      if (session === null) return null;
      const full = ctrl.runToEnd(ctrl.select(session, session.log.length - 1));
      const result = runRewindBench(ctrl, full, show, count);
      target.update((state) => ({ ...state, session: full }));
      return result;
    },
  };
}

export const actions = createSessionActions(defaultStore);
