// Function search for the call composer (hotbar 5): the project's functions as call targets,
// ranked by how well their name matches what was typed. Pure, no `three`.
import type { RoomSource } from './room-plan.ts';

export interface CallTarget {
  readonly room: string;
  readonly fn: string;
  // `int`, `char *`, `void`.
  readonly returnType: string;
  // Parameters as declared, e.g. `int a, char *s`; empty for `()` and `(void)`.
  readonly params: string;
  // Parameter names in order, used as the first draft of the arguments.
  readonly paramNames: readonly string[];
  // File the function is in, when known.
  readonly file?: string;
}

const MAX_RESULTS = 8;

// The return type and parameter list from the definition's first lines.
export function callTarget(source: RoomSource, file?: string): CallTarget {
  const text = source.lines.slice(0, 3).join(' ').replace(/\/\/[^\n]*|\/\*.*?\*\//g, ' ');
  const at = text.search(new RegExp(`\\b${source.fn}\\s*\\(`));
  const open = at < 0 ? -1 : text.indexOf('(', at);
  const close = open < 0 ? -1 : text.indexOf(')', open);
  const returnType = at < 0 ? '' : text.slice(0, at).replace(/\b(?:static|inline|extern)\b/g, '')
    .replace(/\s*\*\s*/g, ' *').replace(/\s+/g, ' ').trim();
  const raw = open < 0 || close < 0 ? '' : text.slice(open + 1, close).replace(/\s+/g, ' ').trim();
  const params = raw === 'void' ? '' : raw;
  const paramNames = params === '' ? [] : params.split(',')
    .map(part => /([A-Za-z_]\w*)\s*(?:\[[^\]]*\])?\s*$/.exec(part.trim())?.[1] ?? '')
    .filter(name => name !== '');
  return { room: source.room, fn: source.fn, returnType, params, paramNames, ...(file ? { file } : {}) };
}

// 0 exact, 1 prefix, 2 word start (after _), 3 contains, 4 in type, parameters or file.
function rank(target: CallTarget, query: string): number {
  const name = target.fn.toLowerCase();
  if (name === query) return 0;
  if (name.startsWith(query)) return 1;
  if (name.split('_').some(part => part.startsWith(query))) return 2;
  if (name.includes(query)) return 3;
  const rest = `${target.returnType} ${target.params} ${target.file ?? ''}`.toLowerCase();
  return rest.includes(query) ? 4 : -1;
}

// Matches for `query`, best first, then in project order. An empty query lists them all.
export function searchCallTargets(targets: readonly CallTarget[], query: string): CallTarget[] {
  const q = query.trim().toLowerCase();
  if (q === '') return targets.slice(0, MAX_RESULTS);
  return targets
    .map((target, index) => ({ target, index, score: rank(target, q) }))
    .filter(item => item.score >= 0)
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .slice(0, MAX_RESULTS)
    .map(item => item.target);
}

export function callSignature(target: CallTarget): string {
  const type = target.returnType || 'int';
  return `${type}${type.endsWith('*') ? '' : ' '}${target.fn}(${target.params})`;
}
