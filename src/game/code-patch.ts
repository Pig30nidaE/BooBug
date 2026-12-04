// Pure line/block C source patching helpers for 2.5D manor editing:
// attack-to-delete, hotbar-to-insert, and inline single-line replace.

export type SnippetId = 'var' | 'set' | 'if' | 'while' | 'call' | 'return' | 'block';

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
  { id: 'block', key: '7', label: 'Block', icon: '{ }', lines: ['{', '}'] },
];

export interface WrapSpec {
  readonly count: number;
  readonly header: string;
  readonly tail: readonly string[];
}

// One body of a new block: `if (c) {`, `} else if (d) {`, `} else {` or `{`. The body wraps
// the next `count` statements after the previous body.
export interface WrapSegment {
  readonly header: string;
  readonly count: number;
}

export interface BlockSpec {
  readonly segments: readonly WrapSegment[];
  readonly closing: string;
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
      readonly block?: BlockSpec;
    }
  | { readonly kind: 'replace'; readonly room: string; readonly line: number; readonly code: string }
  // Removes only the if / while / for / do / `{ }` at `line` and keeps its body.
  | { readonly kind: 'unwrap'; readonly room: string; readonly line: number };

export function stripStringsAndComments(line: string): string {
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

// The lines deleteStatementAt removes for `line` (1-based, inclusive). On a `} else …` line the
// leading `}` stays (keepsClose), so the block before it is still closed.
export function deletionRange(
  lines: readonly string[],
  line: number,
): { startLine: number; endLine: number; keepsClose: boolean } | null {
  if (line < 1 || line > lines.length) return null;
  return {
    startLine: line,
    endLine: findBlockEndLine(lines, line),
    keepsClose: /^\s*\}\s*else\b/.test(lines[line - 1]),
  };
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

// Where code put "after" `afterLine` goes: the 0-based index of the first new line and the
// indent to use. After the end of the statement (a whole block for if / while / for / do),
// unless `afterLine` opens the function body itself.
export function insertionPoint(
  lines: readonly string[],
  afterLine: number,
): { index: number; indent: string } {
  const clamped = Math.max(1, Math.min(lines.length, afterLine));
  const refLine = lines[clamped - 1] ?? '';
  const baseIndent = refLine.match(/^\s*/)?.[0] ?? '';
  const opensBlock = opensBodyAt(refLine);
  return {
    index: opensBlock ? clamped : findBlockEndLine(lines, clamped),
    indent: opensBlock ? baseIndent + '  ' : baseIndent || '  ',
  };
}

export function insertSnippetAfter(
  source: string,
  afterLine: number,
  snippetLines: readonly string[],
): { text: string; insertedLine: number } {
  const lines = source.split('\n');
  const { index: insertIdx, indent } = insertionPoint(lines, afterLine);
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

// A statement that a new block can wrap: one line, or a whole block statement (with its else
// chain). Lines are 1-based and inclusive.
export interface StatementUnit {
  readonly startLine: number;
  readonly endLine: number;
}

// The statements after the insertion point of `afterLine`, up to the closing brace of the
// enclosing block or function. Blank and comment-only lines are not statements.
export function statementUnits(lines: readonly string[], afterLine: number): StatementUnit[] {
  const units: StatementUnit[] = [];
  let cursor = insertionPoint(lines, afterLine).index;
  while (cursor < lines.length) {
    const clean = stripStringsAndComments(lines[cursor]).trim();
    if (clean === '') {
      cursor += 1;
      continue;
    }
    if (clean.startsWith('}')) break;
    const end = Math.max(cursor + 1, findBlockEndLine(lines, cursor + 1));
    units.push({ startLine: cursor + 1, endLine: end });
    cursor = end;
  }
  return units;
}

export interface PreviewRow {
  // Text of the row with its final indentation.
  readonly text: string;
  // 1-based line of the result text.
  readonly line: number;
  readonly kind: 'context' | 'header' | 'body' | 'closing';
  // Body or header of this segment (index into BlockSpec.segments).
  readonly segment?: number;
}

// The lines of `source` after wrapping the statements following `afterLine` in a block with
// one body per segment. A body with count 0 is empty: its header is followed directly by the
// next header or the closing line, so no whitespace-only line is left.
export function blockRows(lines: readonly string[], afterLine: number, block: BlockSpec): {
  rows: PreviewRow[];
  insertedLine: number;
} {
  const { index: start, indent } = insertionPoint(lines, afterLine);
  const units = statementUnits(lines, afterLine);
  const rows: PreviewRow[] = [];
  const push = (text: string, kind: PreviewRow['kind'], segment?: number) => {
    rows.push({ text, line: rows.length + 1, kind, ...(segment === undefined ? {} : { segment }) });
  };
  for (let i = 0; i < start; i += 1) push(lines[i], 'context');
  let cursor = start;
  let used = 0;
  block.segments.forEach((segment, index) => {
    push(indent + segment.header, 'header', index);
    const count = Math.max(0, Math.min(segment.count, units.length - used));
    if (count === 0) return;
    const end = units[used + count - 1].endLine;
    for (let i = cursor; i < end; i += 1) {
      push(lines[i].trim() === '' ? '' : '  ' + lines[i], 'body', index);
    }
    cursor = end;
    used += count;
  });
  push(indent + block.closing, 'closing');
  for (let i = cursor; i < lines.length; i += 1) push(lines[i], 'context');
  return { rows, insertedLine: start + 1 };
}

export function wrapSegmentsAfter(
  source: string,
  afterLine: number,
  block: BlockSpec,
): { text: string; insertedLine: number } {
  const { rows, insertedLine } = blockRows(source.split('\n'), afterLine, block);
  return { text: rows.map(row => row.text).join('\n'), insertedLine };
}

const UNWRAP_HEADER = /^\s*(?:(if|while|for|do)\b|(\{)\s*$)/;

export interface UnwrapPlan {
  // 'block' is a bare `{ }`.
  readonly kind: 'if' | 'while' | 'for' | 'do' | 'block';
  readonly startLine: number;
  readonly endLine: number;
  // The lines that go away: headers, `} else {`, closing braces (1-based).
  readonly removed: readonly number[];
  // Body statements that stay, one level less indented.
  readonly kept: number;
}

// Index of the `)` matching the `(` at `open`, or -1.
function closeParen(text: string, open: number): number {
  let depth = 0;
  for (let i = open; i < text.length; i += 1) {
    if (text[i] === '(') depth += 1;
    else if (text[i] === ')') {
      depth -= 1;
      if (depth === 0) return i;
    }
  }
  return -1;
}

// A statement written on a header line after its condition: `if (c) x = 1;`, `else y = 2;`.
function inlineBody(text: string): string {
  const m = /^\s*\}?\s*(?:else\s+)?(if|while|for)?\s*/.exec(text);
  let rest = text.slice(m?.[0].length ?? 0);
  if (/^\s*\}?\s*else\b/.test(text) && m?.[1] === undefined) rest = text.replace(/^\s*\}?\s*else\b/, '');
  else if (m?.[1] !== undefined) {
    const end = rest.startsWith('(') ? closeParen(rest, 0) : -1;
    if (end < 0) return '';
    rest = rest.slice(end + 1);
  } else if (/^\s*do\b/.test(text)) rest = text.replace(/^\s*do\b/, '');
  else return '';
  const body = rest.trim();
  // `} while (c);` ends a do loop: its `;` is not a statement to keep.
  return body === '{' || body === '' || body === ';' ? '' : body;
}

// What removing only the if / while / for / do / `{ }` at `line` does: its own lines go and the
// statements of every body stay in order. Null for other statements (and `switch`).
export function unwrapPlan(lines: readonly string[], line: number): UnwrapPlan | null {
  if (line < 1 || line > lines.length) return null;
  const head = UNWRAP_HEADER.exec(stripStringsAndComments(lines[line - 1]));
  if (head === null) return null;
  const kind = (head[1] ?? 'block') as UnwrapPlan['kind'];
  const endLine = findBlockEndLine(lines, line);
  const removed: number[] = [];
  let kept = 0;
  let depth = 0;
  for (let n = line; n <= endLine; n += 1) {
    const clean = stripStringsAndComments(lines[n - 1]);
    const before = depth;
    let low = depth;
    for (const ch of clean) {
      if (ch === '{') depth += 1;
      else if (ch === '}') low = Math.min(low, (depth -= 1));
    }
    // A body line stays inside the statement's braces the whole line long. Without braces only
    // the header and `else` lines are the statement's own.
    const own = before < 1 || low < 1;
    const unbracedBody = before === 0 && depth === 0 && n !== line && !/^\s*else\b/.test(clean);
    if (own && !unbracedBody) {
      removed.push(n);
      if (inlineBody(lines[n - 1]) !== '') kept += 1;
    } else if (clean.trim() !== '') {
      kept += 1;
    }
  }
  return { kind, startLine: line, endLine, removed, kept };
}

function dedent(text: string, by: string): string {
  if (text.startsWith(by + '  ')) return by + text.slice(by.length + 2);
  if (text.startsWith(by + '\t')) return by + text.slice(by.length + 1);
  return text;
}

// Removes only the if / while / for / do / `{ }` at `line` and keeps its bodies' statements.
export function unwrapBlockAt(source: string, line: number): string {
  const lines = source.split('\n');
  const plan = unwrapPlan(lines, line);
  if (plan === null) return source;
  const indent = lines[line - 1].match(/^\s*/)?.[0] ?? '';
  const removed = new Set(plan.removed);
  const out: string[] = [];
  for (let n = plan.startLine; n <= plan.endLine; n += 1) {
    if (!removed.has(n)) {
      out.push(dedent(lines[n - 1], indent));
      continue;
    }
    const body = inlineBody(lines[n - 1]);
    if (body !== '') out.push(indent + body);
  }
  return [...lines.slice(0, plan.startLine - 1), ...out, ...lines.slice(plan.endLine)].join('\n');
}

// The value of a plain `return …;` line: `x + 1` for `return x + 1;`, '' for `return;`. Null
// when the line is not a single return statement.
const RETURN_LINE = /^\s*return\b\s*(.*?)\s*;\s*(\/\/.*)?$/;
export function returnValueOf(code: string): string | null {
  const match = RETURN_LINE.exec(code);
  return match === null ? null : match[1];
}

// The same return line with `value` (`return;` when empty), keeping a trailing `//` comment.
export function withReturnValue(code: string, value: string): string {
  const comment = RETURN_LINE.exec(code)?.[2];
  const v = value.trim().replace(/;+\s*$/, '');
  const statement = v === '' ? 'return;' : `return ${v};`;
  return comment ? `${statement} ${comment}` : statement;
}
