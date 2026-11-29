// Project-level symbol index: treats an opened folder's .c files as one unified project
// (or a single file when no folder is open), mapping between functions, files, lines, and manor rooms.
import { blankBlockComments } from './directives.ts';
import { maskLine } from './diagnostics.ts';
import { functionsOf } from './native/to-session.ts';
import { entryFileFor, projectPath } from './native/native-run.ts';
import type { WorkspaceFile, WorkspaceState } from './types.ts';

const MAX_MANOR_ROOMS = 100;

export interface ProjectSymbol {
  // Unique manor room id ("main", "agent_remember", or "agents.c:add" when duplicated across files).
  readonly room: string;
  readonly fn: string;
  readonly fileId: string;
  readonly fileName: string;
  readonly path: string;
  readonly line: number;
  // Inclusive 1-based closing-brace line of the function body.
  readonly endLine: number;
}

export interface ProjectIndex {
  readonly name: string;
  readonly isFolder: boolean;
  readonly entryFileId: string | null;
  readonly symbols: readonly ProjectSymbol[];
  readonly rooms: readonly string[];
}

export function projectFilesOf(state: WorkspaceState, activeFile: WorkspaceFile): WorkspaceFile[] {
  if (!activeFile.origin.startsWith('folder:')) {
    return activeFile.kind === 'c' ? [activeFile] : [];
  }
  const entry = entryFileFor(state, activeFile);
  const all = state.files.filter((f) => f.origin === activeFile.origin && f.kind === 'c');
  return [...all].sort((a, b) => {
    if (a.id === entry.id) return -1;
    if (b.id === entry.id) return 1;
    const pa = projectPath(a);
    const pb = projectPath(b);
    return pa < pb ? -1 : pa > pb ? 1 : 0;
  });
}

// Finds the inclusive 1-based closing-brace line for a function starting at `startLine`.
function findFunctionEndLine(maskedLines: readonly string[], startLine: number): number {
  let depth = 0;
  let opened = false;
  for (let i = startLine - 1; i < maskedLines.length; i += 1) {
    const line = maskedLines[i];
    for (let j = 0; j < line.length; j += 1) {
      const ch = line[j];
      if (ch === '{') {
        depth += 1;
        opened = true;
      } else if (ch === '}') {
        depth -= 1;
        if (opened && depth === 0) return i + 1;
      }
    }
  }
  return maskedLines.length;
}

export function buildProjectIndex(state: WorkspaceState, activeFile: WorkspaceFile): ProjectIndex {
  const isFolder = activeFile.origin.startsWith('folder:');
  const folderName = isFolder
    ? (state.folders.find((f) => `folder:${f.id}` === activeFile.origin)?.name ?? activeFile.name)
    : activeFile.name;
  const files = projectFilesOf(state, activeFile);
  const entry = activeFile.kind === 'c' ? entryFileFor(state, activeFile) : (files[0] ?? null);

  const raw: { fn: string; line: number; endLine: number; file: WorkspaceFile }[] = [];
  const counts = new Map<string, number>();
  for (const f of files) {
    const maskedLines = blankBlockComments(f.text).split('\n').map(maskLine);
    for (const def of functionsOf(f.text)) {
      raw.push({
        fn: def.name,
        line: def.line,
        endLine: findFunctionEndLine(maskedLines, def.line),
        file: f,
      });
      counts.set(def.name, (counts.get(def.name) ?? 0) + 1);
    }
  }

  const seenRooms = new Set<string>();
  const symbols: ProjectSymbol[] = [];
  for (const item of raw) {
    const base = (counts.get(item.fn) ?? 0) > 1 ? `${item.file.name}:${item.fn}` : item.fn;
    let room = base;
    let suffix = 2;
    while (seenRooms.has(room)) {
      room = `${base}#${suffix}`;
      suffix += 1;
    }
    seenRooms.add(room);
    symbols.push({
      room,
      fn: item.fn,
      fileId: item.file.id,
      fileName: item.file.name,
      path: projectPath(item.file),
      line: item.line,
      endLine: item.endLine,
    });
  }

  let rooms: string[];
  if (symbols.length <= MAX_MANOR_ROOMS) {
    rooms = symbols.map((s) => s.room);
  } else {
    // Keep main + active file's functions guaranteed, then fill remaining slots in stable order.
    const priority = new Set<string>();
    for (const s of symbols) {
      if (s.fn === 'main' || s.fileId === activeFile.id) priority.add(s.room);
    }
    const picked = new Set<string>(priority);
    for (const s of symbols) {
      if (picked.size >= MAX_MANOR_ROOMS) break;
      picked.add(s.room);
    }
    rooms = symbols.filter((s) => picked.has(s.room)).map((s) => s.room);
  }

  return {
    name: folderName,
    isFolder,
    entryFileId: entry?.id ?? null,
    symbols,
    rooms: rooms.length > 0 ? rooms : ['main'],
  };
}

// Finds the function symbol whose body contains `line` in `fileId`.
// Returns null for top-level declarations (globals, #include, structs, blank lines outside functions).
export function symbolAtCursor(
  index: ProjectIndex,
  fileId: string,
  line: number,
): ProjectSymbol | null {
  for (const sym of index.symbols) {
    if (sym.fileId === fileId && line >= sym.line && line <= sym.endLine) {
      return sym;
    }
  }
  return null;
}

export function symbolByRoom(index: ProjectIndex, roomOrFn: string): ProjectSymbol | null {
  return (
    index.symbols.find((s) => s.room === roomOrFn) ??
    index.symbols.find((s) => s.fn === roomOrFn) ??
    null
  );
}

export function projectFileByPath(
  state: WorkspaceState,
  activeFile: WorkspaceFile,
  relPath: string,
): WorkspaceFile | null {
  const pool = activeFile.origin.startsWith('folder:')
    ? state.files.filter((f) => f.origin === activeFile.origin)
    : [activeFile];
  return (
    pool.find((f) => projectPath(f) === relPath) ??
    pool.find((f) => f.name === relPath) ??
    null
  );
}
