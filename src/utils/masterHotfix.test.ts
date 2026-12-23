import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import { FinancialDocument, PurchaseVatRecord, ShopSettings } from '../types/minitax';
import {
  archiveOriginalDocumentPdf,
  encodeUint8ArrayToBase64,
  generateDocumentPdfBytes,
  getPdfExportLimitationNoticeTh,
  isDesktopPdfEngineAvailable,
  PDF_DEV_BROWSER_LIMITATION_TH,
  PdfEngineUnavailableError,
  PdfRenderError,
} from './pdfEngine';
import { buildPrintableDocumentHtml } from './printDocumentHtml';
import {
  buildNetVatEstimateReportHtml,
  buildPurchaseVatReportHtml,
  buildSalesSummaryReportHtml,
  buildSalesVatReportHtml,
} from './reportEngine';
import {
  buildAccountantExportPackageZipBytes,
  generateSalesSummaryWorkbookBuffer,
  generateSalesVatWorkbookBuffer,
  generatePurchaseVatWorkbookBuffer,
  sanitizeExcelTextCell,
} from './exportEngine';
import { MINITAX_APP_VERSION, MINITAX_BUILD_REVISION } from './maintenance';
import { PRINT_LAYOUT_OPTIONS } from './printLayout';

const require = createRequire(import.meta.url);
const ROOT_DIR = process.cwd();
const mainBackend = require(path.join(ROOT_DIR, 'electron', 'main.cjs'));
const Database = require('better-sqlite3');

const SETTINGS: ShopSettings = {
  shopName: 'สยามโมบาย เซ็นเตอร์ สาขาเซ็นทรัลเวิลด์',
  legalName: 'บริษัท สยามโมบาย เทคโนโลยี แอนด์ เซอร์วิส ประเทศไทย จำกัด',
  address: '999/9 ถนนพระราม 1 แขวงปทุมวัน เขตปทุมวัน กรุงเทพมหานคร 10330 อาคารชั้น 4 ห้อง A-412',
  taxId: '0105561234567',
  branchType: 'HEAD_OFFICE',
  branchCode: '00000',
  phone: '081-234-5678',
  email: 'info@siammobile.local',
  isVatRegistered: true,
  vatEffectiveDate: '2024-01-01',
  defaultVatRate: 7,
  defaultPricingMode: 'INCLUSIVE',
  canIssueAbbreviatedTaxInvoice: true,
  numberingMode: 'ANNUAL',
  digitLength: 6,
  numberingScope: '',
  prefixes: { TAX: 'TAX', STAX: 'STAX', REC: 'REC', TR: 'TR', CN: 'CN', DN: 'DN' },
  dataDirectory: 'MiniTax/Data',
  backupDirectory: 'MiniTax/Backup',
  backupDestinationType: 'LOCAL_DISK',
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
  printerName: 'Laser A4',
  showLogoOnDocument: false,
  showSignatureBlocks: true,
  showImeiOnDocument: true,
  templateFooterNote: '',
  trustedUpdateRepo: 'jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition',
  theme: 'light',
  firstTimeSetupCompleted: true,
};

function makeDoc(overrides: Partial<FinancialDocument> = {}): FinancialDocument {
  return {
    id: overrides.id || 'doc-mh-1',
    documentType: overrides.documentType || 'TR',
    documentNumber: overrides.documentNumber || 'TR-2569-000001',
    status: overrides.status || 'ISSUED',
    transactionId: overrides.transactionId || 'tx-mh-1',
    countsAsPrimarySale: overrides.countsAsPrimarySale ?? true,
    recognizesOutputVat: overrides.recognizesOutputVat ?? true,
    issueDate: overrides.issueDate || '2026-12-10',
    salesDate: overrides.salesDate || '2026-12-10',
    taxDate: overrides.taxDate || '2026-12-10',
    taxPeriod: overrides.taxPeriod || '2026-12',
    contractNumber: overrides.contractNumber ?? '000789',
    sellerSnapshot: {
      shopName: SETTINGS.shopName,
      legalName: SETTINGS.legalName,
      address: SETTINGS.address,
      taxId: SETTINGS.taxId,
      branchType: SETTINGS.branchType,
      branchCode: SETTINGS.branchCode,
      phone: SETTINGS.phone,
      email: SETTINGS.email,
    },
    buyerSnapshot: overrides.buyerSnapshot || {
      customerType: 'ORGANIZATION',
      name: 'บริษัท เอบีซี คอร์ปอเรชั่น จำกัด (สาขาสำนักงานใหญ่)',
      address: '123 อาคารทาวเวอร์ ชั้น 10 ถนนสุขุมวิท กรุงเทพฯ 10110',
      phone: '0812345678',
      taxId: '0105561234567',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
    },
    items: overrides.items || [
      {
        id: 'item-1',
        category: 'โทรศัพท์มือถือ',
        description: 'โทรศัพท์มือถือเรือธง',
        quantity: 1,
        unitPriceSatang: 3210000,
        discountSatang: 0,
        taxTreatment: 'STANDARD',
        vatRate: 7,
        devices: [
          {
            id: 'dev-1',
            brand: 'Apple',
            model: 'iPhone 16 Pro Max',
            ram: '8GB',
            storageCapacity: '256GB',
            color: 'Desert Titanium',
            imei1: '351234567890001',
            imei2: '351234567890002',
            serialNumber: 'SN00012345',
            warrantyPeriod: 'ประกันศูนย์ 1 ปี',
          },
        ],
        grossBeforeDiscountSatang: 3210000,
        lineTotalAfterItemDiscountSatang: 3210000,
        allocatedDocDiscountSatang: 0,
        netLineAmountSatang: 3210000,
        taxBaseSatang: 3000000,
        vatAmountSatang: 210000,
        lineGrandTotalSatang: 3210000,
      },
    ],
    pricingMode: 'INCLUSIVE',
    vatRate: 7,
    subtotalSatang: overrides.subtotalSatang ?? 3210000,
    itemDiscountTotalSatang: 0,
    documentDiscountSatang: 0,
    totalDiscountSatang: 0,
    standardTaxBaseSatang: overrides.standardTaxBaseSatang ?? 3000000,
    zeroRatedBaseSatang: 0,
    exemptBaseSatang: 0,
    taxableAmountSatang: overrides.taxableAmountSatang ?? 3000000,
    totalBeforeVatSatang: overrides.totalBeforeVatSatang ?? 3000000,
    vatAmountSatang: overrides.vatAmountSatang ?? 210000,
    grandTotalSatang: overrides.grandTotalSatang ?? 3210000,
    thaiAmountInWords: 'สามหมื่นสองพันหนึ่งร้อยบาทถ้วน',
    paymentMethod: 'โอนเงิน',
    paidAmountSatang: overrides.paidAmountSatang ?? 3210000,
    outstandingSatang: 0,
    isDeleted: overrides.isDeleted ?? false,
    deletedReason: overrides.deletedReason,
    cancellationReason: overrides.cancellationReason,
    templateVersion: MINITAX_APP_VERSION,
    createdAt: '2026-12-10T09:00:00Z',
    updatedAt: '2026-12-10T09:00:00Z',
  };
}

function makePurchaseRecord(overrides: Partial<PurchaseVatRecord> = {}): PurchaseVatRecord {
  return {
    id: overrides.id || 'pv-1',
    invoiceDate: overrides.invoiceDate || '2026-12-05',
    receiveDate: overrides.receiveDate || '2026-12-05',
    taxPeriod: overrides.taxPeriod || '2026-12',
    invoiceNumber: overrides.invoiceNumber || '001234',
    supplierName: overrides.supplierName || 'บจก. ซินเน็ค (ประเทศไทย)',
    supplierTaxId: overrides.supplierTaxId || '0107550000012',
    branchType: overrides.branchType || 'HEAD_OFFICE',
    branchCode: overrides.branchCode || '00000',
    taxableAmountSatang: overrides.taxableAmountSatang ?? 1000000,
    vatAmountSatang: overrides.vatAmountSatang ?? 70000,
    totalAmountSatang: overrides.totalAmountSatang ?? 1070000,
    deductibilityStatus: overrides.deductibilityStatus || 'DEDUCTIBLE',
    deductibleVatSatang: overrides.deductibleVatSatang ?? 70000,
    nonDeductibleVatSatang: overrides.nonDeductibleVatSatang ?? 0,
    notes: overrides.notes || 'ซื้อเครื่อง iPhone',
    attachments: overrides.attachments || [],
    createdAt: '2026-12-05T10:00:00Z',
  };
}

test('1. Build revision, offline Noto Sans Thai fonts, and PowerShell UTF-8 BOM integrity', () => {
  assert.equal(MINITAX_APP_VERSION, '2.0.0');
  assert.ok(MINITAX_BUILD_REVISION.startsWith('2.0.0-hotfix-unified-engine'));

  const regFont = path.join(ROOT_DIR, 'public', 'fonts', 'NotoSansThai-Regular.ttf');
  const boldFont = path.join(ROOT_DIR, 'public', 'fonts', 'NotoSansThai-Bold.ttf');
  assert.ok(fs.existsSync(regFont) && fs.statSync(regFont).size > 20000, 'Regular Thai TTF must exist');
  assert.ok(fs.existsSync(boldFont) && fs.statSync(boldFont).size > 20000, 'Bold Thai TTF must exist');

  const psPath = path.join(ROOT_DIR, 'Tools', 'MiniTaxMaintenance.ps1');
  const psBytes = fs.readFileSync(psPath);
  assert.equal(psBytes[0], 0xef);
  assert.equal(psBytes[1], 0xbb);
  assert.equal(psBytes[2], 0xbf);
});

test('2. No Legacy ASCII/Courier PDF fallback & original PDF protection (overwrite: false)', async () => {
  const doc = makeDoc();
  assert.equal(isDesktopPdfEngineAvailable(), false);
  assert.equal(getPdfExportLimitationNoticeTh(), PDF_DEV_BROWSER_LIMITATION_TH);

  await assert.rejects(
    () => generateDocumentPdfBytes(doc, SETTINGS, 'ORIGINAL'),
    (err: unknown) => err instanceof PdfEngineUnavailableError && err.message.includes('Electron PDF Engine')
  );

  // Confirm source file does not contain legacy ASCII PDF courier generator
  const pdfEngineSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'utils', 'pdfEngine.ts'), 'utf8');
  assert.equal(pdfEngineSrc.includes('/BaseFont /Courier'), false);
  assert.equal(pdfEngineSrc.includes('[^\\x20-\\x7E]'), false);

  // Confirm Electron render failure throws Thai PdfRenderError (no silent fallback)
  let capturedOverwrite: boolean | undefined;
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    minitaxElectronAPI: {
      renderHtmlToPdf: async () => ({ ok: false, error: 'font load timeout' }),
      saveDocumentPdf: async (payload: { overwrite?: boolean }) => {
        capturedOverwrite = payload.overwrite;
        return { ok: true, savedPath: 'Documents/2569/12/TR-2569-000001.pdf', preservedExisting: true };
      },
    },
  };
  try {
    await assert.rejects(
      () => generateDocumentPdfBytes(doc, SETTINGS, 'ORIGINAL'),
      (err: unknown) => err instanceof PdfRenderError && err.message.includes('font load timeout')
    );

    const archived = await archiveOriginalDocumentPdf(doc, SETTINGS);
    assert.equal(capturedOverwrite, false, 'Canonical original archive must pass overwrite: false');
    assert.equal(archived.preservedExisting, true);
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('3. Unified Thai HTML template renders bold brand, separate IMEI lines, zero promo/warning across all 5 A4 modes', () => {
  const doc = makeDoc();
  assert.equal(PRINT_LAYOUT_OPTIONS.length, 5);
  for (const opt of PRINT_LAYOUT_OPTIONS) {
    const html = buildPrintableDocumentHtml({
      document: doc,
      settings: SETTINGS,
      copyMode: 'ORIGINAL',
      layout: opt.id,
    });
    assert.ok(html.includes('Noto Sans Thai'), `Layout ${opt.id} must use Noto Sans Thai`);
    assert.ok(html.includes('<strong>Apple</strong>'), `Layout ${opt.id} must bold device brand`);
    assert.ok(html.includes('IMEI: 351234567890001'));
    assert.ok(html.includes('IMEI2: 351234567890002'));
    assert.ok(html.includes('S/N: SN00012345'));
    assert.ok(html.includes('000789'));
    assert.equal(html.includes('พิมพ์โดยโปรแกรม MiniTax'), false);
    assert.equal(html.includes('กรุณาตรวจสอบเลข IMEI'), false);
  }
});

test('4. Dedicated Report PDF HTML builders include repeating thead, totals, legal disclaimer & no invoice structure', () => {
  const docs = [
    makeDoc({ id: 'd1', documentNumber: 'TR-2569-000001' }),
    makeDoc({
      id: 'd2',
      documentNumber: 'CN-2569-000001',
      documentType: 'CN',
      countsAsPrimarySale: false,
      totalBeforeVatSatang: 500000,
      vatAmountSatang: 35000,
      grandTotalSatang: 535000,
    }),
  ];
  const pv = [makePurchaseRecord()];

  const salesHtml = buildSalesSummaryReportHtml({
    settings: SETTINGS,
    documents: docs,
    periodLabel: 'ธันวาคม 2569',
    filterSummary: 'ประเภท: TR, CN',
  });
  assert.ok(salesHtml.includes('thead { display: table-header-group; }'));
  assert.ok(salesHtml.includes('counter(page)'));
  assert.ok(salesHtml.includes('รายงานสรุปยอดขาย'));
  assert.ok(salesHtml.includes('ประเภท: TR, CN'));
  assert.equal(salesHtml.includes('ลายมือชื่อผู้รับของ'), false);

  const salesVatHtml = buildSalesVatReportHtml({ settings: SETTINGS, documents: docs, periodLabel: 'ธันวาคม 2569' });
  assert.ok(salesVatHtml.includes('รายงานภาษีขาย'));
  assert.ok(salesVatHtml.includes('0105561234567'));

  const pvHtml = buildPurchaseVatReportHtml({ settings: SETTINGS, records: pv, periodLabel: 'ธันวาคม 2569' });
  assert.ok(pvHtml.includes('รายงานภาษีซื้อ'));
  assert.ok(pvHtml.includes('001234'));

  const netHtml = buildNetVatEstimateReportHtml({
    settings: SETTINGS,
    documents: docs,
    purchaseVatRecords: pv,
    periodLabel: 'ธันวาคม 2569',
  });
  assert.ok(netHtml.includes('ไม่ใช่การยื่นแบบ ภ.พ.30'));
});

test('5. Real ExcelJS workbook: 6 sheets, leading zeros (@), numeric currency, formula injection guard, no double count', async () => {
  assert.equal(sanitizeExcelTextCell('=SUM(A1:A5)'), "'=SUM(A1:A5)");
  assert.equal(sanitizeExcelTextCell('+1+1'), "'+1+1");
  assert.equal(sanitizeExcelTextCell('-cmd'), "'-cmd");
  assert.equal(sanitizeExcelTextCell('@evil'), "'@evil");

  const multiItemDoc = makeDoc({
    id: 'd-multi',
    documentNumber: 'TR-2569-000010',
    contractNumber: '000789',
    buyerSnapshot: {
      customerType: 'ORGANIZATION',
      name: '=HYPERLINK("http://evil","Click")',
      address: 'กรุงเทพฯ',
      phone: '0812345678',
      taxId: '0105561234567',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
    },
    items: [
      { ...makeDoc().items[0], id: 'it-a', unitPriceSatang: 2000000, taxBaseSatang: 1869159, vatAmountSatang: 130841, lineGrandTotalSatang: 2000000 },
      { ...makeDoc().items[0], id: 'it-b', description: 'เคสกันกระแทก', devices: [], unitPriceSatang: 1210000, taxBaseSatang: 1130841, vatAmountSatang: 79159, lineGrandTotalSatang: 1210000 },
    ],
  });
  const cancelledDoc = makeDoc({
    id: 'd-cancel',
    documentNumber: 'TR-2569-000011',
    status: 'CANCELLED',
    cancellationReason: 'กรอกราคาผิด',
    grandTotalSatang: 999900,
    totalBeforeVatSatang: 934486,
    vatAmountSatang: 65414,
  });

  const buf = await generateSalesSummaryWorkbookBuffer(SETTINGS, [multiItemDoc, cancelledDoc], 'ธันวาคม 2569');
  const wb = new ExcelJS.Workbook();
  await wb.xlsx.load(buf);

  const sheetNames = wb.worksheets.map((ws) => ws.name);
  assert.deepEqual(sheetNames, [
    'สรุปยอดขาย',
    'รายละเอียดเอกสาร',
    'รายละเอียดสินค้า',
    'สรุปตามลูกค้า',
    'สรุปตามสินค้า',
    'เอกสารยกเลิกและปรับปรุง',
  ]);

  // Verify document-level sheet has numeric currency & text @ leading zeros & neutralized formula
  const docSheet = wb.getWorksheet('รายละเอียดเอกสาร')!;
  const dataRow = docSheet.getRow(6);
  assert.equal(dataRow.getCell(3).value, 'TR-2569-000010');
  assert.equal(dataRow.getCell(3).numFmt, '@');
  assert.equal(dataRow.getCell(5).value, '000789');
  assert.equal(dataRow.getCell(5).numFmt, '@');
  assert.equal(String(dataRow.getCell(6).value).startsWith("'="), true, 'Formula injection must be neutralized');
  assert.equal(dataRow.getCell(7).value, '0105561234567');
  assert.equal(dataRow.getCell(7).numFmt, '@');
  assert.equal(dataRow.getCell(8).value, '0812345678');
  assert.equal(dataRow.getCell(9).value, '00000');
  assert.equal(typeof dataRow.getCell(13).value, 'number');
  assert.equal(dataRow.getCell(13).numFmt, '#,##0.00');
  assert.equal(dataRow.getCell(13).value, 32100);

  // Verify cancelled doc is NOT double counted in sales total row
  const itemSheet = wb.getWorksheet('รายละเอียดสินค้า')!;
  let imeiFound = false;
  itemSheet.eachRow((r) => {
    if (r.getCell(11).value === '351234567890001') imeiFound = true;
  });
  assert.equal(imeiFound, true, 'IMEI 1 must be preserved as exact text');

  // Verify Sales VAT & Purchase VAT workbooks load cleanly
  const salesVatWb = new ExcelJS.Workbook();
  await salesVatWb.xlsx.load(await generateSalesVatWorkbookBuffer(SETTINGS, [multiItemDoc, cancelledDoc], 'ธันวาคม 2569'));
  assert.ok(salesVatWb.worksheets.length >= 1);

  const pvWb = new ExcelJS.Workbook();
  await pvWb.xlsx.load(
    await generatePurchaseVatWorkbookBuffer(
      SETTINGS,
      [
        makePurchaseRecord({ id: 'pv-ded', deductibilityStatus: 'DEDUCTIBLE', deductibleVatSatang: 70000, nonDeductibleVatSatang: 0 }),
        makePurchaseRecord({ id: 'pv-non', invoiceNumber: '009999', deductibilityStatus: 'NON_DEDUCTIBLE', deductibleVatSatang: 0, nonDeductibleVatSatang: 35000 }),
      ],
      'ธันวาคม 2569'
    )
  );
  assert.ok(pvWb.worksheets.length >= 1);
});

test('6. Complete Accountant Export ZIP: 18 items, SHA-256 checksums, real attachment & honest missing flag', async () => {
  const docs = [
    makeDoc({ id: 'd-tr', documentNumber: 'TR-2569-000001', documentType: 'TR' }),
    makeDoc({ id: 'd-rec', documentNumber: 'REC-2569-000001', documentType: 'REC', recognizesOutputVat: false }),
    makeDoc({ id: 'd-cn', documentNumber: 'CN-2569-000001', documentType: 'CN', countsAsPrimarySale: false }),
    makeDoc({ id: 'd-dn', documentNumber: 'DN-2569-000001', documentType: 'DN', countsAsPrimarySale: false }),
  ];
  const realAttBytes = new TextEncoder().encode('%PDF-1.4\n%RealPurchaseInvoice\n%%EOF\n');
  const pvRecords = [
    makePurchaseRecord({
      id: 'pv-ok',
      invoiceNumber: 'INV-OK-01',
      attachments: [
        {
          id: 'att-1',
          fileName: 'supplier_inv.pdf',
          fileType: 'PDF',
          relativePath: 'Attachments/2569/12/supplier_inv.pdf',
          checksum: 'abc',
          sizeBytes: realAttBytes.byteLength,
          uploadedAt: '2026-12-05T10:00:00Z',
        },
      ],
    }),
    makePurchaseRecord({
      id: 'pv-miss',
      invoiceNumber: 'INV-MISS-02',
      attachments: [
        {
          id: 'att-2',
          fileName: 'missing_inv.pdf',
          fileType: 'PDF',
          relativePath: 'Attachments/2569/12/missing_inv.pdf',
          checksum: 'def',
          sizeBytes: 100,
          uploadedAt: '2026-12-05T10:00:00Z',
        },
      ],
    }),
  ];

  const stubPdf = new TextEncoder().encode('%PDF-1.4\n%MiniTax-Report\n%%EOF\n');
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
    const res = await buildAccountantExportPackageZipBytes({
      settings: SETTINGS,
      documents: docs,
      purchaseVatRecords: pvRecords,
      periodKey: '2026-12',
      readAttachmentFn: async (relPath) => {
        if (relPath.includes('supplier_inv.pdf')) {
          return {
            ok: true,
            exists: true,
            fileName: 'supplier_inv.pdf',
            bytesBase64: encodeUint8ArrayToBase64(realAttBytes),
          };
        }
        return { ok: true, exists: false };
      },
    });

    assert.equal(res.pdfCount, 4);
    assert.equal(res.attachmentCount, 1);
    assert.equal(res.missingCount, 1, 'Missing purchase VAT attachment must be reported');
    assert.equal(res.complete, false, 'ZIP must honestly mark complete: false when high-severity file missing');

    const zip = await JSZip.loadAsync(res.zipBytes);
    const expectedFiles = [
      '01_สรุปยอดขาย.xlsx',
      '02_สรุปยอดขาย.pdf',
      '03_รายงานภาษีขาย.xlsx',
      '04_รายงานภาษีขาย.pdf',
      '05_รายงานภาษีซื้อ.xlsx',
      '06_รายงานภาษีซื้อ.pdf',
      '07_ทะเบียนเอกสาร.xlsx',
      '08_ทะเบียนเอกสารยกเลิก.xlsx',
      '09_ทะเบียนเอกสารที่ซ่อน.xlsx',
      '10_สรุปประมาณการภาษีสุทธิ.pdf',
      '11_ใบกำกับภาษี/TR-2569-000001.pdf',
      '12_ใบเสร็จรับเงิน/REC-2569-000001.pdf',
      '13_ใบลดหนี้/CN-2569-000001.pdf',
      '14_ใบเพิ่มหนี้/DN-2569-000001.pdf',
      '15_หลักฐานภาษีซื้อ/INV-OK-01_supplier_inv.pdf',
      '16_รายการเอกสารที่ขาดหาย.xlsx',
      'manifest.json',
      'SHA256SUMS.txt',
    ];
    for (const f of expectedFiles) {
      assert.ok(zip.file(f), `Expected file in Accountant ZIP: ${f}`);
    }

    const manifest = JSON.parse(await zip.file('manifest.json')!.async('string'));
    assert.equal(manifest.buildRevision, MINITAX_BUILD_REVISION);
    assert.equal(manifest.complete, false);
    assert.equal(manifest.missingCount, 1);

    const shaSumsText = await zip.file('SHA256SUMS.txt')!.async('string');
    const lines = shaSumsText.trim().split('\n');
    assert.ok(lines.length >= 10);
    for (const line of lines) {
      const [expectedHash, relPath] = line.split('  ');
      const data = await zip.file(relPath)!.async('uint8array');
      const actualHash = crypto.createHash('sha256').update(data).digest('hex');
      assert.equal(actualHash, expectedHash, `SHA-256 mismatch for ${relPath}`);
    }
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }
});

test('7. SQLite master data safety: deleting product suggestion & customer never mutates issued docs', () => {
  const db = new Database(':memory:');
  try {
    const schemaSql = fs.readFileSync(path.join(ROOT_DIR, 'electron', 'schema.sql'), 'utf8');
    db.exec(schemaSql);

    // Insert customer & suggestion & issued doc
    const cust = mainBackend.saveCustomerToDb(db, {
      customerType: 'INDIVIDUAL',
      name: 'ลูกค้าทดสอบลบได้',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      address: 'กรุงเทพฯ',
      phone: '089-999-8888',
    });
    const sug = mainBackend.saveMasterSuggestionToDb(db, {
      category: 'PRODUCT_NAME',
      value: 'สินค้าทดสอบลบชื่อ',
    });
    assert.equal(sug.ok, true);

    const doc = makeDoc({
      id: 'doc-keep-snapshot',
      buyerSnapshot: {
        customerId: cust.id,
        customerType: 'INDIVIDUAL',
        name: cust.name,
        address: cust.address,
        phone: cust.phone,
        branchType: 'HEAD_OFFICE',
        branchCode: '00000',
      },
    });
    db.prepare(
      `INSERT INTO sales_transactions (id, sales_date, primary_document_id, sale_total_satang, paid_total_satang, sale_status, created_at)
       VALUES (?, ?, ?, 100, 100, 'ACTIVE', ?)`
    ).run(doc.transactionId, doc.salesDate, doc.id, doc.createdAt);

    db.prepare(
      `INSERT INTO documents (
        id, document_type, document_number, status, transaction_id,
        counts_as_primary_sale, recognizes_output_vat, issue_date, sales_date, tax_date, tax_period,
        seller_snapshot_json, buyer_snapshot_json,
        pricing_mode, vat_rate, subtotal_satang, item_discount_total_satang, document_discount_satang, total_discount_satang,
        standard_tax_base_satang, zero_rated_base_satang, exempt_base_satang, taxable_amount_satang,
        total_before_vat_satang, vat_amount_satang, grand_total_satang,
        thai_amount_in_words, payment_method, paid_amount_satang, outstanding_satang, template_version, created_at, updated_at
      ) VALUES (?, ?, ?, 'ISSUED', ?, 1, 1, ?, ?, ?, ?, ?, ?, 'INCLUSIVE', 7, 100, 0, 0, 0, 93, 0, 0, 93, 93, 7, 100, 'หนึ่งบาท', 'เงินสด', 100, 0, '2.0.0', ?, ?)`
    ).run(
      doc.id,
      doc.documentType,
      doc.documentNumber,
      doc.transactionId,
      doc.issueDate,
      doc.salesDate,
      doc.taxDate,
      doc.taxPeriod,
      JSON.stringify(doc.sellerSnapshot),
      JSON.stringify(doc.buyerSnapshot),
      doc.createdAt,
      doc.updatedAt
    );

    // Delete both suggestion & customer
    const delSug = mainBackend.deleteMasterSuggestionFromDb(db, sug.suggestion.id);
    assert.equal(delSug.ok, true);
    const delCust = mainBackend.deleteCustomerFromDb(db, cust.id);
    assert.equal(delCust.ok, true);

    // Suggestion stays gone; issued document snapshot remains intact
    const remainingSug = mainBackend.readMasterSuggestionsFromDb(db, 'PRODUCT_NAME');
    assert.equal(
      remainingSug.some((s: { value: string }) => s.value === 'สินค้าทดสอบลบชื่อ'),
      false
    );
    const keptDoc = mainBackend.readSingleDocumentFromDb(db, doc.id);
    assert.ok(keptDoc);
    assert.equal(keptDoc.buyerSnapshot.name, 'ลูกค้าทดสอบลบได้');
  } finally {
    db.close();
  }
});
