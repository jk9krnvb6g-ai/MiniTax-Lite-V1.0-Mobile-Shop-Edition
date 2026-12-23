/**
 * MiniTax Lite V2.0 — Electron ContextBridge Preload Script (SAM-DEV V1.3 Desktop Edition)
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
  deleteCustomer: (customerId) => ipcRenderer.invoke('minitax:delete-customer', customerId),
  mergeCustomers: (primaryCustomerId, duplicateCustomerIds) =>
    ipcRenderer.invoke('minitax:merge-customers', { primaryCustomerId, duplicateCustomerIds }),
  getCustomers: () => ipcRenderer.invoke('minitax:get-customers'),
  getPurchaseVatRecords: () => ipcRenderer.invoke('minitax:get-purchase-vat'),
  getAuditLogs: () => ipcRenderer.invoke('minitax:get-audit-logs'),
  getGpuDiagnostics: () => ipcRenderer.invoke('minitax:get-gpu-diagnostics'),
  queryDocumentsPage: (query) => ipcRenderer.invoke('minitax:query-documents-page', query),
  getMasterSuggestions: (category) => ipcRenderer.invoke('minitax:get-master-suggestions', category),
  saveMasterSuggestion: (input) => ipcRenderer.invoke('minitax:save-master-suggestion', input),
  renameMasterSuggestion: (id, newValue, parentBrand) =>
    ipcRenderer.invoke('minitax:rename-master-suggestion', { id, newValue, parentBrand }),
  deleteMasterSuggestion: (id) => ipcRenderer.invoke('minitax:delete-master-suggestion', id),
  mergeMasterSuggestions: (sourceId, targetId) =>
    ipcRenderer.invoke('minitax:merge-master-suggestions', { sourceId, targetId }),
  saveDraftDocument: (doc, options) =>
    ipcRenderer.invoke('minitax:save-draft-document', { doc, options }),
  deleteDraftDocument: (docId) => ipcRenderer.invoke('minitax:delete-draft-document', docId),
  createDocument: (payload, status, options) =>
    ipcRenderer.invoke('minitax:create-document', { payload, status, options }),
  verifyDocument: (docId) => ipcRenderer.invoke('minitax:verify-document', docId),
  cancelDocument: (docId, reason, detail) =>
    ipcRenderer.invoke('minitax:cancel-document', { docId, reason, detail }),
  softDeleteDocument: (docId, reason) =>
    ipcRenderer.invoke('minitax:soft-delete-document', { docId, reason }),
  restoreDocument: (docId, reason) =>
    ipcRenderer.invoke('minitax:restore-document', { docId, reason }),
  bulkCancelDocuments: (docIds, reason, detail) =>
    ipcRenderer.invoke('minitax:bulk-cancel-documents', { docIds, reason, detail }),
  bulkSoftDeleteDocuments: (docIds, reason) =>
    ipcRenderer.invoke('minitax:bulk-soft-delete-documents', { docIds, reason }),
  bulkRestoreDocuments: (docIds, reason) =>
    ipcRenderer.invoke('minitax:bulk-restore-documents', { docIds, reason }),
  recordDocumentAuditEvent: (input) =>
    ipcRenderer.invoke('minitax:record-document-audit-event', input),
  savePurchaseVatRecord: (record) =>
    ipcRenderer.invoke('minitax:save-purchase-vat', record),
  runIntegrityCheck: () => ipcRenderer.invoke('minitax:run-integrity-check'),
  reconcileSequences: () => ipcRenderer.invoke('minitax:reconcile-sequences'),
  restoreBackupJson: (jsonContent) =>
    ipcRenderer.invoke('minitax:restore-backup-json', jsonContent),
  clearAllData: () => ipcRenderer.invoke('minitax:clear-all-data'),
  printDocument: (payload) => ipcRenderer.invoke('minitax:print-document', payload),
  saveDocumentPdf: (payload) => ipcRenderer.invoke('minitax:save-document-pdf', payload),
  renderHtmlToPdf: (payload) => ipcRenderer.invoke('minitax:render-html-to-pdf', payload),
  saveBinaryFile: (payload) => ipcRenderer.invoke('minitax:save-binary-file', payload),
  readAttachmentFile: (relativePath) =>
    ipcRenderer.invoke('minitax:read-attachment-file', { relativePath }),
  checkFileExists: (relativePath) =>
    ipcRenderer.invoke('minitax:check-file-exists', { relativePath }),
  openPath: (targetPath) => ipcRenderer.invoke('minitax:open-path', { targetPath }),
  showItemInFolder: (targetPath) =>
    ipcRenderer.invoke('minitax:show-item-in-folder', { targetPath }),
  runBackupNow: () => ipcRenderer.invoke('minitax:run-backup-now'),
  verifyUpdatePackage: (filePath, signatureBase64) =>
    ipcRenderer.invoke('minitax:verify-update-package', { filePath, signatureBase64 }),
  getHealthReport: () => ipcRenderer.invoke('minitax:get-health-report'),
  getRollbackCandidates: () => ipcRenderer.invoke('minitax:get-rollback-candidates'),
  checkGithubRelease: (repoSlug) => ipcRenderer.invoke('minitax:check-github-release', repoSlug),
  restartApp: () => ipcRenderer.invoke('minitax:restart-app')
});
