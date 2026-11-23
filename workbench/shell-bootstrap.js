// Acquire the webview channel before loading the UI so a bundle load or
// initialization error can release the waiting native window with a diagnostic.
export const host = acquireVsCodeApi();
import('./client.js').catch(() => host.postMessage({ type: 'startupError' }));
