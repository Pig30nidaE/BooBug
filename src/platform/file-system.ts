// Structural types for the File System Access methods used by the workspace.
import type { FileOpResult } from '../state/files/file-ops.ts';

export type Permission = 'granted' | 'denied' | 'prompt';
export interface PermissionOptions {
  mode?: 'read' | 'readwrite';
}
export interface FsHandle {
  readonly kind: 'file' | 'directory';
  readonly name: string;
  queryPermission?(options?: PermissionOptions): Promise<Permission>;
  requestPermission?(options?: PermissionOptions): Promise<Permission>;
  isSameEntry?(other: FsHandle): Promise<boolean>;
}
export interface FsFileHandle extends FsHandle {
  readonly kind: 'file';
  getFile(): Promise<File>;
  createWritable?(): Promise<{ write(data: string): Promise<void>; close(): Promise<void> }>;
}
export interface FsDirectoryHandle extends FsHandle {
  readonly kind: 'directory';
  values(): AsyncIterable<FsFileHandle | FsDirectoryHandle>;
  getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<FsDirectoryHandle>;
  getFileHandle(name: string, options?: { create?: boolean }): Promise<FsFileHandle>;
  removeEntry?(name: string): Promise<void>;
}

// The browser API has no exclusive-create option. Serialize requests sharing
// this project handle so two New file actions cannot pass the existence check.
const creating = new WeakSet<FsDirectoryHandle>();

export async function createSourceFile(root: FsDirectoryHandle, path: string): Promise<FileOpResult> {
  if (creating.has(root)) return { ok: false, reason: 'Another file is being created. Try again in a moment.' };
  creating.add(root);
  try {
    const parts = path.split('/');
    const name = parts.pop()!;
    let dir = root;
    for (const part of parts) dir = await dir.getDirectoryHandle(part, { create: true });

    // The create flag also opens existing files. Check the actual directory (not
    // the workspace's potentially stale list) before opening a writable stream.
    try {
      await dir.getFileHandle(name);
      return { ok: false, reason: `"${path}" already exists. Choose another file name.` };
    } catch (error) {
      if (!(error instanceof DOMException) || error.name !== 'NotFoundError') throw error;
    }

    const handle = await dir.getFileHandle(name, { create: true });
    if (handle.createWritable === undefined) {
      return { ok: false, reason: 'This browser cannot write to the file.' };
    }
    const stream = await handle.createWritable();
    await stream.write(path.endsWith('.h') ? '#pragma once\n' : 'int helper(void) {\n  return 0;\n}\n');
    await stream.close();
    return { ok: true };
  } finally {
    creating.delete(root);
  }
}
