// Shared lldb-dap observation: turns DAP variables into NativeValues (with a bounded read of
// struct and array children) and reads the bytes of live heap blocks. Both the recorded run
// (trace.ts) and the live session (live-session.ts) use it, so they observe the same things.
import type { NativeValue } from '../../src/state/native/protocol.ts';
import type { DapClient } from './dap.ts';

export interface DapFrame {
  id: number;
  name: string;
  line: number;
  source?: { path?: string };
}
export interface DapVariable {
  name: string;
  value: string;
  type?: string;
  variablesReference?: number;
  // The variable's address as hex text. lldb-dap sends it for scalars, pointers, structs and
  // arrays (inspector-value-edit 3.6); other adapters may leave it out.
  memoryReference?: string;
}

const MAX_DEPTH = 2;
const MAX_CHILDREN = 12;
const MAX_BLOCKS = 6;
const MAX_BLOCK_BYTES = 32;

// lldb shows ints as "3", chars as "'a'" or "97 'a'", pointers as "0x0000600000c04000".
export function toValue(value: string, type: string): NativeValue {
  const text = value;
  let num: number | null = null;
  if (/^-?\d+$/.test(value)) num = Number(value);
  else if (/^0x[0-9a-f]+$/i.test(value)) num = Number.parseInt(value, 16);
  else {
    const ch = /^(-?\d+) '/.exec(value) ?? null;
    if (ch !== null) num = Number(ch[1]);
    else if (/^'(.|\\.)'$/.test(value)) num = value.length === 3 ? value.charCodeAt(1) : null;
  }
  return { text, num: num !== null && Number.isFinite(num) ? num : null, type };
}

// lldb-dap frame names carry the signature ("main(int, char **)"); keep the function name.
export function fnName(frame: { name: string }): string {
  return frame.name.replace(/\(.*$/, '');
}

// Reads a variable and, for structs and arrays, up to 12 children per node and 2 levels deep.
// `budget.n` is the number of children still allowed for the frame (64 per frame in callers).
// Pointers are never dereferenced.
export async function observeVariable(
  dap: DapClient,
  v: DapVariable,
  depth: number,
  budget: { n: number },
): Promise<NativeValue> {
  const value = toValue(v.value, v.type ?? '');
  // Do not dereference pointers just to decorate the scene.
  if (!v.variablesReference || (/\*/.test(v.type ?? '') && !/\[/.test(v.type ?? ''))) return value;
  if (depth >= MAX_DEPTH || budget.n <= 0) return { ...value, truncated: true };
  const result = await dap.request<{ variables: DapVariable[] }>('variables', {
    variablesReference: v.variablesReference,
    start: 0,
    count: Math.min(MAX_CHILDREN, budget.n),
  });
  const children: Record<string, NativeValue> = {};
  for (const child of result.variables.slice(0, Math.min(MAX_CHILDREN, budget.n))) {
    if (budget.n <= 0) break;
    budget.n -= 1;
    children[child.name] = await observeVariable(dap, child, depth + 1, budget);
  }
  return { ...value, children, truncated: result.variables.length >= MAX_CHILDREN || budget.n <= 0 };
}

// Reads up to 32 bytes of each of the 6 most recent live blocks (address -> size).
export async function readLiveMemory(
  dap: DapClient,
  live: ReadonlyMap<string, number>,
): Promise<Record<string, { bytes: number[]; truncated: boolean }>> {
  const memory: Record<string, { bytes: number[]; truncated: boolean }> = {};
  for (const [address, size] of [...live].slice(-MAX_BLOCKS)) {
    try {
      const count = Math.min(size, MAX_BLOCK_BYTES);
      const read = await dap.request<{ data?: string }>('readMemory', { memoryReference: address, count });
      if (read.data) {
        const bytes = [...Buffer.from(read.data, 'base64')];
        memory[address] = { bytes, truncated: bytes.length < size };
      }
    } catch {
      /* Unsupported/unreadable memory remains unknown; never synthesize bytes. */
    }
  }
  return memory;
}
