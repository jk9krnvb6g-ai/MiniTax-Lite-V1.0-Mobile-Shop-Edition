import React, { useState } from 'react';
import { Printer, Download, X, FileCheck2, AlertTriangle } from 'lucide-react';
import { DocumentType, FinancialDocument, ShopSettings } from '../types/minitax';
import { formatBuddhistDate, formatSatang } from '../utils/finance';

const DOCUMENT_TITLES_TH: Record<
  DocumentType,
  { title: string; subtitle: string }
> = {
  TAX: {
    title: 'ใบกำกับภาษี / ใบส่งของ',
    subtitle: 'TAX INVOICE / DELIVERY ORDER (ตามมาตรา 86/4 แห่งประมวลรัษฎากร)',
  },
  STAX: {
    title: 'ใบกำกับภาษีอย่างย่อ',
    subtitle: 'ABBREVIATED TAX INVOICE (ตามมาตรา 86/6 แห่งประมวลรัษฎากร)',
  },
  REC: {
    title: 'ใบเสร็จรับเงิน',
    subtitle: 'RECEIPT',
  },
  TR: {
    title: 'ใบกำกับภาษี / ใบเสร็จรับเงิน',
    subtitle: 'TAX INVOICE / RECEIPT (ตามมาตรา 86/4 และมาตรา 105 แห่งประมวลรัษฎากร)',
  },
  CN: {
    title: 'ใบลดหนี้ / ใบกำกับภาษี',
    subtitle: 'CREDIT NOTE / TAX INVOICE (ตามมาตรา 86/10 แห่งประมวลรัษฎากร)',
  },
  DN: {
    title: 'ใบเพิ่มหนี้ / ใบกำกับภาษี',
    subtitle: 'DEBIT NOTE / TAX INVOICE (ตามมาตรา 86/9 แห่งประมวลรัษฎากร)',
  },
};

interface A4DocumentPreviewModalProps {
  document: FinancialDocument;
  settings: ShopSettings;
  initialCopyMode?: 'ORIGINAL' | 'COPY';
  onClose: () => void;
}

export const A4DocumentPreviewModal: React.FC<A4DocumentPreviewModalProps> = ({
  document: doc,
  settings,
  initialCopyMode = 'ORIGINAL',
  onClose,
}) => {
  const [copyMode, setCopyMode] = useState<'ORIGINAL' | 'COPY'>(initialCopyMode);
  const [copiesCount, setCopiesCount] = useState<number>(settings.defaultCopies || 1);

  const docMeta = DOCUMENT_TITLES_TH[doc.documentType];

  const handlePrint = () => {
    window.print();
  };

  const handleDownloadHtmlPdf = () => {
    const printArea = window.document.getElementById('a4-printable-sheet');
    if (!printArea) return;
    const htmlContent = `<!doctype html>
<html lang="th">
<head>
  <meta charset="utf-8" />
  <title>${doc.documentNumber} - ${docMeta.title}</title>
  <script src="https://cdn.tailwindcss.com"></script>
  <style>
    body { font-family: 'Sarabun', 'Noto Sans Thai', sans-serif; background: #fff; color: #0f172a; padding: 12mm; }
    @page { size: A4; margin: 10mm; }
  </style>
</head>
<body onload="window.print()">
  ${printArea.innerHTML}
</body>
</html>`;
    const blob = new Blob([htmlContent], { type: 'text/html;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = window.document.createElement('a');
    a.href = url;
    a.download = `${doc.documentNumber}_${copyMode === 'ORIGINAL' ? 'ต้นฉบับ' : 'สำเนา'}.html`;
    window.document.body.appendChild(a);
    a.click();
    window.document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/75 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label={`ตัวอย่างเอกสาร ${doc.documentNumber}`}
    >
      <div className="relative w-full max-w-4xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden my-auto">
        {/* Toolbar (hidden when printing) */}
        <div className="no-print flex flex-wrap items-center justify-between gap-3 px-6 py-3.5 bg-slate-100 dark:bg-slate-800/90 border-b border-slate-200 dark:border-slate-700">
          <div className="flex items-center gap-3">
            <FileCheck2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <div>
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                ตัวอย่างเอกสารก่อนพิมพ์ A4 — {doc.documentNumber}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                ข้อมูล Snapshot ถาวร ณ วันที่ออกเอกสาร (การพิมพ์ซ้ำจะไม่สร้างเลขที่เอกสารหรือรายการภาษีใหม่)
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg p-0.5">
              <button
                type="button"
                onClick={() => setCopyMode('ORIGINAL')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  copyMode === 'ORIGINAL'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                ต้นฉบับ (Original)
              </button>
              <button
                type="button"
                onClick={() => setCopyMode('COPY')}
                className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  copyMode === 'COPY'
                    ? 'bg-blue-600 text-white'
                    : 'text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                }`}
              >
                สำเนา (Copy)
              </button>
            </div>

            <label className="flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300">
              <span>จำนวนชุด:</span>
              <input
                type="number"
                min={1}
                max={10}
                value={copiesCount}
                onChange={(e) => setCopiesCount(Math.max(1, Number(e.target.value) || 1))}
                className="w-14 px-2 py-1 text-xs border border-slate-300 dark:border-slate-700 rounded bg-white dark:bg-slate-900 tabular-nums"
              />
            </label>

            <button
              type="button"
              onClick={handlePrint}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Printer className="w-4 h-4" />
              สั่งพิมพ์ A4
            </button>

            <button
              type="button"
              onClick={handleDownloadHtmlPdf}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap"
            >
              <Download className="w-4 h-4" />
              บันทึกไฟล์พิมพ์ / PDF
            </button>

            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างตัวอย่างเอกสาร"
              className="p-1.5 text-slate-500 hover:text-slate-900 dark:hover:text-white rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Printable A4 Sheet Container */}
        <div className="p-6 bg-slate-200/70 dark:bg-slate-950 max-h-[82vh] overflow-y-auto">
          <div
            id="a4-printable-sheet"
            className="a4-page mx-auto bg-white text-slate-900 p-8 border border-slate-300 shadow-sm max-w-[210mm] min-h-[275mm] flex flex-col justify-between"
          >
            <div>
              {/* Status Warning Banner if Cancelled or Replaced */}
              {doc.status === 'CANCELLED' && (
                <div className="mb-4 p-3 border-2 border-red-600 bg-red-50 text-red-900 rounded-lg flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
                    <span className="text-sm font-bold">
                      เอกสารฉบับนี้ถูกยกเลิกแล้ว (CANCELLED) — สาเหตุ: {doc.cancellationReason || '-'}
                    </span>
                  </div>
                  <span className="text-xs font-mono">
                    ยกเลิกเมื่อ: {doc.cancelledAt ? doc.cancelledAt.slice(0, 10) : '-'}
                  </span>
                </div>
              )}

              {doc.status === 'REPLACED' && (
                <div className="mb-4 p-3 border-2 border-amber-600 bg-amber-50 text-amber-900 rounded-lg flex items-center justify-between">
                  <span className="text-sm font-bold">
                    ใบกำกับภาษีอย่างย่อฉบับนี้ถูกออกใบกำกับภาษีเต็มรูปแบบแทนแล้ว (เลขที่:{' '}
                    {doc.replacedByDocumentNumber})
                  </span>
                </div>
              )}

              {/* Header: Seller Snapshot & Document Title */}
              <div className="flex items-start justify-between gap-6 pb-5 border-b-2 border-slate-900">
                <div className="space-y-1 max-w-md">
                  <h1 className="text-lg font-bold text-slate-900">
                    {doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName}
                  </h1>
                  {doc.sellerSnapshot.legalName &&
                    doc.sellerSnapshot.shopName !== doc.sellerSnapshot.legalName && (
                      <p className="text-xs text-slate-600">ร้าน: {doc.sellerSnapshot.shopName}</p>
                    )}
                  <p className="text-xs text-slate-700 leading-relaxed">
                    {doc.sellerSnapshot.address}
                  </p>
                  <p className="text-xs font-medium text-slate-900">
                    เลขประจำตัวผู้เสียภาษีอากร:{' '}
                    <span className="font-mono tabular-nums">{doc.sellerSnapshot.taxId}</span>{' '}
                    <span>
                      (
                      {doc.sellerSnapshot.branchType === 'HEAD_OFFICE'
                        ? 'สำนักงานใหญ่'
                        : `สาขาที่ ${doc.sellerSnapshot.branchCode}`}
                      )
                    </span>
                  </p>
                  {(doc.sellerSnapshot.phone || doc.sellerSnapshot.email) && (
                    <p className="text-xs text-slate-600">
                      {doc.sellerSnapshot.phone ? `โทร: ${doc.sellerSnapshot.phone}` : ''}
                      {doc.sellerSnapshot.phone && doc.sellerSnapshot.email ? ' · ' : ''}
                      {doc.sellerSnapshot.email ? `อีเมล: ${doc.sellerSnapshot.email}` : ''}
                    </p>
                  )}
                </div>

                <div className="text-right space-y-1.5">
                  <div className="inline-block border border-slate-900 px-3 py-1 text-xs font-bold tracking-wide uppercase">
                    {copyMode === 'ORIGINAL' && doc.status !== 'DRAFT'
                      ? 'ต้นฉบับ / ORIGINAL'
                      : doc.status === 'DRAFT'
                      ? 'ฉบับร่าง / DRAFT'
                      : 'สำเนา / COPY'}
                  </div>
                  <h2 className="text-xl font-bold text-slate-900">{docMeta.title}</h2>
                  <p className="text-[11px] text-slate-600">{docMeta.subtitle}</p>
                </div>
              </div>

              {/* Buyer Snapshot & Document Info Grid */}
              <div className="grid grid-cols-12 gap-4 py-4 border-b border-slate-300 text-xs">
                <div className="col-span-7 space-y-1 pr-4 border-r border-slate-200">
                  <p className="text-[11px] font-semibold text-slate-500">
                    ข้อมูลผู้ซื้อสินค้า / ผู้รับบริการ (Customer)
                  </p>
                  <p className="text-sm font-bold text-slate-900">
                    {doc.buyerSnapshot.companyName || doc.buyerSnapshot.name || 'ลูกค้าทั่วไป (ขายปลีกเงินสด)'}
                  </p>
                  {doc.buyerSnapshot.address && (
                    <p className="text-slate-700 leading-relaxed">{doc.buyerSnapshot.address}</p>
                  )}
                  {doc.buyerSnapshot.taxId && (
                    <p className="font-medium text-slate-900">
                      เลขประจำตัวผู้เสียภาษีอากร:{' '}
                      <span className="font-mono tabular-nums">{doc.buyerSnapshot.taxId}</span>{' '}
                      <span>
                        (
                        {doc.buyerSnapshot.branchType === 'HEAD_OFFICE'
                          ? 'สำนักงานใหญ่'
                          : `สาขาที่ ${doc.buyerSnapshot.branchCode || '00001'}`}
                        )
                      </span>
                    </p>
                  )}
                  {doc.buyerSnapshot.phone && (
                    <p className="text-slate-600">โทรศัพท์: {doc.buyerSnapshot.phone}</p>
                  )}
                </div>

                <div className="col-span-5 space-y-1.5 pl-2">
                  <div className="flex justify-between">
                    <span className="text-slate-500">เลขที่เอกสาร (No.):</span>
                    <span className="font-mono font-bold text-slate-900 tabular-nums">
                      {doc.documentNumber}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">วันที่ออกเอกสาร (Date):</span>
                    <span className="font-medium text-slate-900">
                      {formatBuddhistDate(doc.issueDate, true)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-500">การชำระเงิน (Payment):</span>
                    <span className="font-medium text-slate-900">{doc.paymentMethod}</span>
                  </div>
                  {doc.referenceDocumentNumber && (
                    <div className="flex justify-between">
                      <span className="text-slate-500">อ้างอิงเอกสารเดิม:</span>
                      <span className="font-mono font-semibold text-slate-900">
                        {doc.referenceDocumentNumber}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-500">รหัสธุรกรรมอ้างอิง:</span>
                    <span className="font-mono text-[11px] text-slate-600">
                      {doc.transactionId}
                    </span>
                  </div>
                </div>
              </div>

              {/* Credit / Debit Note Reason Banner */}
              {(doc.documentType === 'CN' || doc.documentType === 'DN') && (
                <div className="my-3 p-3 bg-slate-50 border border-slate-300 rounded text-xs space-y-1">
                  <p>
                    <strong>สาเหตุการออก{doc.documentType === 'CN' ? 'ใบลดหนี้' : 'ใบเพิ่มหนี้'}:</strong>{' '}
                    {doc.adjustmentReason || '-'}
                  </p>
                  {doc.originalAmountSatang !== undefined &&
                    doc.correctedAmountSatang !== undefined && (
                      <p className="tabular-nums">
                        มูลค่าตามใบกำกับภาษีเดิม: {formatSatang(doc.originalAmountSatang)} บาท ·
                        มูลค่าที่ถูกต้อง: {formatSatang(doc.correctedAmountSatang)} บาท ·
                        ผลต่าง: {formatSatang(doc.differenceAmountSatang || doc.grandTotalSatang)} บาท
                      </p>
                    )}
                </div>
              )}

              {/* Items Table */}
              <div className="mt-4">
                <table className="w-full text-xs border-collapse">
                  <thead>
                    <tr className="border-y-2 border-slate-900 bg-slate-100 text-slate-900">
                      <th className="py-2 px-2 text-center w-10">ลำดับ</th>
                      <th className="py-2 px-2 text-left">รายการสินค้า / บริการ และรายละเอียดเครื่อง (IMEI / S/N)</th>
                      <th className="py-2 px-2 text-right w-16">จำนวน</th>
                      <th className="py-2 px-2 text-right w-28">ราคา/หน่วย</th>
                      <th className="py-2 px-2 text-right w-24">ส่วนลด</th>
                      <th className="py-2 px-2 text-right w-28">จำนวนเงิน (บาท)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {doc.items.map((item, idx) => (
                      <tr key={item.id || idx} className="align-top">
                        <td className="py-2.5 px-2 text-center tabular-nums">{idx + 1}</td>
                        <td className="py-2.5 px-2">
                          <div className="font-semibold text-slate-900">
                            {item.productCode ? `[${item.productCode}] ` : ''}
                            {item.description}
                          </div>
                          <div className="text-[11px] text-slate-500">
                            หมวดหมู่: {item.category} ·{' '}
                            {item.taxTreatment === 'STANDARD'
                              ? `VAT ${item.vatRate}%`
                              : item.taxTreatment === 'ZERO_RATED'
                              ? 'VAT 0%'
                              : 'ยกเว้น VAT'}
                          </div>
                          {settings.showImeiOnDocument &&
                            item.devices &&
                            item.devices.length > 0 && (
                              <div className="mt-1 space-y-0.5 bg-slate-50 p-1.5 border border-slate-200 rounded text-[11px] font-mono text-slate-700">
                                {item.devices.map((dev, dIdx) => (
                                  <div key={dev.id || dIdx}>
                                    {dev.brand || dev.model
                                      ? `${dev.brand || ''} ${dev.model || ''} ${dev.storageCapacity || ''} ${dev.color || ''} · `
                                      : ''}
                                    {dev.imei1 ? `IMEI 1: ${dev.imei1}` : ''}
                                    {dev.imei2 ? ` · IMEI 2: ${dev.imei2}` : ''}
                                    {dev.serialNumber ? ` · S/N: ${dev.serialNumber}` : ''}
                                    {dev.warrantyPeriod ? ` · (${dev.warrantyPeriod})` : ''}
                                  </div>
                                ))}
                              </div>
                            )}
                        </td>
                        <td className="py-2.5 px-2 text-right tabular-nums">
                          {item.quantity} {item.unit || ''}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {formatSatang(item.unitPriceSatang)}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                          {item.discountSatang > 0 ? formatSatang(item.discountSatang) : '-'}
                        </td>
                        <td className="py-2.5 px-2 text-right font-mono font-semibold tabular-nums">
                          {formatSatang(item.lineGrandTotalSatang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Totals & Footer Section */}
            <div className="mt-6 pt-4 border-t-2 border-slate-900">
              <div className="grid grid-cols-12 gap-4 text-xs">
                <div className="col-span-7 flex flex-col justify-between space-y-2">
                  <div className="p-2.5 bg-slate-100 border border-slate-300 rounded">
                    <span className="text-slate-500">จำนวนเงินรวมทั้งสิ้น (ตัวอักษร): </span>
                    <span className="font-bold text-slate-900">({doc.thaiAmountInWords})</span>
                  </div>

                  {doc.notes && (
                    <p className="text-slate-600">
                      <strong>หมายเหตุ:</strong> {doc.notes}
                    </p>
                  )}

                  <p className="text-[11px] text-slate-500">{settings.templateFooterNote}</p>
                </div>

                <div className="col-span-5 space-y-1.5">
                  <div className="flex justify-between">
                    <span className="text-slate-600">รวมเป็นเงิน (Subtotal):</span>
                    <span className="font-mono tabular-nums">{formatSatang(doc.subtotalSatang)}</span>
                  </div>
                  {doc.totalDiscountSatang > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>หักส่วนลดรวม (Total Discount):</span>
                      <span className="font-mono tabular-nums">
                        -{formatSatang(doc.totalDiscountSatang)}
                      </span>
                    </div>
                  )}
                  {doc.exemptBaseSatang > 0 && (
                    <div className="flex justify-between text-slate-600">
                      <span>มูลค่ายกเว้นภาษี (VAT Exempt):</span>
                      <span className="font-mono tabular-nums">
                        {formatSatang(doc.exemptBaseSatang)}
                      </span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span className="text-slate-600">มูลค่าสินค้า/บริการก่อนภาษี (Tax Base):</span>
                    <span className="font-mono tabular-nums">
                      {formatSatang(doc.totalBeforeVatSatang)}
                    </span>
                  </div>
                  <div className="flex justify-between">
                    <span className="text-slate-600">ภาษีมูลค่าเพิ่ม (VAT {doc.vatRate}%):</span>
                    <span className="font-mono tabular-nums">{formatSatang(doc.vatAmountSatang)}</span>
                  </div>
                  <div className="flex justify-between pt-1.5 border-t border-slate-900 text-sm font-bold">
                    <span>จำนวนเงินรวมทั้งสิ้น (Grand Total):</span>
                    <span className="font-mono tabular-nums">
                      {formatSatang(doc.grandTotalSatang)} บาท
                    </span>
                  </div>
                  {doc.outstandingSatang > 0 && (
                    <div className="flex justify-between text-xs text-amber-800 pt-1">
                      <span>ชำระแล้ว / ค้างชำระ:</span>
                      <span className="font-mono tabular-nums">
                        {formatSatang(doc.paidAmountSatang)} / {formatSatang(doc.outstandingSatang)}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {/* Signature Blocks */}
              {settings.showSignatureBlocks && (
                <div className="grid grid-cols-3 gap-8 mt-10 pt-4 text-center text-xs text-slate-700">
                  <div className="space-y-6">
                    <div className="border-b border-dotted border-slate-400 h-8" />
                    <div>
                      <p className="font-semibold">ผู้รับสินค้า / ผู้รับบริการ</p>
                      <p className="text-[11px] text-slate-500">วันที่ ____/____/________</p>
                    </div>
                  </div>
                  <div className="space-y-6">
                    <div className="border-b border-dotted border-slate-400 h-8" />
                    <div>
                      <p className="font-semibold">ผู้รับเงิน / Collector</p>
                      <p className="text-[11px] text-slate-500">วันที่ ____/____/________</p>
                    </div>
                  </div>
                  <div className="space-y-6">
                    <div className="border-b border-dotted border-slate-400 h-8" />
                    <div>
                      <p className="font-semibold">ผู้มีอำนาจลงนาม / Authorized Signature</p>
                      <p className="text-[11px] text-slate-500">
                        ในนาม {doc.sellerSnapshot.legalName || doc.sellerSnapshot.shopName}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
