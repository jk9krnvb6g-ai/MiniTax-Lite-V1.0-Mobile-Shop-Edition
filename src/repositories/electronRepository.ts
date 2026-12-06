import {
  AuditLogRecord,
  BackupHistoryItem,
  Customer,
  FinancialDocument,
  PrintLayoutMode,
  PurchaseVatRecord,
  RollbackCandidate,
  SequenceRecord,
  ShopSettings,
  SystemHealthReport,
} from '../types/minitax';

export interface ElectronInitialStatePayload {
  settings: ShopSettings;
  customers: Customer[];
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
  saveDraftDocument?: (doc: FinancialDocument) => Promise<FinancialDocument>;
  createDocument?: (
    payload: Omit<
      FinancialDocument,
      'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'
    >,
    status?: string
  ) => Promise<FinancialDocument>;
  verifyDocument?: (
    docId: string
  ) => Promise<{ exists: boolean; id?: string; documentNumber?: string; status?: string }>;
  cancelDocument?: (docId: string, reason: string) => Promise<{ ok: boolean }>;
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
  }) => Promise<{ ok: boolean; savedPath?: string; pdfBytesBase64?: string; error?: string }>;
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

    async saveDraftDocument(doc: FinancialDocument): Promise<FinancialDocument> {
      if (!bridge?.saveDraftDocument) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับบันทึกฉบับร่าง');
      }
      return await bridge.saveDraftDocument(doc);
    },

    async createDocument(
      payload: Omit<
        FinancialDocument,
        'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'
      >
    ): Promise<FinancialDocument | null> {
      if (!bridge?.createDocument) return null;
      return await bridge.createDocument(payload, 'ISSUED');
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

    async cancelDocument(docId: string, reason: string) {
      if (!bridge?.cancelDocument) {
        throw new Error('ไม่พบตัวเชื่อมต่อฐานข้อมูล SQLite สำหรับยกเลิกเอกสาร');
      }
      return await bridge.cancelDocument(docId, reason);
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
