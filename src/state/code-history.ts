// Undo and redo for code edits made from the manor (insert, delete, replace). Each entry keeps
// the whole text before and after, so undoing a deleted if/else block brings it back exactly.
// An entry only applies while its file still holds the text it left behind; if the file was
// edited some other way since, the entry is stale and is dropped instead of overwriting work.

export interface CodeEdit {
  readonly fileId: string;
  readonly before: string;
  readonly after: string;
  // What was done, for the notice ("Deleted line 12").
  readonly label: string;
}

export interface CodeHistory {
  readonly undo: readonly CodeEdit[];
  readonly redo: readonly CodeEdit[];
}

export const EMPTY_HISTORY: CodeHistory = { undo: [], redo: [] };
export const HISTORY_LIMIT = 50;

export function recordEdit(history: CodeHistory, edit: CodeEdit): CodeHistory {
  if (edit.before === edit.after) return history;
  return { undo: [...history.undo, edit].slice(-HISTORY_LIMIT), redo: [] };
}

export interface Step {
  readonly history: CodeHistory;
  // The file and the text to put back, or null when there is nothing (still valid) to do.
  readonly apply: { readonly fileId: string; readonly text: string; readonly label: string } | null;
}

// Undoes the latest edit whose file still holds its `after` text. `textOf` reads a file's
// current text (undefined when the file is gone).
export function undoEdit(history: CodeHistory, textOf: (fileId: string) => string | undefined): Step {
  const undo = [...history.undo];
  while (undo.length > 0) {
    const edit = undo.pop() as CodeEdit;
    if (textOf(edit.fileId) === edit.after) {
      return {
        history: { undo, redo: [...history.redo, edit] },
        apply: { fileId: edit.fileId, text: edit.before, label: edit.label },
      };
    }
  }
  return { history: { undo, redo: history.redo }, apply: null };
}

// Redoes the latest undone edit whose file still holds its `before` text.
export function redoEdit(history: CodeHistory, textOf: (fileId: string) => string | undefined): Step {
  const redo = [...history.redo];
  while (redo.length > 0) {
    const edit = redo.pop() as CodeEdit;
    if (textOf(edit.fileId) === edit.before) {
      return {
        history: { undo: [...history.undo, edit], redo },
        apply: { fileId: edit.fileId, text: edit.after, label: edit.label },
      };
    }
  }
  return { history: { undo: history.undo, redo }, apply: null };
}
