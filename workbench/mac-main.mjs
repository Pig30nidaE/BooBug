import { app } from 'electron';
import path from 'node:path';
import './out/main.js';

// The running Dock tile and the Finder bundle icon are separate macOS surfaces.
app.whenReady().then(() => {
  app.dock.setIcon(path.join(process.resourcesPath, 'BooBug-Dock.png'));
});
