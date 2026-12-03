// Tokenizer and recursive-descent parser for the tiny C subset.
import type {
  BinaryOp,
  CallExpr,
  Expr,
  FunctionDef,
  ParsedSource,
  Program,
  Result,
  SourceLiteral,
  Stmt,
} from './types.ts';

type TokenKind = 'kw' | 'ident' | 'num' | 'sym' | 'eof';

interface Token {
  kind: TokenKind;
  text: string;
  line: number;
  from: number;
  to: number;
}

const KEYWORDS = new Set(['int', 'if', 'else', 'while', 'return']);
const UNSUPPORTED_KEYWORDS = new Set([
  'for',
  'do',
  'switch',
  'case',
  'break',
  'continue',
  'goto',
  'void',
  'char',
  'long',
  'short',
  'unsigned',
  'float',
  'double',
  'struct',
  'union',
  'enum',
  'typedef',
  'static',
  'const',
  'sizeof',
]);
const TWO_CHAR_SYMBOLS = new Set(['<=', '>=', '==', '!=']);
const ONE_CHAR_SYMBOLS = new Set([
  '(',
  ')',
  '{',
  '}',
  ';',
  ',',
  '=',
  '+',
  '-',
  '*',
  '/',
  '%',
  '<',
  '>',
]);
const COMPARE_OPS = new Set(['<', '<=', '>', '>=', '==', '!=']);
const BUILTINS = new Set(['malloc', 'free']);

class ParseFailure extends Error {
  line: number;

  constructor(line: number, message: string) {
    super(message);
    this.line = line;
  }
}

function tokenize(source: string): Token[] {
  const tokens: Token[] = [];
  let line = 1;
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (ch === '\n') {
      line += 1;
      i += 1;
      continue;
    }
    if (ch === ' ' || ch === '\t' || ch === '\r') {
      i += 1;
      continue;
    }
    if (ch === '/' && source[i + 1] === '/') {
      while (i < source.length && source[i] !== '\n') i += 1;
      continue;
    }
    if (/[A-Za-z_]/.test(ch)) {
      let j = i + 1;
      while (j < source.length && /[A-Za-z0-9_]/.test(source[j])) j += 1;
      const text = source.slice(i, j);
      tokens.push({ kind: KEYWORDS.has(text) ? 'kw' : 'ident', text, line, from: i, to: j });
      i = j;
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let j = i + 1;
      while (j < source.length && /[0-9]/.test(source[j])) j += 1;
      if (j < source.length && /[A-Za-z_.]/.test(source[j])) {
        throw new ParseFailure(line, `Unsupported number literal "${source.slice(i, j + 1)}"`);
      }
      tokens.push({ kind: 'num', text: source.slice(i, j), line, from: i, to: j });
      i = j;
      continue;
    }
    const two = source.slice(i, i + 2);
    if (TWO_CHAR_SYMBOLS.has(two)) {
      tokens.push({ kind: 'sym', text: two, line, from: i, to: i + 2 });
      i += 2;
      continue;
    }
    if (ONE_CHAR_SYMBOLS.has(ch)) {
      tokens.push({ kind: 'sym', text: ch, line, from: i, to: i + 1 });
      i += 1;
      continue;
    }
    throw new ParseFailure(line, `Unsupported character "${ch}"`);
  }
  tokens.push({ kind: 'eof', text: '', line, from: i, to: i });
  return tokens;
}

class Parser {
  private tokens: Token[];
  private readonly literals: SourceLiteral[] | undefined;
  private pos = 0;
  private statementLines = new Set<number>();

  constructor(tokens: Token[], literals?: SourceLiteral[]) {
    this.tokens = tokens;
    this.literals = literals;
  }

  parseProgram(): Program {
    const functions: FunctionDef[] = [];
    while (this.peek().kind !== 'eof') {
      functions.push(this.parseFunction());
    }
    return { functions };
  }

  private peek(offset = 0): Token {
    return this.tokens[Math.min(this.pos + offset, this.tokens.length - 1)];
  }

  private next(): Token {
    const token = this.peek();
    if (token.kind !== 'eof') this.pos += 1;
    return token;
  }

  private isSym(text: string, offset = 0): boolean {
    const token = this.peek(offset);
    return token.kind === 'sym' && token.text === text;
  }

  private isKw(text: string): boolean {
    const token = this.peek();
    return token.kind === 'kw' && token.text === text;
  }

  private describe(token: Token): string {
    return token.kind === 'eof' ? 'end of file' : `"${token.text}"`;
  }

  private expectSym(text: string): Token {
    const token = this.peek();
    if (token.kind !== 'sym' || token.text !== text) {
      throw new ParseFailure(token.line, `Expected "${text}" but found ${this.describe(token)}`);
    }
    return this.next();
  }

  private expectKw(text: string): Token {
    const token = this.peek();
    if (token.kind !== 'kw' || token.text !== text) {
      throw new ParseFailure(token.line, `Expected "${text}" but found ${this.describe(token)}`);
    }
    return this.next();
  }

  private expectIdent(): Token {
    const token = this.peek();
    if (token.kind === 'ident' && UNSUPPORTED_KEYWORDS.has(token.text)) {
      throw new ParseFailure(token.line, `Unsupported keyword "${token.text}"`);
    }
    if (token.kind !== 'ident') {
      throw new ParseFailure(token.line, `Expected a name but found ${this.describe(token)}`);
    }
    return this.next();
  }

  // Marks a statement start and checks that the head tokens stay on one line.
  private claimLine(line: number): void {
    if (this.statementLines.has(line)) {
      throw new ParseFailure(line, 'Only one statement per line is supported');
    }
    this.statementLines.add(line);
  }

  private checkSameLine(startPos: number, line: number): void {
    for (let i = startPos; i < this.pos; i += 1) {
      if (this.tokens[i].line !== line) {
        throw new ParseFailure(line, 'A statement must fit on one line');
      }
    }
  }

  private parseFunction(): FunctionDef {
    const start = this.pos;
    const head = this.peek();
    if (head.kind === 'ident' && UNSUPPORTED_KEYWORDS.has(head.text)) {
      throw new ParseFailure(head.line, `Unsupported keyword "${head.text}"`);
    }
    this.expectKw('int');
    const name = this.expectIdent();
    this.expectSym('(');
    const params: string[] = [];
    if (!this.isSym(')')) {
      for (;;) {
        this.expectKw('int');
        params.push(this.expectIdent().text);
        if (!this.isSym(',')) break;
        this.next();
      }
    }
    this.expectSym(')');
    this.expectSym('{');
    this.checkSameLine(start, head.line);
    this.claimLine(head.line);
    const body = this.parseStatementsUntilBrace();
    this.expectSym('}');
    return { name: name.text, params, line: head.line, body };
  }

  private parseBlock(): Stmt[] {
    this.expectSym('{');
    const stmts = this.parseStatementsUntilBrace();
    this.expectSym('}');
    return stmts;
  }

  private parseStatementsUntilBrace(): Stmt[] {
    const stmts: Stmt[] = [];
    while (!this.isSym('}')) {
      if (this.peek().kind === 'eof') {
        throw new ParseFailure(this.peek().line, 'Expected "}" but found end of file');
      }
      stmts.push(this.parseStatement());
    }
    return stmts;
  }

  private parseStatement(): Stmt {
    const start = this.pos;
    const head = this.peek();
    const line = head.line;
    this.claimLine(line);

    if (this.isKw('if')) {
      this.next();
      this.expectSym('(');
      const cond = this.parseExpr();
      this.expectSym(')');
      this.expectSym('{');
      this.pos -= 1;
      this.checkSameLine(start, line);
      const thenBlock = this.parseBlock();
      let elseBlock: Stmt[] = [];
      if (this.isKw('else')) {
        const elseToken = this.next();
        if (this.isKw('if')) {
          throw new ParseFailure(elseToken.line, '"else if" is not supported');
        }
        elseBlock = this.parseBlock();
      }
      return { kind: 'if', line, cond, thenBlock, elseBlock };
    }

    if (this.isKw('while')) {
      this.next();
      this.expectSym('(');
      const cond = this.parseExpr();
      this.expectSym(')');
      this.expectSym('{');
      this.pos -= 1;
      this.checkSameLine(start, line);
      const body = this.parseBlock();
      return { kind: 'while', line, cond, body };
    }

    let stmt: Stmt;
    if (this.isKw('return')) {
      this.next();
      stmt = { kind: 'return', line, value: this.parseRhs() };
    } else if (this.isKw('int')) {
      this.next();
      const name = this.expectIdent().text;
      this.expectSym('=');
      stmt = { kind: 'decl', line, name, init: this.parseRhs() };
    } else if (head.kind === 'ident' && this.isSym('(', 1)) {
      if (UNSUPPORTED_KEYWORDS.has(head.text)) {
        throw new ParseFailure(line, `Unsupported keyword "${head.text}"`);
      }
      stmt = { kind: 'call', line, call: this.parseCall() };
    } else if (head.kind === 'ident') {
      const name = this.expectIdent().text;
      this.expectSym('=');
      stmt = { kind: 'assign', line, name, value: this.parseRhs() };
    } else if (head.kind === 'kw' && head.text === 'else') {
      throw new ParseFailure(line, '"else" without "if"');
    } else {
      throw new ParseFailure(line, `Unexpected ${this.describe(head)}`);
    }
    this.expectSym(';');
    this.checkSameLine(start, line);
    return stmt;
  }

  private parseRhs(): Expr | CallExpr {
    if (this.peek().kind === 'ident' && this.isSym('(', 1)) {
      const call = this.parseCall();
      if (!this.isSym(';')) {
        throw new ParseFailure(call.line, 'A call must be the whole right-hand side');
      }
      return call;
    }
    return this.parseExpr();
  }

  private parseCall(): CallExpr {
    const name = this.expectIdent();
    this.expectSym('(');
    const args: Expr[] = [];
    if (!this.isSym(')')) {
      for (;;) {
        args.push(this.parseExpr());
        if (!this.isSym(',')) break;
        this.next();
      }
    }
    this.expectSym(')');
    return { kind: 'call', callee: name.text, args, line: name.line };
  }

  private parseExpr(): Expr {
    let left = this.parseAdditive();
    while (this.peek().kind === 'sym' && COMPARE_OPS.has(this.peek().text)) {
      const op = this.next();
      const right = this.parseAdditive();
      left = { kind: 'bin', op: op.text as BinaryOp, left, right, line: op.line };
    }
    return left;
  }

  private parseAdditive(): Expr {
    let left = this.parseTerm();
    while (this.isSym('+') || this.isSym('-')) {
      const op = this.next();
      const right = this.parseTerm();
      left = { kind: 'bin', op: op.text as BinaryOp, left, right, line: op.line };
    }
    return left;
  }

  private parseTerm(): Expr {
    let left = this.parsePrimary();
    while (this.isSym('*') || this.isSym('/') || this.isSym('%')) {
      const op = this.next();
      const right = this.parsePrimary();
      left = { kind: 'bin', op: op.text as BinaryOp, left, right, line: op.line };
    }
    return left;
  }

  private parsePrimary(): Expr {
    const token = this.peek();
    if (token.kind === 'num') {
      this.next();
      const expression: Extract<Expr, { kind: 'num' }> = {
        kind: 'num', value: Number.parseInt(token.text, 10) | 0, line: token.line,
      };
      this.literals?.push({ expression, from: token.from, to: token.to, text: token.text });
      return expression;
    }
    if (token.kind === 'ident') {
      if (this.isSym('(', 1)) {
        throw new ParseFailure(token.line, 'A call must be the whole right-hand side');
      }
      const name = this.expectIdent();
      return { kind: 'var', name: name.text, line: name.line };
    }
    if (this.isSym('(')) {
      this.next();
      const inner = this.parseExpr();
      this.expectSym(')');
      return inner;
    }
    if (this.isSym('*') || this.isSym('-')) {
      throw new ParseFailure(token.line, `Unary "${token.text}" is not supported`);
    }
    throw new ParseFailure(token.line, `Expected an expression but found ${this.describe(token)}`);
  }
}

function collectCalls(stmts: Stmt[], out: { call: CallExpr; place: 'rhs' | 'stmt' }[]): void {
  for (const stmt of stmts) {
    if (stmt.kind === 'call') out.push({ call: stmt.call, place: 'stmt' });
    if (stmt.kind === 'decl' && stmt.init.kind === 'call') {
      out.push({ call: stmt.init, place: 'rhs' });
    }
    if (stmt.kind === 'assign' && stmt.value.kind === 'call') {
      out.push({ call: stmt.value, place: 'rhs' });
    }
    if (stmt.kind === 'return' && stmt.value.kind === 'call') {
      out.push({ call: stmt.value, place: 'rhs' });
    }
    if (stmt.kind === 'if') {
      collectCalls(stmt.thenBlock, out);
      collectCalls(stmt.elseBlock, out);
    }
    if (stmt.kind === 'while') collectCalls(stmt.body, out);
  }
}

function checkProgram(program: Program): void {
  const byName = new Map<string, FunctionDef>();
  for (const fn of program.functions) {
    if (BUILTINS.has(fn.name)) {
      throw new ParseFailure(fn.line, `Function name "${fn.name}" is reserved`);
    }
    if (byName.has(fn.name)) {
      throw new ParseFailure(fn.line, `Function "${fn.name}" is defined twice`);
    }
    byName.set(fn.name, fn);
  }
  const main = byName.get('main');
  if (main === undefined) {
    const last = program.functions[program.functions.length - 1];
    throw new ParseFailure(last === undefined ? 1 : last.line, 'Missing function "main"');
  }
  if (main.params.length > 0) {
    throw new ParseFailure(main.line, 'Function "main" must not take parameters');
  }
  for (const fn of program.functions) {
    const last = fn.body[fn.body.length - 1];
    if (last === undefined || last.kind !== 'return') {
      const line = last === undefined ? fn.line : last.line;
      throw new ParseFailure(line, `Function "${fn.name}" must end with a return statement`);
    }
    const calls: { call: CallExpr; place: 'rhs' | 'stmt' }[] = [];
    collectCalls(fn.body, calls);
    for (const { call, place } of calls) {
      if (call.callee === 'malloc') {
        if (place !== 'rhs') {
          throw new ParseFailure(call.line, 'The result of malloc must be stored');
        }
        if (call.args.length !== 1) {
          throw new ParseFailure(call.line, 'malloc takes exactly one argument');
        }
        continue;
      }
      if (call.callee === 'free') {
        if (place !== 'stmt') {
          throw new ParseFailure(call.line, 'free can only be used as a statement');
        }
        if (call.args.length !== 1) {
          throw new ParseFailure(call.line, 'free takes exactly one argument');
        }
        continue;
      }
      const target = byName.get(call.callee);
      if (target === undefined) {
        throw new ParseFailure(call.line, `Unknown function "${call.callee}"`);
      }
      if (target.params.length !== call.args.length) {
        throw new ParseFailure(
          call.line,
          `Function "${call.callee}" takes ${target.params.length} argument(s)`,
        );
      }
    }
  }
}

export function parseProgram(source: string): Result<Program> {
  try {
    const program = new Parser(tokenize(source)).parseProgram();
    checkProgram(program);
    return { ok: true, value: program };
  } catch (err) {
    if (err instanceof ParseFailure) {
      return { ok: false, error: { line: Math.max(1, err.line), message: err.message } };
    }
    throw err;
  }
}

// Exact offsets refer to this input. Callers that mask comments/directives must retain length.
export function parseSource(source: string): Result<ParsedSource> {
  try {
    const literals: SourceLiteral[] = [];
    const program = new Parser(tokenize(source), literals).parseProgram();
    checkProgram(program);
    return { ok: true, value: { program, literals } };
  } catch (err) {
    if (err instanceof ParseFailure) {
      return { ok: false, error: { line: Math.max(1, err.line), message: err.message } };
    }
    throw err;
  }
}

export function findFunction(program: Program, name: string): FunctionDef | undefined {
  return program.functions.find((fn) => fn.name === name);
}
