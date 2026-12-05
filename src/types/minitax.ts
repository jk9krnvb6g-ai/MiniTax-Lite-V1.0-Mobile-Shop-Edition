export type DocumentType = 'TAX' | 'STAX' | 'REC' | 'TR' | 'CN' | 'DN';

export type DocumentStatus = 'DRAFT' | 'ISSUED' | 'CANCELLED' | 'REPLACED';

export type PricingMode = 'INCLUSIVE' | 'EXCLUSIVE';

export type TaxTreatment = 'STANDARD' | 'ZERO_RATED' | 'EXEMPT';

export type CustomerType = 'INDIVIDUAL' | 'ORGANIZATION';

export type BranchType = 'HEAD_OFFICE' | 'BRANCH';

export type ProductCategory =
  | 'โทรศัพท์มือถือ'
  | 'แท็บเล็ต'
  | 'อุปกรณ์เสริม'
  | 'อะไหล่'
  | 'บริการซ่อม'
  | 'บริการอื่น ๆ';

export type PaymentMethod =
  | 'เงินสด'
  | 'โอนเงิน'
  | 'QR Code'
  | 'บัตรเครดิต'
  | 'ผ่อนชำระ'
  | 'ขายเชื่อ'
  | 'อื่น ๆ'
  | 'ยังไม่ระบุ';

export type NumberingMode = 'ANNUAL' | 'MONTHLY' | 'CONTINUOUS';

export type DeductibilityStatus = 'DEDUCTIBLE' | 'NON_DEDUCTIBLE' | 'PARTIAL';

export type PrintLayoutMode =
  | 'A4_PORTRAIT_ORIGINAL_AND_COPY'
  | 'A4_PORTRAIT_TOP'
  | 'A4_PORTRAIT_BOTTOM'
  | 'A4_PORTRAIT'
  | 'A4_PORTRAIT_TWO_DOCS_PER_SHEET'
  | 'A5_LANDSCAPE'
  | 'A4_LANDSCAPE_LEFT'
  | 'A4_LANDSCAPE_RIGHT'
  | 'A4_LANDSCAPE_ORIGINAL_AND_COPY'
  | 'A5_PORTRAIT';

export type HealthStatusLevel = 'HEALTHY' | 'NEEDS_CHECK' | 'UNAVAILABLE';

export interface HealthCheckItem {
  id: string;
  labelTh: string;
  status: HealthStatusLevel;
  detailTh: string;
}

export interface SystemHealthReport {
  overallStatus: HealthStatusLevel;
  overallLabelTh: 'ระบบทำงานปกติ' | 'มีรายการที่ต้องตรวจสอบ' | 'ไม่สามารถใช้งานได้';
  checkedAt: string;
  applicationVersion: string;
  schemaVersion: number;
  databaseLocation: string;
  availableDiskSpaceBytes: number | null;
  latestBackupAt: string | null;
  pendingRecovery: boolean;
  items: HealthCheckItem[];
}

export interface RollbackCandidate {
  id: string;
  version: string;
  backupDate: string;
  schemaVersion: number;
  backupPath: string;
  compatibleWithCurrentDb: boolean;
  compatibilityMessageTh: string;
}

export interface ShopSettings {
  shopName: string;
  legalName: string;
  address: string;
  taxId: string;
  branchType: BranchType;
  branchCode: string;
  phone: string;
  email: string;
  logoDataUrl?: string;
  isVatRegistered: boolean;
  vatEffectiveDate: string;
  defaultVatRate: number; // e.g. 7
  defaultPricingMode: PricingMode;
  canIssueAbbreviatedTaxInvoice: boolean;
  numberingMode: NumberingMode;
  digitLength: number;
  numberingScope: string; // e.g. 'POS-01' or ''
  prefixes: Record<DocumentType, string>;
  dataDirectory: string;
  backupDirectory: string;
  backupDestinationType:
    | 'LOCAL_DISK'
    | 'SEPARATE_DISK'
    | 'EXTERNAL_HDD'
    | 'USB_STORAGE'
    | 'NETWORK_SHARE'
    | 'NAS'
    | 'GOOGLE_DRIVE_SYNC'
    | 'ONEDRIVE_SYNC'
    | 'DROPBOX_SYNC';
  autoBackupEnabled: boolean;
  autoBackupFrequency: 'DAILY' | 'WEEKLY' | 'MONTHLY';
  autoBackupTime: string; // '18:00'
  backupOnExit: boolean;
  retentionDailyDays: number;
  retentionWeeklyWeeks: number;
  retentionMonthlyMonths: number;
  encryptBackups: boolean;
  paperSize: 'A4' | 'A5';
  orientation: 'PORTRAIT' | 'LANDSCAPE';
  printLayout: PrintLayoutMode;
  defaultCopies: number;
  printerName: string;
  showLogoOnDocument: boolean;
  showSignatureBlocks: boolean;
  showImeiOnDocument: boolean;
  templateFooterNote: string;
  trustedUpdateRepo: string;
  theme: 'light' | 'dark';
  firstTimeSetupCompleted: boolean;
}

export interface Customer {
  id: string;
  customerType: CustomerType;
  name: string;
  companyName?: string;
  taxId?: string;
  address?: string;
  branchType: BranchType;
  branchCode?: string;
  phone?: string;
  email?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface DeviceIdentifier {
  id: string;
  imei1?: string;
  imei2?: string;
  serialNumber?: string;
  brand?: string;
  model?: string;
  storageCapacity?: string;
  ram?: string;
  color?: string;
  condition?: 'NEW' | 'USED';
  warrantyPeriod?: string;
  warrantyExpireDate?: string;
  notes?: string;
}

export interface DocumentItemInput {
  id: string;
  productCode?: string;
  category: ProductCategory;
  description: string;
  unit?: string;
  quantity: number;
  unitPriceSatang: number;
  discountSatang: number;
  taxTreatment: TaxTreatment;
  vatRate: number;
  devices: DeviceIdentifier[];
}

export interface CalculatedDocumentItem extends DocumentItemInput {
  grossBeforeDiscountSatang: number;
  lineTotalAfterItemDiscountSatang: number;
  allocatedDocDiscountSatang: number;
  netLineAmountSatang: number;
  taxBaseSatang: number;
  vatAmountSatang: number;
  lineGrandTotalSatang: number;
}

export interface CalculatedDocumentTotals {
  items: CalculatedDocumentItem[];
  subtotalSatang: number;
  itemDiscountTotalSatang: number;
  documentDiscountSatang: number;
  totalDiscountSatang: number;
  standardTaxBaseSatang: number;
  standardVatSatang: number;
  zeroRatedBaseSatang: number;
  exemptBaseSatang: number;
  taxableAmountSatang: number; // standardTaxBase + zeroRatedBase
  totalBeforeVatSatang: number; // standardTaxBase + zeroRatedBase + exemptBase
  vatAmountSatang: number;
  grandTotalSatang: number;
  thaiAmountInWords: string;
}

export interface SellerSnapshot {
  shopName: string;
  legalName: string;
  address: string;
  taxId: string;
  branchType: BranchType;
  branchCode: string;
  phone: string;
  email: string;
  logoDataUrl?: string;
}

export interface BuyerSnapshot {
  customerId?: string;
  customerType: CustomerType;
  name: string;
  companyName?: string;
  taxId?: string;
  address?: string;
  branchType: BranchType;
  branchCode?: string;
  phone?: string;
  email?: string;
}

export interface PaymentRecord {
  id: string;
  transactionId: string;
  documentId?: string;
  paymentDate: string;
  amountSatang: number;
  method: PaymentMethod;
  reference?: string;
}

export interface FinancialDocument {
  id: string;
  idempotencyKey?: string;
  documentType: DocumentType;
  documentNumber: string; // e.g. TAX-2569-000001 or DRAFT-...
  status: DocumentStatus;
  transactionId: string; // Stable sale transaction reference to prevent double counting
  countsAsPrimarySale: boolean; // True for original sale doc; false for follow-up receipt or replacement full tax invoice
  recognizesOutputVat: boolean; // True when this document recognizes output VAT
  issueDate: string; // ISO YYYY-MM-DD
  salesDate: string; // ISO YYYY-MM-DD
  taxDate: string; // ISO YYYY-MM-DD
  taxPeriod: string; // YYYY-MM (Gregorian)
  pricingMode: PricingMode;
  vatRate: number;
  sellerSnapshot: SellerSnapshot;
  buyerSnapshot: BuyerSnapshot;
  contractNumber?: string | null; // Optional contract number, preserves leading zeros, nullable TEXT in SQLite
  items: CalculatedDocumentItem[];
  subtotalSatang: number;
  itemDiscountTotalSatang: number;
  documentDiscountSatang: number;
  totalDiscountSatang: number;
  standardTaxBaseSatang: number;
  zeroRatedBaseSatang: number;
  exemptBaseSatang: number;
  taxableAmountSatang: number;
  totalBeforeVatSatang: number;
  vatAmountSatang: number;
  grandTotalSatang: number;
  thaiAmountInWords: string;
  paymentMethod: PaymentMethod;
  paidAmountSatang: number;
  outstandingSatang: number;
  paymentDate?: string;
  paymentReference?: string;
  // Credit / Debit Note or Replacement references
  referenceDocumentId?: string;
  referenceDocumentNumber?: string;
  referenceDocumentDate?: string;
  adjustmentReason?: string;
  originalAmountSatang?: number;
  correctedAmountSatang?: number;
  differenceAmountSatang?: number;
  // Cancellation info
  cancelledAt?: string;
  cancellationReason?: string;
  replacedByDocumentId?: string;
  replacedByDocumentNumber?: string;
  notes?: string;
  templateVersion: string;
  archivedPdfPath?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseVatAttachment {
  id: string;
  fileName: string;
  fileType: 'PDF' | 'IMAGE' | 'OTHER';
  relativePath: string;
  checksum: string;
  sizeBytes: number;
  uploadedAt: string;
}

export interface PurchaseVatRecord {
  id: string;
  invoiceDate: string; // ISO YYYY-MM-DD
  receiveDate: string; // ISO YYYY-MM-DD
  taxPeriod: string; // YYYY-MM
  invoiceNumber: string;
  supplierName: string;
  supplierTaxId: string;
  branchType: BranchType;
  branchCode: string;
  taxableAmountSatang: number;
  vatAmountSatang: number;
  totalAmountSatang: number;
  deductibilityStatus: DeductibilityStatus;
  deductibleVatSatang: number;
  nonDeductibleVatSatang: number;
  adjustmentReference?: string;
  notes?: string;
  attachments: PurchaseVatAttachment[];
  createdAt: string;
}

export interface SequenceRecord {
  id: string;
  documentType: DocumentType;
  periodKey: string; // e.g. '2569' or '2569-11' or 'ALL'
  prefix: string;
  scope: string;
  currentSequence: number;
  updatedAt: string;
}

export interface AuditLogRecord {
  id: string;
  action: string;
  entityType: 'DOCUMENT' | 'CUSTOMER' | 'PURCHASE_VAT' | 'SETTINGS' | 'BACKUP' | 'RESTORE' | 'UPDATE' | 'DATABASE';
  entityId: string;
  timestamp: string;
  details: string;
}

export interface DatabaseProfileInfo {
  id: string;
  name: string;
  shopName: string;
  dbFilename: string;
  dbPath: string;
  sizeBytes: number;
  schemaVersion: number;
  applicationVersion: string;
  totalDocuments: number;
  totalCustomers: number;
  earliestDocumentDate: string | null;
  latestDocumentDate: string | null;
  lastBackupAt: string | null;
  healthStatus: 'HEALTHY' | 'NEEDS_CHECK' | 'LOCKED' | 'ERROR';
  requiresNumberingReconciliation: boolean;
}

export interface BackupManifest {
  backupFormatVersion: string;
  applicationVersion: string;
  databaseSchemaVersion: number;
  databaseUuid: string;
  profileId: string;
  shopName: string;
  createdAt: string;
  documentCount: number;
  customerCount: number;
  purchaseVatCount: number;
  files: Array<{
    path: string;
    checksum: string;
    sizeBytes: number;
  }>;
}

export interface BackupHistoryItem {
  id: string;
  fileName: string;
  destinationPath: string;
  destinationType: ShopSettings['backupDestinationType'];
  createdAt: string;
  sizeBytes: number;
  status: 'SUCCESS' | 'FAILED';
  triggerType: 'MANUAL' | 'SCHEDULED_DAILY' | 'SCHEDULED_WEEKLY' | 'SCHEDULED_MONTHLY' | 'CATCH_UP' | 'PRE_UPDATE' | 'PRE_MIGRATION' | 'PRE_RESTORE';
  verified: boolean;
  isProtected: boolean;
  isEncrypted: boolean;
  documentCount: number;
  customerCount: number;
  failureReason?: string;
  manifest: BackupManifest;
}

export interface UpdateManifest {
  packageFormatVersion: string;
  applicationIdentifier: 'com.minitax.lite.mobileshop';
  targetApplicationVersion: string;
  minimumSupportedSourceVersion: string;
  supportedOs: 'win32-x64';
  supportedArchitecture: 'x64';
  requiredDatabaseSchemaVersion: number;
  targetDatabaseSchemaVersion: number;
  releaseDate: string;
  authorizedFilePaths: string[];
  fileChecksums: Record<string, string>;
  migrationRequirements: string[];
  releaseNotesTh: string;
}

export interface UpdateHistoryItem {
  id: string;
  fromVersion: string;
  toVersion: string;
  sourceType?: 'GITHUB_RELEASE' | 'LOCAL_ZIP';
  packageName: string;
  executedAt: string;
  status: 'COMMITTED' | 'ROLLED_BACK' | 'FAILED_VALIDATION';
  preUpdateBackupId?: string;
  messageTh: string;
}

export interface IMiniTaxRepository {
  getEnvironmentMode(): 'DEVELOPMENT_BROWSER' | 'PRODUCTION_ELECTRON';
  getApplicationVersion(): string;
  getSchemaVersion(): number;
  getSettings(): ShopSettings;
  saveSettings(settings: Partial<ShopSettings>): ShopSettings;
  getCustomers(): Customer[];
  saveCustomer(customer: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }): Customer;
  getDocuments(): FinancialDocument[];
  saveDraftDocument(doc: FinancialDocument): FinancialDocument;
  issueDocument(doc: Omit<FinancialDocument, 'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'> & { id?: string }): FinancialDocument;
  cancelDocument(documentId: string, reason: string): FinancialDocument;
  getPurchaseVatRecords(): PurchaseVatRecord[];
  savePurchaseVatRecord(record: Omit<PurchaseVatRecord, 'id' | 'createdAt'> & { id?: string }): PurchaseVatRecord;
  getSequences(): SequenceRecord[];
  reconcileSequences(): SequenceRecord[];
  getAuditLogs(): AuditLogRecord[];
  getProfiles(): DatabaseProfileInfo[];
  getActiveProfile(): DatabaseProfileInfo;
  switchProfile(profileId: string): DatabaseProfileInfo;
  createProfile(name: string, shopName: string): DatabaseProfileInfo;
  runIntegrityCheck(): { ok: boolean; messageTh: string; checkedAt: string };
  getHealthReport(diskSpaceBytes?: number | null): SystemHealthReport;
  getBackupHistory(): BackupHistoryItem[];
  createBackup(triggerType: BackupHistoryItem['triggerType'], protect?: boolean): BackupHistoryItem;
  toggleBackupProtection(backupId: string): BackupHistoryItem[];
  getUpdateHistory(): UpdateHistoryItem[];
  recordUpdateAttempt(item: Omit<UpdateHistoryItem, 'id' | 'executedAt'>): UpdateHistoryItem;
  getRollbackCandidates(): RollbackCandidate[];
  exportFullJsonState(): string;
  importFullJsonState(jsonContent: string, targetProfileMode: 'CURRENT' | 'NEW_PROFILE', newProfileName?: string): DatabaseProfileInfo;
  clearAllData(): void;
}
