// IndexedDB implementation of Persistence. The only file that touches indexedDB; node tests do
// not load it. One database (boobug-workspace) with three object stores:
//   files          key = file id, value = user file record
//   folderHandles  key = folder id, value = directory handle (structured clone)
//   meta           key = 'openFileId', 'openTabs', 'folderSources'
import type { WorkspaceFile } from '../types.ts';
import {
  type LoadedWorkspace,
  type PersistResult,
  type Persistence,
  legacyFileId,
  parseFolderSources,
  parseStoredFile,
  type StoredFolder,
} from './persistence.ts';

const DB_NAME = 'boobug-workspace';
const DB_VERSION = 1;
const FILES = 'files';
const FOLDERS = 'folderHandles';
const META = 'meta';
const OPEN_FILE_KEY = 'openFileId';
const OPEN_TABS_KEY = 'openTabs';
const FOLDER_SOURCES_KEY = 'folderSources';

function request<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function openDatabase(factory: IDBFactory): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = factory.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      db.createObjectStore(FILES);
      db.createObjectStore(FOLDERS);
      db.createObjectStore(META);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('The database is blocked by another tab.'));
  });
}

// Returns null when this browser has no IndexedDB.
export function createIdbPersistence(): Persistence | null {
  const factory = globalThis.indexedDB as IDBFactory | undefined;
  if (factory === undefined) return null;
  let database: Promise<IDBDatabase> | null = null;
  function db(): Promise<IDBDatabase> {
    if (database === null) {
      database = openDatabase(factory as IDBFactory);
      database.catch(() => {
        database = null; // try again on the next call
      });
    }
    return database;
  }

  async function transact<T>(
    names: string[],
    mode: IDBTransactionMode,
    work: (tx: IDBTransaction) => Promise<T>,
  ): Promise<T> {
    const tx = (await db()).transaction(names, mode);
    const done = new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error('The transaction was aborted.'));
    });
    done.catch(() => {});
    const value = await work(tx);
    await done;
    return value;
  }

  async function write(
    names: string[],
    work: (tx: IDBTransaction) => Promise<unknown>,
  ): Promise<PersistResult> {
    try {
      await transact(names, 'readwrite', work);
      return { ok: true };
    } catch (error) {
      const reason = error instanceof Error ? error.message : String(error);
      return { ok: false, reason };
    }
  }

  return {
    loadAll(): Promise<LoadedWorkspace> {
      return transact([FILES, FOLDERS, META], 'readonly', async (tx) => {
        const records = await request(tx.objectStore(FILES).getAll() as IDBRequest<unknown[]>);
        const files: WorkspaceFile[] = [];
        const legacyFileIds: string[] = [];
        for (const record of records) {
          const file = parseStoredFile(record);
          if (file !== null) {
            files.push(file);
            continue;
          }
          const legacyId = legacyFileId(record);
          if (legacyId !== null) legacyFileIds.push(legacyId);
        }
        const open = await request(tx.objectStore(META).get(OPEN_FILE_KEY) as IDBRequest<unknown>);
        const tabs = await request(tx.objectStore(META).get(OPEN_TABS_KEY) as IDBRequest<unknown>);
        const sources = await request(
          tx.objectStore(META).get(FOLDER_SOURCES_KEY) as IDBRequest<unknown>,
        );
        const keys = await request(tx.objectStore(FOLDERS).getAllKeys());
        const handles = await request(tx.objectStore(FOLDERS).getAll() as IDBRequest<unknown[]>);
        const folders: StoredFolder[] = [];
        keys.forEach((key, i) => {
          if (typeof key === 'string') folders.push({ id: key, handle: handles[i] });
        });
        const openTabs = Array.isArray(tabs)
          ? tabs.filter((t): t is string => typeof t === 'string')
          : undefined;
        return {
          files,
          openFileId: typeof open === 'string' ? open : null,
          openTabs,
          folderSources: parseFolderSources(sources),
          folders,
          legacyFileIds,
        };
      });
    },
    saveFile(file) {
      const { id, name, origin, kind, text, savedText, path, backing } = file;
      const record = { id, name, origin, kind, text, savedText, path, backing };
      return write([FILES], (tx) => request(tx.objectStore(FILES).put(record, id)));
    },
    deleteFile(id) {
      return write([FILES], (tx) => request(tx.objectStore(FILES).delete(id)));
    },
    saveOpenFileId(id) {
      return write([META], (tx) =>
        id === null
          ? request(tx.objectStore(META).delete(OPEN_FILE_KEY))
          : request(tx.objectStore(META).put(id, OPEN_FILE_KEY)),
      );
    },
    saveFolderHandle(id, handle) {
      return write([FOLDERS], (tx) => request(tx.objectStore(FOLDERS).put(handle, id)));
    },
    deleteFolderHandle(id) {
      return write([FOLDERS], (tx) => request(tx.objectStore(FOLDERS).delete(id)));
    },
    saveOpenTabs(ids) {
      return write([META], (tx) => request(tx.objectStore(META).put([...ids], OPEN_TABS_KEY)));
    },
    saveFolderSources(folders) {
      return write([META], (tx) =>
        request(tx.objectStore(META).put([...folders], FOLDER_SOURCES_KEY)),
      );
    },
  };
}
