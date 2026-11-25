// Pure example registry. The sources come in as data so node tests need no Vite ?raw imports.
// The real sources are loaded by example-sources.ts.
import type { WorkspaceFile } from '../types.ts';

export interface ExampleSource {
  readonly name: string;
  readonly text: string;
}

export function exampleId(name: string): string {
  return `example:${name}`;
}

// One file per example. Examples are never overwritten: editing one makes a user copy
// (see file-ops.ts), so the original text here stays equal to savedText.
export function createExampleFiles(sources: readonly ExampleSource[]): WorkspaceFile[] {
  return sources.map((source) => ({
    id: exampleId(source.name),
    name: source.name,
    origin: 'example',
    kind: 'c',
    text: source.text,
    savedText: source.text,
    readOnly: false,
  }));
}
