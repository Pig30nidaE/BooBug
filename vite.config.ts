import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { bridgePlugin } from './server/bridge/plugin.ts';

export default defineConfig({
  // bridgePlugin: the local clang + lldb-dap bridge (dev server only).
  plugins: [react(), bridgePlugin()],
  server: { host: '127.0.0.1' },
  build: { rolldownOptions: { input: ['index.html', 'manor-assets.html'] } },
});
