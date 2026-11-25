import {
  type DragEvent,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from 'react';
import type { RewindBench } from './state/bench.ts';
import { CloseDialog } from './panels/editor/close-dialog.tsx';
import { Editor } from './panels/editor/editor.tsx';
import { EditorTabs, isTabDrag } from './panels/editor/editor-tabs.tsx';
import {
  downloadText,
  openDropped,
  openFiles,
  openFolder,
  reconnectFolder,
} from './platform/local-files.ts';
import { Explorer } from './panels/explorer/explorer.tsx';
import { Notebook } from './panels/notebook/notebook.tsx';
import { peekNextLine } from './interp/interpreter.ts';
import type { MapScene } from './game/map-scene.ts';
import { roomLinks } from './game/map-model.ts';
import { MapView } from './game/map-view.tsx';
import type { Session } from './state/session.ts';
import { actions, store } from './state/app-store.ts';
import { openFileNotice } from './state/files/explorer-model.ts';
import { computeDiagnostics } from './state/diagnostics.ts';
import { unsavedDiskFiles } from './state/files/local-sources.ts';
import { openFile } from './state/session-actions.ts';
import type { Diagnostic, WorkspaceFile, WorkspaceState } from './state/types.ts';
import type { SourceError } from './interp/types.ts';
import type { ValueView } from './panels/editor/decorations/value-widgets.ts';
import { functionRange, notExecutedLines } from './state/executed-lines.ts';
import { icons } from './shell/icons.tsx';
import {
  clampDockWidth,
  clampTimelineHeight,
  type Layout,
  type PanelName,
} from './shell/layout.ts';
import { Rail, ResizeHandle, type RunControls, TopBar, useLayout } from './shell/shell-parts.tsx';
import { Timeline } from './panels/timeline/timeline.tsx';
import { buildEvents, liveHeapBytes } from './state/timeline-events.ts';

const BENCH_COUNT = 100;
const ZOOM_STEPS = [0.6, 0.75, 0.9, 1, 1.15, 1.3, 1.5];
const NO_DIAGNOSTICS: readonly Diagnostic[] = [];
const ALL_PANELS: ReadonlySet<PanelName> = new Set(['files', 'code', 'inspector', 'timeline']);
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
  const file = openFile(state);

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
  const frame = { layout, onToggle: toggle, explorer };
  const pane = (props: Omit<EditorPaneProps, 'state' | 'file' | 'onRequestClose'>) =>
    file === null ? null : (
      <EditorPane state={state} file={file} onRequestClose={requestClose} {...props} />
    );

  let body: ReactNode;
  if (file === null) body = <EmptyWorkspace state={state} frame={frame} />;
  else if (state.session === null) {
    body = <EditorOnly state={state} file={file} frame={frame} pane={pane} />;
  } else {
    body = (
      <Workbench
        state={state}
        session={state.session}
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
      topbar={<TopBar fileName={null} run={null} onReset={null} />}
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
  // Run view (Workbench only): lines not run yet, line-end values, the runtime error.
  notExecuted?: ReadonlySet<number> | null;
  values?: ValueView | null;
  runtimeError?: SourceError | null;
  onRequestClose(id: string | null): void;
}

type PaneFactory = (props: Omit<EditorPaneProps, 'state' | 'file' | 'onRequestClose'>) => ReactNode;

// Tabs, then the editor of the active tab.
function EditorPane(props: EditorPaneProps) {
  const { state, file, highlightLine, highlightKind, extra, onRequestClose } = props;
  const { notExecuted = null, values = null, runtimeError = null } = props;
  // Recomputed on every edit; cheap enough to need no debounce (well within 500 ms).
  // Files run by clang + lldb-dap show clang's own messages, not the TS interpreter's.
  const nativeMode = state.session?.native === true || (state.native.available && state.sourceError !== null && state.session === null);
  const compiler = state.native.fileId === file.id ? state.native.diagnostics : NO_DIAGNOSTICS;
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
  const errors = diagnostics.filter((d) => d.severity === 'error').length;
  const warnings = diagnostics.length - errors;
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
            <span className="badge orange" title={`${errors} error(s)`}>
              ✕ {errors}
            </span>
          )}
          {warnings > 0 && (
            <span className="badge gold" title={`${warnings} unsupported feature(s)`}>
              ⚠ {warnings}
            </span>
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
          breakpoints={state.breakpoints}
          values={values}
          onToggleBreakpoint={actions.toggleBreakpoint}
          onLineEdits={actions.applyLineEdits}
          onChange={actions.editOpenFile}
          onSave={actions.saveOpenFile}
          onNewFile={actions.createFile}
          onCloseFile={() => onRequestClose(store.getState().openFileId)}
          onOpenFolder={() => void openFolder()}
        />
      </div>
    </>
  );
}

interface WorkbenchProps {
  state: WorkspaceState;
  session: Session;
  file: WorkspaceFile;
  frame: FrameProps;
  onResize(change: Partial<Layout>): void;
  pane: PaneFactory;
}

// Shown while the open file has no run session (it does not parse, or it is a header).
// The editor stays usable so the user can fix the code, then Reset builds the session.
function EditorOnly({
  state,
  file,
  frame,
  pane,
}: {
  state: WorkspaceState;
  file: WorkspaceFile;
  frame: FrameProps;
  pane: PaneFactory;
}) {
  const error = state.sourceError;
  const headerNotice = openFileNotice(file);
  // The parser's raw message ("Unsupported character") says little; the editor's own reason
  // for that line ("Strings are not supported yet.") says why.
  const reason = useMemo(() => {
    if (error === null) return null;
    const onLine = computeDiagnostics(file.text).find(
      (d) => d.line === error.line && d.severity === 'error',
    );
    return onLine === undefined ? error.message : onLine.message.replace(/`/g, '');
  }, [error, file.text]);
  const unsupported = reason !== null && error !== null && reason !== error.message;
  const native = state.native;
  const nativeHere = native.available && native.fileId === file.id;
  const compiling = native.available && native.status === 'running';
  return (
    <Frame
      frame={frame}
      available={FILES_ONLY}
      topbar={
        <TopBar
          fileName={file.name}
          run={null}
          onReset={file.kind === 'c' ? actions.reset : null}
        />
      }
    >
      <div className="editor-only">
        {(headerNotice !== null || error !== null || state.notice !== null || compiling) && (
          <div className="editor-notes">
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
            {error !== null && !compiling && (
              <div className="toast error" role="alert" data-testid="error">
                Line {error.line}: {nativeHere ? error.message : reason}{' '}
                {nativeHere
                  ? '(clang). Fix it, then press Restart.'
                  : unsupported
                    ? native.available
                      ? 'Press Restart to run it with clang.'
                      : 'The built-in interpreter runs a small part of C; start pnpm dev with clang and lldb-dap installed to run real C.'
                    : 'Fix it, then press Restart.'}
              </div>
            )}
            <StorageNotice notice={state.notice} />
          </div>
        )}
        {pane({
          highlightLine: error === null ? null : error.line,
          highlightKind: 'error',
        })}
      </div>
    </Frame>
  );
}

function Workbench({ state, session, file, frame, onResize, pane }: WorkbenchProps) {
  const { layout } = frame;
  const editorText = file.text;
  const sourceError = state.sourceError;
  const [lastRewindMs, setLastRewindMs] = useState<number | null>(null);
  const [bench, setBench] = useState<RewindBench | null>(null);
  const [zoomIndex, setZoomIndex] = useState(ZOOM_STEPS.indexOf(1));
  const [hover, setHover] = useState<string | null>(null);
  const rooms = useMemo(() => session.program.functions.map((fn) => fn.name), [session.program]);
  const links = useMemo(() => roomLinks(session.program), [session.program]);
  const rewindStart = useRef<number | null>(null);
  const scene = useRef<MapScene | null>(null);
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

  const current = session.log[session.selected];
  const running = current.status === 'running';
  const events = useMemo(
    () => buildEvents(session.log, session.program),
    [session.log, session.program],
  );
  const next = peekNextLine(current, session.program);
  const nextLine = typeof next === 'number' ? next : null;
  const runtimeError = current.status === 'error' ? current.error : null;
  const shownError = sourceError ?? runtimeError;
  const highlightLine = runtimeError !== null ? runtimeError.line : nextLine;
  const dirty = editorText !== session.source;
  const topFrame = current.frames[current.frames.length - 1];
  const topFn = topFrame?.fn ?? 'main';
  const notExecuted = useMemo(
    () => notExecutedLines(session, session.selected),
    [session, session.selected],
  );
  // Values of the paused frame, only inside its function. None after the run ended.
  const lineCount = useMemo(() => session.source.split('\n').length, [session.source]);
  const values = useMemo<ValueView | null>(() => {
    if (current.status !== 'running' || topFrame === undefined) return null;
    const range = functionRange(session.program, topFrame.fn, lineCount);
    return range === null ? null : { vars: topFrame.vars, ...range };
  }, [current, topFrame, session.program, lineCount]);
  const hasBreakpoints = state.breakpoints.size > 0;

  const onDrawn = useCallback(() => {
    if (rewindStart.current === null) return;
    setLastRewindMs(performance.now() - rewindStart.current);
    rewindStart.current = null;
  }, []);

  const onScene = useCallback((created: MapScene | null) => {
    scene.current = created;
  }, []);

  function rewindTo(step: number): void {
    rewindStart.current = performance.now();
    actions.select(step);
  }

  function onBench(): void {
    const target = scene.current;
    if (target === null) return;
    setBench(actions.benchmarkRewinds((s) => target.showSnapshot(s), BENCH_COUNT));
    const after = store.getState().session;
    if (after !== null) target.showSnapshot(after.log[after.selected]);
  }

  const run: RunControls = {
    running,
    canStepBack: session.selected > 0,
    dirty,
    // With breakpoints, RUN stops at the next one (Continue).
    onRun: hasBreakpoints ? actions.continueRun : actions.runToEnd,
    runLabel: hasBreakpoints ? 'Continue to the next breakpoint' : 'Run to end',
    onStep: actions.stepOver,
    onStepBack: () => rewindTo(session.selected - 1),
    onResume: actions.resumeWithEdits,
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
      topbar={<TopBar fileName={file.name} run={run} onReset={actions.reset} />}
    >
      <div className="workbench" ref={bench_}>
        <div className="upper" ref={upper}>
          <main className="stage">
            <div className="stage-head">
              <div className="group">
                <span className="live-dot" />
                <span className="stage-title">Dungeon stage // 2.5D crypt</span>
                <span className="chip">
                  {current.status === 'terminated' ? 'exit' : `${topFn}()`} · line{' '}
                  {highlightLine ?? '—'}
                </span>
              </div>
              <div className="group">
                <span className="chip plain">ISOMETRIC · 2:1</span>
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
                  onClick={() => setZoomIndex(ZOOM_STEPS.indexOf(1))}
                >
                  ⌖
                </button>
              </div>
            </div>

            <div className="stage-canvas">
              <div className="glow purple" />
              <div className="glow green" />
              <MapView
                rooms={rooms}
                links={links}
                snapshot={current}
                zoom={ZOOM_STEPS[zoomIndex]}
                onDrawn={onDrawn}
                onScene={onScene}
                onHover={setHover}
              />

              <div className="toasts">
                {shownError !== null && (
                  <div className="toast error" role="alert" data-testid="error">
                    Line {shownError.line}: {shownError.message}
                  </div>
                )}
                <StorageNotice notice={state.notice} />
                {session.notice !== null && (
                  <div className="toast notice" data-testid="notice">
                    {session.notice}
                  </div>
                )}
                {dirty && (
                  <div className="toast dirty" data-testid="dirty">
                    Editor has unapplied edits
                  </div>
                )}
              </div>

              <div className="legend">
                <div>
                  <span className="dot green" />
                  Green room: the function running now
                </div>
                <div>
                  <span className="dot purple" />
                  Grave: a live malloc block
                </div>
                <div>
                  <span className="dot orange" />
                  Ghost: a block never freed at exit
                </div>
              </div>

              {layout.inspector && (
                <Notebook
                  snapshot={current}
                  nextLine={nextLine}
                  hover={hover}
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
                  highlightLine,
                  highlightKind: runtimeError !== null ? 'error' : 'next',
                  notExecuted,
                  values,
                  runtimeError,
                  extra: (
                    <>
                      <span className="badge cyan" title={session.native ? 'Compiled by clang, recorded with lldb-dap' : 'Built-in TypeScript interpreter'}>
                        {session.native ? 'clang + LLDB' : 'C subset'}
                      </span>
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
              </aside>
            </>
          )}
        </div>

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
