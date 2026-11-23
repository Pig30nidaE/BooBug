import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Editor } from './editor.tsx';
import { EXAMPLE_SOURCE } from './example-program.ts';

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Missing #root element');
}

createRoot(root).render(
  <StrictMode>
    <Editor initialText={EXAMPLE_SOURCE} highlightLine={21} onChange={() => undefined} />
  </StrictMode>,
);
