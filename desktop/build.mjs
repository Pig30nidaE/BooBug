import { build } from 'esbuild';
await build({
  entryPoints: {
    app: 'desktop/ui.js',
    'editor.worker':
      'node_modules/monaco-editor/esm/vs/editor/editor.worker.js',
  },
  bundle: true,
  outdir: 'desktop/dist',
  target: 'chrome130',
  format: 'iife',
  loader: { '.ttf': 'file' },
  logLevel: 'warning',
  minify: true,
});
