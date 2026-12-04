import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const demo = (name: string) => fileURLToPath(new URL(`./src/demo/${name}.ts`, import.meta.url));

// Deliberately independent of vite.config.ts: no native server plugin or platform clients.
export default defineConfig({
  plugins: [react()],
  server: { host: '127.0.0.1' },
  // Also works below the GitHub Pages project path before the custom domain is registered.
  base: './',
  build: { outDir: 'dist-demo' },
  resolve: {
    alias: {
      './platform/bridge.ts': demo('bridge'),
      './platform/local-files.ts': demo('local-files'),
      './platform/terminal-client.ts': demo('terminal-client'),
      './files/example-sources.ts': demo('example-sources'),
    },
  },
});
