import ExcelJS from 'exceljs';
import JSZip from 'jszip';
import {
  BackupManifest,
  FinancialDocument,
  PurchaseVatRecord,
  ShopSettings,
  UpdateManifest,
} from '../types/minitax';
import {
  aggregateSalesAndVatMetrics,
  computeDeterministicChecksum,
  computeExpectedManifestSignature,
  formatBuddhistDate,
  formatSatang,
  formatTaxPeriodThai,
  satangToBaht,
} from './finance';

function triggerBlobDownload(blob: Blob, filename: string) {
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
  wb.creator = 'MiniTax Lite V1.0 — Mobile Shop Edition';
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
    'รวมทั้งสิ้น',
    satangToBaht(totalBaseSatang),
    satangToBaht(totalVatSatang),
    satangToBaht(totalGrandSatang),
    '',
  ]);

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
  wb.creator = 'MiniTax Lite V1.0 — Mobile Shop Edition';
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
 * Build standalone archival HTML document representation for individual invoices/receipts inside ZIP packages
 */
function buildArchivalDocumentHtml(doc: FinancialDocument): string {
  const rowsHtml = doc.items
    .map(
      (item, i) => `
      <tr>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:center;">${i + 1}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;">
          <div><strong>${item.description}</strong></div>
          ${
            item.devices && item.devices.length > 0
              ? item.devices
                  .map(
                    (d) =>
                      `<div style="font-size:11px;color:#475569;">IMEI: ${d.imei1 || '-'}${
                        d.imei2 ? ` / ${d.imei2}` : ''
                      } | S/N: ${d.serialNumber || '-'}</div>`
                  )
                  .join('')
              : ''
          }
        </td>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:right;">${item.quantity}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:right;">${formatSatang(
          item.unitPriceSatang
        )}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:right;">${formatSatang(
          item.discountSatang
        )}</td>
        <td style="padding:6px;border:1px solid #cbd5e1;text-align:right;">${formatSatang(
          item.lineGrandTotalSatang
        )}</td>
      </tr>`
    )
    .join('');

  return `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8" />
<title>${doc.documentNumber}</title>
<style>
  body { font-family: 'Sarabun', 'Noto Sans Thai', sans-serif; color: #0f172a; padding: 24px; }
  table { width: 100%; border-collapse: collapse; margin-top: 16px; }
</style>
</head>
<body>
  <h2>${doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName}</h2>
  <p>${doc.sellerSnapshot.address}<br/>เลขประจำตัวผู้เสียภาษีอากร: ${doc.sellerSnapshot.taxId}</p>
  <hr/>
  <h3>เลขที่เอกสาร: ${doc.documentNumber} (${doc.documentType}) — วันที่: ${formatBuddhistDate(
    doc.issueDate,
    true
  )}</h3>
  <p><strong>ผู้ซื้อ:</strong> ${doc.buyerSnapshot.name} | เลขผู้เสียภาษี: ${
    doc.buyerSnapshot.taxId || '-'
  }<br/>ที่อยู่: ${doc.buyerSnapshot.address || '-'}</p>
  <table>
    <thead>
      <tr style="background:#f1f5f9;">
        <th>#</th><th>รายการสินค้า/บริการ</th><th>จำนวน</th><th>ราคาต่อหน่วย</th><th>ส่วนลด</th><th>จำนวนเงิน</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table>
  <p style="text-align:right;margin-top:16px;">
    มูลค่าก่อนภาษี: <strong>${formatSatang(doc.totalBeforeVatSatang)} บาท</strong><br/>
    ภาษีมูลค่าเพิ่ม 7%: <strong>${formatSatang(doc.vatAmountSatang)} บาท</strong><br/>
    จำนวนเงินรวมทั้งสิ้น: <strong>${formatSatang(doc.grandTotalSatang)} บาท (${
    doc.thaiAmountInWords
  })</strong>
  </p>
</body>
</html>`;
}

/**
 * One-Click Accountant Export Package (Section 30)
 * Generates e.g. MiniTax_2569-11.zip with structured folders and Excel/HTML-PDF reports.
 */
export async function generateAccountantExportPackageZip(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
  periodKey: string; // e.g. '2026-11' or '2026'
  includeSalesVat: boolean;
  includePurchaseVat: boolean;
  includeSalesSummary: boolean;
  includeDocumentCopies: boolean;
  includeCancelledDocs: boolean;
}): Promise<{ fileName: string; warnings: string[] }> {
  const {
    settings,
    documents,
    purchaseVatRecords,
    periodKey,
    includeSalesVat,
    includePurchaseVat,
    includeSalesSummary,
    includeDocumentCopies,
    includeCancelledDocs,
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
      `ยอดขายไม่รวมภาษีมูลค่าเพิ่ม: ${formatSatang(metrics.salesExclVatSatang)} บาท`,
      `ภาษีขาย (Output VAT): ${formatSatang(metrics.outputVatSatang)} บาท`,
      `ภาษีซื้อขอคืนได้ (Deductible Input VAT): ${formatSatang(deductibleInputVat)} บาท`,
      `ภาษีซื้อต้องห้าม (Non-deductible Input VAT): ${formatSatang(nonDeductibleInputVat)} บาท`,
      `ประมาณการภาษีมูลค่าเพิ่มสุทธิ: ${formatSatang(estimatedNetVat)} บาท (${
        estimatedNetVat >= 0 ? 'ประมาณการภาษีที่ต้องชำระ' : 'ประมาณการภาษีชำระเกิน'
      })`,
      ``,
      `หมายเหตุทางกฎหมาย: ข้อมูลนี้เป็นประมาณการภาษีมูลค่าเพิ่มสุทธิเพื่อเตรียมส่งให้สำนักงานบัญชีตรวจสอบ ไม่ใช่แบบ ภ.พ.30 ที่ยื่นต่อกรมสรรพากรโดยอัตโนมัติ`,
    ].join('\n');

    zip.file('07_สรุปภาษีมูลค่าเพิ่ม.txt', summaryText);
  }

  if (includeDocumentCopies) {
    const taxFolder = zip.folder('08_ใบกำกับภาษี');
    const recFolder = zip.folder('09_ใบเสร็จรับเงิน');
    const cnDnFolder = zip.folder('10_ใบลดหนี้และใบเพิ่มหนี้');

    for (const doc of filteredDocs) {
      const html = buildArchivalDocumentHtml(doc);
      if (['TAX', 'STAX', 'TR'].includes(doc.documentType)) {
        taxFolder?.file(`${doc.documentNumber}.html`, html);
      } else if (doc.documentType === 'REC') {
        recFolder?.file(`${doc.documentNumber}.html`, html);
      } else if (['CN', 'DN'].includes(doc.documentType)) {
        cnDnFolder?.file(`${doc.documentNumber}.html`, html);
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
    zip.file('11_เอกสารยกเลิก.xlsx', cancelledBuf);
  }

  // Check missing purchase attachments
  const missingAttachments = filteredPurchase.filter((p) => p.attachments.length === 0);
  if (missingAttachments.length > 0) {
    warnings.push(
      `มีรายการภาษีซื้อ ${missingAttachments.length} รายการที่ยังไม่ได้แนบไฟล์สแกนใบกำกับภาษีซื้อต้นฉบับในโฟลเดอร์ 12_หลักฐานภาษีซื้อ`
    );
  }

  const zipFolder12 = zip.folder('12_หลักฐานภาษีซื้อ');
  filteredPurchase.forEach((p) => {
    p.attachments.forEach((att) => {
      zipFolder12?.file(
        `${p.invoiceNumber}_${att.fileName}.meta.json`,
        JSON.stringify({ invoiceNumber: p.invoiceNumber, supplier: p.supplierName, attachment: att }, null, 2)
      );
    });
  });

  const blob = await zip.generateAsync({ type: 'blob' });
  const fileName = `MiniTax_${bePeriod}.zip`;
  triggerBlobDownload(blob, fileName);

  return { fileName, warnings };
}

/**
 * Generate Complete System Backup Archive ZIP (Section 37)
 */
export async function downloadSystemBackupZip(params: {
  fileName: string;
  manifest: BackupManifest;
  fullJsonState: string;
  settings: ShopSettings;
}) {
  const zip = new JSZip();
  zip.file('manifest.json', JSON.stringify(params.manifest, null, 2));
  zip.file('config.json', JSON.stringify(params.settings, null, 2));
  zip.folder('Data')?.file('minitax.db.snapshot.json', params.fullJsonState);
  zip.folder('Documents')?.file('README.txt', 'โฟลเดอร์จัดเก็บสำเนาเอกสารใบกำกับภาษีและใบเสร็จรับเงินแยกตามปี พ.ศ. และเดือน');
  zip.folder('PurchaseAttachments')?.file('README.txt', 'โฟลเดอร์จัดเก็บหลักฐานใบกำกับภาษีซื้อ');
  zip.folder('Assets');
  zip.folder('Templates');
  zip.folder('Reports');

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, params.fileName);
}

/**
 * Generate a Signed or Unsigned Sample Offline Update ZIP Package (Section 42) so users/testers can test offline update validation
 */
export async function downloadSampleOfflineUpdateZip(mode: 'VALID_SIGNED' | 'TAMPERED' | 'DOWNGRADE') {
  const zip = new JSZip();
  const exeSimContent =
    mode === 'TAMPERED'
      ? 'MiniTax.exe-binary-TAMPERED-PAYLOAD'
      : 'MiniTax.exe-binary-v1.1.0-official-release';
  const expectedExeChecksum = computeDeterministicChecksum(
    'MiniTax.exe-binary-v1.1.0-official-release'
  );

  const manifest: UpdateManifest = {
    packageFormatVersion: '1.0',
    applicationIdentifier: 'com.minitax.lite.mobileshop',
    targetApplicationVersion: mode === 'DOWNGRADE' ? '0.9.0' : '1.1.0',
    minimumSupportedSourceVersion: '1.0.0',
    supportedOs: 'win32-x64',
    supportedArchitecture: 'x64',
    requiredDatabaseSchemaVersion: 1,
    targetDatabaseSchemaVersion: 1,
    releaseDate: '2026-11-26',
    authorizedFilePaths: ['Application/MiniTax.exe'],
    fileChecksums: {
      'Application/MiniTax.exe': expectedExeChecksum,
    },
    migrationRequirements: [],
    releaseNotesTh:
      'MiniTax Lite V1.1.0 — Mobile Shop Edition:\n1. เพิ่มประสิทธิภาพการค้นหาหมายเลขเครื่อง IMEI สำหรับฐานข้อมูลมากกว่า 100,000 รายการ\n2. ปรับปรุงชุดส่งออกเอกสารสำนักงานบัญชีรายเดือนและรายปี\n3. รักษาข้อมูลเดิมและลำดับเลขที่เอกสารทั้งหมด 100%',
  };

  const signature = computeExpectedManifestSignature(manifest);

  zip.file('update-manifest.json', JSON.stringify(manifest, null, 2));
  zip.file('manifest.sig', signature);
  zip.file('release-notes-th.txt', manifest.releaseNotesTh);
  zip.folder('Application')?.file('MiniTax.exe', exeSimContent);

  const fileName =
    mode === 'VALID_SIGNED'
      ? 'MiniTax_Update_V1.1.0.zip'
      : mode === 'TAMPERED'
      ? 'MiniTax_Update_V1.1.0_TAMPERED.zip'
      : 'MiniTax_Update_V0.9.0_DOWNGRADE.zip';

  const blob = await zip.generateAsync({ type: 'blob' });
  triggerBlobDownload(blob, fileName);
}
