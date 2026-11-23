// Test-only helpers: fast-check arbitraries that mutate the example C source.
import fc from 'fast-check';
import { EXAMPLE_SOURCE } from '../example-program.ts';

export type Mutation =
  | { kind: 'number'; nth: number; value: number }
  | { kind: 'operator'; nth: number; op: string }
  | { kind: 'deleteLine'; nth: number }
  | { kind: 'duplicateLine'; nth: number }
  | { kind: 'insertLine'; nth: number; text: string }
  | { kind: 'garbage'; nth: number; text: string }
  | { kind: 'infiniteLoop' };

const OPERATORS = [' + ', ' - ', ' * ', ' < ', ' > ', ' == ', ' != ', ' / ', ' % '];
const INSERTED_LINES = [
  '  int z = 1;',
  '  total = total + 1;',
  '  sum = sum + 2;',
  '  i = i + 1;',
  '  free(block);',
  '  int w = malloc(8);',
  '  result = result * 2;',
  '  count = count - 1;',
  '  return 7;',
];

function replaceNth(text: string, pattern: RegExp, nth: number, replace: string): string {
  const matches = [...text.matchAll(pattern)];
  if (matches.length === 0) return text;
  const match = matches[nth % matches.length];
  const at = match.index ?? 0;
  return text.slice(0, at) + replace + text.slice(at + match[0].length);
}

export function applyMutation(source: string, mutation: Mutation): string {
  const lines = source.split('\n');
  switch (mutation.kind) {
    case 'number':
      return replaceNth(source, /\b\d+\b/g, mutation.nth, String(mutation.value));
    case 'operator':
      return replaceNth(source, / [-+*<>/%] | [=!]= /g, mutation.nth, mutation.op);
    case 'deleteLine':
      lines.splice(mutation.nth % lines.length, 1);
      return lines.join('\n');
    case 'duplicateLine': {
      const at = mutation.nth % lines.length;
      lines.splice(at, 0, lines[at]);
      return lines.join('\n');
    }
    case 'insertLine':
      lines.splice(mutation.nth % (lines.length + 1), 0, mutation.text);
      return lines.join('\n');
    case 'garbage': {
      const at = mutation.nth % (source.length + 1);
      return source.slice(0, at) + mutation.text + source.slice(at);
    }
    case 'infiniteLoop':
      return source.replace('while (i < count)', 'while (1)');
  }
}

const NTH = fc.nat({ max: 200 });

export const mutationArb: fc.Arbitrary<Mutation> = fc.oneof(
  fc.record({
    kind: fc.constant('number' as const),
    nth: NTH,
    value: fc.integer({ min: 0, max: 9 }),
  }),
  fc.record({
    kind: fc.constant('operator' as const),
    nth: NTH,
    op: fc.constantFrom(...OPERATORS),
  }),
  fc.record({ kind: fc.constant('deleteLine' as const), nth: NTH }),
  fc.record({ kind: fc.constant('duplicateLine' as const), nth: NTH }),
  fc.record({
    kind: fc.constant('insertLine' as const),
    nth: NTH,
    text: fc.constantFrom(...INSERTED_LINES),
  }),
  fc.record({
    kind: fc.constant('garbage' as const),
    nth: fc.nat({ max: 600 }),
    text: fc.string(),
  }),
  fc.record({ kind: fc.constant('infiniteLoop' as const) }),
);

// A source made from the example by one to three mutations. May or may not parse.
export const sourceArb: fc.Arbitrary<string> = fc
  .array(mutationArb, { minLength: 0, maxLength: 3 })
  .map((mutations) => mutations.reduce(applyMutation, EXAMPLE_SOURCE));

// Pairs (before, after) where after is before with one to two more mutations.
export const editPairArb: fc.Arbitrary<[string, string]> = fc
  .tuple(sourceArb, fc.array(mutationArb, { minLength: 1, maxLength: 2 }))
  .map(([before, mutations]) => [before, mutations.reduce(applyMutation, before)]);
