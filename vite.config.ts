import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { bridgePlugin } from './server/bridge/plugin.ts';

export default defineConfig({
  // bridgePlugin: the local clang + lldb-dap bridge (pnpm dev and pnpm start).
  plugins: [react(), bridgePlugin()],
  server: { host: '127.0.0.1' },
  // `pnpm start` serves the `pnpm build` output on the same address, without HMR.
  preview: { host: '127.0.0.1', port: 5173 },
});
