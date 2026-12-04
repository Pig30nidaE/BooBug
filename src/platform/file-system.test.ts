import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createSourceFile, type FsDirectoryHandle, type FsFileHandle } from './file-system.ts';

class Directory implements FsDirectoryHandle {
  readonly kind = 'directory';
  readonly files = new Map<string, string>();
  readonly dirs = new Map<string, Directory>();
  readonly name: string;
  constructor(name: string) { this.name = name; }

  async *values(): AsyncIterable<FsFileHandle | FsDirectoryHandle> {
    yield* this.dirs.values();
    for (const name of this.files.keys()) yield await this.getFileHandle(name);
  }

  async getDirectoryHandle(name: string, options?: { create?: boolean }): Promise<Directory> {
    if (this.files.has(name)) throw new DOMException('File exists', 'TypeMismatchError');
    const existing = this.dirs.get(name);
    if (existing !== undefined) return existing;
    if (!options?.create) throw new DOMException('Missing directory', 'NotFoundError');
    const dir = new Directory(name);
    this.dirs.set(name, dir);
    return dir;
  }

  async getFileHandle(name: string, options?: { create?: boolean }): Promise<FsFileHandle> {
    if (this.dirs.has(name)) throw new DOMException('Directory exists', 'TypeMismatchError');
    if (!this.files.has(name)) {
      if (!options?.create) throw new DOMException('Missing file', 'NotFoundError');
      this.files.set(name, '');
    }
    return {
      kind: 'file', name,
      getFile: async () => new File([this.files.get(name)!], name),
      createWritable: async () => ({
        write: async (text) => { this.files.set(name, text); },
        close: async () => {},
      }),
    };
  }
}

test('creating a source never overwrites existing files, including empty files in subfolders', async () => {
  const root = new Directory('project');
  root.files.set('main.c', 'int main(void) { return 42; }\n');
  const dir = await root.getDirectoryHandle('lib', { create: true });
  dir.files.set('empty.h', '');
  for (const path of ['main.c', 'lib/empty.h']) {
    const result = await createSourceFile(root, path);
    assert.equal(result.ok, false);
    if (!result.ok) assert.match(result.reason, /already exists/);
  }
  assert.equal(root.files.get('main.c'), 'int main(void) { return 42; }\n');
  assert.equal(dir.files.get('empty.h'), '');
});

test('creating distinct source and header files still writes their starter content', async () => {
  const root = new Directory('project');
  assert.deepEqual(await createSourceFile(root, 'lib/helper.c'), { ok: true });
  assert.deepEqual(await createSourceFile(root, 'lib/defs.h'), { ok: true });
  const dir = await root.getDirectoryHandle('lib');
  assert.equal(dir.files.get('helper.c'), 'int helper(void) {\n  return 0;\n}\n');
  assert.equal(dir.files.get('defs.h'), '#pragma once\n');
  await assert.rejects(createSourceFile(root, 'lib'), { name: 'TypeMismatchError' });
});

test('concurrent creation requests cannot both create the same file', async () => {
  const root = new Directory('project');
  const results = await Promise.all([
    createSourceFile(root, 'main.c'),
    createSourceFile(root, 'main.c'),
  ]);
  assert.equal(results.filter(result => result.ok).length, 1);
  assert.equal(root.files.get('main.c'), 'int helper(void) {\n  return 0;\n}\n');
  assert.equal((await createSourceFile(root, 'main.c')).ok, false);
  assert.equal((await createSourceFile(root, 'different.c')).ok, true);
});
