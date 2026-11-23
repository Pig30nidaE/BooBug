// Execution state layer: messages between the game (webview / renderer), the hosts
// (A: extension host, B: Electron main) and the orchestrator, plus the shapes they carry.
// Spec: .kiro/specs/execution-state/design.md (sections 3, 4, 6, 10, 11, 16, 17).

import type { RoomId } from './map-edit';

export type { RoomId };

// ---------------------------------------------------------------- location (design 3)

/** A place in the code that survives line shifts. Line numbers are computed when shown. */
export interface CodeLocation {
  /** Project-relative path. */
  file: string;
  fn: string;
  /** Missing: the whole function. */
  stmt?: {
    /** Hash of the statement's AST tokens without comments and whitespace. */
    hash: string;
    /** Position path inside the body, e.g. "2" or "2.1". */
    path: string;
    /** Among statements of this function with the same hash, which one (0-based). */
    ordinal: number;
  };
}

// ---------------------------------------------------------------- envelope (design 4)

export interface Envelope<T extends string, P> {
  v: 1;
  type: T;
  /** Links a request to its answers. */
  id: string;
  /** Code version. Messages for an older version are dropped. */
  revision: string;
  payload: P;
}

// ---------------------------------------------------------------- values and rooms (design 4)

export type RoomKind = 'awake' | 'sleeping' | 'ruined' | 'frozen' | 'spinning' | 'heavy' | 'waiting';
/** estimated: LLM inference. recorded: real value from LLDB. static: static analysis. */
export type Source = 'recorded' | 'estimated' | 'static';
export type Check = 'pending' | 'match' | 'mismatch' | 'notComparable' | 'unreached';
export type HeapStatus = 'allocated' | 'freed' | 'leaked' | 'unknown';

export interface Value {
  /** Value to show. For a mismatch this is the real value. */
  text: string;
  type?: string;
  source: Source;
  /** Verification result when source is 'estimated'. */
  check?: Check;
  /** What the LLM said, kept when check is 'mismatch'. */
  estimate?: string;
  changed?: boolean;
  truncated?: boolean;
}

export interface Snapshot {
  /** Snapshot plan point id. */
  point: string;
  location: CodeLocation;
  /** Which call of this function (0-based). */
  call: number;
  /** Which hit of this point (0-based). */
  hit: number;
  thread: number;
  stack: { fn: string; location: CodeLocation }[];
  vars: Record<string, Value>;
  threads: { id: number; fn: string; state: 'running' | 'waiting' | 'exited' }[];
  clock: { order: number; sleptMs?: number };
  /** False for supplement runs and resident runs when ordering may differ. */
  deterministic: boolean;
  /** Arrival number of the external input that led here (resident run). */
  arrival?: number;
}

export interface SkipTarget {
  kind: 'statement' | 'block' | 'call' | 'function';
  /** The statement that holds the skipped node. No stmt for 'function'. */
  location: CodeLocation;
  /** A call or block inside the statement: its hash and which one among equal hashes. */
  node?: { hash: string; ordinal: number };
}

export type SleepReason = 'input' | 'external' | 'caller' | 'condition' | 'skipped';

/** What a function promises to its callers (LLM inference). Callers depend on this, not on the body. */
export interface FunctionSummary {
  returns: string;
  params: string[];
  effects: string[];
  mayReturnNull: boolean;
}

export interface StatementView {
  location: CodeLocation;
  vars: Record<string, Value>;
  heap: { name: string; status: HeapStatus; bytes?: string; source: Source; check?: Check }[];
  note?: string;
}

export interface RoomView {
  room: RoomId;
  /** Scenario id of this result. 'base' is the code without skips. */
  scenario: string;
  kind: RoomKind;
  badges: RoomKind[];
  pending: boolean;
  skipped?: 'function' | 'byCaller';
  sleepReason?: SleepReason;
  /** Recorded calls of this function. */
  calls: number;
  statements: StatementView[];
  verification: { status: 'pending' | 'running' | 'done' | 'skipped'; match: number; mismatch: number; unreached: number };
  snapshots: Snapshot[];
  description?: { text: string; source: 'estimated' };
  /** LLM summary of the function (estimated). */
  summary?: FunctionSummary;
  wake?: { hint: string; source: 'estimated' };
  /** The program input the LLM assumed for this room (estimated). */
  assumedInput?: string;
  progress?: { label: string; count: number; total?: number };
  activity?: {
    lastAt: number;
    count: number;
    /** Latest 10 arrivals. */
    arrivals: { arrival: number; at: number; snapshots: Snapshot[]; revision: string }[];
  };
  timing?: { ms: number; growth?: string };
}

// ---------------------------------------------------------------- external input (design 11)

export interface InputRecord {
  id: string;
  arrival: number;
  /** Code version when the input arrived. */
  revision: string;
  scenario: string;
  at: number;
  /** e.g. "127.0.0.1:53122" */
  from: string;
  /** Received chunks in order. */
  chunks: { data: string; encoding: 'base64' }[];
  response?: string;
  /** Functions this input actually woke. */
  path: RoomId[];
  /** Received under an older code version. */
  stale: boolean;
}

export interface InputData {
  data: string;
  encoding: 'utf8' | 'base64';
}

// ---------------------------------------------------------------- game -> host (design 4)

export type GameToHost =
  | Envelope<'player.moved', { location: CodeLocation }>
  | Envelope<'room.entered', { room: RoomId }>
  | Envelope<'room.left', { room: RoomId }>
  | Envelope<'room.waitMore', { room: RoomId }>
  | Envelope<'snapshot.select', { room: RoomId; call: number; point: string }>
  | Envelope<'scenario.skip', { target: SkipTarget }>
  | Envelope<'scenario.unskip', { target: SkipTarget }>
  | Envelope<'scenario.reset', Record<string, never>>
  | Envelope<'input.compose', InputData>
  | Envelope<'input.send', InputData>
  | Envelope<'input.replay', { id: string }>;

// ---------------------------------------------------------------- host -> game (design 4)

export type RunPhase = 'inferring' | 'building' | 'running' | 'comparing' | 'idle';

export type HostToGame =
  | Envelope<'room.view', RoomView>
  | Envelope<'room.pending', { room: RoomId; reason: 'edited' | 'inferring' | 'verifying' }>
  | Envelope<'run.status', { phase: RunPhase; progress?: number; limitMs?: number }>
  | Envelope<'run.path', { thread: number; rooms: RoomId[]; via: 'call' | 'thread' | 'external' }>
  | Envelope<'program.output', { stream: 'stdout' | 'stderr'; text: string; at: number }>
  | Envelope<'run.notice', { kind: 'timeout' | 'deadlock' | 'fastForward' | 'error'; rooms: RoomId[]; text: string }>
  | Envelope<'scenario.changed', { scenario: string; skips: SkipTarget[]; cached: boolean }>
  | Envelope<'session.state', { state: 'none' | 'starting' | 'waiting' | 'busy' | 'restarting'; listen?: { host: string; port: number }[] }>
  | Envelope<'input.arrived', { id: string; arrival: number; from: string; preview: string; bytes: number; at: number }>
  | Envelope<'room.activated', { room: RoomId; arrival: number; order: number; via: 'external' | 'call' | 'thread'; at: number; predicted: 'match' | 'unexpected' }>
  | Envelope<'input.done', { arrival: number; rooms: RoomId[]; missed: RoomId[]; response?: string }>
  | Envelope<'input.history', { items: InputRecord[] }>
  | Envelope<'input.predicted', { id?: string; draft?: string; path: RoomId[]; states: Record<RoomId, StatementView[]> }>;

// ---------------------------------------------------------------- host -> editor (design 4)

export type HostToEditor =
  | Envelope<'editor.highlight', { location: CodeLocation; style: 'player' | 'ghost' | 'pending' }>
  | Envelope<'editor.skipped', { ranges: { location: CodeLocation }[] }>;

// ---------------------------------------------------------------- host <-> orchestrator (design 4)

export type HostToOrchestrator =
  | Envelope<'project.open', { root: string; files: { path: string; text: string }[]; input: string; settings: Record<string, unknown> }>
  | Envelope<'code.changed', { files: { path: string; text: string }[] }>
  | Envelope<'focus', { room: RoomId | null; location?: CodeLocation; dwellMs?: number }>
  | Envelope<'scenario.set', { skips: SkipTarget[] }>
  | Envelope<'request.cancel', { id: string }>
  | GameToHost;

/** The orchestrator answers with the same messages the host forwards to the game. */
export type OrchestratorToHost = HostToGame | HostToEditor;

// ---------------------------------------------------------------- snapshot plan (design 6)

export interface SnapshotPlan {
  fn: string;
  points: {
    /** Statement id. */
    id: string;
    /** Stop right after this statement (before the next one). */
    at: CodeLocation;
    why: 'entry' | 'declaration' | 'call' | 'return' | 'inference' | 'gap';
    /** Empty: every visible local. */
    vars: string[];
    maxHits: number;
  }[];
}

// ---------------------------------------------------------------- debugger (design 16)

export interface Limits {
  wallMs: number;
  memoryMb: number;
}

export interface StackSample {
  at: number;
  thread: number;
  frames: { fn: string; location: CodeLocation }[];
}

export interface RunRequest {
  /** Executable built by src/build.cjs. */
  exe: string;
  args: string[];
  /** Project copy. */
  cwd: string;
  stdinFile: string;
  env: Record<string, string>;
  limits: Limits;
  sampleOnLimit?: { intervalMs: number; durationMs: number };
}

export type CaptureEvent =
  | { type: 'snapshot'; snapshot: Snapshot }
  | { type: 'output'; stream: 'stdout' | 'stderr'; text: string }
  | { type: 'path'; thread: number; fn: string }
  | { type: 'limit'; reason: 'time' | 'memory'; samples?: StackSample[] }
  | { type: 'done'; exitCode?: number; deterministic: boolean };

export interface DebuggerBackend {
  id: 'lldb' | 'gdb';
  capabilities(): Promise<{ hardwareWatchpoints: number; version: string }>;
  run(req: RunRequest, plan: SnapshotPlan[], signal: AbortSignal): AsyncIterable<CaptureEvent>;
}

// ---------------------------------------------------------------- LLM provider (design 17)

export interface PromptBlock {
  role: 'system' | 'user';
  text: string;
  /** Hint: everything up to this block rarely changes. */
  cache?: boolean;
}

export type LlmTask = 'infer' | 'predictInput' | 'describe' | 'complexity';

export interface LlmRequest {
  task: LlmTask;
  /** Stable blocks first. */
  blocks: PromptBlock[];
  /** Expected JSON shape (JSON Schema). */
  schema?: object;
  model?: string;
  maxOutputTokens?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
  /**
   * Files the model may read, given only on the first analysis of a function (no cached
   * inference yet). Paths are project-relative. Missing: the model gets no tools at all.
   */
  workspace?: { files: { path: string; text: string }[] };
}

export interface LlmResponse {
  text: string;
  usage?: { inputTokens?: number; outputTokens?: number; cachedTokens?: number };
  ms: number;
}

export interface LlmProvider {
  id: 'openai-api' | 'anthropic-api' | 'codex-cli' | 'claude-code-cli' | 'kiro-cli';
  kind: 'api' | 'cli';
  capabilities(): Promise<{ promptCache: 'explicit' | 'automatic' | 'none'; jsonSchema: boolean; available: boolean; reason?: string }>;
  complete(req: LlmRequest): Promise<LlmResponse>;
}
