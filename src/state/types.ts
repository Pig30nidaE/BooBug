// Shared workspace state types. Panels and the game read these; only state/ changes them.
import type { SourceError } from '../interp/types.ts';
import type { Session } from './session.ts';

export interface WorkspaceFile {
  readonly id: string;
  readonly name: string;
  readonly origin: 'example' | 'user' | `folder:${string}`;
  readonly kind: 'c' | 'h';
  // Current text in the workspace (what the editor shows).
  readonly text: string;
  // Text at the last save or load. A file is dirty when text !== savedText.
  readonly savedText: string;
  readonly readOnly: boolean;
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
}

export interface WorkspaceState {
  readonly files: readonly WorkspaceFile[];
  readonly openFileId: string | null;
  // Run history for the open file. null when the open file has never parsed.
  readonly session: Session | null;
  // Last parse error from Reset or Resume with edits, shown until the next success.
  readonly sourceError: SourceError | null;
  readonly breakpoints: ReadonlySet<number>;
  readonly cursor: CursorState;
  readonly output: readonly string[];
}
