// Pure model for the explorer: groups files into tree groups and says which actions are enabled.
import type { FolderSource, WorkspaceFile } from '../types.ts';

export const HEADER_NOTICE = 'Header files are shown but not run.';

export interface ExplorerEntry {
  readonly file: WorkspaceFile;
  // The active tab.
  readonly open: boolean;
  // Open in some tab (active or not).
  readonly inTab: boolean;
  // Folder files: the directory part of the path ("lib/"), else ''.
  readonly dir: string;
  // Unsaved edits: text differs from the last saved text.
  readonly dirty: boolean;
  readonly header: boolean;
  readonly canRename: boolean;
  readonly canDelete: boolean;
}

export interface ExplorerGroup {
  // 'example', 'user', 'local' or 'folder:<id>'.
  readonly id: string;
  readonly label: string;
  readonly kind: 'examples' | 'user' | 'local' | 'folder';
  // The opened folder (kind 'folder' only, when folders are given).
  readonly folder: FolderSource | null;
  // Create, rename and delete are off for this group.
  readonly readOnly: boolean;
  readonly canCreate: boolean;
  readonly entries: readonly ExplorerEntry[];
}

const EXAMPLES_LABEL = 'Examples';
const USER_LABEL = 'My files';
const LOCAL_LABEL = 'Opened files';
const FOLDER_PREFIX = 'folder:';

function entryOf(
  file: WorkspaceFile,
  openFileId: string | null,
  groupReadOnly: boolean,
  tabs: ReadonlySet<string>,
): ExplorerEntry {
  const locked = groupReadOnly || file.readOnly || file.kind === 'h';
  const slash = file.path?.lastIndexOf('/') ?? -1;
  return {
    file,
    open: file.id === openFileId,
    inTab: tabs.has(file.id),
    dir: slash < 0 || file.path === undefined ? '' : file.path.slice(0, slash + 1),
    dirty: file.text !== file.savedText,
    header: file.kind === 'h',
    canRename: !locked,
    canDelete: !locked,
  };
}

// Order: Examples, My files, Opened files (when any), then one group per folder.
// My files always appears so "New file" stays reachable. Examples appear only while no folder
// is open: an opened folder is the project, and the examples step aside until it is closed. Folders come from
// `folders` when given (so an empty folder still shows), else from the file origins.
// Files on disk are not created, renamed or deleted from here; a local file can only be
// removed from the workspace (canDelete).
export function buildExplorerGroups(
  files: readonly WorkspaceFile[],
  openFileId: string | null,
  folders?: readonly FolderSource[],
  openTabs: readonly string[] = [],
): ExplorerGroup[] {
  const tabs = new Set(openTabs);
  const examples = files.filter((f) => f.origin === 'example');
  const user = files.filter((f) => f.origin === 'user');
  const local = files.filter((f) => f.origin === 'local');
  const folderNames: string[] = folders?.map((f) => `${FOLDER_PREFIX}${f.id}`) ?? [];
  for (const f of files) {
    if (f.origin.startsWith(FOLDER_PREFIX) && !folderNames.includes(f.origin)) {
      folderNames.push(f.origin);
    }
  }
  const exampleGroup: ExplorerGroup[] = folderNames.length > 0 ? [] : [
    {
      id: 'example',
      label: EXAMPLES_LABEL,
      kind: 'examples',
      readOnly: true,
      canCreate: false,
      folder: null,
      entries: examples.map((f) => entryOf(f, openFileId, true, tabs)),
    },
  ];
  const groups: ExplorerGroup[] = [
    ...exampleGroup,
    {
      id: 'user',
      label: USER_LABEL,
      kind: 'user',
      readOnly: false,
      canCreate: true,
      folder: null,
      entries: user.map((f) => entryOf(f, openFileId, false, tabs)),
    },
  ];
  if (local.length > 0) {
    groups.push({
      id: 'local',
      label: LOCAL_LABEL,
      kind: 'local',
      readOnly: true,
      canCreate: false,
      folder: null,
      entries: local.map((f) => ({
        ...entryOf(f, openFileId, true, tabs),
        canDelete: true,
      })),
    });
  }
  for (const origin of folderNames) {
    const inFolder = files
      .filter((f) => f.origin === origin)
      .sort((a, b) => ((a.path ?? a.name) < (b.path ?? b.name) ? -1 : 1));
    const folder = folders?.find((f) => `${FOLDER_PREFIX}${f.id}` === origin) ?? null;
    // Without folder metadata (older callers), a folder is read-only when all files are.
    const readOnly = folder !== null || inFolder.every((f) => f.readOnly);
    groups.push({
      id: origin,
      label: folder?.name ?? origin.slice(FOLDER_PREFIX.length),
      kind: 'folder',
      readOnly,
      canCreate: !readOnly,
      folder,
      entries: inFolder.map((f) => entryOf(f, openFileId, readOnly, tabs)),
    });
  }
  return groups;
}

// The notice for the open file, or null when none applies.
export function openFileNotice(file: WorkspaceFile | null): string | null {
  return file !== null && file.kind === 'h' ? HEADER_NOTICE : null;
}
