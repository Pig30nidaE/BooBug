// Hand-written store: getState returns a frozen snapshot, subscribe matches useSyncExternalStore.
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { createController } from './session.ts';
import type { WorkspaceFile, WorkspaceState } from './types.ts';

export interface Store {
  getState(): WorkspaceState;
  subscribe(listener: () => void): () => void;
  // Replaces the state with updater(current). Listeners run only when the reference changes.
  update(updater: (current: WorkspaceState) => WorkspaceState): void;
}

export function createStore(initial: WorkspaceState): Store {
  let state = initial;
  const listeners = new Set<() => void>();
  return {
    getState: () => state,
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    update(updater) {
      const next = updater(state);
      if (next === state) return;
      state = next;
      for (const listener of [...listeners]) listener();
    },
  };
}

export const EXAMPLE_FILE_ID = 'example:lantern-crypt.c';

export function initialWorkspace(): WorkspaceState {
  const file: WorkspaceFile = {
    id: EXAMPLE_FILE_ID,
    name: 'lantern_crypt.c',
    origin: 'example',
    kind: 'c',
    text: EXAMPLE_SOURCE,
    savedText: EXAMPLE_SOURCE,
    readOnly: false,
  };
  const opened = createController().createSession(EXAMPLE_SOURCE);
  if (!opened.ok) throw new Error(`Example does not parse: ${opened.error.message}`);
  return {
    files: [file],
    openFileId: file.id,
    session: opened.value,
    sourceError: null,
    breakpoints: new Set(),
    cursor: { line: 1, selection: null },
    output: [],
  };
}

export const store = createStore(initialWorkspace());
