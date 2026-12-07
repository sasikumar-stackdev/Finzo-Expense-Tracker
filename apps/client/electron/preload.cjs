const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('electronBridge', {
  isDesktop: true,
  saveFile: (options) => ipcRenderer.invoke('finzo:save-file', options),
  openFile: (options) => ipcRenderer.invoke('finzo:open-file', options)
});
