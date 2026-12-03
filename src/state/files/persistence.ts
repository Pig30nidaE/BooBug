// Storage-independent persistence logic: the Persistence interface, restore on startup, and
// autosave (a store subscription that writes 500 ms after the last change). The IndexedDB
// implementation lives in idb-persistence.ts so node tests can use an in-memory one.
import type { Controller } from '../session.ts';
import type { Store } from '../store.ts';
import type { FolderSource, WorkspaceFile, WorkspaceState } from '../types.ts';
import { restoreTabs } from './file-ops.ts';
import { dropHandle, getHandle as getHandleFor, handleIds, hasHandle, setHandle } from './handles.ts';
import { folderOrigin, RESTORE_FOLDER_NOTICE } from './local-sources.ts';

export const AUTOSAVE_DELAY_MS = 500;
export const SAVE_FAILED_NOTICE = 'Could not save. Download the file to keep your work.';
export const LOAD_FAILED_NOTICE =
  'Saved files could not be loaded. Changes in this session will not be kept.';
export const NO_STORAGE_NOTICE = 'This browser cannot save files. Download your work to keep it.';

export type PersistResult = { ok: true } | { ok: false; reason: string };

// A File System Access handle (structured-cloneable): a folder's directory handle keyed by
// folder id, or a local file's file handle keyed by file id.
export interface StoredFolder {
  readonly id: string;
  readonly handle: unknown;
}

// Folder group metadata. 'readonly' is a fallback upload without a handle.
export interface StoredFolderSource {
  readonly id: string;
  readonly name: string;
  readonly access: 'readwrite' | 'readonly';
}

export interface LoadedWorkspace {
  readonly files: readonly WorkspaceFile[];
  readonly openFileId: string | null;
  readonly openTabs?: readonly string[];
  readonly folderSources?: readonly StoredFolderSource[];
  readonly folders: readonly StoredFolder[];
}

export interface Persistence {
  // Rejects when storage cannot be read.
  loadAll(): Promise<LoadedWorkspace>;
  saveFile(file: WorkspaceFile): Promise<PersistResult>;
  deleteFile(id: string): Promise<PersistResult>;
  saveOpenFileId(id: string | null): Promise<PersistResult>;
  saveFolderHandle(id: string, handle: unknown): Promise<PersistResult>;
  deleteFolderHandle(id: string): Promise<PersistResult>;
  saveOpenTabs(ids: readonly string[]): Promise<PersistResult>;
  saveFolderSources(folders: readonly StoredFolderSource[]): Promise<PersistResult>;
}

// Every file except the bundled examples is stored: user files, local files and folder files
// (so folder edits survive a reload, and a read-only folder keeps its edits in the browser).
export function isPersistable(file: WorkspaceFile): boolean {
  return file.origin !== 'example';
}

// savedText of a disk-backed file is the disk text; only a user file is "saved" by storage.
function savedByStorage(file: WorkspaceFile): boolean {
  return file.origin === 'user';
}

function isOrigin(value: unknown): value is WorkspaceFile['origin'] {
  return (
    value === 'user' ||
    value === 'local' ||
    (typeof value === 'string' && value.startsWith('folder:') && value.length > 7)
  );
}

// Validates a record read from storage. Returns null for anything that is not a stored file.
export function parseStoredFile(value: unknown): WorkspaceFile | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string') return null;
  if (!isOrigin(r.origin) || (r.kind !== 'c' && r.kind !== 'h' && r.kind !== 'text')) return null;
  if (typeof r.text !== 'string' || typeof r.savedText !== 'string') return null;
  const disk = r.origin !== 'user';
  let file: WorkspaceFile = {
    id: r.id,
    name: r.name,
    origin: r.origin,
    kind: r.kind,
    text: r.text,
    savedText: r.savedText,
    readOnly: disk && r.kind === 'h',
  };
  if (typeof r.copyOfId === 'string') file = { ...file, copyOfId: r.copyOfId };
  if (typeof r.path === 'string') file = { ...file, path: r.path };
  if (disk) file = { ...file, backing: r.backing === 'handle' ? 'handle' : 'download' };
  return file;
}

function parseFolderSource(value: unknown): StoredFolderSource | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string') return null;
  if (r.access !== 'readwrite' && r.access !== 'readonly') return null;
  return { id: r.id, name: r.name, access: r.access };
}

export function parseFolderSources(value: unknown): StoredFolderSource[] {
  if (!Array.isArray(value)) return [];
  return value.map(parseFolderSource).filter((f): f is StoredFolderSource => f !== null);
}

// Adds stored files and folders to the state and reopens the tabs of last time. Handles are
// put in the handle registry. A folder with a handle waits for access again ('prompt'); a
// fallback folder keeps its edits and asks to be opened again.
export function mergeLoaded(
  state: WorkspaceState,
  ctrl: Controller,
  loaded: LoadedWorkspace,
): WorkspaceState {
  for (const stored of loaded.folders) setHandle(stored.id, stored.handle);
  const folders: FolderSource[] = [];
  for (const source of loaded.folderSources ?? []) {
    if (state.folders.some((f) => f.id === source.id)) continue;
    const handled = source.access === 'readwrite' && hasHandle(source.id);
    folders.push({
      id: source.id,
      name: source.name,
      access: handled ? 'prompt' : 'readonly',
      notice: handled ? null : RESTORE_FOLDER_NOTICE,
    });
  }
  const allFolders = [...state.folders, ...folders];
  const known = new Set(state.files.map((f) => f.id));
  const added: WorkspaceFile[] = [];
  for (const file of loaded.files) {
    if (known.has(file.id)) continue;
    if (file.origin.startsWith('folder:')) {
      const folder = allFolders.find((f) => folderOrigin(f.id) === file.origin);
      if (folder === undefined) continue;
      added.push(folder.access === 'readonly' ? { ...file, backing: 'download' } : file);
      continue;
    }
    if (file.origin === 'local') {
      added.push({ ...file, backing: hasHandle(file.id) ? 'handle' : 'download' });
      continue;
    }
    // A copy of an example that is no longer in the bundle becomes a plain user file.
    const copyOk = file.copyOfId !== undefined && known.has(file.copyOfId);
    const { copyOfId: _dropped, ...rest } = file;
    added.push(copyOk ? file : rest);
  }
  const merged = { ...state, folders: allFolders, files: [...state.files, ...added] };
  const tabs = loaded.openTabs ?? (loaded.openFileId === null ? [] : [loaded.openFileId]);
  if (tabs.length === 0 && loaded.openFileId === null) return merged;
  return restoreTabs(merged, ctrl, tabs, loaded.openFileId);
}

// Reads storage once at startup. Returns false (and sets a notice) when loading fails.
export async function restoreWorkspace(
  store: Store,
  persistence: Persistence,
  ctrl: Controller,
): Promise<boolean> {
  let loaded: LoadedWorkspace;
  try {
    loaded = await persistence.loadAll();
  } catch (error) {
    console.warn('Could not load saved files', error);
    store.update((s) => ({ ...s, notice: LOAD_FAILED_NOTICE }));
    return false;
  }
  store.update((s) => mergeLoaded(s, ctrl, loaded));
  return true;
}

export interface Timers {
  set(fn: () => void, ms: number): unknown;
  clear(handle: unknown): void;
}

const REAL_TIMERS: Timers = {
  set: (fn, ms) => setTimeout(fn, ms),
  clear: (handle) => clearTimeout(handle as ReturnType<typeof setTimeout>),
};

export interface AutosaveOptions {
  readonly delayMs?: number;
  readonly timers?: Timers;
}

export interface Autosave {
  // Writes pending changes now and resolves when the write finished. Safe to call anytime.
  flush(): Promise<void>;
  stop(): void;
}

function signature(file: WorkspaceFile): string {
  return JSON.stringify([file.name, file.text, file.savedText, file.backing ?? null]);
}

function folderSources(state: WorkspaceState): StoredFolderSource[] {
  return state.folders.map((f) => ({
    id: f.id,
    name: f.name,
    access: f.access === 'readonly' ? 'readonly' : 'readwrite',
  }));
}

// Handles worth storing: those of open folders and of local files still in the workspace.
function liveHandleIds(state: WorkspaceState): Set<string> {
  const live = new Set<string>([
    ...state.folders.map((f) => f.id),
    ...state.files.filter((f) => f.origin === 'local').map((f) => f.id),
  ]);
  return new Set(handleIds().filter((id) => live.has(id)));
}

function layoutKey(state: WorkspaceState): string {
  return JSON.stringify([state.openFileId, state.openTabs, folderSources(state)]);
}

function signatures(state: WorkspaceState): Map<string, string> {
  const map = new Map<string, string>();
  for (const file of state.files) if (isPersistable(file)) map.set(file.id, signature(file));
  return map;
}

function sameMap(a: ReadonlyMap<string, string>, b: ReadonlyMap<string, string>): boolean {
  if (a.size !== b.size) return false;
  for (const [key, value] of a) if (b.get(key) !== value) return false;
  return true;
}

// Call after restoreWorkspace: what is in the store now counts as already stored.
export function startAutosave(
  store: Store,
  persistence: Persistence,
  options: AutosaveOptions = {},
): Autosave {
  const delay = options.delayMs ?? AUTOSAVE_DELAY_MS;
  const timers = options.timers ?? REAL_TIMERS;
  const first = store.getState();
  // What storage holds (written) and what the last store change looked like (observed).
  // Only a change in observed re-arms the timer, so a failed write does not retry in a loop.
  const written = signatures(first);
  let writtenOpen: string | null = first.openFileId;
  let writtenTabs = JSON.stringify(first.openTabs);
  let writtenFolders = JSON.stringify(folderSources(first));
  const writtenHandles = liveHandleIds(first);
  let observed = signatures(first);
  let observedLayout = layoutKey(first);
  let timer: unknown = null;
  let chain: Promise<void> = Promise.resolve();

  function disarm(): void {
    if (timer === null) return;
    timers.clear(timer);
    timer = null;
  }

  // Marks written files saved, but only where the text did not change during the write.
  function finish(done: readonly WorkspaceFile[], failed: boolean): void {
    const byId = new Map(done.map((f) => [f.id, f]));
    store.update((state) => {
      let changed = false;
      const files = state.files.map((f) => {
        const d = byId.get(f.id);
        if (d === undefined || !savedByStorage(f)) return f;
        if (f.text !== d.text || f.savedText === f.text) return f;
        changed = true;
        return { ...f, savedText: f.text };
      });
      const notice = failed ? SAVE_FAILED_NOTICE : null;
      if (!changed && state.notice === notice) return state;
      return { ...state, files: changed ? files : state.files, notice };
    });
  }

  async function writePending(): Promise<void> {
    const state = store.getState();
    const current = new Map(state.files.filter(isPersistable).map((f) => [f.id, f]));
    const done: WorkspaceFile[] = [];
    let failed = false;
    for (const [id, file] of current) {
      if (written.get(id) === signature(file)) continue;
      const stored = savedByStorage(file) ? { ...file, savedText: file.text } : file;
      const result = await persistence.saveFile(stored);
      if (result.ok) {
        written.set(id, signature(file));
        done.push(file);
      } else failed = true;
    }
    for (const id of [...written.keys()]) {
      if (current.has(id)) continue;
      const result = await persistence.deleteFile(id);
      if (result.ok) written.delete(id);
      else failed = true;
    }
    if (state.openFileId !== writtenOpen) {
      const result = await persistence.saveOpenFileId(state.openFileId);
      if (result.ok) writtenOpen = state.openFileId;
      else failed = true;
    }
    const tabs = JSON.stringify(state.openTabs);
    if (tabs !== writtenTabs) {
      const result = await persistence.saveOpenTabs(state.openTabs);
      if (result.ok) writtenTabs = tabs;
      else failed = true;
    }
    const sources = folderSources(state);
    const folders = JSON.stringify(sources);
    if (folders !== writtenFolders) {
      const result = await persistence.saveFolderSources(sources);
      if (result.ok) writtenFolders = folders;
      else failed = true;
    }
    const live = liveHandleIds(state);
    for (const id of live) {
      if (writtenHandles.has(id)) continue;
      const result = await persistence.saveFolderHandle(id, getHandleFor(id));
      if (result.ok) writtenHandles.add(id);
      else failed = true;
    }
    for (const id of [...writtenHandles]) {
      if (live.has(id)) continue;
      const result = await persistence.deleteFolderHandle(id);
      if (result.ok) {
        writtenHandles.delete(id);
        dropHandle(id);
      } else failed = true;
    }
    finish(done, failed);
  }

  function flush(): Promise<void> {
    disarm();
    chain = chain.then(writePending).catch((error: unknown) => {
      console.error('Autosave failed', error);
      finish([], true);
    });
    return chain;
  }

  const unsubscribe = store.subscribe(() => {
    const state = store.getState();
    const next = signatures(state);
    const layout = layoutKey(state);
    if (sameMap(next, observed) && layout === observedLayout) return;
    observed = next;
    observedLayout = layout;
    disarm();
    timer = timers.set(() => {
      timer = null;
      void flush();
    }, delay);
  });

  return {
    flush,
    stop() {
      unsubscribe();
      disarm();
    },
  };
}
