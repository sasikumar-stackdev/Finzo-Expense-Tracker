const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronBridge', {
  isDesktop: true,
  saveFile: (options) => ipcRenderer.invoke('fynvo:save-file', options),
  openFile: (options) => ipcRenderer.invoke('fynvo:open-file', options)
});
