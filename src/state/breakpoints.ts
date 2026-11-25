// Breakpoints are line numbers of the open file. Edits move them with their statement
// (requirement 4.11). The editor describes each edit as a LineEdit, so this file needs no
// CodeMirror types (A1).

// One replaced range of the old text, in lines.
export interface LineEdit {
  // First and last old line the change touches (1-based).
  readonly fromLine: number;
  readonly toLine: number;
  // The change starts at the very start of fromLine / ends at the very start of toLine.
  readonly fromAtLineStart: boolean;
  readonly toAtLineStart: boolean;
  // Newlines in the inserted text.
  readonly addedLines: number;
}

export function toggleBreakpoint(breakpoints: ReadonlySet<number>, line: number): Set<number> {
  const next = new Set(breakpoints);
  if (next.has(line)) next.delete(line);
  else next.add(line);
  return next;
}

// Where a breakpoint on `line` goes after one edit, or null when its statement was deleted.
function moveLine(line: number, edit: LineEdit): number | null {
  const delta = edit.addedLines - (edit.toLine - edit.fromLine);
  if (line < edit.fromLine) return line;
  if (line > edit.toLine) return line + delta;
  // The change ends where this line begins: the line itself is untouched and only moves
  // (Enter at its start, joining it to the line above).
  if (line === edit.toLine && edit.toAtLineStart && !(line === edit.fromLine && !edit.fromAtLineStart)) {
    return line + delta;
  }
  if (line === edit.fromLine) {
    // Text before the change survives on this line, or the edit stays inside the line.
    if (!edit.fromAtLineStart || edit.fromLine === edit.toLine) return line;
    return null; // the whole line was replaced
  }
  return null; // a line inside the replaced range
}

// Applies edits given in old-text positions, in any order.
export function mapBreakpoints(
  breakpoints: ReadonlySet<number>,
  edits: readonly LineEdit[],
): ReadonlySet<number> {
  if (breakpoints.size === 0 || edits.length === 0) return breakpoints;
  // Later edits first, so the line numbers of earlier ones stay valid.
  const ordered = [...edits].sort((a, b) => b.fromLine - a.fromLine);
  let lines = [...breakpoints];
  for (const edit of ordered) {
    lines = lines.map((l) => moveLine(l, edit)).filter((l): l is number => l !== null);
  }
  const next = new Set(lines);
  return next.size === breakpoints.size && lines.every((l) => breakpoints.has(l)) ? breakpoints : next;
}
