// Room state: what a function "looks like inside" when the character enters its room.
// Values are inferred by an LLM, not read from a running program.

import type { RoomId } from './map-edit';

/** webview -> host. Sent when the character enters a room (for now: when a room is clicked). */
export interface RoomEnterMessage {
  type: 'roomEnter';
  room: RoomId;
  revision: string;
}

/** host -> webview */
export interface RoomStateMessage {
  type: 'roomState';
  state: RoomState;
}

/** What the function promises to its callers. Callers depend on this, not on the body. */
export interface FunctionSummary {
  returns: string;
  params: string[];
  /** Memory, globals or files the function changes. */
  effects: string[];
  mayReturnNull: boolean;
}

export type HeapStatus = 'allocated' | 'freed' | 'leaked' | 'unknown';

/** State right after a statement runs. */
export interface StatementState {
  /** Variable name -> value as text (e.g. "3", "NULL", "points to buf[0]"). */
  vars: Record<string, string>;
  heap: { name: string; status: HeapStatus; bytes?: string }[];
  note?: string;
}

export interface StatementInfo {
  /** Position path inside the body, e.g. "2" or "2.1". */
  id: string;
  /** 1-based lines in the file. */
  line: number;
  endLine: number;
  state?: StatementState;
}

export interface RoomState {
  room: RoomId;
  revision: string;
  /** Always 'llm': inferred values. */
  source: 'llm';
  status: 'ready' | 'error';
  reason?: string;
  summary?: FunctionSummary;
  statements: StatementInfo[];
  /** True when no model call was needed. */
  cached: boolean;
}

/** One prompt block. Stable blocks come first so a provider can cache them. */
export interface PromptBlock {
  role: 'system' | 'user';
  text: string;
  /** Hint: everything up to this block rarely changes. */
  cache?: boolean;
}

/** Provider adapter. Returns the raw model text (JSON, possibly inside ``` fences). */
export interface ModelAdapter {
  complete(request: { blocks: PromptBlock[] }): Promise<string>;
}
