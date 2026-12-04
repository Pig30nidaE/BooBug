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
  // Ids of stored records with origin 'user' or 'local' (older versions). Not loaded.
  readonly legacyFileIds?: readonly string[];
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

// Every file except the bundled examples is stored: folder files
// (so folder edits survive a reload, and a read-only folder keeps its edits in the browser).
export function isPersistable(file: WorkspaceFile): boolean {
  return file.origin !== 'example';
}


function isOrigin(value: unknown): value is WorkspaceFile['origin'] {
  return typeof value === 'string' && value.startsWith('folder:') && value.length > 7;
}

// Validates a record read from storage. Returns null for anything that is not a stored file.
export function parseStoredFile(value: unknown): WorkspaceFile | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  if (typeof r.id !== 'string' || typeof r.name !== 'string') return null;
  if (!isOrigin(r.origin) || (r.kind !== 'c' && r.kind !== 'h' && r.kind !== 'text')) return null;
  if (typeof r.text !== 'string' || typeof r.savedText !== 'string') return null;
  let file: WorkspaceFile = {
    id: r.id,
    name: r.name,
    origin: r.origin,
    kind: r.kind,
    text: r.text,
    savedText: r.savedText,
    readOnly: r.kind === 'h',
  };
  if (typeof r.path === 'string') file = { ...file, path: r.path };
  return { ...file, backing: r.backing === 'handle' ? 'handle' : 'download' };
}

// A stored record of an older version (origin 'user' or 'local'). Returns its id, else null.
export function legacyFileId(value: unknown): string | null {
  if (typeof value !== 'object' || value === null) return null;
  const r = value as Record<string, unknown>;
  if (typeof r.id !== 'string') return null;
  return r.origin === 'user' || r.origin === 'local' ? r.id : null;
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

export interface RestorePlan {
  // At most one folder source, project files only.
  readonly kept: LoadedWorkspace;
  readonly dropFileIds: readonly string[];
  readonly dropHandleIds: readonly string[];
  // kept.folderSources or kept.openTabs differ from what is stored.
  readonly rewriteLayout: boolean;
}
// Picks the one project folder from what an older version stored and lists the rest to delete.
// The folder of the open file wins, else the last stored folder.
export function planRestore(loaded: LoadedWorkspace): RestorePlan {
  const sources = loaded.folderSources ?? [];
  const openFolder = sources.find(
    (f) => loaded.openFileId?.startsWith(`${folderOrigin(f.id)}/`) === true,
  );
  const folder = openFolder ?? sources[sources.length - 1];
  const origin = folder === undefined ? null : folderOrigin(folder.id);
  const files = loaded.files.filter((f) => f.origin === origin);
  const keptIds = new Set(files.map((f) => f.id));
  const dropFileIds = [
    ...(loaded.legacyFileIds ?? []),
    ...loaded.files.filter((f) => !keptIds.has(f.id)).map((f) => f.id),
  ];
  const tabs = loaded.openTabs?.filter((id) => keptIds.has(id));
  const openFileId =
    loaded.openFileId !== null && keptIds.has(loaded.openFileId) ? loaded.openFileId : null;
  const folderSources = folder === undefined ? [] : [folder];
  const rewriteLayout =
    folderSources.length !== sources.length ||
    openFileId !== loaded.openFileId ||
    (tabs?.length ?? 0) !== (loaded.openTabs?.length ?? 0);
  return {
    kept: {
      files,
      openFileId,
      openTabs: tabs,
      folderSources,
      folders: loaded.folders.filter((h) => h.id === folder?.id),
    },
    dropFileIds,
    dropHandleIds: loaded.folders.filter((h) => h.id !== folder?.id).map((h) => h.id),
    rewriteLayout,
  };
}
// Deletes what planRestore dropped. A failure only warns; the next start plans the same again.
export async function purgeStale(persistence: Persistence, plan: RestorePlan): Promise<void> {
  const results = [
    ...(await Promise.all(plan.dropFileIds.map((id) => persistence.deleteFile(id)))),
    ...(await Promise.all(plan.dropHandleIds.map((id) => persistence.deleteFolderHandle(id)))),
  ];
  if (plan.rewriteLayout) {
    results.push(await persistence.saveFolderSources(plan.kept.folderSources ?? []));
    results.push(await persistence.saveOpenTabs(plan.kept.openTabs ?? []));
    results.push(await persistence.saveOpenFileId(plan.kept.openFileId));
  }
  for (const result of results) {
    if (!result.ok) console.warn('Could not clean up stored files', result.reason);
  }
}
// Adds stored files and folders to the state and reopens the tabs of last time. Handles are
// put in the handle registry. A folder with a handle waits for access again ('prompt'); a
// fallback folder keeps its edits and asks to be opened again.
export function mergeLoaded(
  state: WorkspaceState,
  ctrl: Controller,
  loaded: LoadedWorkspace,
): WorkspaceState {
  if (state.folders.length === 0) {
    for (const stored of loaded.folders) setHandle(stored.id, stored.handle);
  }
  const folders: FolderSource[] = [];
  // One project folder: a folder that is already open keeps the place.
  for (const source of state.folders.length > 0 ? [] : (loaded.folderSources ?? [])) {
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
    const folder = allFolders.find((f) => folderOrigin(f.id) === file.origin);
    if (folder === undefined) continue;
    added.push(folder.access === 'readonly' ? { ...file, backing: 'download' } : file);
  }
  let merged: WorkspaceState = { ...state, folders: allFolders, files: [...state.files, ...added] };
  if (folders.length > 0) {
    // The project replaces the examples in the tab row (I3).
    const isExample = (id: string) => merged.files.find((f) => f.id === id)?.origin === 'example';
    const openTabs = merged.openTabs.filter((id) => !isExample(id));
    const open = merged.openFileId;
    const openFileId = open !== null && isExample(open) ? null : open;
    merged = { ...merged, openTabs, openFileId };
  }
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
  const plan = planRestore(loaded);
  store.update((s) => mergeLoaded(s, ctrl, plan.kept));
  await purgeStale(persistence, plan);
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

// Handles worth storing: those of open folders.
function liveHandleIds(state: WorkspaceState): Set<string> {
  const live = new Set<string>(state.folders.map((f) => f.id));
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

  function finish(failed: boolean): void {
    store.update((state) => {
      // A successful browser autosave only resolves its own failure. It must
      // not dismiss a disk-save error or a notice from another workspace action.
      if (!failed && state.notice !== SAVE_FAILED_NOTICE) return state;
      const notice = failed ? SAVE_FAILED_NOTICE : null;
      return state.notice === notice ? state : { ...state, notice };
    });
  }

  async function writePending(): Promise<void> {
    const state = store.getState();
    const current = new Map(state.files.filter(isPersistable).map((f) => [f.id, f]));
    let failed = false;
    for (const [id, file] of current) {
      if (written.get(id) === signature(file)) continue;
      const result = await persistence.saveFile(file);
      if (result.ok) {
        written.set(id, signature(file));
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
    finish(failed);
  }

  function flush(): Promise<void> {
    disarm();
    chain = chain.then(writePending).catch((error: unknown) => {
      console.error('Autosave failed', error);
      finish(true);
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
