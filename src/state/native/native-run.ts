// Running the open file on the native bridge: building the request and applying the result.
import type { Diagnostic, WorkspaceFile, WorkspaceState } from '../types.ts';
import type { NativeDiagnostic, NativeRunRequest, NativeRunResult } from './protocol.ts';
import { nativeSession } from './to-session.ts';

export interface NativeRunner {
  run(request: NativeRunRequest): Promise<NativeRunResult>;
}

// The file's project path: its folder path, else its name.
export function projectPath(file: WorkspaceFile): string {
  return file.path ?? file.name;
}

// The open file plus the other files of its folder (headers and sources for #include).
export function nativeRequest(state: WorkspaceState, file: WorkspaceFile): NativeRunRequest {
  const siblings =
    file.origin.startsWith('folder:')
      ? state.files.filter((f) => f.origin === file.origin && f.id !== file.id && f.path !== undefined)
      : [];
  return {
    main: { path: projectPath(file), text: file.text },
    files: siblings.map((f) => ({ path: f.path as string, text: f.text })),
    stdin: '',
  };
}

// clang columns are 1-based and name one spot; underline the word that starts there.
export function compilerDiagnostics(text: string, found: readonly NativeDiagnostic[]): Diagnostic[] {
  const lines = text.split('\n');
  return found.map((d) => {
    const line = lines[d.line - 1] ?? '';
    const from = Math.max(0, d.column - 1);
    const word = /^[A-Za-z_0-9]+/.exec(line.slice(from))?.[0].length ?? 1;
    return {
      line: d.line,
      from,
      to: from + word,
      severity: d.severity,
      message: d.message,
      source: 'compiler',
    };
  });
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
): WorkspaceState {
  const active = state.openFileId === file.id;
  if (!result.ok && result.stage === 'compile') {
    const diagnostics = compilerDiagnostics(text, result.diagnostics);
    const first = diagnostics.find((d) => d.severity === 'error');
    const native = { ...state.native, status: 'failed' as const, fileId: file.id, message: 'Compile failed', diagnostics };
    if (!active) return { ...state, native };
    return {
      ...state,
      native,
      session: null,
      sourceError: { line: first?.line ?? 1, message: first?.message ?? result.message.split('\n')[0] },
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
    diagnostics: compilerDiagnostics(text, result.warnings),
  };
  if (!active) return { ...state, native };
  return {
    ...state,
    native,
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

