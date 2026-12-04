import {
  type CSSProperties,
  type DragEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import { DEMO_INSTALL_URL, DEMO_REPO_URL } from './demo/source.ts';
import type { RewindBench } from './state/bench.ts';
import { CloseDialog } from './panels/editor/close-dialog.tsx';
import { ConsolePanel } from './panels/console/console.tsx';
import { type TerminalBridge, TerminalPanel } from './panels/terminal/terminal-panel.tsx';
import { Editor, type EditorStatus, type ManorAim } from './panels/editor/editor.tsx';
import { EditorTabs, isTabDrag } from './panels/editor/editor-tabs.tsx';
import { CodingWorkbench } from './panels/editor/coding-workbench.tsx';
import type { PlaybackRate } from './state/manor-presentation.ts';
import { HelpModal } from './panels/help/help.tsx';
import {
  connectProjectSwitch,
  createFileInFolder,
  deleteFileInFolder,
  downloadText,
  openDropped,
  openFolder,
  reconnectFolder,
} from './platform/local-files.ts';
import {
  checkBridge, checkSyntax, sendLiveLldbCommand, startLiveLldb, stopLiveLldb,
  searchSystemHeaders,
} from './platform/bridge.ts';
import { connectTerminal, terminalBridge } from './platform/terminal-client.ts';
import { matchDebuggerShortcut } from './panels/toolbar/shortcuts.ts';
import { Explorer } from './panels/explorer/explorer.tsx';
import { Notebook } from './panels/notebook/notebook.tsx';
import { peekNextLine } from './interp/interpreter.ts';
import { ManorPlay } from './game/manor-play.tsx';
import type { ManorPlayHandle } from './game/manor-play.tsx';
import type { RoomSource } from './game/room-plan.ts';
import type { ManorAimTarget } from './game/manor-world.ts';
import {
  CODE_SNIPPETS, deleteStatementAt, deletionRange, insertionPoint, insertSnippetAfter, replaceLineAt,
  unwrapBlockAt, unwrapPlan, wrapSegmentsAfter,
  wrapStatementsAfter,
  type CodeMutation,
} from './game/code-patch.ts';
import {
  type CodeHistory, EMPTY_HISTORY, recordEdit, redoEdit, type Step, undoEdit,
} from './state/code-history.ts';
import { firstChangedLine, type Session } from './state/session.ts';
import {
  type ManorCue,
  type ManorWatch,
  manorPatchCue,
  manorStepCue,
  watchedValue,
} from './state/manor-cue.ts';
import { actions, store } from './state/app-store.ts';
import { describeExecutionBeat } from './state/manor-execution.ts';
import { debugSourceLines, frameDebugInstruction, nextDebugInstruction } from './state/manor-debug.ts';
import { manorPresentation, orderProjectRooms, projectRoomPurposes } from './state/manor-rooms.ts';
import type { ExecutionBeat } from './state/manor-execution.ts';
import { changedLines, frameLine } from './state/changed-lines.ts';
import { openFileNotice } from './state/files/explorer-model.ts';
import { projectFolder } from './state/files/local-sources.ts';
import { KEY } from './state/keys.ts';
import { appendLiveSteps, functionsOf, liveNativeSession } from './state/native/to-session.ts';
import {
  applyNativeResult, applySyntaxCheck, captureNativeSources, checkRequest, entryFileFor,
  markNativeRunning, nativeRequest, projectPath, projectRevision,
} from './state/native/native-run.ts';
import type { LiveCommand, LiveReenterTarget, WorkingFolder } from './state/native/protocol.ts';
import {
  consoleLinesForValue, type EditContext, READ_ONLY_TITLE, type SetValueCommand,
} from './state/value-edit.ts';
import { consoleLineForWrite, type WriteMemoryCommand } from './state/mem-edit.ts';
import {
  buildProjectIndex,
  projectFileByPath,
  projectFilesOf,
  symbolAtCursor,
  symbolByRoom,
} from './state/project.ts';
import { activeDebugSession, atWorkspaceBreakpoint, executionFile, executionRun, openFile } from './state/session-actions.ts';
import { acceptedSource, hasUnappliedEdits } from './state/source-history.ts';
import {
  type FunctionFile, type FunctionSpec, functionHeader, functionSpecError, insertFunction,
} from './state/function-create.ts';
import {
  addInclude, includeError, includeLine, includesOf, type IncludeTarget, removeInclude,
} from './state/include-add.ts';
import type { Diagnostic, WorkspaceFile, WorkspaceState } from './state/types.ts';
import { FLOW_MIN_PAUSE_MS, FLOW_STEP_MS, reenterStepFor, sessionMatchesCode } from './state/flow.ts';
import type { Snapshot, SourceError } from './interp/types.ts';
import type { ValueView } from './panels/editor/decorations/value-widgets.ts';
import { functionRange, notExecutedLines } from './state/executed-lines.ts';
import { icons } from './shell/icons.tsx';
import { matchInspectorShortcut } from './shell/inspector-shortcut.ts';
import { isTextEntryTarget } from './shell/key-target.ts';
import {
  clampDockWidth,
  clampTimelineHeight,
  dockWidthForDebugView,
  type Layout,
  type PanelName,
} from './shell/layout.ts';
import {
  type FlowControls, Rail, ResizeHandle, type RunControls, TopBar, useLayout,
} from './shell/shell-parts.tsx';
import { Timeline } from './panels/timeline/timeline.tsx';
import { buildEvents, liveHeapBytes } from './state/timeline-events.ts';

const DEMO = import.meta.env.MODE === 'demo';
const BENCH_COUNT = 100;
const ZOOM_STEPS = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5];
const ALL_PANELS: ReadonlySet<PanelName> = new Set(['files', 'code', 'inspector', 'console', 'timeline']);
const FILES_ONLY: ReadonlySet<PanelName> = new Set(['files']);

// Closing a tab: a file whose edits are not on disk asks first (save, discard, cancel).
// Other files close at once; their edits stay in the workspace (user files are autosaved).

const TERMINAL_BRIDGE: TerminalBridge = { connect: connectTerminal, ...terminalBridge };

function needsCloseQuestion(file: WorkspaceFile | undefined): file is WorkspaceFile {
  return file !== undefined && file.backing !== undefined && file.text !== file.savedText;
}

function folderNameOf(state: WorkspaceState, origin: string): string {
  return state.folders.find((f) => `folder:${f.id}` === origin)?.name ?? 'folder';
}

// New files can be created only while the project folder is writable.
function projectIsWritable(state: WorkspaceState): boolean {
  return projectFolder(state)?.access === 'readwrite';
}
// Asks for a name like the Explorer does, then creates the file in the project folder.
function newProjectFile(): void {
  const folder = projectFolder(store.getState());
  if (folder === null || folder.access !== 'readwrite') return;
  const name = window.prompt(`New file in "${folder.name}" (e.g. helper.c or defs.h):`);
  if (name === null) return;
  void createFileInFolder(folder.id, name).then((result) => {
    if (!result.ok) actions.setNotice(result.reason);
  });
}
export function App() {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const { layout, toggle, set: setLayout } = useLayout();
  const [closing, setClosing] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const file = openFile(state);
  // Closing the final editor tab must not unmount the workbench (which owns live LLDB).
  const pendingFile = state.native.status === 'running'
    ? state.files.find(item => item.id === state.native.fileId) ?? null : null;
  const contextFile = file ?? executionFile(state) ?? pendingFile;

  // Global F1 shortcut toggles the Help & Shortcuts modal (requirement 9.1).
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.key === KEY.F1) {
        e.preventDefault();
        setHelpOpen((open) => !open);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // I toggles the Inspector through the same path as the rail button (requirement 10).
  // Refs keep the listener from reading a stale layout or panel set.
  const available = contextFile === null ? FILES_ONLY : ALL_PANELS;
  const availableRef = useRef(available);
  availableRef.current = available;
  const layoutRef = useRef(layout);
  layoutRef.current = layout;
  const toggleRef = useRef(toggle);
  toggleRef.current = toggle;
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      if (e.defaultPrevented) return;
      const inTextEntry = isTextEntryTarget(e.target);
      if (!matchInspectorShortcut(e, inTextEntry, availableRef.current.has('inspector'))) return;
      e.preventDefault();
      // Move focus to the rail button before the card goes away, so it does not fall to body.
      const card = document.querySelector('[data-testid="inspector"]');
      if (layoutRef.current.inspector && card?.contains(document.activeElement)) {
        document.querySelector<HTMLElement>('.railbar [data-panel="inspector"]')?.focus();
      }
      toggleRef.current('inspector');
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const requestClose = useCallback((id: string | null) => {
    if (id === null) return;
    const target = store.getState().files.find((f) => f.id === id);
    if (needsCloseQuestion(target)) setClosing(id);
    else actions.closeTab(id);
  }, []);

  // No "leave site?" question on reload: edits not written to disk are kept in browser storage
  // and come back after a reload (state/files/persistence.ts).

  // Only an idle, empty workspace needs to force the explorer open.
  const explorer =
    layout.files || contextFile === null ? (
      <FilesPanel state={state} onClose={() => toggle('files')} onOpen={id => {
        actions.openFile(id);
        if (!layout.code) toggle('code');
      }} />
    ) : null;
  const frame = { layout, onToggle: toggle, explorer, onOpenHelp: () => setHelpOpen(true) };
  const pane = (props: Omit<EditorPaneProps, 'state' | 'file' | 'onRequestClose'>) =>
    file === null ? null : (
      <EditorPane state={state} file={file} onRequestClose={requestClose} {...props} />
    );

  const activeSession = executionRun(state).session;

  let body: ReactNode;
  if (contextFile === null) body = <EmptyWorkspace state={state} frame={frame} />;
  else {
    body = (
      <Workbench
        state={state}
        session={activeSession}
        file={contextFile}
        frame={frame}
        onResize={setLayout}
        pane={pane}
      />
    );
  }

  const closingFile = state.files.find((f) => f.id === closing);

  function isFileDrag(e: DragEvent): boolean {
    const types = [...e.dataTransfer.types];
    return types.includes('Files') && !isTabDrag(types);
  }

  return (
    <div
      className="drop-root"
      onDragOver={(e) => {
        if (!isFileDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'copy';
        setDropping(true);
      }}
      onDragLeave={(e) => {
        if (e.relatedTarget === null || !e.currentTarget.contains(e.relatedTarget as Node)) {
          setDropping(false);
        }
      }}
      onDrop={(e) => {
        setDropping(false);
        if (!isFileDrag(e)) return;
        e.preventDefault();
        void openDropped(e.dataTransfer);
      }}
    >
      {body}
      {dropping && (
        <div className="drop-overlay">
          <div className="drop-card">
            <span className="pixel">{DEMO ? 'Files are not opened in the demo' : 'Drop to open'}</span>
            <span>{DEMO ? 'Install BooBug to use your own projects.' : 'Drop a folder to open it as the project'}</span>
          </div>
        </div>
      )}
      {closingFile !== undefined && (
        <CloseDialog
          file={closingFile}
          onCancel={() => setClosing(null)}
          onDiscard={() => {
            setClosing(null);
            actions.revertFile(closingFile.id);
            actions.closeTab(closingFile.id);
          }}
          onSave={() => {
            setClosing(null);
            void actions.saveFile(closingFile.id).then((result) => {
              if (result.ok) actions.closeTab(closingFile.id);
            });
          }}
        />
      )}
      {helpOpen && (
        <HelpModal nativeAvailable={state.native.available} onClose={() => setHelpOpen(false)} />
      )}
    </div>
  );
}

function StorageNotice({ notice }: { notice: string | null }) {
  if (notice === null) return null;
  return (
    <div className="toast notice closable" role="status" data-testid="storage-notice">
      <span>{notice}</span>
      <button
        type="button"
        className="btn-icon"
        title="Dismiss"
        onClick={() => actions.setNotice(null)}
      >
        ×
      </button>
    </div>
  );
}

interface FrameProps {
  layout: Layout;
  onToggle(name: PanelName): void;
  explorer: ReactNode;
  onOpenHelp(): void;
}

// Top bar, rail, explorer, then the screen's own content.
function Frame({
  frame,
  available,
  topbar,
  children,
}: {
  frame: FrameProps;
  available: ReadonlySet<PanelName>;
  topbar: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className={DEMO ? 'shell demo-shell' : 'shell'}>
      {topbar}
      {DEMO && (
        <aside className="demo-banner" aria-label="Browser demo">
          <div className="demo-guide">
            <div className="demo-guide-header">
              <strong>Browser demo</strong>
              <button type="button" onClick={() => window.location.reload()}>Reset demo</button>
            </div>
            <p>Start Debug, add <code>free(cache);</code> to fix the leak, then Resume with edits.</p>
            <p className="demo-limit">Simulated execution; no compiler or local files.</p>
          </div>
          <div className="demo-install">
            <p>Want to debug your own local C files? Try the full app!</p>
            <div className="demo-actions">
              <a className="demo-install-link" href={DEMO_INSTALL_URL} target="_blank" rel="noopener noreferrer">Install BooBug</a>
              <a className="demo-star-link" href={DEMO_REPO_URL} target="_blank" rel="noopener noreferrer"><span aria-hidden="true">★</span> Please star us on GitHub</a>
            </div>
          </div>
        </aside>
      )}
      <div className="body">
        <Rail layout={frame.layout} onToggle={frame.onToggle} available={available} />
        {frame.explorer}
        {children}
      </div>
    </div>
  );
}

// Shown when no tab is open.
function EmptyWorkspace({ state, frame }: { state: WorkspaceState; frame: FrameProps }) {
  return (
    <Frame
      frame={frame}
      available={FILES_ONLY}
      topbar={
        <TopBar
          mode="edit"
          fileName={null}
          canDebug={false}
          onStartDebug={null}
          onOpenHelp={frame.onOpenHelp}
          run={null}
          onReset={null}
        />
      }
    >
      <div className="empty-ws">
        <div className="empty-ghost">👻</div>
        <div className="empty-title">No file is open</div>
        <div className="empty-actions">
          <button type="button" className="btn-chip" onClick={() => void openFolder()}>
            {DEMO ? 'Open sample…' : 'Open folder…'}
          </button>
        </div>
        <div className="empty-hint">
          {DEMO ? 'Reopen the in-memory sample project, or install BooBug to open your own files.' : 'Open a folder in Files, or drop a folder anywhere.'}
        </div>
        <StorageNotice notice={state.notice} />
      </div>
    </Frame>
  );
}

function FilesPanel({ state, onClose, onOpen }: {
  state: WorkspaceState; onClose: () => void; onOpen: (id: string) => void;
}) {
  return (
    <Explorer
      files={state.files}
      folders={state.folders}
      openFileId={state.openFileId}
      openTabs={state.openTabs}
      onOpen={onOpen}
      onClose={onClose}
      onOpenFolder={() => void openFolder()}
      onCreateInFolder={createFileInFolder}
      onDeleteInFolder={deleteFileInFolder}
      onCloseFolder={actions.closeFolder}
      onGrantAccess={(id) => void reconnectFolder(id, true)}
      onDownload={(f) => downloadText(f.name, f.text)}
    />
  );
}

interface EditorPaneProps {
  state: WorkspaceState;
  file: WorkspaceFile;
  highlightLine: number | null;
  highlightKind: 'next' | 'error';
  // Extra items at the right end of the tab bar.
  extra?: ReactNode;
  // Run view (Workbench only): lines not run yet, changed lines, line-end values, runtime error.
  notExecuted?: ReadonlySet<number> | null;
  changed?: ReadonlySet<number> | null;
  values?: ValueView | null;
  runtimeError?: SourceError | null;
  jumpTo?: { line: number; request: number } | null;
  followLine?: { line: number; request: number } | null;
  manorAim?: ManorAim | null;
  onRequestClose(id: string | null): void;
}

type PaneFactory = (props: Omit<EditorPaneProps, 'state' | 'file' | 'onRequestClose'>) => ReactNode;

// Tabs, then the editor of the active tab.
function EditorPane(props: EditorPaneProps) {
  const { state, file, highlightLine, highlightKind, extra, onRequestClose } = props;
  const { notExecuted = null, changed = null, values = null, runtimeError = null, jumpTo = null, followLine = null } = props;
  const { manorAim = null } = props;
  const [status, setStatus] = useState<EditorStatus>(() => ({
    line: 1,
    col: 1,
    selected: 0,
    lines: file.text.split('\n').length,
  }));
  // Recomputed on every edit; cheap enough to need no debounce (well within 500 ms).
  // Files run by clang + lldb-dap show clang's own messages (matched per file for multi-file projects).
  const fileRel = projectPath(file);
  const compiler = useMemo(
    () =>
      state.native.diagnostics.filter((d) =>
        d.file === undefined
          ? state.native.fileId === file.id
          : d.file === fileRel || d.file === file.name,
      ),
    [state.native.diagnostics, state.native.fileId, file.id, fileRel, file.name],
  );
  // clang reports every C file's problems (checked as you type). Nothing else checks C.
  const diagnostics = useMemo(() => {
    const found = file.kind !== 'c' ? [] : [...compiler];
    if (runtimeError === null) return found;
    const line = file.text.split('\n')[runtimeError.line - 1] ?? '';
    const indent = line.length - line.trimStart().length;
    const runtime: Diagnostic = {
      line: runtimeError.line,
      from: indent,
      to: line.trimEnd().length,
      severity: 'error',
      message: runtimeError.message,
      source: 'runtime',
    };
    return [...found, runtime];
  }, [file.kind, file.text, runtimeError, compiler]);
  const errorList = diagnostics.filter((d) => d.severity === 'error');
  const warningList = diagnostics.filter((d) => d.severity === 'warning');
  const errors = errorList.length;
  const warnings = warningList.length;
  const unsaved = file.text !== file.savedText;

  function jumpToDiagnostic(list: readonly Diagnostic[]): void {
    if (list.length === 0) return;
    const sorted = [...list].sort((a, b) => a.line - b.line);
    const next = sorted.find((d) => d.line > status.line) ?? sorted[0];
    actions.setCursor(next.line, null, true);
  }

  return (
    <>
      <div className="dock-head tabs-head">
        <EditorTabs
          files={state.files}
          openTabs={state.openTabs}
          activeId={state.openFileId}
          onSelect={actions.openFile}
          onClose={onRequestClose}
          onMove={actions.moveTab}
          onNew={newProjectFile}
          canCreate={projectIsWritable(state)}
          folderName={(origin) => folderNameOf(state, origin)}
        />
        <div className="group tabs-extra">
          {file.readOnly && <span className="badge gold">Read-only</span>}
          {errors > 0 && (
            <button
              type="button"
              className="badge badge-btn orange"
              title={`${errors} error(s) — click to jump`}
              onClick={() => jumpToDiagnostic(errorList)}
            >
              ✕ {errors}
            </button>
          )}
          {warnings > 0 && (
            <button
              type="button"
              className="badge badge-btn gold"
              title={`${warnings} warning(s) — click to jump`}
              onClick={() => jumpToDiagnostic(warningList)}
            >
              ⚠ {warnings}
            </button>
          )}
          {extra}
        </div>
      </div>
      <div className="editor-wrap">
        <Editor
          fileId={file.id}
          readOnly={file.readOnly}
          text={file.text}
          highlightLine={highlightLine}
          highlightKind={highlightKind}
          diagnostics={diagnostics}
          notExecuted={notExecuted}
          changedLines={changed}
          breakpoints={state.breakpoints}
          values={values}
          jumpTo={jumpTo}
          followLine={followLine}
          manorAim={manorAim}
          onCursor={actions.setCursor}
          onStatus={setStatus}
          onToggleBreakpoint={actions.toggleBreakpoint}
          onLineEdits={actions.applyLineEdits}
          onChange={actions.editOpenFile}
          onSave={actions.saveOpenFile}
          onNewFile={newProjectFile}
          onCloseFile={() => onRequestClose(store.getState().openFileId)}
          onOpenFolder={() => void openFolder()}
        />
      </div>
      <div className="editor-status" data-testid="editor-status">
        <span className="group">
          <span>
            Ln {status.line}, Col {status.col}
            {status.selected > 0 ? ` (${status.selected} sel)` : ''}
          </span>
          <span>2 spaces</span>
        </span>
        <span className="group">
          <span>
            {file.kind === 'h'
              ? 'C Header'
              : file.kind === 'c'
                ? 'C'
                : /\.md$/i.test(file.name) || /^readme/i.test(file.name)
                  ? 'Markdown'
                  : /makefile$/i.test(file.name) || /\.mk$/i.test(file.name)
                    ? 'Makefile'
                    : /\.json$/i.test(file.name)
                      ? 'JSON'
                      : 'Text'}
          </span>
          <span className={unsaved ? 'unsaved' : 'saved'}>{unsaved ? 'Unsaved' : 'Saved'}</span>
        </span>
      </div>
    </>
  );
}

interface WorkbenchProps {
  state: WorkspaceState;
  session: Session | null;
  file: WorkspaceFile;
  frame: FrameProps;
  onResize(change: Partial<Layout>): void;
  pane: PaneFactory;
}

// Result of one live LLDB command. `session` is null when nothing was appended or the live
// session changed while the command was in flight.
type LiveOutcome = { ok: true; session: Session | null } | { ok: false; message: string };
// An Inspector edit result: the new tail snapshot (null when the session changed meanwhile).
type EditOutcome = { ok: true; after: Snapshot | null } | { ok: false; message: string };

function idleSnapshot(room: string): Snapshot {
  return {
    step: 0,
    status: 'running',
    frames: [{ fn: room, vars: {}, cont: [], pending: null }],
    heap: [],
    nextBlockId: 1,
    returnValue: null,
    error: null,
  };
}

function Workbench({ state, session, file, frame, onResize, pane }: WorkbenchProps) {
  const { layout } = frame;
  const isDebug = state.mode === 'debug' && session !== null;
  // A flow follows a recorded run like debug play, without breakpoints or debug controls.
  const isFlow = state.mode === 'flow' && session !== null;
  const tracing = isDebug || isFlow;
  const editorOpen = state.openFileId !== null;
  const runFile = executionFile(state) ?? file;
  const runState = executionRun(state);
  const editorText = file.text;
  const sourceError = runState.sourceError;
  const headerNotice = editorOpen ? openFileNotice(file) : null;
  const native = state.native;
  const nativeHere = native.available && (native.fileId === runFile.id || native.fileId === state.openFileId);
  // With the bridge, clang checks the open C file 500 ms after typing stops, so the editor
  // shows clang's compile errors and warnings.
  useEffect(() => {
    if (!native.available || !editorOpen || file.kind !== 'c') return;
    const fileId = file.id;
    const text = file.text;
    const timer = window.setTimeout(() => {
      void checkSyntax(checkRequest(store.getState(), file)).then((result) => {
        if (result.ok) store.update((cur) => applySyntaxCheck(cur, fileId, text, result.diagnostics));
      });
    }, 500);
    return () => window.clearTimeout(timer);
  }, [native.available, editorOpen, file]);
  const compiling = native.available && native.status === 'running';
  const [lastRewindMs, setLastRewindMs] = useState<number | null>(null);
  const [bench, setBench] = useState<RewindBench | null>(null);
  const [zoomIndex, setZoomIndex] = useState(ZOOM_STEPS.indexOf(1));
  // Last step cue. Only the removed 2.5D call map drew it; the debug handlers still set it.
  const [, setCue] = useState<ManorCue | null>(null);
  const [execution, setExecution] = useState<{
    snapshot: Snapshot;
    beat: ExecutionBeat | null;
    selection: { kind: 'history' } | { kind: 'advance'; steps: number; animate: boolean };
  } | null>(null);
  const [animating, setAnimating] = useState(false);
  const [playbackRate, setPlaybackRate] = useState<PlaybackRate>(1);
  const [coding, setCoding] = useState<{
    fileId: string; room: string; name?: string; baseline: string;
  } | null>(null);
  const [muted, setMuted] = useState(true);
  const [watch, setWatch] = useState<ManorWatch | null>(null);
  const [liveId, setLiveId] = useState<string | null>(null);
  const [liveBusy, setLiveBusy] = useState(false);
  const [bottomTab, setBottomTab] = useState<'console' | 'terminal'>('console');
  // The project folder open now, described so the bridge can find it on disk for the shell.
  const workingFolder = useMemo<WorkingFolder | null>(() => {
    if (!runFile.origin.startsWith('folder:')) return null;
    const folder = state.folders.find((f) => `folder:${f.id}` === runFile.origin);
    if (folder === undefined) return null;
    const encoder = new TextEncoder();
    const files = state.files
      .filter((f) => f.origin === runFile.origin && f.path !== undefined)
      .sort((a, b) => (a.path ?? '').localeCompare(b.path ?? ''))
      .slice(0, 12)
      .map((f) => ({ path: f.path as string, size: encoder.encode(f.savedText).length }));
    return { name: folder.name, files };
  }, [runFile.origin, state.folders, state.files]);
  // The dev server allows the Shell terminal (BOOBUG_SHELL=1).
  const [shellAvailable, setShellAvailable] = useState(false);
  useEffect(() => {
    if (!state.native.available) return;
    void checkBridge().then((health) => setShellAvailable(health?.shell === true));
  }, [state.native.available]);
  const liveGeneration = useRef(0);
  const liveRequestBusy = useRef(false);
  const liveCommandBusy = useRef(false);
  const manorHandle = useRef<ManorPlayHandle | null>(null);
  const project = useMemo(() => buildProjectIndex(state, runFile), [state.files, state.folders, runFile]);
  const projectRef = useRef(project);
  const purposes = useMemo(() => projectRoomPurposes(project, state.files), [project, state.files]);
  const orderedRooms = useMemo(() => orderProjectRooms(project, state.files), [project, state.files]);
  const rooms = useMemo(() => {
    if (project.isFolder || !tracing) return orderedRooms;
    if (session !== null && session.program.functions.length > 0) {
      return orderedRooms.filter(name => session.program.functions.some(fn => fn.name === name));
    }
    return orderedRooms;
  }, [project, orderedRooms, tracing, session]);
  const roomSources = useMemo<RoomSource[]>(() => {
    const byId = new Map(state.files.map((f) => [f.id, f]));
    const out: RoomSource[] = [];
    for (const sym of project.symbols) {
      const srcFile = byId.get(sym.fileId);
      if (!srcFile) continue;
      const allLines = srcFile.text.split('\n');
      out.push({
        room: sym.room,
        fn: sym.fn,
        startLine: sym.line,
        endLine: sym.endLine,
        lines: allLines.slice(sym.line - 1, sym.endLine),
      });
    }
    return out;
  }, [project.symbols, state.files]);
  // A draft may be incomplete. Keep the accepted run's world until Apply succeeds.
  const acceptedWorld = useRef({ program: session?.program, project, rooms, purposes, roomSources });
  if (!isDebug || acceptedWorld.current.program !== session?.program) {
    acceptedWorld.current = { program: session?.program, project, rooms, purposes, roomSources };
  }
  const world = acceptedWorld.current;
  projectRef.current = world.project;
  // The function room that holds the editor caret, so moving the caret walks the manor character.
  const cursorRoom = useMemo(
    () => editorOpen ? symbolAtCursor(project, file.id, state.cursor.line)?.room ?? null : null,
    [editorOpen, project, file.id, state.cursor.line],
  );
  const rewindStart = useRef<number | null>(null);
  const upper = useRef<HTMLDivElement>(null);
  const bench_ = useRef<HTMLDivElement>(null);
  const dragStart = useRef(0);
  // Re-render on window resize so the panel sizes are clamped to the new room.
  const [, setWindowSize] = useState(0);
  useEffect(() => {
    const onResize = () => setWindowSize(window.innerWidth * 10_000 + window.innerHeight);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const fallbackSnapshot = useMemo(() => idleSnapshot(rooms[0] ?? 'main'), [rooms]);
  const current = session !== null ? session.log[session.selected] : fallbackSnapshot;
  // Stepping changes the highlighted line, never the active editor tab or tab list.
  const isDebugFile = tracing && editorOpen &&
    (current.file !== undefined
      ? projectFileByPath(state, runFile, current.file)?.id === file.id
      : state.debugFileId === file.id);
  const running = isDebug && current.status === 'running';
  const events = useMemo(
    () => (session !== null ? buildEvents(session.log, session.program) : []),
    [session],
  );
  const next = session !== null ? peekNextLine(current, session.program) : 'done';
  const nextLine = typeof next === 'number' ? next : null;
  const runtimeError = tracing && current.status === 'error' ? current.error : null;
  const draftError = session?.native && native.status !== 'failed' ? null : sourceError;
  // In Edit mode, only surface clang compile errors after an explicit Start Debug failure
  // (never spam TS-subset parse errors while browsing real C project files).
  const shownError = tracing
    ? (draftError ?? runtimeError)
    : nativeHere && native.status === 'failed'
      ? sourceError
      : !native.available && sourceError !== null && session === null
        ? sourceError
        : null;
  const highlightLine = runtimeError !== null ? runtimeError.line : nextLine;
  const acceptedText = editorOpen ? acceptedSource(state, file) : null;
  const dirty = isDebug && session !== null && hasUnappliedEdits(state, session);
  const topFrame = current.frames[current.frames.length - 1];
  const topFn = topFrame?.fn ?? rooms[0] ?? 'main';
  const notExecuted = useMemo(
    () => (isDebugFile && session !== null ? notExecutedLines(session, session.selected) : null),
    [isDebugFile, session],
  );
  const changed = useMemo(
    () => (isDebugFile && acceptedText !== null ? changedLines(acceptedText, editorText) : null),
    [isDebugFile, acceptedText, editorText],
  );
  const frameLines = useMemo(
    () => (session !== null ? current.frames.map((_, i) => frameLine(current, session.program, i)) : []),
    [current, session],
  );
  // Values of the paused frame, only inside its function. None in edit mode or after exit.
  const lineCount = useMemo(() => (acceptedText ?? editorText).split('\n').length,
    [acceptedText, editorText]);
  const values = useMemo<ValueView | null>(() => {
    if (!isDebugFile || session === null || current.status !== 'running' || topFrame === undefined) return null;
    const range = functionRange(session.program, topFrame.fn, lineCount);
    return range === null ? null : { vars: topFrame.vars, ...range };
  }, [isDebugFile, session, current, topFrame, lineCount]);
  const breakpointKey = JSON.stringify(projectBreakpoints(state, runFile));
  const hasBreakpoints = breakpointKey !== '{}';
  const manorMode = tracing ? 'night' : 'day';
  const atBreakpoint = isDebug && !dirty && session !== null && atWorkspaceBreakpoint(state, session);
  const watchValue = watchedValue(current, watch);
  const consumedJump = useRef<number | undefined>(undefined);
  const jumpTo = useMemo(
    () =>
      state.cursor.request === undefined || state.cursor.request === consumedJump.current
        ? null
        : { line: state.cursor.line, request: state.cursor.request },
    [state.cursor.line, state.cursor.request, layout.code],
  );
  useEffect(() => {
    if (layout.code) consumedJump.current = state.cursor.request;
  }, [layout.code, state.cursor.request]);


  const onDrawn = useCallback(() => {
    if (rewindStart.current === null) return;
    setLastRewindMs(performance.now() - rewindStart.current);
    rewindStart.current = null;
  }, []);

  const onManorReady = useCallback((handle: typeof manorHandle.current) => {
    manorHandle.current = handle;
  }, []);
  // The manor rebuilds its 3D world when these callbacks change, so they stay stable and
  // read the current layout through a ref.
  const frameRef = useRef(frame);
  frameRef.current = frame;
  const focusPanels = useRef<PanelName[]>([]);
  const [gameFocused, setGameFocused] = useState(false);
  const focusGame = useCallback(() => {
    const { layout, onToggle } = frameRef.current;
    if (gameFocused) {
      for (const name of focusPanels.current) if (!layout[name]) onToggle(name);
      focusPanels.current = [];
    } else {
      focusPanels.current = (['code', 'inspector', 'timeline', 'files', 'console'] as PanelName[])
        .filter(name => layout[name]);
      for (const name of focusPanels.current) onToggle(name);
    }
    setGameFocused(!gameFocused);
  }, [gameFocused]);
  const wasDebug = useRef(false);
  const focusedForDebug = useRef(false);
  useEffect(() => {
    const entering = isDebug && !wasDebug.current;
    const leaving = !isDebug && wasDebug.current;
    wasDebug.current = isDebug;
    if (entering && !gameFocused) {
      focusedForDebug.current = true;
      focusGame();
    } else if (leaving && focusedForDebug.current) {
      focusedForDebug.current = false;
      if (gameFocused) focusGame();
    }
  }, [isDebug, gameFocused, focusGame]);
  const showPanel = useCallback((name: PanelName) => {
    const { layout: now, onToggle } = frameRef.current;
    if (!now[name]) onToggle(name);
  }, []);
  const closeSourceEditor = useCallback(() => {
    const { layout: now, onToggle } = frameRef.current;
    if (now.code) onToggle('code');
  }, []);
  // Only the explicit mode toggle changes the source editor's width. Walking and
  // stepping change which actor the camera follows without changing the layout.
  const toggleDebugView = useCallback(() => {
    setAnimating(false);
    actions.toggleDebugView();
    const view = store.getState().debugView;
    const room = upper.current?.clientWidth ?? window.innerWidth;
    onResize({ dockWidth: dockWidthForDebugView(view, room) });
    if (view === 'explore') showPanel('code');
  }, [onResize, showPanel]);
  const [followEditor, setFollowEditor] = useState<{ line: number; request: number } | null>(null);
  const layoutRef = useRef(layout);
  layoutRef.current = layout;

  const onManorLocate = useCallback((fn: string, line?: number) => {
    // A location update may highlight the currently open tab but cannot open a closed one.
    if (!layoutRef.current.code || !document.activeElement?.closest('.manor-play')) return;
    const s = store.getState();
    const sym = symbolByRoom(projectRef.current, fn);
    if (sym !== null) {
      if (sym.fileId !== s.openFileId) return;
      const targetLine = line ?? sym.line;
      setFollowEditor((prev) => ({ line: targetLine, request: (prev?.request ?? 0) + 1 }));
      return;
    }
    const active = openFile(s);
    if (active === null || active.id !== executionFile(s)?.id) return;
    const text = active.text;
    const target =
      line ??
      functionsOf(text).find((f) => f.name === fn)?.line ??
      executionRun(s).session?.program.functions.find((f) => f.name === fn)?.line;
    if (target !== undefined) {
      setFollowEditor((prev) => ({ line: target, request: (prev?.request ?? 0) + 1 }));
    }
  }, []);

  // The manor explorer's aim while editing, shown in the code panel (selected line, what X
  // deletes, where new code goes).
  const [aim, setAim] = useState<ManorAimTarget | null>(null);
  const editorAim = useMemo<ManorAim | null>(() => {
    if (!editorOpen || tracing || aim === null) return null;
    const sym = symbolByRoom(project, aim.room);
    if (sym === null || sym.fileId !== file.id) return null;
    const lines = file.text.split('\n');
    const remove = !file.readOnly && aim.deletable ? deletionRange(lines, aim.line) : null;
    const unwrap = !file.readOnly && aim.deletable ? unwrapPlan(lines, aim.line) : null;
    return {
      line: aim.line,
      deleteFrom: remove?.startLine ?? null,
      deleteTo: remove?.endLine ?? null,
      unwrapLines: unwrap?.removed ?? null,
      insertAfter: file.readOnly ? 0 : insertionPoint(lines, aim.line).index,
    };
  }, [editorOpen, tracing, aim, project, file.id, file.text, file.readOnly]);

  const historyRef = useRef<CodeHistory>(EMPTY_HISTORY);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);
  const onManorMutateCode = useCallback((op: CodeMutation) => {
    const s = store.getState();
    const sym = symbolByRoom(projectRef.current, op.room);
    if (sym === null) return;
    if (sym.fileId !== s.openFileId) actions.openFile(sym.fileId);
    const latest = store.getState();
    const targetFile = openFile(latest);
    if (targetFile === null) return;
    if (targetFile.readOnly) {
      actions.setNotice('Examples are read-only. Open a writable project folder to edit source code.');
      return;
    }
    const accepted = acceptedSource(latest, targetFile);
    if (latest.mode === 'debug' && accepted !== null && targetFile.text !== accepted) {
      actions.appendConsoleLine('Apply or discard the draft before editing a recorded station.');
      return;
    }
    let nextText = targetFile.text;
    if (op.kind === 'delete') {
      nextText = deleteStatementAt(targetFile.text, op.line);
    } else if (op.kind === 'replace') {
      nextText = replaceLineAt(targetFile.text, op.line, op.code);
    } else if (op.kind === 'unwrap') {
      nextText = unwrapBlockAt(targetFile.text, op.line);
    } else if (op.kind === 'insert') {
      if (op.block) {
        nextText = wrapSegmentsAfter(targetFile.text, op.afterLine, op.block).text;
      } else if (op.wrap && op.wrap.count > 0) {
        nextText = wrapStatementsAfter(
          targetFile.text, op.afterLine, op.wrap.count, op.wrap.header, op.wrap.tail,
        ).text;
      } else {
        let lines = op.lines;
        if (!lines) {
          const spec = CODE_SNIPPETS.find((item) => item.id === op.snippetId);
          if (!spec) return;
          lines = spec.lines;
          if (op.snippetId === 'call') {
            const callee = projectRef.current.symbols.find((item) => item.room !== op.room)?.fn ?? 'helper';
            lines = [`${callee}();`];
          }
        }
        nextText = insertSnippetAfter(targetFile.text, op.afterLine, lines).text;
      }
    }
    if (nextText !== targetFile.text) {
      const label =
        op.kind === 'delete' ? `Deleted line ${op.line}`
          : op.kind === 'unwrap' ? `Removed the block on line ${op.line} and kept its body`
          : op.kind === 'replace' ? `Changed line ${op.line}`
            : `Inserted after line ${op.afterLine}`;
      actions.editOpenFile(nextText);
      const edited = openFile(store.getState());
      if (edited !== null && edited.text === nextText) {
        historyRef.current = recordEdit(historyRef.current, {
          fileId: edited.id, before: targetFile.text, after: nextText, label,
        });
        setCanUndo(true);
        setCanRedo(false);
      }
      if (op.kind === 'delete' || op.kind === 'unwrap') {
        actions.appendConsoleLine(`${label} in the manor. Press Ctrl/Cmd+Z in the manor (or Undo) to bring it back.`);
      }
    }
  }, []);

  // Hotbar 8 in the manor: writes a new function into a project file. The manor walks into
  // its room once the room exists (after Apply while debugging).
  const functionFiles = useMemo<FunctionFile[]>(() => projectFilesOf(state, runFile)
    .filter((item) => !item.readOnly)
    .map((item) => ({
      id: item.id,
      label: projectPath(item),
      text: item.text,
      functions: project.symbols.filter((sym) => sym.fileId === item.id)
        .map((sym) => ({ name: sym.fn, room: sym.room })),
    })), [state, runFile, project]);
  const onManorCreateFunction = useCallback((fileId: string, spec: FunctionSpec): string | null => {
    const s = store.getState();
    const target = s.files.find((item) => item.id === fileId);
    if (target === undefined) return 'That file is no longer in the project.';
    if (target.readOnly) return 'Examples are read-only. Open a writable project folder to add a function.';
    const accepted = acceptedSource(s, target);
    if (s.mode === 'debug' && accepted !== null && target.text !== accepted) {
      return 'Apply or discard the draft before adding a function.';
    }
    const names = buildProjectIndex(s, target).symbols.map((sym) => sym.fn);
    const problem = functionSpecError(spec, names);
    if (problem !== null) return problem;
    const made = insertFunction(target.text, spec);
    if (made === null) return 'The chosen position is no longer in the file. Pick it again.';
    if (target.id !== s.openFileId) actions.openFile(target.id);
    actions.editOpenFile(made.text);
    const edited = openFile(store.getState());
    if (edited === null || edited.text !== made.text) return 'The file could not be edited.';
    const label = `Created ${functionHeader(spec)} in ${target.name}`;
    historyRef.current = recordEdit(historyRef.current, {
      fileId: edited.id, before: target.text, after: made.text, label,
    });
    setCanUndo(true);
    setCanRedo(false);
    setFollowEditor((prev) => ({ line: made.line, request: (prev?.request ?? 0) + 1 }));
    actions.appendConsoleLine(store.getState().mode === 'debug'
      ? `${label}. Apply the draft to open its room.`
      : `${label}. Ctrl/Cmd+Z in the manor undoes it.`);
    return null;
  }, []);

  // Hotbar 9 in the manor: adds an #include to a project C or header file.
  const includeTargets = useMemo<IncludeTarget[]>(() => {
    if (!runFile.origin.startsWith('folder:')) return [];
    return state.files
      .filter((item) => item.origin === runFile.origin && !item.readOnly && (item.kind === 'c' || item.kind === 'h'))
      .map((item) => ({ id: item.id, label: projectPath(item), text: item.text }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [state.files, runFile.origin]);
  const projectHeaders = useMemo(() => !runFile.origin.startsWith('folder:') ? [] : state.files
    .filter((item) => item.origin === runFile.origin && item.kind === 'h')
    .map((item) => projectPath(item))
    .sort(), [state.files, runFile.origin]);
  // Writes `next` into a writable project file from the manor's include form, with undo.
  const editIncludes = useCallback((fileId: string, edit: (text: string) => { text: string; label: string } | string): string | null => {
    const s = store.getState();
    const target = s.files.find((item) => item.id === fileId);
    if (target === undefined) return 'That file is no longer in the project.';
    if (target.readOnly) return 'Examples are read-only. Open a writable project folder to edit includes.';
    const accepted = acceptedSource(s, target);
    if (s.mode === 'debug' && accepted !== null && target.text !== accepted) {
      return 'Apply or discard the draft before changing includes.';
    }
    const made = edit(target.text);
    if (typeof made === 'string') return made;
    if (target.id !== s.openFileId) actions.openFile(target.id);
    actions.editOpenFile(made.text);
    const edited = openFile(store.getState());
    if (edited === null || edited.text !== made.text) return 'The file could not be edited.';
    const label = `${made.label} in ${target.name}`;
    historyRef.current = recordEdit(historyRef.current, {
      fileId: edited.id, before: target.text, after: made.text, label,
    });
    setCanUndo(true);
    setCanRedo(false);
    actions.appendConsoleLine(`${label}. Ctrl/Cmd+Z in the manor undoes it.`);
    return null;
  }, []);
  const onManorAddInclude = useCallback((fileId: string, header: string, system: boolean) =>
    editIncludes(fileId, (text) => {
      const problem = includeError(text, header);
      if (problem !== null) return problem;
      const made = addInclude(text, header, system);
      if (made === null) return `${header.trim()} is already included.`;
      return { text: made.text, label: `Added ${includeLine(header.trim(), system)} on line ${made.line}` };
    }), [editIncludes]);
  const onManorRemoveInclude = useCallback((fileId: string, line: number) =>
    editIncludes(fileId, (text) => {
      const item = includesOf(text).find((entry) => entry.line === line);
      const next = removeInclude(text, line);
      if (item === undefined || next === null) return 'That include moved. Open the form again.';
      return { text: next, label: `Removed ${includeLine(item.header, item.system)}` };
    }), [editIncludes]);

  // Undo / redo for edits made from the manor. Text typed in the editor keeps CodeMirror's own
  // undo; an entry whose file was edited since is skipped instead of overwriting that typing.
  const applyHistoryStep = useCallback((step: Step, verb: string) => {
    historyRef.current = step.history;
    setCanUndo(step.history.undo.length > 0);
    setCanRedo(step.history.redo.length > 0);
    if (step.apply === null) {
      actions.appendConsoleLine(`Nothing to ${verb.toLowerCase()} in the manor.`);
      return;
    }
    if (step.apply.fileId !== store.getState().openFileId) actions.openFile(step.apply.fileId);
    actions.editOpenFile(step.apply.text);
    actions.appendConsoleLine(`${verb}: ${step.apply.label}.`);
  }, []);
  const textOfFile = (id: string) => store.getState().files.find((f) => f.id === id)?.text;
  const onManorUndo = useCallback(() => {
    applyHistoryStep(undoEdit(historyRef.current, textOfFile), 'Undo');
  }, [applyHistoryStep]);
  const onManorRedo = useCallback(() => {
    applyHistoryStep(redoEdit(historyRef.current, textOfFile), 'Redo');
  }, [applyHistoryStep]);

  const onManorSource = useCallback(
    (fn: string, line?: number, path?: string) => {
      const s = store.getState();
      const active = s.files.find(item => item.id === projectRef.current.symbols[0]?.fileId)
        ?? executionFile(s);
      const recorded = path !== undefined && active !== null ? projectFileByPath(s, active, path) : null;
      if (line !== undefined && recorded !== null) {
        if (recorded.id !== s.openFileId) actions.openFile(recorded.id);
        actions.setCursor(line, null, true);
        showPanel('code');
        return;
      }
      if (path !== undefined) return;
      const sym = symbolByRoom(projectRef.current, fn);
      if (sym !== null) {
        if (sym.fileId !== s.openFileId) actions.openFile(sym.fileId);
        actions.setCursor(line ?? sym.line, null, true);
        showPanel('code');
        return;
      }
      if (active === null) return;
      if (active.id !== s.openFileId) actions.openFile(active.id);
      const text = active.text;
      const target =
        line ??
        functionsOf(text).find((f) => f.name === fn)?.line ??
        executionRun(s).session?.program.functions.find((f) => f.name === fn)?.line;
      if (target !== undefined) actions.setCursor(target, null, true);
      showPanel('code');
    },
    [showPanel],
  );

  const onManorEdit = useCallback((room: string, name?: string, path?: string) => {
    setAnimating(false);
    const state = store.getState();
    const symbol = symbolByRoom(projectRef.current, room);
    const active = state.files.find(item => item.id ===
      (symbol?.fileId ?? projectRef.current.symbols[0]?.fileId)) ?? executionFile(state);
    const recorded = path && active ? projectFileByPath(state, active, path) : null;
    const fileId = recorded?.id ?? symbol?.fileId ?? active?.id;
    if (fileId && state.openFileId !== fileId) actions.openFile(fileId);
    const selected = openFile(store.getState());
    if (!selected) return;
    if (selected.readOnly) {
      actions.setNotice('Examples are read-only. Open a writable project folder to edit source code.');
      showPanel('code');
      return;
    }
    closeSourceEditor();
    const fn = symbol?.fn ?? room;
    const accepted = acceptedSource(store.getState(), selected) ?? selected.text;
    setCoding(previous => previous &&
      previous.fileId === selected.id
      ? { ...previous, room: fn, name }
      : { fileId: selected.id, room: fn, name, baseline: accepted });
  }, [showPanel, closeSourceEditor]);
  const onManorExplore = useCallback(() => {
    setAnimating(false);
    if (store.getState().mode === 'debug') actions.setDebugView('explore');
  }, []);
  const onManorFollow = useCallback(() => actions.setDebugView('play'), []);
  const onManorPause = useCallback(() => setAnimating(false), []);
  const codingVisible = coding !== null && editorOpen && coding.fileId === file.id;
  useEffect(() => {
    if (layout.code || coding !== null && coding.fileId !== state.openFileId) setCoding(null);
  }, [layout.code, state.openFileId, coding]);
  useEffect(() => {
    if (acceptedText === null || !codingVisible) return;
    setCoding(previous => previous && previous.baseline !== acceptedText
      ? { ...previous, baseline: acceptedText } : previous);
  }, [acceptedText, codingVisible]);

  const canAnimate = running && !dirty && !compiling;
  const atLiveTail = liveId !== null && session !== null && session.selected === session.log.length - 1;
  const playsTrace = animating && canAnimate;
  const visibleExecution = tracing && !dirty && execution?.snapshot === current ? execution : null;
  const visibleBeat = visibleExecution?.beat ?? null;
  const presented = useMemo(() => manorPresentation(world.project, current, visibleBeat),
    [world.project, current, visibleBeat]);
  const recordedSources = useMemo(() => debugSourceLines(
    session?.source ?? '', session?.sourceFiles, session?.log[0]?.file,
  ), [session?.source, session?.sourceFiles, session?.log[0]?.file]);
  const sourcePreview = visibleBeat && visibleBeat.line !== null
    ? recordedSources.get(visibleBeat.file ?? '')?.[visibleBeat.line - 1]?.trim() : undefined;
  const nextInstruction = useMemo(() => running && !dirty && !compiling && session
    ? nextDebugInstruction(current, session.program, recordedSources) : null,
  [running, dirty, compiling, session?.program, current, recordedSources]);
  const frameSource = useCallback((snapshot: Snapshot, index: number) => session
    ? frameDebugInstruction(snapshot, session.program, recordedSources, index, session.native === true)
    : null, [session?.program, session?.native, recordedSources]);
  const stepBlockedReason = compiling ? 'Preparing the debug trace…'
    : dirty ? 'Source changed. Use Resume with edits or restart debugging.' : undefined;

  function captureBeat(
    before: Snapshot, after: Session | null, animate = false,
    atBreakpoint = stoppedAtBreakpoint(after),
  ): void {
    if (after === null || after.selected === 0 || after.log[after.selected] === before) return;
    const next = after.log[after.selected];
    const beat = describeExecutionBeat(after.log[after.selected - 1], next, after.program, atBreakpoint);
    setExecution({
      snapshot: next,
      beat,
      selection: { kind: 'advance', steps: next.step - before.step, animate },
    });
  }

  function rewindTo(step: number): void {
    if (!isDebug || dirty || compiling || session === null || step < 0 || step >= session.log.length) return;
    actions.setDebugView('play');
    setAnimating(false);
    setCue(null);
    rewindStart.current = performance.now();
    actions.select(step);
    const after = activeDebugSession(store.getState());
    if (after === null) return;
    const snapshot = after.log[after.selected];
    const before = after.log[after.selected - 1];
    const beat = before === undefined ? null : describeExecutionBeat(before, snapshot, after.program);
    setExecution({ snapshot, beat, selection: { kind: 'history' } });
  }

  function stoppedAtBreakpoint(after: Session | null): boolean {
    return after !== null && !dirty && atWorkspaceBreakpoint(store.getState(), after);
  }

  function stepWithCue(runAction: () => void, animate = false): void {
    const before = current;
    runAction();
    const after = activeDebugSession(store.getState());
    if (after === null) return;
    captureBeat(before, after, animate);
    setCue(
      stoppedAtBreakpoint(after)
        ? { kind: 'breakpoint' }
        : manorStepCue(before, after.log[after.selected], after.program, watch),
    );
  }

  // Collects breakpoints across all files of the current project for LLDB setBreakpoints.
  function projectBreakpoints(s: WorkspaceState, active: WorkspaceFile): Record<string, number[]> {
    const out: Record<string, number[]> = {};
    for (const f of s.files) {
      if (f.kind !== 'c') continue;
      if (active.origin.startsWith('folder:') ? f.origin !== active.origin : f.id !== active.id) continue;
      const bps = f.id === s.openFileId ? s.breakpoints : s.parked.get(f.id)?.breakpoints;
      if (bps !== undefined && bps.size > 0) out[projectPath(f)] = [...bps].sort((a, b) => a - b);
    }
    return out;
  }

  const advanceTrace = useEffectEvent(() => {
    if (!playsTrace) return true;
    if (manorHandle.current === null || manorHandle.current.isPresenting()) return false;
    if (atLiveTail) {
      if (!liveCommandBusy.current) void runLiveCommand({ kind: 'step', mode: 'in' }, 'play', true);
      return true;
    }
    const before = current;
    stepWithCue(actions.stepIn, true);
    const after = activeDebugSession(store.getState());
    if (after === null || after.log[after.selected] === before ||
        stoppedAtBreakpoint(after) || after.log[after.selected].status !== 'running') {
      setAnimating(false);
    }
    return true;
  });

  useEffect(() => {
    if (!playsTrace) return;
    const tick = () => {
      if (!advanceTrace()) timer = window.setTimeout(tick, 120);
    };
    let timer = window.setTimeout(tick, 120);
    return () => window.clearTimeout(timer);
  }, [playsTrace, current]);

  useEffect(() => {
    if (!canAnimate) setAnimating(false);
  }, [canAnimate]);

  // Flow mode: each step takes about FLOW_STEP_MS (the manor shortens the walk and action to
  // fit), then the next step. Breakpoints do not stop it; it waits at the end until STOP.
  const flowPlaying = isFlow && current.status === 'running' && !compiling;
  const flowStepMs = FLOW_STEP_MS[state.flowSpeed];
  const advanceFlow = useEffectEvent(() => {
    if (!flowPlaying) return;
    const before = current;
    actions.stepIn();
    const after = executionRun(store.getState()).session;
    if (after === null) return;
    captureBeat(before, after, true, false);
  });
  useEffect(() => {
    if (!flowPlaying) return;
    const startedAt = performance.now();
    let readyAt: number | null = null;
    let timer = 0;
    const tick = () => {
      const now = performance.now();
      if (manorHandle.current?.isPresenting() === true) {
        readyAt = null;
        timer = window.setTimeout(tick, 30);
        return;
      }
      readyAt ??= now;
      const left = Math.max(flowStepMs - (now - startedAt), FLOW_MIN_PAUSE_MS - (now - readyAt));
      if (left > 0) timer = window.setTimeout(tick, Math.min(left, 50));
      else advanceFlow();
    };
    timer = window.setTimeout(tick, 30);
    return () => window.clearTimeout(timer);
  }, [flowPlaying, current, flowStepMs]);

  const [flowStarting, setFlowStarting] = useState<'record' | 'update' | null>(null);
  function onStartFlow(): void {
    setAnimating(false);
    setExecution(null);
    setCue(null);
    const s = store.getState();
    const edited = s.flowResume !== null && s.session !== null && !sessionMatchesCode(s);
    setFlowStarting(edited ? 'update' : 'record');
    void actions.startFlow().finally(() => setFlowStarting(null));
  }
  function onStopFlow(): void {
    const stoppedAt = executionRun(store.getState()).session?.selected ?? 0;
    setCue(null);
    actions.appendConsoleLine(`Flow stopped at step ${stoppedAt}. ` +
      'Edit the code, then START to go on or START DEBUG to debug from here.');
    actions.stopFlow();
  }
  const flowControls: FlowControls | null = runFile.kind !== 'c' ? null : {
    canStart: editorOpen && state.native.available && !compiling,
    startHint: !state.native.available
      ? 'Flow needs the clang + lldb-dap bridge (pnpm start with clang and lldb-dap installed)'
      : state.flowResume !== null ? 'Go on following the code from where the flow stopped'
        : 'Follow the code step by step without breakpoints',
    onStart: onStartFlow,
    speed: state.flowSpeed,
    onSpeed: (speed) => actions.setFlowSpeed(speed),
    status: current.status === 'terminated' ? 'Finished'
      : current.status === 'error' ? 'Stopped on error' : 'Playing',
    onStop: onStopFlow,
  };

  function onStep(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    if (atLiveTail) {
      void runLiveCommand({ kind: 'step', mode: 'over' }, 'step over');
      return;
    }
    stepWithCue(actions.stepOver);
  }

  function onStepIn(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    if (atLiveTail) {
      void runLiveCommand({ kind: 'step', mode: 'in' }, 'step in');
      return;
    }
    stepWithCue(actions.stepIn);
  }

  function onNextChange(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    if (atLiveTail) {
      void nextLiveChange();
      return;
    }
    const before = current;
    actions.nextChange();
    captureBeat(before, activeDebugSession(store.getState()));
  }

  function onStepOut(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    if (atLiveTail) {
      void runLiveCommand({ kind: 'step', mode: 'out' }, 'step out');
      return;
    }
    stepWithCue(actions.stepOut);
  }

  function onRun(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    if (atLiveTail) {
      void runLiveCommand({ kind: 'step', mode: 'continue' }, 'continue');
      return;
    }
    if (hasBreakpoints) actions.continueRun();
    else actions.runToEnd();
    const after = activeDebugSession(store.getState());
    captureBeat(current, after);
    setCue(stoppedAtBreakpoint(after) ? { kind: 'breakpoint' } : null);
  }

  function onRunToEnd(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    if (atLiveTail) {
      void runLiveCommand({ kind: 'breakpoints', breakpoints: {} }, 'clear breakpoints').then(() =>
        runLiveCommand({ kind: 'step', mode: 'continue' }, 'run to end'),
      );
      return;
    }
    actions.runToEnd();
    captureBeat(current, activeDebugSession(store.getState()));
    setCue(null);
  }

  function onReset(): void {
    setAnimating(false);
    setExecution(null);
    if (liveIdRef.current !== null || session?.native || state.native.available) {
      void startLiveAt({ targetStep: 0 });
      return;
    }
    actions.reset();
    setCue(store.getState().sourceError !== null ? { kind: 'patch-rejected' } : null);
  }

  function onResume(): void {
    setAnimating(false);
    setExecution(null);
    // On clang + LLDB an edited program is compiled and started again from the beginning.
    if (state.native.available) {
      void startLiveAt({ targetStep: 0 });
      return;
    }
    const before = session;
    actions.resumeWithEdits();
    const after = store.getState();
    if (executionRun(after).sourceError !== null) {
      setCue({ kind: 'patch-rejected' });
      return;
    }
    const accepted = executionRun(after).session;
    const line =
      before === null || accepted === null ? null : firstChangedLine(before.source, accepted.source);
    setCue(
      before === null || accepted === null || line === null
        ? null
        : manorPatchCue(before.program, accepted.program, line, topFn),
    );
  }

  function onBench(): void {
    const target = manorHandle.current;
    if (target === null) return;
    setAnimating(false);
    setExecution(null);
    setCue(null);
    setBench(actions.benchmarkRewinds((s) => target.showSnapshot(s), BENCH_COUNT));
    const after = executionRun(store.getState()).session;
    if (after !== null) target.showSnapshot(after.log[after.selected]);
  }

  // Global debugger F-key shortcuts (F5, F10, F11, Shift+F11, F2) active in Debug mode (O6).
  const shortcutRef = useRef({
    isDebug,
    running,
    onRun,
    onStep,
    onStepIn,
    onStepOut,
    toggleDebugView,
  });
  shortcutRef.current = { isDebug, running, onRun, onStep, onStepIn, onStepOut, toggleDebugView };
  useEffect(() => {
    function onKey(e: KeyboardEvent): void {
      const { isDebug: dbg, running: canStep, onRun: run_, onStep: over, onStepIn: into, onStepOut: out } =
        shortcutRef.current;
      if (!dbg) return;
      const action = matchDebuggerShortcut(e);
      if (action === null) return;
      e.preventDefault();
      if (action === 'toggleView') {
        shortcutRef.current.toggleDebugView();
        return;
      }
      if (!canStep) return;
      if (action === 'continue') run_();
      else if (action === 'stepOver') over();
      else if (action === 'stepIn') into();
      else if (action === 'stepOut') out();
    }
    window.addEventListener('keydown', onKey, { capture: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, []);

  // Clean up any live interactive LLDB process when leaving the workbench.
  const liveIdRef = useRef<string | null>(null);
  liveIdRef.current = liveId;
  // The log of the last session written by live LLDB. An ended live run keeps this log.
  const liveLog = useRef<readonly Snapshot[] | null>(null);
  useEffect(() => () => {
    liveGeneration.current++;
    if (liveIdRef.current !== null) void stopLiveLldb(liveIdRef.current);
  }, []);

  const startLiveAt = useCallback(
    async (opts: { targetStep?: number; target?: LiveReenterTarget } = {}): Promise<string | null> => {
      const s = store.getState();
      const active = executionFile(s);
      if (active === null || entryFileFor(s, active).kind !== 'c') {
        actions.appendConsoleLine('Open a C project to start live LLDB.');
        return null;
      }
      if (!s.native.available) {
        actions.appendConsoleLine('Local clang + lldb-dap bridge is not available.');
        return null;
      }
      if (liveRequestBusy.current) return null;
      const entry = entryFileFor(s, active);
      const sources = captureNativeSources(s, entry);
      const revision = projectRevision(s, active);
      const generation = ++liveGeneration.current;
      const req = nativeRequest(s, active);
      const breakpoints = projectBreakpoints(s, active);
      liveRequestBusy.current = true;
      setLiveBusy(true);
      setLiveId(null);
      liveIdRef.current = null;
      store.update((cur) => markNativeRunning(cur, active));
      try {
        const res = await startLiveLldb(req, { ...opts, breakpoints });
        const latest = store.getState();
        const currentFile = latest.files.find(item => item.id === active.id);
        if (generation !== liveGeneration.current || currentFile === undefined ||
            projectRevision(latest, currentFile) !== revision) {
          if (res.ok) void stopLiveLldb(res.sessionId);
          if (generation === liveGeneration.current) {
            store.update(cur => ({ ...cur, native: { ...cur.native, status: 'failed',
              message: 'Source changed during startup. Apply again.' } }));
          }
          return null;
        }
        if (!res.ok) {
          if (res.stage === 'compile') {
            store.update((cur) => applyNativeResult(cur, active, entry, res, sources));
          } else {
            store.update((cur) => applyNativeResult(cur, active, entry, { ok: false, stage: 'bridge', message: res.message }, sources));
          }
          actions.appendConsoleLine(`${DEMO ? 'Demo' : 'LLDB'} error: ${res.message}`);
          return null;
        }
        const id = res.end === null ? res.sessionId : null;
        setLiveId(id);
        liveIdRef.current = id;
        const nextSession = { ...liveNativeSession(req.main.text, req.main.path, res.steps, res.end),
          entryFileId: entry.id, sourceFiles: sources };
        store.update((cur) => ({
          ...cur,
          native: { ...cur.native, status: 'idle', fileId: active.id, message: null, diagnostics: [] },
        }));
        liveLog.current = nextSession.log;
        actions.replaceSession(nextSession, entry.id);
        return id;
      } catch (error) {
        if (generation === liveGeneration.current) {
          const message = error instanceof Error ? error.message : String(error);
          store.update(cur => applyNativeResult(cur, active, entry,
            { ok: false, stage: 'bridge', message }, sources));
        }
        return null;
      } finally {
        liveRequestBusy.current = false;
        setLiveBusy(false);
      }
    },
    [],
  );

  // Sync user breakpoint changes to the active live LLDB session.
  useEffect(() => {
    const sid = liveIdRef.current;
    if (sid === null) return;
    void sendLiveLldbCommand(sid, { kind: 'breakpoints', breakpoints: JSON.parse(breakpointKey) });
  }, [liveId, breakpointKey]);

  // C runs on live LLDB (clang + lldb-dap). Without the bridge, startDebug only tells the user
  // what is needed; nothing else runs C.
  const onStartDebug = useCallback(() => {
    const s = store.getState();
    if (s.native.available) {
      void startLiveAt({ targetStep: 0 });
      return;
    }
    actions.startDebug();
  }, [startLiveAt]);

  const ensureLiveLldb = useCallback(
    async (targetStep?: number): Promise<string | null> => {
      if (liveIdRef.current !== null && targetStep === undefined) return liveIdRef.current;
      return startLiveAt({ targetStep: targetStep ?? executionRun(store.getState()).session?.selected ?? 0 });
    },
    [startLiveAt],
  );

  // Shared live LLDB path: send one command, drop the result if the session changed, append the
  // new steps to the tape, and handle process end. Callers own busy flags and failure messages.
  const sendLive = useCallback(
    async (sid: string, cmd: LiveCommand, animate: boolean): Promise<LiveOutcome> => {
      try {
        const res = await sendLiveLldbCommand(sid, cmd);
        if (liveIdRef.current !== sid) return { ok: true, session: null };
        if (!res.ok) return { ok: false, message: res.message };
        const s = store.getState();
        const curSession = activeDebugSession(s);
        const entry = s.files.find(item => item.id === s.debugFileId);
        let updated: Session | null = null;
        if (curSession !== null && entry !== undefined && (res.steps.length > 0 || res.end !== null)) {
          const tail = curSession.log.length - 1;
          const recordedPath = curSession.sourceFiles?.find(source =>
            source.fileId === curSession.entryFileId)?.path ?? projectPath(entry);
          updated = appendLiveSteps({ ...curSession, selected: tail }, recordedPath, res.steps, res.end);
          liveLog.current = updated.log;
          actions.replaceSession(updated, entry.id);
          captureBeat(curSession.log[tail], updated, animate);
        }
        if (res.reply) actions.appendConsoleLine(res.reply);
        if (res.end !== null) {
          setLiveId(null);
          liveIdRef.current = null;
          actions.appendConsoleLine(
            res.end.status === 'terminated'
              ? `Process exited (${res.end.exitCode ?? 0}).`
              : `Process stopped: ${res.end.message ?? 'error'}`,
          );
        }
        return { ok: true, session: updated };
      } catch (error) {
        return { ok: false, message: error instanceof Error ? error.message : String(error) };
      }
    },
    [],
  );

  const runLiveCommand = useCallback(
    async (cmd: LiveCommand, label: string, animate = false): Promise<Session | null> => {
      if (liveCommandBusy.current || liveRequestBusy.current) return null;
      const initial = store.getState();
      if (hasUnappliedEdits(initial, activeDebugSession(initial))) {
        actions.appendConsoleLine('Apply or discard source edits before continuing LLDB.');
        return null;
      }
      liveCommandBusy.current = true;
      setLiveBusy(true);
      try {
        const sid = await ensureLiveLldb();
        if (sid === null) return null;
        const outcome = await sendLive(sid, cmd, animate);
        if (!outcome.ok) {
          actions.appendConsoleLine(`${label} failed: ${outcome.message}`);
          return null;
        }
        return outcome.session;
      } catch (error) {
        actions.appendConsoleLine(`${label} failed: ${error instanceof Error ? error.message : String(error)}`);
        return null;
      } finally {
        liveCommandBusy.current = false;
        setLiveBusy(false);
      }
    },
    [ensureLiveLldb, sendLive],
  );

  // Inspector edits: send one setValue/writeMemory command to the open live session. Returns
  // null on success, otherwise the message for the editor. Never opens a session, never touches
  // the editor text, Session.source or breakpoints; failures are not written to the console.
  const sendEdit = useCallback(
    async (cmd: LiveCommand): Promise<EditOutcome> => {
      if (liveCommandBusy.current || liveRequestBusy.current) {
        return { ok: false, message: READ_ONLY_TITLE.busy };
      }
      const sid = liveIdRef.current;
      if (sid === null) return { ok: false, message: READ_ONLY_TITLE['no-live'] };
      liveCommandBusy.current = true;
      setLiveBusy(true);
      try {
        const outcome = await sendLive(sid, cmd, false);
        if (!outcome.ok) return { ok: false, message: outcome.message };
        return { ok: true, after: outcome.session?.log.at(-1) ?? null };
      } finally {
        liveCommandBusy.current = false;
        setLiveBusy(false);
      }
    },
    [sendLive],
  );

  const onSetValue = useCallback(
    async (command: SetValueCommand): Promise<string | null> => {
      const result = await sendEdit(command);
      if (!result.ok) return result.message;
      if (result.after !== null) {
        const lines = consoleLinesForValue(command, result.after);
        for (const line of lines) actions.appendConsoleLine(line);
      }
      return null;
    },
    [sendEdit],
  );

  const onWriteMemory = useCallback(
    async (command: WriteMemoryCommand): Promise<string | null> => {
      const result = await sendEdit(command);
      if (!result.ok) return result.message;
      if (result.after !== null) actions.appendConsoleLine(consoleLineForWrite(command));
      return null;
    },
    [sendEdit],
  );

  const editContext: EditContext = {
    live: liveId !== null && isDebug
      ? 'open'
      : session !== null && session.log === liveLog.current ? 'ended' : 'none',
    selected: session?.selected ?? 0,
    tail: (session?.log.length ?? 1) - 1,
    tailStatus: session?.log.at(-1)?.status ?? 'terminated',
    busy: liveBusy,
  };

  async function nextLiveChange(): Promise<void> {
    // Each step must be a real LLDB observation. Bound a continuous request.
    for (let count = 0; count < 100; count++) {
      const before = activeDebugSession(store.getState());
      if (before === null || liveIdRef.current === null) return;
      const after = await runLiveCommand({ kind: 'step', mode: 'in' }, 'next change');
      if (after === null || after.selected <= before.selected) return;
      if (atWorkspaceBreakpoint(store.getState(), after) || after.log[after.selected].status !== 'running') return;
      const beat = describeExecutionBeat(after.log[after.selected - 1], after.log[after.selected], after.program);
      if (beat !== null && (beat.kind !== 'line' || beat.changes.length > 0)) return;
    }
    actions.appendConsoleLine('Next change paused after 100 LLDB steps.');
  }

  const onReenter = useCallback(
    async (step: number): Promise<void> => {
      const s = store.getState();
      const recorded = activeDebugSession(s);
      if (!s.native.available || recorded?.native !== true) {
        actions.select(step);
        actions.appendConsoleLine(`Re-entered built-in session at step ${step}.`);
        return;
      }
      if (hasUnappliedEdits(s, recorded)) {
        actions.appendConsoleLine('Apply or discard source edits before re-entering LLDB.');
        return;
      }
      const snap = recorded.log[step];
      const fileRel = snap?.file ?? snap?.frames.at(-1)?.file;
      const lineNo = snap?.line ?? snap?.frames.at(-1)?.line;
      if (fileRel !== undefined && lineNo !== undefined) {
        let hitCount = 0;
        for (let i = 0; i <= step; i += 1) {
          const item = recorded.log[i];
          const f = item.file ?? item.frames.at(-1)?.file;
          const l = item.line ?? item.frames.at(-1)?.line;
          if (f === fileRel && l === lineNo) hitCount += 1;
        }
        actions.appendConsoleLine(`Re-entering ${DEMO ? 'the demo trace' : 'live LLDB'} at ${fileRel}:${lineNo} (hit #${Math.max(1, hitCount)})…`);
        await startLiveAt({ target: { file: fileRel, line: lineNo, hitCount: Math.max(1, hitCount) } });
        return;
      }
      await startLiveAt({ targetStep: step });
    },
    [startLiveAt],
  );

  // START DEBUG after a flow stop with unchanged code debugs from the stopped step; otherwise
  // it starts over as before.
  const onStartDebugHere = useCallback(() => {
    const s = store.getState();
    const step = reenterStepFor(s);
    if (step === null || hasUnappliedEdits(s, s.session)) {
      onStartDebug();
      return;
    }
    actions.appendConsoleLine(`Debugging from step ${step} where the flow stopped.`);
    // A call and its return can produce two observations of the same source line
    // without hitting a line breakpoint twice. Replay to the recorded step instead.
    void startLiveAt({ targetStep: step });
  }, [onStartDebug, startLiveAt]);

  const onConsoleCommand = useCallback(
    (raw: string) => {
      actions.appendConsoleLine(`> ${raw}`);
      const trimmed = raw.trim();
      const [head, ...rest] = trimmed.split(/\s+/);
      const arg = rest.join(' ').trim();
      const lower = head.toLowerCase();

      if (lower === 'help' || lower === '?') {
        actions.appendConsoleLine(
          DEMO ? 'Demo commands: c (continue) | n (step over) | s (step in) | finish (step out) | until <line> | expr <variable>'
            : 'Commands: c (continue) | n (step over) | s (step in) | finish (step out) | jump <line> | until <line> | return [val] | expr <C expr>',
        );
        return;
      }
      if (lower === 'c' || lower === 'continue') {
        if (liveIdRef.current !== null) void runLiveCommand({ kind: 'step', mode: 'continue' }, 'continue');
        else actions.continueRun();
        return;
      }
      if (lower === 'n' || lower === 'next') {
        if (liveIdRef.current !== null) void runLiveCommand({ kind: 'step', mode: 'over' }, 'next');
        else actions.stepOver();
        return;
      }
      if (lower === 's' || lower === 'step') {
        if (liveIdRef.current !== null) void runLiveCommand({ kind: 'step', mode: 'in' }, 'step');
        else actions.stepIn();
        return;
      }
      if (lower === 'finish' || lower === 'out') {
        if (liveIdRef.current !== null) void runLiveCommand({ kind: 'step', mode: 'out' }, 'finish');
        else actions.stepOut();
        return;
      }
      if (lower === 'jump' || lower === 'j') {
        const line = Number(arg);
        if (!Number.isInteger(line) || line < 1) {
          actions.appendConsoleLine('Usage: jump <line> (e.g. jump 24)');
          return;
        }
        void runLiveCommand({ kind: 'jump', line }, `jump ${line}`);
        return;
      }
      if (lower === 'until' || lower === 'u') {
        const line = Number(arg);
        if (!Number.isInteger(line) || line < 1) {
          actions.appendConsoleLine('Usage: until <line> (e.g. until 30)');
          return;
        }
        void runLiveCommand({ kind: 'until', line }, `until ${line}`);
        return;
      }
      if (lower === 'return' || lower === 'ret') {
        void runLiveCommand({ kind: 'return', value: arg || undefined }, 'return');
        return;
      }
      if (lower === 'expr' || lower === 'e' || lower === 'p' || lower === 'set') {
        if (arg.length === 0) {
          actions.appendConsoleLine('Usage: expr <C expression> (e.g. expr n = 5)');
          return;
        }
        void runLiveCommand({ kind: 'expr', expression: arg }, 'expr');
        return;
      }
      void runLiveCommand({ kind: 'expr', expression: trimmed }, 'expr');
    },
    [runLiveCommand],
  );

  const onStopDebug = useCallback(() => {
    liveGeneration.current++;
    setAnimating(false);
    if (liveIdRef.current !== null) {
      void stopLiveLldb(liveIdRef.current);
      setLiveId(null);
      liveIdRef.current = null;
    }
    actions.stopDebug();
  }, []);
  // Project removal is separate from tab closure and can end the execution owner.
  useEffect(() => {
    if (state.mode !== 'debug' && liveIdRef.current !== null && !liveRequestBusy.current) onStopDebug();
  }, [state.mode, onStopDebug]);

  // Opening another folder ends a live LLDB session or a flow first (see local-files.ts).
  useEffect(() => {
    connectProjectSwitch({
      leaveRun() {
        const { mode } = store.getState();
        if (mode === 'debug') onStopDebug();
        else if (mode === 'flow') actions.stopFlow();
      },
    });
  }, [onStopDebug]);
  const run: RunControls = {
    running: running && !dirty && !compiling,
    sceneTransport: true,
    canStepBack: !dirty && !compiling && session !== null && session.selected > 0,
    dirty,
    debugView: state.debugView,
    // With breakpoints, RUN stops at the next one (Continue).
    onRun,
    onRunToEnd,
    runLabel: hasBreakpoints ? 'Continue to the next breakpoint' : 'Run to end',
    onStep,
    onStepIn,
    onStepOut,
    onStepBack: () => {
      if (session !== null) rewindTo(session.selected - 1);
    },
    onResume,
    onToggleView: toggleDebugView,
    onStop: () => {
      setAnimating(false);
      setExecution(null);
      onStopDebug();
    },
  };

  // Sizes are clamped to the room there is now, so a smaller window never hides the map.
  const upperWidth = upper.current?.clientWidth ?? window.innerWidth;
  const benchHeight = bench_.current?.clientHeight ?? window.innerHeight;
  const dockWidth = clampDockWidth(layout.dockWidth, upperWidth);
  const timelineHeight = clampTimelineHeight(layout.timelineHeight, benchHeight);

  return (
    <Frame
      frame={frame}
      available={ALL_PANELS}
      topbar={
        <TopBar
          mode={state.mode}
          flow={flowControls}
          fileName={tracing ? runFile.name : editorOpen ? file.name : null}
          canDebug={editorOpen && file.kind === 'c' && !compiling}
          onStartDebug={editorOpen && file.kind === 'c' && !compiling ? onStartDebugHere : null}
          onOpenHelp={frame.onOpenHelp}
          run={isDebug ? run : null}
          onReset={isDebug ? onReset : null}
          args={!DEMO && editorOpen && file.kind === 'c' ? {
            value: state.runArgs,
            enabled: state.native.available,
            onChange: (value) => actions.setRunConfig({ args: value }),
          } : null}
        />
      }
    >
      <div className="workbench">
        <div className="toasts">
          {compiling && (
            <div className="toast notice" data-testid="native-status">
              {flowStarting === 'update' ? 'Updating flow…'
                : DEMO ? 'Preparing the simulated trace…' : 'Compiling with clang and recording the run with LLDB…'}
            </div>
          )}
          {!compiling && nativeHere && native.status === 'failed' && native.message !== 'Compile failed' && (
            <div className="toast error" data-testid="native-status">
              {DEMO ? 'Demo:' : 'The C bridge could not run this file:'} {native.message}
            </div>
          )}
          {headerNotice !== null && (
            <div className="toast notice" data-testid="header-notice">
              {headerNotice}
            </div>
          )}
          {shownError !== null && !compiling && (
            <div className="toast error" role="alert" data-testid="error">
              <button
                type="button"
                className="console-line-link"
                onClick={() => {
                  if (shownError.file !== undefined) {
                    const target = projectFileByPath(store.getState(), runFile, shownError.file);
                    if (target !== null && target.id !== state.openFileId) actions.openFile(target.id);
                  } else if (runFile.id !== state.openFileId) actions.openFile(runFile.id);
                  actions.setCursor(shownError.line, null, true);
                  showPanel('code');
                }}
              >
                {shownError.file !== undefined ? `${shownError.file}:${shownError.line}` : `Line ${shownError.line}`}
              </button>
              : {shownError.message}
            </div>
          )}
          <StorageNotice notice={state.notice} />
          {session?.notice !== null && session !== null && (
            <div className="toast notice" data-testid="notice">
              {session.notice}
            </div>
          )}
          {dirty && (
            <div className="toast dirty" data-testid="dirty">
              <span>Editor has unapplied edits</span>
              <button type="button" className="toast-link" onClick={onResume}>
                Resume with edits
              </button>
            </div>
          )}
        </div>
        <div className="workbench-panels" ref={bench_} role="region" aria-label="Workspace panels" tabIndex={0}>
        <div className="upper manor-workspace" ref={upper}
          style={{ '--dock-width': `${dockWidth}px` } as CSSProperties}>
          <main className="stage">
            <div className="stage-canvas manor-stage">
              <div className="manor-map-frame">
                <ManorPlay
                  rooms={world.rooms}
                  purposes={world.purposes}
                  roomSources={world.roomSources}
                  snapshot={presented.snapshot}
                  activeLine={tracing ? highlightLine : null}
                  execution={presented.beat}
                  nextInstruction={nextInstruction}
                  stepBlockedReason={stepBlockedReason}
                  sourcePreview={sourcePreview}
                  sourceName={state.files.find(item => item.id === state.debugFileId)?.name}
                  progress={tracing && session !== null ? {
                    canStepBack: isDebug && session.selected > 0 && !dirty && !compiling,
                    atBreakpoint,
                    reviewing: visibleExecution?.selection.kind === 'history',
                    advancedBy: visibleExecution?.selection.kind === 'advance'
                      ? visibleExecution.selection.steps : 0,
                    total: session.native || !running ? session.log.length - 1 : null,
                    nextLine,
                    onStepIn,
                    onStepOver: onStep,
                    onStepOut,
                    onContinue: onRun,
                    continueLabel: hasBreakpoints ? 'Continue' : 'Run to end',
                    onNextChange,
                    onBack: () => rewindTo(session.selected - 1),
                  } : null}
                  canAnimate={canAnimate}
                  animating={isFlow ? flowPlaying : playsTrace}
                  animateTransition={visibleExecution?.selection.kind === 'advance' && visibleExecution.selection.animate}
                  onToggleAnimation={() => {
                    if (!canAnimate) return;
                    actions.setDebugView('play');
                    setAnimating(value => !value);
                  }}
                  playbackRate={playbackRate}
                  onPlaybackRate={setPlaybackRate}
                  executionMode={DEMO ? 'Simulated C trace' : liveId ? 'Live LLDB' : session?.native ? 'Recorded C' : 'C · clang'}
                  mode={manorMode}
                  muted={muted}
                  zoom={ZOOM_STEPS[zoomIndex]}
                  view={{
                    focused: gameFocused,
                    editing: codingVisible,
                    sourceEditorOpen: layout.code,
                    onCloseSourceEditor: closeSourceEditor,
                    onFocus: focusGame,
                    onToggleSound: () => setMuted(value => !value),
                    onZoom: delta => setZoomIndex(i => Math.max(0, Math.min(ZOOM_STEPS.length - 1, i + delta))),
                    onReset: () => {
                      manorHandle.current?.resetView();
                      setZoomIndex(ZOOM_STEPS.indexOf(1));
                    },
                  }}
                  cursorRoom={isFlow || isDebug && state.debugView === 'play' ? null : cursorRoom}
                  cursorLine={isFlow || isDebug && state.debugView === 'play' ? null : state.cursor.line}
                  followExecution={isFlow || isDebug && state.debugView === 'play'}
                  frameSource={frameSource}
                  flow={isFlow}
                  flowStepMs={flowStepMs}
                  onDrawn={onDrawn}
                  onReady={onManorReady}
                  onSource={onManorSource}
                  onEdit={onManorEdit}
                  onDismissEdit={() => setCoding(null)}
                  onExplore={onManorExplore}
                  onFollow={onManorFollow}
                  onPause={onManorPause}
                  onLocate={onManorLocate}
                  onMutateCode={isFlow || runFile.readOnly ? undefined : onManorMutateCode}
                  sourceReadOnly={runFile.readOnly}
                  onAim={setAim}
                  onUndoCode={!runFile.readOnly && canUndo ? onManorUndo : undefined}
                  onRedoCode={!runFile.readOnly && canRedo ? onManorRedo : undefined}
                  functionFiles={functionFiles}
                  onCreateFunction={isFlow || runFile.readOnly ? undefined : onManorCreateFunction}
                  includeTargets={includeTargets}
                  projectHeaders={projectHeaders}
                  onAddInclude={isFlow || runFile.readOnly ? undefined : onManorAddInclude}
                  onRemoveInclude={isFlow || runFile.readOnly ? undefined : onManorRemoveInclude}
                  searchHeaders={state.native.available ? searchSystemHeaders : undefined}
                />
              {codingVisible && coding && <CodingWorkbench
                key={coding.fileId + ':' + coding.room}
                file={file} room={coding.room} selectedName={coding.name}
                baseline={coding.baseline} native={true}
                busy={compiling || liveBusy} error={draftError?.message ??
                  (nativeHere && native.status === 'failed' ? native.message : null)}
                onEdit={text => {
                  const priorView = store.getState().debugView;
                  actions.editOpenFile(text);
                  actions.setDebugView(priorView);
                }}
                onCode={line => onManorSource(coding.room, line, file.path ?? file.name)}
                onApply={() => {
                  if (isDebug) onResume();
                  else onStartDebug();
                }}
                onCancel={() => {
                  actions.editOpenFile(coding.baseline);
                }}
                onClose={() => {
                  setCoding(null);
                  upper.current?.querySelector<HTMLElement>('.manor-viewport')?.focus();
                }}
              />}
              </div>

            </div>
          </main>

          {layout.code && (
            <>
              {editorOpen && <ResizeHandle
                axis="x"
                label="Drag to resize the code panel"
                onStart={() => {
                  dragStart.current = dockWidth;
                }}
                onDrag={(delta) =>
                  onResize({ dockWidth: clampDockWidth(dragStart.current - delta, upperWidth) })
                }
              />}
              <aside className="dock" data-empty={!editorOpen}>
                {editorOpen ? pane({
                  highlightLine: isDebugFile ? highlightLine : (shownError?.line ?? null),
                  highlightKind: isDebugFile ? (runtimeError !== null ? 'error' : 'next') : 'error',
                  notExecuted,
                  changed,
                  values,
                  runtimeError: isDebugFile ? runtimeError : null,
                  jumpTo,
                  followLine: followEditor,
                  manorAim: editorAim,
                  extra: (
                    <>
                      {isDebug && session !== null && (
                        <span className="badge cyan" title={DEMO ? 'Simulated sample trace' : session.native ? 'Compiled by clang, recorded with lldb-dap' : 'Built-in TypeScript interpreter'}>
                          {DEMO ? 'Demo trace' : session.native ? 'clang + LLDB' : 'C subset'}
                        </span>
                      )}
                      <button
                        type="button"
                        className="btn-icon"
                        title="Close code panel"
                        onClick={() => frame.onToggle('code')}
                      >
                        {icons.close}
                      </button>
                    </>
                  ),
                }) : <>
                  <div className="dock-head tabs-head">
                    <span>No file is open</span>
                    <button type="button" className="btn-icon" title="Close code panel"
                      onClick={() => frame.onToggle('code')}>{icons.close}</button>
                  </div>
                  <div className="empty-ws">
                    <span className="empty-title">{tracing ? 'Execution controls stay available.' : 'Open a file to edit.'}</span>
                    {layout.files
                      ? <span className="empty-hint">Choose a file in Files.</span>
                      : <button type="button" className="btn-chip" onClick={() => showPanel('files')}>Show files</button>}
                  </div>
                </>}
                {isDebug && editorOpen && (
                  <div className="regs">
                    <span className="group" style={{ gap: 6 }}>
                      <span className="live-dot small" />
                      <b>PC:</b>
                      <span className="pc">line {highlightLine ?? '—'}</span>
                    </span>
                    <span>
                      <b>FN</b> {topFn}() · <b>DEPTH</b> {current.frames.length} · <b>HEAP</b>{' '}
                      <span className="heap">{liveHeapBytes(current)} B</span>
                    </span>
                  </div>
                )}
              </aside>
            </>
          )}
              {layout.inspector && (
                <Notebook
                  snapshot={current}
                  nextLine={nextLine}
                  frameLines={frameLines}
                  watch={watch}
                  watchValue={watchValue}
                  onWatch={(name) =>
                    setWatch(watch?.fn === topFn && watch.name === name ? null : { fn: topFn, name })
                  }
                  onSelectFrame={(line, index) => {
                    const frameFile = current.frames[index]?.file;
                    if (frameFile !== undefined) {
                      const target = projectFileByPath(store.getState(), runFile, frameFile);
                      if (target !== null && target.id !== state.openFileId) actions.openFile(target.id);
                    } else if (runFile.id !== state.openFileId) actions.openFile(runFile.id);
                    actions.setCursor(line, { kind: 'stackFrame', index }, true);
                    showPanel('code');
                  }}
                  onSelectHeap={(blockId, allocLine) => {
                    if (runFile.id !== state.openFileId) actions.openFile(runFile.id);
                    actions.setCursor(allocLine, { kind: 'heapBlock', id: blockId }, true);
                    showPanel('code');
                  }}
                  onClose={() => frame.onToggle('inspector')}
                  editContext={editContext}
                  onSetValue={onSetValue}
                  onWriteMemory={onWriteMemory}
                />
              )}
        </div>

        {layout.console && (
          <div className="bottom-tabs" role="tablist" aria-label="Console and terminal">
            <button type="button" role="tab" aria-selected={bottomTab === 'console'}
              onClick={() => setBottomTab('console')}>Console</button>
            <button type="button" role="tab" aria-selected={bottomTab === 'terminal'}
              onClick={() => setBottomTab('terminal')}>Terminal</button>
          </div>
        )}
        {layout.console && bottomTab === 'terminal' && (
          <TerminalPanel
            bridge={TERMINAL_BRIDGE}
            nativeAvailable={state.native.available}
            shellAvailable={shellAvailable}
            live={isDebug && state.native.available && session?.native === true}
            inputOpen={liveId !== null}
            folder={workingFolder}
            onClose={() => frame.onToggle('console')}
          />
        )}
        {layout.console && bottomTab === 'console' && (
          <ConsolePanel
            snapshot={current}
            output={runState.output}
            cursorLine={state.cursor.line}
            isDebug={isDebug}
            liveActive={liveId !== null}
            nativeAvailable={state.native.available}
            runArgs={state.runArgs}
            runStdin={state.runStdin}
            onChangeRunConfig={DEMO ? undefined : actions.setRunConfig}
            busy={liveBusy}
            onCommand={onConsoleCommand}
            onJumpToLine={(line) => {
              const target = current.file === undefined ? runFile
                : projectFileByPath(store.getState(), runFile, current.file) ?? runFile;
              if (target.id !== state.openFileId) actions.openFile(target.id);
              actions.setCursor(line, null, true);
              showPanel('code');
            }}
            onClear={actions.clearConsole}
            onClose={() => frame.onToggle('console')}
          />
        )}

        {layout.timeline && (
          <>
            <ResizeHandle
              axis="y"
              label="Drag to resize the timeline"
              onStart={() => {
                dragStart.current = timelineHeight;
              }}
              onDrag={(delta) =>
                onResize({
                  timelineHeight: clampTimelineHeight(dragStart.current - delta, benchHeight),
                })
              }
            />
            <Timeline
              height={timelineHeight}
              events={events}
              log={session !== null ? session.log : [fallbackSnapshot]}
              selected={session !== null ? session.selected : 0}
              pcLine={highlightLine}
              lastRewindMs={lastRewindMs}
              bench={bench}
              onSelect={rewindTo}
              onBench={onBench}
              onReenter={state.native.available || session !== null ? (step) => void onReenter(step) : undefined}
              reentering={liveBusy}
              onClose={() => frame.onToggle('timeline')}
            />
          </>
        )}
        </div>
      </div>
    </Frame>
  );
}
