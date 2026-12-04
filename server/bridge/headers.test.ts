import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { test } from 'node:test';
import { parseIncludeDirs, searchHeaders } from './headers.ts';

function hasClang(): boolean {
  try {
    execFileSync('clang', ['--version'], { stdio: 'ignore' });
    return true;
  } catch {
    return false;
  }
}

test('include dirs are read from clang -v without framework dirs', () => {
  const verbose = [
    'clang -cc1 …',
    '#include "..." search starts here:',
    '#include <...> search starts here:',
    ' /usr/lib/clang/21/include',
    ' /SDK/usr/include',
    ' /SDK/System/Library/Frameworks (framework directory)',
    'End of search list.',
    ' /not/a/dir',
  ].join('\n');
  assert.deepEqual(parseIncludeDirs(verbose), ['/usr/lib/clang/21/include', '/SDK/usr/include']);
  assert.deepEqual(parseIncludeDirs('no list'), []);
});

test('searching finds system headers clang can include', { skip: !hasClang() }, async () => {
  assert.equal((await searchHeaders('stdio'))[0], 'stdio.h');
  assert.ok((await searchHeaders('sys/sock')).includes('sys/socket.h'));
  assert.ok((await searchHeaders('pthread')).includes('pthread.h'));
  assert.deepEqual(await searchHeaders(''), []);
});
