// Pure state transitions for the file list and editor tabs: open, create, close, delete, rename,
// example copy. The active tab is the only run source; each inactive tab keeps its run parked.
import type { Controller } from '../session.ts';
import type { ParkedRun, WorkspaceFile, WorkspaceState } from '../types.ts';
import { NEW_FILE_TEMPLATE } from './new-file-template.ts';

export type FileOpResult = { ok: true } | { ok: false; reason: string };

const USER_ID_PREFIX = 'user:';

export function nextUserId(files: readonly WorkspaceFile[]): string {
  let max = 0;
  for (const file of files) {
    if (!file.id.startsWith(USER_ID_PREFIX)) continue;
    const n = Number(file.id.slice(USER_ID_PREFIX.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${USER_ID_PREFIX}${max + 1}`;
}

function nameTaken(files: readonly WorkspaceFile[], origin: string, name: string): boolean {
  return files.some((f) => f.origin === origin && f.name === name);
}

// "untitled-1.c", "untitled-2.c", ... the smallest free number among user files.
export function newFileName(files: readonly WorkspaceFile[]): string {
  let n = 1;
  while (nameTaken(files, 'user', `untitled-${n}.c`)) n += 1;
  return `untitled-${n}.c`;
}

// "leak.c" -> "leak (copy).c", then "leak (copy 2).c", ...
export function copyName(files: readonly WorkspaceFile[], exampleName: string): string {
  const dot = exampleName.lastIndexOf('.');
  const stem = dot > 0 ? exampleName.slice(0, dot) : exampleName;
  const ext = dot > 0 ? exampleName.slice(dot) : '';
  let candidate = `${stem} (copy)${ext}`;
  for (let n = 2; nameTaken(files, 'user', candidate); n += 1) {
    candidate = `${stem} (copy ${n})${ext}`;
  }
  return candidate;
}

// File name rule. Path containment checks (task 3.6) extend this one function.
export function checkFileName(name: string): string | null {
  if (name.length === 0) return 'The file name is empty.';
  if (/[\\/]/.test(name)) return 'The file name cannot contain "/" or "\\".';
  return null;
}

function findFile(state: WorkspaceState, id: string | null): WorkspaceFile | null {
  return state.files.find((f) => f.id === id) ?? null;
}

function runOf(state: WorkspaceState): ParkedRun {
  const { session, sourceError, breakpoints, cursor, output } = state;
  return { session, sourceError, breakpoints, cursor, output };
}

// A fresh run for a file: a new session from its text. A file that does not parse gets session
// null and keeps the parse error in sourceError. A header has no session.
function freshRun(file: WorkspaceFile | null, ctrl: Controller): ParkedRun {
  const base = { breakpoints: new Set<number>(), cursor: { line: 1, selection: null }, output: [] };
  if (file === null || file.kind !== 'c') return { ...base, session: null, sourceError: null };
  const created = ctrl.createSession(file.text);
  return created.ok
    ? { ...base, session: created.value, sourceError: null }
    : { ...base, session: null, sourceError: created.error };
}

// Makes `id` the active tab. The run of the tab being left is parked so switching back shows
// it where it was; a tab without a parked run starts a fresh run from its text.
// keepCurrent false drops the current run instead of parking it (the tab is closing).
function activate(
  state: WorkspaceState,
  ctrl: Controller,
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
  const run = (nextId !== null && parked.get(nextId)) || freshRun(file, ctrl);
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

// Opens `id` in a tab and makes it active. Opening an example that already has a user copy
// opens the copy, so edits are never lost.
export function openFileById(state: WorkspaceState, ctrl: Controller, id: string): WorkspaceState {
  const file = findFile(state, id);
  if (file === null) return state;
  const copy =
    file.origin === 'example' ? state.files.find((f) => f.copyOfId === file.id) : undefined;
  const target = copy ?? file;
  const openTabs = withTab(state.openTabs, state.openFileId, target.id);
  const tabbed = openTabs === state.openTabs ? state : { ...state, openTabs };
  return activate(tabbed, ctrl, target.id);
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

export function createUserFile(state: WorkspaceState, ctrl: Controller): WorkspaceState {
  const file: WorkspaceFile = {
    id: nextUserId(state.files),
    name: newFileName(state.files),
    origin: 'user',
    kind: 'c',
    text: NEW_FILE_TEMPLATE,
    savedText: NEW_FILE_TEMPLATE,
    readOnly: false,
  };
  return openFileById({ ...state, files: [...state.files, file] }, ctrl, file.id);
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

export function checkDelete(state: WorkspaceState, id: string): FileOpResult {
  const file = findFile(state, id);
  if (file === null) return { ok: false, reason: 'The file does not exist.' };
  if (file.origin === 'example' || file.origin.startsWith('folder:') || file.readOnly) {
    return { ok: false, reason: 'This file cannot be deleted.' };
  }
  return { ok: true };
}

export function deleteFileState(
  state: WorkspaceState,
  ctrl: Controller,
  id: string,
): WorkspaceState {
  if (!checkDelete(state, id).ok) return state;
  return removeFilesState(state, ctrl, new Set([id]));
}

// A name without .c/.h gets the file's own extension. A different extension is rejected.
function resolveName(file: WorkspaceFile, requested: string): string {
  const name = requested.trim();
  return /\.[ch]$/.test(name) || name.length === 0 ? name : `${name}.${file.kind}`;
}

export function checkRename(state: WorkspaceState, id: string, requested: string): FileOpResult {
  const file = findFile(state, id);
  if (file === null) return { ok: false, reason: 'The file does not exist.' };
  if (file.origin !== 'user' || file.readOnly) {
    return { ok: false, reason: 'This file cannot be renamed.' };
  }
  const name = resolveName(file, requested);
  const invalid = checkFileName(name);
  if (invalid !== null) return { ok: false, reason: invalid };
  if (!name.endsWith(`.${file.kind}`)) {
    return { ok: false, reason: `The file must keep its .${file.kind} extension.` };
  }
  if (name !== file.name && nameTaken(state.files, file.origin, name)) {
    return { ok: false, reason: `A file named ${name} already exists.` };
  }
  return { ok: true };
}

export function renameFileState(
  state: WorkspaceState,
  id: string,
  requested: string,
): WorkspaceState {
  if (!checkRename(state, id, requested).ok) return state;
  const name = resolveName(findFile(state, id) as WorkspaceFile, requested);
  return { ...state, files: state.files.map((f) => (f.id === id ? { ...f, name } : f)) };
}

// Editing the open file. An example is never changed: the first edit creates a user copy that
// starts from the example text (savedText stays the original, so the copy is unsaved) and
// becomes the open file. The run session is kept, so Resume with edits works on the copy.
export function editOpenFileState(state: WorkspaceState, text: string): WorkspaceState {
  const file = findFile(state, state.openFileId);
  if (file === null || file.readOnly || file.text === text) return state;
  if (file.origin === 'example') {
    const copy: WorkspaceFile = {
      id: nextUserId(state.files),
      name: copyName(state.files, file.name),
      origin: 'user',
      kind: file.kind,
      text,
      savedText: file.text,
      readOnly: false,
      copyOfId: file.id,
    };
    const openTabs = state.openTabs.map((t) => (t === file.id ? copy.id : t));
    const debugFileId = state.debugFileId === file.id ? copy.id : state.debugFileId;
    const debugView = state.mode === 'debug' ? 'explore' : state.debugView;
    return { ...state, files: [...state.files, copy], openFileId: copy.id, openTabs, debugFileId, debugView };
  }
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
