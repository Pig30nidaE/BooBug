// Actions that change the run state. Panels call these instead of session.ts.
import type { Snapshot } from '../interp/types.ts';
import { peekNextLine } from '../interp/interpreter.ts';
import { type RewindBench, runRewindBench } from './bench.ts';
import { type LineEdit, mapBreakpoints, toggleBreakpoint } from './breakpoints.ts';
import { type Controller, createController, type Session } from './session.ts';
import {
  checkDelete,
  checkRename,
  closeOpenFileState,
  closeTabState,
  createUserFile,
  deleteFileState,
  editOpenFileState,
  type FileOpResult,
  markSavedState,
  moveTabState,
  openFileById,
  renameFileState,
  revertFileState,
} from './files/file-ops.ts';
import { setHandle } from './files/handles.ts';
import {
  type AddFolder,
  addFolderState,
  addLocalFileState,
  closeFolderState,
  mergeFolderScan,
  nextFolderId,
  nextLocalId,
  type ScannedEntry,
  updateFolderState,
} from './files/local-sources.ts';
import {
  applyNativeResult,
  entryFileFor,
  markNativeRunning,
  type NativeRunner,
  nativeRequest,
  wantsNative,
} from './native/native-run.ts';
import type { Store } from './store.ts';
import type { DebugView, FolderSource, SelectionTarget, WorkspaceFile, WorkspaceState } from './types.ts';

export type NewFolder = Omit<AddFolder, 'id'>;

export interface NewLocalFile {
  readonly name: string;
  readonly text: string;
}

// Writes disk-backed files. The platform layer (src/platform/) implements it with the
// File System Access API; tests use a fake.
export interface DiskBridge {
  // Writes the text to the file's handle on disk.
  write(file: WorkspaceFile): Promise<FileOpResult>;
  // Downloads the text (files without a handle).
  download(file: WorkspaceFile): void;
}

export interface SessionActions {
  // Enters debug mode for the active .c file (builds a fresh run session).
  startDebug(): void;
  // Leaves debug mode and returns to edit mode (keeps files, edits and breakpoints).
  stopDebug(): void;
  setDebugView(view: DebugView): void;
  toggleDebugView(): void;
  // Runs one statement; enters a user function call if the next statement is a call.
  stepIn(): void;
  // Runs until the next statement at the same or shallower call depth (or a breakpoint).
  stepOver(): void;
  // Runs until the current function returns to its caller (or a breakpoint / end).
  stepOut(): void;
  runToEnd(): void;
  reset(): void;
  resumeWithEdits(): void;
  select(step: number): void;
  // Runs until the next line to run has a breakpoint (always at least one step), or the end.
  continueRun(): void;
  toggleBreakpoint(line: number): void;
  // Moves breakpoints with an edit of the open file (old-text positions).
  applyLineEdits(edits: readonly LineEdit[]): void;
  // Reports the editor caret/selection, or (when jump is true) asks the editor to jump to `line`.
  setCursor(line: number, selection: SelectionTarget | null, jump?: boolean): void;
  // Editing an example makes a user copy and opens it. The example text never changes.
  editOpenFile(text: string): void;
  // Opens a file and rebuilds the run session from its text. Opening an example that has a
  // user copy opens the copy.
  openFile(id: string): void;
  createFile(): void;
  // Closes the active tab. The file and its edits stay in files; the tab to its right (else
  // left) becomes active.
  closeOpenFile(): void;
  closeTab(id: string): void;
  moveTab(id: string, to: number): void;
  // Throws away unsaved edits of a file (back to its saved or disk text).
  revertFile(id: string): void;
  // Saves one file: a user file goes to browser storage, a disk-backed file is written to
  // disk (or downloaded when it has no handle). Resolves when done.
  saveFile(id: string): Promise<FileOpResult>;
  // Adds an opened folder; `handle` is its directory handle (null for a fallback upload).
  addFolder(folder: NewFolder, handle: unknown): string;
  // Applies a fresh scan of a folder (null: no scan) and sets its access.
  refreshFolder(
    id: string,
    entries: readonly ScannedEntry[] | null,
    change: Partial<Pick<FolderSource, 'access' | 'notice'>>,
  ): void;
  closeFolder(id: string): void;
  // Adds a single disk file and opens it; `handle` is its file handle or null.
  addLocalFile(file: NewLocalFile, handle: unknown): string;
  setNotice(notice: string | null): void;
  // Compiles and records the open file on the native bridge (clang + lldb-dap).
  runNative(): Promise<void>;
  setNativeAvailable(available: boolean): void;
  // Replaces the active session (used by live interactive LLDB commands & tape re-entry).
  replaceSession(session: Session, debugFileId?: string): void;
  appendConsoleLine(line: string): void;
  clearConsole(): void;
  setRunConfig(config: { args?: string; stdin?: string }): void;
  deleteFile(id: string): FileOpResult;
  renameFile(id: string, name: string): FileOpResult;
  // Writes to storage now through the saver, which then marks the files saved. Without a
  // saver (tests) it only marks the open file saved.
  saveOpenFile(): void;
  benchmarkRewinds(show: (s: Snapshot) => void, count: number): RewindBench | null;
}

// Writes pending changes to storage now (autosave without the 500 ms wait).
export interface Saver {
  flush(): Promise<void>;
}

function sameSelection(a: SelectionTarget | null, b: SelectionTarget | null): boolean {
  if (a === b) return true;
  if (a === null || b === null || a.kind !== b.kind) return false;
  if (a.kind === 'variable' && b.kind === 'variable') return a.name === b.name;
  if (a.kind === 'heapBlock' && b.kind === 'heapBlock') return a.id === b.id;
  if (a.kind === 'stackFrame' && b.kind === 'stackFrame') return a.index === b.index;
  return false;
}

function isRunning(s: Session): boolean {
  return s.log[s.selected].status === 'running';
}

function callDepth(s: Session): number {
  return s.log[s.selected].frames.length;
}

// Resolves breakpoints for the file a snapshot is currently executing (supports multi-file runs).
function breakpointsForSnapshot(state: WorkspaceState, snap: Snapshot): ReadonlySet<number> {
  if (snap.file === undefined) return state.breakpoints;
  const active = openFile(state);
  if (active !== null && (active.path === snap.file || active.name === snap.file)) {
    return state.breakpoints;
  }
  const match = state.files.find(
    (f) =>
      (active === null || f.origin === active.origin) &&
      (f.path === snap.file || f.name === snap.file),
  );
  if (match === undefined) return state.breakpoints;
  return state.parked.get(match.id)?.breakpoints ?? new Set<number>();
}

function atBreakpoint(
  s: Session,
  hasBreakpoint: (snap: Snapshot, line: number) => boolean,
): boolean {
  const snap = s.log[s.selected];
  const at = peekNextLine(snap, s.program);
  return typeof at === 'number' && hasBreakpoint(snap, at);
}

export function atWorkspaceBreakpoint(state: WorkspaceState, session: Session): boolean {
  if (session.log[session.selected].status !== 'running') return false;
  return atBreakpoint(session, (snapshot, line) => breakpointsForSnapshot(state, snapshot).has(line));
}

// Steps until the next line to run holds a breakpoint. The first step always runs, so
// pressing it again at a breakpoint moves on.
export function continueTo(
  ctrl: Controller,
  s: Session,
  breakpoints: ReadonlySet<number> | ((snap: Snapshot, line: number) => boolean),
): Session {
  if (!isRunning(s)) return s;
  const check =
    typeof breakpoints === 'function' ? breakpoints : (_snap: Snapshot, line: number) => breakpoints.has(line);
  if (typeof breakpoints !== 'function' && breakpoints.size === 0) return ctrl.runToEnd(s);
  let cur = ctrl.advance(s);
  while (isRunning(cur)) {
    if (atBreakpoint(cur, check)) break;
    const next = ctrl.advance(cur);
    if (next === cur) break;
    cur = next;
  }
  return cur;
}

// Steps over a statement: if it enters a callee, runs until returning to the starting depth
// (or hitting a breakpoint inside the callee).
export function stepOverSession(
  ctrl: Controller,
  s: Session,
  hasBreakpoint: (snap: Snapshot, line: number) => boolean,
): Session {
  if (!isRunning(s)) return s;
  const startDepth = callDepth(s);
  let cur = ctrl.advance(s);
  while (isRunning(cur) && callDepth(cur) > startDepth && !atBreakpoint(cur, hasBreakpoint)) {
    const next = ctrl.advance(cur);
    if (next === cur) break;
    cur = next;
  }
  return cur;
}

// Steps out of the current function: runs until depth shrinks below the starting depth
// (or hitting a breakpoint / reaching program end).
export function stepOutSession(
  ctrl: Controller,
  s: Session,
  hasBreakpoint: (snap: Snapshot, line: number) => boolean,
): Session {
  if (!isRunning(s)) return s;
  const startDepth = callDepth(s);
  let cur = ctrl.advance(s);
  while (isRunning(cur) && callDepth(cur) >= startDepth && !atBreakpoint(cur, hasBreakpoint)) {
    const next = ctrl.advance(cur);
    if (next === cur) break;
    cur = next;
  }
  return cur;
}

export function openFile(state: WorkspaceState): WorkspaceFile | null {
  return state.files.find((f) => f.id === state.openFileId) ?? null;
}

// The active debug session while in debug mode, even if the user switched to another tab.
export function activeDebugSession(state: WorkspaceState): Session | null {
  if (state.mode !== 'debug' || state.debugFileId === null) return null;
  if (state.openFileId === state.debugFileId) return state.session;
  return state.parked.get(state.debugFileId)?.session ?? null;
}

function withSession(state: WorkspaceState, session: Session): WorkspaceState {
  return { ...state, session, sourceError: null };
}

export function createSessionActions(
  target: Store,
  ctrl: Controller = createController(),
  saver: Saver | null = null,
  disk: DiskBridge | null = null,
  nativeRunner: NativeRunner | null = null,
): SessionActions {
  async function runNative(): Promise<void> {
    if (nativeRunner === null) return;
    const state = target.getState();
    const active = state.files.find((f) => f.id === state.openFileId);
    if (active === undefined || active.kind !== 'c' || !state.native.available) return;
    const entry = entryFileFor(state, active);
    const request = nativeRequest(state, active);
    target.update((s) => markNativeRunning(s, active));
    let result: Awaited<ReturnType<NativeRunner['run']>>;
    try {
      result = await nativeRunner.run(request);
    } catch (error) {
      result = { ok: false, stage: 'bridge', message: error instanceof Error ? error.message : String(error) };
    }
    target.update((s) => applyNativeResult(s, active, entry.text, result));
  }

  function focusDebugFile(state: WorkspaceState): WorkspaceState {
    if (state.mode === 'debug' && state.debugFileId !== null && state.openFileId !== state.debugFileId) {
      return openFileById(state, ctrl, state.debugFileId);
    }
    return state;
  }

  function onSession(change: (session: Session) => Session): void {
    target.update((raw) => {
      const state = focusDebugFile(raw);
      if (state.session === null) return state;
      const next = change(state.session);
      return next === state.session && state === raw ? raw : { ...state, session: next };
    });
  }

  async function saveFile(id: string): Promise<FileOpResult> {
    const file = target.getState().files.find((f) => f.id === id);
    if (file === undefined) return { ok: false, reason: 'The file does not exist.' };
    if (file.backing === undefined) {
      if (file.origin !== 'user') return { ok: true };
      if (saver !== null) await saver.flush();
      else target.update((state) => markSavedState(state, id, file.text));
      return { ok: true };
    }
    if (disk === null) return { ok: false, reason: 'Saving to disk is not available.' };
    if (file.backing === 'download') {
      disk.download(file);
      target.update((state) => markSavedState(state, id, file.text));
      return { ok: true };
    }
    const result = await disk.write(file);
    target.update((state) =>
      result.ok
        ? markSavedState({ ...state, notice: null }, id, file.text)
        : { ...state, notice: `Could not write ${file.name} to disk: ${result.reason}` },
    );
    return result;
  }

  return {
    startDebug() {
      const current = target.getState();
      const file = openFile(current);
      if (file === null || file.kind !== 'c') return;
      target.update((state) => {
        const active = openFile(state);
        if (active === null || active.kind !== 'c') return state;
        const created = ctrl.createSession(active.text);
        if (created.ok) {
          return {
            ...state,
            mode: 'debug',
            debugView: 'play',
            debugFileId: active.id,
            session: created.value,
            sourceError: null,
          };
        }
        // When the local clang + lldb-dap bridge is available, do not surface TS-subset
        // parser errors (like `Unsupported character "&"`); the bridge will compile and
        // report real clang diagnostics instead.
        return {
          ...state,
          session: null,
          sourceError: state.native.available ? null : created.error,
        };
      });
    },
    stopDebug() {
      target.update((state) =>
        state.mode === 'edit' && state.debugFileId === null
          ? state
          : { ...state, mode: 'edit', debugView: 'play', debugFileId: null },
      );
    },
    setDebugView(view) {
      target.update((state) => (state.debugView === view ? state : { ...state, debugView: view }));
    },
    toggleDebugView() {
      target.update((state) => ({
        ...state,
        debugView: state.debugView === 'play' ? 'explore' : 'play',
      }));
    },
    stepIn: () => onSession((s) => ctrl.advance(s)),
    stepOver() {
      target.update((raw) => {
        const state = focusDebugFile(raw);
        if (state.session === null) return state;
        const next = stepOverSession(ctrl, state.session, (snap, line) =>
          breakpointsForSnapshot(state, snap).has(line),
        );
        return next === state.session && state === raw ? raw : { ...state, session: next };
      });
    },
    stepOut() {
      target.update((raw) => {
        const state = focusDebugFile(raw);
        if (state.session === null) return state;
        const next = stepOutSession(ctrl, state.session, (snap, line) =>
          breakpointsForSnapshot(state, snap).has(line),
        );
        return next === state.session && state === raw ? raw : { ...state, session: next };
      });
    },
    runToEnd: () => onSession((s) => ctrl.runToEnd(s)),
    select: (step) => onSession((s) => ctrl.select(s, step)),
    continueRun() {
      target.update((raw) => {
        const state = focusDebugFile(raw);
        if (state.session === null) return state;
        const hasAny =
          state.breakpoints.size > 0 ||
          [...state.parked.values()].some((p) => p.breakpoints.size > 0);
        const next = hasAny
          ? continueTo(ctrl, state.session, (snap, line) =>
              breakpointsForSnapshot(state, snap).has(line),
            )
          : ctrl.runToEnd(state.session);
        return next === state.session && state === raw ? raw : { ...state, session: next };
      });
    },
    toggleBreakpoint: (line) =>
      target.update((state) => ({ ...state, breakpoints: toggleBreakpoint(state.breakpoints, line) })),
    applyLineEdits: (edits) =>
      target.update((state) => {
        const breakpoints = mapBreakpoints(state.breakpoints, edits);
        return breakpoints === state.breakpoints ? state : { ...state, breakpoints };
      }),
    setCursor(line, selection, jump = selection?.kind === 'stackFrame') {
      target.update((state) => {
        if (!jump && state.cursor.line === line && sameSelection(state.cursor.selection, selection)) {
          return state;
        }
        const request = jump ? (state.cursor.request ?? 0) + 1 : state.cursor.request;
        return {
          ...state,
          cursor: request === undefined ? { line, selection } : { line, selection, request },
        };
      });
    },
    reset() {
      if (target.getState().session?.native) {
        void runNative();
        return;
      }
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
      // Real C the TS interpreter rejects runs on the bridge instead.
      if (wantsNative(target.getState())) void runNative();
    },
    resumeWithEdits() {
      if (target.getState().session?.native) {
        void runNative();
        return;
      }
      target.update((state) => {
        const file = openFile(state);
        if (file === null) return state;
        if (state.session === null) {
          const created = ctrl.createSession(file.text);
          return created.ok
            ? withSession(state, created.value)
            : { ...state, sourceError: created.error };
        }
        const result = ctrl.resume(state.session, file.text);
        return result.ok
          ? withSession(state, result.value.session)
          : { ...state, sourceError: result.error };
      });
      if (wantsNative(target.getState())) void runNative();
    },
    editOpenFile: (text) =>
      target.update((state) => {
        const next = editOpenFileState(state, text);
        if (next === state) return state;
        // Clear stale compile errors once the user edits the file in Edit mode.
        if (next.mode === 'edit' && next.native.fileId === next.openFileId && next.native.status === 'failed') {
          return {
            ...next,
            native: { ...next.native, status: 'idle', message: null, diagnostics: [] },
          };
        }
        return next;
      }),
    openFile: (id) => target.update((state) => openFileById(state, ctrl, id)),
    createFile: () => target.update((state) => createUserFile(state, ctrl)),
    closeOpenFile: () => target.update((state) => closeOpenFileState(state, ctrl)),
    closeTab: (id) => target.update((state) => closeTabState(state, ctrl, id)),
    moveTab: (id, to) => target.update((state) => moveTabState(state, id, to)),
    revertFile: (id) => target.update((state) => revertFileState(state, id)),
    saveFile,
    addFolder(folder, handle) {
      const id = nextFolderId(target.getState().folders);
      if (handle !== null) setHandle(id, handle);
      target.update((state) => addFolderState(state, ctrl, { ...folder, id }));
      return id;
    },
    refreshFolder(id, entries, change) {
      target.update((state) =>
        updateFolderState(
          entries === null ? state : mergeFolderScan(state, ctrl, id, entries),
          id,
          change,
        ),
      );
    },
    closeFolder: (id) => target.update((state) => closeFolderState(state, ctrl, id)),
    addLocalFile(file, handle) {
      const id = nextLocalId(target.getState().files);
      if (handle !== null) setHandle(id, handle);
      const backing = handle === null ? 'download' : 'handle';
      target.update((state) => addLocalFileState(state, ctrl, { ...file, id, backing }));
      return id;
    },
    runNative,
    setNativeAvailable: (available) =>
      target.update((state) =>
        state.native.available === available ? state : { ...state, native: { ...state.native, available } },
      ),
    replaceSession(session, debugFileId) {
      target.update((state) => ({
        ...state,
        mode: 'debug',
        debugFileId: debugFileId ?? state.debugFileId ?? state.openFileId,
        session,
        sourceError: null,
      }));
    },
    appendConsoleLine(line) {
      target.update((state) => ({ ...state, output: [...state.output, line] }));
    },
    clearConsole() {
      target.update((state) => (state.output.length === 0 ? state : { ...state, output: [] }));
    },
    setRunConfig(config) {
      target.update((state) => {
        const runArgs = config.args ?? state.runArgs;
        const runStdin = config.stdin ?? state.runStdin;
        if (runArgs === state.runArgs && runStdin === state.runStdin) return state;
        return { ...state, runArgs, runStdin };
      });
    },
    setNotice: (notice) =>
      target.update((state) => (state.notice === notice ? state : { ...state, notice })),
    deleteFile(id) {
      const verdict = checkDelete(target.getState(), id);
      if (verdict.ok) target.update((state) => deleteFileState(state, ctrl, id));
      return verdict;
    },
    renameFile(id, name) {
      const verdict = checkRename(target.getState(), id, name);
      if (verdict.ok) target.update((state) => renameFileState(state, id, name));
      return verdict;
    },
    saveOpenFile() {
      const id = target.getState().openFileId;
      if (id !== null) void saveFile(id);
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
