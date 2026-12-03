// AST, runtime state and result types for the tiny C interpreter.

export type BinaryOp = '+' | '-' | '*' | '/' | '%' | '<' | '<=' | '>' | '>=' | '==' | '!=';

export type Expr =
  | { kind: 'num'; value: number; line: number }
  | { kind: 'var'; name: string; line: number }
  | { kind: 'bin'; op: BinaryOp; left: Expr; right: Expr; line: number };

export interface CallExpr {
  kind: 'call';
  callee: string;
  args: Expr[];
  line: number;
}

export type Stmt =
  | { kind: 'decl'; line: number; name: string; init: Expr | CallExpr }
  | { kind: 'assign'; line: number; name: string; value: Expr | CallExpr }
  | { kind: 'call'; line: number; call: CallExpr }
  | { kind: 'return'; line: number; value: Expr | CallExpr }
  | { kind: 'if'; line: number; cond: Expr; thenBlock: Stmt[]; elseBlock: Stmt[] }
  | { kind: 'while'; line: number; cond: Expr; body: Stmt[] };

export interface FunctionDef {
  name: string;
  params: string[];
  line: number;
  body: Stmt[];
}

export interface Program {
  functions: FunctionDef[];
}

export interface SourceLiteral {
  readonly expression: Extract<Expr, { kind: 'num' }>;
  readonly from: number;
  readonly to: number;
  readonly text: string;
}

export interface ParsedSource {
  readonly program: Program;
  readonly literals: readonly SourceLiteral[];
}

export interface SourceError {
  readonly file?: string;
  line: number;
  message: string;
  hazard?: 'double-free' | 'stack-overflow';
}

export type Result<T> = { ok: true; value: T } | { ok: false; error: SourceError };

export type Status = 'running' | 'terminated' | 'error';

export interface HeapBlock {
  id: number;
  size: number;
  freed: boolean;
  allocLine: number;
  allocFn: string;
  allocFile?: string;
  readonly address?: string;
  readonly bytes?: readonly number[];
  readonly bytesTruncated?: boolean;
}

// 'body' with line === function line means the function body.
// Otherwise it is a block of the if/while statement on that line.
export type BlockRef = { line: number; branch: 'body' | 'then' | 'else' };

export type ContItem =
  | { kind: 'seq'; owner: BlockRef; index: number }
  | { kind: 'loop'; line: number };

export type PendingTarget =
  | { kind: 'decl'; name: string }
  | { kind: 'assign'; name: string }
  | { kind: 'return' }
  | { kind: 'discard' };

export interface ObservedValue {
  readonly kind: 'scalar' | 'pointer' | 'aggregate' | 'unavailable';
  readonly type: string;
  readonly text: string;
  readonly address?: string;
  readonly target?: { readonly blockId: number; readonly offset: number; readonly freed: boolean };
  readonly children?: Readonly<Record<string, ObservedValue>>;
  readonly truncated?: boolean;
}

export interface Frame {
  readonly id?: string;
  readonly values?: Readonly<Record<string, ObservedValue>>;
  fn: string;
  vars: Record<string, number>;
  cont: ContItem[];
  pending: PendingTarget | null;
  // Set on frames recorded by the native bridge (clang + lldb-dap).
  readonly file?: string;
  readonly line?: number;
}

export interface Snapshot {
  readonly step: number;
  readonly status: Status;
  readonly frames: readonly Frame[];
  readonly heap: readonly HeapBlock[];
  readonly nextBlockId: number;
  readonly returnValue: number | null;
  readonly error: SourceError | null;
  // Set on snapshots recorded by the native bridge (clang + lldb-dap), which have no
  // continuation stack: the file and line about to run, and all program output so far.
  readonly file?: string;
  readonly line?: number;
  readonly stdout?: string;
}
