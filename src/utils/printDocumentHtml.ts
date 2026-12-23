import { FinancialDocument, PrintLayoutMode, ShopSettings } from '../types/minitax';
import { formatBuddhistDate, formatSatang } from './finance';
import {
  DEFAULT_PRINT_LAYOUT,
  DocumentPageSlice,
  formatDeviceDetailLines,
  getPrintPageCssRule,
  PlannedSheet,
  planSheetsForDocuments,
  PRINT_LAYOUT_SPECS,
  PrintLayoutSpec,
} from './printLayout';
import { DOCUMENT_TYPE_LABELS_TH } from './documentLabels';

function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderPanelHtml(params: {
  doc: FinancialDocument;
  settings: ShopSettings;
  spec: PrintLayoutSpec;
  slice: DocumentPageSlice;
  copyMode: 'ORIGINAL' | 'COPY';
}): string {
  const { doc, settings, spec, slice, copyMode } = params;
  const docMeta = DOCUMENT_TYPE_LABELS_TH[doc.documentType];
  const logoUrl = doc.sellerSnapshot.logoDataUrl || settings.logoDataUrl;
  const isHalf = spec.isHalfPage;
  const hasContract = Boolean(doc.contractNumber && doc.contractNumber.trim() !== '');
  const copyBadge =
    doc.status === 'DRAFT'
      ? 'ฉบับร่าง / DRAFT'
      : copyMode === 'ORIGINAL'
      ? 'ต้นฉบับ / ORIGINAL'
      : 'สำเนา / COPY';

  const pad = spec.printablePaddingMm;
  const minH = isHalf ? '148.2mm' : '296mm';
  const panelStyle = `padding:${pad.top}mm ${pad.right}mm ${pad.bottom}mm ${pad.left}mm;min-height:${minH};height:auto;flex:1 0 auto;display:flex;flex-direction:column;box-sizing:border-box;width:100%;overflow:visible;`;

  const bannerHtml =
    doc.status === 'CANCELLED'
      ? `<div class="banner-cancelled"><strong>ยกเลิกแล้ว — ${escapeHtml(
          doc.cancellationReason || '-'
        )}</strong><span class="mono">${escapeHtml(
          doc.cancelledAt ? doc.cancelledAt.slice(0, 10) : '-'
        )}</span></div>`
      : doc.status === 'REPLACED'
      ? `<div class="banner-replaced"><strong>ออกใบกำกับภาษีเต็มรูปแบบแทนแล้ว (เลขที่: ${escapeHtml(
          doc.replacedByDocumentNumber || '-'
        )})</strong></div>`
      : '';

  const branchLabel =
    doc.sellerSnapshot.branchType === 'HEAD_OFFICE'
      ? 'สำนักงานใหญ่'
      : `สาขา ${doc.sellerSnapshot.branchCode || '00001'}`;

  const buyerBranchLabel =
    doc.buyerSnapshot.branchType === 'HEAD_OFFICE'
      ? 'สนญ.'
      : `สาขา ${doc.buyerSnapshot.branchCode || '00001'}`;

  const pageBadgeHtml =
    slice.totalPages > 1
      ? `<div class="page-badge">หน้า ${slice.pageIndex + 1}/${slice.totalPages}</div>`
      : '';

  const buyerTaxPhoneParts: string[] = [];
  if (doc.buyerSnapshot.taxId) {
    buyerTaxPhoneParts.push(
      `<span><strong>เลขผู้เสียภาษี:</strong> <span class="mono">${escapeHtml(
        doc.buyerSnapshot.taxId
      )}</span> (${escapeHtml(buyerBranchLabel)})</span>`
    );
  }
  if (doc.buyerSnapshot.phone) {
    buyerTaxPhoneParts.push(`<span>โทร: ${escapeHtml(doc.buyerSnapshot.phone)}</span>`);
  }

  const branchTagHtml = `<span class="tax-part">เลขผู้เสียภาษี: <span class="mono">${escapeHtml(
    doc.sellerSnapshot.taxId || '-'
  )}</span> (${escapeHtml(branchLabel)})</span>${
    doc.sellerSnapshot.phone
      ? `<span class="phone-part">โทร: ${escapeHtml(doc.sellerSnapshot.phone)}</span>`
      : ''
  }`;

  const headerHtml =
    slice.pageIndex === 0
      ? `<div class="doc-header">
          <div class="seller-block">
            ${
              settings.showLogoOnDocument && logoUrl
                ? `<img class="seller-logo" src="${escapeHtml(logoUrl)}" alt="${escapeHtml(
                    doc.sellerSnapshot.shopName
                  )}" />`
                : ''
            }
            <div class="seller-info">
              <div class="seller-title-row">
                <h1>${escapeHtml(doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName)}</h1>
                ${
                  doc.sellerSnapshot.legalName &&
                  doc.sellerSnapshot.shopName !== doc.sellerSnapshot.legalName
                    ? `<div class="muted seller-shop-sub">(ร้าน: ${escapeHtml(
                        doc.sellerSnapshot.shopName
                      )})</div>`
                    : ''
                }
              </div>
              ${
                doc.sellerSnapshot.address
                  ? `<p class="seller-address">${escapeHtml(doc.sellerSnapshot.address)}</p>`
                  : ''
              }
              <div class="tax-line">${branchTagHtml}</div>
            </div>
          </div>
          <div class="title-block">
            <div class="copy-badge">${copyBadge}</div>
            <h2>${escapeHtml(docMeta.title)}</h2>
            <p class="subtitle">${escapeHtml(docMeta.subtitle)}</p>
            ${pageBadgeHtml}
          </div>
        </div>
        <div class="meta-grid">
          <div class="buyer-col">
            <p class="buyer-name"><span class="section-label">ลูกค้า:</span> ${escapeHtml(
              doc.buyerSnapshot.companyName || doc.buyerSnapshot.name || 'ลูกค้าทั่วไป'
            )}</p>
            ${
              doc.buyerSnapshot.address
                ? `<p class="buyer-addr">${escapeHtml(doc.buyerSnapshot.address)}</p>`
                : ''
            }
            ${
              buyerTaxPhoneParts.length > 0
                ? `<div class="buyer-inline-meta">${buyerTaxPhoneParts.join(' ')}</div>`
                : ''
            }
          </div>
          <div class="doc-col">
            <div class="meta-row"><span>เลขที่เอกสาร:</span><strong class="mono">${escapeHtml(
              doc.documentNumber
            )}</strong></div>
            <div class="meta-row"><span>วันที่:</span><span>${escapeHtml(
              formatBuddhistDate(doc.issueDate, true)
            )}</span></div>
            ${
              hasContract
                ? `<div class="meta-row"><span>เลขที่สัญญา:</span><strong class="mono">${escapeHtml(
                    doc.contractNumber!.trim()
                  )}</strong></div>`
                : ''
            }
            <div class="meta-row"><span>ชำระเงิน:</span><span>${escapeHtml(
              doc.paymentMethod
            )}</span></div>
            ${
              doc.referenceDocumentNumber
                ? `<div class="meta-row"><span>อ้างอิงเดิม:</span><strong class="mono">${escapeHtml(
                    doc.referenceDocumentNumber
                  )}</strong></div>`
                : ''
            }
          </div>
        </div>`
      : `<div class="doc-header-cont">
          <div>
            <strong>${escapeHtml(doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName)}</strong>
            <span class="muted"> · ${escapeHtml(docMeta.title)} (${copyBadge})</span>
          </div>
          <div class="mono">
            <strong>${escapeHtml(doc.documentNumber)}</strong>${
          hasContract ? ` · สัญญา: ${escapeHtml(doc.contractNumber!.trim())}` : ''
        } · หน้า ${slice.pageIndex + 1}/${slice.totalPages}
          </div>
        </div>`;

  const cnDnHtml =
    slice.pageIndex === 0 && (doc.documentType === 'CN' || doc.documentType === 'DN')
      ? `<div class="cndn-box">
          <strong>สาเหตุการออก${doc.documentType === 'CN' ? 'ใบลดหนี้' : 'ใบเพิ่มหนี้'}:</strong> ${escapeHtml(
          doc.adjustmentReason || '-'
        )}
          ${
            doc.originalAmountSatang !== undefined && doc.correctedAmountSatang !== undefined
              ? `<div>มูลค่าเดิม: ${formatSatang(
                  doc.originalAmountSatang
                )} · ถูกต้อง: ${formatSatang(doc.correctedAmountSatang)} · ผลต่าง: ${formatSatang(
                  doc.differenceAmountSatang || doc.grandTotalSatang
                )} บาท</div>`
              : ''
          }
        </div>`
      : '';

  const rowsHtml = slice.items
    .map((item, idx) => {
      const devicesHtml =
        settings.showImeiOnDocument && item.devices && item.devices.length > 0
          ? `<div class="imei-inline">${item.devices
              .map((dev) => {
                const detailLines = formatDeviceDetailLines(dev);
                if (detailLines.length === 0) return '';
                return `<div class="device-group">${detailLines
                  .map((lineText, lIdx) =>
                    lIdx === 0 && dev.brand && dev.brand.trim() && lineText.startsWith(dev.brand.trim())
                      ? `<div class="device-detail-line"><strong>${escapeHtml(dev.brand.trim())}</strong>${escapeHtml(lineText.slice(dev.brand.trim().length))}</div>`
                      : `<div class="device-detail-line">${escapeHtml(lineText)}</div>`
                  )
                  .join('')}</div>`;
              })
              .join('')}</div>`
          : '';
      return `<tr>
        <td class="c-idx mono">${slice.startItemNumber + idx}</td>
        <td class="c-desc"><div class="item-title">${escapeHtml(item.description)}</div>${devicesHtml}</td>
        <td class="c-qty mono">${item.quantity}</td>
        <td class="c-num mono">${formatSatang(item.unitPriceSatang)}</td>
        <td class="c-disc mono">${item.discountSatang > 0 ? formatSatang(item.discountSatang) : '-'}</td>
        <td class="c-total mono">${formatSatang(item.lineGrandTotalSatang)}</td>
      </tr>`;
    })
    .join('');

  const tableHtml = `<div class="items-grow"><table class="items-table">
    <thead>
      <tr>
        <th class="c-idx">#</th>
        <th class="c-desc">รายการสินค้า / บริการ</th>
        <th class="c-qty">จน.</th>
        <th class="c-num">ราคา/หน่วย</th>
        <th class="c-disc">ส่วนลด</th>
        <th class="c-total">รวม (บาท)</th>
      </tr>
    </thead>
    <tbody>${rowsHtml}</tbody>
  </table></div>`;

  const continuationHtml = slice.showContinuationNotice
    ? `<div class="cont-notice">— มีรายการต่อหน้า ${slice.pageIndex + 2}/${slice.totalPages} (ยกยอดรวมไปแสดงหน้าสุดท้าย) —</div>`
    : '';

  const totalsAndSignaturesHtml = slice.showTotalsAndSignatures
    ? `<div class="panel-bottom">
        <div class="totals-section">
          <div class="totals-left">
            <div class="baht-box"><span>ตัวอักษร: </span><strong>(${escapeHtml(
              doc.thaiAmountInWords
            )})</strong></div>
            ${
              doc.documentType === 'STAX'
                ? '<p class="stax-note">ราคาสินค้าได้รวมภาษีมูลค่าเพิ่มไว้แล้ว</p>'
                : ''
            }
            ${doc.notes ? `<p class="doc-note"><strong>หมายเหตุ:</strong> ${escapeHtml(doc.notes)}</p>` : ''}
          </div>
          <div class="totals-right">
            ${
              doc.totalDiscountSatang > 0
                ? `<div class="tot-row"><span>ส่วนลดรวม:</span><span class="mono">-${formatSatang(
                    doc.totalDiscountSatang
                  )}</span></div>`
                : ''
            }
            <div class="tot-row"><span>ราคาก่อน VAT:</span><span class="mono">${formatSatang(
              doc.totalBeforeVatSatang
            )}</span></div>
            <div class="tot-row"><span>ภาษีมูลค่าเพิ่ม (${doc.vatRate}%):</span><span class="mono">${formatSatang(
              doc.vatAmountSatang
            )}</span></div>
            <div class="tot-row tot-grand"><span>ยอดชำระทั้งหมด:</span><span class="mono">${formatSatang(
              doc.grandTotalSatang
            )} บาท</span></div>
            ${
              doc.outstandingSatang > 0
                ? `<div class="tot-row tot-outstanding"><span>ชำระแล้ว / ค้างชำระ:</span><span class="mono">${formatSatang(
                    doc.paidAmountSatang
                  )} / ${formatSatang(doc.outstandingSatang)}</span></div>`
                : ''
            }
          </div>
        </div>
        ${
          settings.showSignatureBlocks
            ? `<div class="sig-grid">
                <div class="sig-col">
                  <div class="sig-line"></div>
                  <p class="sig-title">ผู้รับสินค้า / ผู้รับบริการ</p>
                  <p class="sig-sub">วันที่ ____/____/____</p>
                </div>
                <div class="sig-col">
                  <div class="sig-line"></div>
                  <p class="sig-title">ผู้รับเงิน</p>
                  <p class="sig-sub">วันที่ ____/____/____</p>
                </div>
                <div class="sig-col">
                  <div class="sig-line"></div>
                  <p class="sig-title">ผู้มีอำนาจลงนาม</p>
                  <p class="sig-sub">${escapeHtml(
                    doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName
                  )}</p>
                </div>
              </div>`
            : ''
        }
      </div>`
    : '';

  return `<div class="doc-panel ${isHalf ? 'is-half' : 'is-full'}" style="${panelStyle}">
    <div class="panel-top">
      ${bannerHtml}
      ${headerHtml}
      ${cnDnHtml}
    </div>
    ${tableHtml}
    ${continuationHtml}
    ${totalsAndSignaturesHtml}
  </div>`;
}

function renderPlannedSheetHtml(sheet: PlannedSheet, settings: ShopSettings): string {
  if (sheet.kind === 'VERTICAL_SPLIT') {
    const showDivider = Boolean(sheet.topOrLeftSlot && sheet.bottomOrRightSlot) || sheet.spec.activeSide === 'TOP';
    const topPanel = sheet.topOrLeftSlot
      ? `<div class="slot-v ${showDivider ? 'slot-v-divider' : ''}">${renderPanelHtml({
          doc: sheet.topOrLeftSlot.doc,
          settings,
          spec: sheet.spec,
          slice: sheet.topOrLeftSlot.slice,
          copyMode: sheet.topOrLeftSlot.copyMode,
        })}</div>`
      : '<div class="slot-blank-v slot-v-divider"></div>';

    const bottomPanel = sheet.bottomOrRightSlot
      ? `<div class="slot-v">${renderPanelHtml({
          doc: sheet.bottomOrRightSlot.doc,
          settings,
          spec: sheet.spec,
          slice: sheet.bottomOrRightSlot.slice,
          copyMode: sheet.bottomOrRightSlot.copyMode,
        })}</div>`
      : '<div class="slot-blank-v"></div>';

    return `<div class="sheet sheet-v-split" style="width:${sheet.spec.sheetWidthMm}mm;">
      ${topPanel}
      ${bottomPanel}
    </div>`;
  }

  if (sheet.kind === 'HORIZONTAL_SPLIT') {
    const leftPanel = sheet.topOrLeftSlot
      ? `<div class="slot-h slot-h-divider">${renderPanelHtml({
          doc: sheet.topOrLeftSlot.doc,
          settings,
          spec: sheet.spec,
          slice: sheet.topOrLeftSlot.slice,
          copyMode: sheet.topOrLeftSlot.copyMode,
        })}</div>`
      : '<div class="slot-blank-h"></div>';

    const rightPanel = sheet.bottomOrRightSlot
      ? `<div class="slot-h">${renderPanelHtml({
          doc: sheet.bottomOrRightSlot.doc,
          settings,
          spec: sheet.spec,
          slice: sheet.bottomOrRightSlot.slice,
          copyMode: sheet.bottomOrRightSlot.copyMode,
        })}</div>`
      : '<div class="slot-blank-h"></div>';

    return `<div class="sheet sheet-h-split" style="width:${sheet.spec.sheetWidthMm}mm;">
      ${leftPanel}
      ${rightPanel}
    </div>`;
  }

  return `<div class="sheet" style="width:${sheet.spec.sheetWidthMm}mm;">
    ${
      sheet.topOrLeftSlot
        ? renderPanelHtml({
            doc: sheet.topOrLeftSlot.doc,
            settings,
            spec: sheet.spec,
            slice: sheet.topOrLeftSlot.slice,
            copyMode: sheet.topOrLeftSlot.copyMode,
          })
        : ''
    }
  </div>`;
}

/**
 * Unified standalone HTML5 print/PDF document builder supporting single & bulk multi-document printing
 * with identical Half-Page (210 x 148.5 mm) geometry and 2-documents-per-sheet planning.
 */
export function buildBulkPrintableDocumentHtml(params: {
  documents: FinancialDocument[];
  settings: ShopSettings;
  copyMode?: 'ORIGINAL' | 'COPY';
  layout?: PrintLayoutMode;
  title?: string;
}): string {
  const { documents, settings, copyMode = 'ORIGINAL' } = params;
  const activeLayout = params.layout || settings.printLayout || DEFAULT_PRINT_LAYOUT;
  const sheets = planSheetsForDocuments(documents, activeLayout, settings, copyMode);
  const pageRule = getPrintPageCssRule(activeLayout);
  const docTitle =
    params.title ||
    (documents.length === 1
      ? documents[0].documentNumber
      : `MiniTax_Batch_${documents.length}_Documents`);

  const sheetsHtml = sheets.map((s) => renderPlannedSheetHtml(s, settings)).join('\n');

  return `<!DOCTYPE html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(docTitle)}</title>
  <style>
    ${pageRule}
    * { box-sizing: border-box; }
    html, body {
      margin: 0;
      padding: 0;
      background: #ffffff;
      color: #0f172a;
      font-family: 'Noto Sans Thai', 'Sarabun', 'Leelawadee UI', 'Tahoma', sans-serif;
      -webkit-print-color-adjust: exact;
      print-color-adjust: exact;
    }
    .mono {
      font-family: 'JetBrains Mono', 'Consolas', ui-monospace, monospace;
      font-variant-numeric: tabular-nums;
    }
    .sheet {
      margin: 0;
      padding: 0;
      background: #ffffff;
      overflow: visible;
      page-break-inside: avoid;
      break-inside: avoid;
    }
    .sheet + .sheet {
      page-break-before: always;
      break-before: page;
    }
    .sheet-v-split {
      display: grid;
      grid-template-rows: minmax(148.2mm, auto) minmax(148.2mm, auto);
    }
    .slot-v {
      width: 100%;
      display: flex;
      flex-direction: column;
      height: auto;
      min-height: 148.2mm;
      overflow: visible;
    }
    .slot-v-divider {
      border-bottom: 1px dashed #cbd5e1;
    }
    .slot-blank-v {
      width: 100%;
      min-height: 148.2mm;
    }
    .sheet-h-split {
      display: grid;
      grid-template-columns: 148.5mm 148.5mm;
    }
    .slot-h {
      width: 148.5mm;
      display: flex;
      flex-direction: column;
      height: auto;
      min-height: 100%;
      overflow: visible;
    }
    .slot-h-divider {
      border-right: 1px dashed #cbd5e1;
    }
    .slot-blank-h {
      width: 148.5mm;
      min-height: 208mm;
    }
    .doc-panel.is-half {
      font-size: 11pt;
      line-height: 1.32;
      color: #0f172a;
    }
    .doc-panel.is-full {
      font-size: 11.5pt;
      line-height: 1.42;
      color: #0f172a;
    }
    .panel-top { flex-shrink: 0; height: auto; overflow: visible; }
    .items-grow { flex: 1 1 auto; margin-top: 6px; }
    .is-full .items-grow { margin-top: 10px; }
    .panel-bottom { margin-top: auto; padding-top: 6px; flex-shrink: 0; border-top: 1.5px solid #0f172a; }
    p { margin: 0; }
    .muted { color: #475569; font-size: 10pt; }
    .banner-cancelled {
      display: flex; justify-content: space-between; align-items: center;
      padding: 4px 8px; margin-bottom: 5px; font-size: 10pt;
      border: 1.5px solid #dc2626; background: #fef2f2; color: #7f1d1d; border-radius: 4px;
    }
    .banner-replaced {
      padding: 4px 8px; margin-bottom: 5px; font-size: 10pt;
      border: 1.5px solid #d97706; background: #fffbeb; color: #78350f; border-radius: 4px;
    }
    .doc-header {
      display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: start; gap: 10px;
      height: auto; overflow: visible;
      border-bottom: 1.5px solid #0f172a; padding-bottom: 6px;
    }
    .is-full .doc-header { padding-bottom: 9px; }
    .doc-header-cont {
      display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;
      border-bottom: 1.5px solid #0f172a; padding-bottom: 4px; margin-bottom: 4px;
      font-size: 10.5pt;
    }
    .seller-block { display: flex; align-items: flex-start; gap: 8px; min-width: 0; overflow: visible; }
    .seller-logo { width: 42px; height: 42px; object-fit: contain; border: 1px solid #e2e8f0; border-radius: 4px; flex-shrink: 0; }
    .is-full .seller-logo { width: 54px; height: 54px; }
    .seller-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; flex: 1; font-size: 11pt; line-height: 1.28; height: auto; overflow: visible; }
    .seller-title-row { display: flex; flex-direction: column; gap: 1px; }
    .seller-info h1 { margin: 0; font-size: 14pt; font-weight: 700; color: #0f172a; line-height: 1.22; overflow-wrap: anywhere; word-break: break-word; white-space: normal; }
    .is-full .seller-info h1 { font-size: 15pt; }
    .seller-shop-sub { line-height: 1.24; word-break: break-word; }
    .seller-address { white-space: pre-line; overflow-wrap: anywhere; word-break: break-word; font-size: 11pt; line-height: 1.3; }
    .tax-line { display: flex; flex-wrap: wrap; gap: 2px 10px; font-weight: 500; font-size: 11pt; line-height: 1.28; }
    .phone-part { white-space: nowrap; }
    .title-block { text-align: right; flex-shrink: 0; }
    .copy-badge {
      display: inline-block; border: 1px solid #0f172a; padding: 1px 7px;
      font-size: 10pt; font-weight: 700; margin-bottom: 2px; line-height: 1.2;
    }
    .title-block h2 { margin: 0; font-size: 16pt; font-weight: 700; line-height: 1.18; white-space: nowrap; }
    .subtitle { font-size: 10pt; color: #64748b; line-height: 1.2; }
    .page-badge { font-size: 10pt; font-weight: 700; color: #1e293b; margin-top: 1px; }
    .meta-grid {
      display: grid; grid-template-columns: 1.32fr 0.92fr; gap: 10px;
      padding: 6px 0; border-bottom: 1px solid #cbd5e1;
      font-size: 11pt; line-height: 1.28;
    }
    .is-full .meta-grid { padding: 9px 0; }
    .buyer-col { padding-right: 8px; border-right: 1px solid #e2e8f0; min-width: 0; }
    .section-label { font-size: 10pt; font-weight: 600; color: #64748b; margin-right: 4px; }
    .buyer-name { font-weight: 700; font-size: 11pt; overflow-wrap: anywhere; word-break: break-word; line-height: 1.28; }
    .buyer-addr { color: #334155; font-size: 11pt; white-space: pre-line; overflow-wrap: anywhere; word-break: break-word; line-height: 1.28; margin-top: 1px; }
    .buyer-inline-meta { display: flex; flex-wrap: wrap; gap: 2px 12px; margin-top: 2px; color: #1e293b; font-size: 11pt; }
    .doc-col { display: flex; flex-direction: column; gap: 2px; min-width: 0; font-size: 11pt; }
    .meta-row { display: flex; justify-content: space-between; gap: 6px; }
    .meta-row > span:first-child { color: #64748b; flex-shrink: 0; }
    .cndn-box {
      margin: 4px 0; padding: 4px 7px; background: #f8fafc; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 10pt;
    }
    .items-table {
      width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 11pt; line-height: 1.28;
    }
    .is-full .items-table { font-size: 11.5pt; line-height: 1.36; }
    .items-table thead { display: table-header-group; }
    .items-table th {
      padding: 3.5px 4px; border-top: 1.5px solid #0f172a; border-bottom: 1.5px solid #0f172a;
      background: #f1f5f9; font-weight: 700; text-align: left;
    }
    .items-table td {
      padding: 3.5px 4px; border-bottom: 1px solid #e2e8f0; vertical-align: top; word-break: break-word; overflow-wrap: anywhere;
    }
    .is-full .items-table td { padding: 6px 5px; }
    .items-table tr { break-inside: avoid; page-break-inside: avoid; }
    .c-idx { width: 4%; text-align: center !important; }
    .c-desc { width: 47%; }
    .c-qty { width: 7%; text-align: right !important; }
    .c-num { width: 14%; text-align: right !important; }
    .c-disc { width: 11%; text-align: right !important; }
    .c-total { width: 17%; text-align: right !important; font-weight: 600; }
    .item-title { font-weight: 700; color: #0f172a; line-height: 1.26; }
    .imei-inline { font-family: 'JetBrains Mono', monospace; font-size: 10pt; color: #475569; margin-top: 2px; line-height: 1.25; }
    .device-group { display: flex; flex-direction: column; gap: 1px; }
    .device-group + .device-group { margin-top: 3px; }
    .device-detail-line { word-break: break-word; overflow-wrap: anywhere; }
    .cont-notice {
      margin-top: auto; padding: 4px 6px 0 6px; text-align: right; font-size: 10pt;
      color: #475569; border-top: 1px dashed #cbd5e1; flex-shrink: 0;
    }
    .totals-section {
      display: grid; grid-template-columns: 1fr 1fr; gap: 12px;
      font-size: 11pt; line-height: 1.3;
      break-inside: avoid; page-break-inside: avoid;
    }
    .totals-left { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
    .baht-box { padding: 4px 8px; background: #f1f5f9; border: 1px solid #cbd5e1; border-radius: 4px; font-size: 10.5pt; }
    .stax-note { font-weight: 600; font-size: 10pt; color: #1e293b; }
    .doc-note { color: #334155; font-size: 10pt; word-break: break-word; line-height: 1.25; }
    .totals-right { display: flex; flex-direction: column; gap: 2px; }
    .tot-row { display: flex; justify-content: space-between; gap: 6px; }
    .tot-grand {
      padding-top: 3px; margin-top: 2px; border-top: 1px solid #0f172a;
      font-weight: 700; font-size: 14pt; line-height: 1.2;
    }
    .is-full .tot-grand { font-size: 14.5pt; }
    .tot-outstanding { color: #92400e; font-size: 10.5pt; }
    .sig-grid {
      display: grid; grid-template-columns: repeat(3, 1fr); gap: 18px;
      margin-top: 9px; padding-top: 2px; text-align: center;
      break-inside: avoid; page-break-inside: avoid;
    }
    .is-full .sig-grid { margin-top: 22px; gap: 24px; }
    .sig-line { height: 15px; border-bottom: 1px dotted #94a3b8; margin-bottom: 3px; }
    .is-full .sig-line { height: 24px; }
    .sig-title { font-weight: 600; font-size: 10.5pt; color: #334155; line-height: 1.2; }
    .is-full .sig-title { font-size: 11pt; }
    .sig-sub { font-size: 10pt; color: #64748b; white-space: normal; word-break: break-word; line-height: 1.22; }
  </style>
</head>
<body>
  ${sheetsHtml}
</body>
</html>`;
}

/**
 * Single-document convenience wrapper sharing the exact same HTML sheet builder.
 */
export function buildPrintableDocumentHtml(params: {
  document: FinancialDocument;
  settings: ShopSettings;
  copyMode?: 'ORIGINAL' | 'COPY';
  layout?: PrintLayoutMode;
}): string {
  return buildBulkPrintableDocumentHtml({
    documents: [params.document],
    settings: params.settings,
    copyMode: params.copyMode,
    layout: params.layout,
    title: params.document.documentNumber,
  });
}
