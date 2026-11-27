// Browser access to the user's disk: folder and file pickers (File System Access API with
// <input> fallbacks), drag and drop, writing back through handles, and downloads.
// The only module that touches these DOM APIs. It turns what it reads into actions.
import { actions, store } from '../state/app-store.ts';
import type { FileOpResult } from '../state/files/file-ops.ts';
import { getHandle } from '../state/files/handles.ts';
import { isSourcePath, limitEntries, MAX_FOLDER_BYTES } from '../state/files/limit-entries.ts';
import type { ScannedEntry } from '../state/files/local-sources.ts';
import type { DiskBridge } from '../state/session-actions.ts';
import type { WorkspaceFile } from '../state/types.ts';

// Only what this file uses. TypeScript's DOM lib does not have all of it yet.
type Permission = 'granted' | 'denied' | 'prompt';
interface PermissionOptions {
  mode?: 'read' | 'readwrite';
}
interface FsHandle {
  readonly kind: 'file' | 'directory';
  readonly name: string;
  queryPermission?(options?: PermissionOptions): Promise<Permission>;
  requestPermission?(options?: PermissionOptions): Promise<Permission>;
  isSameEntry?(other: FsHandle): Promise<boolean>;
}
interface FsFileHandle extends FsHandle {
  readonly kind: 'file';
  getFile(): Promise<File>;
  createWritable?(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}
interface FsDirectoryHandle extends FsHandle {
  readonly kind: 'directory';
  values(): AsyncIterable<FsFileHandle | FsDirectoryHandle>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FsDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FsFileHandle>;
  removeEntry?(name: string): Promise<void>;
}
interface PickerWindow {
  showDirectoryPicker?(options?: { mode?: 'read' | 'readwrite' }): Promise<FsDirectoryHandle>;
  showOpenFilePicker?(options?: {
    multiple?: boolean;
    types?: { description: string; accept: Record<string, string[]> }[];
  }): Promise<FsFileHandle[]>;
}
interface DropItem extends DataTransferItem {
  getAsFileSystemHandle?(): Promise<FsHandle | null>;
}

const READWRITE: PermissionOptions = { mode: 'readwrite' };
// Folders skipped while scanning: hidden ones and dependency trees.
const SKIPPED_DIRS = new Set(['node_modules', 'build', 'dist', 'target']);
// Directory entries visited at most, so a huge folder cannot hang the scan.
const MAX_VISITED = 20_000;
const ONLY_SOURCES = 'Only C source/header (.c, .h) and text/doc files (README, .md, .txt, Makefile, etc.) can be opened.';
const NOTHING_FOUND =
  'No readable source or text files were found in that folder (hidden folders and node_modules, build, dist, target are skipped).';

const picker = window as unknown as PickerWindow;

export function canPickFolderWithAccess(): boolean {
  return typeof picker.showDirectoryPicker === 'function';
}

function isAbort(error: unknown): boolean {
  return error instanceof DOMException && error.name === 'AbortError';
}

function reasonOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

// Write permission of a handle. With ask, the browser shows its "allow edits?" prompt, which
// needs a user gesture; a refused or failed prompt counts as not granted (never throws).
async function permission(handle: FsHandle, ask: boolean): Promise<Permission> {
  try {
    if (handle.queryPermission === undefined) return 'granted';
    const now = await handle.queryPermission(READWRITE);
    if (now === 'granted' || !ask || handle.requestPermission === undefined) return now;
    return await handle.requestPermission(READWRITE);
  } catch {
    return 'denied';
  }
}

// ---------- reading ----------

interface Found {
  readonly path: string;
  readonly size: number;
  readonly file: File;
}

async function readLimited(found: readonly Found[]): Promise<{
  entries: ScannedEntry[];
  notice: string | null;
}> {
  const limited = limitEntries(found);
  const entries = await Promise.all(
    limited.kept.map(async (f) => ({ path: f.path, text: await f.file.text() })),
  );
  return { entries, notice: limited.notice };
}

async function scanDirectory(root: FsDirectoryHandle): Promise<{
  entries: ScannedEntry[];
  notice: string | null;
}> {
  const found: Found[] = [];
  let visited = 0;
  async function walk(dir: FsDirectoryHandle, prefix: string): Promise<void> {
    for await (const entry of dir.values()) {
      visited += 1;
      if (visited > MAX_VISITED) return;
      if (entry.name.startsWith('.')) continue;
      const path = `${prefix}${entry.name}`;
      if (entry.kind === 'directory') {
        if (!SKIPPED_DIRS.has(entry.name)) await walk(entry, `${path}/`);
      } else if (isSourcePath(entry.name)) {
        const file = await entry.getFile();
        found.push({ path, size: file.size, file });
      }
    }
  }
  await walk(root, '');
  return readLimited(found);
}

// Files from <input webkitdirectory> or a dropped folder entry: "lab/src/main.c" -> "src/main.c".
async function scanFileList(files: readonly File[], relative: (f: File) => string) {
  const found = files
    .map((file) => {
      const full = relative(file);
      return { path: full.slice(full.indexOf('/') + 1), size: file.size, file };
    })
    .filter((f) => !f.path.split('/').some((seg) => seg.startsWith('.') || SKIPPED_DIRS.has(seg)));
  return readLimited(found);
}

// ---------- opening ----------

// Opens a folder for reading only; no "allow edits?" prompt here, so refusing it can never
// stop the folder from opening. Write access is asked on the first save (a key press or click
// is the gesture the prompt needs); until then the folder shows "Grant access".
async function openDirectoryHandle(handle: FsDirectoryHandle): Promise<void> {
  const same = await findOpenFolder(handle);
  if (same !== null) {
    await reconnectFolder(same, false);
    const entry = store.getState().files.find((f) => f.origin === `folder:${same}` && f.kind === 'c');
    if (entry !== undefined) actions.openFile(entry.id);
    return;
  }
  const writable = (await permission(handle, false)) === 'granted';
  const { entries, notice } = await scanDirectory(handle);
  actions.addFolder(
    {
      name: handle.name,
      access: writable ? 'readwrite' : 'prompt',
      notice: notice ?? (entries.length === 0 ? NOTHING_FOUND : null),
      entries,
    },
    handle,
  );
}

async function findOpenFolder(handle: FsDirectoryHandle): Promise<string | null> {
  for (const folder of store.getState().folders) {
    const known = getHandle(folder.id) as FsHandle | undefined;
    if (known?.isSameEntry !== undefined && (await known.isSameEntry(handle))) return folder.id;
  }
  return null;
}

async function openFileHandle(handle: FsFileHandle): Promise<void> {
  if (!isSourcePath(handle.name)) {
    actions.setNotice(ONLY_SOURCES);
    return;
  }
  for (const file of store.getState().files) {
    if (file.origin !== 'local') continue;
    const known = getHandle(file.id) as FsHandle | undefined;
    if (known?.isSameEntry !== undefined && (await known.isSameEntry(handle))) {
      actions.openFile(file.id);
      return;
    }
  }
  const file = await handle.getFile();
  if (file.size > MAX_FOLDER_BYTES) {
    actions.setNotice(`${handle.name} is larger than 5 MB.`);
    return;
  }
  actions.addLocalFile({ name: handle.name, text: await file.text() }, handle);
}

async function openPlainFiles(files: readonly File[]): Promise<void> {
  const sources = files.filter((f) => isSourcePath(f.name) && f.size <= MAX_FOLDER_BYTES);
  if (sources.length < files.length) actions.setNotice(ONLY_SOURCES);
  for (const file of sources) {
    actions.addLocalFile({ name: file.name, text: await file.text() }, null);
  }
}

// A hidden <input type=file>. Resolves with the chosen files, or [] when cancelled.
function chooseWithInput(setup: (input: HTMLInputElement) => void): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    setup(input);
    input.addEventListener('change', () => resolve([...(input.files ?? [])]));
    input.addEventListener('cancel', () => resolve([]));
    input.click();
  });
}

async function guard(work: () => Promise<void>): Promise<void> {
  try {
    await work();
  } catch (error) {
    if (isAbort(error)) return; // the user closed the picker
    console.warn('Could not open from disk', error);
    actions.setNotice(`Could not open: ${reasonOf(error)}`);
  }
}

// "Open folder…": a writable folder through showDirectoryPicker, else a read-only upload.
export function openFolder(): Promise<void> {
  return guard(async () => {
    if (picker.showDirectoryPicker !== undefined) {
      // Read mode: the picker asks no edit question (see openDirectoryHandle).
      await openDirectoryHandle(await picker.showDirectoryPicker({ mode: 'read' }));
      return;
    }
    const files = await chooseWithInput((input) => {
      input.webkitdirectory = true;
    });
    if (files.length === 0) return;
    const name = files[0].webkitRelativePath.split('/')[0] || 'folder';
    const { entries, notice } = await scanFileList(files, (f) => f.webkitRelativePath);
    actions.addFolder(
      { name, access: 'readonly', notice: notice ?? (entries.length === 0 ? NOTHING_FOUND : null), entries },
      null,
    );
  });
}

// "Open file…": C sources and readable project text files through showOpenFilePicker (writable), else plain upload.
export function openFiles(): Promise<void> {
  return guard(async () => {
    if (picker.showOpenFilePicker !== undefined) {
      const handles = await picker.showOpenFilePicker({
        multiple: true,
        types: [
          {
            description: 'C source & project text files',
            accept: {
              'text/plain': ['.c', '.h', '.md', '.txt', '.json', '.yml', '.yaml', '.toml', '.mk', '.sh'],
            },
          },
        ],
      });
      for (const handle of handles) await openFileHandle(handle);
      return;
    }
    await openPlainFiles(
      await chooseWithInput((input) => {
        input.accept = '.c,.h,.md,.txt,.json,.yml,.yaml,.toml,.mk,.sh';
      }),
    );
  });
}

// Fallback for a dropped folder without handles: walk the old FileSystemEntry API.
function entryFiles(root: FileSystemDirectoryEntry): Promise<{ file: File; path: string }[]> {
  const out: { file: File; path: string }[] = [];
  let visited = 0;
  async function walk(dir: FileSystemDirectoryEntry, prefix: string): Promise<void> {
    const reader = dir.createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((ok, fail) => reader.readEntries(ok, fail));
      if (batch.length === 0) return;
      for (const entry of batch) {
        visited += 1;
        if (visited > MAX_VISITED || entry.name.startsWith('.')) continue;
        const path = `${prefix}${entry.name}`;
        if (entry.isDirectory) {
          if (!SKIPPED_DIRS.has(entry.name)) await walk(entry as FileSystemDirectoryEntry, `${path}/`);
        } else if (isSourcePath(entry.name)) {
          const file = await new Promise<File>((ok, fail) =>
            (entry as FileSystemFileEntry).file(ok, fail),
          );
          out.push({ file, path });
        }
      }
    }
  }
  return walk(root, `${root.name}/`).then(() => out);
}

// Opens what was dropped: folders become folder groups, files open in tabs. Handles (and so
// writing back) are used where the browser gives them (Chrome, Edge).
export function openDropped(transfer: DataTransfer): Promise<void> {
  // Items are only readable during the drop event, so everything is requested before any await.
  const items = [...transfer.items].filter((i) => i.kind === 'file') as DropItem[];
  const pending = items.map((item) => ({
    handle: item.getAsFileSystemHandle?.() ?? Promise.resolve(null),
    entry: item.webkitGetAsEntry?.() ?? null,
    file: item.getAsFile(),
  }));
  return guard(async () => {
    const plain: File[] = [];
    for (const p of pending) {
      const handle = await p.handle.catch(() => null);
      if (handle?.kind === 'directory') await openDirectoryHandle(handle as FsDirectoryHandle);
      else if (handle?.kind === 'file') await openFileHandle(handle as FsFileHandle);
      else if (p.entry?.isDirectory) {
        const root = p.entry as FileSystemDirectoryEntry;
        const found = await entryFiles(root);
        const { entries, notice } = await scanFileList(
          found.map((f) => f.file),
          (f) => found.find((x) => x.file === f)?.path ?? f.name,
        );
        actions.addFolder(
          { name: root.name, access: 'readonly', notice: notice ?? (entries.length === 0 ? NOTHING_FOUND : null), entries },
          null,
        );
      } else if (p.file !== null) plain.push(p.file);
    }
    if (plain.length > 0) await openPlainFiles(plain);
  });
}

// Asks again for access to a stored folder (ask=true needs a user gesture) and, when granted,
// re-reads it. Without a gesture (ask=false) a folder that is not granted stays 'prompt'.
export async function reconnectFolder(folderId: string, ask: boolean): Promise<void> {
  const handle = getHandle(folderId) as FsDirectoryHandle | undefined;
  if (handle === undefined) return;
  try {
    if ((await permission(handle, ask)) !== 'granted') {
      if (ask) actions.setNotice('Access to the folder was not granted.');
      return;
    }
    const { entries, notice } = await scanDirectory(handle);
    actions.refreshFolder(folderId, entries, { access: 'readwrite', notice });
  } catch (error) {
    console.warn('Could not reopen folder', error);
    actions.refreshFolder(folderId, null, { access: 'prompt', notice: reasonOf(error) });
  }
}

// After a reload: folders whose permission the browser still holds come back without asking.
export async function reconnectFolders(): Promise<void> {
  for (const folder of store.getState().folders) {
    if (folder.access === 'prompt') await reconnectFolder(folder.id, false);
  }
}

// ---------- writing ----------

async function fileHandleFor(file: WorkspaceFile): Promise<FsFileHandle | null> {
  if (file.origin === 'local') return (getHandle(file.id) as FsFileHandle | undefined) ?? null;
  if (!file.origin.startsWith('folder:') || file.path === undefined) return null;
  const root = getHandle(file.origin.slice('folder:'.length)) as FsDirectoryHandle | undefined;
  if (root === undefined) return null;
  if ((await permission(root, true)) !== 'granted') throw new Error('Permission was not granted.');
  const segments = file.path.split('/');
  let dir = root;
  for (const seg of segments.slice(0, -1)) dir = await dir.getDirectoryHandle(seg);
  return dir.getFileHandle(segments[segments.length - 1]);
}

async function writeFile(file: WorkspaceFile): Promise<FileOpResult> {
  try {
    const handle = await fileHandleFor(file);
    if (handle === null || handle.createWritable === undefined) {
      return { ok: false, reason: 'This browser cannot write to the file.' };
    }
    if ((await permission(handle, true)) !== 'granted') {
      return { ok: false, reason: 'Permission was not granted.' };
    }
    const stream = await handle.createWritable();
    await stream.write(file.text);
    await stream.close();
    const folderId = file.origin.startsWith('folder:') ? file.origin.slice(7) : null;
    const folder = store.getState().folders.find((f) => f.id === folderId);
    if (folder !== undefined && folder.access === 'prompt') void reconnectFolder(folder.id, false);
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
}

export function downloadText(filename: string, text: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/x-c' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

export async function createFileInFolder(folderId: string, rawName: string): Promise<FileOpResult> {
  const trimmed = rawName.trim();
  if (trimmed.length === 0) return { ok: false, reason: 'File name is empty.' };
  const relPath = /\.[ch]$/.test(trimmed) ? trimmed : `${trimmed}.c`;
  if (!isSourcePath(relPath) || relPath.startsWith('/') || relPath.includes('..')) {
    return { ok: false, reason: 'Enter a valid relative .c or .h file path.' };
  }
  const root = getHandle(folderId) as FsDirectoryHandle | undefined;
  if (root === undefined) return { ok: false, reason: 'Folder handle is not available.' };
  if ((await permission(root, true)) !== 'granted') {
    return { ok: false, reason: 'Write permission was not granted.' };
  }
  try {
    const parts = relPath.split('/');
    let dir = root;
    for (const seg of parts.slice(0, -1)) {
      dir = await dir.getDirectoryHandle(seg, { create: true });
    }
    const handle = await dir.getFileHandle(parts[parts.length - 1], { create: true });
    if (handle.createWritable !== undefined) {
      const stream = await handle.createWritable();
      const initial = relPath.endsWith('.h')
        ? `#pragma once\n`
        : `int helper(void) {\n  return 0;\n}\n`;
      await stream.write(initial);
      await stream.close();
    }
    await reconnectFolder(folderId, false);
    const createdId = `folder:${folderId}/${relPath}`;
    actions.openFile(createdId);
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
}

export async function deleteFileInFolder(folderId: string, relPath: string): Promise<FileOpResult> {
  const root = getHandle(folderId) as FsDirectoryHandle | undefined;
  if (root === undefined) return { ok: false, reason: 'Folder handle is not available.' };
  if ((await permission(root, true)) !== 'granted') {
    return { ok: false, reason: 'Write permission was not granted.' };
  }
  try {
    const parts = relPath.split('/');
    let dir = root;
    for (const seg of parts.slice(0, -1)) dir = await dir.getDirectoryHandle(seg);
    if (dir.removeEntry === undefined) {
      return { ok: false, reason: 'This browser cannot delete files in a folder.' };
    }
    await dir.removeEntry(parts[parts.length - 1]);
    await reconnectFolder(folderId, false);
    return { ok: true };
  } catch (error) {
    return { ok: false, reason: reasonOf(error) };
  }
}

export const diskBridge: DiskBridge = {
  write: writeFile,
  download: (file) => downloadText(file.name, file.text),
};
