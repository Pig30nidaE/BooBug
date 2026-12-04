// Header search for the manor's "Add include" form: every `.h` clang finds through its
// `#include <...>` search path (compiler, SDK and system headers), like an editor's include
// completion. Frameworks and the C++ library (`c++/`) are skipped, since projects are C. The list is read once per dev server.
import { execFile } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { rankHeaders } from '../../src/state/include-add.ts';

const exec = promisify(execFile);
// Folder levels below each include dir (`sys/`, `netinet/`, `arm/`…).
const MAX_DEPTH = 3;
const MAX_HEADERS = 30_000;
export const MAX_RESULTS = 40;

// Include dirs from `clang -E -v`: the lines between "#include <...> search starts here:" and
// "End of search list.", without framework directories.
export function parseIncludeDirs(verbose: string): string[] {
  const lines = verbose.split('\n');
  const start = lines.findIndex((line) => line.startsWith('#include <...> search starts here:'));
  if (start < 0) return [];
  const dirs: string[] = [];
  for (const line of lines.slice(start + 1)) {
    if (line.startsWith('End of search list.')) break;
    const dir = line.trim();
    if (dir !== '' && !dir.endsWith('(framework directory)')) dirs.push(dir);
  }
  return dirs;
}

async function collect(root: string, dir: string, depth: number, out: Set<string>): Promise<void> {
  if (out.size >= MAX_HEADERS) return;
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    if (out.size >= MAX_HEADERS) return;
    const full = path.join(dir, entry.name);
    if (entry.name.endsWith('.h') && (entry.isFile() || entry.isSymbolicLink())) {
      out.add(path.relative(root, full).split(path.sep).join('/'));
    } else if (entry.isDirectory() || entry.isSymbolicLink()) {
      if (depth < MAX_DEPTH && !entry.name.startsWith('.') && !entry.name.endsWith('.framework') &&
        !(depth === 0 && entry.name === 'c++')) {
        await collect(root, full, depth + 1, out);
      }
    }
  }
}

let cached: Promise<string[]> | null = null;

export function systemHeaders(): Promise<string[]> {
  cached ??= (async () => {
    try {
      const { stderr } = await exec('clang', ['-E', '-x', 'c', '-v', '/dev/null'], { timeout: 10_000 });
      const found = new Set<string>();
      for (const dir of parseIncludeDirs(stderr)) await collect(dir, dir, 0, found);
      return [...found];
    } catch {
      // No clang: the form falls back to its built-in standard header list.
      return [];
    }
  })();
  return cached;
}

export async function searchHeaders(query: string): Promise<string[]> {
  return rankHeaders(await systemHeaders(), query.slice(0, 100), MAX_RESULTS);
}
