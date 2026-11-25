// File System Access handles by id: a folder id for a directory handle, a file id for a file
// handle. Handles stay out of the store (they are not plain data); the state only says whether
// a file has one (WorkspaceFile.backing). The platform code reads and writes through them.
const handles = new Map<string, unknown>();

export function setHandle(id: string, handle: unknown): void {
  handles.set(id, handle);
}

export function getHandle(id: string): unknown {
  return handles.get(id);
}

export function hasHandle(id: string): boolean {
  return handles.has(id);
}

export function dropHandle(id: string): void {
  handles.delete(id);
}

export function handleIds(): string[] {
  return [...handles.keys()];
}
