// Values shown at the end of a line while paused (requirement 4.8): the variables of the
// current frame that the line uses, in order of first use.
import { maskLine } from './diagnostics.ts';

export interface LineValue {
  readonly name: string;
  readonly value: number;
  // Only 'int' today; NULL, uninitialized and freed come with interpreter-pointers (4.9).
  readonly kind: 'int' | 'null' | 'uninit' | 'freed';
}

export function lineValues(lineText: string, vars: Readonly<Record<string, number>>): LineValue[] {
  const seen = new Set<string>();
  const out: LineValue[] = [];
  for (const match of maskLine(lineText).matchAll(/[A-Za-z_]\w*/g)) {
    const name = match[0];
    if (seen.has(name) || !Object.hasOwn(vars, name)) continue;
    seen.add(name);
    out.push({ name, value: vars[name], kind: 'int' });
  }
  return out;
}

export function formatLineValues(values: readonly LineValue[]): string {
  return values.map((v) => `${v.name} = ${v.value}`).join(', ');
}
