import type { HeapBlock, ObservedValue, Status } from '../interp/types.ts';
import { valueLabel } from '../state/manor-execution.ts';

/** Slots belong to a call and a value path, never to the last changed value. */
export class ManorValueSlots {
  private readonly calls = new Map<string, string[]>();

  select(call: string, names: readonly string[], capacity: number) {
    const known = this.calls.get(call) ?? [];
    for (const name of names) if (!known.includes(name)) known.push(name);
    this.calls.set(call, known);
    const slots = names.flatMap(name => {
      const slot = known.indexOf(name);
      return slot < capacity ? [{ name, slot }] : [];
    });
    return { slots, hidden: names.length - slots.length };
  }

  clear(): void {
    this.calls.clear();
  }
}

export function observedCells(value: ObservedValue, limit: number) {
  const children = value.kind === 'aggregate' ? Object.entries(value.children ?? {}) : [];
  return {
    cells: children.slice(0, limit).map(([name, child]) => ({ name, text: valueLabel(child) })),
    partial: value.truncated === true || children.length > limit,
    unobserved: value.kind === 'unavailable' || value.kind === 'aggregate' && children.length === 0,
  };
}

export function heapAppearance(block: HeapBlock, status: Status): 'live' | 'freed' | 'leaked' {
  return block.freed ? 'freed' : status === 'terminated' ? 'leaked' : 'live';
}
