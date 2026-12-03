// Problems shown in the editor: the parser's error plus a scan for every unsupported feature.
// The parser stops at its first error; the scan shows all unsupported code at once.
import { parseProgram } from '../interp/parser.ts';
import { blankBlockComments, skipDirectives } from './directives.ts';
import { UNSUPPORTED_FEATURES } from './supported-features.ts';
import type { Diagnostic } from './types.ts';

// Blanks `//` comments and the inside of string and char literals (keeping the quotes), so a
// pattern never matches there. Lengths stay the same, so columns still match the real line.
export function maskLine(line: string): string {
  let out = '';
  let quote: string | null = null;
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (quote !== null) {
      if (ch === '\\' && i + 1 < line.length) {
        out += '  ';
        i += 1;
      } else if (ch === quote) {
        out += ch;
        quote = null;
      } else out += ' ';
      continue;
    }
    if (ch === '/' && line[i + 1] === '/') return out + ' '.repeat(line.length - i);
    if (ch === '"' || ch === "'") quote = ch;
    out += ch;
  }
  return out;
}

function scanUnsupported(lines: readonly string[]): Diagnostic[] {
  const found: Diagnostic[] = [];
  lines.forEach((raw, index) => {
    const masked = maskLine(raw);
    const taken: [number, number][] = [];
    for (const feature of UNSUPPORTED_FEATURES) {
      for (const match of masked.matchAll(feature.pattern)) {
        const start = match.index + (match[0].length - match[0].trimStart().length);
        const end = match.index + match[0].length;
        // One warning per spot: "--" is not also "-=" and so on.
        if (taken.some(([a, b]) => start < b && end > a)) continue;
        taken.push([start, end]);
        found.push({
          line: index + 1,
          from: start,
          to: end,
          severity: 'warning',
          message: feature.label,
          source: 'unsupported',
        });
      }
    }
  });
  return found.sort((a, b) => a.line - b.line || a.from - b.from);
}

// The span of a parse error: the quoted token of the message on that line, else the line text.
function errorSpan(line: string, message: string): [number, number] {
  const quoted = /"([^"]+)"/.exec(message)?.[1];
  const masked = maskLine(line);
  if (quoted !== undefined) {
    const at = masked.indexOf(quoted);
    if (at >= 0) return [at, at + quoted.length];
  }
  const start = line.length - line.trimStart().length;
  const end = masked.trimEnd().length;
  return end > start ? [start, end] : [0, line.length];
}

// Whether the built-in interpreter can read this C text. When it cannot and the clang + lldb-dap
// bridge is there, the file runs on the bridge and clang (not this parser) reports problems.
export function interpreterAccepts(text: string): boolean {
  try {
    return parseProgram(skipDirectives(text)).ok;
  } catch {
    return false;
  }
}

// All problems of a text, sorted by position. A parse error on a line that already has an
// unsupported-feature warning turns that warning red (it is what stops the run) instead of
// adding a second message.
export function computeDiagnostics(text: string): Diagnostic[] {
  const lines = text.split('\n');
  // Block comments are blanked first, so nothing inside them is reported.
  const warnings = scanUnsupported(blankBlockComments(text).split('\n'));
  let parsed: ReturnType<typeof parseProgram>;
  try {
    parsed = parseProgram(skipDirectives(text));
  } catch {
    return warnings;
  }
  if (parsed.ok) return warnings;
  const { line, message } = parsed.error;
  const onLine = warnings.filter((w) => w.line === line && w.source === 'unsupported');
  if (onLine.length > 0) {
    const first = onLine[0];
    return warnings.map((w) => (w === first ? { ...w, severity: 'error' } : w));
  }
  const [from, to] = errorSpan(blankBlockComments(text).split('\n')[line - 1] ?? lines[line - 1] ?? '', message);
  const error: Diagnostic = { line, from, to, severity: 'error', message, source: 'parse' };
  return [...warnings, error].sort((a, b) => a.line - b.line || a.from - b.from);
}
