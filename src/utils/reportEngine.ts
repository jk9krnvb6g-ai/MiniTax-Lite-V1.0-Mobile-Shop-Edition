import { FinancialDocument, PurchaseVatRecord, ShopSettings } from '../types/minitax';
import {
  aggregateSalesAndVatMetrics,
  formatBuddhistDate,
  formatSatang,
} from './finance';
import { DOCUMENT_TYPE_LABELS_TH } from './documentLabels';
import { renderHtmlToPdfBytes, triggerBlobDownloadInBrowser } from './pdfEngine';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function buildReportShellHtml(params: {
  title: string;
  subtitle?: string;
  settings: ShopSettings;
  periodLabel: string;
  filterSummary?: string;
  recordCount: number;
  orientation: 'portrait' | 'landscape';
  bodyHtml: string;
  legalNote?: string;
}): string {
  const {
    title,
    subtitle,
    settings,
    periodLabel,
    filterSummary,
    recordCount,
    orientation,
    bodyHtml,
    legalNote,
  } = params;
  const generatedAt = new Date().toLocaleString('th-TH', {
    dateStyle: 'medium',
    timeStyle: 'short',
  });
  const branchText =
    settings.branchType === 'HEAD_OFFICE'
      ? 'สำนักงานใหญ่ (00000)'
      : `สาขาที่ ${settings.branchCode || '00001'}`;

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(title)}</title>
  <style>
    @page {
      size: A4 ${orientation};
      margin: 12mm 10mm 14mm 10mm;
      @bottom-right {
        content: "หน้า " counter(page) " / " counter(pages);
        font-family: 'Noto Sans Thai', 'Sarabun', 'Tahoma', sans-serif;
        font-size: 8.5pt;
        color: #64748b;
      }
      @bottom-left {
        content: "MiniTax Lite V2.0 — รายงานสำหรับพิมพ์และตรวจสอบทางบัญชี";
        font-family: 'Noto Sans Thai', 'Sarabun', 'Tahoma', sans-serif;
        font-size: 8pt;
        color: #94a3b8;
      }
    }
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Noto Sans Thai', 'Sarabun', 'Leelawadee UI', 'Tahoma', sans-serif;
      font-size: 9.5pt;
      line-height: 1.35;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .report-header {
      border-bottom: 2px solid #0f172a;
      padding-bottom: 8px;
      margin-bottom: 10px;
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 16px;
    }
    .shop-meta { flex: 1; min-width: 0; }
    .shop-name { font-size: 13pt; font-weight: 700; margin: 0 0 2px 0; color: #0f172a; }
    .shop-sub { font-size: 8.5pt; color: #334155; margin: 0; word-break: break-word; }
    .report-title-box { text-align: right; flex-shrink: 0; max-width: 48%; }
    .report-title { font-size: 14pt; font-weight: 700; margin: 0; color: #0f172a; }
    .report-subtitle { font-size: 9pt; color: #475569; margin: 2px 0 0 0; }
    .meta-strip {
      display: grid;
      grid-template-columns: repeat(3, minmax(0, 1fr));
      gap: 6px 14px;
      padding: 6px 10px;
      margin-bottom: 10px;
      background: #f8fafc;
      border: 1px solid #cbd5e1;
      border-radius: 4px;
      font-size: 8.5pt;
    }
    .meta-strip strong { color: #0f172a; }
    .kpi-grid {
      display: grid;
      grid-template-columns: repeat(4, minmax(0, 1fr));
      gap: 8px;
      margin-bottom: 12px;
    }
    .kpi-box {
      border: 1px solid #cbd5e1;
      border-left: 3px solid #334155;
      border-radius: 4px;
      padding: 6px 9px;
      background: #ffffff;
    }
    .kpi-label { font-size: 8pt; color: #475569; }
    .kpi-value { font-size: 11.5pt; font-weight: 700; color: #0f172a; margin-top: 2px; font-variant-numeric: tabular-nums; }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 8.5pt;
      line-height: 1.28;
    }
    thead { display: table-header-group; }
    tfoot { display: table-row-group; }
    tr { break-inside: avoid; page-break-inside: avoid; }
    th {
      background: #f1f5f9;
      color: #0f172a;
      font-weight: 700;
      border-top: 1.5px solid #0f172a;
      border-bottom: 1.5px solid #0f172a;
      padding: 5px 6px;
      text-align: left;
    }
    td {
      border-bottom: 1px solid #e2e8f0;
      padding: 4.5px 6px;
      vertical-align: top;
      word-break: break-word;
    }
    tbody tr:nth-child(even) td { background: #f8fafc; }
    .num { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
    .center { text-align: center; }
    .mono { font-family: 'Cascadia Mono', 'Consolas', monospace; font-size: 8pt; font-variant-numeric: tabular-nums; }
    .total-row td {
      border-top: 1.5px solid #0f172a;
      border-bottom: 2px solid #0f172a;
      background: #f1f5f9 !important;
      font-weight: 700;
      padding-top: 6px;
      padding-bottom: 6px;
    }
    .summary-table { width: 100%; max-width: 560px; margin: 12px 0; }
    .summary-table td { font-size: 10pt; padding: 7px 10px; border-bottom: 1px solid #cbd5e1; }
    .summary-table .grand td { font-size: 12pt; font-weight: 700; background: #f1f5f9 !important; border-top: 2px solid #0f172a; border-bottom: 2px solid #0f172a; }
    .legal-note {
      margin-top: 14px;
      padding: 8px 10px;
      border: 1px solid #cbd5e1;
      background: #f8fafc;
      font-size: 8pt;
      color: #475569;
      border-radius: 4px;
    }
    .empty-box {
      padding: 18px;
      border: 1px dashed #cbd5e1;
      text-align: center;
      color: #64748b;
      font-size: 9pt;
    }
    .status-cancel { color: #991b1b; font-weight: 600; }
    .status-hidden { color: #9a3412; font-weight: 600; }
    .status-ok { color: #166534; }
  </style>
</head>
<body>
  <header class="report-header">
    <div class="shop-meta">
      <h1 class="shop-name">${escapeHtml(settings.legalName || settings.shopName)}</h1>
      ${
        settings.address
          ? `<p class="shop-sub">${escapeHtml(settings.address)}</p>`
          : ''
      }
      <p class="shop-sub">เลขประจำตัวผู้เสียภาษี: <span class="mono">${escapeHtml(
        settings.taxId || '-'
      )}</span> · ${escapeHtml(branchText)}${
    settings.phone ? ` · โทร: ${escapeHtml(settings.phone)}` : ''
  }</p>
    </div>
    <div class="report-title-box">
      <h2 class="report-title">${escapeHtml(title)}</h2>
      ${subtitle ? `<p class="report-subtitle">${escapeHtml(subtitle)}</p>` : ''}
    </div>
  </header>

  <section class="meta-strip">
    <div><strong>ช่วงเวลารายงาน:</strong> ${escapeHtml(periodLabel)}</div>
    <div><strong>จำนวนรายการ:</strong> ${recordCount.toLocaleString('th-TH')} รายการ</div>
    <div><strong>วันที่สร้างรายงาน:</strong> ${escapeHtml(generatedAt)}</div>
    ${
      filterSummary
        ? `<div style="grid-column: 1 / -1;"><strong>ตัวกรองที่ใช้:</strong> ${escapeHtml(
            filterSummary
          )}</div>`
        : ''
    }
  </section>

  ${bodyHtml}

  ${
    legalNote
      ? `<div class="legal-note">${escapeHtml(legalNote)}</div>`
      : ''
  }
</body>
</html>`;
}

function statusBadgeText(doc: FinancialDocument): { text: string; cls: string } {
  const base =
    doc.status === 'ISSUED'
      ? { text: 'ปกติ', cls: 'status-ok' }
      : doc.status === 'CANCELLED'
      ? { text: 'ยกเลิก', cls: 'status-cancel' }
      : doc.status === 'REPLACED'
      ? { text: 'ออกแทนแล้ว', cls: '' }
      : { text: 'ร่าง', cls: '' };
  if (doc.isDeleted) {
    return { text: `${base.text} (ซ่อน)`, cls: 'status-hidden' };
  }
  return base;
}

export function buildSalesSummaryReportHtml(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  periodLabel: string;
  filterSummary?: string;
  reportTitle?: string;
}): string {
  const { settings, documents, periodLabel, filterSummary } = params;
  const nonDraft = documents.filter((d) => d.status !== 'DRAFT');
  const metrics = aggregateSalesAndVatMetrics(nonDraft);

  const kpisHtml = `<div class="kpi-grid">
    <div class="kpi-box"><div class="kpi-label">ยอดขายรวมสุทธิ</div><div class="kpi-value">฿${formatSatang(metrics.grossSalesSatang)}</div></div>
    <div class="kpi-box"><div class="kpi-label">มูลค่าก่อนภาษี</div><div class="kpi-value">฿${formatSatang(metrics.salesExclVatSatang)}</div></div>
    <div class="kpi-box"><div class="kpi-label">ภาษีขาย (VAT)</div><div class="kpi-value">฿${formatSatang(metrics.outputVatSatang)}</div></div>
    <div class="kpi-box"><div class="kpi-label">เอกสารปกติ / ยกเลิก</div><div class="kpi-value">${metrics.activeIssuedCount} / ${metrics.cancelledCount}</div></div>
  </div>`;

  const rowsHtml =
    nonDraft.length === 0
      ? `<div class="empty-box">ไม่พบรายการขายในช่วงเวลาและตัวกรองที่เลือก</div>`
      : `<table>
          <thead>
            <tr>
              <th class="center" style="width:4%">#</th>
              <th style="width:10%">วันที่</th>
              <th style="width:13%">เลขที่เอกสาร</th>
              <th style="width:10%">ประเภท</th>
              <th style="width:10%">เลขสัญญา</th>
              <th style="width:21%">ลูกค้า</th>
              <th class="num" style="width:9%">ก่อน VAT</th>
              <th class="num" style="width:8%">VAT</th>
              <th class="num" style="width:9%">ยอดสุทธิ</th>
              <th class="center" style="width:6%">สถานะ</th>
            </tr>
          </thead>
          <tbody>
            ${nonDraft
              .map((doc, idx) => {
                const st = statusBadgeText(doc);
                const signPrefix = doc.documentType === 'CN' ? '-' : '';
                const isActive = doc.status === 'ISSUED';
                return `<tr>
                  <td class="center mono">${idx + 1}</td>
                  <td class="mono">${escapeHtml(formatBuddhistDate(doc.issueDate))}</td>
                  <td class="mono">${escapeHtml(doc.documentNumber)}</td>
                  <td>${escapeHtml(DOCUMENT_TYPE_LABELS_TH[doc.documentType]?.shortLabel || doc.documentType)}</td>
                  <td class="mono">${escapeHtml(doc.contractNumber || '-')}</td>
                  <td>${escapeHtml(doc.buyerSnapshot.name || '-')}</td>
                  <td class="num">${isActive ? `${signPrefix}${formatSatang(doc.totalBeforeVatSatang)}` : '0.00'}</td>
                  <td class="num">${isActive ? `${signPrefix}${formatSatang(doc.vatAmountSatang)}` : '0.00'}</td>
                  <td class="num">${isActive ? `${signPrefix}${formatSatang(doc.grandTotalSatang)}` : '0.00'}</td>
                  <td class="center ${st.cls}">${escapeHtml(st.text)}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
          <tfoot>
            <tr class="total-row">
              <td colspan="6">ยอดรวมตามตัวกรอง (${nonDraft.length.toLocaleString('th-TH')} รายการ · ปกติ ${metrics.activeIssuedCount.toLocaleString('th-TH')} ฉบับ · ไม่รวมยกเลิก/ออกแทนแล้ว)</td>
              <td class="num">${formatSatang(metrics.salesExclVatSatang)}</td>
              <td class="num">${formatSatang(metrics.outputVatSatang)}</td>
              <td class="num">${formatSatang(metrics.grossSalesSatang)}</td>
              <td class="center">บาท</td>
            </tr>
          </tfoot>
        </table>`;

  return buildReportShellHtml({
    title: params.reportTitle || 'รายงานสรุปยอดขาย',
    subtitle: 'Sales Summary Report',
    settings,
    periodLabel,
    filterSummary,
    recordCount: nonDraft.length,
    orientation: 'landscape',
    bodyHtml: `${kpisHtml}${rowsHtml}`,
    legalNote:
      'หมายเหตุ: รายงานนี้รวมเฉพาะเอกสารปกติ (รวมเอกสารปกติที่ถูกซ่อนในมุมมองประวัติ) และหักใบลดหนี้ (CN) / บวกใบเพิ่มหนี้ (DN) ตามหลักการคำนวณภาษีเดียวกันกับหน้าภาพรวม โดยไม่นับยอดขายซ้ำจากเอกสารที่ออกแทน',
  });
}

export function buildSalesVatReportHtml(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  periodLabel: string;
  filterSummary?: string;
}): string {
  const { settings, documents, periodLabel, filterSummary } = params;
  const vatDocs = documents.filter(
    (d) =>
      d.status !== 'DRAFT' &&
      ['TAX', 'STAX', 'TR', 'CN', 'DN'].includes(d.documentType) &&
      d.recognizesOutputVat
  );
  const metrics = aggregateSalesAndVatMetrics(vatDocs);

  const bodyHtml =
    vatDocs.length === 0
      ? `<div class="empty-box">ไม่พบรายการภาษีขายในงวดนี้</div>`
      : `<table>
          <thead>
            <tr>
              <th class="center" style="width:4%">#</th>
              <th style="width:10%">วัน/เดือน/ปี</th>
              <th style="width:14%">เลขที่ใบกำกับภาษี</th>
              <th style="width:10%">เลขสัญญา</th>
              <th style="width:22%">ชื่อผู้ซื้อ</th>
              <th style="width:12%">เลขผู้เสียภาษี</th>
              <th style="width:8%">สาขา</th>
              <th class="num" style="width:7%">ฐานภาษี</th>
              <th class="num" style="width:7%">ภาษีขาย</th>
              <th class="center" style="width:6%">สถานะ</th>
            </tr>
          </thead>
          <tbody>
            ${vatDocs
              .map((doc, idx) => {
                const st = statusBadgeText(doc);
                const isActive = doc.status === 'ISSUED';
                const sign = doc.documentType === 'CN' ? '-' : '';
                return `<tr>
                  <td class="center mono">${idx + 1}</td>
                  <td class="mono">${escapeHtml(formatBuddhistDate(doc.taxDate))}</td>
                  <td class="mono">${escapeHtml(doc.documentNumber)}</td>
                  <td class="mono">${escapeHtml(doc.contractNumber || '-')}</td>
                  <td>${escapeHtml(doc.buyerSnapshot.name || '-')}</td>
                  <td class="mono">${escapeHtml(doc.buyerSnapshot.taxId || '-')}</td>
                  <td class="center">${doc.buyerSnapshot.branchType === 'HEAD_OFFICE' ? 'สนญ.' : escapeHtml(doc.buyerSnapshot.branchCode || '-')}</td>
                  <td class="num">${isActive ? `${sign}${formatSatang(doc.totalBeforeVatSatang)}` : '0.00'}</td>
                  <td class="num">${isActive ? `${sign}${formatSatang(doc.vatAmountSatang)}` : '0.00'}</td>
                  <td class="center ${st.cls}">${escapeHtml(st.text)}</td>
                </tr>`;
              })
              .join('')}
          </tbody>
          <tfoot>
            <tr class="total-row">
              <td colspan="7">รวมทั้งสิ้น (${vatDocs.length} รายการ)</td>
              <td class="num">${formatSatang(metrics.salesExclVatSatang)}</td>
              <td class="num">${formatSatang(metrics.outputVatSatang)}</td>
              <td class="center">บาท</td>
            </tr>
          </tfoot>
        </table>`;

  return buildReportShellHtml({
    title: 'รายงานภาษีขาย',
    subtitle: 'Output VAT Report',
    settings,
    periodLabel,
    filterSummary,
    recordCount: vatDocs.length,
    orientation: 'landscape',
    bodyHtml,
    legalNote:
      'หมายเหตุ: รายงานภาษีขายนี้รวบรวมเฉพาะเอกสารที่รับรู้ภาษีขาย (Output VAT) และคงสถานะเอกสารยกเลิก/ซ่อนไว้เพื่อการตรวจสอบครบถ้วนตามทะเบียนคุม',
  });
}

export function buildPurchaseVatReportHtml(params: {
  settings: ShopSettings;
  records: PurchaseVatRecord[];
  periodLabel: string;
}): string {
  const { settings, records, periodLabel } = params;
  const sumBase = records.reduce((s, r) => s + r.taxableAmountSatang, 0);
  const sumVat = records.reduce((s, r) => s + r.vatAmountSatang, 0);
  const sumDed = records.reduce((s, r) => s + r.deductibleVatSatang, 0);
  const sumNonDed = records.reduce((s, r) => s + r.nonDeductibleVatSatang, 0);

  const bodyHtml =
    records.length === 0
      ? `<div class="empty-box">ไม่พบรายการบันทึกภาษีซื้อในงวดนี้</div>`
      : `<table>
          <thead>
            <tr>
              <th class="center" style="width:4%">#</th>
              <th style="width:10%">วันที่</th>
              <th style="width:14%">เลขที่ใบกำกับภาษีซื้อ</th>
              <th style="width:20%">ผู้ขาย / คู่ค้า</th>
              <th style="width:12%">เลขผู้เสียภาษี</th>
              <th class="num" style="width:9%">ฐานภาษี</th>
              <th class="num" style="width:8%">ภาษีซื้อรวม</th>
              <th class="num" style="width:8%">ขอคืนได้</th>
              <th class="num" style="width:8%">ต้องห้าม</th>
              <th style="width:7%">แนบไฟล์</th>
            </tr>
          </thead>
          <tbody>
            ${records
              .map(
                (r, idx) => `<tr>
                  <td class="center mono">${idx + 1}</td>
                  <td class="mono">${escapeHtml(formatBuddhistDate(r.invoiceDate))}</td>
                  <td class="mono">${escapeHtml(r.invoiceNumber)}</td>
                  <td>${escapeHtml(r.supplierName)}</td>
                  <td class="mono">${escapeHtml(r.supplierTaxId || '-')}</td>
                  <td class="num">${formatSatang(r.taxableAmountSatang)}</td>
                  <td class="num">${formatSatang(r.vatAmountSatang)}</td>
                  <td class="num">${formatSatang(r.deductibleVatSatang)}</td>
                  <td class="num">${formatSatang(r.nonDeductibleVatSatang)}</td>
                  <td class="center">${r.attachments?.length ? `${r.attachments.length} ไฟล์` : '-'}</td>
                </tr>`
              )
              .join('')}
          </tbody>
          <tfoot>
            <tr class="total-row">
              <td colspan="5">รวมทั้งสิ้น (${records.length} รายการ)</td>
              <td class="num">${formatSatang(sumBase)}</td>
              <td class="num">${formatSatang(sumVat)}</td>
              <td class="num">${formatSatang(sumDed)}</td>
              <td class="num">${formatSatang(sumNonDed)}</td>
              <td class="center">บาท</td>
            </tr>
          </tfoot>
        </table>`;

  return buildReportShellHtml({
    title: 'รายงานภาษีซื้อ',
    subtitle: 'Input VAT Report',
    settings,
    periodLabel,
    recordCount: records.length,
    orientation: 'landscape',
    bodyHtml,
    legalNote: 'หมายเหตุ: แยกแสดงภาษีซื้อที่มีสิทธินำมาหัก (ขอคืนได้) และภาษีซื้อต้องห้าม (ไม่มีสิทธิหัก) อย่างชัดเจน',
  });
}

export function buildNetVatEstimateReportHtml(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
  periodLabel: string;
}): string {
  const { settings, documents, purchaseVatRecords, periodLabel } = params;
  const nonDraft = documents.filter((d) => d.status !== 'DRAFT');
  const metrics = aggregateSalesAndVatMetrics(nonDraft);
  const inputBaseSatang = purchaseVatRecords.reduce((s, r) => s + r.taxableAmountSatang, 0);
  const inputVatTotalSatang = purchaseVatRecords.reduce((s, r) => s + r.vatAmountSatang, 0);
  const deductibleInputVatSatang = purchaseVatRecords.reduce((s, r) => s + r.deductibleVatSatang, 0);
  const nonDeductibleInputVatSatang = purchaseVatRecords.reduce((s, r) => s + r.nonDeductibleVatSatang, 0);
  const netVatSatang = metrics.outputVatSatang - deductibleInputVatSatang;

  const bodyHtml = `<table class="summary-table">
    <thead>
      <tr>
        <th style="width:65%">รายการ</th>
        <th class="num" style="width:35%">จำนวนเงิน (บาท)</th>
      </tr>
    </thead>
    <tbody>
      <tr><td>ยอดขายรวมภาษี (Gross Sales)</td><td class="num mono">${formatSatang(metrics.grossSalesSatang)}</td></tr>
      <tr><td>มูลค่าขายก่อนภาษี (Output Tax Base)</td><td class="num mono">${formatSatang(metrics.salesExclVatSatang)}</td></tr>
      <tr><td>ภาษีขาย (Output VAT)</td><td class="num mono">${formatSatang(metrics.outputVatSatang)}</td></tr>
      <tr><td>&nbsp;&nbsp;• ภาษีขายจากใบลดหนี้ (CN หักออก)</td><td class="num mono">-${formatSatang(metrics.creditNoteVatSatang)}</td></tr>
      <tr><td>&nbsp;&nbsp;• ภาษีขายจากใบเพิ่มหนี้ (DN บวกเพิ่ม)</td><td class="num mono">+${formatSatang(metrics.debitNoteVatSatang)}</td></tr>
      <tr><td>ฐานภาษีซื้อรวม (Input Tax Base)</td><td class="num mono">${formatSatang(inputBaseSatang)}</td></tr>
      <tr><td>ภาษีซื้อรวมทั้งหมด</td><td class="num mono">${formatSatang(inputVatTotalSatang)}</td></tr>
      <tr><td>ภาษีซื้อขอคืนได้ (Deductible Input VAT)</td><td class="num mono">${formatSatang(deductibleInputVatSatang)}</td></tr>
      <tr><td>ภาษีซื้อต้องห้าม (Non-deductible Input VAT)</td><td class="num mono">${formatSatang(nonDeductibleInputVatSatang)}</td></tr>
      <tr class="grand">
        <td>${netVatSatang >= 0 ? 'ประมาณการภาษีมูลค่าเพิ่มที่ต้องชำระเพิ่ม' : 'ประมาณการภาษีมูลค่าเพิ่มชำระเกิน (เครดิตยกไป)'}</td>
        <td class="num mono">${formatSatang(Math.abs(netVatSatang))}</td>
      </tr>
    </tbody>
  </table>
  <p style="font-size:8.5pt;color:#475569;margin-top:8px;">
    เอกสารที่นำมาคำนวณ: เอกสารปกติ ${metrics.activeIssuedCount} ฉบับ · ยกเลิก ${metrics.cancelledCount} ฉบับ · รายการภาษีซื้อ ${purchaseVatRecords.length} รายการ
  </p>`;

  return buildReportShellHtml({
    title: 'สรุปประมาณการภาษีมูลค่าเพิ่มสุทธิ',
    subtitle: 'Estimated Net VAT Summary',
    settings,
    periodLabel,
    recordCount: nonDraft.length + purchaseVatRecords.length,
    orientation: 'portrait',
    bodyHtml,
    legalNote:
      'ข้อจำกัดความรับผิดชอบ: รายงานนี้เป็นประมาณการภาษีมูลค่าเพิ่มสุทธิเพื่อเตรียมส่งให้สำนักงานบัญชีตรวจสอบเท่านั้น ไม่ใช่การยื่นแบบ ภ.พ.30 ต่อกรมสรรพากรโดยอัตโนมัติ',
  });
}

export async function renderSalesSummaryReportPdfBytes(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  periodLabel: string;
  filterSummary?: string;
  reportTitle?: string;
}): Promise<Uint8Array> {
  const html = buildSalesSummaryReportHtml(params);
  const res = await renderHtmlToPdfBytes({
    htmlContent: html,
    contextLabel: params.reportTitle || 'รายงานสรุปยอดขาย',
    landscape: true,
    pageSize: 'A4',
  });
  return res.bytes;
}

export async function renderSalesVatReportPdfBytes(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  periodLabel: string;
  filterSummary?: string;
}): Promise<Uint8Array> {
  const html = buildSalesVatReportHtml(params);
  const res = await renderHtmlToPdfBytes({
    htmlContent: html,
    contextLabel: 'รายงานภาษีขาย',
    landscape: true,
    pageSize: 'A4',
  });
  return res.bytes;
}

export async function renderPurchaseVatReportPdfBytes(params: {
  settings: ShopSettings;
  records: PurchaseVatRecord[];
  periodLabel: string;
}): Promise<Uint8Array> {
  const html = buildPurchaseVatReportHtml(params);
  const res = await renderHtmlToPdfBytes({
    htmlContent: html,
    contextLabel: 'รายงานภาษีซื้อ',
    landscape: true,
    pageSize: 'A4',
  });
  return res.bytes;
}

export async function renderNetVatEstimateReportPdfBytes(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
  periodLabel: string;
}): Promise<Uint8Array> {
  const html = buildNetVatEstimateReportHtml(params);
  const res = await renderHtmlToPdfBytes({
    htmlContent: html,
    contextLabel: 'สรุปประมาณการภาษีสุทธิ',
    landscape: false,
    pageSize: 'A4',
  });
  return res.bytes;
}

export async function downloadSalesSummaryReportPdf(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  periodLabel: string;
  filterSummary?: string;
  reportTitle?: string;
  fileName?: string;
  saveAsDialog?: boolean;
}): Promise<{ fileName: string; savedPath?: string; canceled?: boolean }> {
  const html = buildSalesSummaryReportHtml(params);
  const defaultFileName =
    params.fileName ||
    `รายงานสรุปยอดขาย_${new Date().toISOString().slice(0, 10)}.pdf`;
  const res = await renderHtmlToPdfBytes({
    htmlContent: html,
    contextLabel: params.reportTitle || 'รายงานสรุปยอดขาย',
    landscape: true,
    pageSize: 'A4',
    defaultFileName,
    saveAsDialog: params.saveAsDialog,
  });
  if (res.canceled) return { fileName: defaultFileName, canceled: true };
  if (!res.savedPath) {
    const blob = new Blob([res.bytes as unknown as BlobPart], { type: 'application/pdf' });
    triggerBlobDownloadInBrowser(blob, defaultFileName);
  }
  return { fileName: defaultFileName, savedPath: res.savedPath };
}

export async function downloadSalesVatReportPdf(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  periodLabel: string;
  filterSummary?: string;
  fileName?: string;
  saveAsDialog?: boolean;
}): Promise<{ fileName: string; savedPath?: string; canceled?: boolean }> {
  const html = buildSalesVatReportHtml(params);
  const defaultFileName =
    params.fileName || `04_รายงานภาษีขาย_${new Date().toISOString().slice(0, 7)}.pdf`;
  const res = await renderHtmlToPdfBytes({
    htmlContent: html,
    contextLabel: 'รายงานภาษีขาย',
    landscape: true,
    pageSize: 'A4',
    defaultFileName,
    saveAsDialog: params.saveAsDialog,
  });
  if (res.canceled) return { fileName: defaultFileName, canceled: true };
  if (!res.savedPath) {
    const blob = new Blob([res.bytes as unknown as BlobPart], { type: 'application/pdf' });
    triggerBlobDownloadInBrowser(blob, defaultFileName);
  }
  return { fileName: defaultFileName, savedPath: res.savedPath };
}

export async function downloadPurchaseVatReportPdf(params: {
  settings: ShopSettings;
  records: PurchaseVatRecord[];
  periodLabel: string;
  fileName?: string;
  saveAsDialog?: boolean;
}): Promise<{ fileName: string; savedPath?: string; canceled?: boolean }> {
  const html = buildPurchaseVatReportHtml(params);
  const defaultFileName =
    params.fileName || `06_รายงานภาษีซื้อ_${new Date().toISOString().slice(0, 7)}.pdf`;
  const res = await renderHtmlToPdfBytes({
    htmlContent: html,
    contextLabel: 'รายงานภาษีซื้อ',
    landscape: true,
    pageSize: 'A4',
    defaultFileName,
    saveAsDialog: params.saveAsDialog,
  });
  if (res.canceled) return { fileName: defaultFileName, canceled: true };
  if (!res.savedPath) {
    const blob = new Blob([res.bytes as unknown as BlobPart], { type: 'application/pdf' });
    triggerBlobDownloadInBrowser(blob, defaultFileName);
  }
  return { fileName: defaultFileName, savedPath: res.savedPath };
}

export async function downloadNetVatEstimateReportPdf(params: {
  settings: ShopSettings;
  documents: FinancialDocument[];
  purchaseVatRecords: PurchaseVatRecord[];
  periodLabel: string;
  fileName?: string;
  saveAsDialog?: boolean;
}): Promise<{ fileName: string; savedPath?: string; canceled?: boolean }> {
  const html = buildNetVatEstimateReportHtml(params);
  const defaultFileName =
    params.fileName || `10_สรุปประมาณการภาษีสุทธิ_${new Date().toISOString().slice(0, 7)}.pdf`;
  const res = await renderHtmlToPdfBytes({
    htmlContent: html,
    contextLabel: 'สรุปประมาณการภาษีสุทธิ',
    landscape: false,
    pageSize: 'A4',
    defaultFileName,
    saveAsDialog: params.saveAsDialog,
  });
  if (res.canceled) return { fileName: defaultFileName, canceled: true };
  if (!res.savedPath) {
    const blob = new Blob([res.bytes as unknown as BlobPart], { type: 'application/pdf' });
    triggerBlobDownloadInBrowser(blob, defaultFileName);
  }
  return { fileName: defaultFileName, savedPath: res.savedPath };
}

