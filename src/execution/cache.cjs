// File cache (design 12): .analysis-cache/index.json + objects/<2>/<hash>.json.
// Objects are content-addressed JSON. Every write goes to tmp/ first and is renamed into
// place, so a crash never leaves a half-written file. One store instance is the only
// writer of index.json; its writes are queued so they never interleave.
const crypto = require('node:crypto');
const fs = require('node:fs/promises');
const path = require('node:path');

const VERSION = 1;
const emptyIndex = () => ({ version: VERSION, files: {}, inferences: {}, functions: {}, inputs: [], scenarios: {} });

/** Write data to tmp/ and rename it to target. */
async function atomicWrite(dir, target, data) {
  const tmp = path.join(dir, 'tmp', crypto.randomUUID() + '.tmp');
  await fs.mkdir(path.dirname(tmp), { recursive: true });
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(tmp, data);
  await fs.rename(tmp, target);
}

/**
 * @param {string} dir the .analysis-cache folder
 */
function createFileStore(dir) {
  const indexFile = path.join(dir, 'index.json');
  const objects = new Map(); // ref -> parsed object (read cache)
  let index, loading, queue = Promise.resolve();

  async function load() {
    if (index) return index;
    loading ??= (async () => {
      try {
        const parsed = JSON.parse(await fs.readFile(indexFile, 'utf8'));
        index = parsed?.version === VERSION ? { ...emptyIndex(), ...parsed } : emptyIndex();
      } catch (e) {
        if (e.code !== 'ENOENT') {
          // Keep a broken index for inspection instead of silently losing it.
          await fs.rename(indexFile, indexFile + '.broken-' + Date.now()).catch(() => {});
        }
        index = emptyIndex();
      }
      return index;
    })();
    return loading;
  }

  /** Run index changes one after another, then save the index atomically. */
  function change(fn) {
    const run = queue.then(async () => {
      const ix = await load();
      const result = await fn(ix);
      await atomicWrite(dir, indexFile, JSON.stringify(ix));
      return result;
    });
    queue = run.catch(() => {});
    return run;
  }

  async function putObject(kind, key, data, meta = {}) {
    const body = JSON.stringify({ kind, key, createdAt: new Date().toISOString(), ...meta, data });
    const hash = crypto.createHash('sha256').update(body).digest('hex');
    const ref = path.posix.join('objects', hash.slice(0, 2), hash + '.json');
    await atomicWrite(dir, path.join(dir, ref), body);
    objects.set(ref, JSON.parse(body));
    return ref;
  }

  async function readObject(ref) {
    if (objects.has(ref)) return objects.get(ref);
    try {
      const obj = JSON.parse(await fs.readFile(path.join(dir, ref), 'utf8'));
      objects.set(ref, obj);
      return obj;
    } catch {
      return undefined;
    }
  }

  return {
    dir,
    /** @returns {Promise<unknown | undefined>} */
    async getInference(key) {
      const ref = (await load()).inferences[key];
      return ref ? (await readObject(ref))?.data : undefined;
    },
    /**
     * Store one function inference and remember it as that function's latest result.
     * @param {{ headHash: string, depsHash: string, statements: { id: string, hash: string }[] }} record
     */
    async putInference(key, fnId, data, meta, record) {
      const ref = await putObject('inference', key, data, meta);
      await change((ix) => {
        ix.inferences[key] = ref;
        ix.functions[fnId] = { key, ...record };
      });
      return ref;
    },
    /** Latest cached result of a function, under any key. */
    async functionRecord(fnId) {
      return (await load()).functions[fnId];
    },
    /** True once a function has been analysed and cached at least once. */
    async hasFunction(fnId) {
      return Boolean((await load()).functions[fnId]);
    },
    async setFile(file, info) {
      await change((ix) => {
        ix.files[file] = info;
      });
    },
    async getFile(file) {
      return (await load()).files[file];
    },
    /** Remove objects index.json does not point to, and leftover tmp files. */
    async gc() {
      return change(async (ix) => {
        const keep = new Set(Object.values(ix.inferences));
        for (const s of Object.values(ix.scenarios)) if (s?.snapshots) keep.add(s.snapshots);
        for (const ref of ix.inputs) keep.add(ref);
        let removed = 0;
        const root = path.join(dir, 'objects');
        for (const sub of await fs.readdir(root).catch(() => [])) {
          for (const name of await fs.readdir(path.join(root, sub)).catch(() => [])) {
            const ref = path.posix.join('objects', sub, name);
            if (keep.has(ref)) continue;
            await fs.rm(path.join(root, sub, name), { force: true });
            objects.delete(ref);
            removed++;
          }
        }
        for (const name of await fs.readdir(path.join(dir, 'tmp')).catch(() => []))
          await fs.rm(path.join(dir, 'tmp', name), { force: true });
        return { removed };
      });
    },
    /** Wait until queued index writes are on disk. */
    flush: () => queue,
  };
}

/** Same interface, kept in memory. Used when no cache folder is given (tests, previews). */
function createMemoryStore() {
  const inferences = new Map(),
    functions = new Map(),
    files = new Map();
  return {
    async getInference(key) {
      return inferences.get(key);
    },
    async putInference(key, fnId, data, _meta, record) {
      inferences.set(key, data);
      functions.set(fnId, { key, ...record });
    },
    async functionRecord(fnId) {
      return functions.get(fnId);
    },
    async hasFunction(fnId) {
      return functions.has(fnId);
    },
    async setFile(file, info) {
      files.set(file, info);
    },
    async getFile(file) {
      return files.get(file);
    },
    async gc() {
      return { removed: 0 };
    },
    flush: async () => {},
  };
}

module.exports = { createFileStore, createMemoryStore };
