// Memory edits (spec inspector-value-edit): Byte_Text parsing, heap grid rows, the writeMemory
// command with its checks, the bridge-side range check and the console line. Pure, no DOM (A1).
import type { HeapBlock } from '../interp/types.ts';
import type { LiveCommand, WritableRange } from './native/protocol.ts';
import type { EditContext, EditTarget, ReadOnlyReason } from './value-edit.ts';
import { editCheck, READ_ONLY_TITLE } from './value-edit.ts';

export type WriteMemoryCommand = Extract<LiveCommand, { kind: 'writeMemory' }>;

export const BYTE_TEXT_ERROR = 'Enter 1–32 hex bytes, like 0x07 ff.';
export const OUTSIDE_ERROR = 'Outside observed memory. Pick a heap block or a variable.';
export const ADDRESS_ERROR = 'Enter an address like 0x16fdff0a8.';
export const MAX_WRITE_BYTES = 32;

const ROW_BYTES = 8;
const BYTE_TOKEN = /^(?:0[xX])?[0-9A-Fa-f]{1,2}$/;
// A 0x hex address. 64-bit addresses need at most 16 digits.
const HEX_ADDRESS = /^0[xX][0-9A-Fa-f]{1,16}$/;

type BuildResult =
  | { readonly ok: true; readonly command: WriteMemoryCommand }
  | { readonly ok: false; readonly message: string };

// Byte_Text: 1–32 whitespace-separated tokens, each one or two hex digits with an optional 0x.
export function parseByteText(
  text: string,
):
  | { readonly ok: true; readonly bytes: readonly number[] }
  | { readonly ok: false; readonly message: string } {
  const bad = { ok: false, message: BYTE_TEXT_ERROR } as const;
  const tokens = text.split(/\s+/).filter((token) => token !== '');
  if (tokens.length === 0 || tokens.length > MAX_WRITE_BYTES) return bad;
  const bytes: number[] = [];
  for (const token of tokens) {
    if (!BYTE_TOKEN.test(token)) return bad;
    bytes.push(Number.parseInt(token.replace(/^0[xX]/, ''), 16));
  }
  return { ok: true, bytes };
}

// "0x07 0xff": each byte as 0x and two lowercase digits, separated by a space.
export function formatBytes(bytes: readonly number[]): string {
  return bytes.map((byte) => `0x${byte.toString(16).padStart(2, '0')}`).join(' ');
}

// Heap grid rows of eight bytes with the offset of their first byte.
export function byteRows(
  bytes: readonly number[],
): readonly { readonly offset: number; readonly bytes: readonly number[] }[] {
  const rows: { offset: number; bytes: readonly number[] }[] = [];
  for (let offset = 0; offset < bytes.length; offset += ROW_BYTES) {
    rows.push({ offset, bytes: bytes.slice(offset, offset + ROW_BYTES) });
  }
  return rows;
}

// Writes into an observed heap block starting at `offset`. The address comes only from the block.
export function buildHeapWrite(block: HeapBlock, offset: number, text: string): BuildResult {
  const parsed = parseByteText(text);
  if (!parsed.ok) return parsed;
  const observed = block.bytes?.length ?? 0;
  const outside = { ok: false, message: OUTSIDE_ERROR } as const;
  if (!Number.isInteger(offset) || offset < 0) return outside;
  if (offset + parsed.bytes.length > observed) return outside;
  if (block.address === undefined || !HEX_ADDRESS.test(block.address)) return outside;
  const address = `0x${(BigInt(block.address) + BigInt(offset)).toString(16)}`;
  return { ok: true, command: { kind: 'writeMemory', address, bytes: parsed.bytes } };
}

// Writes at a typed 0x hex address (normalized to lowercase). The bridge checks the range (D8).
export function buildAddressWrite(address: string, text: string): BuildResult {
  const trimmed = address.trim();
  if (!HEX_ADDRESS.test(trimmed)) return { ok: false, message: ADDRESS_ERROR };
  const parsed = parseByteText(text);
  if (!parsed.ok) return parsed;
  const normalized = `0x${BigInt(trimmed).toString(16)}`;
  return { ok: true, command: { kind: 'writeMemory', address: normalized, bytes: parsed.bytes } };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isByte(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= 255;
}

// Bridge side: checks an untrusted command body. null when the address or bytes are bad.
export function parseWriteMemory(value: unknown): WriteMemoryCommand | null {
  if (!isRecord(value) || value.kind !== 'writeMemory') return null;
  const { address, bytes } = value;
  if (typeof address !== 'string' || !HEX_ADDRESS.test(address)) return null;
  if (!Array.isArray(bytes) || bytes.length < 1 || bytes.length > MAX_WRITE_BYTES) return null;
  if (!bytes.every(isByte)) return null;
  return { kind: 'writeMemory', address, bytes: [...bytes] };
}

// True iff [start, start + len) lies fully inside one range (BigInt addresses).
export function insideOneRange(
  ranges: readonly WritableRange[],
  start: bigint,
  len: number,
): boolean {
  if (!Number.isInteger(len) || len < 0) return false;
  const end = start + BigInt(len);
  for (const range of ranges) {
    if (!HEX_ADDRESS.test(range.address) || !Number.isInteger(range.size) || range.size < 0) {
      continue;
    }
    const low = BigInt(range.address);
    if (low <= start && end <= low + BigInt(range.size)) return true;
  }
  return false;
}

// The console line for an accepted write: "memory write 0x… 0x07 0xff".
export function consoleLineForWrite(command: WriteMemoryCommand): string {
  return `memory write ${command.address} ${formatBytes(command.bytes)}`;
}

// Why a heap grid is read-only: the editCheck reasons, or a freed block (5.5).
export type HeapReadOnlyReason = ReadOnlyReason | 'freed';

export type HeapEditCheck =
  | { readonly editable: true }
  | { readonly editable: false; readonly reason: HeapReadOnlyReason };

export const HEAP_READ_ONLY_TITLE: Readonly<Record<HeapReadOnlyReason, string>> = {
  ...READ_ONLY_TITLE,
  freed: 'Freed block. Bytes are read-only.',
};

// A leaf target, so editCheck only runs its session checks (no live, finished, past step, busy).
const HEAP_TARGET: EditTarget = {
  frame: 0,
  frames: 1,
  fn: '',
  path: '',
  kind: 'scalar',
  leaf: true,
  labelOk: true,
};

// Whether the Memory_Editor can write now: editCheck steps 1–4 only (6.1, 7.1).
export function memoryEditCheck(context: EditContext): HeapEditCheck {
  return editCheck(context, HEAP_TARGET);
}

// Whether a heap block's bytes can be edited now: editCheck steps 1–4, then a freed block.
export function heapEditCheck(context: EditContext, block: HeapBlock): HeapEditCheck {
  const check = memoryEditCheck(context);
  if (!check.editable) return check;
  if (block.freed) return { editable: false, reason: 'freed' };
  return check;
}
