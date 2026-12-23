import {
  AuditLogRecord,
  BackupHistoryItem,
  BulkDocumentActionResult,
  Customer,
  DocumentAuditAction,
  DocumentEditOptions,
  FinancialDocument,
  MasterSuggestion,
  MasterSuggestionCategory,
  PrintLayoutMode,
  PurchaseVatRecord,
  ReplaceDocumentOptions,
  RollbackCandidate,
  SaveSuggestionInput,
  SequenceRecord,
  ShopSettings,
  SuggestionMutationResult,
  SystemHealthReport,
} from '../types/minitax';

export interface ElectronInitialStatePayload {
  settings: ShopSettings;
  customers: Customer[];
  masterSuggestions?: MasterSuggestion[];
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
  auditLogs: AuditLogRecord[];
  backupHistory?: BackupHistoryItem[];
  totalDocumentCount?: number;
  isPartialSnapshot?: boolean;
  dbError?: string | null;
}

export interface MinitaxElectronBridge {
  getRuntimeInfo?: () => Promise<{
    isElectron: boolean;
    version: string;
    schemaVersion?: number;
    distributionMode?: string;
    signingKeyConfigured?: boolean;
    dbConnected?: boolean;
    dbError?: string | null;
    paths: Record<string, string>;
  }>;
  loadStartupSnapshot?: () => Promise<ElectronInitialStatePayload | null>;
  loadInitialState?: () => Promise<ElectronInitialStatePayload | null>;
  reportDashboardReady?: () => Promise<{ totalStartupMs?: number; rssMb?: number } | null>;
  getStartupPerformance?: () => Promise<{ totalStartupMs?: number; rssMb?: number } | null>;
  runBackgroundMaintenance?: () => Promise<{
    ran: boolean;
    skipped: boolean;
    reason?: string;
    backupFilePath?: string;
  }>;
  saveSettings?: (settings: Partial<ShopSettings>) => Promise<ShopSettings>;
  saveCustomer?: (
    cust: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<Customer>;
  deleteCustomer?: (
    customerId: string
  ) => Promise<{ ok: boolean; deletedId: string; messageTh: string }>;
  mergeCustomers?: (
    primaryCustomerId: string,
    duplicateCustomerIds: string[]
  ) => Promise<{ ok: boolean; primaryCustomer: Customer; deletedIds: string[]; messageTh: string }>;
  getCustomers?: () => Promise<Customer[]>;
  getPurchaseVatRecords?: () => Promise<PurchaseVatRecord[]>;
  getAuditLogs?: () => Promise<AuditLogRecord[]>;
  getGpuDiagnostics?: () => Promise<{
    hardwareAccelerationDisabled: boolean;
    gpuFeatureStatus: Record<string, string> | null;
    memory: { rssMb: number; heapUsedMb: number; heapTotalMb: number };
  }>;
  queryDocumentsPage?: (query: {
    limit?: number;
    offset?: number;
    status?: string;
    isDeleted?: boolean;
    taxPeriod?: string;
    documentType?: string;
  }) => Promise<{
    items: FinancialDocument[];
    totalCount: number;
    grandTotalSatang: number;
    vatAmountSatang: number;
  }>;
  getMasterSuggestions?: (category?: MasterSuggestionCategory) => Promise<MasterSuggestion[]>;
  saveMasterSuggestion?: (input: SaveSuggestionInput) => Promise<SuggestionMutationResult>;
  renameMasterSuggestion?: (
    id: string,
    newValue: string,
    parentBrand?: string
  ) => Promise<SuggestionMutationResult>;
  deleteMasterSuggestion?: (
    id: string
  ) => Promise<{ ok: boolean; deletedId: string; messageTh: string }>;
  mergeMasterSuggestions?: (
    sourceId: string,
    targetId: string
  ) => Promise<SuggestionMutationResult>;
  saveDraftDocument?: (
    doc: FinancialDocument,
    options?: DocumentEditOptions
  ) => Promise<FinancialDocument>;
  deleteDraftDocument?: (
    docId: string
  ) => Promise<{ ok: boolean; deletedId: string; messageTh: string }>;
  createDocument?: (
    payload: Omit<
      FinancialDocument,
      'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'
    >,
    status?: string,
    options?: ReplaceDocumentOptions
  ) => Promise<FinancialDocument>;
  verifyDocument?: (
    docId: string
  ) => Promise<{ exists: boolean; id?: string; documentNumber?: string; status?: string; isDeleted?: boolean }>;
  cancelDocument?: (
    docId: string,
    reason: string,
    detail?: string
  ) => Promise<{ ok: boolean } & Partial<FinancialDocument>>;
  softDeleteDocument?: (docId: string, reason: string) => Promise<FinancialDocument>;
  restoreDocument?: (docId: string, reason: string) => Promise<FinancialDocument>;
  bulkCancelDocuments?: (
    docIds: string[],
    reason: string,
    detail?: string
  ) => Promise<BulkDocumentActionResult>;
  bulkSoftDeleteDocuments?: (
    docIds: string[],
    reason: string
  ) => Promise<BulkDocumentActionResult>;
  bulkRestoreDocuments?: (
    docIds: string[],
    reason: string
  ) => Promise<BulkDocumentActionResult>;
  recordDocumentAuditEvent?: (input: {
    documentId: string;
    documentNumber?: string;
    action: DocumentAuditAction;
    reason?: string;
    details?: string;
    previousValues?: Record<string, unknown> | null;
    newValues?: Record<string, unknown> | null;
    relatedDocumentId?: string;
  }) => Promise<AuditLogRecord>;
  savePurchaseVatRecord?: (
    record: Omit<PurchaseVatRecord, 'id' | 'createdAt'> & { id?: string }
  ) => Promise<PurchaseVatRecord>;
  runIntegrityCheck?: () => Promise<{ ok: boolean; messageTh: string; checkedAt: string }>;
  reconcileSequences?: () => Promise<SequenceRecord[]>;
  restoreBackupJson?: (jsonContent: string) => Promise<{ ok: boolean }>;
  clearAllData?: () => Promise<ElectronInitialStatePayload>;
  printDocument?: (payload: {
    htmlContent: string;
    printLayout?: PrintLayoutMode;
  }) => Promise<{ ok: boolean; error?: string }>;
  saveDocumentPdf?: (payload: {
    docNo: string;
    issueDate: string;
    relativePath: string;
    printLayout?: PrintLayoutMode;
    htmlContent?: string;
    pdfBytesBase64?: string;
    returnPdfBytes?: boolean;
    overwrite?: boolean;
  }) => Promise<{
    ok: boolean;
    savedPath?: string;
    preservedExisting?: boolean;
    pdfBytesBase64?: string;
    error?: string;
  }>;
  renderHtmlToPdf?: (payload: {
    htmlContent: string;
    defaultFileName?: string;
    relativePath?: string;
    printLayout?: PrintLayoutMode;
    landscape?: boolean;
    pageSize?: 'A4' | 'A5';
    saveAsDialog?: boolean;
    returnPdfBytes?: boolean;
  }) => Promise<{
    ok: boolean;
    savedPath?: string;
    canceled?: boolean;
    pdfBytesBase64?: string;
    error?: string;
  }>;
  saveBinaryFile?: (payload: {
    defaultFileName: string;
    relativePath?: string;
    bytesBase64: string;
    filters?: Array<{ name: string; extensions: string[] }>;
    saveAsDialog?: boolean;
  }) => Promise<{
    ok: boolean;
    savedPath?: string;
    canceled?: boolean;
    error?: string;
  }>;
  readAttachmentFile?: (relativePath: string) => Promise<{
    ok: boolean;
    exists: boolean;
    fileName?: string;
    bytesBase64?: string;
    sizeBytes?: number;
    error?: string;
  }>;
  checkFileExists?: (relativePath: string) => Promise<{
    ok: boolean;
    exists: boolean;
    fullPath?: string;
    sizeBytes?: number;
  }>;
  openPath?: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;
  showItemInFolder?: (targetPath: string) => Promise<{ ok: boolean; error?: string }>;
  runBackupNow?: () => Promise<{ ok: boolean; backupFilePath?: string }>;
  selectFolder?: () => Promise<string | null>;
  verifyUpdatePackage?: (
    filePath: string,
    signatureBase64?: string
  ) => Promise<{
    valid: boolean;
    version?: string;
    sha256?: string;
    signingConfigured?: boolean;
    reason?: string;
  }>;
  getHealthReport?: () => Promise<SystemHealthReport>;
  getRollbackCandidates?: () => Promise<RollbackCandidate[]>;
  checkGithubRelease?: (repoSlug: string) => Promise<Record<string, unknown>>;
  restartApp?: () => Promise<{ ok: boolean }>;
}

export function getElectronBridge(): MinitaxElectronBridge | null {
  if (typeof window === 'undefined') return null;
  const api = (
    window as unknown as { minitaxElectronAPI?: MinitaxElectronBridge }
  ).minitaxElectronAPI;
  return api || null;
}

export function isElectronDesktop(): boolean {
  return Boolean(getElectronBridge());
}

/**
 * Production Electron Desktop Repository
 * Communicates strictly with the Electron Main Process SQLite (`MiniTax/Data/minitax.db`)
 * via contextBridge IPC (`window.minitaxElectronAPI`) without silent localStorage fallback.
 */
export function createElectronRepository() {
  const bridge = getElectronBridge();

  return {
    async getRuntimeInfo() {
      if (!bridge?.getRuntimeInfo) return null;
      return await bridge.getRuntimeInfo();
    },

    async loadStartupSnapshot(): Promise<ElectronInitialStatePayload | null> {
      if (bridge?.loadStartupSnapshot) {
        return await bridge.loadStartupSnapshot();
      }
      if (!bridge?.loadInitialState) return null;
      return await bridge.loadInitialState();
    },

    async loadInitialState(): Promise<ElectronInitialStatePayload | null> {
      if (!bridge?.loadInitialState) return null;
      return await bridge.loadInitialState();
    },

    async reportDashboardReady() {
      if (!bridge?.reportDashboardReady) return null;
      return await bridge.reportDashboardReady();
    },

    async runBackgroundMaintenance() {
      if (!bridge?.runBackgroundMaintenance) {
        return { ran: false, skipped: true, reason: 'unavailable' };
      }
      return await bridge.runBackgroundMaintenance();
    },

    async saveSettings(settings: Partial<ShopSettings>) {
      if (!bridge?.saveSettings) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับบันทึกการตั้งค่า');
      }
      return await bridge.saveSettings(settings);
    },

    async saveCustomer(
      cust: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
    ): Promise<Customer> {
      if (!bridge?.saveCustomer) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับบันทึกลูกค้า');
      }
      return await bridge.saveCustomer(cust);
    },

    async deleteCustomer(customerId: string) {
      if (!bridge?.deleteCustomer) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับลบลูกค้า');
      }
      return await bridge.deleteCustomer(customerId);
    },

    async mergeCustomers(primaryCustomerId: string, duplicateCustomerIds: string[]) {
      if (!bridge?.mergeCustomers) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับรวมข้อมูลลูกค้า');
      }
      return await bridge.mergeCustomers(primaryCustomerId, duplicateCustomerIds);
    },

    async getCustomers(): Promise<Customer[]> {
      if (!bridge?.getCustomers) return [];
      return await bridge.getCustomers();
    },

    async getPurchaseVatRecords(): Promise<PurchaseVatRecord[]> {
      if (!bridge?.getPurchaseVatRecords) return [];
      return await bridge.getPurchaseVatRecords();
    },

    async getAuditLogs(): Promise<AuditLogRecord[]> {
      if (!bridge?.getAuditLogs) return [];
      return await bridge.getAuditLogs();
    },

    async getGpuDiagnostics() {
      if (!bridge?.getGpuDiagnostics) return null;
      return await bridge.getGpuDiagnostics();
    },

    async queryDocumentsPage(query: {
      limit?: number;
      offset?: number;
      status?: string;
      isDeleted?: boolean;
      taxPeriod?: string;
      documentType?: string;
    }) {
      if (!bridge?.queryDocumentsPage) return null;
      return await bridge.queryDocumentsPage(query);
    },

    async getMasterSuggestions(category?: MasterSuggestionCategory) {
      if (!bridge?.getMasterSuggestions) return [];
      return await bridge.getMasterSuggestions(category);
    },

    async saveMasterSuggestion(input: SaveSuggestionInput) {
      if (!bridge?.saveMasterSuggestion) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับบันทึกข้อมูลแนะนำ');
      }
      return await bridge.saveMasterSuggestion(input);
    },

    async renameMasterSuggestion(id: string, newValue: string, parentBrand?: string) {
      if (!bridge?.renameMasterSuggestion) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับแก้ไขข้อมูลแนะนำ');
      }
      return await bridge.renameMasterSuggestion(id, newValue, parentBrand);
    },

    async deleteMasterSuggestion(id: string) {
      if (!bridge?.deleteMasterSuggestion) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับลบข้อมูลแนะนำ');
      }
      return await bridge.deleteMasterSuggestion(id);
    },

    async mergeMasterSuggestions(sourceId: string, targetId: string) {
      if (!bridge?.mergeMasterSuggestions) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับรวมข้อมูลแนะนำ');
      }
      return await bridge.mergeMasterSuggestions(sourceId, targetId);
    },

    async saveDraftDocument(
      doc: FinancialDocument,
      options?: DocumentEditOptions
    ): Promise<FinancialDocument> {
      if (!bridge?.saveDraftDocument) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับบันทึกฉบับร่าง');
      }
      return await bridge.saveDraftDocument(doc, options);
    },

    async deleteDraftDocument(docId: string) {
      if (!bridge?.deleteDraftDocument) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับลบฉบับร่าง');
      }
      return await bridge.deleteDraftDocument(docId);
    },

    async createDocument(
      payload: Omit<
        FinancialDocument,
        'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'
      >,
      options?: ReplaceDocumentOptions
    ): Promise<FinancialDocument | null> {
      if (!bridge?.createDocument) return null;
      return await bridge.createDocument(payload, 'ISSUED', options);
    },

    async verifyDocument(docId: string) {
      if (!bridge?.verifyDocument) return { exists: false };
      return await bridge.verifyDocument(docId);
    },

    async printDocument(payload: { htmlContent: string; printLayout?: PrintLayoutMode }) {
      if (!bridge?.printDocument) {
        return { ok: false, error: 'ไม่พบตัวเชื่อมต่อการพิมพ์ของ Desktop' };
      }
      return await bridge.printDocument(payload);
    },

    async cancelDocument(docId: string, reason: string, detail?: string) {
      if (!bridge?.cancelDocument) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับยกเลิกเอกสาร');
      }
      return await bridge.cancelDocument(docId, reason, detail);
    },

    async softDeleteDocument(docId: string, reason: string): Promise<FinancialDocument> {
      if (!bridge?.softDeleteDocument) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับลบเอกสาร');
      }
      return await bridge.softDeleteDocument(docId, reason);
    },

    async restoreDocument(docId: string, reason: string): Promise<FinancialDocument> {
      if (!bridge?.restoreDocument) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับกู้คืนเอกสาร');
      }
      return await bridge.restoreDocument(docId, reason);
    },

    async bulkCancelDocuments(docIds: string[], reason: string, detail?: string) {
      if (!bridge?.bulkCancelDocuments) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับยกเลิกหลายเอกสาร');
      }
      return await bridge.bulkCancelDocuments(docIds, reason, detail);
    },

    async bulkSoftDeleteDocuments(docIds: string[], reason: string) {
      if (!bridge?.bulkSoftDeleteDocuments) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับลบหลายเอกสาร');
      }
      return await bridge.bulkSoftDeleteDocuments(docIds, reason);
    },

    async bulkRestoreDocuments(docIds: string[], reason: string) {
      if (!bridge?.bulkRestoreDocuments) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับกู้คืนหลายเอกสาร');
      }
      return await bridge.bulkRestoreDocuments(docIds, reason);
    },

    async recordDocumentAuditEvent(input: {
      documentId: string;
      documentNumber?: string;
      action: DocumentAuditAction;
      reason?: string;
      details?: string;
      previousValues?: Record<string, unknown> | null;
      newValues?: Record<string, unknown> | null;
      relatedDocumentId?: string;
    }) {
      if (!bridge?.recordDocumentAuditEvent) return null;
      return await bridge.recordDocumentAuditEvent(input);
    },

    async savePurchaseVatRecord(
      record: Omit<PurchaseVatRecord, 'id' | 'createdAt'> & { id?: string }
    ): Promise<PurchaseVatRecord> {
      if (!bridge?.savePurchaseVatRecord) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับบันทึกภาษีซื้อ');
      }
      return await bridge.savePurchaseVatRecord(record);
    },

    async runIntegrityCheck() {
      if (!bridge?.runIntegrityCheck) {
        return {
          ok: false,
          messageTh: 'ไม่พบตัวเชื่อมต่อการตรวจสอบความสมบูรณ์ SQLite',
          checkedAt: new Date().toISOString(),
        };
      }
      return await bridge.runIntegrityCheck();
    },

    async reconcileSequences() {
      if (!bridge?.reconcileSequences) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับซิงค์เลขรันเอกสาร');
      }
      return await bridge.reconcileSequences();
    },

    async restoreBackupJson(jsonContent: string) {
      if (!bridge?.restoreBackupJson) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับกู้คืนข้อมูล');
      }
      return await bridge.restoreBackupJson(jsonContent);
    },

    async clearAllData() {
      if (!bridge?.clearAllData) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite');
      }
      return await bridge.clearAllData();
    },

    async runBackupNow() {
      if (!bridge?.runBackupNow) return null;
      return await bridge.runBackupNow();
    },

    async getHealthReport() {
      if (!bridge?.getHealthReport) return null;
      return await bridge.getHealthReport();
    },

    async getRollbackCandidates() {
      if (!bridge?.getRollbackCandidates) return [];
      return await bridge.getRollbackCandidates();
    },

    async checkGithubRelease(repoSlug: string) {
      if (!bridge?.checkGithubRelease) return null;
      return await bridge.checkGithubRelease(repoSlug);
    },

    async restartApp() {
      if (!bridge?.restartApp) return null;
      return await bridge.restartApp();
    },
  };
}
