import { actions, store } from '../state/app-store.ts';
import { resolveNewFilePath, type FileOpResult } from '../state/files/file-ops.ts';
import { folderFileId } from '../state/files/local-sources.ts';
import type { DiskBridge } from '../state/session-actions.ts';
import type { WorkspaceFile } from '../state/types.ts';
import { DEMO_SOURCE, INSTALL_NOTICE } from './source.ts';

export interface ProjectSwitch {
  leaveRun(): void;
}

let projectSwitch: ProjectSwitch | null = null;
const files = new Map<string, string>([['main.c', DEMO_SOURCE]]);

export function connectProjectSwitch(hooks: ProjectSwitch): void {
  projectSwitch = hooks;
}

export function canPickFolderWithAccess(): boolean {
  return false;
}

function entries() {
  return Array.from(files, ([path, text]) => ({ path, text }));
}

function openSample(): void {
  projectSwitch?.leaveRun();
  actions.openProject({
    name: 'Sample workspace',
    access: 'readwrite',
    notice: 'Changes are kept only in this browser session, not on disk.',
    entries: entries(),
  }, null);
}

export async function reconnectFolders(): Promise<void> {
  if (store.getState().folders.length === 0) openSample();
}

export async function openFolder(): Promise<void> {
  if (store.getState().folders.length === 0) openSample();
  actions.setNotice(INSTALL_NOTICE);
}

export async function openDropped(_transfer: DataTransfer): Promise<void> {
  actions.setNotice(INSTALL_NOTICE);
}

export async function reconnectFolder(_folderId: string, _ask: boolean): Promise<void> {
  actions.setNotice(INSTALL_NOTICE);
}

export function downloadText(_filename: string, _text: string): void {
  actions.setNotice(INSTALL_NOTICE);
}

export async function createFileInFolder(folderId: string, rawName: string): Promise<FileOpResult> {
  const resolved = resolveNewFilePath(rawName);
  if ('reason' in resolved) return { ok: false, reason: resolved.reason };
  if (!store.getState().folders.some((folder) => folder.id === folderId)) {
    return { ok: false, reason: 'The sample workspace is closed.' };
  }
  if (files.has(resolved.path)) return { ok: false, reason: 'A file with that name already exists.' };
  files.set(resolved.path, '');
  actions.refreshFolder(folderId, entries(), {});
  actions.openFile(folderFileId(folderId, resolved.path));
  actions.setNotice('File created in memory only. It will be lost when this page is reloaded.');
  return { ok: true };
}

export async function deleteFileInFolder(folderId: string, relPath: string): Promise<FileOpResult> {
  if (!store.getState().folders.some((folder) => folder.id === folderId) || !files.has(relPath)) {
    return { ok: false, reason: 'The sample file is no longer available.' };
  }
  actions.revertFile(folderFileId(folderId, relPath));
  files.delete(relPath);
  actions.refreshFolder(folderId, entries(), {});
  actions.setNotice('File removed from the in-memory sample workspace.');
  return { ok: true };
}

async function writeFile(file: WorkspaceFile): Promise<FileOpResult> {
  const folder = store.getState().folders[0];
  if (folder === undefined || file.origin !== `folder:${folder.id}` || file.path === undefined || !files.has(file.path)) {
    return { ok: false, reason: 'The sample file is no longer available.' };
  }
  files.set(file.path, file.text);
  actions.setNotice('Saved in memory only. Changes will be lost when this page is reloaded.');
  return { ok: true };
}

export const diskBridge: DiskBridge = {
  write: writeFile,
  download: (file) => downloadText(file.name, file.text),
};
