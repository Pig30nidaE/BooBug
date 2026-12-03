// In-memory Persistence for tests and for running without browser storage.
import type { WorkspaceFile } from '../types.ts';
import type {
  LoadedWorkspace,
  PersistResult,
  Persistence,
  StoredFolderSource,
} from './persistence.ts';

export interface MemoryPersistence extends Persistence {
  // While true every write fails like a full disk.
  failWrites: boolean;
  readonly files: Map<string, WorkspaceFile>;
  // Records of older versions (origin 'user' or 'local'), keyed by file id.
  readonly legacy: Map<string, unknown>;
  openFileId: string | null;
  readonly folders: Map<string, unknown>;
  openTabs: readonly string[] | undefined;
  folderSources: readonly StoredFolderSource[];
}

export function createMemoryPersistence(): MemoryPersistence {
  const files = new Map<string, WorkspaceFile>();
  const folders = new Map<string, unknown>();
  const legacy = new Map<string, unknown>();
  const self: MemoryPersistence = {
    failWrites: false,
    files,
    legacy,
    folders,
    openFileId: null,
    openTabs: undefined,
    folderSources: [],
    async loadAll(): Promise<LoadedWorkspace> {
      return {
        files: [...files.values()],
        openFileId: self.openFileId,
        openTabs: self.openTabs,
        folderSources: self.folderSources,
        folders: [...folders].map(([id, handle]) => ({ id, handle })),
        legacyFileIds: [...legacy.keys()],
      };
    },
    async saveFile(file): Promise<PersistResult> {
      if (self.failWrites) return { ok: false, reason: 'QuotaExceededError' };
      files.set(file.id, file);
      return { ok: true };
    },
    async deleteFile(id): Promise<PersistResult> {
      if (self.failWrites) return { ok: false, reason: 'QuotaExceededError' };
      files.delete(id);
      legacy.delete(id);
      return { ok: true };
    },
    async saveOpenFileId(id): Promise<PersistResult> {
      if (self.failWrites) return { ok: false, reason: 'QuotaExceededError' };
      self.openFileId = id;
      return { ok: true };
    },
    async saveFolderHandle(id, handle): Promise<PersistResult> {
      if (self.failWrites) return { ok: false, reason: 'QuotaExceededError' };
      folders.set(id, handle);
      return { ok: true };
    },
    async deleteFolderHandle(id): Promise<PersistResult> {
      if (self.failWrites) return { ok: false, reason: 'QuotaExceededError' };
      folders.delete(id);
      return { ok: true };
    },
    async saveOpenTabs(ids): Promise<PersistResult> {
      if (self.failWrites) return { ok: false, reason: 'QuotaExceededError' };
      self.openTabs = [...ids];
      return { ok: true };
    },
    async saveFolderSources(list): Promise<PersistResult> {
      if (self.failWrites) return { ok: false, reason: 'QuotaExceededError' };
      self.folderSources = [...list];
      return { ok: true };
    },
  };
  return self;
}
