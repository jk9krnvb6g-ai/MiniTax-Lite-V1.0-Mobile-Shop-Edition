import React from 'react';
import { AlertTriangle } from 'lucide-react';
import {
  FinancialDocument,
  PrintLayoutMode,
  ShopSettings,
} from '../types/minitax';
import { formatBuddhistDate, formatSatang } from '../utils/finance';
import { DOCUMENT_TYPE_LABELS_TH } from '../utils/documentLabels';
import {
  DEFAULT_PRINT_LAYOUT,
  DocumentPageSlice,
  formatDeviceDetailLines,
  PlannedSheet,
  planSheetsForDocuments,
  PRINT_LAYOUT_SPECS,
  PrintLayoutSpec,
} from '../utils/printLayout';

interface PrintableDocumentSheetsProps {
  document?: FinancialDocument;
  documents?: FinancialDocument[];
  settings: ShopSettings;
  printLayout: PrintLayoutMode;
  copyMode: 'ORIGINAL' | 'COPY';
  forPrintPortal?: boolean;
  maxScreenPreviewSheets?: number;
}

const DocumentPanelContent: React.FC<{
  doc: FinancialDocument;
  settings: ShopSettings;
  spec: PrintLayoutSpec;
  slice: DocumentPageSlice;
  sheetCopyMode: 'ORIGINAL' | 'COPY';
}> = ({ doc, settings, spec, slice, sheetCopyMode }) => {
  const docMeta = DOCUMENT_TYPE_LABELS_TH[doc.documentType];
  const logoUrl = doc.sellerSnapshot.logoDataUrl || settings.logoDataUrl;
  const isHalf = spec.isHalfPage;
  const hasContractNumber = Boolean(doc.contractNumber && doc.contractNumber.trim() !== '');
  const pad = spec.printablePaddingMm;

  const copyBadge =
    doc.status === 'DRAFT'
      ? 'ฉบับร่าง / DRAFT'
      : sheetCopyMode === 'ORIGINAL'
      ? 'ต้นฉบับ / ORIGINAL'
      : 'สำเนา / COPY';

  return (
    <div
      data-testid={`doc-panel-${doc.documentNumber}`}
      className={`doc-panel ${isHalf ? 'is-half' : 'is-full'} bg-white text-slate-900 box-border w-full flex flex-col ${
        isHalf ? 'text-[11pt] leading-[1.32]' : 'text-[11.5pt] leading-[1.42]'
      }`}
      style={{
        minHeight: isHalf ? '148.2mm' : '296mm',
        height: 'auto',
        paddingTop: `${pad.top}mm`,
        paddingRight: `${pad.right}mm`,
        paddingBottom: `${pad.bottom}mm`,
        paddingLeft: `${pad.left}mm`,
        overflow: 'visible',
      }}
    >
      {/* Top Content Block (Banner + Header + Buyer/Doc Meta) */}
      <div className="shrink-0">
        {slice.pageIndex === 0 && doc.status === 'CANCELLED' && (
          <div className="mb-1.5 px-2.5 py-1 border border-red-600 bg-red-50 text-red-900 rounded flex items-center justify-between gap-2 text-[10pt]">
            <div className="flex items-center gap-1.5 min-w-0">
              <AlertTriangle className="w-4 h-4 text-red-600 shrink-0" />
              <span className="font-bold truncate">
                ยกเลิกแล้ว — {doc.cancellationReason || '-'}
              </span>
            </div>
            <span className="font-mono shrink-0">
              {doc.cancelledAt ? doc.cancelledAt.slice(0, 10) : '-'}
            </span>
          </div>
        )}

        {slice.pageIndex === 0 && doc.status === 'REPLACED' && (
          <div className="mb-1.5 px-2.5 py-1 border border-amber-600 bg-amber-50 text-amber-900 rounded text-[10pt]">
            <span className="font-bold">
              ออกใบกำกับภาษีเต็มรูปแบบแทนแล้ว (เลขที่: {doc.replacedByDocumentNumber})
            </span>
          </div>
        )}

        {slice.pageIndex === 0 ? (
          <>
            <div
              className={`grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-b-[1.5px] border-slate-900 overflow-visible ${
                isHalf ? 'pb-2' : 'pb-3'
              }`}
              style={{ height: 'auto', overflow: 'visible' }}
            >
              <div className={`flex items-start min-w-0 ${isHalf ? 'gap-2.5' : 'gap-3'}`}>
                {settings.showLogoOnDocument && logoUrl && (
                  <img
                    src={logoUrl}
                    alt={doc.sellerSnapshot.shopName}
                    referrerPolicy="no-referrer"
                    className={`${
                      isHalf ? 'w-11 h-11' : 'w-14 h-14'
                    } object-contain rounded border border-slate-200 shrink-0`}
                  />
                )}
                <div className="space-y-0.5 min-w-0 flex-1 overflow-visible">
                  <div className="space-y-0.5">
                    <h1
                      className={`${
                        isHalf ? 'text-[14pt]' : 'text-[15pt]'
                      } font-bold text-slate-900 leading-[1.22] break-words whitespace-normal`}
                      style={{ overflowWrap: 'anywhere' }}
                    >
                      {doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName}
                    </h1>
                    {doc.sellerSnapshot.legalName &&
                      doc.sellerSnapshot.shopName !== doc.sellerSnapshot.legalName && (
                        <p className="text-[10pt] text-slate-600 leading-[1.24] break-words">
                          (ร้าน: {doc.sellerSnapshot.shopName})
                        </p>
                      )}
                  </div>
                  {doc.sellerSnapshot.address && (
                    <p
                      className="text-[11pt] text-slate-700 leading-[1.3] break-words whitespace-pre-line"
                      style={{ overflowWrap: 'anywhere' }}
                    >
                      {doc.sellerSnapshot.address}
                    </p>
                  )}
                  <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[11pt] font-medium text-slate-900 leading-[1.28] break-words">
                    <span>
                      เลขผู้เสียภาษี:{' '}
                      <span className="font-mono tabular-nums">
                        {doc.sellerSnapshot.taxId || '-'}
                      </span>{' '}
                      <span>
                        (
                        {doc.sellerSnapshot.branchType === 'HEAD_OFFICE'
                          ? 'สำนักงานใหญ่'
                          : `สาขา ${doc.sellerSnapshot.branchCode || '00001'}`}
                        )
                      </span>
                    </span>
                    {doc.sellerSnapshot.phone && (
                      <span className="whitespace-nowrap">โทร: {doc.sellerSnapshot.phone}</span>
                    )}
                  </div>
                </div>
              </div>

              <div className="text-right space-y-0.5 shrink-0">
                <div className="inline-block border border-slate-900 px-2 py-0.5 text-[10pt] font-bold tracking-wide leading-tight">
                  {copyBadge}
                </div>
                <h2 className="text-[16pt] font-bold text-slate-900 leading-[1.18] whitespace-nowrap">
                  {docMeta.title}
                </h2>
                <p className="text-[10pt] text-slate-500 leading-tight">{docMeta.subtitle}</p>
                {slice.totalPages > 1 && (
                  <p className="text-[10pt] font-bold text-slate-800">
                    หน้า {slice.pageIndex + 1}/{slice.totalPages}
                  </p>
                )}
              </div>
            </div>

            {/* Buyer Snapshot & Document Info Grid */}
            <div
              className={`grid grid-cols-12 gap-3 border-b border-slate-300 text-[11pt] leading-[1.3] ${
                isHalf ? 'py-2' : 'py-2.5'
              }`}
            >
              <div className="col-span-7 space-y-0.5 pr-2.5 border-r border-slate-200 min-w-0">
                <p className="font-bold text-slate-900 break-words leading-[1.28]">
                  <span className="text-[10pt] font-semibold text-slate-500 mr-1.5">ลูกค้า:</span>
                  {doc.buyerSnapshot.companyName || doc.buyerSnapshot.name || 'ลูกค้าทั่วไป'}
                </p>
                {doc.buyerSnapshot.address && (
                  <p
                    className="text-[11pt] text-slate-700 break-words whitespace-pre-line leading-[1.28]"
                    style={{ overflowWrap: 'anywhere' }}
                  >
                    {doc.buyerSnapshot.address}
                  </p>
                )}
                {(doc.buyerSnapshot.taxId || doc.buyerSnapshot.phone) && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 text-[11pt] text-slate-800 leading-[1.28]">
                    {doc.buyerSnapshot.taxId && (
                      <span className="font-medium">
                        เลขผู้เสียภาษี:{' '}
                        <span className="font-mono tabular-nums">{doc.buyerSnapshot.taxId}</span>{' '}
                        (
                        {doc.buyerSnapshot.branchType === 'HEAD_OFFICE'
                          ? 'สนญ.'
                          : `สาขา ${doc.buyerSnapshot.branchCode || '00001'}`}
                        )
                      </span>
                    )}
                    {doc.buyerSnapshot.phone && (
                      <span className="text-slate-700">โทร: {doc.buyerSnapshot.phone}</span>
                    )}
                  </div>
                )}
              </div>

              <div className="col-span-5 space-y-0.5 text-[11pt] leading-[1.28] min-w-0">
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">เลขที่เอกสาร:</span>
                  <span className="font-mono font-bold text-slate-900 tabular-nums text-right">
                    {doc.documentNumber}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">วันที่:</span>
                  <span className="font-medium text-slate-900 text-right">
                    {formatBuddhistDate(doc.issueDate, true)}
                  </span>
                </div>
                {hasContractNumber && (
                  <div className="flex justify-between gap-2" data-testid="preview-contract-number">
                    <span className="text-slate-500 shrink-0">เลขที่สัญญา:</span>
                    <span className="font-mono font-bold text-slate-900 text-right">
                      {doc.contractNumber}
                    </span>
                  </div>
                )}
                <div className="flex justify-between gap-2">
                  <span className="text-slate-500 shrink-0">ชำระเงิน:</span>
                  <span className="font-medium text-slate-900 text-right">{doc.paymentMethod}</span>
                </div>
                {doc.referenceDocumentNumber && (
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-500 shrink-0">อ้างอิงเดิม:</span>
                    <span className="font-mono font-semibold text-slate-900 text-right">
                      {doc.referenceDocumentNumber}
                    </span>
                  </div>
                )}
              </div>
            </div>
          </>
        ) : (
          <div className="flex items-start justify-between gap-2 border-b-[1.5px] border-slate-900 pb-1 mb-1 text-[10.5pt]">
            <div className="min-w-0 break-words">
              <strong className="text-slate-900">
                {doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName}
              </strong>
              <span className="text-slate-600">
                {' '}
                · {docMeta.title} ({copyBadge})
              </span>
            </div>
            <div className="font-mono shrink-0 text-slate-800">
              <strong>{doc.documentNumber}</strong>
              {hasContractNumber ? ` · สัญญา: ${doc.contractNumber}` : ''} · หน้า{' '}
              {slice.pageIndex + 1}/{slice.totalPages}
            </div>
          </div>
        )}

        {/* Credit / Debit Note Reason Banner */}
        {slice.pageIndex === 0 && (doc.documentType === 'CN' || doc.documentType === 'DN') && (
          <div className="my-1.5 px-2.5 py-1 bg-slate-50 border border-slate-300 rounded text-[10pt] space-y-0.5">
            <p>
              <strong>สาเหตุการออก{doc.documentType === 'CN' ? 'ใบลดหนี้' : 'ใบเพิ่มหนี้'}:</strong>{' '}
              {doc.adjustmentReason || '-'}
            </p>
            {doc.originalAmountSatang !== undefined &&
              doc.correctedAmountSatang !== undefined && (
                <p className="tabular-nums">
                  มูลค่าเดิม: {formatSatang(doc.originalAmountSatang)} · ถูกต้อง:{' '}
                  {formatSatang(doc.correctedAmountSatang)} · ผลต่าง:{' '}
                  {formatSatang(doc.differenceAmountSatang || doc.grandTotalSatang)} บาท
                </p>
              )}
          </div>
        )}
      </div>

      {/* Middle Expandable Items Table Region */}
      <div className={`flex-1 ${isHalf ? 'mt-1.5' : 'mt-3'}`}>
        <table
          className={`w-full table-fixed border-collapse ${
            isHalf ? 'text-[11pt] leading-[1.28]' : 'text-[11.5pt] leading-[1.36]'
          }`}
        >
          <thead>
            <tr className="border-y-[1.5px] border-slate-900 bg-slate-100 text-slate-900">
              <th className={`${isHalf ? 'py-1' : 'py-1.5'} px-1 text-center w-[4%]`}>#</th>
              <th className={`${isHalf ? 'py-1' : 'py-1.5'} px-1.5 text-left w-[47%]`}>
                รายการสินค้า / บริการ
              </th>
              <th className={`${isHalf ? 'py-1' : 'py-1.5'} px-1 text-right w-[7%]`}>จน.</th>
              <th className={`${isHalf ? 'py-1' : 'py-1.5'} px-1 text-right w-[14%]`}>
                ราคา/หน่วย
              </th>
              <th className={`${isHalf ? 'py-1' : 'py-1.5'} px-1 text-right w-[11%]`}>
                ส่วนลด
              </th>
              <th className={`${isHalf ? 'py-1' : 'py-1.5'} px-1 text-right w-[17%]`}>
                รวม (บาท)
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {slice.items.map((item, idx) => (
              <tr key={item.id || idx} className="align-top">
                <td
                  className={`${
                    isHalf ? 'py-[3px]' : 'py-2'
                  } px-1 text-center font-mono tabular-nums`}
                >
                  {slice.startItemNumber + idx}
                </td>
                <td className={`${isHalf ? 'py-[3px]' : 'py-2'} px-1.5 break-words`}>
                  <div className="font-semibold text-slate-900 leading-[1.26]">
                    {item.description}
                  </div>
                  {settings.showImeiOnDocument &&
                    item.devices &&
                    item.devices.length > 0 && (
                      <div className="mt-0.5 space-y-1 text-[10pt] font-mono text-slate-600 leading-[1.26] break-words">
                        {item.devices.map((dev, dIdx) => {
                          const detailLines = formatDeviceDetailLines(dev);
                          if (detailLines.length === 0) return null;
                          return (
                            <div key={dev.id || dIdx} className="space-y-0.5">
                              {detailLines.map((lineText, lineIdx) => (
                                <div key={lineIdx}>{lineText}</div>
                              ))}
                            </div>
                          );
                        })}
                      </div>
                    )}
                </td>
                <td
                  className={`${
                    isHalf ? 'py-[3px]' : 'py-2'
                  } px-1 text-right font-mono tabular-nums`}
                >
                  {item.quantity}
                </td>
                <td
                  className={`${
                    isHalf ? 'py-[3px]' : 'py-2'
                  } px-1 text-right font-mono tabular-nums`}
                >
                  {formatSatang(item.unitPriceSatang)}
                </td>
                <td
                  className={`${
                    isHalf ? 'py-[3px]' : 'py-2'
                  } px-1 text-right font-mono tabular-nums`}
                >
                  {item.discountSatang > 0 ? formatSatang(item.discountSatang) : '-'}
                </td>
                <td
                  className={`${
                    isHalf ? 'py-[3px]' : 'py-2'
                  } px-1 text-right font-mono font-semibold tabular-nums`}
                >
                  {formatSatang(item.lineGrandTotalSatang)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Continuation Notice pinned cleanly near bottom */}
      {slice.showContinuationNotice && (
        <div className="mt-auto pt-1.5 border-t border-dashed border-slate-300 text-right text-[10pt] font-medium text-slate-600 shrink-0">
          — มีรายการต่อหน้า {slice.pageIndex + 2}/{slice.totalPages} (ยกยอดรวมและภาษีมูลค่าเพิ่มไปแสดงหน้าสุดท้าย) —
        </div>
      )}

      {/* Totals, VAT & Signatures anchored cleanly near bottom edge of the half-page */}
      {slice.showTotalsAndSignatures && (
        <div className="mt-auto pt-1.5 border-t-[1.5px] border-slate-900 break-inside-avoid shrink-0">
          <div className="grid grid-cols-12 gap-3 text-[11pt] leading-[1.3]">
            <div className="col-span-6 space-y-1 min-w-0">
              <div className="px-2.5 py-1 bg-slate-100 border border-slate-300 rounded text-[10.5pt] break-words">
                <span className="text-slate-500">ตัวอักษร: </span>
                <span className="font-bold text-slate-900">({doc.thaiAmountInWords})</span>
              </div>

              {doc.documentType === 'STAX' && (
                <p className="text-[10pt] font-semibold text-slate-800">
                  ราคาสินค้าได้รวมภาษีมูลค่าเพิ่มไว้แล้ว
                </p>
              )}

              {doc.notes && (
                <p className="text-[10pt] text-slate-600 break-words leading-[1.25]">
                  <strong>หมายเหตุ:</strong> {doc.notes}
                </p>
              )}
            </div>

            <div className="col-span-6 space-y-0.5 min-w-0">
              {doc.totalDiscountSatang > 0 && (
                <div className="flex justify-between text-slate-600">
                  <span>ส่วนลดรวม:</span>
                  <span className="font-mono tabular-nums">
                    -{formatSatang(doc.totalDiscountSatang)}
                  </span>
                </div>
              )}
              <div className="flex justify-between">
                <span className="text-slate-600">ราคาก่อน VAT:</span>
                <span className="font-mono tabular-nums">
                  {formatSatang(doc.totalBeforeVatSatang)}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">ภาษีมูลค่าเพิ่ม ({doc.vatRate}%):</span>
                <span className="font-mono tabular-nums">
                  {formatSatang(doc.vatAmountSatang)}
                </span>
              </div>
              <div
                className={`flex justify-between pt-1 mt-0.5 border-t border-slate-900 font-bold ${
                  isHalf ? 'text-[14pt]' : 'text-[14.5pt]'
                } leading-[1.2]`}
              >
                <span>ยอดชำระทั้งหมด:</span>
                <span className="font-mono tabular-nums">
                  {formatSatang(doc.grandTotalSatang)} บาท
                </span>
              </div>
              {doc.outstandingSatang > 0 && (
                <div className="flex justify-between text-amber-800 pt-0.5 text-[10.5pt]">
                  <span>ชำระแล้ว / ค้างชำระ:</span>
                  <span className="font-mono tabular-nums">
                    {formatSatang(doc.paidAmountSatang)} / {formatSatang(doc.outstandingSatang)}
                  </span>
                </div>
              )}
            </div>
          </div>

          {settings.showSignatureBlocks && (
            <div
              className={`grid grid-cols-3 text-center text-slate-700 break-inside-avoid ${
                isHalf ? 'gap-5 mt-2.5 pt-0.5' : 'gap-8 mt-6 pt-2'
              }`}
            >
              <div>
                <div
                  className={`border-b border-dotted border-slate-400 mb-1 ${
                    isHalf ? 'h-4' : 'h-7'
                  }`}
                />
                <p className="font-semibold text-[10.5pt] leading-[1.2]">
                  ผู้รับสินค้า / ผู้รับบริการ
                </p>
                <p className="text-[10pt] text-slate-500 leading-[1.2]">วันที่ ____/____/____</p>
              </div>
              <div>
                <div
                  className={`border-b border-dotted border-slate-400 mb-1 ${
                    isHalf ? 'h-4' : 'h-7'
                  }`}
                />
                <p className="font-semibold text-[10.5pt] leading-[1.2]">ผู้รับเงิน</p>
                <p className="text-[10pt] text-slate-500 leading-[1.2]">วันที่ ____/____/____</p>
              </div>
              <div>
                <div
                  className={`border-b border-dotted border-slate-400 mb-1 ${
                    isHalf ? 'h-4' : 'h-7'
                  }`}
                />
                <p className="font-semibold text-[10.5pt] leading-[1.2]">ผู้มีอำนาจลงนาม</p>
                <p className="text-[10pt] text-slate-500 break-words whitespace-normal leading-[1.22]">
                  {doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName}
                </p>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

const renderPlannedSheet = (
  sheet: PlannedSheet,
  settings: ShopSettings,
  forPrintPortal: boolean
) => {
  const sheetBaseClass =
    'minitax-print-sheet mx-auto bg-white box-border ' +
    (forPrintPortal ? '' : 'ring-1 ring-slate-300 shadow-sm');

  if (sheet.kind === 'VERTICAL_SPLIT') {
    const showDivider = Boolean(sheet.topOrLeftSlot && sheet.bottomOrRightSlot) || sheet.spec.activeSide === 'TOP';

    return (
      <div
        key={sheet.sheetIndex}
        data-sheet-index={sheet.sheetIndex}
        className={`${sheetBaseClass} grid`}
        style={{
          width: `${sheet.spec.sheetWidthMm}mm`,
          gridTemplateRows: 'minmax(148.2mm, auto) minmax(148.2mm, auto)',
        }}
      >
        {sheet.topOrLeftSlot ? (
          <div className={`flex flex-col h-full ${showDivider ? 'border-b border-dashed border-slate-300' : ''}`}>
            <DocumentPanelContent
              doc={sheet.topOrLeftSlot.doc}
              settings={settings}
              spec={sheet.spec}
              slice={sheet.topOrLeftSlot.slice}
              sheetCopyMode={sheet.topOrLeftSlot.copyMode}
            />
          </div>
        ) : (
          <div
            className="border-b border-dashed border-slate-200 print:border-slate-300 min-h-[148.2mm]"
            aria-label="พื้นที่ว่างครึ่งบน"
          />
        )}

        {sheet.bottomOrRightSlot ? (
          <div className="flex flex-col h-full">
            <DocumentPanelContent
              doc={sheet.bottomOrRightSlot.doc}
              settings={settings}
              spec={sheet.spec}
              slice={sheet.bottomOrRightSlot.slice}
              sheetCopyMode={sheet.bottomOrRightSlot.copyMode}
            />
          </div>
        ) : (
          <div className="min-h-[148.2mm]" aria-label="พื้นที่ว่างครึ่งล่าง" />
        )}
      </div>
    );
  }

  if (sheet.kind === 'HORIZONTAL_SPLIT') {
    return (
      <div
        key={sheet.sheetIndex}
        data-sheet-index={sheet.sheetIndex}
        className={`${sheetBaseClass} grid`}
        style={{
          width: `${sheet.spec.sheetWidthMm}mm`,
          gridTemplateColumns: '148.5mm 148.5mm',
        }}
      >
        {sheet.topOrLeftSlot ? (
          <div className="border-r border-dashed border-slate-300 print:border-0 flex flex-col h-full">
            <DocumentPanelContent
              doc={sheet.topOrLeftSlot.doc}
              settings={settings}
              spec={sheet.spec}
              slice={sheet.topOrLeftSlot.slice}
              sheetCopyMode={sheet.topOrLeftSlot.copyMode}
            />
          </div>
        ) : (
          <div
            className="border-r border-dashed border-slate-200 print:border-0"
            aria-label="พื้นที่ว่างครึ่งซ้าย"
          />
        )}

        {sheet.bottomOrRightSlot ? (
          <div className="flex flex-col h-full">
            <DocumentPanelContent
              doc={sheet.bottomOrRightSlot.doc}
              settings={settings}
              spec={sheet.spec}
              slice={sheet.bottomOrRightSlot.slice}
              sheetCopyMode={sheet.bottomOrRightSlot.copyMode}
            />
          </div>
        ) : (
          <div aria-label="พื้นที่ว่างครึ่งขวา" />
        )}
      </div>
    );
  }

  return (
    <div
      key={sheet.sheetIndex}
      data-sheet-index={sheet.sheetIndex}
      className={sheetBaseClass}
      style={{
        width: `${sheet.spec.sheetWidthMm}mm`,
      }}
    >
      {sheet.topOrLeftSlot && (
        <DocumentPanelContent
          doc={sheet.topOrLeftSlot.doc}
          settings={settings}
          spec={sheet.spec}
          slice={sheet.topOrLeftSlot.slice}
          sheetCopyMode={sheet.topOrLeftSlot.copyMode}
        />
      )}
    </div>
  );
};

export const PrintableDocumentSheets: React.FC<PrintableDocumentSheetsProps> = ({
  document: doc,
  documents,
  settings,
  printLayout,
  copyMode,
  forPrintPortal = false,
  maxScreenPreviewSheets,
}) => {
  const effectiveLayout = printLayout || settings.printLayout || DEFAULT_PRINT_LAYOUT;
  const targetDocs = documents && documents.length > 0 ? documents : doc ? [doc] : [];
  const allSheets = planSheetsForDocuments(targetDocs, effectiveLayout, settings, copyMode);

  const visibleSheets =
    !forPrintPortal && maxScreenPreviewSheets && allSheets.length > maxScreenPreviewSheets
      ? allSheets.slice(0, maxScreenPreviewSheets)
      : allSheets;

  return (
    <div
      id={forPrintPortal ? undefined : 'a4-printable-sheet'}
      data-layout={effectiveLayout}
      data-pages={allSheets.length}
      data-docs-count={targetDocs.length}
      className={forPrintPortal ? '' : 'space-y-4'}
    >
      {visibleSheets.map((sheet) => renderPlannedSheet(sheet, settings, forPrintPortal))}
    </div>
  );
};
