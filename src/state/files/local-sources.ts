// Pure state transitions for files that come from the user's disk: the opened project folder. File handles never enter the state; handles.ts keeps them by id.
import type { Controller } from '../session.ts';
import type { FolderSource, WorkspaceFile, WorkspaceState } from '../types.ts';
import { openFileById, removeFilesState } from './file-ops.ts';
import { fileKindOf, isPathContained, isSourcePath } from './limit-entries.ts';

export const RESTORE_FOLDER_NOTICE = 'Open the folder again to restore it.';

export interface ScannedEntry {
  readonly path: string;
  readonly text: string;
}

export function folderOrigin(folderId: string): `folder:${string}` {
  return `folder:${folderId}`;
}

export function folderFileId(folderId: string, path: string): string {
  return `${folderOrigin(folderId)}/${path}`;
}

function baseName(path: string): string {
  return path.slice(path.lastIndexOf('/') + 1);
}

function nextNumberedId(ids: readonly string[], prefix: string): string {
  let max = 0;
  for (const id of ids) {
    if (!id.startsWith(prefix)) continue;
    const n = Number(id.slice(prefix.length));
    if (Number.isInteger(n) && n > max) max = n;
  }
  return `${prefix}${max + 1}`;
}

export function nextFolderId(folders: readonly FolderSource[]): string {
  return nextNumberedId(
    folders.map((f) => f.id),
    'f',
  );
}


function diskFile(
  id: string,
  name: string,
  origin: WorkspaceFile['origin'],
  text: string,
  backing: 'handle' | 'download',
  path?: string,
): WorkspaceFile {
  const kind = fileKindOf(name);
  const file: WorkspaceFile = {
    id,
    name,
    origin,
    kind,
    text,
    savedText: text,
    // Headers are shown but not run or edited; docs/text files can be read and edited.
    readOnly: kind === 'h',
    backing,
  };
  return path === undefined ? file : { ...file, path };
}

export interface AddFolder {
  readonly id: string;
  readonly name: string;
  readonly access: FolderSource['access'];
  readonly notice: string | null;
  readonly entries: readonly ScannedEntry[];
}

// The file a project runs from: main.c, else a .c file that defines main, else the first .c.
export function entryFile(files: readonly WorkspaceFile[]): WorkspaceFile | undefined {
  const sources = files.filter((f) => f.kind === 'c');
  return (
    sources.find((f) => f.name === 'main.c') ??
    sources.find((f) => /\bint\s+main\s*\(/.test(f.text)) ??
    sources[0]
  );
}

// The project folder, or null. state.folders has at most one item.
export function projectFolder(state: WorkspaceState): FolderSource | null {
  return state.folders[0] ?? null;
}
// Dirty disk-backed files of the current project: what replacing it would lose.
export function replaceBlockers(state: WorkspaceState): readonly WorkspaceFile[] {
  const folder = projectFolder(state);
  if (folder === null) return [];
  const origin = folderOrigin(folder.id);
  return state.files.filter((f) => f.origin === origin && f.text !== f.savedText);
}
// Makes `folder` the project. The current project (files, tabs, parked runs, folder entry)
// goes, example tabs close, and debug or flow ends. Then the entry file opens, so the run (and
// the map) switches to the project. `folder.id` must come from the state before this call,
// so it never reuses the replaced folder's id.
export function replaceProjectState(
  state: WorkspaceState,
  ctrl: Controller,
  folder: AddFolder,
): WorkspaceState {
  const old = projectFolder(state);
  const cleared = old === null ? state : closeFolderState(state, ctrl, old.id);
  const source: FolderSource = {
    id: folder.id,
    name: folder.name,
    access: folder.access,
    notice: folder.notice,
  };
  const backing = folder.access === 'readonly' ? 'download' : 'handle';
  const files = folder.entries
    .filter((e) => isSourcePath(e.path) && isPathContained(e.path))
    .map((e) =>
      diskFile(
        folderFileId(folder.id, e.path),
        baseName(e.path),
        folderOrigin(folder.id),
        e.text,
        backing,
        e.path,
      ),
    );
  const exampleIds = new Set(
    cleared.files.filter((f) => f.origin === 'example').map((f) => f.id),
  );
  const next: WorkspaceState = {
    ...cleared,
    mode: 'edit',
    debugFileId: null,
    flowResume: null,
    folders: [source],
    files: [...cleared.files, ...files],
    openTabs: cleared.openTabs.filter((id) => !exampleIds.has(id)),
  };
  const entry = entryFile(files);
  return entry === undefined ? next : openFileById(next, ctrl, entry.id);
}
export function updateFolderState(
  state: WorkspaceState,
  id: string,
  change: Partial<Pick<FolderSource, 'access' | 'notice'>>,
): WorkspaceState {
  const folders = state.folders.map((f) => (f.id === id ? { ...f, ...change } : f));
  return { ...state, folders };
}

// Applies a fresh scan of a folder (after access was granted again). A file without unsaved
// edits takes the disk text. A file with edits keeps them and compares against the new disk
// text. New disk files are added; files gone from disk are removed unless they have edits.
export function mergeFolderScan(
  state: WorkspaceState,
  ctrl: Controller,
  folderId: string,
  entries: readonly ScannedEntry[],
): WorkspaceState {
  const origin = folderOrigin(folderId);
  const scanned = new Map(
    entries
      .filter((e) => isSourcePath(e.path) && isPathContained(e.path))
      .map((e) => [folderFileId(folderId, e.path), e]),
  );
  const gone = new Set<string>();
  const files = state.files.map((f) => {
    if (f.origin !== origin) return f;
    const entry = scanned.get(f.id);
    if (entry === undefined) {
      if (f.text === f.savedText) gone.add(f.id);
      return f;
    }
    const dirty = f.text !== f.savedText;
    return { ...f, text: dirty ? f.text : entry.text, savedText: entry.text, backing: 'handle' as const };
  });
  const known = new Set(files.map((f) => f.id));
  const added = [...scanned]
    .filter(([id]) => !known.has(id))
    .map(([id, e]) => diskFile(id, baseName(e.path), origin, e.text, 'handle', e.path));
  const merged = { ...state, files: [...files, ...added] };
  return gone.size === 0 ? merged : removeFilesState(merged, ctrl, gone);
}

// Removes the folder group and its files, closing their tabs.
export function closeFolderState(
  state: WorkspaceState,
  ctrl: Controller,
  folderId: string,
): WorkspaceState {
  const origin = folderOrigin(folderId);
  const ids = new Set(state.files.filter((f) => f.origin === origin).map((f) => f.id));
  const removed = removeFilesState(state, ctrl, ids);
  return { ...removed, folders: removed.folders.filter((f) => f.id !== folderId) };
}

export type DropKind = 'directory' | 'file';

export interface DropPlan {
  // Index of the item to open as the project, or null when no folder was dropped.
  readonly open: number | null;
  // Notice to show, or null.
  readonly notice: string | null;
}

const FILES_REJECTED_NOTICE =
  'Drop a folder to open it as the project. Single files cannot be opened.';

// Decides which dropped item becomes the project and what to tell the user.
export function classifyDrop(kinds: readonly DropKind[], names: readonly string[]): DropPlan {
  const open = kinds.indexOf('directory');
  if (open < 0) return { open: null, notice: FILES_REJECTED_NOTICE };
  const notices: string[] = [];
  if (kinds.indexOf('directory', open + 1) >= 0) {
    notices.push(`Only one folder can be the project. Opened ${names[open] ?? ''}.`);
  }
  if (kinds.includes('file')) notices.push(FILES_REJECTED_NOTICE);
  return { open, notice: notices.length === 0 ? null : notices.join(' ') };
}

// Files in folders that still wait for access again, or have unsaved edits on disk.
export function unsavedDiskFiles(state: WorkspaceState): WorkspaceFile[] {
  return state.files.filter((f) => f.backing !== undefined && f.text !== f.savedText);
}
