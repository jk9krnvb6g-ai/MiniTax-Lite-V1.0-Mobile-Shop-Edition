/**
 * MiniTax Lite V1.1 — Electron ContextBridge Preload Script (SAM-DEV V1.3 Desktop Edition)
 * Exposes safe IPC methods for SQLite storage, PDF archiving, Backup/Restore, Health Diagnostics, Update verification & App Restart.
 */

const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('minitaxElectronAPI', {
  getRuntimeInfo: () => ipcRenderer.invoke('minitax:get-runtime-info'),
  selectFolder: () => ipcRenderer.invoke('minitax:select-folder'),
  loadStartupSnapshot: () => ipcRenderer.invoke('minitax:load-startup-snapshot'),
  loadInitialState: () => ipcRenderer.invoke('minitax:load-initial-state'),
  reportDashboardReady: () => ipcRenderer.invoke('minitax:report-dashboard-ready'),
  getStartupPerformance: () => ipcRenderer.invoke('minitax:get-startup-performance'),
  runBackgroundMaintenance: () => ipcRenderer.invoke('minitax:run-background-maintenance'),
  saveSettings: (settings) => ipcRenderer.invoke('minitax:save-settings', settings),
  saveCustomer: (customer) => ipcRenderer.invoke('minitax:save-customer', customer),
  saveDraftDocument: (doc) => ipcRenderer.invoke('minitax:save-draft-document', doc),
  createDocument: (payload, status) =>
    ipcRenderer.invoke('minitax:create-document', { payload, status }),
  verifyDocument: (docId) => ipcRenderer.invoke('minitax:verify-document', docId),
  cancelDocument: (docId, reason) =>
    ipcRenderer.invoke('minitax:cancel-document', { docId, reason }),
  savePurchaseVatRecord: (record) =>
    ipcRenderer.invoke('minitax:save-purchase-vat', record),
  runIntegrityCheck: () => ipcRenderer.invoke('minitax:run-integrity-check'),
  reconcileSequences: () => ipcRenderer.invoke('minitax:reconcile-sequences'),
  restoreBackupJson: (jsonContent) =>
    ipcRenderer.invoke('minitax:restore-backup-json', jsonContent),
  clearAllData: () => ipcRenderer.invoke('minitax:clear-all-data'),
  printDocument: (payload) => ipcRenderer.invoke('minitax:print-document', payload),
  saveDocumentPdf: (payload) => ipcRenderer.invoke('minitax:save-document-pdf', payload),
  runBackupNow: () => ipcRenderer.invoke('minitax:run-backup-now'),
  verifyUpdatePackage: (filePath, signatureBase64) =>
    ipcRenderer.invoke('minitax:verify-update-package', { filePath, signatureBase64 }),
  getHealthReport: () => ipcRenderer.invoke('minitax:get-health-report'),
  getRollbackCandidates: () => ipcRenderer.invoke('minitax:get-rollback-candidates'),
  checkGithubRelease: (repoSlug) => ipcRenderer.invoke('minitax:check-github-release', repoSlug),
  restartApp: () => ipcRenderer.invoke('minitax:restart-app')
});
