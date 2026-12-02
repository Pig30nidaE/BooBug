// Shared workspace state types. Panels and the game read these; only state/ changes them.
import type { SourceError } from '../interp/types.ts';
import type { Session } from './session.ts';

export interface WorkspaceFile {
  readonly id: string;
  readonly name: string;
  // 'local' is a single file opened from disk (file picker or drop).
  readonly origin: 'example' | 'user' | 'local' | `folder:${string}`;
  readonly kind: 'c' | 'h' | 'text';
  // Current text in the workspace (what the editor shows).
  readonly text: string;
  // Text at the last save or load. A file is dirty when text !== savedText.
  readonly savedText: string;
  readonly readOnly: boolean;
  // Set on a user copy made by editing an example: the id of that example.
  readonly copyOfId?: string;
  // Folder files: the path inside the folder ("src/main.c"). Absent for other origins.
  readonly path?: string;
  // Disk-backed files (folder and local): 'handle' writes back through a file handle,
  // 'download' has no handle (fallback upload), so saving downloads the text. savedText of a
  // disk-backed file is the disk text, so the dirty dot means "not written to disk".
  readonly backing?: 'handle' | 'download';
}

// An opened local folder. Its files have origin `folder:${id}`.
export interface FolderSource {
  readonly id: string;
  readonly name: string;
  // 'readwrite': saves go to disk. 'readonly': fallback upload, edits stay in this browser.
  // 'prompt': a stored handle whose permission must be granted again (after a reload).
  readonly access: 'readwrite' | 'readonly' | 'prompt';
  // Shown under the folder name (skipped files, "Open the folder again to restore it.").
  readonly notice: string | null;
}

// The local clang + lldb-dap bridge (server/bridge/). Files the TS interpreter cannot parse
// run there when it is available.
export interface NativeStatus {
  // The bridge answered at startup (pnpm dev with clang and lldb-dap installed).
  readonly available: boolean;
  readonly status: 'idle' | 'running' | 'failed';
  // The file of the last run or compile.
  readonly fileId: string | null;
  readonly message: string | null;
  // clang's errors and warnings for fileId.
  readonly diagnostics: readonly Diagnostic[];
}

// Run state of a tab that is not active, so switching tabs keeps the run where it was.
export interface ParkedRun {
  readonly session: Session | null;
  readonly sourceError: SourceError | null;
  readonly breakpoints: ReadonlySet<number>;
  readonly cursor: CursorState;
  readonly output: readonly string[];
}

// A problem shown in the editor (requirements 4.3, 4.4, 4.19).
export interface Diagnostic {
  // Project-relative path of the file (for multi-file compiler diagnostics).
  readonly file?: string;
  // 1-based line.
  readonly line: number;
  // Column range on that line, 0-based, end exclusive.
  readonly from: number;
  readonly to: number;
  readonly severity: 'error' | 'warning';
  readonly message: string;
  // 'parse': the parser's error. 'unsupported': a feature the interpreter does not run yet.
  // 'runtime': the error that stopped the run at the selected step (4.13).
  // 'compiler': clang's error or warning, for files run by the native bridge.
  readonly source: 'parse' | 'unsupported' | 'runtime' | 'compiler';
}

export type SelectionTarget =
  | { kind: 'variable'; name: string }
  | { kind: 'heapBlock'; id: number }
  | { kind: 'stackFrame'; index: number };

// One changed line range between two texts, 1-based and inclusive.
export interface LineChange {
  readonly fromLine: number;
  readonly toLine: number;
}

export interface CursorState {
  readonly line: number;
  readonly selection: SelectionTarget | null;
  // Incremented when another panel (Notebook stack, Manor) asks the editor to jump to `line`.
  readonly request?: number;
}

export type WorkspaceMode = 'edit' | 'debug' | 'flow';
export type DebugView = 'play' | 'explore';
// Pause between two flow steps after the manor finishes showing a step (FLOW_DELAY_MS).
export type FlowSpeed = 'slow' | 'normal' | 'fast';

// Where a flow was stopped, so START goes on from there (also after an edit).
export interface FlowResume {
  readonly fileId: string;
  // Project path of the file of the stopped step and of the recording's first step.
  readonly file?: string;
  readonly mainFile?: string;
  readonly fn: string;
  readonly line: number;
  // How many times the recording had reached this function line up to the stopped step.
  readonly hitCount: number;
  // The recorded source and the stopped step.
  readonly source: string;
  readonly step: number;
}

export interface WorkspaceState {
  // App-wide mode: 'edit' (day, writing code), 'debug' (night, running a session) or 'flow'
  // (a recorded run followed slowly, without breakpoints).
  readonly mode: WorkspaceMode;
  readonly flowSpeed: FlowSpeed;
  // Set by stopping a flow; cleared when a flow or debug session starts again.
  readonly flowResume: FlowResume | null;
  // Sub-view inside debug mode: 'play' (map-focused) or 'explore' (editor-focused).
  readonly debugView: DebugView;
  // The file being debugged or followed while mode is 'debug' or 'flow' (null in edit mode).
  readonly debugFileId: string | null;
  readonly files: readonly WorkspaceFile[];
  // The active tab. Always one of openTabs, or null when no tab is open.
  readonly openFileId: string | null;
  // Open editor tabs in display order.
  readonly openTabs: readonly string[];
  readonly folders: readonly FolderSource[];
  // Run state of inactive tabs, by file id.
  readonly parked: ReadonlyMap<string, ParkedRun>;
  // Run history for the open file. null when the open file has never parsed.
  readonly session: Session | null;
  // Last parse error from Reset or Resume with edits, shown until the next success.
  readonly sourceError: SourceError | null;
  readonly breakpoints: ReadonlySet<number>;
  readonly cursor: CursorState;
  readonly output: readonly string[];
  // CLI arguments and stdin text passed to native C runs.
  readonly runArgs: string;
  readonly runStdin: string;
  // Storage message (save or load failed). Separate from session.notice (resume messages).
  readonly notice: string | null;
  readonly native: NativeStatus;
}
