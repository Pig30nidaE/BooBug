// Inspector value edits (spec inspector-value-edit): which rows the Variables tab shows, what a
// row points at, which frame the Inspector keeps when the snapshot changes, whether a row is
// editable, and the setValue command with its checks and console lines. Pure, no DOM (A1).
import type { Frame, ObservedValue, Snapshot, Status } from '../interp/types.ts';
import type { LiveCommand } from './native/protocol.ts';

export type SetValueCommand = Extract<LiveCommand, { kind: 'setValue' }>;

// Where the Inspector is: session kind, which step, whether LLDB is busy.
export interface EditContext {
  // 'open': live LLDB paused on this session. 'ended': this session came from live LLDB and the
  // process is gone. 'none': recorded run, flow, interpreter or no bridge.
  readonly live: 'open' | 'ended' | 'none';
  readonly selected: number;
  readonly tail: number;
  readonly tailStatus: Status;
  readonly busy: boolean;
}

export interface EditTarget {
  // Stack position from the bottom (main = 0), the stack size, the function, the value path
  // and kind.
  readonly frame: number;
  readonly frames: number;
  readonly fn: string;
  readonly path: string; // "s.a", "arr[2]", "p"
  readonly kind: ObservedValue['kind'];
  readonly leaf: boolean; // not a struct/array container row
  readonly labelOk: boolean; // every path segment is an identifier or [index]
}

// One Variables tab row: a local of the inspected frame and its display text.
export interface VariableRow {
  readonly name: string;
  readonly text: string;
  readonly value?: ObservedValue;
}

// One row under an expanded struct/array value: a field name or an element label like "[2]".
export interface ChildRow {
  readonly label: string;
  readonly text: string;
  readonly value: ObservedValue;
}

const IDENTIFIER = /^[A-Za-z_][A-Za-z0-9_]*$/;
const INDEX_LABEL = /^\[\d+\]$/;

// Rows for the Variables tab: names from `values` in their order, then names only in `vars`.
// The text is the `vars` number when there is one, otherwise the observed text.
export function variableRows(frame: Frame): readonly VariableRow[] {
  const values = frame.values ?? {};
  const rows: VariableRow[] = [];
  for (const name of Object.keys(values)) {
    const value = values[name];
    const num = frame.vars[name];
    rows.push({ name, text: typeof num === 'number' ? String(num) : value.text, value });
  }
  for (const name of Object.keys(frame.vars)) {
    if (Object.hasOwn(values, name)) continue;
    rows.push({ name, text: String(frame.vars[name]) });
  }
  return rows;
}

// Child rows of a struct/array value, plus whether more children exist than were observed.
export function childRows(value: ObservedValue): {
  readonly rows: readonly ChildRow[];
  readonly more: boolean;
} {
  const children = value.children ?? {};
  const rows = Object.keys(children).map((label) => ({
    label,
    text: children[label].text,
    value: children[label],
  }));
  return { rows, more: value.truncated === true };
}

// The Value_Path of a child row: "s" + "a" -> "s.a", "arr" + "[2]" -> "arr[2]".
export function childPath(parent: string, label: string): string {
  return label.startsWith('[') ? `${parent}${label}` : `${parent}.${label}`;
}

// Longest key of `keys` that `rest` starts with, followed by the end, "." or "[".
function matchKey(keys: readonly string[], rest: string, bracket: boolean): string | null {
  let best: string | null = null;
  for (const key of keys) {
    const prefix = bracket || key.startsWith('[') ? key : `.${key}`;
    if (!rest.startsWith(prefix)) continue;
    const next = rest.charAt(prefix.length);
    if (next !== '' && next !== '.' && next !== '[') continue;
    if (best === null || key.length > best.length) best = key;
  }
  return best;
}

interface PathHit {
  readonly root: string;
  readonly value: ObservedValue | undefined; // undefined: a root name with only a `vars` number
  readonly labelOk: boolean;
}

// Follows a Value_Path through one frame's locals and their observed children.
function followPath(at: Frame, path: string): PathHit | null {
  const values = at.values ?? {};
  const names = [...new Set([...Object.keys(values), ...Object.keys(at.vars)])];
  const root = matchKey(names, path, true);
  if (root === null) return null;
  let labelOk = IDENTIFIER.test(root);
  let value: ObservedValue | undefined = Object.hasOwn(values, root) ? values[root] : undefined;
  let rest = path.slice(root.length);
  while (rest !== '') {
    const children = value?.children;
    if (!children) return null;
    const label = matchKey(Object.keys(children), rest, false);
    if (label === null) return null;
    labelOk &&= IDENTIFIER.test(label) || INDEX_LABEL.test(label);
    value = children[label];
    rest = rest.slice(label.startsWith('[') ? label.length : label.length + 1);
  }
  return { root, value, labelOk };
}

// The row a Value_Path points at in one frame of a snapshot, or null when the frame or the value
// is not there. A name that only has a `vars` number (interpreter frame) is a scalar.
export function editTargetOf(snapshot: Snapshot, frame: number, path: string): EditTarget | null {
  if (!Number.isInteger(frame) || frame < 0 || frame >= snapshot.frames.length) return null;
  const at = snapshot.frames[frame];
  const hit = followPath(at, path);
  if (hit === null) return null;
  const { root, value, labelOk } = hit;
  let kind: ObservedValue['kind'];
  if (value) kind = value.kind;
  else if (typeof at.vars[root] === 'number') kind = 'scalar';
  else return null;
  return {
    frame,
    frames: snapshot.frames.length,
    fn: at.fn,
    path,
    kind,
    leaf: kind === 'scalar' || kind === 'pointer',
    labelOk,
  };
}

// The frame the Inspector keeps after the snapshot changes, or null for the top frame. Kept only
// when the stack size is the same and every frame from the bottom up to `index` has the same id.
export function keepInspectedFrame(
  before: readonly Frame[],
  after: readonly Frame[],
  index: number | null,
): number | null {
  if (index === null || before.length !== after.length) return null;
  if (!Number.isInteger(index) || index < 0 || index >= before.length) return null;
  for (let i = 0; i <= index; i++) {
    const id = before[i].id;
    if (id === undefined || id !== after[i].id) return null;
  }
  return index;
}

// Why a value cannot be edited right now, in the order `editCheck` tests them.
export type ReadOnlyReason =
  | 'no-live'
  | 'finished'
  | 'past-step'
  | 'busy'
  | 'container'
  | 'bad-label'
  | 'unavailable';

export type EditCheck =
  | { readonly editable: true }
  | { readonly editable: false; readonly reason: ReadOnlyReason };

export const READ_ONLY_TITLE: Readonly<Record<ReadOnlyReason, string>> = {
  'no-live': 'Start Debug to edit values.',
  finished: 'Program finished. Values are read-only.',
  'past-step': 'Past step is read-only. Go to the latest step to edit.',
  busy: 'Waiting for LLDB…',
  container: 'Edit a field or element below.',
  'bad-label': 'Use expr in the console for this value.',
  unavailable: 'Use expr in the console for this value.',
};

export const VALUE_TEXT_LIMIT = 200;
export const VALUE_TEXT_ERROR =
  'Enter one C expression without assignments or calls (up to 200 characters).';
export const FRAME_GONE_ERROR = 'That frame is no longer on the stack.';

// Bridge-side limits for an untrusted setValue body.
const MAX_FRAMES = 64;
const NAME_LIMIT = 200;
// A Value_Path whose every segment is an identifier, ".field" or "[index]".
const SAFE_PATH = /^[A-Za-z_][A-Za-z0-9_]*(?:\.[A-Za-z_][A-Za-z0-9_]*|\[\d+\])*$/;

const OK: EditCheck = { editable: true };

// Whether a row can be edited now. Returns the first failed condition of the design's order
// table: no live session, program finished, past step, LLDB busy, unavailable, container,
// bad label.
export function editCheck(context: EditContext, target: EditTarget): EditCheck {
  if (context.live === 'none') return { editable: false, reason: 'no-live' };
  if (context.live === 'ended' || context.tailStatus !== 'running') {
    return { editable: false, reason: 'finished' };
  }
  if (context.selected !== context.tail) return { editable: false, reason: 'past-step' };
  if (context.busy) return { editable: false, reason: 'busy' };
  if (target.kind === 'unavailable') return { editable: false, reason: 'unavailable' };
  if (!target.leaf) return { editable: false, reason: 'container' };
  if (!target.labelOk) return { editable: false, reason: 'bad-label' };
  return OK;
}

interface Piece {
  readonly code: boolean; // false: a string or char literal, quotes included
  readonly text: string;
}

// Splits text into code and "…" / '…' literals (backslash escapes kept inside the literal).
// null when a literal is not closed.
function splitLiterals(text: string): readonly Piece[] | null {
  const pieces: Piece[] = [];
  let start = 0;
  let i = 0;
  while (i < text.length) {
    const quote = text[i];
    if (quote !== '"' && quote !== "'") {
      i++;
      continue;
    }
    if (i > start) pieces.push({ code: true, text: text.slice(start, i) });
    let j = i + 1;
    while (j < text.length && text[j] !== quote) j += text[j] === '\\' ? 2 : 1;
    if (j >= text.length) return null;
    pieces.push({ code: false, text: text.slice(i, j + 1) });
    i = j + 1;
    start = i;
  }
  if (start < text.length) pieces.push({ code: true, text: text.slice(start) });
  return pieces;
}

const WORD_START = /[A-Za-z_]/;
const WORD_CHAR = /[A-Za-z0-9_]/;
const NUMBER_CHAR = /[A-Za-z0-9_.]/;
const SPACE = /\s/;

// True when this code piece (outside literals) has no assignment, ++/--, ; , { } or a call
// other than sizeof.
function codeIsSafe(code: string): boolean {
  let i = 0;
  while (i < code.length) {
    const c = code[i];
    const next = code[i + 1] ?? '';
    if (c === ';' || c === ',' || c === '{' || c === '}') return false;
    if (WORD_START.test(c)) {
      let j = i + 1;
      while (j < code.length && WORD_CHAR.test(code[j])) j++;
      const word = code.slice(i, j);
      let k = j;
      while (k < code.length && SPACE.test(code[k])) k++;
      if (code[k] === '(' && word !== 'sizeof') return false;
      i = j;
      continue;
    }
    if (/[0-9]/.test(c)) {
      let j = i + 1;
      while (j < code.length && NUMBER_CHAR.test(code[j])) j++;
      i = j;
      continue;
    }
    if (c === '=') {
      if (next !== '=') return false; // "=" (also the tail of a compound assignment)
      i += 2;
      continue;
    }
    if (c === '!') {
      i += next === '=' ? 2 : 1;
      continue;
    }
    if (c === '<' || c === '>') {
      if (next === c) {
        if (code[i + 2] === '=') return false; // <<= >>=
        i += 2;
        continue;
      }
      i += next === '=' ? 2 : 1; // <= >=
      continue;
    }
    if (c === '+' || c === '-') {
      if (next === c || next === '=') return false; // ++ -- += -=
      i += next === '>' && c === '-' ? 2 : 1;
      continue;
    }
    if (c === '&' || c === '|') {
      if (next === '=') return false; // &= |=
      i += next === c ? 2 : 1; // && ||
      continue;
    }
    if (c === '*' || c === '/' || c === '%' || c === '^') {
      if (next === '=') return false; // *= /= %= ^=
      i++;
      continue;
    }
    i++;
  }
  return true;
}

// Checks a Value_Expression (D6): rejects empty text, a line break, more than 200 characters,
// an unclosed literal, and outside "…" / '…' literals any assignment, ++/--, a call other than
// sizeof, ; , { or }.
export function scanExpression(
  text: string,
): { readonly ok: true } | { readonly ok: false; readonly message: string } {
  const bad = { ok: false, message: VALUE_TEXT_ERROR } as const;
  if (text.trim() === '' || /[\r\n]/.test(text) || text.length > VALUE_TEXT_LIMIT) return bad;
  const pieces = splitLiterals(text);
  if (pieces === null) return bad;
  // Join code pieces with a space where a literal stood, so `f"x"(` style tricks cannot hide
  // a word from the "(" check and a literal never glues two operators together.
  const code = pieces.map((p) => (p.code ? p.text : ' 0 ')).join('');
  return codeIsSafe(code) ? { ok: true } : bad;
}

// Rewrites a lone NULL token outside literals to ((void*)0), so it works without macro info.
export function nullSafe(expression: string): string {
  const pieces = splitLiterals(expression);
  if (pieces === null) return expression;
  return pieces
    .map((p) => (p.code ? p.text.replace(/\bNULL\b/g, '((void*)0)') : p.text))
    .join('');
}

// Builds the setValue command for a row. The frame, stack size, function and path come only
// from the target; the text only sets the value.
export function buildSetValue(
  target: EditTarget,
  text: string,
):
  | { readonly ok: true; readonly command: SetValueCommand }
  | { readonly ok: false; readonly message: string } {
  const bad = { ok: false, message: VALUE_TEXT_ERROR } as const;
  const value = text.trim();
  if (value === '' || /[\r\n]/.test(text) || value.length > VALUE_TEXT_LIMIT) return bad;
  const scan = scanExpression(value);
  if (!scan.ok) return scan;
  const safe = nullSafe(value);
  // NULL -> ((void*)0) grows the text; the bridge accepts at most 200 characters.
  if (safe.length > VALUE_TEXT_LIMIT) return bad;
  return {
    ok: true,
    command: {
      kind: 'setValue',
      frame: target.frame,
      frames: target.frames,
      fn: target.fn,
      path: target.path,
      value: safe,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// Bridge side: checks an untrusted command body. null when the shape, path or value is bad.
export function parseSetValue(value: unknown): SetValueCommand | null {
  if (!isRecord(value) || value.kind !== 'setValue') return null;
  const { frame, frames, fn, path } = value;
  const text = value.value;
  if (typeof frame !== 'number' || !Number.isInteger(frame) || frame < 0) return null;
  if (typeof frames !== 'number' || !Number.isInteger(frames)) return null;
  if (frames <= frame || frames > MAX_FRAMES) return null;
  if (typeof fn !== 'string' || fn.length < 1 || fn.length > NAME_LIMIT) return null;
  if (/[\r\n]/.test(fn)) return null;
  if (typeof path !== 'string' || path.length > NAME_LIMIT || !SAFE_PATH.test(path)) return null;
  if (typeof text !== 'string' || text.length > VALUE_TEXT_LIMIT) return null;
  if (!scanExpression(text).ok) return null;
  return { kind: 'setValue', frame, frames, fn, path, value: text };
}

// The two console lines for an accepted edit: the LLDB command, then the value read back from
// the new step (observed text, else the `vars` number, else "?").
export function consoleLinesForValue(
  command: SetValueCommand,
  after: Snapshot,
): readonly [string, string] {
  const at = after.frames[command.frame];
  let readBack = '?';
  if (at !== undefined) {
    const hit = followPath(at, command.path);
    if (hit?.value !== undefined) readBack = hit.value.text;
    else if (hit !== null && hit.root === command.path && typeof at.vars[hit.root] === 'number') {
      readBack = String(at.vars[hit.root]);
    }
  }
  return [
    `expr ${command.path} = ${command.value}`,
    `${command.fn}().${command.path} = ${readBack}`,
  ];
}
