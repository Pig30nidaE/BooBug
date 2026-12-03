import { peekNextLine } from '../interp/interpreter.ts';
import type { Program, Snapshot } from '../interp/types.ts';
import type { RecordedSource } from './session.ts';
import { frameLine } from './changed-lines.ts';

export interface NextInstruction {
  readonly room: string;
  readonly file?: string;
  readonly line: number;
  readonly source?: string;
}

// Index only accepted sources, never the editor's possibly modified buffer.
export function debugSourceLines(source: string, files?: readonly RecordedSource[], entryPath?: string) {
  const lines = new Map<string, readonly string[]>();
  if (files?.length) {
    for (const file of files) lines.set(file.path, file.text.split('\n'));
  } else {
    lines.set(entryPath ?? '', source.split('\n'));
  }
  return lines;
}

export function nextDebugInstruction(
  snapshot: Snapshot, program: Program, sources: ReadonlyMap<string, readonly string[]>,
): NextInstruction | null {
  if (snapshot.status !== 'running') return null;
  const frame = snapshot.frames.at(-1);
  const line = peekNextLine(snapshot, program);
  if (!frame || typeof line !== 'number' || line < 1) return null;
  const file = snapshot.file ?? frame.file;
  return {
    room: frame.fn, file, line,
    source: sources.get(file ?? '')?.[line - 1]?.trim(),
  };
}

// Resolve the selected frame, not the currently executing frame, against the accepted sources.
export function frameDebugInstruction(
  snapshot: Snapshot, program: Program, sources: ReadonlyMap<string, readonly string[]>,
  index: number, native: boolean,
): NextInstruction | null {
  const frame = snapshot.frames[index];
  if (!frame) return null;
  const top = index === snapshot.frames.length - 1;
  const line = native ? frame.line ?? (top ? snapshot.line : undefined) : frameLine(snapshot, program, index);
  if (typeof line !== 'number' || line < 1) return null;
  const file = frame.file ?? (top ? snapshot.file : undefined);
  return { room: frame.fn, file, line, source: sources.get(file ?? '')?.[line - 1]?.trim() };
}
