// The only module that reads example files with Vite's ?raw import. Node tests do not import it.
import clean from '../../../examples/interp/clean.c?raw';
import lanternSample from '../../../examples/interp/lantern-sample.c?raw';
import leak from '../../../examples/interp/leak.c?raw';
import manorTour from '../../../examples/interp/manor-asset-tour.c?raw';
import type { ExampleSource } from './examples.ts';

// The first entry is the file open at startup.
export const EXAMPLE_SOURCES: readonly ExampleSource[] = [
  { name: 'lantern-sample.c', text: lanternSample },
  { name: 'leak.c', text: leak },
  { name: 'clean.c', text: clean },
  { name: 'manor-asset-tour.c', text: manorTour },
];
