// Reads the control-flow shape of one C function body: statements, if/else forks and loops,
// nested as written. A small token-based recursive-descent reader, so one-line ifs, else-if
// chains, braces on the next line, for, do-while and switch all land in the right place.
// Never throws: malformed input yields whatever statements could be read.

export type FlowNode =
  | { readonly kind: 'stmt'; readonly line: number; readonly code: string }
  | {
      readonly kind: 'if';
      readonly line: number;
      readonly code: string;
      readonly label: string;
      readonly then: readonly FlowNode[];
      readonly else: readonly FlowNode[];
    }
  | {
      readonly kind: 'loop';
      readonly line: number;
      readonly code: string;
      readonly label: string;
      readonly body: readonly FlowNode[];
    };

interface Token {
  readonly text: string;
  readonly line: number;
  readonly start: number;
  readonly end: number;
}

const LABEL_MAX = 24;
const IDENT = /[A-Za-z0-9_.]/;

// Splits source into tokens, skipping comments, preprocessor lines and whitespace.
// String and character literals become one token each.
export function tokenize(text: string, firstLine = 1): Token[] {
  const tokens: Token[] = [];
  let line = firstLine;
  let atLineStart = true;
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '\n') {
      line += 1;
      atLineStart = true;
      i += 1;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i += 1;
      continue;
    }
    if (atLineStart && ch === '#') {
      // Preprocessor line, with backslash continuations.
      while (i < text.length && text[i] !== '\n') {
        if (text[i] === '\\' && text[i + 1] === '\n') {
          line += 1;
          i += 2;
          continue;
        }
        i += 1;
      }
      continue;
    }
    atLineStart = false;
    if (ch === '/' && text[i + 1] === '/') {
      while (i < text.length && text[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && text[i + 1] === '*') {
      i += 2;
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') line += 1;
        i += 1;
      }
      i += 2;
      continue;
    }
    const start = i;
    const startLine = line;
    if (ch === '"' || ch === "'") {
      i += 1;
      while (i < text.length && text[i] !== ch && text[i] !== '\n') {
        i += text[i] === '\\' ? 2 : 1;
      }
      i += 1;
    } else if (IDENT.test(ch)) {
      while (i < text.length && IDENT.test(text[i])) i += 1;
    } else {
      i += 1;
    }
    const end = Math.min(i, text.length);
    tokens.push({ text: text.slice(start, end), line: startLine, start, end });
  }
  return tokens;
}

function squash(text: string): string {
  return text.replace(/\s+/g, ' ').trim();
}

function shorten(text: string): string {
  return text.length > LABEL_MAX ? `${text.slice(0, LABEL_MAX - 1)}…` : text;
}

class Reader {
  private pos = 0;
  private readonly tokens: readonly Token[];
  private readonly text: string;

  constructor(tokens: readonly Token[], text: string) {
    this.tokens = tokens;
    this.text = text;
  }

  done(): boolean {
    return this.pos >= this.tokens.length;
  }

  peek(): Token | undefined {
    return this.tokens[this.pos];
  }

  next(): Token | undefined {
    const t = this.tokens[this.pos];
    this.pos += 1;
    return t;
  }

  // Skips a balanced `( … )` group if one starts here; returns its inner source text.
  parens(): string {
    const open = this.peek();
    if (open?.text !== '(') return '';
    let depth = 0;
    const from = open.end;
    let to = from;
    while (!this.done()) {
      const t = this.next() as Token;
      if (t.text === '(') depth += 1;
      else if (t.text === ')') {
        depth -= 1;
        if (depth === 0) {
          to = t.start;
          break;
        }
      } else if (t.text === '{' || t.text === '}' || t.text === ';') {
        // A stray brace or semicolon inside a condition means the parens are broken.
        if (t.text !== ';' || depth <= 0) {
          this.pos -= 1;
          to = t.start;
          break;
        }
      }
      to = t.end;
    }
    return squash(this.text.slice(from, to));
  }

  // Statements until the `}` that closes the current block (consumed) or the end.
  block(): FlowNode[] {
    const out: FlowNode[] = [];
    while (!this.done()) {
      if (this.peek()?.text === '}') {
        this.pos += 1;
        return out;
      }
      const before = this.pos;
      out.push(...this.statement());
      if (this.pos === before) this.pos += 1;
    }
    return out;
  }

  statement(): FlowNode[] {
    const t = this.peek();
    if (t === undefined) return [];
    switch (t.text) {
      case '{':
        this.pos += 1;
        return this.block();
      case ';':
        this.pos += 1;
        return [];
      case '}':
        return [];
      case 'else':
        // Stray else without an if: read what follows as plain statements.
        this.pos += 1;
        return this.statement();
      case 'case':
      case 'default':
        this.label();
        return [];
      case 'if':
        return [this.ifNode(t)];
      case 'while':
      case 'for':
        return [this.loopNode(t)];
      case 'do':
        return [this.doNode(t)];
      case 'switch':
        return [this.switchNode(t)];
      default:
        return this.simple();
    }
  }

  private label(): void {
    let depth = 0;
    while (!this.done()) {
      const t = this.next() as Token;
      if (t.text === '(') depth += 1;
      else if (t.text === ')') depth -= 1;
      else if (t.text === ':' && depth <= 0) return;
      else if (t.text === ';' || t.text === '{' || t.text === '}') {
        this.pos -= 1;
        return;
      }
    }
  }

  private ifNode(head: Token): FlowNode {
    this.pos += 1;
    const cond = this.parens();
    const thenPart = this.statement();
    let elsePart: FlowNode[] = [];
    if (this.peek()?.text === 'else') {
      this.pos += 1;
      elsePart = this.statement();
    }
    return {
      kind: 'if',
      line: head.line,
      code: `if (${cond})`,
      label: shorten(`if (${cond})`),
      then: thenPart,
      else: elsePart,
    };
  }

  private loopNode(head: Token): FlowNode {
    this.pos += 1;
    const cond = this.parens();
    const body = this.statement();
    const code = `${head.text} (${cond})`;
    return { kind: 'loop', line: head.line, code, label: shorten(code), body };
  }

  private doNode(head: Token): FlowNode {
    this.pos += 1;
    const body = this.statement();
    let cond = '';
    if (this.peek()?.text === 'while') {
      this.pos += 1;
      cond = this.parens();
      if (this.peek()?.text === ';') this.pos += 1;
    }
    const code = `do … while (${cond})`;
    return { kind: 'loop', line: head.line, code, label: shorten(code), body };
  }

  private switchNode(head: Token): FlowNode {
    this.pos += 1;
    const cond = this.parens();
    const body = this.statement();
    const code = `switch (${cond})`;
    return { kind: 'if', line: head.line, code, label: shorten(code), then: body, else: [] };
  }

  // One statement up to `;` outside parentheses and braces.
  private simple(): FlowNode[] {
    const first = this.peek() as Token;
    let paren = 0;
    let brace = 0;
    let last = first;
    while (!this.done()) {
      const t = this.peek() as Token;
      if (t.text === '}' && brace === 0) break;
      this.pos += 1;
      last = t;
      if (t.text === '(') paren += 1;
      else if (t.text === ')') paren = Math.max(0, paren - 1);
      else if (t.text === '{') brace += 1;
      else if (t.text === '}') brace -= 1;
      else if (t.text === ';' && paren === 0 && brace === 0) break;
    }
    const code = squash(this.text.slice(first.start, last.end));
    return code === '' ? [] : [{ kind: 'stmt', line: first.line, code }];
  }
}

// Reads the body of a function whose source starts at `firstLine` (the signature line).
// Everything before the first `{` is the signature and is skipped.
export function parseFlow(lines: readonly string[], firstLine = 1): FlowNode[] {
  const text = lines.join('\n');
  const tokens = tokenize(text, firstLine);
  const open = tokens.findIndex((t) => t.text === '{');
  if (open < 0) return [];
  const reader = new Reader(tokens.slice(open + 1), text);
  return reader.block();
}

// Every statement-like node in flow order: headers before their arms or bodies.
export function flowLines(nodes: readonly FlowNode[]): number[] {
  const out: number[] = [];
  const walk = (list: readonly FlowNode[]) => {
    for (const n of list) {
      out.push(n.line);
      if (n.kind === 'if') {
        walk(n.then);
        walk(n.else);
      } else if (n.kind === 'loop') {
        walk(n.body);
      }
    }
  };
  walk(nodes);
  return out;
}
