import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  BackupManifest,
  FinancialDocument,
  PrintLayoutMode,
  PurchaseVatRecord,
  ShopSettings,
} from '../types/minitax';
import {
  aggregateSalesAndVatMetrics,
  formatBuddhistDate,
  formatSatang,
  formatTaxPeriodThai,
  satangToBaht,
} from './finance';
import { sha256Hex } from './maintenance';
import { generateDocumentPdfBytes, getCanonicalPdfRelativePath } from './pdfEngine';
import { DEFAULT_PRINT_LAYOUT } from './printLayout';

function triggerBlobDownload(blob: Blob, filename: string) {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

/**
 * Generate Sales VAT Report (รายงานภาษีขาย) as ExcelJS Buffer
 */
export async function generateSalesVatWorkbookBuffer(
  settings: ShopSettings,
  documents: FinancialDocument[],
  periodLabel: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MiniTax Lite V1.1 — Simple Mobile Shop Edition';
  wb.created = new Date();

  const ws = wb.addWorksheet('รายงานภาษีขาย');

  ws.addRow([`รายงานภาษีขาย — ${settings.legalName || settings.shopName}`]);
  ws.addRow([
    `เลขประจำตัวผู้เสียภาษีอากร: ${settings.taxId} (${
      settings.branchType === 'HEAD_OFFICE' ? 'สำนักงานใหญ่' : `สาขาที่ ${settings.branchCode}`
    })`,
  ]);
  ws.addRow([`งวดภาษี / ช่วงเวลา: ${periodLabel}`]);
  ws.addRow([]);

  ws.addRow([
    'ลำดับ',
    'วัน/เดือน/ปี',
    'เลขที่ใบกำกับภาษี',
    'ประเภท',
    'เลขที่สัญญา',
    'ชื่อผู้ซื้อสินค้า/ผู้รับบริการ',
    'เลขผู้เสียภาษีผู้ซื้อ',
    'สถานประกอบการ',
    'มูลค่าสินค้า/บริการ (บาท)',
    'จำนวนเงินภาษีมูลค่าเพิ่ม (บาท)',
    'ยอดรวมทั้งสิ้น (บาท)',
    'สถานะ',
  ]);

  const vatDocs = documents.filter(
    (d) =>
      d.status !== 'DRAFT' &&
      ['TAX', 'STAX', 'TR', 'CN', 'DN'].includes(d.documentType) &&
      d.recognizesOutputVat
  );

  let totalBaseSatang = 0;
  let totalVatSatang = 0;
  let totalGrandSatang = 0;

  vatDocs.forEach((doc, idx) => {
    const sign = doc.documentType === 'CN' ? -1 : 1;
    const isActive = doc.status === 'ISSUED';
    const baseSatang = isActive ? doc.totalBeforeVatSatang * sign : 0;
    const vatSatang = isActive ? doc.vatAmountSatang * sign : 0;
    const grandSatang = isActive ? doc.grandTotalSatang * sign : 0;

    totalBaseSatang += baseSatang;
    totalVatSatang += vatSatang;
    totalGrandSatang += grandSatang;

    ws.addRow([
      idx + 1,
      formatBuddhistDate(doc.taxDate),
      doc.documentNumber,
      doc.documentType,
      doc.contractNumber || '',
      doc.status === 'CANCELLED' ? `${doc.buyerSnapshot.name} (ยกเลิก)` : doc.buyerSnapshot.name,
      doc.buyerSnapshot.taxId || '-',
      doc.buyerSnapshot.branchType === 'HEAD_OFFICE'
        ? 'สำนักงานใหญ่'
        : `สาขา ${doc.buyerSnapshot.branchCode || ''}`,
      satangToBaht(baseSatang),
      satangToBaht(vatSatang),
      satangToBaht(grandSatang),
      doc.status === 'ISSUED' ? 'ปกติ' : doc.status === 'CANCELLED' ? 'ยกเลิก' : 'ออกแทนแล้ว',
    ]);
  });

  ws.addRow([
    '',
    '',
    '',
    '',
    '',
    '',
    '',
    'รวมทั้งสิ้น',
    satangToBaht(totalBaseSatang),
    satangToBaht(totalVatSatang),
    satangToBaht(totalGrandSatang),
    '',
  ]);

  return await wb.xlsx.writeBuffer();
}

/**
 * Generate Document Register & Sales Summary Workbook as ExcelJS Buffer
 */
export async function generateDocumentRegisterWorkbookBuffer(
  settings: ShopSettings,
  documents: FinancialDocument[],
  periodLabel: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MiniTax Lite V1.1 — Simple Mobile Shop Edition';
  wb.created = new Date();

  const ws = wb.addWorksheet('ทะเบียนเอกสาร');
  ws.addRow([`ทะเบียนเอกสารทั้งหมด — ${settings.legalName || settings.shopName}`]);
  ws.addRow([`ช่วงเวลา: ${periodLabel}`]);
  ws.addRow([]);
  ws.addRow([
    'ลำดับ',
    'วันที่ออกเอกสาร',
    'เลขที่เอกสาร',
    'ประเภท',
    'เลขที่สัญญา',
    'ลูกค้า',
    'รายการสินค้า / IMEI',
    'วิธีชำระเงิน',
    'ราคาก่อน VAT (บาท)',
    'ภาษีมูลค่าเพิ่ม (บาท)',
    'ยอดรวม (บาท)',
    'สถานะ',
  ]);

  documents
    .filter((d) => d.status !== 'DRAFT')
    .forEach((doc, idx) => {
      const itemSummary = doc.items
        .map((it) => {
          const imeis = (it.devices || [])
            .map((dev) => dev.imei1 || dev.serialNumber)
            .filter(Boolean)
            .join('/');
          return imeis ? `${it.description} [IMEI:${imeis}]` : it.description;
        })
        .join(', ');

      ws.addRow([
        idx + 1,
        formatBuddhistDate(doc.issueDate),
        doc.documentNumber,
        doc.documentType,
        doc.contractNumber || '',
        doc.buyerSnapshot.name,
        itemSummary,
        doc.paymentMethod,
        satangToBaht(doc.totalBeforeVatSatang),
        satangToBaht(doc.vatAmountSatang),
        satangToBaht(doc.grandTotalSatang),
        doc.status === 'ISSUED' ? 'ปกติ' : doc.status === 'CANCELLED' ? 'ยกเลิก' : 'ออกแทนแล้ว',
      ]);
    });

  return await wb.xlsx.writeBuffer();
}

/**
 * Generate Purchase VAT Report (รายงานภาษีซื้อ) as ExcelJS Buffer
 */
export async function generatePurchaseVatWorkbookBuffer(
  settings: ShopSettings,
  records: PurchaseVatRecord[],
  periodLabel: string
): Promise<ArrayBuffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'MiniTax Lite V1.1 — Simple Mobile Shop Edition';
  const ws = wb.addWorksheet('รายงานภาษีซื้อ');

  ws.addRow([`รายงานภาษีซื้อ — ${settings.legalName || settings.shopName}`]);
  ws.addRow([
    `เลขประจำตัวผู้เสียภาษีอากร: ${settings.taxId} (${
      settings.branchType === 'HEAD_OFFICE' ? 'สำนักงานใหญ่' : `สาขาที่ ${settings.branchCode}`
    })`,
  ]);
  ws.addRow([`งวดภาษี / ช่วงเวลา: ${periodLabel}`]);
  ws.addRow([]);

  ws.addRow([
    'ลำดับ',
    'วันที่ใบกำกับภาษี',
    'เลขที่ใบกำกับภาษีซื้อ',
    'ชื่อผู้ขายสินค้า/ผู้ให้บริการ',
    'เลขผู้เสียภาษีผู้ขาย',
    'สถานประกอบการ',
    'มูลค่าสินค้า/บริการ (บาท)',
    'ภาษีซื้อทั้งหมด (บาท)',
    'ภาษีซื้อขอคืนได้ (บาท)',
    'ภาษีซื้อต้องห้าม (บาท)',
    'หมายเหตุ',
  ]);

  let sumBase = 0;
  let sumVat = 0;
  let sumDeductible = 0;
  let sumNonDeductible = 0;

  records.forEach((rec, idx) => {
    sumBase += rec.taxableAmountSatang;
    sumVat += rec.vatAmountSatang;
    sumDeductible += rec.deductibleVatSatang;
    sumNonDeductible += rec.nonDeductibleVatSatang;

    ws.addRow([
      idx + 1,
      formatBuddhistDate(rec.invoiceDate),
      rec.invoiceNumber,
      rec.supplierName,
      rec.supplierTaxId,
      rec.branchType === 'HEAD_OFFICE' ? 'สำนักงานใหญ่' : `สาขา ${rec.branchCode}`,
      satangToBaht(rec.taxableAmountSatang),
      satangToBaht(rec.vatAmountSatang),
      satangToBaht(rec.deductibleVatSatang),
      satangToBaht(rec.nonDeductibleVatSatang),
      rec.notes || '',
    ]);
  });

  ws.addRow([
    '',
    '',
    '',
    '',
    '',
    'รวมทั้งสิ้น',
    satangToBaht(sumBase),
    satangToBaht(sumVat),
    satangToBaht(sumDeductible),
    satangToBaht(sumNonDeductible),
    '',
  ]);

  return await wb.xlsx.writeBuffer();
}

/**
 * Download Sales or Document History Excel (.xlsx) directly
 */
export async function exportDocumentsToExcel(
  settings: ShopSettings,
  documents: FinancialDocument[],
  filename = 'MiniTax_รายงานเอกสาร.xlsx'
) {
  const buf = await generateSalesVatWorkbookBuffer(settings, documents, 'ข้อมูลตามตัวกรองปัจจุบัน');
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename);
}

/**
 * Download Purchase VAT Excel (.xlsx) directly
 */
export async function exportPurchaseVatToExcel(
  settings: ShopSettings,
  records: PurchaseVatRecord[],
  filename = 'MiniTax_รายงานภาษีซื้อ.xlsx'
) {
  const buf = await generatePurchaseVatWorkbookBuffer(settings, records, 'ข้อมูลตามตัวกรองปัจจุบัน');
  const blob = new Blob([buf], {
    type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  });
  triggerBlobDownload(blob, filename);
}

/**
 * One-Click Accountant Export Package
 * Generates MiniTax_{BE_PERIOD}.zip with Excel reports (including contractNumber) and REAL PDF files.
 */
export async function generateAccountantExportPackageZip(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
  periodKey: string;
  includeSalesVat?: boolean;
  includePurchaseVat?: boolean;
  includeSalesSummary?: boolean;
  includeDocumentCopies?: boolean;
  includeCancelledDocs?: boolean;
}): Promise<{ fileName: string; warnings: string[]; pdfCount: number }> {
  const {
    settings,
    documents,
    purchaseVatRecords,
    periodKey,
    includeSalesVat = true,
    includePurchaseVat = true,
    includeSalesSummary = true,
    includeDocumentCopies = true,
    includeCancelledDocs = true,
  } = params;

  const zip = new JSZip();
  const warnings: string[] = [];

  const filteredDocs = documents.filter(
    (d) => d.status !== 'DRAFT' && d.taxPeriod.startsWith(periodKey)
  );
  const filteredPurchase = purchaseVatRecords.filter((p) => p.taxPeriod.startsWith(periodKey));

  const yearNum = Number(periodKey.slice(0, 4)) || 2026;
  const bePeriod =
    periodKey.length === 7
      ? `${yearNum + 543}-${periodKey.slice(5, 7)}`
      : `${yearNum + 543}`;
  const periodLabelThai =
    periodKey.length === 7 ? formatTaxPeriodThai(periodKey) : `ประจำปี พ.ศ. ${yearNum + 543}`;

  if (includeSalesVat) {
    const salesBuf = await generateSalesVatWorkbookBuffer(
      settings,
      filteredDocs,
      periodLabelThai
    );
    zip.file('01_รายงานภาษีขาย.xlsx', salesBuf);
  }

  const regBuf = await generateDocumentRegisterWorkbookBuffer(
    settings,
    filteredDocs,
    periodLabelThai
  );
  zip.file('02_ทะเบียนเอกสารและสรุปยอดขาย.xlsx', regBuf);

  if (includePurchaseVat) {
    const purchaseBuf = await generatePurchaseVatWorkbookBuffer(
      settings,
      filteredPurchase,
      periodLabelThai
    );
    zip.file('03_รายงานภาษีซื้อ.xlsx', purchaseBuf);

    if (filteredPurchase.length === 0) {
      warnings.push(
        `ไม่พบรายการบันทึกภาษีซื้อในงวด ${periodLabelThai} กรุณาตรวจสอบว่ามีใบกำกับภาษีซื้อที่ยังไม่ได้บันทึกหรือไม่`
      );
    }
  }

  const metrics = aggregateSalesAndVatMetrics(filteredDocs);
  const deductibleInputVat = filteredPurchase.reduce((s, r) => s + r.deductibleVatSatang, 0);
  const nonDeductibleInputVat = filteredPurchase.reduce((s, r) => s + r.nonDeductibleVatSatang, 0);
  const estimatedNetVat = metrics.outputVatSatang - deductibleInputVat;

  if (includeSalesSummary) {
    const summaryText = [
      `สรุปภาษีมูลค่าเพิ่มและยอดขาย (${periodLabelThai})`,
      `ร้านค้า: ${settings.legalName || settings.shopName}`,
      `เลขประจำตัวผู้เสียภาษีอากร: ${settings.taxId}`,
      `--------------------------------------------------`,
      `ยอดขายรวมภาษี (Gross Sales): ${formatSatang(metrics.grossSalesSatang)} บาท`,
      `ยอดขายไม่รวมภาษีมูลค่าเพิ่ม: ${formatSatang(metrics.salesExclVatSatang)} บาท`,
      `ภาษีขาย (Output VAT): ${formatSatang(metrics.outputVatSatang)} บาท`,
      `ภาษีซื้อขอคืนได้ (Deductible Input VAT): ${formatSatang(deductibleInputVat)} บาท`,
      `ภาษีซื้อต้องห้าม (Non-deductible Input VAT): ${formatSatang(nonDeductibleInputVat)} บาท`,
      `ประมาณการภาษีมูลค่าเพิ่มสุทธิ: ${formatSatang(estimatedNetVat)} บาท (${
        estimatedNetVat >= 0 ? 'ประมาณการภาษีที่ต้องชำระ' : 'ประมาณการภาษีชำระเกิน'
      })`,
      ``,
      `หมายเหตุทางกฎหมาย: ข้อมูลนี้เป็นประมาณการภาษีมูลค่าเพิ่มสุทธิเพื่อเตรียมส่งให้สำนักงานบัญชีตรวจสอบ ไม่ใช่แบบ ภ.พ.30 ที่ยื่นต่อกรมสรรพากรโดยอัตโนมัติ และไฟล์ PDF ในชุดนี้เป็นเอกสารใบกำกับภาษี/ใบเสร็จรับเงินทั่วไป ไม่ใช่ e-Tax Invoice ที่รับรองโดยกรมสรรพากร`,
    ].join('\n');

    zip.file('07_สรุปภาษีมูลค่าเพิ่ม.txt', summaryText);
  }

  let pdfCount = 0;
  if (includeDocumentCopies) {
    const taxFolder = zip.folder('08_ใบกำกับภาษี');
    const recFolder = zip.folder('09_ใบเสร็จรับเงิน');
    const cnDnFolder = zip.folder('10_ใบลดหนี้และใบเพิ่มหนี้');

    for (const doc of filteredDocs) {
      const pdfBytes = await generateDocumentPdfBytes(doc, settings, 'COPY');
      pdfCount++;
      if (['TAX', 'STAX', 'TR'].includes(doc.documentType)) {
        taxFolder?.file(`${doc.documentNumber}.pdf`, pdfBytes);
      } else if (doc.documentType === 'REC') {
        recFolder?.file(`${doc.documentNumber}.pdf`, pdfBytes);
      } else if (['CN', 'DN'].includes(doc.documentType)) {
        cnDnFolder?.file(`${doc.documentNumber}.pdf`, pdfBytes);
      }
    }
  }

  if (includeCancelledDocs) {
    const cancelled = filteredDocs.filter((d) => d.status === 'CANCELLED');
    const cancelledBuf = await generateSalesVatWorkbookBuffer(
      settings,
      cancelled,
      `เอกสารยกเลิก (${periodLabelThai})`
    );
    zip.file('11_ทะเบียนเอกสารยกเลิก.xlsx', cancelledBuf);
  }

  const missingAttachments = filteredPurchase.filter((p) => p.attachments.length === 0);
  if (missingAttachments.length > 0) {
    warnings.push(
      `มีรายการภาษีซื้อ ${missingAttachments.length} รายการที่ยังไม่ได้แนบไฟล์ใบกำกับภาษีซื้อต้นฉบับในโฟลเดอร์ 12_หลักฐานภาษีซื้อ`
    );
  }

  const zipFolder12 = zip.folder('12_หลักฐานภาษีซื้อ');
  filteredPurchase.forEach((p) => {
    p.attachments.forEach((att) => {
      zipFolder12?.file(
        `${p.invoiceNumber}_${att.fileName}.meta.json`,
        JSON.stringify(
          { invoiceNumber: p.invoiceNumber, supplier: p.supplierName, attachment: att },
          null,
          2
        )
      );
    });
  });

  const blob = await zip.generateAsync({ type: 'blob' });
  const fileName = `MiniTax_${bePeriod}.zip`;
  triggerBlobDownload(blob, fileName);

  return { fileName, warnings, pdfCount };
}

/**
 * Generate Complete System Backup Archive ZIP with real SHA-256 hashes in manifest.json.
 */
export async function buildSystemBackupZipBytes(params: {
  manifest: BackupManifest;
  fullJsonState: string;
  settings: ShopSettings;
  documents?: FinancialDocument[];
}): Promise<{ zipBytes: Uint8Array; verifiedManifest: BackupManifest }> {
  const zip = new JSZip();
  const manifestFiles: BackupManifest['files'] = [];

  const configStr = JSON.stringify(params.settings, null, 2);
  zip.file('config.json', configStr);
  manifestFiles.push({
    path: 'config.json',
    checksum: await sha256Hex(configStr),
    sizeBytes: new TextEncoder().encode(configStr).byteLength,
  });

  zip.folder('Data')?.file('minitax.db.snapshot.json', params.fullJsonState);
  manifestFiles.push({
    path: 'Data/minitax.db.snapshot.json',
    checksum: await sha256Hex(params.fullJsonState),
    sizeBytes: new TextEncoder().encode(params.fullJsonState).byteLength,
  });

  if (params.documents && params.documents.length > 0) {
    for (const doc of params.documents) {
      if (doc.status === 'DRAFT') continue;
      const relPath = getCanonicalPdfRelativePath(doc);
      const pdfBytes = await generateDocumentPdfBytes(doc, params.settings, 'ORIGINAL');
      zip.file(relPath, pdfBytes);
      manifestFiles.push({
        path: relPath,
        checksum: await sha256Hex(pdfBytes),
        sizeBytes: pdfBytes.byteLength,
      });
    }
  } else {
    zip
      .folder('Documents')
      ?.file('README.txt', 'โฟลเดอร์จัดเก็บเอกสาร PDF แยกตามปี พ.ศ. และเดือน');
  }

  zip.folder('Attachments')?.file('README.txt', 'โฟลเดอร์จัดเก็บหลักฐานใบกำกับภาษีซื้อ');
  if (params.settings.logoDataUrl) {
    zip.folder('Assets')?.file('shop_logo.txt', params.settings.logoDataUrl);
  } else {
    zip.folder('Assets');
  }
  zip.folder('Reports');

  const verifiedManifest: BackupManifest = {
    ...params.manifest,
    files: manifestFiles,
  };
  zip.file('manifest.json', JSON.stringify(verifiedManifest, null, 2));

  const zipBytes = await zip.generateAsync({ type: 'uint8array' });
  return { zipBytes, verifiedManifest };
}

export async function downloadSystemBackupZip(params: {
  fileName: string;
  manifest: BackupManifest;
  fullJsonState: string;
  settings: ShopSettings;
  documents?: FinancialDocument[];
}): Promise<BackupManifest> {
  const { zipBytes, verifiedManifest } = await buildSystemBackupZipBytes(params);
  const blob = new Blob([zipBytes as unknown as BlobPart], { type: 'application/zip' });
  triggerBlobDownload(blob, params.fileName);
  return verifiedManifest;
}

/**
 * Verify and extract a System Backup ZIP or JSON snapshot for safe restoration.
 */
export async function parseAndVerifyBackupFile(
  file: File | { name: string; arrayBuffer: () => Promise<ArrayBuffer> }
): Promise<{
  ok: boolean;
  fileName: string;
  backupDate: string;
  docCount: number;
  verifiedFileCount: number;
  rawJson: string;
  errorTh?: string;
}> {
  const lower = file.name.toLowerCase();
  const buffer = await file.arrayBuffer();

  if (lower.endsWith('.json')) {
    const rawJson = new TextDecoder('utf-8').decode(new Uint8Array(buffer));
    try {
      const parsed = JSON.parse(rawJson);
      if (!parsed.settings || !Array.isArray(parsed.documents)) {
        return {
          ok: false,
          fileName: file.name,
          backupDate: '',
          docCount: 0,
          verifiedFileCount: 0,
          rawJson: '',
          errorTh: 'ไฟล์ JSON ไม่มีโครงสร้างฐานข้อมูล MiniTax Lite ที่ถูกต้อง',
        };
      }
      return {
        ok: true,
        fileName: file.name,
        backupDate: parsed.manifest?.exportedAt?.slice(0, 10) || new Date().toISOString().slice(0, 10),
        docCount: parsed.documents.length,
        verifiedFileCount: 1,
        rawJson,
      };
    } catch {
      return {
        ok: false,
        fileName: file.name,
        backupDate: '',
        docCount: 0,
        verifiedFileCount: 0,
        rawJson: '',
        errorTh: 'ไม่สามารถอ่านไฟล์ JSON ได้ รูปแบบไฟล์ไม่ถูกต้อง',
      };
    }
  }

  if (!lower.endsWith('.zip')) {
    return {
      ok: false,
      fileName: file.name,
      backupDate: '',
      docCount: 0,
      verifiedFileCount: 0,
      rawJson: '',
      errorTh: 'กรุณาเลือกไฟล์สำรองข้อมูลนามสกุล .zip หรือ .json',
    };
  }

  try {
    const zip = await JSZip.loadAsync(buffer);
    const manifestEntry = zip.file('manifest.json');
    const snapshotEntry = zip.file('Data/minitax.db.snapshot.json');
    if (!manifestEntry || !snapshotEntry) {
      return {
        ok: false,
        fileName: file.name,
        backupDate: '',
        docCount: 0,
        verifiedFileCount: 0,
        rawJson: '',
        errorTh: 'ไฟล์ Backup ZIP ไม่สมบูรณ์ (ไม่พบ manifest.json หรือ Data/minitax.db.snapshot.json)',
      };
    }

    const manifest = JSON.parse(await manifestEntry.async('string')) as BackupManifest;
    let verifiedCount = 0;
    for (const f of manifest.files || []) {
      const entry = zip.file(f.path);
      if (!entry) {
        return {
          ok: false,
          fileName: file.name,
          backupDate: '',
          docCount: 0,
          verifiedFileCount: verifiedCount,
          rawJson: '',
          errorTh: `ไฟล์สำรองข้อมูลไม่ครบถ้วน: ขาดไฟล์ ${f.path}`,
        };
      }
      if (/^[0-9a-f]{64}$/i.test(f.checksum)) {
        const bytes = await entry.async('uint8array');
        const actual = await sha256Hex(bytes);
        if (actual.toLowerCase() !== f.checksum.toLowerCase()) {
          return {
            ok: false,
            fileName: file.name,
            backupDate: '',
            docCount: 0,
            verifiedFileCount: verifiedCount,
            rawJson: '',
            errorTh: `ไฟล์ ${f.path} ในชุดสำรองข้อมูลเสียหาย (SHA-256 ไม่ตรงกัน)`,
          };
        }
      }
      verifiedCount++;
    }

    const rawJson = await snapshotEntry.async('string');
    const parsed = JSON.parse(rawJson);
    return {
      ok: true,
      fileName: file.name,
      backupDate: manifest.createdAt?.slice(0, 10) || parsed.manifest?.exportedAt?.slice(0, 10) || '',
      docCount: Array.isArray(parsed.documents) ? parsed.documents.length : 0,
      verifiedFileCount: verifiedCount,
      rawJson,
    };
  } catch {
    return {
      ok: false,
      fileName: file.name,
      backupDate: '',
      docCount: 0,
      verifiedFileCount: 0,
      rawJson: '',
      errorTh: 'ไม่สามารถเปิดไฟล์ Backup ZIP ได้ ไฟล์อาจเสียหาย',
    };
  }
}

/**
 * Build a ZIP archive containing individual PDF files for every selected document.
 * Preserves exact selection order and avoids blocking UI on large batches (e.g. 100 docs).
 */
export async function generateBulkDocumentsPdfZipBlob(params: {
  documents: FinancialDocument[];
  settings: ShopSettings;
  copyMode?: 'ORIGINAL' | 'COPY';
  layout?: PrintLayoutMode;
}): Promise<{ blob: Blob; fileName: string; fileCount: number }> {
  const { documents, settings, copyMode = 'ORIGINAL' } = params;
  if (!documents || documents.length === 0) {
    throw new Error('กรุณาเลือกอย่างน้อย 1 เอกสารสำหรับส่งออก ZIP');
  }

  const activeLayout = params.layout || settings.printLayout || DEFAULT_PRINT_LAYOUT;
  const zip = new JSZip();
  const manifestLines: string[] = [
    `MiniTax Lite V1.1 — PDF Batch Archive`,
    `GeneratedAt: ${new Date().toISOString()}`,
    `TotalDocuments: ${documents.length}`,
    `Layout: ${activeLayout}`,
    '',
  ];

  for (let i = 0; i < documents.length; i++) {
    const doc = documents[i];
    const pdfBytes = await generateDocumentPdfBytes(doc, settings, copyMode, activeLayout);
    const safeDocNo = (doc.documentNumber || `DOC-${i + 1}`).replace(/[^a-zA-Z0-9_-]/g, '_');
    const orderPrefix = String(i + 1).padStart(3, '0');
    const pdfName = `${orderPrefix}_${safeDocNo}.pdf`;
    zip.file(pdfName, pdfBytes);
    manifestLines.push(
      `${orderPrefix}. ${doc.documentNumber} | ${doc.issueDate} | ${doc.buyerSnapshot.name} | THB ${formatSatang(
        doc.grandTotalSatang
      )}`
    );

    if ((i + 1) % 15 === 0) {
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }

  zip.file('manifest.txt', manifestLines.join('\n'));
  const blob = await zip.generateAsync({ type: 'blob' });
  const stamp = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const fileName = `MiniTax_PDF_Batch_${documents.length}docs_${stamp}.zip`;

  return { blob, fileName, fileCount: documents.length };
}

export async function exportBulkDocumentsPdfZip(params: {
  documents: FinancialDocument[];
  settings: ShopSettings;
  copyMode?: 'ORIGINAL' | 'COPY';
  layout?: PrintLayoutMode;
}): Promise<{ fileName: string; fileCount: number }> {
  const { blob, fileName, fileCount } = await generateBulkDocumentsPdfZipBlob(params);
  triggerBlobDownload(blob, fileName);
  return { fileName, fileCount };
}
