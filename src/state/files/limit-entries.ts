// Which scanned folder entries the explorer lists: C sources/headers plus readable project text
// files (README, Makefile, docs, configs) whose path stays inside the folder, up to 500 files / 5 MB.

export const MAX_FOLDER_FILES = 500;
export const MAX_FOLDER_BYTES = 5_000_000;

const TEXT_EXTENSIONS = new Set([
  'md', 'markdown', 'txt', 'json', 'yml', 'yaml', 'toml', 'ini', 'cfg', 'conf',
  'mk', 'cmake', 'sh', 'bash', 'zsh', 'py', 'js', 'ts', 'css', 'html', 'xml', 'csv', 'log',
  'in', 'out',
]);

const KNOWN_TEXT_NAMES = new Set([
  'readme', 'license', 'copying', 'changelog', 'authors', 'makefile', 'gnumakefile',
  'cmakelists.txt', 'dockerfile',
]);

export interface SizedEntry {
  // Path inside the folder, '/'-separated ("src/main.c").
  readonly path: string;
  readonly size: number;
}

export interface Limited<T> {
  readonly kept: readonly T[];
  // "Showing the first N files; the rest were skipped." when something was cut, else null.
  readonly notice: string | null;
}

// A relative path that cannot leave the folder: no absolute path, no "..", ".", empty
// segment or backslash.
export function isPathContained(path: string): boolean {
  if (path.length === 0 || path.startsWith('/') || path.includes('\\')) return false;
  if (/^[a-zA-Z]:/.test(path)) return false;
  return path.split('/').every((seg) => seg !== '' && seg !== '.' && seg !== '..');
}

export function fileKindOf(path: string): 'c' | 'h' | 'text' {
  if (/\.c$/i.test(path)) return 'c';
  if (/\.h$/i.test(path)) return 'h';
  return 'text';
}

export function isSourcePath(path: string): boolean {
  if (/\.[ch]$/i.test(path)) return true;
  const base = path.slice(path.lastIndexOf('/') + 1).toLowerCase();
  if (KNOWN_TEXT_NAMES.has(base)) return true;
  const dot = base.lastIndexOf('.');
  if (dot <= 0) return false;
  return TEXT_EXTENSIONS.has(base.slice(dot + 1));
}

export function skippedNotice(kept: number): string {
  return `Showing the first ${kept} files; the rest were skipped.`;
}

// Keeps contained .c/.h entries in path order until a limit is hit.
export function limitEntries<T extends SizedEntry>(
  entries: readonly T[],
  limits: { maxFiles: number; maxBytes: number } = {
    maxFiles: MAX_FOLDER_FILES,
    maxBytes: MAX_FOLDER_BYTES,
  },
): Limited<T> {
  const sources = entries
    .filter((e) => isSourcePath(e.path) && isPathContained(e.path))
    .sort((a, b) => (a.path < b.path ? -1 : a.path > b.path ? 1 : 0));
  const kept: T[] = [];
  let bytes = 0;
  for (const entry of sources) {
    if (kept.length >= limits.maxFiles || bytes + entry.size > limits.maxBytes) {
      return { kept, notice: skippedNotice(kept.length) };
    }
    kept.push(entry);
    bytes += entry.size;
  }
  return { kept, notice: null };
}
