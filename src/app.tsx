import {
  type DragEvent,
  lazy,
  type ReactNode,
  Suspense,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { RewindBench } from './state/bench.ts';
import { CloseDialog } from './panels/editor/close-dialog.tsx';
import { ConsolePanel } from './panels/console/console.tsx';
import { Editor, type EditorStatus } from './panels/editor/editor.tsx';
import { EditorTabs, isTabDrag } from './panels/editor/editor-tabs.tsx';
import { CodingWorkbench } from './panels/editor/coding-workbench.tsx';
import type { PlaybackRate } from './state/manor-presentation.ts';
import { HelpModal } from './panels/help/help.tsx';
import {
  downloadText,
  openDropped,
  openFiles,
  openFolder,
  reconnectFolder,
} from './platform/local-files.ts';
import { Explorer } from './panels/explorer/explorer.tsx';
import { Notebook } from './panels/notebook/notebook.tsx';
import { peekNextLine, peekNextStmt } from './interp/interpreter.ts';
import { roomLinks } from './game/map-model.ts';
import { ManorPlay } from './game/manor-play.tsx';
import type { ManorPlayHandle } from './game/manor-play.tsx';
import { firstChangedLine, type Session } from './state/session.ts';
import {
  type ManorCue,
  type ManorMapHandle,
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
import { computeDiagnostics } from './state/diagnostics.ts';
import { unsavedDiskFiles } from './state/files/local-sources.ts';
import { KEY } from './state/keys.ts';
import { functionsOf } from './state/native/to-session.ts';
import { projectPath } from './state/native/native-run.ts';
import {
  buildProjectIndex,
  projectFileByPath,
  symbolAtCursor,
  symbolByRoom,
} from './state/project.ts';
import { activeDebugSession, atWorkspaceBreakpoint, openFile } from './state/session-actions.ts';
import { acceptedSource, hasUnappliedEdits } from './state/source-history.ts';
import type { Diagnostic, WorkspaceFile, WorkspaceState } from './state/types.ts';
import type { Snapshot, SourceError } from './interp/types.ts';
import type { ValueView } from './panels/editor/decorations/value-widgets.ts';
import { functionRange, notExecutedLines } from './state/executed-lines.ts';
import { icons } from './shell/icons.tsx';
import {
  clampDockWidth,
  clampTimelineHeight,
  dockWidthForDebugView,
  type Layout,
  type PanelName,
} from './shell/layout.ts';
import { Rail, ResizeHandle, type RunControls, TopBar, useLayout } from './shell/shell-parts.tsx';
import { Timeline } from './panels/timeline/timeline.tsx';
import { buildEvents, liveHeapBytes } from './state/timeline-events.ts';

const MapView = lazy(async () => ({ default: (await import('./game/map-view.tsx')).MapView }));
const GALLERY_URL = `${import.meta.env.BASE_URL}manor-assets.html`;
const BENCH_COUNT = 100;
const ZOOM_STEPS = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5];
const ALL_PANELS: ReadonlySet<PanelName> = new Set(['files', 'code', 'inspector', 'console', 'timeline']);
const EDIT_PANELS: ReadonlySet<PanelName> = new Set(['files', 'code']);
const FILES_ONLY: ReadonlySet<PanelName> = new Set(['files']);

// Closing a tab: a file whose edits are not on disk asks first (save, discard, cancel).
// Other files close at once; their edits stay in the workspace (user files are autosaved).
function needsCloseQuestion(file: WorkspaceFile | undefined): file is WorkspaceFile {
  return file !== undefined && file.backing !== undefined && file.text !== file.savedText;
}

function folderNameOf(state: WorkspaceState, origin: string): string {
  return state.folders.find((f) => `folder:${f.id}` === origin)?.name ?? 'folder';
}

export function App() {
  const state = useSyncExternalStore(store.subscribe, store.getState);
  const { layout, toggle, set: setLayout } = useLayout();
  const [closing, setClosing] = useState<string | null>(null);
  const [dropping, setDropping] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const file = openFile(state);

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

  const requestClose = useCallback((id: string | null) => {
    if (id === null) return;
    const target = store.getState().files.find((f) => f.id === id);
    if (needsCloseQuestion(target)) setClosing(id);
    else actions.closeTab(id);
  }, []);

  // Leaving the page with edits not written to disk asks the browser's "leave site?" question.
  const unsaved = unsavedDiskFiles(state).length > 0;
  useEffect(() => {
    if (!unsaved) return undefined;
    function onLeave(e: BeforeUnloadEvent): void {
      e.preventDefault();
    }
    window.addEventListener('beforeunload', onLeave);
    return () => window.removeEventListener('beforeunload', onLeave);
  }, [unsaved]);

  // With no tab open the explorer is the way back in, so it stays visible.
  const explorer =
    layout.files || file === null ? (
      <FilesPanel state={state} onClose={() => toggle('files')} />
    ) : null;
  const frame = { layout, onToggle: toggle, explorer, onOpenHelp: () => setHelpOpen(true) };
  const pane = (props: Omit<EditorPaneProps, 'state' | 'file' | 'onRequestClose'>) =>
    file === null ? null : (
      <EditorPane state={state} file={file} onRequestClose={requestClose} {...props} />
    );

  const debugSession = activeDebugSession(state);
  const activeSession = state.mode === 'debug' ? debugSession : state.session;

  let body: ReactNode;
  if (file === null) body = <EmptyWorkspace state={state} frame={frame} />;
  else {
    body = (
      <Workbench
        state={state}
        session={activeSession}
        file={file}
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
            <span className="pixel">Drop to open</span>
            <span>.c and .h files, or a folder</span>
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
    <div className="toast notice closable" data-testid="storage-notice">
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
    <div className="shell">
      {topbar}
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
          <button type="button" className="btn-chip green" onClick={actions.createFile}>
            + New file
          </button>
          <button type="button" className="btn-chip" onClick={() => void openFiles()}>
            Open file…
          </button>
          <button type="button" className="btn-chip" onClick={() => void openFolder()}>
            Open folder…
          </button>
        </div>
        <div className="empty-hint">
          Pick a file in Files, or drop .c and .h files or a folder anywhere.
        </div>
        <StorageNotice notice={state.notice} />
      </div>
    </Frame>
  );
}

function FilesPanel({ state, onClose }: { state: WorkspaceState; onClose: () => void }) {
  return (
    <Explorer
      files={state.files}
      folders={state.folders}
      openFileId={state.openFileId}
      openTabs={state.openTabs}
      onOpen={actions.openFile}
      onCreate={actions.createFile}
      onRename={actions.renameFile}
      onDelete={actions.deleteFile}
      onClose={onClose}
      onOpenFiles={() => void openFiles()}
      onOpenFolder={() => void openFolder()}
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
  onRequestClose(id: string | null): void;
}

type PaneFactory = (props: Omit<EditorPaneProps, 'state' | 'file' | 'onRequestClose'>) => ReactNode;

// Tabs, then the editor of the active tab.
function EditorPane(props: EditorPaneProps) {
  const { state, file, highlightLine, highlightKind, extra, onRequestClose } = props;
  const { notExecuted = null, changed = null, values = null, runtimeError = null, jumpTo = null } = props;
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
  const nativeMode =
    state.session?.native === true ||
    compiler.length > 0 ||
    (state.native.available && state.sourceError !== null && state.session === null);
  const diagnostics = useMemo(() => {
    const found = file.kind !== 'c' ? [] : nativeMode ? [...compiler] : computeDiagnostics(file.text);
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
  }, [file.kind, file.text, runtimeError, nativeMode, compiler]);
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
          onNew={actions.createFile}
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
          copyOfId={file.copyOfId ?? null}
          text={file.text}
          highlightLine={highlightLine}
          highlightKind={highlightKind}
          diagnostics={diagnostics}
          notExecuted={notExecuted}
          changedLines={changed}
          breakpoints={state.breakpoints}
          values={values}
          jumpTo={jumpTo}
          onCursor={actions.setCursor}
          onStatus={setStatus}
          onToggleBreakpoint={actions.toggleBreakpoint}
          onLineEdits={actions.applyLineEdits}
          onChange={actions.editOpenFile}
          onSave={actions.saveOpenFile}
          onNewFile={actions.createFile}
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
          <span>{file.kind === 'h' ? 'C Header' : 'C'}</span>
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

const EMPTY_PROGRAM = { functions: [] };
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
  const editorText = file.text;
  const sourceError = state.sourceError;
  const headerNotice = openFileNotice(file);
  const native = state.native;
  const nativeHere = native.available && native.fileId === file.id;
  const compiling = native.available && native.status === 'running';
  const [lastRewindMs, setLastRewindMs] = useState<number | null>(null);
  const [bench, setBench] = useState<RewindBench | null>(null);
  const [zoomIndex, setZoomIndex] = useState(ZOOM_STEPS.indexOf(1));
  const [hover, setHover] = useState<string | null>(null);
  // Manor (3D walk-through) or the call map (Phaser). Both show the same snapshot.
  const [view, setView] = useState<'manor' | 'map'>('manor');
  const [cue, setCue] = useState<ManorCue | null>(null);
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
  const manorHandle = useRef<ManorPlayHandle | null>(null);
  const project = useMemo(() => buildProjectIndex(state, file), [state.files, state.folders, file]);
  const projectRef = useRef(project);
  const purposes = useMemo(() => projectRoomPurposes(project, state.files), [project, state.files]);
  const orderedRooms = useMemo(() => orderProjectRooms(project, state.files), [project, state.files]);
  const rooms = useMemo(() => {
    if (project.isFolder || !isDebug) return orderedRooms;
    if (session !== null && session.program.functions.length > 0) {
      return orderedRooms.filter(name => session.program.functions.some(fn => fn.name === name));
    }
    return orderedRooms;
  }, [project, orderedRooms, isDebug, session]);
  // A draft may be incomplete. Keep the accepted run's world until Apply succeeds.
  const acceptedWorld = useRef({ program: session?.program, project, rooms, purposes });
  if (!isDebug || acceptedWorld.current.program !== session?.program) {
    acceptedWorld.current = { program: session?.program, project, rooms, purposes };
  }
  const world = acceptedWorld.current;
  projectRef.current = world.project;
  // The function room that holds the editor caret, so moving the caret walks the manor character.
  const cursorRoom = useMemo(
    () => symbolAtCursor(project, file.id, state.cursor.line)?.room ?? null,
    [project, file.id, state.cursor.line],
  );
  const links = useMemo(
    () => roomLinks(session?.program ?? EMPTY_PROGRAM),
    [session],
  );
  const rewindStart = useRef<number | null>(null);
  const scene = useRef<ManorMapHandle | null>(null);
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
  const isDebugFile =
    isDebug &&
    (current.file !== undefined
      ? projectPath(file) === current.file || file.name === current.file
      : state.debugFileId === file.id);
  // In multi-file debug mode, stepping into another .c file opens its tab automatically.
  const lastFollowedStep = useRef<number | null>(null);
  useEffect(() => {
    if (!isDebug || session === null || current.file === undefined) {
      lastFollowedStep.current = null;
      return;
    }
    if (coding !== null || lastFollowedStep.current === session.selected) return;
    lastFollowedStep.current = session.selected;
    const target = projectFileByPath(store.getState(), file, current.file);
    if (target !== null && target.id !== file.id) actions.openFile(target.id);
  }, [isDebug, session, current.file, file, coding]);
  const running = isDebug && current.status === 'running';
  const events = useMemo(
    () => (session !== null ? buildEvents(session.log, session.program) : []),
    [session],
  );
  const next = session !== null ? peekNextLine(current, session.program) : 'done';
  const nextLine = typeof next === 'number' ? next : null;
  const runtimeError = isDebug && current.status === 'error' ? current.error : null;
  const draftError = session?.native && native.status !== 'failed' ? null : sourceError;
  // In Edit mode, only surface clang compile errors after an explicit Start Debug failure
  // (never spam TS-subset parse errors while browsing real C project files).
  const shownError = isDebug
    ? (draftError ?? runtimeError)
    : nativeHere && native.status === 'failed'
      ? sourceError
      : !native.available && sourceError !== null && session === null
        ? sourceError
        : null;
  const highlightLine = runtimeError !== null ? runtimeError.line : nextLine;
  const acceptedText = acceptedSource(state, file);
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
  const hasBreakpoints = state.breakpoints.size > 0;
  const visited = useMemo(() => {
    const names = new Set<string>();
    if (session === null) return names;
    for (let i = 0; i <= session.selected; i += 1) {
      for (const f of session.log[i].frames) names.add(f.fn);
    }
    return names;
  }, [session]);
  const manorMode = isDebug ? 'night' : 'day';
  const atBreakpoint = isDebug && !dirty && nextLine !== null && state.breakpoints.has(nextLine);
  const watchValue = watchedValue(current, watch);
  const watchInRoom = watch?.fn === topFn && watchValue !== undefined;
  const statement = session === null || session.native ? undefined : peekNextStmt(current, session.program);
  const route = statement?.kind === 'if' ? 'choice' : statement?.kind === 'while' ? 'loop' : null;
  const patchState = shownError !== null ? 'rejected' : dirty ? 'proposed' : null;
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

  // An edit drops the last cue: the map shows the proposed patch instead.
  useEffect(() => setCue(null), [editorText]);

  const onDrawn = useCallback(() => {
    if (rewindStart.current === null) return;
    setLastRewindMs(performance.now() - rewindStart.current);
    rewindStart.current = null;
  }, []);

  const onScene = useCallback((created: ManorMapHandle | null) => {
    scene.current = created;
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
    if (entering && view === 'manor' && !gameFocused) {
      focusedForDebug.current = true;
      focusGame();
    } else if (leaving && focusedForDebug.current) {
      focusedForDebug.current = false;
      if (gameFocused) focusGame();
    }
  }, [isDebug, view, gameFocused, focusGame]);
  const showPanel = useCallback((name: PanelName) => {
    const { layout: now, onToggle } = frameRef.current;
    if (!now[name]) onToggle(name);
  }, []);
  // Switching Play (map >= 60%) vs Explore (editor >= 60%) adjusts the split ratio (1.4).
  const lastDebugView = useRef(state.debugView);
  useEffect(() => {
    if (!isDebug) {
      lastDebugView.current = state.debugView;
      return;
    }
    if (lastDebugView.current !== state.debugView) {
      lastDebugView.current = state.debugView;
      const room = upper.current?.clientWidth ?? window.innerWidth;
      onResize({ dockWidth: dockWidthForDebugView(state.debugView, room) });
    }
    if (state.debugView === 'explore') showPanel('code');
  }, [isDebug, state.debugView, showPanel, onResize]);
  const onManorSource = useCallback(
    (fn: string, line?: number, path?: string) => {
      const s = store.getState();
      const active = s.files.find(item => item.id === projectRef.current.symbols[0]?.fileId)
        ?? openFile(s);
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
      const text = openFile(s)?.text ?? '';
      const target =
        line ??
        functionsOf(text).find((f) => f.name === fn)?.line ??
        s.session?.program.functions.find((f) => f.name === fn)?.line;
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
      (symbol?.fileId ?? projectRef.current.symbols[0]?.fileId)) ?? openFile(state);
    const recorded = path && active ? projectFileByPath(state, active, path) : null;
    const fileId = recorded?.id ?? symbol?.fileId;
    if (fileId && state.openFileId !== fileId) actions.openFile(fileId);
    const selected = openFile(store.getState());
    if (!selected) return;
    const fn = symbol?.fn ?? room;
    const accepted = acceptedSource(store.getState(), selected) ?? selected.text;
    setCoding(previous => previous &&
      (previous.fileId === selected.id || selected.copyOfId === previous.fileId)
      ? { ...previous, room: fn, name }
      : { fileId: selected.id, room: fn, name, baseline: accepted });
  }, []);
  const onManorExplore = useCallback(() => {
    setAnimating(false);
    actions.setDebugView('explore');
  }, []);
  const onManorFollow = useCallback(() => actions.setDebugView('play'), []);
  const onManorPause = useCallback(() => setAnimating(false), []);
  const codingVisible = coding !== null &&
    (coding.fileId === file.id || file.copyOfId === coding.fileId);
  useEffect(() => {
    if (acceptedText === null || !codingVisible) return;
    setCoding(previous => previous && previous.baseline !== acceptedText
      ? { ...previous, baseline: acceptedText } : previous);
  }, [acceptedText, codingVisible]);

  const canAnimate = running && !dirty && !compiling && view === 'manor';
  const playsTrace = animating && canAnimate;
  const visibleExecution = isDebug && !dirty && execution?.snapshot === current ? execution : null;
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

  function captureBeat(before: Snapshot, after: Session | null, animate = false): void {
    if (after === null || after.selected === 0 || after.log[after.selected] === before) return;
    const next = after.log[after.selected];
    const beat = describeExecutionBeat(after.log[after.selected - 1], next, after.program, stoppedAtBreakpoint(after));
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
    const after = store.getState().session;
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
    const after = store.getState().session;
    if (after === null) return;
    captureBeat(before, after, animate);
    setCue(
      stoppedAtBreakpoint(after)
        ? { kind: 'breakpoint' }
        : manorStepCue(before, after.log[after.selected], after.program, watch),
    );
  }

  const advanceTrace = useEffectEvent(() => {
    if (!playsTrace) return true;
    if (manorHandle.current === null || manorHandle.current.isPresenting()) return false;
    const before = current;
    stepWithCue(actions.stepIn, true);
    const after = store.getState().session;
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

  function onStep(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    stepWithCue(actions.stepOver);
  }

  function onStepIn(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    stepWithCue(actions.stepIn);
  }

  function onNextChange(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    const before = current;
    actions.nextChange();
    captureBeat(before, store.getState().session);
  }

  function onStepOut(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    stepWithCue(actions.stepOut);
  }

  function onRun(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    if (hasBreakpoints) actions.continueRun();
    else actions.runToEnd();
    captureBeat(current, store.getState().session);
    setCue(stoppedAtBreakpoint(store.getState().session) ? { kind: 'breakpoint' } : null);
  }

  function onRunToEnd(): void {
    if (!running || dirty || compiling) return;
    actions.setDebugView('play');
    setAnimating(false);
    actions.runToEnd();
    captureBeat(current, store.getState().session);
    setCue(null);
  }

  function onReset(): void {
    setAnimating(false);
    setExecution(null);
    actions.reset();
    setCue(store.getState().sourceError !== null ? { kind: 'patch-rejected' } : null);
  }

  function onResume(): void {
    setAnimating(false);
    setExecution(null);
    const before = session;
    actions.resumeWithEdits();
    const after = store.getState();
    if (after.sourceError !== null) {
      setCue({ kind: 'patch-rejected' });
      return;
    }
    const accepted = after.session;
    const line =
      before === null || accepted === null ? null : firstChangedLine(before.source, accepted.source);
    setCue(
      before === null || accepted === null || line === null
        ? null
        : manorPatchCue(before.program, accepted.program, line, topFn),
    );
  }

  function onBench(): void {
    const target = view === 'manor' ? manorHandle.current : scene.current;
    if (target === null) return;
    setAnimating(false);
    setExecution(null);
    setCue(null);
    setBench(actions.benchmarkRewinds((s) => target.showSnapshot(s), BENCH_COUNT));
    const after = store.getState().session;
    if (after !== null) target.showSnapshot(after.log[after.selected]);
  }

  const run: RunControls = {
    running: running && !dirty && !compiling,
    sceneTransport: view === 'manor',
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
    onToggleView: () => {
      setAnimating(false);
      actions.toggleDebugView();
    },
    onStop: () => {
      setAnimating(false);
      setExecution(null);
      actions.stopDebug();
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
      available={isDebug ? ALL_PANELS : EDIT_PANELS}
      topbar={
        <TopBar
          mode={state.mode}
          fileName={file.name}
          canDebug={file.kind === 'c'}
          onStartDebug={file.kind === 'c' ? actions.startDebug : null}
          onOpenHelp={frame.onOpenHelp}
          run={isDebug ? run : null}
          onReset={isDebug ? onReset : null}
        />
      }
    >
      <div className="workbench" ref={bench_}>
        <div className="upper" ref={upper}>
          <main className="stage">
            <div className="stage-head">
              <div className="group">
                <span className="live-dot" />
                <span className="stage-title">Haunted manor</span>
                <span className="chip">
                  {!isDebug
                    ? `${project.name} · ${rooms.length} room(s)`
                    : current.status === 'terminated' ? 'Execution finished'
                      : `${current.status === 'error' ? 'Stopped' : 'Next'}: ${topFn}() · line ${highlightLine ?? '—'}`}
                </span>
              </div>
              <div className="group">
                <button type="button" className="btn-chip" aria-pressed={gameFocused}
                  onClick={focusGame}>{gameFocused ? 'Restore panels' : 'Focus game'}</button>
                <button
                  type="button"
                  className="btn-chip"
                  onClick={() => {
                    setAnimating(false);
                    setExecution(null);
                    setView(view === 'manor' ? 'map' : 'manor');
                    setHover(null);
                  }}
                >
                  {view === 'manor' ? 'Call map' : 'Explore manor'}
                </button>
                {view === 'map' && (
                  <>
                    <a className="asset-gallery-link" href={GALLERY_URL} target="_blank" rel="noopener">
                      Asset gallery
                    </a>
                    <span className="chip plain">{manorMode === 'day' ? 'Day' : 'Night'}</span>
                    <div className="zoom" aria-label="Map rooms">
                      <button type="button" aria-label="Pan map left" onClick={() => scene.current?.pan(-1)}>
                        ‹
                      </button>
                      <button type="button" aria-label="Pan map right" onClick={() => scene.current?.pan(1)}>
                        ›
                      </button>
                    </div>
                  </>
                )}
                <button
                  type="button"
                  className="btn-chip"
                  aria-label="Manor sound"
                  aria-pressed={!muted}
                  onClick={() => setMuted((value) => !value)}
                >
                  Sound {muted ? 'off' : 'on'}
                </button>
                <div className="zoom">
                  <button
                    type="button"
                    title="Zoom out"
                    onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
                  >
                    −
                  </button>
                  <span>{Math.round(ZOOM_STEPS[zoomIndex] * 100)}%</span>
                  <button
                    type="button"
                    title="Zoom in"
                    onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
                  >
                    +
                  </button>
                </div>
                <button
                  type="button"
                  className="btn-icon boxed"
                  title="Reset view"
                  onClick={() => {
                    if (view === 'map') scene.current?.resetView();
                    else manorHandle.current?.resetView();
                    setZoomIndex(ZOOM_STEPS.indexOf(1));
                  }}
                >
                  ⌖
                </button>
              </div>
            </div>

            <div className="stage-canvas manor-stage">
              <div className={`manor-map-frame ${
                isDebug && state.debugView === 'explore' ? 'explore' : ''}`}
                data-coding={codingVisible}>
              {view === 'manor' ? (
                <ManorPlay
                  rooms={world.rooms}
                  purposes={world.purposes}
                  snapshot={presented.snapshot}
                  execution={presented.beat}
                  nextInstruction={nextInstruction}
                  stepBlockedReason={stepBlockedReason}
                  sourcePreview={sourcePreview}
                  sourceName={state.files.find(item => item.id === state.debugFileId)?.name}
                  progress={isDebug && session !== null ? {
                    canStepBack: session.selected > 0 && !dirty && !compiling,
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
                  animating={playsTrace}
                  animateTransition={visibleExecution?.selection.kind === 'advance' && visibleExecution.selection.animate}
                  onToggleAnimation={() => {
                    if (!canAnimate) return;
                    actions.setDebugView('play');
                    setAnimating(value => !value);
                  }}
                  playbackRate={playbackRate}
                  onPlaybackRate={setPlaybackRate}
                  executionMode={session?.native ? 'Recorded C' : 'C interpreter'}
                  mode={manorMode}
                  muted={muted}
                  zoom={ZOOM_STEPS[zoomIndex]}
                  cursorRoom={isDebug && state.debugView === 'play' ? null : cursorRoom}
                  followExecution={isDebug && state.debugView === 'play'}
                  frameSource={frameSource}
                  firstPerson={isDebug}
                  onDrawn={onDrawn}
                  onReady={onManorReady}
                  onSource={onManorSource}
                  onEdit={onManorEdit}
                  onDismissEdit={() => setCoding(null)}
                  onExplore={onManorExplore}
                  onFollow={onManorFollow}
                  onPause={onManorPause}
                  onFallback={() => setView('map')}
                />
              ) : (
                <Suspense fallback={<p className="manor-loading" role="status">Opening the call map…</p>}>
                  <MapView
                    rooms={rooms}
                    links={links}
                    visited={visited}
                    snapshot={current}
                    cue={cue}
                    mode={manorMode}
                    muted={muted}
                    patchState={patchState}
                    atBreakpoint={atBreakpoint}
                    watching={watchInRoom}
                    route={route}
                    zoom={ZOOM_STEPS[zoomIndex]}
                    onDrawn={onDrawn}
                    onScene={onScene}
                    onHover={setHover}
                  />
                </Suspense>
              )}
              {view === 'manor' && codingVisible && coding && <CodingWorkbench
                key={coding.fileId + ':' + coding.room}
                file={file} room={coding.room} selectedName={coding.name}
                baseline={coding.baseline} native={session?.native === true}
                busy={compiling} error={draftError?.message ??
                  (nativeHere && native.status === 'failed' ? native.message : null)}
                onEdit={text => {
                  const priorView = store.getState().debugView;
                  actions.editOpenFile(text);
                  actions.setDebugView(priorView);
                }}
                onCode={line => onManorSource(coding.room, line, file.path ?? file.name)}
                onApply={() => {
                  if (isDebug) onResume();
                  else actions.startDebug();
                }}
                onCancel={() => {
                  actions.editOpenFile(coding.baseline);
                }}
                onClose={() => {
                  setCoding(null);
                  upper.current?.querySelector<HTMLElement>('.manor-viewport')?.focus();
                }}
              />}

              <div className="toasts">
                {compiling && (
                  <div className="toast notice" data-testid="native-status">
                    Compiling with clang and recording the run with LLDB…
                  </div>
                )}
                {!compiling && nativeHere && native.status === 'failed' && native.message !== 'Compile failed' && (
                  <div className="toast error" data-testid="native-status">
                    The C bridge could not run this file: {native.message}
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
                          const target = projectFileByPath(store.getState(), file, shownError.file);
                          if (target !== null && target.id !== file.id) actions.openFile(target.id);
                        }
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

              {view === 'map' && (
                <div className="legend">
                  <div>
                    <span className="dot green" />
                    Lit room: the function running now
                  </div>
                  <div>
                    <span className="dot purple" />
                    Planks: allocated memory
                  </div>
                  <div>
                    <span className="dot" />
                    Outline: released memory
                  </div>
                  <div>
                    <span className="dot orange" />
                    Loose pile: a block still allocated at exit
                  </div>
                </div>
              )}
              </div>

              {isDebug && layout.inspector && (
                <Notebook
                  snapshot={current}
                  nextLine={nextLine}
                  frameLines={frameLines}
                  hover={hover}
                  watch={watch}
                  watchValue={watchValue}
                  onWatch={(name) =>
                    setWatch(watch?.fn === topFn && watch.name === name ? null : { fn: topFn, name })
                  }
                  onSelectFrame={(line, index) => {
                    const frameFile = current.frames[index]?.file;
                    if (frameFile !== undefined) {
                      const target = projectFileByPath(store.getState(), file, frameFile);
                      if (target !== null && target.id !== file.id) actions.openFile(target.id);
                    }
                    actions.setCursor(line, { kind: 'stackFrame', index }, true);
                    showPanel('code');
                  }}
                  onSelectHeap={(blockId, allocLine) => {
                    actions.setCursor(allocLine, { kind: 'heapBlock', id: blockId }, true);
                    showPanel('code');
                  }}
                  onClose={() => frame.onToggle('inspector')}
                />
              )}
            </div>
          </main>

          {layout.code && (
            <>
              <ResizeHandle
                axis="x"
                label="Drag to resize the code panel"
                onStart={() => {
                  dragStart.current = dockWidth;
                }}
                onDrag={(delta) =>
                  onResize({ dockWidth: clampDockWidth(dragStart.current - delta, upperWidth) })
                }
              />
              <aside className="dock" style={{ width: dockWidth }}>
                {pane({
                  highlightLine: isDebugFile ? highlightLine : (shownError?.line ?? null),
                  highlightKind: isDebugFile ? (runtimeError !== null ? 'error' : 'next') : 'error',
                  notExecuted,
                  changed,
                  values,
                  runtimeError: isDebugFile ? runtimeError : null,
                  jumpTo,
                  extra: (
                    <>
                      {isDebug && session !== null && (
                        <span className="badge cyan" title={session.native ? 'Compiled by clang, recorded with lldb-dap' : 'Built-in TypeScript interpreter'}>
                          {session.native ? 'clang + LLDB' : 'C subset'}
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
                })}
                {isDebug && (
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
        </div>

        {isDebug && layout.console && (
          <ConsolePanel
            snapshot={current}
            output={state.output}
            onJumpToLine={(line) => {
              actions.setCursor(line, null, true);
              showPanel('code');
            }}
            onClose={() => frame.onToggle('console')}
          />
        )}

        {isDebug && session !== null && layout.timeline && (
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
              log={session.log}
              selected={session.selected}
              pcLine={highlightLine}
              lastRewindMs={lastRewindMs}
              bench={bench}
              onSelect={rewindTo}
              onBench={onBench}
              onClose={() => frame.onToggle('timeline')}
            />
          </>
        )}
      </div>
    </Frame>
  );
}
