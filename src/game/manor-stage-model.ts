import type { HeapBlock, ObservedValue, Status } from '../interp/types.ts';
import { valueLabel } from '../state/manor-execution.ts';
import type { ExecutionChange } from '../state/manor-execution.ts';

export interface ManorInspection {
  readonly frameIndex: number;
  readonly name?: string;
  readonly blockId?: number;
}

export class ManorValueSlots {
  private readonly calls = new Map<string, string[]>();

  select(call: string, names: readonly string[], capacity: number, priority: readonly string[] = []) {
    const known = this.calls.get(call) ?? [];
    const present = new Set(names);
    const chosen = new Set<string>();
    for (const name of priority) {
      if (present.has(name) && chosen.size < capacity) chosen.add(name);
    }
    for (const name of known) {
      if (present.has(name) && chosen.size < capacity) chosen.add(name);
    }
    for (const name of names) {
      if (chosen.size >= capacity) break;
      chosen.add(name);
    }
    for (const name of chosen) {
      if (known.includes(name)) continue;
      let slot = known.length < capacity ? known.length : known.findIndex(item => !chosen.has(item));
      if (slot < 0) continue;
      known[slot] = name;
    }
    this.calls.set(call, known);
    const slots = names.flatMap(name => chosen.has(name) ? [{ name, slot: known.indexOf(name) }] : []);
    return { slots, hidden: names.length - slots.length };
  }

  clear(): void {
    this.calls.clear();
  }
}

export class ManorStageTargets {
  private readonly values = new ManorValueSlots();
  private readonly heap = new ManorValueSlots();

  select(
    call: string, frameIndex: number, values: Readonly<Record<string, ObservedValue>>,
    blocks: readonly HeapBlock[], changes: readonly ExecutionChange[],
  ) {
    const names = Object.keys(values);
    const valueChanges = changes.filter(change => change.kind === 'value');
    const changedNames = names.filter(name => valueChanges.some(change =>
      change.name === name || change.name.startsWith(name + '[') || change.name.startsWith(name + '.')));
    const selectedValues = this.values.select(call, names, 4, changedNames);
    const linked = selectedValues.slots.flatMap(({ name }) =>
      values[name].target ? [String(values[name].target!.blockId)] : []);
    const changedBlocks = changes.flatMap(change => change.blockId === undefined ? [] : [String(change.blockId)]);
    const blockNames = blocks.map(block => String(block.id));
    const selectedBlocks = this.heap.select('heap', blockNames, 2, [...changedBlocks, ...linked]);
    return {
      values: selectedValues.slots.map(({ name, slot }) => ({
        slot, selection: { frameIndex, name } satisfies ManorInspection,
      })),
      blocks: selectedBlocks.slots.map(({ name, slot }) => ({
        slot, selection: { frameIndex, blockId: Number(name) } satisfies ManorInspection,
      })),
      hiddenValues: selectedValues.hidden,
      hiddenBlocks: selectedBlocks.hidden,
    };
  }

  clear(): void {
    this.values.clear();
    this.heap.clear();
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
