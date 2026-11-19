const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('workbench', {
  invoke: (op, p) => ipcRenderer.invoke('ide', op, p),
  listen: (fn) => ipcRenderer.on('debug:event', (_, data) => fn(data)),
});
