import assert from 'node:assert/strict';
import { test } from 'node:test';
import fc from 'fast-check';
import {
  addInclude, includeError, includesOf, rankHeaders, relativeInclude, removeInclude, STANDARD_HEADERS,
  suggestedHeaders,
} from './include-add.ts';

const SOURCE = [
  '// Lantern demo.',
  '#include <stdio.h>',
  '#include "util.h"',
  '',
  'int main(void) {',
  '  char *s = malloc(4);',
  '  printf("%zu\\n", strlen("free me"));',
  '  return 0;',
  '}',
  '',
].join('\n');

test('includes are read with their spelling and line', () => {
  assert.deepEqual(includesOf(SOURCE), [
    { header: 'stdio.h', system: true, line: 2 },
    { header: 'util.h', system: false, line: 3 },
  ]);
});

test('a system header goes after the last system include, a project one after the last quoted', () => {
  const sys = addInclude(SOURCE, 'stdlib.h', true);
  assert.ok(sys);
  assert.deepEqual(sys.text.split('\n').slice(1, 4), ['#include <stdio.h>', '#include <stdlib.h>', '#include "util.h"']);
  assert.equal(sys.line, 3);
  const local = addInclude(SOURCE, 'list.h', false);
  assert.ok(local);
  assert.deepEqual(local.text.split('\n').slice(2, 5), ['#include "util.h"', '#include "list.h"', '']);
  assert.equal(local.line, 4);
  // The first system include goes above the quoted ones.
  const onlyLocal = addInclude('#include "a.h"\nint x;\n', 'stdio.h', true);
  assert.deepEqual(onlyLocal, { text: '#include <stdio.h>\n#include "a.h"\nint x;\n', line: 1 });
});

test('without includes the line goes below the file comment and header guard', () => {
  const guarded = '/* util\n * helpers\n */\n#ifndef UTIL_H\n#define UTIL_H\nint twice(int n);\n#endif\n';
  const made = addInclude(guarded, 'stddef.h', true);
  assert.ok(made);
  assert.deepEqual(made.text.split('\n').slice(3, 9),
    ['#ifndef UTIL_H', '#define UTIL_H', '', '#include <stddef.h>', '', 'int twice(int n);']);
  assert.equal(made.line, 7);
  assert.deepEqual(addInclude('', 'stdio.h', true), { text: '#include <stdio.h>\n', line: 1 });
  assert.deepEqual(addInclude('int main(void) {\n}\n', 'stdio.h', true),
    { text: '#include <stdio.h>\n\nint main(void) {\n}\n', line: 1 });
});

test('an included header is not added again and bad names are refused', () => {
  assert.equal(addInclude(SOURCE, 'stdio.h', false), null);
  assert.match(includeError(SOURCE, 'util.h') ?? '', /already included/);
  assert.match(includeError(SOURCE, '') ?? '', /Pick or type/);
  assert.match(includeError(SOURCE, 'util.c') ?? '', /not a header/);
  assert.match(includeError(SOURCE, '/usr/x.h') ?? '', /not a header/);
  assert.equal(includeError(SOURCE, '../include/list.h'), null);
  assert.equal(includeError(SOURCE, 'sys/types.h'), null);
});

test('suggestions name headers whose calls are used but not included', () => {
  assert.deepEqual(suggestedHeaders(SOURCE), ['stdlib.h', 'string.h']);
  // Names inside strings and comments do not count.
  assert.deepEqual(suggestedHeaders('// call malloc here\nint main(void) { return puts == 0; }'), ['stdio.h']);
  assert.deepEqual(suggestedHeaders('const char *s = "strlen";'), []);
});

test('project headers are included relative to the including file', () => {
  assert.equal(relativeInclude('main.c', 'util.h'), 'util.h');
  assert.equal(relativeInclude('src/main.c', 'src/util.h'), 'util.h');
  assert.equal(relativeInclude('src/main.c', 'include/util.h'), '../include/util.h');
  assert.equal(relativeInclude('main.c', 'lib/list.h'), 'lib/list.h');
  assert.equal(relativeInclude('a/b/c.c', 'a/d.h'), '../d.h');
});

test('adding any standard header keeps every other line and makes it included once', () => {
  fc.assert(fc.property(fc.constantFrom(...STANDARD_HEADERS.map((h) => h.name)), fc.boolean(), (name, system) => {
    const made = addInclude(SOURCE, name, system);
    if (name === 'stdio.h') {
      assert.equal(made, null);
      return;
    }
    assert.ok(made);
    const lines = made.text.split('\n');
    assert.equal(lines[made.line - 1], system ? `#include <${name}>` : `#include "${name}"`);
    lines.splice(made.line - 1, 1);
    assert.equal(lines.join('\n'), SOURCE);
    assert.equal(includesOf(made.text).filter((item) => item.header === name).length, 1);
  }));
});

test('an include line can be removed; other lines are refused', () => {
  assert.equal(removeInclude(SOURCE, 3), SOURCE.replace('#include "util.h"\n', ''));
  assert.equal(removeInclude(SOURCE, 5), null);
  assert.equal(removeInclude(SOURCE, 99), null);
});

test('system headers rank like editor completion', () => {
  const paths = ['stdio.h', 'stdlib.h', 'sys/stat.h', 'sys/socket.h', 'netinet/in.h', 'string.h', 'strings.h', 'xlocale/_stdio.h'];
  assert.deepEqual(rankHeaders(paths, 'stdio', 5), ['stdio.h', 'xlocale/_stdio.h']);
  assert.deepEqual(rankHeaders(paths, 'sys/', 5), ['sys/stat.h', 'sys/socket.h']);
  assert.deepEqual(rankHeaders(paths, 'str', 5), ['string.h', 'strings.h']);
  assert.deepEqual(rankHeaders(paths, 'sock', 5), ['sys/socket.h']);
  assert.deepEqual(rankHeaders(paths, '<in.h>', 5), ['netinet/in.h']);
  assert.deepEqual(rankHeaders(paths, 'st', 2), ['stdio.h', 'stdlib.h']);
  assert.deepEqual(rankHeaders(paths, '  ', 5), []);
});
