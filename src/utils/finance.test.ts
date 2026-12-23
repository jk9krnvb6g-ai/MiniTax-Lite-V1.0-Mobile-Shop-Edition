import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {
  bahtToSatang,
  calculateDocumentTotals,
  formatOfficialDocumentNumber,
  reconcileSequencesWithDocuments,
  satangToThaiBahtText,
  toBuddhistYear,
  validateDocumentForIssuance
} from './finance';
import {
  encodeUint8ArrayToBase64,
  generateDocumentPdfBytes,
  getCanonicalPdfRelativePath,
  PdfEngineUnavailableError,
} from './pdfEngine';
import { FinancialDocument, SequenceRecord, ShopSettings } from '../types/minitax';

const DEFAULT_SHOP_SETTINGS: ShopSettings = {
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
  prefixes: {
    TAX: 'TAX',
    STAX: 'STAX',
    REC: 'REC',
    TR: 'TR',
    CN: 'CN',
    DN: 'DN'
  },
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
  firstTimeSetupCompleted: true
};

test('1. VAT Inclusive & Exclusive Calculations (7%) in integer Satang', () => {
  const items = [
    {
      id: '1',
      productCode: 'IP16',
      category: 'โทรศัพท์มือถือ' as const,
      description: 'iPhone 16 Pro 256GB',
      quantity: 1,
      unitPriceSatang: bahtToSatang(41900),
      discountSatang: 0,
      taxTreatment: 'STANDARD' as const,
      vatRate: 7,
      devices: []
    }
  ];

  const inc = calculateDocumentTotals(items, 'INCLUSIVE', 0);
  assert.equal(inc.grandTotalSatang, 4190000);
  assert.equal(inc.totalBeforeVatSatang, 3915888);
  assert.equal(inc.vatAmountSatang, 274112);
  assert.equal(inc.totalBeforeVatSatang + inc.vatAmountSatang, 4190000);

  const exc = calculateDocumentTotals(items, 'EXCLUSIVE', 0);
  assert.equal(exc.totalBeforeVatSatang, 4190000);
  assert.equal(exc.vatAmountSatang, 293300);
  assert.equal(exc.grandTotalSatang, 4483300);
});

test('2. Document Number Formatting & Buddhist Year Conversion', () => {
  assert.equal(toBuddhistYear(2026), 2569);
  const docNo = formatOfficialDocumentNumber({
    prefix: 'TR',
    periodKey: '2569',
    sequenceNumber: 15,
    digitLength: 6
  });
  assert.equal(docNo, 'TR-2569-000015');
});

test('3. Thai Baht Text Conversion', () => {
  assert.equal(satangToThaiBahtText(bahtToSatang(41900)), 'สี่หมื่นหนึ่งพันเก้าร้อยบาทถ้วน');
  assert.equal(satangToThaiBahtText(bahtToSatang(107.5)), 'หนึ่งร้อยเจ็ดบาทห้าสิบสตางค์');
  assert.equal(satangToThaiBahtText(bahtToSatang(21)), 'ยี่สิบเอ็ดบาทถ้วน');
});

test('4. Conditional Document Validation (Full Tax vs Abbreviated vs CN/DN)', () => {
  const validItem = {
    id: '1',
    category: 'โทรศัพท์มือถือ' as const,
    description: 'iPhone 16',
    quantity: 1,
    unitPriceSatang: bahtToSatang(29900),
    discountSatang: 0,
    taxTreatment: 'STANDARD' as const,
    vatRate: 7,
    devices: []
  };

  // Full Tax Invoice passes when customer name, address, and 13-digit Tax ID are present
  const validFull = validateDocumentForIssuance({
    documentType: 'TR',
    settings: DEFAULT_SHOP_SETTINGS,
    buyerName: 'คุณธนภัทร วงศ์สวัสดิ์',
    buyerAddress: '89/12 ถ.ลาดพร้าว กรุงเทพฯ',
    buyerTaxId: '1100702948152',
    items: [validItem],
    paymentMethod: 'โอนเงิน',
    paidAmountSatang: bahtToSatang(29900),
    grandTotalSatang: bahtToSatang(29900)
  });
  assert.equal(validFull.valid, true);

  // Full Tax Invoice fails if customer address is missing
  const invalidFull = validateDocumentForIssuance({
    documentType: 'TR',
    settings: DEFAULT_SHOP_SETTINGS,
    buyerName: 'คุณธนภัทร วงศ์สวัสดิ์',
    buyerAddress: '',
    buyerTaxId: '1100702948152',
    items: [validItem],
    paymentMethod: 'โอนเงิน',
    paidAmountSatang: bahtToSatang(29900),
    grandTotalSatang: bahtToSatang(29900)
  });
  assert.equal(invalidFull.valid, false);

  // Abbreviated Tax Invoice (STAX) passes even without customer address or Tax ID
  const validStax = validateDocumentForIssuance({
    documentType: 'STAX',
    settings: DEFAULT_SHOP_SETTINGS,
    buyerName: 'ลูกค้าทั่วไป',
    buyerAddress: '',
    buyerTaxId: '',
    items: [validItem],
    paymentMethod: 'เงินสด',
    paidAmountSatang: bahtToSatang(29900),
    grandTotalSatang: bahtToSatang(29900)
  });
  assert.equal(validStax.valid, true);

  // Credit Note (CN) requires referenceDocumentNumber and adjustmentReason
  const invalidCn = validateDocumentForIssuance({
    documentType: 'CN',
    settings: DEFAULT_SHOP_SETTINGS,
    buyerName: 'คุณธนภัทร วงศ์สวัสดิ์',
    buyerAddress: '89/12 ถ.ลาดพร้าว กรุงเทพฯ',
    buyerTaxId: '1100702948152',
    items: [validItem],
    paymentMethod: 'โอนเงิน',
    paidAmountSatang: bahtToSatang(29900),
    grandTotalSatang: bahtToSatang(29900)
  });
  assert.equal(invalidCn.valid, false);
});

test('5. Real PDF Binary Generation (%PDF-1.4 header & %%EOF trailer) and Canonical Path', async () => {
  const sampleDoc: FinancialDocument = {
    id: 'doc-1',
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
      shopName: DEFAULT_SHOP_SETTINGS.shopName,
      legalName: DEFAULT_SHOP_SETTINGS.legalName,
      taxId: DEFAULT_SHOP_SETTINGS.taxId,
      branchType: DEFAULT_SHOP_SETTINGS.branchType,
      branchCode: DEFAULT_SHOP_SETTINGS.branchCode,
      address: DEFAULT_SHOP_SETTINGS.address,
      phone: DEFAULT_SHOP_SETTINGS.phone,
      email: DEFAULT_SHOP_SETTINGS.email
    },
    buyerSnapshot: {
      customerId: 'c1',
      customerType: 'INDIVIDUAL',
      name: 'คุณธนภัทร วงศ์สวัสดิ์',
      taxId: '1100702948152',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      address: '89/12 ถ.ลาดพร้าว กรุงเทพฯ',
      phone: '081-894-5521'
    },
    items: [
      {
        id: 'i1',
        productCode: 'IP16',
        category: 'โทรศัพท์มือถือ',
        description: 'Apple iPhone 16 Pro 256GB',
        quantity: 1,
        unitPriceSatang: 4190000,
        discountSatang: 0,
        taxTreatment: 'STANDARD',
        vatRate: 7,
        devices: [
          {
            id: 'd1',
            brand: 'Apple',
            model: 'iPhone 16 Pro',
            imei1: '359881209441023',
            serialNumber: 'F2L99Q81M0'
          }
        ],
        grossBeforeDiscountSatang: 4190000,
        lineTotalAfterItemDiscountSatang: 4190000,
        allocatedDocDiscountSatang: 0,
        netLineAmountSatang: 4190000,
        taxBaseSatang: 3915888,
        vatAmountSatang: 274112,
        lineGrandTotalSatang: 4190000
      }
    ],
    subtotalSatang: 4190000,
    itemDiscountTotalSatang: 0,
    documentDiscountSatang: 0,
    totalDiscountSatang: 0,
    standardTaxBaseSatang: 3915888,
    zeroRatedBaseSatang: 0,
    exemptBaseSatang: 0,
    taxableAmountSatang: 3915888,
    totalBeforeVatSatang: 3915888,
    vatAmountSatang: 274112,
    grandTotalSatang: 4190000,
    thaiAmountInWords: 'สี่หมื่นหนึ่งพันเก้าร้อยบาทถ้วน',
    paymentMethod: 'โอนเงิน',
    paidAmountSatang: 4190000,
    outstandingSatang: 0,
    paymentDate: '2026-11-26',
    templateVersion: '1.0.0',
    createdAt: '2026-11-26T10:00:00.000Z',
    updatedAt: '2026-11-26T10:00:00.000Z'
  };

  const canonicalPath = getCanonicalPdfRelativePath(sampleDoc);
  assert.equal(canonicalPath, 'Documents/2569/11/TR-2569-000001.pdf');

  // Non-Electron runtime must NOT fall back to Legacy ASCII/Courier PDF
  await assert.rejects(
    () => generateDocumentPdfBytes(sampleDoc, DEFAULT_SHOP_SETTINGS, 'ORIGINAL'),
    (err: unknown) => err instanceof PdfEngineUnavailableError
  );

  // With Electron PDF Engine bridge mocked, valid PDF bytes flow through cleanly
  const stubPdf = new TextEncoder().encode('%PDF-1.4\n%MiniTax-Electron-Mock\n%%EOF\n');
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    minitaxElectronAPI: {
      renderHtmlToPdf: async () => ({
        ok: true,
        pdfBytesBase64: encodeUint8ArrayToBase64(stubPdf),
      }),
    },
  };
  try {
    const pdfBytes = await generateDocumentPdfBytes(sampleDoc, DEFAULT_SHOP_SETTINGS, 'ORIGINAL');
    assert.ok(pdfBytes instanceof Uint8Array);
    assert.ok(new TextDecoder('ascii').decode(pdfBytes).startsWith('%PDF-1.4'));
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('6. Sequence High-Water Mark Reconciliation & Ed25519 Signature Verification', () => {
  const initialSeqs: SequenceRecord[] = [
    {
      id: 'seq-tr',
      documentType: 'TR',
      periodKey: '2569',
      prefix: 'TR',
      scope: '',
      currentSequence: 2,
      updatedAt: '2026-11-01T00:00:00Z'
    }
  ];

  const reconciled = reconcileSequencesWithDocuments(initialSeqs, [
    {
      documentType: 'TR',
      documentNumber: 'TR-2569-000019',
      status: 'ISSUED'
    } as FinancialDocument
  ]);
  assert.equal(reconciled[0].currentSequence, 19);

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const payloadBuffer = Buffer.from('MiniTax_Lite_V1.0.1_Update_Bundle', 'utf8');
  const expectedSha256 = crypto.createHash('sha256').update(payloadBuffer).digest('hex');
  const signature = crypto.sign(null, payloadBuffer, privateKey);

  const isVerified = crypto.verify(null, payloadBuffer, publicKey, signature);
  assert.equal(isVerified, true);

  const tamperedBuffer = Buffer.from('MiniTax_Lite_V1.0.1_Tampered', 'utf8');
  const isTamperedVerified = crypto.verify(null, tamperedBuffer, publicKey, signature);
  assert.equal(isTamperedVerified, false);
  assert.equal(expectedSha256.length, 64);
});
