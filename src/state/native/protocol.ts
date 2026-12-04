// What the browser and the local bridge server (server/bridge/) exchange to run real C with
// clang and lldb-dap. Plain data only, so state/ stays free of Node and DOM (A1).

export interface NativeFile {
  // Path inside the project, '/'-separated ("src/main.c").
  readonly path: string;
  readonly text: string;
}

export interface NativeRunRequest {
  // The file to compile and run; it must define main.
  readonly main: NativeFile;
  // Other project files (headers and sources) so #include "x.h" resolves.
  readonly files: readonly NativeFile[];
  readonly stdin: string;
  // Optional CLI arguments (argv[1..]) passed to the compiled C program.
  readonly args?: readonly string[];
  readonly maxSteps?: number;
}

export interface NativeValue {
  readonly children?: Readonly<Record<string, NativeValue>>;
  readonly truncated?: boolean;
  readonly text: string;
  // Integer value when the variable holds one (int, char, long, pointer as address), else null.
  readonly num: number | null;
  readonly type: string;
}

export interface NativeFrame {
  readonly fn: string;
  // Project path of the file this frame is in (the main file, or a header).
  readonly file: string;
  // The line this frame is at (the top frame: the line about to run).
  readonly line: number;
  readonly vars: Readonly<Record<string, NativeValue>>;
}

export interface NativeHeapEvent {
  readonly kind: 'alloc' | 'free';
  // Address as hex text ("0x6000...").
  readonly ptr: string;
  readonly size: number;
  readonly line: number;
}

export interface NativeStep {
  readonly memory?: Readonly<Record<string, { readonly bytes: readonly number[]; readonly truncated: boolean }>>;
  // Frames bottom-first (main first). Only frames in the user's files.
  readonly frames: readonly NativeFrame[];
  // Heap events that happened while reaching this step.
  readonly heap: readonly NativeHeapEvent[];
  // Program output printed while reaching this step.
  readonly output: string;
}

export interface NativeDiagnostic {
  // Project-relative path of the file this diagnostic belongs to (when known).
  readonly file?: string;
  readonly line: number;
  readonly column: number;
  readonly severity: 'error' | 'warning';
  readonly message: string;
}

export interface NativeEnd {
  readonly status: 'terminated' | 'error';
  readonly exitCode: number | null;
  // Why it stopped with an error (crash description, step limit).
  readonly message: string | null;
  readonly line: number | null;
  // Events and output produced after the final observed stop, without another source step.
  readonly heap?: readonly NativeHeapEvent[];
  readonly output?: string;
}

export type NativeRunResult =
  | { readonly ok: false; readonly stage: 'compile'; readonly diagnostics: readonly NativeDiagnostic[]; readonly message: string }
  | { readonly ok: false; readonly stage: 'bridge'; readonly message: string }
  | {
      readonly ok: true;
      readonly steps: readonly NativeStep[];
      readonly end: NativeEnd;
      // Compiler warnings on the main file.
      readonly warnings: readonly NativeDiagnostic[];
      readonly ms: number;
    };

// Result of a syntax-only clang check of one file (no link, no run).
export type NativeCheckResult =
  | { readonly ok: true; readonly diagnostics: readonly NativeDiagnostic[] }
  | { readonly ok: false; readonly message: string };

export interface NativeHealth {
  readonly clang: string | null;
  readonly lldbDap: string | null;
  // The dev server was started with BOOBUG_SHELL=1, so the Shell terminal may open.
  readonly shell?: boolean;
}

// One event of a terminal stream (/bridge/terminal/stream): output, a cleared screen (a new
// live session), or the end of the program or shell.
export type TerminalEvent =
  | { readonly data: string }
  | { readonly reset: true }
  | { readonly exit: number | null };

export type TerminalChannel = 'program' | 'shell';

// The project folder open in the app, so the bridge can find it on disk for the shell: its name
// and some of its files with their size on disk (the browser never gives the folder's path).
export interface WorkingFolder {
  readonly name: string;
  readonly files: readonly { readonly path: string; readonly size: number }[];
}

// Live interactive LLDB session commands (boobug-game-concept.md §6-1, §6-2, §6-5).
export type LiveCommand =
  | { readonly kind: 'step'; readonly mode: 'in' | 'over' | 'out' | 'continue' }
  | { readonly kind: 'jump'; readonly line: number }
  | { readonly kind: 'until'; readonly line: number }
  | { readonly kind: 'return'; readonly value?: string }
  | { readonly kind: 'expr'; readonly expression: string }
  | { readonly kind: 'breakpoints'; readonly breakpoints: Readonly<Record<string, readonly number[]>> }
  // Change one local of one frame (Inspector value edit). frame counts from the bottom (main = 0);
  // frames is the stack size the browser saw. path is "name", "name.field" or "name[index]".
  | {
      readonly kind: 'setValue';
      readonly frame: number;
      readonly frames: number;
      readonly fn: string;
      readonly path: string;
      readonly value: string;
    }
  // Overwrite bytes at an address the Inspector showed (heap grid or address editor).
  // address is "0x…" hex; bytes holds 1–32 values in 0–255. The bridge writes only inside one
  // Writable_Range from its latest capture and never trusts the browser's address.
  | { readonly kind: 'writeMemory'; readonly address: string; readonly bytes: readonly number[] };

// A memory range the bridge computed from its latest capture and will allow writes inside (D7, D8).
export interface WritableRange {
  readonly address: string;
  readonly size: number;
}

export interface LiveReenterTarget {
  readonly file: string;
  readonly line: number;
  // 1-based arrival count at file:line (used with DAP hitCondition for native-speed re-entry).
  readonly hitCount: number;
}

export interface LiveStartRequest {
  readonly request: NativeRunRequest;
  // User breakpoints by project-relative file path.
  readonly breakpoints?: Readonly<Record<string, readonly number[]>>;
  // Fast native-speed re-entry target via temporary breakpoint + hitCondition (§6-5).
  readonly target?: LiveReenterTarget;
  // Fallback step-count fast-forward when `target` is not provided.
  readonly targetStep?: number;
}

export interface LiveCommandRequest {
  readonly sessionId: string;
  readonly command: LiveCommand;
}

export type LiveSessionResult =
  | { readonly ok: false; readonly stage: 'compile'; readonly diagnostics: readonly NativeDiagnostic[]; readonly message: string }
  | { readonly ok: false; readonly stage: 'bridge' | 'command'; readonly message: string }
  | {
      readonly ok: true;
      readonly sessionId: string;
      readonly steps: readonly NativeStep[];
      readonly end: NativeEnd | null;
      readonly reply?: string;
    };
