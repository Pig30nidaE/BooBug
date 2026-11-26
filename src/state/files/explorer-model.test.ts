import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { WorkspaceFile } from '../types.ts';
import { buildExplorerGroups, HEADER_NOTICE, openFileNotice } from './explorer-model.ts';

function file(id: string, over: Partial<WorkspaceFile> = {}): WorkspaceFile {
  return {
    id,
    name: `${id}.c`,
    origin: 'user',
    kind: 'c',
    text: 'a',
    savedText: 'a',
    readOnly: false,
    ...over,
  };
}

test('an open folder is the project: examples and My files are hidden while a folder is open', () => {
  const groups = buildExplorerGroups(
    [
      file('e', { origin: 'example' }),
      file('u'),
      file('f1', { origin: 'folder:lab' }),
      file('f2', { origin: 'folder:lab' }),
    ],
    'f1',
  );
  assert.deepEqual(
    groups.map((g) => [g.id, g.entries.length]),
    [['folder:lab', 2]],
  );
  assert.equal(groups[0].entries[0].open, true);

  const closed = buildExplorerGroups([file('e', { origin: 'example' }), file('u')], 'e');
  assert.deepEqual(
    closed.map((g) => [g.id, g.entries.length]),
    [['example', 1]],
  );
  assert.equal(closed[0].entries[0].open, true);
});

test('examples group disables create, rename and delete', () => {
  const [examples] = buildExplorerGroups([file('e', { origin: 'example' })], null);
  assert.equal(examples.canCreate, false);
  assert.equal(examples.entries[0].canRename, false);
  assert.equal(examples.entries[0].canDelete, false);
});

test('read-only folder disables actions, writable folder allows them', () => {
  const groups = buildExplorerGroups(
    [
      file('a', { origin: 'folder:ro', readOnly: true }),
      file('b', { origin: 'folder:rw' }),
    ],
    null,
  );
  assert.equal(groups[0].readOnly, true);
  assert.equal(groups[0].canCreate, false);
  assert.equal(groups[0].entries[0].canDelete, false);
  assert.equal(groups[1].readOnly, false);
  assert.equal(groups[1].entries[0].canRename, true);
});

test('dirty flag is text !== savedText', () => {
  const groups = buildExplorerGroups(
    [file('a', { origin: 'folder:lab', text: 'b' }), file('b', { origin: 'folder:lab' })],
    null,
  );
  assert.deepEqual(
    groups[0].entries.map((e) => e.dirty),
    [true, false],
  );
});

test('header files are marked, locked, and give the notice', () => {
  const h = file('h', { name: 'x.h', kind: 'h', origin: 'folder:rw' });
  const entry = buildExplorerGroups([h], null)[0].entries[0];
  assert.equal(entry.header, true);
  assert.equal(entry.canRename, false);
  assert.equal(openFileNotice(h), HEADER_NOTICE);
  assert.equal(openFileNotice(file('u')), null);
  assert.equal(openFileNotice(null), null);
});

test('opened files and folders come from metadata: names, empty folders, no disk edits', () => {
  const groups = buildExplorerGroups(
    [
      file('l', { origin: 'local', backing: 'handle' }),
      file('folder:f1/lib/b.c', { origin: 'folder:f1', path: 'lib/b.c', backing: 'handle' }),
      file('folder:f1/a.c', { origin: 'folder:f1', path: 'a.c', backing: 'handle' }),
    ],
    'l',
    [
      { id: 'f1', name: 'lab', access: 'readwrite', notice: null },
      { id: 'f2', name: 'empty', access: 'readonly', notice: null },
    ],
    ['l', 'folder:f1/a.c'],
  );
  assert.deepEqual(
    groups.map((g) => [g.kind, g.label, g.entries.length]),
    [
      ['folder', 'lab', 2],
      ['folder', 'empty', 0],
      ['local', 'Opened files', 1],
    ],
  );
  assert.equal(groups[2].entries[0].canDelete, true);
  assert.equal(groups[2].entries[0].canRename, false);
  const lab = groups[0];
  assert.deepEqual(
    lab.entries.map((e) => [e.file.path, e.dir, e.inTab, e.canRename]),
    [
      ['a.c', '', true, false],
      ['lib/b.c', 'lib/', false, false],
    ],
  );
});
