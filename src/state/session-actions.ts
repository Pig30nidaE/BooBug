// Actions that change the run state. Panels call these instead of session.ts.
import type { Snapshot } from '../interp/types.ts';
import { peekNextLine } from '../interp/interpreter.ts';
import { type RewindBench, runRewindBench } from './bench.ts';
import { type LineEdit, mapBreakpoints, toggleBreakpoint } from './breakpoints.ts';
import { type Controller, createController, type Session } from './session.ts';
import { describeExecutionBeat } from './manor-execution.ts';
import { acceptedSource } from './source-history.ts';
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
  captureNativeSources,
  entryFileFor,
  markNativeRunning,
  type NativeRunner,
  nativeRequest,
  projectRevision,
} from './native/native-run.ts';
import type { Store } from './store.ts';
import { findResumeStep, resumePoint, sessionMatchesCode } from './flow.ts';
import type {
  DebugView, FlowResume, FlowSpeed, FolderSource, SelectionTarget, WorkspaceFile, WorkspaceState,
} from './types.ts';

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
  // Starts flow mode on the open .c file: records it on the bridge, or goes on from where the
  // last flow stopped (in a new recording when the code changed since).
  startFlow(): Promise<void>;
  // Leaves flow mode for edit mode at the current step and remembers it for startFlow.
  stopFlow(): void;
  setFlowSpeed(speed: FlowSpeed): void;
  // Runs one statement; enters a user function call if the next statement is a call.
  stepIn(): void;
  // Moves through unchanged observations without discarding any recorded snapshots.
  nextChange(): void;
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

export function nextChangeSession(
  ctrl: Controller,
  session: Session,
  hasBreakpoint: (snapshot: Snapshot, line: number) => boolean,
): Session {
  let current = session;
  while (isRunning(current)) {
    const previous = current.log[current.selected];
    const next = current.selected < current.log.length - 1
      ? ctrl.select(current, current.selected + 1) : ctrl.advance(current);
    if (next === current) break;
    current = next;
    const snapshot = current.log[current.selected];
    if (snapshot.status !== 'running' || atBreakpoint(current, hasBreakpoint)) break;
    const beat = describeExecutionBeat(previous, snapshot, current.program);
    if (beat !== null && (beat.kind !== 'line' || beat.changes.length > 0)) break;
  }
  return current;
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


// Flow mode → edit mode at the current step, remembering it for the next START.
export function stopFlowState(state: WorkspaceState): WorkspaceState {
  if (state.mode !== 'flow') return state;
  const fileId = state.debugFileId ?? state.openFileId;
  const session = fileId === state.openFileId
    ? state.session : (state.parked.get(fileId ?? '')?.session ?? null);
  const flowResume = session !== null && fileId !== null ? resumePoint(session, fileId) : null;
  return { ...state, mode: 'edit', debugView: 'play', debugFileId: null, flowResume };
}

const NO_BRIDGE =
  'C runs on clang + lldb-dap. Start BooBug with `pnpm dev` on a computer with clang and lldb-dap installed.';

// Forget an obsolete response. The bridge's native process may still finish its recording.
function withoutPendingNative(state: WorkspaceState): WorkspaceState {
  return state.native.status === 'running'
    ? { ...state, native: { ...state.native, status: 'idle', message: null } } : state;
}

export function createSessionActions(
  target: Store,
  ctrl: Controller = createController(),
  saver: Saver | null = null,
  disk: DiskBridge | null = null,
  nativeRunner: NativeRunner | null = null,
): SessionActions {
  let latestNativeRequest = 0;
  function runNative(): Promise<void> {
    return record('debug');
  }

  async function record(startMode: 'debug' | 'flow'): Promise<void> {
    if (nativeRunner === null) return;
    const state = target.getState();
    const active = state.files.find((f) => f.id === state.openFileId);
    if (active === undefined || !state.native.available) return;
    const entry = entryFileFor(state, active);
    if (entry.kind !== 'c') return;
    const sources = captureNativeSources(state, entry);
    const request = nativeRequest(state, active);
    const revision = projectRevision(state, active);
    const requestId = ++latestNativeRequest;
    target.update((s) => markNativeRunning(s, active));
    let result: Awaited<ReturnType<NativeRunner['run']>>;
    try {
      result = await nativeRunner.run(request);
    } catch (error) {
      result = { ok: false, stage: 'bridge', message: error instanceof Error ? error.message : String(error) };
    }
    target.update((s) => {
      if (requestId !== latestNativeRequest) return s;
      const currentFile = s.files.find(file => file.id === active.id);
      if (currentFile === undefined || projectRevision(s, currentFile) !== revision) {
        return { ...s, native: { ...s.native, status: 'failed',
          message: 'Source changed during recording. Apply again to record this draft.' } };
      }
      const next = applyNativeResult(s, active, entry, result, sources, startMode);
      // A flow follows the run in its entry file (main), so that file becomes the open tab.
      return next.mode === 'flow' && next.debugFileId !== null && next.debugFileId !== next.openFileId
        ? openFileById(next, ctrl, next.debugFileId) : next;
    });
  }

  // The stop to go on from for this file (an edited example is its user copy).
  function resumeFor(state: WorkspaceState, file: WorkspaceFile): FlowResume | null {
    const resume = state.flowResume;
    if (resume === null) return null;
    return file.id === resume.fileId || file.copyOfId === resume.fileId ? resume : null;
  }

  async function startFlow(): Promise<void> {
    const state = target.getState();
    const active = openFile(state);
    if (state.mode !== 'edit' || active === null || active.kind !== 'c' || !state.native.available) return;
    if (state.native.status === 'running') return;
    const resume = resumeFor(state, active);
    if (resume !== null && state.session?.native === true && state.session.source === resume.source &&
        sessionMatchesCode(state)) {
      // Same code: go on in the same recording from the stopped step.
      target.update((s) => ({ ...s, mode: 'flow', debugView: 'play', debugFileId: active.id, flowResume: null }));
      return;
    }
    await record('flow');
    if (resume === null) return;
    target.update((s) => {
      if (s.mode !== 'flow' || s.session === null) return s;
      const found = findResumeStep(s.session, resume);
      const session = ctrl.select(s.session, found.step);
      const output = found.exact
        ? s.output
        : [...s.output, `Flow: the edited code does not reach ${resume.fn}() line ${resume.line} ` +
            `the same way, so it goes on from step ${found.step}.`];
      return { ...s, session, output };
    });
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
      latestNativeRequest++;
      target.update((raw) => {
        const state = withoutPendingNative(raw);
        const active = openFile(state);
        if (active === null || active.kind !== 'c') return state;
        // C runs on clang + lldb-dap only: the app starts live LLDB. Without the bridge there is
        // nothing to run it with, so say so instead.
        if (state.native.available) return state;
        return { ...state, output: [...state.output, NO_BRIDGE] };
      });
    },
    stopDebug() {
      latestNativeRequest++;
      target.update((raw) => {
        const state = withoutPendingNative(raw);
        return state.mode === 'edit' && state.debugFileId === null
          ? state
          : { ...state, mode: 'edit', debugView: 'play', debugFileId: null };
      });
    },
    startFlow,
    stopFlow: () => target.update(stopFlowState),
    setFlowSpeed(speed) {
      target.update((state) => (state.flowSpeed === speed ? state : { ...state, flowSpeed: speed }));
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
    nextChange() {
      target.update((raw) => {
        const state = focusDebugFile(raw);
        if (state.session === null) return state;
        const next = nextChangeSession(ctrl, state.session, (snap, line) =>
          breakpointsForSnapshot(state, snap).has(line),
        );
        return next === state.session && state === raw ? raw : { ...state, session: next };
      });
    },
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
      latestNativeRequest++;
      if (target.getState().native.available) void runNative();
    },
    resumeWithEdits() {
      latestNativeRequest++;
      // An edited program is compiled and run again from the beginning on clang + lldb-dap.
      if (target.getState().native.available) void runNative();
    },
    editOpenFile: (text) =>
      target.update((raw) => {
        // Editing while a flow plays stops it there, so START goes on after the edit.
        const state = raw.openFileId === raw.debugFileId ? stopFlowState(raw) : raw;
        const next = editOpenFileState(state, text);
        const file = openFile(next);
        const restoredSource = file !== null && file.text === acceptedSource(next, file);
        const clearSourceError = restoredSource && next.sourceError !== null;
        // Discarding a failed draft restores the accepted trace, including its clean source state.
        const clearNativeError = (next !== state && next.mode === 'edit' || restoredSource) &&
          next.native.fileId === next.openFileId && next.native.status === 'failed';
        // The same text changes nothing (and does not stop a flow).
        if (!clearSourceError && !clearNativeError) return next === state ? raw : next;
        return { ...next,
          sourceError: clearSourceError ? null : next.sourceError,
          native: clearNativeError
            ? { ...next.native, status: 'idle', message: null, diagnostics: [] } : next.native,
        };
      }),
    // Opening another tab stops a flow first, so the flow never steps another file's run.
    openFile: (id) =>
      target.update((state) =>
        openFileById(id === state.openFileId ? state : stopFlowState(state), ctrl, id),
      ),
    createFile: () => target.update((state) => createUserFile(stopFlowState(state), ctrl)),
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
    // When the bridge connects, interpreter sessions and interpreter errors made before it (on
    // restore, or for tabs opened meanwhile) are dropped while editing; C runs on LLDB from now on.
    setNativeAvailable: (available) =>
      target.update((state) => {
        if (state.native.available === available) return state;
        const native = { ...state.native, available };
        if (!available || state.mode !== 'edit') return { ...state, native };
        const parked = new Map(state.parked);
        for (const [id, run] of parked) {
          if (run.session?.native !== true) parked.set(id, { ...run, session: null, sourceError: null });
        }
        const keep = state.session?.native === true;
        return {
          ...state,
          native,
          parked,
          session: keep ? state.session : null,
          sourceError: keep ? state.sourceError : null,
        };
      }),
    replaceSession(session, debugFileId) {
      target.update((state) => {
        const entryId = debugFileId ?? state.debugFileId ?? state.openFileId;
        if (entryId !== null && entryId !== state.openFileId) {
          const parked = new Map(state.parked);
          const previous = parked.get(entryId);
          parked.set(entryId, { session, sourceError: null,
            breakpoints: previous?.breakpoints ?? new Set<number>(),
            cursor: previous?.cursor ?? { line: 1, selection: null }, output: previous?.output ?? [],
          });
          return { ...state, mode: 'debug', debugFileId: entryId, parked, flowResume: null,
            openTabs: state.openTabs.includes(entryId) ? state.openTabs : [...state.openTabs, entryId],
            sourceError: null };
        }
        return { ...state, mode: 'debug', debugFileId: entryId, flowResume: null, session, sourceError: null };
      });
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
