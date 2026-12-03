// Real C files have block comments and #include lines that the interpreter does not read.
// Before parsing, both become blank: /* … */ turns into spaces (newlines kept) and #include /
// #pragma lines into spaces, so line numbers and offsets stay the same. The text the user sees and
// saves is not changed. Other directives (#define, #if) stay and fail to parse.
// [ \t] and not \s: with the m flag, \s* would also eat the newlines of blank lines above and
// shift every later line number.
const SKIPPED = /^[ \t]*#[ \t]*(include|pragma)\b.*$/gm;

// Replaces /* … */ comments with spaces, keeping newlines. Quotes and // comments are
// respected, so "/*" inside a string or after // does not start a comment. An unclosed
// comment runs to the end of the text, as in C.
export function blankBlockComments(source: string): string {
  let out = '';
  let i = 0;
  let quote: string | null = null;
  while (i < source.length) {
    const ch = source[i];
    if (quote !== null) {
      out += ch;
      if (ch === '\\' && i + 1 < source.length) {
        out += source[i + 1];
        i += 2;
        continue;
      }
      if (ch === quote || ch === '\n') quote = null;
      i += 1;
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') {
      const end = source.indexOf('\n', i);
      const stop = end < 0 ? source.length : end;
      out += source.slice(i, stop);
      i = stop;
      continue;
    }
    if (ch === '/' && source[i + 1] === '*') {
      const close = source.indexOf('*/', i + 2);
      const stop = close < 0 ? source.length : close + 2;
      out += source.slice(i, stop).replace(/[^\n]/g, ' ');
      i = stop;
      continue;
    }
    if (ch === '"' || ch === "'") quote = ch;
    out += ch;
    i += 1;
  }
  return out;
}

export function skipDirectives(source: string): string {
  return blankBlockComments(source).replace(SKIPPED, text => ' '.repeat(text.length));
}
