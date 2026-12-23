import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import JSZip from 'jszip';
import {
  DEFAULT_PRINT_LAYOUT,
  getPrintPageCssRule,
  paginateDocumentForLayout,
  PRINT_LAYOUT_OPTIONS,
  PRINT_LAYOUT_SPECS,
  resolveUpgradePrintLayout,
} from './printLayout';
import { buildPrintableDocumentHtml } from './printDocumentHtml';
import {
  checkRollbackCompatibility,
  evaluateSystemHealth,
  isProductionUpdateSigningConfigured,
  isSafeUpdateArchivePath,
  MINITAX_APP_ID,
  MINITAX_SCHEMA_VERSION,
  normalizeTrustedGithubRepo,
  parseGithubReleasePayload,
  sha256Hex,
  verifyUpdateZipArchive,
} from './maintenance';
import { buildSystemBackupZipBytes, parseAndVerifyBackupFile } from './exportEngine';
import { generateDocumentPdfBytes, PdfEngineUnavailableError } from './pdfEngine';
import { FinancialDocument, ShopSettings, UpdateManifest } from '../types/minitax';

const BASE_SETTINGS: ShopSettings = {
  shopName: 'ร้านทดสอบ',
  legalName: 'บริษัท ทดสอบ จำกัด',
  address: '123 ถนนพหลโยธิน กรุงเทพฯ',
  taxId: '0105564009876',
  branchType: 'HEAD_OFFICE',
  branchCode: '00000',
  phone: '02-111-2222',
  email: 'test@example.local',
  isVatRegistered: true,
  vatEffectiveDate: '2026-01-01',
  defaultVatRate: 7,
  defaultPricingMode: 'INCLUSIVE',
  canIssueAbbreviatedTaxInvoice: true,
  numberingMode: 'ANNUAL',
  digitLength: 6,
  numberingScope: '',
  prefixes: { TAX: 'TAX', STAX: 'STAX', REC: 'REC', TR: 'TR', CN: 'CN', DN: 'DN' },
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
  printerName: 'Default Printer',
  showLogoOnDocument: true,
  showSignatureBlocks: true,
  showImeiOnDocument: true,
  templateFooterNote: '',
  trustedUpdateRepo: 'jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition',
  theme: 'light',
  firstTimeSetupCompleted: true,
};

function makeSampleDoc(contractNumber?: string | null): FinancialDocument {
  return {
    id: 'doc-test-1',
    documentType: 'TR',
    documentNumber: 'TR-2569-000001',
    status: 'ISSUED',
    transactionId: 'tx-test-1',
    countsAsPrimarySale: true,
    recognizesOutputVat: true,
    issueDate: '2026-12-01',
    salesDate: '2026-12-01',
    taxDate: '2026-12-01',
    taxPeriod: '2026-12',
    pricingMode: 'INCLUSIVE',
    vatRate: 7,
    sellerSnapshot: {
      shopName: BASE_SETTINGS.shopName,
      legalName: BASE_SETTINGS.legalName,
      address: BASE_SETTINGS.address,
      taxId: BASE_SETTINGS.taxId,
      branchType: BASE_SETTINGS.branchType,
      branchCode: BASE_SETTINGS.branchCode,
      phone: BASE_SETTINGS.phone,
      email: BASE_SETTINGS.email,
    },
    buyerSnapshot: {
      customerType: 'INDIVIDUAL',
      name: 'คุณสมชาย ทดสอบ',
      taxId: '1100702948152',
      address: '99 ถนนสุขุมวิท กรุงเทพฯ',
      branchType: 'HEAD_OFFICE',
      branchCode: '00000',
      phone: '081-222-3333',
    },
    contractNumber,
    items: [
      {
        id: 'item-1',
        category: 'โทรศัพท์มือถือ',
        description: 'Smartphone Test 256GB',
        quantity: 1,
        unitPriceSatang: 1070000,
        discountSatang: 0,
        taxTreatment: 'STANDARD',
        vatRate: 7,
        devices: [],
        grossBeforeDiscountSatang: 1070000,
        lineTotalAfterItemDiscountSatang: 1070000,
        allocatedDocDiscountSatang: 0,
        netLineAmountSatang: 1070000,
        taxBaseSatang: 1000000,
        vatAmountSatang: 70000,
        lineGrandTotalSatang: 1070000,
      },
    ],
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
    paymentMethod: 'เงินสด',
    paidAmountSatang: 1070000,
    outstandingSatang: 0,
    templateVersion: '1.0.0',
    createdAt: '2026-12-01T09:00:00Z',
    updatedAt: '2026-12-01T09:00:00Z',
  };
}

test('1. Print layout defaults (A4 Portrait Original+Copy), 5 UI options, dimensions, and legacy compatibility', () => {
  assert.equal(DEFAULT_PRINT_LAYOUT, 'A4_PORTRAIT_ORIGINAL_AND_COPY');
  assert.equal(PRINT_LAYOUT_OPTIONS.length, 5);
  assert.deepEqual(
    PRINT_LAYOUT_OPTIONS.map((o) => o.id),
    [
      'A4_PORTRAIT_ORIGINAL_AND_COPY',
      'A4_PORTRAIT_TOP',
      'A4_PORTRAIT_BOTTOM',
      'A4_PORTRAIT',
      'A4_PORTRAIT_TWO_DOCS_PER_SHEET',
    ]
  );

  // Portrait Dual-Copy & Half specs: 210 x 297 mm sheet, 210 x 148.5 mm half panel
  assert.equal(PRINT_LAYOUT_SPECS.A4_PORTRAIT_ORIGINAL_AND_COPY.sheetWidthMm, 210);
  assert.equal(PRINT_LAYOUT_SPECS.A4_PORTRAIT_ORIGINAL_AND_COPY.sheetHeightMm, 297);
  assert.equal(PRINT_LAYOUT_SPECS.A4_PORTRAIT_ORIGINAL_AND_COPY.panelWidthMm, 210);
  assert.equal(PRINT_LAYOUT_SPECS.A4_PORTRAIT_ORIGINAL_AND_COPY.panelHeightMm, 148.5);
  assert.equal(PRINT_LAYOUT_SPECS.A4_PORTRAIT_ORIGINAL_AND_COPY.isDualCopy, true);
  assert.equal(PRINT_LAYOUT_SPECS.A4_PORTRAIT_TOP.activeSide, 'TOP');
  assert.equal(PRINT_LAYOUT_SPECS.A4_PORTRAIT_BOTTOM.activeSide, 'BOTTOM');
  assert.equal(PRINT_LAYOUT_SPECS.A4_PORTRAIT_TWO_DOCS_PER_SHEET.isTwoDocsPerSheet, true);

  // Landscape Half specs preserved: 297 x 210 mm sheet, 148.5 x 210 mm panel
  assert.equal(PRINT_LAYOUT_SPECS.A4_LANDSCAPE_LEFT.sheetWidthMm, 297);
  assert.equal(PRINT_LAYOUT_SPECS.A4_LANDSCAPE_LEFT.sheetHeightMm, 210);
  assert.equal(PRINT_LAYOUT_SPECS.A4_LANDSCAPE_LEFT.panelWidthMm, 148.5);
  assert.equal(PRINT_LAYOUT_SPECS.A4_LANDSCAPE_RIGHT.panelWidthMm, 148.5);
  assert.equal(PRINT_LAYOUT_SPECS.A4_LANDSCAPE_ORIGINAL_AND_COPY.isDualCopy, true);

  // A5 Portrait & A5 Landscape
  assert.equal(PRINT_LAYOUT_SPECS.A5_PORTRAIT.sheetWidthMm, 148);
  assert.equal(PRINT_LAYOUT_SPECS.A5_PORTRAIT.sheetHeightMm, 210);
  assert.equal(PRINT_LAYOUT_SPECS.A5_LANDSCAPE.sheetWidthMm, 210);
  assert.equal(PRINT_LAYOUT_SPECS.A5_LANDSCAPE.sheetHeightMm, 148);

  // Exact mm @page CSS rules
  assert.equal(getPrintPageCssRule('A4_PORTRAIT_ORIGINAL_AND_COPY'), '@page { size: 210mm 297mm; margin: 0; }');
  assert.equal(getPrintPageCssRule('A5_LANDSCAPE'), '@page { size: 210mm 148mm; margin: 0; }');

  // Brand-new installation defaults to recommended A4_PORTRAIT_ORIGINAL_AND_COPY
  const fresh = resolveUpgradePrintLayout(undefined);
  assert.equal(fresh.printLayout, 'A4_PORTRAIT_ORIGINAL_AND_COPY');

  // Legacy portrait installation preserves A4 Portrait on upgrade
  const legacyPortrait = resolveUpgradePrintLayout({ paperSize: 'A4', orientation: 'PORTRAIT' });
  assert.equal(legacyPortrait.printLayout, 'A4_PORTRAIT');

  // Existing explicit printLayout (e.g. A4_LANDSCAPE_LEFT or Dual) is preserved
  const existingLeft = resolveUpgradePrintLayout({ printLayout: 'A4_LANDSCAPE_LEFT' });
  assert.equal(existingLeft.printLayout, 'A4_LANDSCAPE_LEFT');
  const existingDual = resolveUpgradePrintLayout({ printLayout: 'A4_LANDSCAPE_ORIGINAL_AND_COPY' });
  assert.equal(existingDual.printLayout, 'A4_LANDSCAPE_ORIGINAL_AND_COPY');
});

test('2. Contract number included in unified HTML when present (with leading zeros) and hidden when empty; no ASCII PDF fallback', async () => {
  const withContract = makeSampleDoc('00045678');
  const htmlWith = buildPrintableDocumentHtml({
    document: withContract,
    settings: BASE_SETTINGS,
    layout: 'A4_LANDSCAPE_LEFT',
    copyMode: 'ORIGINAL',
  });
  assert.ok(htmlWith.includes('00045678'));
  assert.ok(htmlWith.includes('297mm 210mm'));

  const withoutContract = makeSampleDoc(null);
  const htmlWithout = buildPrintableDocumentHtml({
    document: withoutContract,
    settings: BASE_SETTINGS,
    layout: 'A4_PORTRAIT',
    copyMode: 'ORIGINAL',
  });
  assert.equal(htmlWithout.includes('เลขที่สัญญา'), false);
  assert.ok(htmlWithout.includes('210mm 297mm'));

  await assert.rejects(
    () => generateDocumentPdfBytes(withContract, BASE_SETTINGS, 'ORIGINAL', 'A4_LANDSCAPE_LEFT'),
    (err: unknown) => err instanceof PdfEngineUnavailableError
  );
});

test('3. Real Ed25519 + SHA-256 update archive verification & tamper/unsigned/traversal rejection', async () => {
  // Production default without embedded key must disable installation rather than bypassing
  assert.equal(isProductionUpdateSigningConfigured(), false);

  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const spkiDer = publicKey.export({ type: 'spki', format: 'der' });
  const spkiBase64 = Buffer.from(spkiDer).toString('base64');

  const exeBytes = new TextEncoder().encode('MINITAX_BINARY_V1.1.0_TEST');
  const exeSha = await sha256Hex(exeBytes);

  const validManifest: UpdateManifest = {
    packageFormatVersion: '1.0',
    applicationIdentifier: MINITAX_APP_ID,
    targetApplicationVersion: '1.1.0',
    minimumSupportedSourceVersion: '1.0.0',
    supportedOs: 'win32-x64',
    supportedArchitecture: 'x64',
    requiredDatabaseSchemaVersion: 1,
    targetDatabaseSchemaVersion: 2,
    releaseDate: '2026-12-01',
    authorizedFilePaths: ['Application/MiniTax.exe'],
    fileChecksums: {
      'Application/MiniTax.exe': exeSha,
    },
    migrationRequirements: [],
    releaseNotesTh: 'ทดสอบการอัปเดตอย่างปลอดภัย',
  };

  const manifestBytes = new TextEncoder().encode(JSON.stringify(validManifest, null, 2));
  const sigBase64 = crypto.sign(null, manifestBytes, privateKey).toString('base64');

  // 3a. Valid signed ZIP passes when verified against trusted public key
  const validZip = new JSZip();
  validZip.file('update-manifest.json', manifestBytes);
  validZip.file('manifest.sig', sigBase64);
  validZip.file('Application/MiniTax.exe', exeBytes);
  const validRes = await verifyUpdateZipArchive({
    zipBytes: await validZip.generateAsync({ type: 'uint8array' }),
    currentAppVersion: '1.0.0',
    currentSchemaVersion: 2,
    trustedPublicKeySpkiBase64: spkiBase64,
  });
  assert.equal(validRes.valid, true, `Expected valid update ZIP, got errors: ${validRes.errors.join(', ')}`);

  // 3b. Production mode with NO embedded key must block installation even for a ZIP
  const blockedNoKey = await verifyUpdateZipArchive({
    zipBytes: await validZip.generateAsync({ type: 'uint8array' }),
    currentAppVersion: '1.0.0',
    currentSchemaVersion: 2,
    trustedPublicKeySpkiBase64: '',
  });
  assert.equal(blockedNoKey.valid, false);
  assert.equal(blockedNoKey.signingKeyConfigured, false);

  // 3c. Unsigned ZIP rejected
  const unsignedZip = new JSZip();
  unsignedZip.file('update-manifest.json', manifestBytes);
  unsignedZip.file('Application/MiniTax.exe', exeBytes);
  const unsignedRes = await verifyUpdateZipArchive({
    zipBytes: await unsignedZip.generateAsync({ type: 'uint8array' }),
    currentAppVersion: '1.0.0',
    currentSchemaVersion: 2,
    trustedPublicKeySpkiBase64: spkiBase64,
  });
  assert.equal(unsignedRes.valid, false);

  // 3d. Tampered payload rejected by SHA-256 check
  const tamperedZip = new JSZip();
  tamperedZip.file('update-manifest.json', manifestBytes);
  tamperedZip.file('manifest.sig', sigBase64);
  tamperedZip.file('Application/MiniTax.exe', 'TAMPERED_PAYLOAD');
  const tamperedRes = await verifyUpdateZipArchive({
    zipBytes: await tamperedZip.generateAsync({ type: 'uint8array' }),
    currentAppVersion: '1.0.0',
    currentSchemaVersion: 2,
    trustedPublicKeySpkiBase64: spkiBase64,
  });
  assert.equal(tamperedRes.valid, false);
  assert.ok(tamperedRes.errors.some((e) => e.includes('SHA-256')));

  // 3e. Protected UserData & path traversal rejected
  assert.equal(isSafeUpdateArchivePath('../MiniTax.exe').safe, false);
  assert.equal(isSafeUpdateArchivePath('Data/minitax.db').safe, false);
  assert.equal(isSafeUpdateArchivePath('Documents/2569/12/doc.pdf').safe, false);
  assert.equal(isSafeUpdateArchivePath('Application/MiniTax.exe').safe, true);

  const traversalZip = new JSZip();
  traversalZip.file('update-manifest.json', manifestBytes);
  traversalZip.file('manifest.sig', sigBase64);
  traversalZip.file('Application/MiniTax.exe', exeBytes);
  traversalZip.file('Data/minitax.db', 'EVIL_REPLACEMENT_DB');
  const travRes = await verifyUpdateZipArchive({
    zipBytes: await traversalZip.generateAsync({ type: 'uint8array' }),
    currentAppVersion: '1.0.0',
    currentSchemaVersion: 2,
    trustedPublicKeySpkiBase64: spkiBase64,
  });
  assert.equal(travRes.valid, false);
});

test('4. Rollback schema compatibility check blocks unsafe rollback', () => {
  const safeRollback = checkRollbackCompatibility({
    previousVersion: '1.0.0',
    previousSchemaVersion: 2,
    currentSchemaVersion: 2,
  });
  assert.equal(safeRollback.compatible, true);

  const blockedRollback = checkRollbackCompatibility({
    previousVersion: '0.9.0',
    previousSchemaVersion: 1,
    currentSchemaVersion: 2,
  });
  assert.equal(blockedRollback.compatible, false);
});

test('5. Backup ZIP real SHA-256 verification & tamper detection', async () => {
  const doc = makeSampleDoc('000999');
  const fullState = JSON.stringify({
    manifest: { databaseSchemaVersion: MINITAX_SCHEMA_VERSION, exportedAt: '2026-12-01T10:00:00Z' },
    settings: BASE_SETTINGS,
    customers: [],
    documents: [doc],
    purchaseVat: [],
    sequences: [],
  });

  const { zipBytes } = await buildSystemBackupZipBytes({
    manifest: {
      backupFormatVersion: '1.0',
      applicationVersion: '1.0.0',
      databaseSchemaVersion: MINITAX_SCHEMA_VERSION,
      databaseUuid: 'uuid-test',
      profileId: 'Default',
      shopName: BASE_SETTINGS.shopName,
      createdAt: '2026-12-01T10:00:00Z',
      documentCount: 1,
      customerCount: 0,
      purchaseVatCount: 0,
      files: [],
    },
    fullJsonState: fullState,
    settings: BASE_SETTINGS,
    documents: [doc],
  });

  const verified = await parseAndVerifyBackupFile({
    name: 'MiniTax_Backup_Test.zip',
    arrayBuffer: async () => zipBytes.buffer.slice(zipBytes.byteOffset, zipBytes.byteOffset + zipBytes.byteLength) as ArrayBuffer,
  });
  assert.equal(verified.ok, true);
  assert.equal(verified.docCount, 1);
  assert.ok(verified.verifiedFileCount >= 2);

  // Tamper config.json inside the backup ZIP
  const corruptedZip = await JSZip.loadAsync(zipBytes);
  corruptedZip.file('config.json', '{"corrupted":true}');
  const corruptedBytes = await corruptedZip.generateAsync({ type: 'uint8array' });
  const tamperedVerify = await parseAndVerifyBackupFile({
    name: 'Corrupted.zip',
    arrayBuffer: async () =>
      corruptedBytes.buffer.slice(
        corruptedBytes.byteOffset,
        corruptedBytes.byteOffset + corruptedBytes.byteLength
      ) as ArrayBuffer,
  });
  assert.equal(tamperedVerify.ok, false);
});

test('6. System Health Check & GitHub Releases parsing', () => {
  const healthy = evaluateSystemHealth({
    applicationVersion: '1.0.0',
    schemaVersion: 2,
    databaseLocation: 'MiniTax/Data/minitax.db',
    databaseAccessible: true,
    integrityOk: true,
    integrityMessageTh: 'OK',
    availableDiskSpaceBytes: 1024 * 1024 * 1024,
    documents: [],
    backupHistory: [],
    autoBackupEnabled: true,
    pendingRecovery: false,
    recentErrorsCount: 0,
  });
  assert.equal(healthy.overallLabelTh, 'ระบบทำงานปกติ');

  const broken = evaluateSystemHealth({
    applicationVersion: '1.0.0',
    schemaVersion: 2,
    databaseLocation: 'MiniTax/Data/minitax.db',
    databaseAccessible: false,
    integrityOk: false,
    integrityMessageTh: 'Failed',
    availableDiskSpaceBytes: 1024 * 1024 * 1024,
    documents: [],
    backupHistory: [],
    autoBackupEnabled: true,
    pendingRecovery: false,
    recentErrorsCount: 1,
  });
  assert.equal(broken.overallLabelTh, 'ไม่สามารถใช้งานได้');

  assert.equal(
    normalizeTrustedGithubRepo('https://github.com/jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition'),
    'jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition'
  );
  assert.equal(normalizeTrustedGithubRepo('https://evil.com/foo/bar'), null);

  const rel = parseGithubReleasePayload({
    repo: 'jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition',
    currentVersion: '1.0.0',
    signingKeyConfigured: false,
    releaseJson: {
      tag_name: 'v1.1.0',
      name: 'V1.1.0',
      body: 'อัปเดตใหม่',
      draft: false,
      prerelease: false,
      assets: [
        {
          name: 'MiniTax_Update_v1.1.0_win64.zip',
          browser_download_url: 'https://github.com/example/MiniTax_Update_v1.1.0_win64.zip',
        },
      ],
    },
  });
  assert.equal(rel.ok, true);
  assert.equal(rel.hasNewerVersion, true);
  assert.equal(rel.latestVersion, '1.1.0');
});

test('7. Compact Pagination (1, 3, 5, 10 items + long address) & Unified Print HTML Output', async () => {
  const buildDocWithCount = (count: number, contractNo?: string | null): FinancialDocument => {
    const base = makeSampleDoc(contractNo);
    base.buyerSnapshot.address =
      '999/128 อาคารชุด เดอะมอลล์คอมเพล็กซ์ โซนบี ชั้น 12 ถนนพหลโยธิน แขวงจอมพล เขตจตุจักร กรุงเทพมหานคร 10900 (ติดต่อฝ่ายจัดซื้อ)';
    base.items = Array.from({ length: count }, (_, idx) => ({
      ...base.items[0],
      id: `item-${idx + 1}`,
      description: `โทรศัพท์มือถือรุ่นทดสอบ รายการที่ ${idx + 1} (ความจุ 256GB)`,
      devices: [
        {
          id: `dev-${idx + 1}`,
          brand: 'Apple',
          model: 'iPhone 16',
          imei1: `3569821049201${String(idx + 1).padStart(2, '0')}`,
        },
      ],
    }));
    return base;
  };

  // 1 and 3 items on A4_PORTRAIT_ORIGINAL_AND_COPY fit cleanly on 1 single sheet
  const doc1 = buildDocWithCount(1, '00077889');
  const slices1 = paginateDocumentForLayout(doc1, 'A4_PORTRAIT_ORIGINAL_AND_COPY', BASE_SETTINGS);
  assert.equal(slices1.length, 1);
  assert.equal(slices1[0].showTotalsAndSignatures, true);

  const doc3 = buildDocWithCount(3, '00077889');
  const slices3 = paginateDocumentForLayout(doc3, 'A4_PORTRAIT_ORIGINAL_AND_COPY', BASE_SETTINGS);
  assert.equal(slices3.length, 1);

  // 10 items with IMEIs on half-page (210x148.5mm) paginate cleanly without clipping and keep totals on final sheet
  const doc10 = buildDocWithCount(10, '00077889');
  const slices10 = paginateDocumentForLayout(doc10, 'A4_PORTRAIT_ORIGINAL_AND_COPY', BASE_SETTINGS);
  assert.ok(slices10.length >= 2, '10 items with IMEIs should paginate cleanly across half-page sheets');
  const totalRenderedItems = slices10.reduce((sum, s) => sum + s.items.length, 0);
  assert.equal(totalRenderedItems, 10);
  assert.equal(slices10[0].showTotalsAndSignatures, false);
  assert.equal(slices10[slices10.length - 1].showTotalsAndSignatures, true);

  // Same 10 items on A4_PORTRAIT full page fit on 1 sheet
  const slices10Full = paginateDocumentForLayout(doc10, 'A4_PORTRAIT', BASE_SETTINGS);
  assert.equal(slices10Full.length, 1);

  // Unified HTML output includes contract number when present, hides when empty, and renders Original + Copy with same docNo
  const htmlWithContract = buildPrintableDocumentHtml({
    document: doc3,
    settings: BASE_SETTINGS,
    layout: 'A4_PORTRAIT_ORIGINAL_AND_COPY',
  });
  assert.ok(htmlWithContract.includes('@page { size: 210mm 297mm; margin: 0; }'));
  assert.ok(htmlWithContract.includes('ต้นฉบับ / ORIGINAL'));
  assert.ok(htmlWithContract.includes('สำเนา / COPY'));
  assert.ok(htmlWithContract.includes('00077889'));
  assert.ok(htmlWithContract.includes('TR-2569-000001'));

  const docNoContract = buildDocWithCount(1, null);
  const htmlNoContract = buildPrintableDocumentHtml({
    document: docNoContract,
    settings: BASE_SETTINGS,
    layout: 'A5_LANDSCAPE',
  });
  assert.ok(htmlNoContract.includes('@page { size: 210mm 148mm; margin: 0; }'));
  assert.equal(htmlNoContract.includes('เลขที่สัญญา:'), false);

  // Multi-page HTML renders all slices and rejects non-Electron ASCII fallback
  const multiHtml = buildPrintableDocumentHtml({
    document: doc10,
    settings: BASE_SETTINGS,
    layout: 'A4_PORTRAIT_ORIGINAL_AND_COPY',
    copyMode: 'ORIGINAL',
  });
  assert.ok(multiHtml.includes('210mm 297mm'));
  assert.ok(slices10.length >= 2);
  await assert.rejects(
    () => generateDocumentPdfBytes(doc10, BASE_SETTINGS, 'ORIGINAL', 'A4_PORTRAIT_ORIGINAL_AND_COPY'),
    (err: unknown) => err instanceof PdfEngineUnavailableError
  );
});

