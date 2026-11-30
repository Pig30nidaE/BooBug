// Pure line/block C source patching helpers for 2.5D manor editing:
// attack-to-delete, hotbar-to-insert, and inline single-line replace.

export type SnippetId = 'var' | 'set' | 'if' | 'while' | 'call' | 'return';

export interface CodeSnippetSpec {
  readonly id: SnippetId;
  readonly key: string;
  readonly label: string;
  readonly icon: string;
  readonly lines: readonly string[];
}

export const CODE_SNIPPETS: readonly CodeSnippetSpec[] = [
  { id: 'var', key: '1', label: 'Chest', icon: 'int', lines: ['int v = 0;'] },
  { id: 'set', key: '2', label: 'Set', icon: '=', lines: ['v = v + 1;'] },
  { id: 'if', key: '3', label: 'Fork', icon: 'if', lines: ['if (v > 0) {', '  v = v - 1;', '} else {', '  v = 0;', '}'] },
  { id: 'while', key: '4', label: 'Loop', icon: 'while', lines: ['while (v < 3) {', '  v = v + 1;', '}'] },
  { id: 'call', key: '5', label: 'Portal', icon: 'fn()', lines: ['helper();'] },
  { id: 'return', key: '6', label: 'Return', icon: 'ret', lines: ['return 0;'] },
];

export interface WrapSpec {
  readonly count: number;
  readonly header: string;
  readonly tail: readonly string[];
}

export type CodeMutation =
  | { readonly kind: 'delete'; readonly room: string; readonly line: number }
  | {
      readonly kind: 'insert';
      readonly room: string;
      readonly afterLine: number;
      readonly snippetId?: SnippetId;
      readonly lines?: readonly string[];
      readonly wrap?: WrapSpec;
    }
  | { readonly kind: 'replace'; readonly room: string; readonly line: number; readonly code: string };

function stripStringsAndComments(line: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote !== null) {
      if (ch === '\\') { i += 1; continue; }
      if (ch === quote) quote = null;
      continue;
    }
    if (ch === '/' && line[i + 1] === '/') break;
    if (ch === '"' || ch === "'") { quote = ch; continue; }
    out += ch;
  }
  return out;
}

// Inclusive 1-based end line of the statement or braced block starting at `startLine`.
export function findBlockEndLine(lines: readonly string[], startLine: number): number {
  const idx = startLine - 1;
  if (idx < 0 || idx >= lines.length) return startLine;
  let depth = 0;
  let paren = 0;
  let sawBrace = false;
  // A `;` only ends a statement outside parentheses, so `for (i = 0; i < n; i++)` does not.
  let sawSemicolon = false;

  for (let i = idx; i < lines.length; i += 1) {
    const rawClean = stripStringsAndComments(lines[i]);
    const clean = i === idx ? rawClean.replace(/^\s*\}(?=\s*else\b)/, '') : rawClean;
    sawSemicolon = false;
    for (let j = 0; j < clean.length; j += 1) {
      if (clean[j] === '(') paren += 1;
      else if (clean[j] === ')') paren = Math.max(0, paren - 1);
      else if (clean[j] === ';' && paren === 0) sawSemicolon = true;
      else if (clean[j] === '{') {
        depth += 1;
        sawBrace = true;
      } else if (clean[j] === '}') {
        depth -= 1;
      }
    }
    if (sawBrace && depth <= 0) {
      // Check if an `else` or `else if` continues right after the closing brace.
      const rest = clean.slice(clean.lastIndexOf('}') + 1).trim();
      const nextClean = i + 1 < lines.length ? stripStringsAndComments(lines[i + 1]).trim() : '';
      if (/^else\b/.test(rest) || /^else\b/.test(nextClean)) {
        sawBrace = false;
        continue;
      }
      return i + 1;
    }
    if (!sawBrace && sawSemicolon) {
      return i + 1;
    }
  }
  return startLine;
}

export function deleteStatementAt(source: string, line: number): string {
  const lines = source.split('\n');
  if (line < 1 || line > lines.length) return source;
  const first = lines[line - 1];
  const leadingClose = /^(\s*\})\s*else\b/.exec(first);
  const endLine = findBlockEndLine(lines, line);
  const replacement = leadingClose ? [leadingClose[1]] : [];
  const next = [...lines.slice(0, line - 1), ...replacement, ...lines.slice(endLine)];
  return next.join('\n');
}

// Code put "after" a line goes inside only when the line opens a function body (or a bare
// block). Aiming at an if / else / while / for / do / switch header puts the code after the
// whole statement, so code can be added after a loop; to add inside, aim at a body statement.
const BLOCK_HEADER = /^\s*(?:\}\s*)?(?:if|else|while|for|do|switch)\b/;
function opensBodyAt(line: string): boolean {
  const clean = stripStringsAndComments(line);
  return /\{\s*$/.test(clean) && !BLOCK_HEADER.test(clean);
}

export function insertSnippetAfter(
  source: string,
  afterLine: number,
  snippetLines: readonly string[],
): { text: string; insertedLine: number } {
  const lines = source.split('\n');
  const clamped = Math.max(1, Math.min(lines.length, afterLine));
  const refLine = lines[clamped - 1] ?? '';
  const baseIndent = refLine.match(/^\s*/)?.[0] ?? '';
  const opensBlock = opensBodyAt(refLine);
  const indent = opensBlock ? baseIndent + '  ' : (baseIndent || '  ');
  // Insert after the end of the statement (a whole block for if / while / for / do), unless
  // `afterLine` opens the function body itself.
  const insertIdx = opensBlock ? clamped : findBlockEndLine(lines, clamped);
  const formatted = snippetLines.map(l => indent + l);
  const next = [...lines.slice(0, insertIdx), ...formatted, ...lines.slice(insertIdx)];
  return { text: next.join('\n'), insertedLine: insertIdx + 1 };
}

export function wrapStatementsAfter(
  source: string,
  afterLine: number,
  wrapCount: number,
  header: string,
  tail: readonly string[],
): { text: string; insertedLine: number } {
  const lines = source.split('\n');
  const clamped = Math.max(1, Math.min(lines.length, afterLine));
  const refLine = lines[clamped - 1] ?? '';
  const baseIndent = refLine.match(/^\s*/)?.[0] ?? '';
  const opensBlock = opensBodyAt(refLine);
  const indent = opensBlock ? baseIndent + '  ' : (baseIndent || '  ');
  const startIdx = opensBlock ? clamped : findBlockEndLine(lines, clamped);

  let cursor = startIdx;
  let wrapped = 0;
  while (cursor < lines.length && wrapped < wrapCount) {
    const clean = stripStringsAndComments(lines[cursor]).trim();
    if (clean === '') {
      cursor += 1;
      continue;
    }
    // Never swallow a closing brace of the enclosing block/function.
    if (clean.startsWith('}')) break;
    const stmtEnd = findBlockEndLine(lines, cursor + 1);
    cursor = Math.max(cursor + 1, stmtEnd);
    wrapped += 1;
  }

  const bodyLines = lines.slice(startIdx, cursor).map(l => (l.trim() === '' ? '' : '  ' + l));
  const formatted = [
    indent + header,
    ...(bodyLines.length > 0 ? bodyLines : [indent + '  ']),
    ...tail.map(l => indent + l),
  ];
  const next = [...lines.slice(0, startIdx), ...formatted, ...lines.slice(cursor)];
  return { text: next.join('\n'), insertedLine: startIdx + 1 };
}

export function replaceLineAt(source: string, line: number, newCode: string): string {
  const lines = source.split('\n');
  if (line < 1 || line > lines.length) return source;
  const indent = lines[line - 1].match(/^\s*/)?.[0] ?? '';
  const trimmed = newCode.trim();
  if (!trimmed) return deleteStatementAt(source, line);
  lines[line - 1] = indent + trimmed;
  return lines.join('\n');
}
