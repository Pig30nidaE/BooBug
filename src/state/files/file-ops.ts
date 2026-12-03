// Pure state transitions for the file list and editor tabs: open, close, move, edit. The active tab is the only run source; each inactive tab keeps its run parked.
import type { Controller } from '../session.ts';
import type { ParkedRun, WorkspaceFile, WorkspaceState } from '../types.ts';
import { isPathContained, isSourcePath } from './limit-entries.ts';

export type FileOpResult = { ok: true } | { ok: false; reason: string };

// File name rule.
export function checkFileName(name: string): string | null {
  if (name.length === 0) return 'The file name is empty.';
  if (/[\\/]/.test(name)) return 'The file name cannot contain "/" or "\\".';
  return null;
}

// Path of a new file in the project folder, relative to the folder. A name without .c/.h gets .c.
export function resolveNewFilePath(raw: string): { path: string } | { reason: string } {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return { reason: 'File name is empty.' };
  const path = /\.[ch]$/.test(trimmed) ? trimmed : `${trimmed}.c`;
  if (
    !isSourcePath(path) ||
    path.startsWith('/') ||
    path.includes('..') ||
    !isPathContained(path)
  ) {
    return { reason: 'Enter a valid relative .c or .h file path.' };
  }
  return { path };
}
function findFile(state: WorkspaceState, id: string | null): WorkspaceFile | null {
  return state.files.find((f) => f.id === id) ?? null;
}

function runOf(state: WorkspaceState): ParkedRun {
  const { session, sourceError, breakpoints, cursor, output } = state;
  return { session, sourceError, breakpoints, cursor, output };
}

// A fresh run for a file: nothing has run yet. C runs on clang + lldb-dap only, so there is no
// session until Start Debug.
function freshRun(): ParkedRun {
  return { breakpoints: new Set<number>(), cursor: { line: 1, selection: null }, output: [], session: null, sourceError: null };
}

// Makes `id` the active tab. The run of the tab being left is parked so switching back shows
// it where it was; a tab without a parked run starts a fresh run from its text.
// keepCurrent false drops the current run instead of parking it (the tab is closing).
function activate(
  state: WorkspaceState,
  _ctrl: Controller,
  id: string | null,
  keepCurrent = true,
): WorkspaceState {
  const file = findFile(state, id);
  const nextId = file === null ? null : file.id;
  if (nextId === state.openFileId) return state;
  const parked = new Map(state.parked);
  if (state.openFileId !== null) {
    if (keepCurrent && findFile(state, state.openFileId) !== null) {
      parked.set(state.openFileId, runOf(state));
    } else parked.delete(state.openFileId);
  }
  const run = (nextId !== null && parked.get(nextId)) || freshRun();
  if (nextId !== null) parked.delete(nextId);
  return { ...state, ...run, openFileId: nextId, parked };
}

// Adds a tab right after the active one (or at the end) unless it is already open.
function withTab(tabs: readonly string[], active: string | null, id: string): readonly string[] {
  if (tabs.includes(id)) return tabs;
  const at = active === null ? -1 : tabs.indexOf(active);
  if (at < 0) return [...tabs, id];
  return [...tabs.slice(0, at + 1), id, ...tabs.slice(at + 1)];
}

// Opens `id` in a tab and makes it active.
export function openFileById(state: WorkspaceState, ctrl: Controller, id: string): WorkspaceState {
  const file = findFile(state, id);
  if (file === null) return state;
  const openTabs = withTab(state.openTabs, state.openFileId, file.id);
  const tabbed = openTabs === state.openTabs ? state : { ...state, openTabs };
  return activate(tabbed, ctrl, file.id);
}

// Restores tabs saved last time. Unknown ids are dropped; the active tab falls back to the
// first tab.
export function restoreTabs(
  state: WorkspaceState,
  ctrl: Controller,
  tabs: readonly string[],
  active: string | null,
): WorkspaceState {
  const known = tabs.filter((id, i) => findFile(state, id) !== null && tabs.indexOf(id) === i);
  if (known.length === 0) return active === null ? state : openFileById(state, ctrl, active);
  const target = active !== null && known.includes(active) ? active : known[0];
  const switched = activate({ ...state, openTabs: known }, ctrl, target, false);
  return switched.openFileId === target ? switched : { ...switched, openTabs: known };
}

// The tab to show after `id` closes: the tab to its right, else the one to its left.
function neighborTab(tabs: readonly string[], id: string): string | null {
  const index = tabs.indexOf(id);
  if (index < 0) return null;
  return tabs[index + 1] ?? tabs[index - 1] ?? null;
}

// Closing a tab keeps the file and its edits in files; the explorer can open it again.
// Its parked run is dropped, so reopening starts a fresh run.
export function closeTabState(state: WorkspaceState, ctrl: Controller, id: string): WorkspaceState {
  if (!state.openTabs.includes(id)) return state;
  const openTabs = state.openTabs.filter((t) => t !== id);
  const parked = new Map(state.parked);
  parked.delete(id);
  const base = { ...state, openTabs, parked };
  if (state.openFileId !== id) {
    const exited = state.debugFileId === id ? { mode: 'edit' as const, debugFileId: null } : {};
    return { ...base, ...exited };
  }
  const exited = state.debugFileId === id ? { mode: 'edit' as const, debugFileId: null } : {};
  return activate({ ...base, ...exited }, ctrl, neighborTab(state.openTabs, id), false);
}

export function closeOpenFileState(state: WorkspaceState, ctrl: Controller): WorkspaceState {
  return state.openFileId === null ? state : closeTabState(state, ctrl, state.openFileId);
}

// Moves tab `id` to position `to` (index in the tab list after removal).
export function moveTabState(state: WorkspaceState, id: string, to: number): WorkspaceState {
  const from = state.openTabs.indexOf(id);
  if (from < 0) return state;
  const rest = state.openTabs.filter((t) => t !== id);
  const at = Math.max(0, Math.min(rest.length, to));
  const openTabs = [...rest.slice(0, at), id, ...rest.slice(at)];
  return openTabs.every((t, i) => t === state.openTabs[i]) ? state : { ...state, openTabs };
}

// Removes files from the workspace and closes their tabs.
export function removeFilesState(
  state: WorkspaceState,
  ctrl: Controller,
  ids: ReadonlySet<string>,
): WorkspaceState {
  let next = state;
  for (const id of state.openTabs) if (ids.has(id) && id !== state.openFileId) {
    next = closeTabState(next, ctrl, id);
  }
  if (state.openFileId !== null && ids.has(state.openFileId)) {
    next = closeTabState(next, ctrl, state.openFileId);
  }
  return { ...next, files: next.files.filter((f) => !ids.has(f.id)) };
}

// Throws away unsaved edits: the text goes back to the last saved (or disk) text.
export function revertFileState(state: WorkspaceState, id: string): WorkspaceState {
  const file = findFile(state, id);
  if (file === null || file.text === file.savedText) return state;
  return { ...state, files: state.files.map((f) => (f.id === id ? { ...f, text: f.savedText } : f)) };
}

// Marks `text` as saved (written to disk or downloaded). Text typed since stays unsaved.
export function markSavedState(state: WorkspaceState, id: string, text: string): WorkspaceState {
  const file = findFile(state, id);
  if (file === null || file.savedText === text) return state;
  return { ...state, files: state.files.map((f) => (f.id === id ? { ...f, savedText: text } : f)) };
}

// Editing the open file. A read-only file (an example) is never changed.
export function editOpenFileState(state: WorkspaceState, text: string): WorkspaceState {
  const file = findFile(state, state.openFileId);
  if (file === null || file.readOnly || file.text === text) return state;
  const debugView = state.mode === 'debug' ? 'explore' : state.debugView;
  const clearStaleError =
    state.native.status === 'failed' || state.sourceError !== null;
  const native = clearStaleError
    ? {
        ...state.native,
        status: state.native.status === 'failed' ? ('idle' as const) : state.native.status,
        message: state.native.status === 'failed' ? null : state.native.message,
        diagnostics: state.native.diagnostics.filter(
          (d) => d.file !== undefined && d.file !== file.name && d.file !== (file.path ?? file.name),
        ),
      }
    : state.native;
  return {
    ...state,
    debugView,
    native,
    ...(state.mode === 'edit' && state.sourceError !== null ? { sourceError: null } : {}),
    files: state.files.map((f) => (f.id === file.id ? { ...f, text } : f)),
  };
}
