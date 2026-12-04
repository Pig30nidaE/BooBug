// Adds an `#include` line to a C source or header: the manor's "Include" form (hotbar 9)
// picks a standard or project header, and this module writes the line. Pure, no DOM (A1).

export interface StandardHeader {
  readonly name: string;
  // What it is for, shown in the form.
  readonly note: string;
  // Calls or names that need it; a file using one without the header gets a suggestion.
  readonly uses: readonly string[];
}

export const STANDARD_HEADERS: readonly StandardHeader[] = [
  { name: 'stdio.h', note: 'printf, scanf, puts, FILE', uses: ['printf', 'scanf', 'puts', 'putchar', 'getchar', 'fgets', 'fprintf', 'sprintf', 'snprintf', 'fopen', 'fclose', 'FILE'] },
  { name: 'stdlib.h', note: 'malloc, free, exit, atoi', uses: ['malloc', 'calloc', 'realloc', 'free', 'exit', 'atoi', 'abs', 'rand', 'srand', 'qsort'] },
  { name: 'string.h', note: 'strlen, strcpy, strcmp, memset', uses: ['strlen', 'strcpy', 'strncpy', 'strcmp', 'strncmp', 'strcat', 'strchr', 'strstr', 'memset', 'memcpy', 'memmove', 'memcmp'] },
  { name: 'stdbool.h', note: 'bool, true, false', uses: ['bool'] },
  { name: 'stddef.h', note: 'size_t, NULL', uses: ['size_t', 'NULL'] },
  { name: 'stdint.h', note: 'int32_t, uint8_t', uses: ['int8_t', 'int16_t', 'int32_t', 'int64_t', 'uint8_t', 'uint16_t', 'uint32_t', 'uint64_t'] },
  { name: 'ctype.h', note: 'isdigit, isalpha, toupper', uses: ['isdigit', 'isalpha', 'isspace', 'isupper', 'islower', 'toupper', 'tolower'] },
  { name: 'limits.h', note: 'INT_MAX, INT_MIN', uses: ['INT_MAX', 'INT_MIN', 'CHAR_MAX', 'LONG_MAX'] },
  { name: 'math.h', note: 'sqrt, pow, fabs', uses: ['sqrt', 'pow', 'fabs', 'floor', 'ceil'] },
  { name: 'assert.h', note: 'assert', uses: ['assert'] },
  { name: 'time.h', note: 'time, clock', uses: ['time', 'clock'] },
  { name: 'errno.h', note: 'errno', uses: ['errno'] },
  { name: 'unistd.h', note: 'sleep, read, write (POSIX)', uses: ['sleep', 'usleep'] },
];

// A writable project C or header file the form can add an include to.
export interface IncludeTarget {
  readonly id: string;
  // Project-relative path.
  readonly label: string;
  readonly text: string;
}

export interface IncludeLine {
  // As written between the brackets or quotes.
  readonly header: string;
  readonly system: boolean;
  // 1-based.
  readonly line: number;
}

const INCLUDE = /^\s*#\s*include\s*([<"])([^>"]+)[>"]/;

export function includesOf(text: string): IncludeLine[] {
  const out: IncludeLine[] = [];
  text.split('\n').forEach((line, i) => {
    const m = INCLUDE.exec(line);
    if (m !== null) out.push({ header: m[2].trim(), system: m[1] === '<', line: i + 1 });
  });
  return out;
}

export function includeLine(header: string, system: boolean): string {
  return system ? `#include <${header}>` : `#include "${header}"`;
}

// Whether `text` already includes `header` (in either spelling).
export function hasInclude(text: string, header: string): boolean {
  const name = header.trim();
  return includesOf(text).some((item) => item.header === name);
}

// Why `header` cannot be added, or null. Names are a relative path ending in `.h`.
export function includeError(text: string, header: string): string | null {
  const name = header.trim();
  if (name === '') return 'Pick or type a header.';
  if (!/^[\w.-]+(?:\/[\w.-]+)*\.h$/.test(name)) return `"${name}" is not a header name like "util.h".`;
  if (hasInclude(text, name)) return `${name} is already included.`;
  return null;
}

// Standard headers whose names `text` uses without including them, in list order.
export function suggestedHeaders(text: string): string[] {
  const code = text.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*|"(?:\\.|[^"\\\n])*"/g, ' ');
  return STANDARD_HEADERS
    .filter((item) => !hasInclude(text, item.name))
    .filter((item) => item.uses.some((use) => new RegExp(`\\b${use}\\b`).test(code)))
    .map((item) => item.name);
}

// How a file at `from` includes the project header at `to` (both project-relative paths):
// the path relative to the including file's folder.
export function relativeInclude(from: string, to: string): string {
  const fromDir = from.split('/').slice(0, -1);
  const target = to.split('/');
  let same = 0;
  while (same < fromDir.length && same < target.length - 1 && fromDir[same] === target[same]) same += 1;
  return [...fromDir.slice(same).map(() => '..'), ...target.slice(same)].join('/');
}

// 0-based index of the first line after a leading comment block and, in a header, its
// `#pragma once` or `#ifndef X` / `#define X` guard.
function topOfFile(lines: readonly string[]): number {
  let at = 0;
  let inBlock = false;
  while (at < lines.length) {
    const text = lines[at].trim();
    if (inBlock) {
      if (text.includes('*/')) inBlock = false;
      at += 1;
      continue;
    }
    if (text.startsWith('//')) { at += 1; continue; }
    if (text.startsWith('/*')) {
      inBlock = !text.includes('*/');
      at += 1;
      continue;
    }
    break;
  }
  const afterComments = at;
  while (at < lines.length && lines[at].trim() === '') at += 1;
  if (at === lines.length) return afterComments;
  if (/^\s*#\s*pragma\s+once\b/.test(lines[at] ?? '')) return at + 1;
  if (/^\s*#\s*ifndef\s+\w+/.test(lines[at] ?? '') && /^\s*#\s*define\s+\w+/.test(lines[at + 1] ?? '')) {
    return at + 2;
  }
  return at;
}

export interface AddedInclude {
  readonly text: string;
  // 1-based line of the new `#include`.
  readonly line: number;
}

// Adds the include after the file's last `#include` (system headers after the last system
// include when there is one), or at the top. Null when it is already there.
export function addInclude(text: string, header: string, system: boolean): AddedInclude | null {
  const name = header.trim();
  if (hasInclude(text, name)) return null;
  const lines = text.split('\n');
  const existing = includesOf(text);
  const line = includeLine(name, system);
  if (existing.length > 0) {
    const sameKind = existing.filter((item) => item.system === system);
    const after = (sameKind.at(-1) ?? existing.at(-1) as IncludeLine).line;
    // A quoted include goes after the system ones when it is the first of its kind.
    const index = sameKind.length === 0 && system ? existing[0].line - 1 : after;
    const next = [...lines.slice(0, index), line, ...lines.slice(index)];
    return { text: next.join('\n'), line: index + 1 };
  }
  const index = topOfFile(lines);
  const before = index > 0 && lines[index - 1].trim() !== '' ? [''] : [];
  const gap = (lines[index] ?? '').trim() !== '' ? [''] : [];
  const next = [...lines.slice(0, index), ...before, line, ...gap, ...lines.slice(index)];
  return { text: next.join('\n'), line: index + before.length + 1 };
}

// Removes the `#include` on `line` (1-based). Null when that line is not an include.
export function removeInclude(text: string, line: number): string | null {
  const lines = text.split('\n');
  if (line < 1 || line > lines.length || !INCLUDE.test(lines[line - 1])) return null;
  lines.splice(line - 1, 1);
  return lines.join('\n');
}

// Header paths (`stdio.h`, `sys/socket.h`) best matching `query`, at most `limit`: the same
// name first, then a path or file name that starts with it, then one that contains it;
// shorter paths first within each group. Like an editor's `#include <` completion.
export function rankHeaders(paths: readonly string[], query: string, limit: number): string[] {
  const q = query.trim().toLowerCase().replace(/^[<"]|[>"]$/g, '');
  if (q === '') return [];
  const scored: { path: string; score: number }[] = [];
  for (const path of paths) {
    const p = path.toLowerCase();
    const base = p.slice(p.lastIndexOf('/') + 1);
    const score = p === q || base === q || base === `${q}.h` ? 0
      : p.startsWith(q) ? 1
        : base.startsWith(q) ? 2
          : p.includes(q) ? 3 : -1;
    if (score >= 0) scored.push({ path, score });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.path.length - b.path.length || (a.path < b.path ? -1 : 1))
    .slice(0, limit)
    .map((item) => item.path);
}
