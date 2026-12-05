import test from 'node:test';
import assert from 'node:assert/strict';
import { validateDocumentForIssuance } from './finance';
import {
  buildIssuanceConfirmationSummary,
  buildIssuanceSuccessNotification,
  createCleanIssuanceFormState,
  createImmutableDocumentSnapshot,
  executeSaveAndPrintPipeline,
  getTodayLocalIsoDate,
  PRINT_FAILED_AFTER_SAVE_MESSAGE,
} from './issuanceWorkflow';
import { FinancialDocument, SequenceRecord, ShopSettings } from '../types/minitax';

const TEST_SHOP_SETTINGS: ShopSettings = {
  shopName: 'สยามโมบาย เซ็นเตอร์',
  legalName: 'บริษัท สยามโมบาย เซ็นเตอร์ จำกัด',
  address: '128/45 ถนนพญาไท แขวงทุ่งพญาไท เขตราชเทวี กรุงเทพมหานคร 10400',
  taxId: '0105564009876',
  branchType: 'HEAD_OFFICE',
  branchCode: '00000',
  phone: '02-000-1234',
  email: 'account@siammobile.local',
  isVatRegistered: true,
  vatEffectiveDate: '2022-01-01',
  defaultVatRate: 7,
  defaultPricingMode: 'INCLUSIVE',
  canIssueAbbreviatedTaxInvoice: true,
  numberingMode: 'ANNUAL',
  digitLength: 6,
  numberingScope: '',
  prefixes: { TR: 'TR', TAX: 'TAX', STAX: 'STAX', REC: 'REC', CN: 'CN', DN: 'DN' },
  dataDirectory: 'MiniTax/Data',
  backupDirectory: 'MiniTax/Backup',
  backupDestinationType: 'EXTERNAL_HDD',
  autoBackupEnabled: true,
  autoBackupFrequency: 'DAILY',
  autoBackupTime: '18:00',
  backupOnExit: true,
  retentionDailyDays: 14,
  retentionWeeklyWeeks: 8,
  retentionMonthlyMonths: 12,
  encryptBackups: false,
  paperSize: 'A4',
  orientation: 'PORTRAIT',
  printLayout: 'A4_PORTRAIT_ORIGINAL_AND_COPY',
  defaultCopies: 2,
  printerName: 'A4 Printer',
  showLogoOnDocument: true,
  showSignatureBlocks: true,
  showImeiOnDocument: true,
  templateFooterNote: '',
  trustedUpdateRepo: 'jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition',
  theme: 'light',
  firstTimeSetupCompleted: true,
};

function installMemoryLocalStorage() {
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (key: string) => (store.has(key) ? store.get(key)! : null),
    setItem: (key: string, value: string) => {
      store.set(key, String(value));
    },
    removeItem: (key: string) => {
      store.delete(key);
    },
    clear: () => {
      store.clear();
    },
    key: (index: number) => Array.from(store.keys())[index] ?? null,
    get length() {
      return store.size;
    },
  };
  Object.defineProperty(globalThis, 'localStorage', {
    value: mockStorage,
    configurable: true,
    writable: true,
  });
  return mockStorage;
}

test('1. Validation returns structured DOM fieldId & Thai labels in top-to-bottom order', () => {
  const res = validateDocumentForIssuance({
    documentType: 'TR',
    settings: TEST_SHOP_SETTINGS,
    buyerName: '',
    buyerAddress: '',
    buyerTaxId: '123',
    items: [
      {
        id: 'i1',
        category: 'โทรศัพท์มือถือ',
        description: '',
        unit: 'เครื่อง',
        quantity: 1,
        unitPriceSatang: 2990000,
        discountSatang: 0,
        taxTreatment: 'STANDARD',
        vatRate: 7,
        devices: [],
      },
    ],
    paymentMethod: 'ขายเชื่อ',
    paidAmountSatang: 0,
    grandTotalSatang: 2990000,
  });

  assert.equal(res.valid, false);
  assert.deepEqual(
    res.fieldIssues.map((f) => f.fieldId),
    [
      'customer-name-input',
      'customer-address-input',
      'customer-taxid-input',
      'item-desc-0',
      'payment-method-section',
      'payment-method-section',
    ]
  );
  assert.equal(res.fieldIssues[0].fieldLabelTh, 'ชื่อลูกค้า / บริษัท');
});

test('2. Confirmation summary includes contractNumber when present and hides when empty', () => {
  const withContract = buildIssuanceConfirmationSummary({
    documentType: 'TR',
    buyerName: 'คุณกิตติชัย',
    contractNumber: '000459',
    itemCount: 2,
    beforeVatSatang: 1000000,
    vatSatang: 70000,
    grandTotalSatang: 1070000,
    paymentMethod: 'โอนเงิน',
    paidAmountSatang: 1070000,
  });

  assert.equal(withContract.documentTypeLabel, 'ใบกำกับภาษี / ใบเสร็จรับเงิน');
  assert.equal(withContract.contractNumber, '000459');
  assert.equal(withContract.itemCount, 2);
  assert.equal(withContract.paymentSummaryText, 'โอนเงิน · ชำระครบแล้ว');

  const withoutContract = buildIssuanceConfirmationSummary({
    documentType: 'TAX',
    buyerName: 'บริษัท สมาร์ทโฟน จำกัด',
    contractNumber: '   ',
    itemCount: 1,
    beforeVatSatang: 100000,
    vatSatang: 7000,
    grandTotalSatang: 107000,
    paymentMethod: 'ขายเชื่อ',
    paidAmountSatang: 0,
  });

  assert.equal(withoutContract.contractNumber, null);
  assert.match(withoutContract.paymentSummaryText, /ขายเชื่อ · ยังไม่ชำระ/);
});

test('3. Save-and-Print pipeline executes Validate/Save->Verify->PDF->Print and handles print failure without duplicate doc', async () => {
  const sampleSaved: FinancialDocument = {
    id: 'doc-save-1',
    documentNumber: 'TR-2569-000001',
    documentType: 'TR',
    status: 'ISSUED',
    transactionId: 'tx-1',
    countsAsPrimarySale: true,
    recognizesOutputVat: true,
    issueDate: '2026-11-26',
    salesDate: '2026-11-26',
    taxDate: '2026-11-26',
    taxPeriod: '2026-11',
    pricingMode: 'INCLUSIVE',
    vatRate: 7,
    sellerSnapshot: {
      shopName: TEST_SHOP_SETTINGS.shopName,
      legalName: TEST_SHOP_SETTINGS.legalName,
      taxId: TEST_SHOP_SETTINGS.taxId,
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      address: TEST_SHOP_SETTINGS.address,
      phone: TEST_SHOP_SETTINGS.phone,
      email: TEST_SHOP_SETTINGS.email,
    },
    buyerSnapshot: {
      customerType: 'INDIVIDUAL',
      name: 'คุณลูกค้า ทดสอบ',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
    },
    items: [],
    subtotalSatang: 100000,
    itemDiscountTotalSatang: 0,
    documentDiscountSatang: 0,
    totalDiscountSatang: 0,
    standardTaxBaseSatang: 93458,
    zeroRatedBaseSatang: 0,
    exemptBaseSatang: 0,
    taxableAmountSatang: 93458,
    totalBeforeVatSatang: 93458,
    vatAmountSatang: 6542,
    grandTotalSatang: 100000,
    thaiAmountInWords: 'หนึ่งพันบาทถ้วน',
    paymentMethod: 'เงินสด',
    paidAmountSatang: 100000,
    outstandingSatang: 0,
    templateVersion: '1.0.0',
    createdAt: '2026-11-26T10:00:00.000Z',
    updatedAt: '2026-11-26T10:00:00.000Z',
  };

  // Case A: Full Save + PDF + Print order
  const stages: string[] = [];
  const okResult = await executeSaveAndPrintPipeline({
    shouldPrint: true,
    onStageChange: (s) => stages.push(s),
    saveDocument: async () => sampleSaved,
    verifySaved: async () => true,
    generatePdf: async () => new Uint8Array(200),
    invokePrint: async () => ({ ok: true }),
  });
  assert.equal(okResult.status, 'SAVED_AND_PRINTED');
  assert.deepEqual(stages, ['SAVING', 'VERIFYING', 'GENERATING_PDF', 'PRINTING']);

  // Case B: Save succeeds, Print fails -> returns SAVED_PRINT_FAILED with exact Thai guidance
  const printFailResult = await executeSaveAndPrintPipeline({
    shouldPrint: true,
    saveDocument: async () => sampleSaved,
    verifySaved: async () => true,
    generatePdf: async () => new Uint8Array(200),
    invokePrint: async () => ({ ok: false, error: 'Printer offline' }),
  });
  assert.equal(printFailResult.status, 'SAVED_PRINT_FAILED');
  assert.equal(printFailResult.document.documentNumber, 'TR-2569-000001');
  assert.equal(printFailResult.warningMessage, PRINT_FAILED_AFTER_SAVE_MESSAGE);

  // Case C: Verification fails -> throws explicit error and never reaches PDF/Print
  let pdfCalled = false;
  await assert.rejects(
    () =>
      executeSaveAndPrintPipeline({
        shouldPrint: true,
        saveDocument: async () => sampleSaved,
        verifySaved: async () => false,
        generatePdf: async () => {
          pdfCalled = true;
          return new Uint8Array(200);
        },
      }),
    /ไม่สามารถยืนยันการบันทึกเอกสาร/
  );
  assert.equal(pdfCalled, false);
});

test('4. Repository idempotencyKey prevents duplicate documents & sequence increment on repeated clicks', async () => {
  installMemoryLocalStorage();
  const { repository } = await import('../repositories/browserRepository');
  repository.clearAllData();

  const payload: Omit<
    FinancialDocument,
    'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'
  > = {
    idempotencyKey: 'idem-test-double-click-001',
    documentType: 'TR',
    transactionId: 'tx-idem-1',
    countsAsPrimarySale: true,
    recognizesOutputVat: true,
    issueDate: '2026-11-26',
    salesDate: '2026-11-26',
    taxDate: '2026-11-26',
    taxPeriod: '2026-11',
    pricingMode: 'INCLUSIVE',
    vatRate: 7,
    sellerSnapshot: {
      shopName: TEST_SHOP_SETTINGS.shopName,
      legalName: TEST_SHOP_SETTINGS.legalName,
      taxId: TEST_SHOP_SETTINGS.taxId,
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      address: TEST_SHOP_SETTINGS.address,
      phone: TEST_SHOP_SETTINGS.phone,
      email: TEST_SHOP_SETTINGS.email,
    },
    buyerSnapshot: {
      customerType: 'INDIVIDUAL',
      name: 'คุณทดลอง ป้องกันซ้ำ',
      taxId: '1100702948152',
      address: '99 ถ.สุขุมวิท กรุงเทพฯ',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
    },
    contractNumber: '000889',
    items: [],
    subtotalSatang: 500000,
    itemDiscountTotalSatang: 0,
    documentDiscountSatang: 0,
    totalDiscountSatang: 0,
    standardTaxBaseSatang: 467290,
    zeroRatedBaseSatang: 0,
    exemptBaseSatang: 0,
    taxableAmountSatang: 467290,
    totalBeforeVatSatang: 467290,
    vatAmountSatang: 32710,
    grandTotalSatang: 500000,
    thaiAmountInWords: 'ห้าพันบาทถ้วน',
    paymentMethod: 'เงินสด',
    paidAmountSatang: 500000,
    outstandingSatang: 0,
    templateVersion: '1.0.0',
  };

  const first = repository.issueDocument(payload);
  const second = repository.issueDocument(payload);

  assert.equal(first.id, second.id);
  assert.equal(first.documentNumber, second.documentNumber);
  assert.equal(repository.getDocuments().length, 1);

  const trSeq = repository
    .getSequences()
    .find((s: SequenceRecord) => s.documentType === 'TR');
  assert.equal(trSeq?.currentSequence, 1);
});

test('5. Immutable document snapshot prevents subsequent form resets or source mutations from affecting preview/PDF', async () => {
  const mutableDoc: FinancialDocument = {
    id: 'doc-snap-1',
    documentNumber: 'TAX-2569-000010',
    documentType: 'TAX',
    status: 'ISSUED',
    transactionId: 'tx-snap-1',
    countsAsPrimarySale: true,
    recognizesOutputVat: true,
    issueDate: '2026-12-04',
    salesDate: '2026-12-04',
    taxDate: '2026-12-04',
    taxPeriod: '2026-12',
    pricingMode: 'INCLUSIVE',
    vatRate: 7,
    contractNumber: '0009988',
    sellerSnapshot: {
      shopName: TEST_SHOP_SETTINGS.shopName,
      legalName: TEST_SHOP_SETTINGS.legalName,
      taxId: TEST_SHOP_SETTINGS.taxId,
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      address: TEST_SHOP_SETTINGS.address,
      phone: TEST_SHOP_SETTINGS.phone,
      email: TEST_SHOP_SETTINGS.email,
    },
    buyerSnapshot: {
      customerType: 'INDIVIDUAL',
      name: 'คุณวิชัย พร้อมเพรียง',
      taxId: '1100400891234',
      address: '88 ถ.ลาดพร้าว กทม.',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
    },
    items: [
      {
        id: 'line-1',
        category: 'โทรศัพท์มือถือ',
        description: 'iPhone 16 Pro 256GB',
        quantity: 1,
        unitPriceSatang: 3990000,
        discountSatang: 0,
        taxTreatment: 'STANDARD',
        vatRate: 7,
        devices: [{ id: 'd1', imei1: '356789012345678' }],
        grossBeforeDiscountSatang: 3990000,
        lineTotalAfterItemDiscountSatang: 3990000,
        allocatedDocDiscountSatang: 0,
        netLineAmountSatang: 3990000,
        taxBaseSatang: 3728972,
        vatAmountSatang: 261028,
        lineGrandTotalSatang: 3990000,
      },
    ],
    subtotalSatang: 3990000,
    itemDiscountTotalSatang: 0,
    documentDiscountSatang: 0,
    totalDiscountSatang: 0,
    standardTaxBaseSatang: 3728972,
    zeroRatedBaseSatang: 0,
    exemptBaseSatang: 0,
    taxableAmountSatang: 3728972,
    totalBeforeVatSatang: 3728972,
    vatAmountSatang: 261028,
    grandTotalSatang: 3990000,
    thaiAmountInWords: 'สามหมื่นเก้าพันเก้าร้อยบาทถ้วน',
    paymentMethod: 'โอนเงิน',
    paidAmountSatang: 3990000,
    outstandingSatang: 0,
    templateVersion: '1.1.0',
    createdAt: '2026-12-04T10:00:00.000Z',
    updatedAt: '2026-12-04T10:00:00.000Z',
  };

  const result = await executeSaveAndPrintPipeline({
    shouldPrint: false,
    saveDocument: async () => mutableDoc,
    verifySaved: async () => true,
  });

  // Mutate original source object to simulate external state changes/resets
  mutableDoc.buyerSnapshot.name = '';
  mutableDoc.contractNumber = null;
  mutableDoc.items.length = 0;

  assert.equal(result.document.buyerSnapshot.name, 'คุณวิชัย พร้อมเพรียง');
  assert.equal(result.document.contractNumber, '0009988');
  assert.equal(result.document.items.length, 1);
  assert.equal(Object.isFrozen(result.document), true);
  assert.equal(Object.isFrozen(result.document.buyerSnapshot), true);
  assert.equal(Object.isFrozen(result.document.items), true);

  const manualSnap = createImmutableDocumentSnapshot(result.document);
  assert.equal(manualSnap.documentNumber, 'TAX-2569-000010');
});

test('6. Auto-reset clean form clears customer/items/contract/payment while preserving docType/pricingMode and outputs ready notification', () => {
  const fixedNow = new Date(2026, 11, 4, 14, 30, 0); // 2026-12-04 local
  assert.equal(getTodayLocalIsoDate(fixedNow), '2026-12-04');

  const resetTax = createCleanIssuanceFormState({
    settings: TEST_SHOP_SETTINGS,
    preservedDocumentType: 'TAX',
    preservedPricingMode: 'EXCLUSIVE',
    now: fixedNow,
  });

  assert.equal(resetTax.documentType, 'TAX');
  assert.equal(resetTax.pricingMode, 'EXCLUSIVE');
  assert.equal(resetTax.issueDate, '2026-12-04');
  assert.equal(resetTax.contractNumber, '');
  assert.equal(resetTax.selectedCustomerId, '');
  assert.equal(resetTax.customerSearchText, '');
  assert.equal(resetTax.buyerName, '');
  assert.equal(resetTax.buyerTaxId, '');
  assert.equal(resetTax.buyerAddress, '');
  assert.equal(resetTax.buyerPhone, '');
  assert.equal(resetTax.customerType, 'INDIVIDUAL');
  assert.equal(resetTax.buyerBranchType, 'HEAD_OFFICE');
  assert.equal(resetTax.buyerBranchCode, '00000');
  assert.equal(resetTax.documentDiscountBahtStr, '0');
  assert.equal(resetTax.paymentMethod, 'เงินสด');
  assert.equal(resetTax.isUnpaidOrPartial, false);
  assert.equal(resetTax.customPaidBahtStr, '');
  assert.equal(resetTax.showAdvancedPaymentAndVat, false);
  assert.equal(resetTax.notes, '');
  assert.equal(resetTax.defaultItem.quantity, 1);
  assert.equal(resetTax.defaultItem.unitPriceSatang, 0);
  assert.equal(resetTax.defaultItem.discountSatang, 0);
  assert.equal(resetTax.defaultItem.devices.length, 0);

  // CN/DN should revert to clean normal bill (TR) after issuance
  const resetAfterCn = createCleanIssuanceFormState({
    settings: TEST_SHOP_SETTINGS,
    preservedDocumentType: 'CN',
    now: fixedNow,
  });
  assert.equal(resetAfterCn.documentType, 'TR');

  const notifSaved = buildIssuanceSuccessNotification(
    {
      documentNumber: 'TAX-2569-000010',
      grandTotalSatang: 3990000,
    } as FinancialDocument,
    'SAVED'
  );
  assert.match(notifSaved.title, /ออกเอกสารสำเร็จ/);
  assert.match(notifSaved.title, /TAX-2569-000010/);
  assert.match(notifSaved.description, /พร้อมออกเอกสารรายการถัดไป/);

  const notifPrinted = buildIssuanceSuccessNotification(
    {
      documentNumber: 'TAX-2569-000011',
      grandTotalSatang: 1000000,
    } as FinancialDocument,
    'SAVED_AND_PRINTED'
  );
  assert.match(notifPrinted.description, /ออกเอกสารสำเร็จ/);
  assert.match(notifPrinted.description, /TAX-2569-000011/);
  assert.match(notifPrinted.description, /พร้อมออกเอกสารรายการถัดไป/);
});
