import type { ExampleSource } from '../state/files/examples.ts';
import { DEMO_SOURCE } from './source.ts';

export const EXAMPLE_SOURCES: readonly ExampleSource[] = [
  { name: 'sample.c', text: DEMO_SOURCE },
];
