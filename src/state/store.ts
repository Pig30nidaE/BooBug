// Hand-written store: getState returns a frozen snapshot, subscribe matches useSyncExternalStore.
import { EXAMPLE_SOURCE } from '../example-program.ts';
import { createExampleFiles, type ExampleSource } from './files/examples.ts';
import { createController } from './session.ts';
import type { WorkspaceState } from './types.ts';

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

// Used when no example list is given, so node tests need no ?raw imports.
const FALLBACK_EXAMPLES: readonly ExampleSource[] = [
  { name: 'lantern-sample.c', text: EXAMPLE_SOURCE },
];

// The first example is open at startup.
export function initialWorkspace(
  examples: readonly ExampleSource[] = FALLBACK_EXAMPLES,
): WorkspaceState {
  const files = createExampleFiles(examples);
  const first = files[0];
  if (first === undefined) throw new Error('At least one example is required');
  const opened = createController().createSession(first.text);
  if (!opened.ok) throw new Error(`Example does not parse: ${opened.error.message}`);
  return {
    mode: 'edit',
    debugView: 'play',
    debugFileId: null,
    files,
    openFileId: first.id,
    openTabs: [first.id],
    folders: [],
    parked: new Map(),
    session: opened.value,
    sourceError: null,
    breakpoints: new Set(),
    cursor: { line: 1, selection: null },
    output: [],
    runArgs: '',
    runStdin: '',
    notice: null,
    native: { available: false, status: 'idle', fileId: null, message: null, diagnostics: [] },
  };
}
