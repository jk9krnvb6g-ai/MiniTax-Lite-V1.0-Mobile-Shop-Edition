/**
 * MiniTax Lite V1.0 — Mobile Shop Edition
 * Secure Preload Script (contextIsolation: true, nodeIntegration: false)
 */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('minitaxElectronAPI', {
  isDesktopProduction: true,
  printToPDF: (options) => ipcRenderer.invoke('minitax:printToPDF', options),
  selectDirectory: () => ipcRenderer.invoke('minitax:selectDirectory'),
});
