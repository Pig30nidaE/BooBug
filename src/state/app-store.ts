// The app's single store and actions. Tests build their own with createStore.
import { EXAMPLE_SOURCES } from './files/example-sources.ts';
import { createIdbPersistence } from './files/idb-persistence.ts';
import {
  type Autosave,
  NO_STORAGE_NOTICE,
  restoreWorkspace,
  startAutosave,
} from './files/persistence.ts';
import { createController } from './session.ts';
import type { FileOpResult } from './files/file-ops.ts';
import type { NativeRunner } from './native/native-run.ts';
import { createSessionActions, type DiskBridge, type SessionActions } from './session-actions.ts';
import { createStore, initialWorkspace } from './store.ts';

export const store = createStore(initialWorkspace(EXAMPLE_SOURCES));

const ctrl = createController();
let autosave: Autosave | null = null;
// File actions are ignored until the saved files are merged in. Without this, an edit made in
// the first milliseconds could create a copy with the same id as a stored one and be
// overwritten by the merge. Edits typed in that window are lost; the wait is one IndexedDB read.
let restored = false;
const RESTORING_NOTICE = 'Restoring saved files. Try again in a moment.';

// The platform layer (src/platform/local-files.ts) connects the disk at startup; state/ does
// not touch browser file APIs itself.
let disk: DiskBridge | null = null;
const NO_DISK: FileOpResult = { ok: false, reason: 'Saving to disk is not available.' };

export function connectDisk(bridge: DiskBridge): void {
  disk = bridge;
}

// The native bridge client (src/platform/bridge.ts) is connected the same way.
let native: NativeRunner | null = null;
export function connectNative(runner: NativeRunner): void {
  native = runner;
}

const base = createSessionActions(
  store,
  ctrl,
  { flush: () => (autosave === null ? Promise.resolve() : autosave.flush()) },
  {
    write: (file) => (disk === null ? Promise.resolve(NO_DISK) : disk.write(file)),
    download: (file) => disk?.download(file),
  },
  {
    run: (request) =>
      native === null
        ? Promise.resolve({ ok: false, stage: 'bridge', message: 'The native bridge is not connected.' } as const)
        : native.run(request),
  },
);

// The native bridge runs only when the user explicitly starts or restarts debugging,
// never automatically while browsing or editing files in Edit mode.


export const actions: SessionActions = {
  ...base,
  editOpenFile: (text) => {
    if (restored) base.editOpenFile(text);
  },
  openFile: (id) => {
    if (restored) base.openFile(id);
  },
  closeOpenFile: () => {
    if (restored) base.closeOpenFile();
  },
  closeTab: (id) => {
    if (restored) base.closeTab(id);
  },
  openProject: (folder, handle) => {
    if (restored) return base.openProject(folder, handle);
    base.setNotice(RESTORING_NOTICE);
    return '';
  },
};

let markRestored: () => void = () => {};
// Resolves once saved files are merged in (or loading gave up).
export const whenRestored: Promise<void> = new Promise((resolve) => {
  markRestored = resolve;
});

async function start(): Promise<void> {
  // The static demo starts with a fresh in-memory workspace on every visit.
  if (import.meta.env.MODE !== 'demo') {
    const persistence = createIdbPersistence();
    if (persistence === null) {
      store.update((s) => ({ ...s, notice: NO_STORAGE_NOTICE }));
    } else if (await restoreWorkspace(store, persistence, ctrl)) {
      // If loading fails, autosave stays off so it cannot overwrite what is stored.
      autosave = startAutosave(store, persistence);
    }
  }
  restored = true;
  markRestored();
}

void start();
