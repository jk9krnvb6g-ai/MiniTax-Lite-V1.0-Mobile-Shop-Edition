import test from 'node:test';
import assert from 'node:assert/strict';
import JSZip from 'jszip';
import { FinancialDocument, ShopSettings } from '../types/minitax';
import {
  DEFAULT_PRINT_LAYOUT,
  isSelectablePrintLayout,
  normalizeSelectablePrintLayout,
  paginateDocumentForLayout,
  planSheetsForDocuments,
  PRINT_LAYOUT_OPTIONS,
  PRINT_LAYOUT_SPECS,
} from './printLayout';
import { buildBulkPrintableDocumentHtml } from './printDocumentHtml';
import {
  encodeUint8ArrayToBase64,
  generateBulkDocumentPdfBytes,
  generateDocumentPdfBytes,
  PdfEngineUnavailableError,
} from './pdfEngine';
import { generateBulkDocumentsPdfZipBlob } from './exportEngine';
import { MINITAX_APP_VERSION } from './maintenance';

const SETTINGS: ShopSettings = {
  shopName: 'สยามโมบาย',
  legalName: 'บริษัท สยามโมบาย จำกัด',
  address: '99 ถนนพระราม 4 แขวงสุริยวงศ์ เขตบางรัก กรุงเทพมหานคร 10500',
  taxId: '0105561001234',
  branchType: 'HEAD_OFFICE',
  branchCode: '00000',
  phone: '02-123-4567',
  email: 'shop@siammobile.local',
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
  printLayout: DEFAULT_PRINT_LAYOUT,
  defaultCopies: 2,
  printerName: 'Laser A4',
  showLogoOnDocument: false,
  showSignatureBlocks: true,
  showImeiOnDocument: true,
  templateFooterNote: 'หมายเหตุท้ายบิลทดสอบ V1.1',
  trustedUpdateRepo: 'jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition',
  theme: 'light',
  firstTimeSetupCompleted: true,
};

function makeDoc(index: number, itemCount = 1, contractNumber?: string): FinancialDocument {
  const num = String(index).padStart(6, '0');
  const items = Array.from({ length: itemCount }, (_, i) => ({
    id: `item-${index}-${i + 1}`,
    category: 'โทรศัพท์มือถือ' as const,
    description: `สมาร์ทโฟน 5G รุ่นทดสอบ ${i + 1} (ความจุ 256GB)`,
    quantity: 1,
    unitPriceSatang: 1000000,
    discountSatang: 0,
    taxTreatment: 'STANDARD' as const,
    vatRate: 7,
    devices: [
      {
        id: `dev-${index}-${i + 1}`,
        brand: 'Samsung',
        model: 'Galaxy S25',
        imei1: `3591234567890${String((index + i) % 100).padStart(2, '0')}`,
      },
    ],
    grossBeforeDiscountSatang: 1000000,
    lineTotalAfterItemDiscountSatang: 1000000,
    allocatedDocDiscountSatang: 0,
    netLineAmountSatang: 1000000,
    taxBaseSatang: 934579,
    vatAmountSatang: 65421,
    lineGrandTotalSatang: 1000000,
  }));

  return {
    id: `doc-${index}`,
    documentType: 'TR',
    documentNumber: `TR-2569-${num}`,
    status: 'ISSUED',
    transactionId: `tx-${index}`,
    countsAsPrimarySale: true,
    recognizesOutputVat: true,
    issueDate: '2026-12-03',
    salesDate: '2026-12-03',
    taxDate: '2026-12-03',
    taxPeriod: '2026-12',
    contractNumber,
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
    buyerSnapshot: {
      customerType: 'INDIVIDUAL',
      name: `คุณสมชาย ใจดี ลำดับ ${index}`,
      address:
        '123/456 อาคารชุดเดอะแกรนด์ทาวเวอร์ ชั้น 18 ถนนสุขุมวิท แขวงคลองตันเหนือ เขตวัฒนา กรุงเทพมหานคร 10110',
      phone: '081-234-5678',
      taxId: '1100400891234',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
    },
    items,
    pricingMode: 'INCLUSIVE',
    vatRate: 7,
    subtotalSatang: itemCount * 1000000,
    itemDiscountTotalSatang: 0,
    documentDiscountSatang: 0,
    totalDiscountSatang: 0,
    standardTaxBaseSatang: itemCount * 934579,
    zeroRatedBaseSatang: 0,
    exemptBaseSatang: 0,
    taxableAmountSatang: itemCount * 934579,
    totalBeforeVatSatang: itemCount * 934579,
    vatAmountSatang: itemCount * 65421,
    grandTotalSatang: itemCount * 1000000,
    thaiAmountInWords: 'หนึ่งหมื่นบาทถ้วน',
    paymentMethod: 'เงินสด',
    paidAmountSatang: itemCount * 1000000,
    outstandingSatang: 0,
    templateVersion: MINITAX_APP_VERSION,
    createdAt: `2026-12-03T09:${String(index % 60).padStart(2, '0')}:00Z`,
    updatedAt: `2026-12-03T09:${String(index % 60).padStart(2, '0')}:00Z`,
  };
}

test('1. Version is 2.0.0 and selectable print options contain ONLY the 5 A4 Portrait layouts', () => {
  assert.equal(MINITAX_APP_VERSION, '2.0.0');
  assert.equal(PRINT_LAYOUT_OPTIONS.length, 5);
  for (const opt of PRINT_LAYOUT_OPTIONS) {
    assert.equal(opt.pageSize, 'A4');
    assert.equal(opt.orientation, 'PORTRAIT');
    assert.equal(opt.isLegacyRemovedFromUi, undefined);
  }
  assert.equal(isSelectablePrintLayout('A4_LANDSCAPE_LEFT'), false);
  assert.equal(isSelectablePrintLayout('A5_LANDSCAPE'), false);
  assert.equal(normalizeSelectablePrintLayout('A4_LANDSCAPE_LEFT'), DEFAULT_PRINT_LAYOUT);
  assert.equal(normalizeSelectablePrintLayout('A5_PORTRAIT'), DEFAULT_PRINT_LAYOUT);
  // Half-page padding within 5-8 mm bounds
  const halfSpec = PRINT_LAYOUT_SPECS.A4_PORTRAIT_TWO_DOCS_PER_SHEET;
  assert.ok(halfSpec.printablePaddingMm.top >= 5 && halfSpec.printablePaddingMm.top <= 8);
  assert.ok(halfSpec.printablePaddingMm.left >= 5 && halfSpec.printablePaddingMm.left <= 8);
});

test('2. Dedicated Half-Page HTML & PDF templates use 16pt/14pt/11pt/10pt typography without scrollbars/nav', async () => {
  const doc = makeDoc(1, 2, '0009911');
  const html = buildBulkPrintableDocumentHtml({
    documents: [doc],
    settings: SETTINGS,
    layout: 'A4_PORTRAIT_ORIGINAL_AND_COPY',
  });
  assert.ok(html.includes('doc-panel is-half'));
  assert.ok(html.includes('min-height: 148.2mm'));
  assert.ok(html.includes('font-size: 16pt'));
  assert.ok(html.includes('font-size: 14pt'));
  assert.ok(html.includes('font-size: 11pt'));
  assert.ok(html.includes('font-size: 10.5pt'));
  assert.ok(html.includes('font-size: 10pt'));
  assert.ok(html.includes('.panel-bottom {'));
  assert.ok(html.includes('margin-top: auto'));
  assert.ok(html.includes('TR-2569-000001'));
  assert.ok(html.includes('0009911'));
  assert.ok(html.includes('ต้นฉบับ / ORIGINAL'));
  assert.ok(html.includes('สำเนา / COPY'));
  assert.equal(html.includes('<nav'), false);

  // Must NOT silently fall back to ASCII/Courier PDF outside Electron
  await assert.rejects(
    () => generateDocumentPdfBytes(doc, SETTINGS, 'ORIGINAL', 'A4_PORTRAIT_ORIGINAL_AND_COPY'),
    (err: unknown) => err instanceof PdfEngineUnavailableError
  );
});

test('3. Two-documents-per-sheet planning for 1, 2, 3, 10, and 100 documents (even & odd)', () => {
  const batchCounts = [
    { docs: 1, expectedSheets: 1, expectLastBottomBlank: true },
    { docs: 2, expectedSheets: 1, expectLastBottomBlank: false },
    { docs: 3, expectedSheets: 2, expectLastBottomBlank: true },
    { docs: 10, expectedSheets: 5, expectLastBottomBlank: false },
    { docs: 100, expectedSheets: 50, expectLastBottomBlank: false },
  ];

  for (const tc of batchCounts) {
    const docs = Array.from({ length: tc.docs }, (_, idx) => makeDoc(idx + 1, 1, `C-${idx + 1}`));
    const sheets = planSheetsForDocuments(
      docs,
      'A4_PORTRAIT_TWO_DOCS_PER_SHEET',
      SETTINGS,
      'ORIGINAL'
    );
    assert.equal(sheets.length, tc.expectedSheets, `Doc count ${tc.docs}`);
    assert.equal(sheets[0].topOrLeftSlot?.doc.documentNumber, 'TR-2569-000001');
    if (tc.docs >= 2) {
      assert.equal(sheets[0].bottomOrRightSlot?.doc.documentNumber, 'TR-2569-000002');
    }
    const lastSheet = sheets[sheets.length - 1];
    assert.equal(lastSheet.bottomOrRightSlot === null, tc.expectLastBottomBlank);
  }
});

test('4. Multi-page overflow doc in 2-docs-per-sheet mode does not clip or overlap next doc', () => {
  const longDoc = makeDoc(1, 12, 'CON-LONG-12');
  const shortDoc = makeDoc(2, 1, 'CON-SHORT-02');
  const longSlices = paginateDocumentForLayout(
    longDoc,
    'A4_PORTRAIT_TWO_DOCS_PER_SHEET',
    SETTINGS
  );
  assert.ok(longSlices.length >= 2, '12 items should paginate onto 2+ half pages');

  const sheets = planSheetsForDocuments(
    [longDoc, shortDoc],
    'A4_PORTRAIT_TWO_DOCS_PER_SHEET',
    SETTINGS,
    'ORIGINAL'
  );
  const totalSlotsNeeded = longSlices.length + 1;
  assert.equal(sheets.length, Math.ceil(totalSlotsNeeded / 2));

  // Verify every item in longDoc appears exactly once across sheets and shortDoc stays completely intact
  const renderedDocNos: string[] = [];
  let longDocItemsCount = 0;
  for (const sheet of sheets) {
    for (const slot of [sheet.topOrLeftSlot, sheet.bottomOrRightSlot]) {
      if (!slot) continue;
      renderedDocNos.push(`${slot.doc.documentNumber}#p${slot.slice.pageIndex + 1}`);
      if (slot.doc.id === longDoc.id) {
        longDocItemsCount += slot.slice.items.length;
      }
    }
  }
  assert.equal(longDocItemsCount, 12);
  assert.ok(renderedDocNos[renderedDocNos.length - 1].startsWith('TR-2569-000002#p1'));
});

test('5. Combined Bulk PDF & ZIP Archive generation for 1, 3, 10, and 100 docs + zero side effects', async () => {
  const docs100 = Array.from({ length: 100 }, (_, i) => makeDoc(i + 1, 1));
  const snapshotBefore = JSON.stringify(docs100.map((d) => ({ id: d.id, no: d.documentNumber, grand: d.grandTotalSatang })));

  // Mock Electron printToPDF bridge capturing real Thai UTF-8 HTML passed to the unified renderer
  const capturedHtmls: string[] = [];
  const stubPdf = new TextEncoder().encode('%PDF-1.4\n%Unified-Thai-Electron-PDF\n%%EOF\n');
  const prevWin = (globalThis as { window?: unknown }).window;
  (globalThis as { window?: unknown }).window = {
    minitaxElectronAPI: {
      renderHtmlToPdf: async (payload: { htmlContent: string }) => {
        capturedHtmls.push(payload.htmlContent);
        return { ok: true, pdfBytesBase64: encodeUint8ArrayToBase64(stubPdf) };
      },
    },
  };
  try {
    // 100 docs combined PDF under 2-per-sheet -> exact 50 sheets passed to Electron
    const combined = await generateBulkDocumentPdfBytes(
      docs100,
      SETTINGS,
      'ORIGINAL',
      'A4_PORTRAIT_TWO_DOCS_PER_SHEET'
    );
    assert.equal(combined.sheetCount, 50);
    assert.ok(new TextDecoder('ascii').decode(combined.bytes).startsWith('%PDF-1.4'));
    assert.ok(capturedHtmls[0].includes('TR-2569-000001'));
    assert.ok(capturedHtmls[0].includes('TR-2569-000100'));
    assert.ok(capturedHtmls[0].includes('Noto Sans Thai'));

    // 3 docs ZIP export -> contains 3 PDFs + manifest.txt
    const docs3 = docs100.slice(0, 3);
    const zipRes = await generateBulkDocumentsPdfZipBlob({
      documents: docs3,
      settings: SETTINGS,
      copyMode: 'ORIGINAL',
      layout: 'A4_PORTRAIT_ORIGINAL_AND_COPY',
    });
    assert.equal(zipRes.fileCount, 3);
    const loadedZip = await JSZip.loadAsync(await zipRes.blob.arrayBuffer());
    assert.ok(loadedZip.file('001_TR-2569-000001.pdf'));
    assert.ok(loadedZip.file('002_TR-2569-000002.pdf'));
    assert.ok(loadedZip.file('003_TR-2569-000003.pdf'));
    assert.ok(loadedZip.file('manifest.txt'));

    // Legacy layout still renders safely through unified engine
    const legacyPdf = new TextDecoder('ascii').decode(
      await generateDocumentPdfBytes(docs3[0], SETTINGS, 'ORIGINAL', 'A4_LANDSCAPE_LEFT')
    );
    assert.ok(legacyPdf.startsWith('%PDF-1.4'));
  } finally {
    if (prevWin === undefined) delete (globalThis as { window?: unknown }).window;
    else (globalThis as { window?: unknown }).window = prevWin;
  }

  // Verify zero mutation of source documents
  const snapshotAfter = JSON.stringify(docs100.map((d) => ({ id: d.id, no: d.documentNumber, grand: d.grandTotalSatang })));
  assert.equal(snapshotAfter, snapshotBefore);
});
