import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app.tsx';
import { diskBridge, reconnectFolders } from './platform/local-files.ts';
import { bridgeRunner, connectBridge } from './platform/bridge.ts';
import { connectDisk, connectNative, whenRestored } from './state/app-store.ts';
import './styles.css';

connectDisk(diskBridge);
connectNative(bridgeRunner);
// After restore, so the restored open file is the one that runs on the bridge.
void whenRestored.then(connectBridge);
// Folders whose permission the browser still holds come back without asking.
void whenRestored.then(reconnectFolders);

const root = document.getElementById('root');
if (root === null) {
  throw new Error('Missing #root element');
}

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
