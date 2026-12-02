// Running the open file on the native bridge: building the request and applying the result.
import type { Diagnostic, WorkspaceFile, WorkspaceState } from '../types.ts';
import type { NativeDiagnostic, NativeRunRequest, NativeRunResult } from './protocol.ts';
import { nativeSession } from './to-session.ts';

export interface NativeRunner {
  run(request: NativeRunRequest): Promise<NativeRunResult>;
}

const DEFINES_MAIN = /^[ \t]*(?:int|void)[ \t]+main[ \t]*\(/m;

// The file's project path: its folder path, else its name.
export function projectPath(file: WorkspaceFile): string {
  return file.path ?? file.name;
}

// For a folder project, if the active .c file has no main(), pick the folder's entry file
// (preferring main.c or any sibling .c that defines main()) so Start Debug works from any tab.
export function entryFileFor(state: WorkspaceState, file: WorkspaceFile): WorkspaceFile {
  if (!file.origin.startsWith('folder:') || DEFINES_MAIN.test(file.text)) return file;
  const siblings = state.files.filter(
    (f) => f.origin === file.origin && f.kind === 'c' && f.id !== file.id,
  );
  const byMain = siblings.filter((f) => DEFINES_MAIN.test(f.text));
  if (byMain.length === 0) return file;
  return byMain.find((f) => f.name === 'main.c') ?? byMain[0];
}

// Splits a shell-like argument line into argv strings (supports single and double quotes).
export function parseRunArgs(raw: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: '"' | "'" | null = null;
  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (quote !== null) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur.length > 0) {
        out.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur.length > 0) out.push(cur);
  return out;
}

// The entry file plus the other files of its folder (headers and sources for #include / link).
export function nativeRequest(state: WorkspaceState, file: WorkspaceFile): NativeRunRequest {
  const entry = entryFileFor(state, file);
  const siblings =
    entry.origin.startsWith('folder:')
      ? state.files.filter(
          (f) =>
            f.origin === entry.origin &&
            f.id !== entry.id &&
            f.path !== undefined &&
            (f.kind === 'c' || f.kind === 'h'),
        )
      : [];
  const args = parseRunArgs(state.runArgs);
  return {
    main: { path: projectPath(entry), text: entry.text },
    files: siblings.map((f) => ({ path: f.path as string, text: f.text })),
    stdin: state.runStdin,
    ...(args.length > 0 ? { args } : {}),
  };
}

// A syntax check of the open file itself (not the folder's entry file), with the rest of its
// folder so #include "x.h" resolves.
export function checkRequest(state: WorkspaceState, file: WorkspaceFile): NativeRunRequest {
  const siblings = file.origin.startsWith('folder:')
    ? state.files.filter(
        (f) =>
          f.origin === file.origin && f.id !== file.id && f.path !== undefined && (f.kind === 'c' || f.kind === 'h'),
      )
    : [];
  return {
    main: { path: projectPath(file), text: file.text },
    files: siblings.map((f) => ({ path: f.path as string, text: f.text })),
    stdin: '',
  };
}

// Applies a clang syntax check of `text` to the editor's problems. Ignored when the file has
// changed since (a newer check is coming) or a run is in progress (the run owns the messages).
export function applySyntaxCheck(
  state: WorkspaceState,
  fileId: string,
  text: string,
  found: readonly NativeDiagnostic[],
): WorkspaceState {
  const file = state.files.find((f) => f.id === fileId);
  if (file === undefined || file.text !== text || state.native.status === 'running') return state;
  const filesByPath = new Map<string, string>();
  for (const f of state.files) {
    if (f.origin === file.origin) {
      filesByPath.set(projectPath(f), f.text);
      filesByPath.set(f.name, f.text);
    }
  }
  const diagnostics = compilerDiagnostics(text, found, filesByPath).map((d) =>
    d.file === undefined ? { ...d, file: projectPath(file) } : d,
  );
  return {
    ...state,
    native: { ...state.native, status: 'idle', fileId: file.id, message: null, diagnostics },
  };
}

// clang columns are 1-based and name one spot; underline the word that starts there.
export function compilerDiagnostics(
  text: string,
  found: readonly NativeDiagnostic[],
  filesByPath?: ReadonlyMap<string, string>,
): Diagnostic[] {
  const defaultLines = text.split('\n');
  return found.map((d) => {
    const source = d.file !== undefined && filesByPath?.has(d.file) ? filesByPath.get(d.file)! : null;
    const lines = source === null ? defaultLines : source.split('\n');
    const line = lines[d.line - 1] ?? '';
    const from = Math.max(0, d.column - 1);
    const word = /^[A-Za-z_0-9]+/.exec(line.slice(from))?.[0].length ?? 1;
    return {
      ...(d.file === undefined ? {} : { file: d.file }),
      line: d.line,
      from,
      to: from + word,
      severity: d.severity,
      message: d.message,
      source: 'compiler',
    };
  });
}

// Turns multi-line clang/ld stderr into a useful single-line summary when there is no
// line-specific diagnostic (for example macOS "Undefined symbols for architecture arm64:\n  \"_foo\"...").
export function summarizeCompileError(message: string): string {
  const lines = message.split('\n').map((l) => l.trim()).filter(Boolean);
  if (lines.length === 0) return 'Compile failed';
  if (/^Undefined symbols\b/i.test(lines[0])) {
    const symbols = [...message.matchAll(/^\s+"([^"]+)", referenced from:/gm)].map((m) => m[1]);
    if (symbols.length > 0) {
      const list = symbols.slice(0, 5).join(', ') + (symbols.length > 5 ? ` (+${symbols.length - 5} more)` : '');
      return `Undefined symbols: ${list}`;
    }
  }
  return lines[0];
}
export function markNativeRunning(state: WorkspaceState, file: WorkspaceFile): WorkspaceState {
  return { ...state, native: { ...state.native, status: 'running', fileId: file.id, message: null } };
}

// Applies a finished run. A result for a file that is no longer active only updates the
// status, so switching tabs during a run never shows another file's run.
export function applyNativeResult(
  state: WorkspaceState,
  file: WorkspaceFile,
  text: string,
  result: NativeRunResult,
  // A good recording starts a debug session, or a flow (flow mode).
  startMode: 'debug' | 'flow' = 'debug',
): WorkspaceState {
  const filesByPath = new Map<string, string>();
  for (const f of state.files) {
    if (f.origin === file.origin) {
      filesByPath.set(projectPath(f), f.text);
      filesByPath.set(f.name, f.text);
    }
  }
  const active = state.openFileId === file.id;
  if (!result.ok && result.stage === 'compile') {
    const diagnostics = compilerDiagnostics(text, result.diagnostics, filesByPath);
    const first = diagnostics.find((d) => d.severity === 'error');
    const native = { ...state.native, status: 'failed' as const, fileId: file.id, message: 'Compile failed', diagnostics };
    if (!active) return { ...state, native };
    return {
      ...state,
      native,
      mode: 'edit',
      debugFileId: null,
      session: null,
      sourceError: {
        ...(first?.file === undefined ? {} : { file: first.file }),
        line: first?.line ?? 1,
        message: first?.message ?? summarizeCompileError(result.message),
      },
    };
  }
  if (!result.ok) {
    return { ...state, native: { ...state.native, status: 'failed', fileId: file.id, message: result.message } };
  }
  const native = {
    ...state.native,
    status: 'idle' as const,
    fileId: file.id,
    message: null,
    diagnostics: compilerDiagnostics(text, result.warnings, filesByPath),
  };
  if (!active) return { ...state, native };
  return {
    ...state,
    native,
    mode: startMode,
    debugView: 'play',
    debugFileId: file.id,
    flowResume: null,
    session: nativeSession(text, projectPath(file), result),
    sourceError: null,
  };
}

// True when the open file should run on the bridge: a C file the TS interpreter rejected,
// or one whose current run already came from the bridge.
export function wantsNative(state: WorkspaceState): boolean {
  if (!state.native.available) return false;
  const file = state.files.find((f) => f.id === state.openFileId);
  if (file === undefined || file.kind !== 'c') return false;
  return state.session?.native === true || (state.session === null && state.sourceError !== null);
}

