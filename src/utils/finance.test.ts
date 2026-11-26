import test from 'node:test';
import assert from 'node:assert/strict';
import {
  aggregateSalesAndVatMetrics,
  bahtToSatang,
  calculateDocumentTotals,
  computeDeterministicChecksum,
  computeExpectedManifestSignature,
  formatOfficialDocumentNumber,
  reconcileSequencesWithDocuments,
  satangToThaiBahtText,
  validateDocumentForIssuance,
  verifyOfflineUpdatePackage,
} from './finance';
import { DocumentItemInput, FinancialDocument, ShopSettings, UpdateManifest } from '../types/minitax';

const mockSettings: ShopSettings = {
  shopName: 'สยามโมบาย เซ็นเตอร์',
  legalName: 'บริษัท สยามโมบาย เซ็นเตอร์ จำกัด',
  address: '128/45 ถนนพญาไท แขวงทุ่งพญาไท เขตราชเทวี กรุงเทพมหานคร 10400',
  taxId: '0105564012345',
  branchType: 'HEAD_OFFICE',
  branchCode: '00000',
  phone: '02-123-4567',
  email: 'info@siammobile.local',
  isVatRegistered: true,
  vatEffectiveDate: '2022-01-01',
  defaultVatRate: 7,
  defaultPricingMode: 'INCLUSIVE',
  canIssueAbbreviatedTaxInvoice: true,
  numberingMode: 'ANNUAL',
  digitLength: 6,
  numberingScope: '',
  prefixes: {
    TAX: 'TAX',
    STAX: 'STAX',
    REC: 'REC',
    TR: 'TR',
    CN: 'CN',
    DN: 'DN',
  },
  dataDirectory: 'MiniTax/UserData/Profiles/Default',
  backupDirectory: 'MiniTax/Backup',
  backupDestinationType: 'EXTERNAL_HDD',
  autoBackupEnabled: true,
  autoBackupFrequency: 'DAILY',
  autoBackupTime: '18:00',
  backupOnExit: true,
  retentionDailyDays: 30,
  retentionWeeklyWeeks: 12,
  retentionMonthlyMonths: 12,
  encryptBackups: false,
  paperSize: 'A4',
  orientation: 'PORTRAIT',
  defaultCopies: 2,
  printerName: 'เครื่องพิมพ์เริ่มต้น (A4 Laser/Inkjet)',
  showLogoOnDocument: true,
  showSignatureBlocks: true,
  showImeiOnDocument: true,
  templateFooterNote: 'สินค้าซื้อแล้วไม่รับเปลี่ยนหรือคืน ยกเว้นอยู่ในเงื่อนไขการรับประกันศูนย์',
  theme: 'light',
  firstTimeSetupCompleted: true,
};

test('VAT-inclusive calculation matches specification example (19,900.00 THB -> Tax Base 18,598.13, VAT 1,301.87)', () => {
  const items: DocumentItemInput[] = [
    {
      id: 'item-1',
      category: 'โทรศัพท์มือถือ',
      description: 'สมาร์ทโฟน 5G 256GB',
      quantity: 1,
      unitPriceSatang: bahtToSatang(19900),
      discountSatang: 0,
      taxTreatment: 'STANDARD',
      vatRate: 7,
      devices: [],
    },
  ];

  const totals = calculateDocumentTotals(items, 'INCLUSIVE', 0);
  assert.equal(totals.grandTotalSatang, 1990000);
  assert.equal(totals.standardTaxBaseSatang, 1859813);
  assert.equal(totals.vatAmountSatang, 130187);
  assert.equal(totals.thaiAmountInWords, 'หนึ่งหมื่นเก้าพันเก้าร้อยบาทถ้วน');
});

test('VAT-exclusive calculation with item and document discounts', () => {
  const items: DocumentItemInput[] = [
    {
      id: 'item-1',
      category: 'โทรศัพท์มือถือ',
      description: 'แท็บเล็ต รุ่นโปร',
      quantity: 2,
      unitPriceSatang: bahtToSatang(10000),
      discountSatang: bahtToSatang(1000), // line after item discount = 19,000
      taxTreatment: 'STANDARD',
      vatRate: 7,
      devices: [],
    },
    {
      id: 'item-2',
      category: 'บริการอื่น ๆ',
      description: 'รายการยกเว้นภาษี',
      quantity: 1,
      unitPriceSatang: bahtToSatang(1000),
      discountSatang: 0,
      taxTreatment: 'EXEMPT',
      vatRate: 0,
      devices: [],
    },
  ];

  // Total after item discounts = 20,000. Document discount = 2,000 (10%)
  // Item 1 net = 17,100 -> VAT 7% = 1,197 -> Total = 18,297
  // Item 2 net = 900 (EXEMPT) -> VAT = 0 -> Total = 900
  const totals = calculateDocumentTotals(items, 'EXCLUSIVE', bahtToSatang(2000));
  assert.equal(totals.standardTaxBaseSatang, bahtToSatang(17100));
  assert.equal(totals.exemptBaseSatang, bahtToSatang(900));
  assert.equal(totals.vatAmountSatang, bahtToSatang(1197));
  assert.equal(totals.grandTotalSatang, bahtToSatang(19197));
});

test('Thai Baht text conversion handles satang and edge cases', () => {
  assert.equal(satangToThaiBahtText(1859813), 'หนึ่งหมื่นแปดพันห้าร้อยเก้าสิบแปดบาทสิบสามสตางค์');
  assert.equal(satangToThaiBahtText(2100), 'ยี่สิบเอ็ดบาทถ้วน');
  assert.equal(satangToThaiBahtText(10100), 'หนึ่งร้อยเอ็ดบาทถ้วน');
  assert.equal(satangToThaiBahtText(0), 'ศูนย์บาทถ้วน');
});

test('Document validation enforces full tax invoice rules and non-VAT shop restrictions', () => {
  const validItem: DocumentItemInput = {
    id: '1',
    category: 'โทรศัพท์มือถือ',
    description: 'iPhone 16',
    quantity: 1,
    unitPriceSatang: 3000000,
    discountSatang: 0,
    taxTreatment: 'STANDARD',
    vatRate: 7,
    devices: [],
  };

  // Missing buyer tax ID on full tax invoice (TAX)
  const res1 = validateDocumentForIssuance({
    documentType: 'TAX',
    settings: mockSettings,
    buyerName: 'บริษัท ลูกค้า จำกัด',
    buyerAddress: 'กรุงเทพฯ',
    buyerTaxId: '12345', // invalid length
    items: [validItem],
    paymentMethod: 'โอนเงิน',
    paidAmountSatang: 3000000,
    grandTotalSatang: 3000000,
  });
  assert.equal(res1.valid, false);

  // Abbreviated tax invoice (STAX) allows empty buyer info
  const res2 = validateDocumentForIssuance({
    documentType: 'STAX',
    settings: mockSettings,
    buyerName: 'ลูกค้าทั่วไป',
    items: [validItem],
    paymentMethod: 'เงินสด',
    paidAmountSatang: 3000000,
    grandTotalSatang: 3000000,
  });
  assert.equal(res2.valid, true);

  // Non-VAT registered business cannot issue TAX
  const nonVatSettings = { ...mockSettings, isVatRegistered: false };
  const res3 = validateDocumentForIssuance({
    documentType: 'TAX',
    settings: nonVatSettings,
    buyerName: 'บริษัท ลูกค้า จำกัด',
    buyerAddress: 'กรุงเทพฯ',
    buyerTaxId: '0105564099999',
    items: [validItem],
    paymentMethod: 'เงินสด',
    paidAmountSatang: 3000000,
    grandTotalSatang: 3000000,
  });
  assert.equal(res3.valid, false);
});

test('Related invoice and receipt sharing the same transactionId are never double-counted', () => {
  const baseDoc = {
    status: 'ISSUED' as const,
    issueDate: '2026-11-10',
    salesDate: '2026-11-10',
    taxDate: '2026-11-10',
    taxPeriod: '2026-11',
    pricingMode: 'INCLUSIVE' as const,
    vatRate: 7,
    sellerSnapshot: {
      shopName: mockSettings.shopName,
      legalName: mockSettings.legalName,
      address: mockSettings.address,
      taxId: mockSettings.taxId,
      branchType: 'HEAD_OFFICE' as const,
      branchCode: '00000',
      phone: '',
      email: '',
    },
    buyerSnapshot: {
      customerType: 'ORGANIZATION' as const,
      name: 'บจก. เอเชียเทค',
      taxId: '0105561001122',
      address: 'กรุงเทพฯ',
      branchType: 'HEAD_OFFICE' as const,
    },
    items: [],
    subtotalSatang: 1070000,
    itemDiscountTotalSatang: 0,
    documentDiscountSatang: 0,
    totalDiscountSatang: 0,
    standardTaxBaseSatang: 1000000,
    zeroRatedBaseSatang: 0,
    exemptBaseSatang: 0,
    taxableAmountSatang: 1000000,
    totalBeforeVatSatang: 1000000,
    vatAmountSatang: 70000,
    grandTotalSatang: 1070000,
    thaiAmountInWords: 'หนึ่งหมื่นเจ็ดร้อยบาทถ้วน',
    templateVersion: '1.0',
    createdAt: '2026-11-10T10:00:00Z',
    updatedAt: '2026-11-10T10:00:00Z',
  };

  // Unpaid TAX invoice issued on credit
  const taxInvoice: FinancialDocument = {
    ...baseDoc,
    id: 'doc-tax-1',
    documentType: 'TAX',
    documentNumber: 'TAX-2569-000001',
    transactionId: 'tx-100',
    countsAsPrimarySale: true,
    recognizesOutputVat: true,
    paymentMethod: 'ขายเชื่อ',
    paidAmountSatang: 0,
    outstandingSatang: 1070000,
  };

  // Follow-up REC receipt for the same transactionId
  const receiptDoc: FinancialDocument = {
    ...baseDoc,
    id: 'doc-rec-1',
    documentType: 'REC',
    documentNumber: 'REC-2569-000001',
    transactionId: 'tx-100',
    countsAsPrimarySale: false,
    recognizesOutputVat: false,
    paymentMethod: 'โอนเงิน',
    paidAmountSatang: 1070000,
    outstandingSatang: 0,
  };

  const metrics = aggregateSalesAndVatMetrics([taxInvoice, receiptDoc]);
  assert.equal(metrics.grossSalesSatang, 1070000);
  assert.equal(metrics.outputVatSatang, 70000);
  assert.equal(metrics.paymentsReceivedSatang, 1070000);
  assert.equal(metrics.outstandingSatang, 0);
});

test('Offline update package verification validates signature, rejects tampering and downgrades', () => {
  const exeChecksum = computeDeterministicChecksum('MiniTax.exe-binary-v1.1.0');
  const manifest: UpdateManifest = {
    packageFormatVersion: '1.0',
    applicationIdentifier: 'com.minitax.lite.mobileshop',
    targetApplicationVersion: '1.1.0',
    minimumSupportedSourceVersion: '1.0.0',
    supportedOs: 'win32-x64',
    supportedArchitecture: 'x64',
    requiredDatabaseSchemaVersion: 1,
    targetDatabaseSchemaVersion: 1,
    releaseDate: '2026-11-26',
    authorizedFilePaths: ['Application/MiniTax.exe'],
    fileChecksums: {
      'Application/MiniTax.exe': exeChecksum,
    },
    migrationRequirements: [],
    releaseNotesTh: 'ปรับปรุงประสิทธิภาพรายงานภาษีหลายปี',
  };

  const validSig = computeExpectedManifestSignature(manifest);

  const checkValid = verifyOfflineUpdatePackage({
    currentAppVersion: '1.0.0',
    currentSchemaVersion: 1,
    manifest,
    signature: validSig,
    actualFileChecksums: { 'Application/MiniTax.exe': exeChecksum },
  });
  assert.equal(checkValid.valid, true);

  // Tampered checksum
  const checkTampered = verifyOfflineUpdatePackage({
    currentAppVersion: '1.0.0',
    currentSchemaVersion: 1,
    manifest,
    signature: validSig,
    actualFileChecksums: { 'Application/MiniTax.exe': 'sha256-sim-tampered' },
  });
  assert.equal(checkTampered.valid, false);

  // Downgrade attempt (current 1.2.0 -> target 1.1.0)
  const checkDowngrade = verifyOfflineUpdatePackage({
    currentAppVersion: '1.2.0',
    currentSchemaVersion: 1,
    manifest,
    signature: validSig,
    actualFileChecksums: { 'Application/MiniTax.exe': exeChecksum },
  });
  assert.equal(checkDowngrade.valid, false);
});

test('Document numbering formatting and sequence reconciliation after backup restore', () => {
  const num = formatOfficialDocumentNumber({
    prefix: 'TR',
    periodKey: '2569',
    sequenceNumber: 15,
    digitLength: 6,
  });
  assert.equal(num, 'TR-2569-000015');

  const reconciled = reconcileSequencesWithDocuments(
    [
      {
        id: 'seq-tr',
        documentType: 'TR',
        periodKey: '2569',
        prefix: 'TR',
        scope: '',
        currentSequence: 5,
        updatedAt: '2026-11-01T00:00:00Z',
      },
    ],
    [{ documentType: 'TR', documentNumber: 'TR-2569-000019', status: 'ISSUED' } as FinancialDocument]
  );
  assert.equal(reconciled[0].currentSequence, 19);
});
