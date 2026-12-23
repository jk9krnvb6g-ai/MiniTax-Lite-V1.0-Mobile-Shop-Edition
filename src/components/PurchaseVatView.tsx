import React, { useMemo, useState } from 'react';
import {
  Plus,
  FileSpreadsheet,
  Paperclip,
  Search,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import {
  BranchType,
  DeductibilityStatus,
  PurchaseVatAttachment,
  PurchaseVatRecord,
  ShopSettings,
} from '../types/minitax';
import {
  bahtToSatang,
  computeDeterministicChecksum,
  formatSatang,
  formatTaxPeriodThai,
  satangToBaht,
} from '../utils/finance';
import {
  formatThaiDateCompact,
  isValidIsoDate,
  isValidIsoMonth,
  validateThaiDate,
} from '../utils/thaiDate';
import { ThaiDatePicker, ThaiMonthPicker } from './ui/ThaiDatePicker';

interface PurchaseVatViewProps {
  settings: ShopSettings;
  records: PurchaseVatRecord[];
  onSaveRecord: (
    record: Omit<PurchaseVatRecord, 'id' | 'createdAt'> & { id?: string }
  ) => PurchaseVatRecord;
}

export const PurchaseVatView: React.FC<PurchaseVatViewProps> = ({
  settings,
  records,
  onSaveRecord,
}) => {
  const [invoiceDate, setInvoiceDate] = useState('2026-11-26');
  const [receiveDate, setReceiveDate] = useState('2026-11-26');
  const [taxPeriod, setTaxPeriod] = useState('2026-11');
  const [invoiceNumber, setInvoiceNumber] = useState('');
  const [supplierName, setSupplierName] = useState('');
  const [supplierTaxId, setSupplierTaxId] = useState('');
  const [branchType, setBranchType] = useState<BranchType>('HEAD_OFFICE');
  const [branchCode, setBranchCode] = useState('00000');
  const [taxableBahtStr, setTaxableBahtStr] = useState('10000');
  const [vatBahtStr, setVatBahtStr] = useState('700');
  const [deductibilityStatus, setDeductibilityStatus] =
    useState<DeductibilityStatus>('DEDUCTIBLE');
  const [deductibleVatBahtStr, setDeductibleVatBahtStr] = useState('700');
  const [adjustmentReference, setAdjustmentReference] = useState('');
  const [notes, setNotes] = useState('');
  const [attachments, setAttachments] = useState<PurchaseVatAttachment[]>([]);

  const [searchQuery, setSearchQuery] = useState('');
  const [periodFilter, setPeriodFilter] = useState('ALL');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const taxableSatang = bahtToSatang(taxableBahtStr || 0);
  const vatSatang = bahtToSatang(vatBahtStr || 0);
  const totalSatang = taxableSatang + vatSatang;

  const effectiveDeductibleSatang =
    deductibilityStatus === 'DEDUCTIBLE'
      ? vatSatang
      : deductibilityStatus === 'NON_DEDUCTIBLE'
      ? 0
      : Math.min(vatSatang, Math.max(0, bahtToSatang(deductibleVatBahtStr || 0)));

  const nonDeductibleSatang = Math.max(0, vatSatang - effectiveDeductibleSatang);

  const handleTaxableChange = (val: string) => {
    setTaxableBahtStr(val);
    const num = Number(val) || 0;
    const autoVat = ((num * settings.defaultVatRate) / 100).toFixed(2);
    setVatBahtStr(autoVat);
    if (deductibilityStatus === 'DEDUCTIBLE') {
      setDeductibleVatBahtStr(autoVat);
    }
  };

  const handleAttachmentFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const ext = file.name.toLowerCase();
    const fileType: PurchaseVatAttachment['fileType'] = ext.endsWith('.pdf')
      ? 'PDF'
      : ext.endsWith('.jpg') || ext.endsWith('.jpeg') || ext.endsWith('.png')
      ? 'IMAGE'
      : 'OTHER';

    const newAtt: PurchaseVatAttachment = {
      id: `att-${Date.now()}`,
      fileName: file.name,
      fileType,
      relativePath: `PurchaseAttachments/${Number(taxPeriod.slice(0, 4)) + 543}/${taxPeriod.slice(
        5,
        7
      )}/${file.name}`,
      checksum: computeDeterministicChecksum(`${file.name}-${file.size}-${file.lastModified}`),
      sizeBytes: file.size || 128000,
      uploadedAt: new Date().toISOString(),
    };
    setAttachments((prev) => [...prev, newAtt]);
    e.target.value = '';
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setSuccessMsg(null);

    const invoiceDateErr = validateThaiDate(invoiceDate, {
      required: true,
      label: 'วันที่ในใบกำกับภาษีซื้อ',
    });
    if (invoiceDateErr) {
      setErrorMsg(invoiceDateErr);
      return;
    }
    if (receiveDate && !isValidIsoDate(receiveDate)) {
      setErrorMsg('วันที่รับเอกสารไม่ถูกต้อง กรุณาเลือกหรือกรอกในรูปแบบ วว/ดด/พ.ศ.');
      return;
    }
    if (!isValidIsoMonth(taxPeriod)) {
      setErrorMsg('กรุณาเลือกงวดเดือนภาษีให้ถูกต้อง');
      return;
    }
    if (!invoiceNumber.trim()) {
      setErrorMsg('กรุณาระบุเลขที่ใบกำกับภาษีซื้อของผู้ขาย');
      return;
    }
    if (!supplierName.trim()) {
      setErrorMsg('กรุณาระบุชื่อผู้ขายสินค้า / ผู้ให้บริการ');
      return;
    }
    if (!/^\d{13}$/.test(supplierTaxId.replace(/[\s-]/g, ''))) {
      setErrorMsg('กรุณาระบุเลขประจำตัวผู้เสียภาษีของผู้ขายให้ครบ 13 หลัก');
      return;
    }

    try {
      const saved = onSaveRecord({
        invoiceDate,
        receiveDate,
        taxPeriod,
        invoiceNumber: invoiceNumber.trim(),
        supplierName: supplierName.trim(),
        supplierTaxId: supplierTaxId.replace(/[\s-]/g, ''),
        branchType,
        branchCode: branchType === 'HEAD_OFFICE' ? '00000' : branchCode.trim(),
        taxableAmountSatang: taxableSatang,
        vatAmountSatang: vatSatang,
        totalAmountSatang: totalSatang,
        deductibilityStatus,
        deductibleVatSatang: effectiveDeductibleSatang,
        nonDeductibleVatSatang: nonDeductibleSatang,
        adjustmentReference: adjustmentReference.trim() || undefined,
        notes: notes.trim() || undefined,
        attachments,
      });

      setSuccessMsg(`บันทึกใบกำกับภาษีซื้อเลขที่ ${saved.invoiceNumber} เรียบร้อยแล้ว`);
      setInvoiceNumber('');
      setNotes('');
      setAttachments([]);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถบันทึกภาษีซื้อได้');
    }
  };

  const availablePeriods = useMemo(() => {
    const s = new Set<string>();
    records.forEach((r) => s.add(r.taxPeriod));
    return Array.from(s).sort().reverse();
  }, [records]);

  const filteredRecords = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return records.filter((r) => {
      if (periodFilter !== 'ALL' && r.taxPeriod !== periodFilter) return false;
      if (q) {
        return (
          r.invoiceNumber.toLowerCase().includes(q) ||
          r.supplierName.toLowerCase().includes(q) ||
          r.supplierTaxId.toLowerCase().includes(q) ||
          (r.notes && r.notes.toLowerCase().includes(q))
        );
      }
      return true;
    });
  }, [records, searchQuery, periodFilter]);

  const summary = useMemo(() => {
    return filteredRecords.reduce(
      (acc, r) => {
        acc.taxable += r.taxableAmountSatang;
        acc.totalVat += r.vatAmountSatang;
        acc.deductible += r.deductibleVatSatang;
        acc.nonDeductible += r.nonDeductibleVatSatang;
        return acc;
      },
      { taxable: 0, totalVat: 0, deductible: 0, nonDeductible: 0 }
    );
  }, [filteredRecords]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            บันทึกภาษีซื้อ (Purchase VAT Recording)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            บันทึกใบกำกับภาษีซื้อจากผู้จัดจำหน่ายโดยตรง ไม่ต้องเปิดใบสั่งซื้อ (PO) หรือผูกระบบคลังสินค้า แยกภาษีซื้อขอคืนได้และภาษีซื้อต้องห้ามชัดเจน
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            void import('../utils/exportEngine').then(({ exportPurchaseVatToExcel }) =>
              exportPurchaseVatToExcel(settings, filteredRecords)
            );
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg transition-colors whitespace-nowrap"
        >
          <FileSpreadsheet className="w-4 h-4" />
          ส่งออกรายงานภาษีซื้อ Excel (.xlsx)
        </button>
      </div>

      {/* Entry Form */}
      <form
        onSubmit={handleSubmit}
        className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4"
      >
        <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
          เพิ่มรายการใบกำกับภาษีซื้อใหม่
        </h2>

        {errorMsg && (
          <div
            role="alert"
            className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-lg flex items-center gap-2"
          >
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {successMsg && (
          <div
            role="status"
            className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs rounded-lg flex items-center gap-2"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <div>
            <label
              htmlFor="purchase-vat-invoice-date"
              className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              วันที่ในใบกำกับภาษีซื้อ *
            </label>
            <ThaiDatePicker
              id="purchase-vat-invoice-date"
              dataTestId="purchase-vat-invoice-date"
              value={invoiceDate}
              onChange={(nextIso) => {
                setInvoiceDate(nextIso);
                if (isValidIsoDate(nextIso)) {
                  setTaxPeriod(nextIso.slice(0, 7));
                }
              }}
              required
              size="sm"
              ariaLabel="วันที่ในใบกำกับภาษีซื้อ"
            />
          </div>

          <div>
            <label
              htmlFor="purchase-vat-receive-date"
              className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              วันที่รับเอกสาร
            </label>
            <ThaiDatePicker
              id="purchase-vat-receive-date"
              dataTestId="purchase-vat-receive-date"
              value={receiveDate}
              onChange={setReceiveDate}
              clearable
              size="sm"
              ariaLabel="วันที่รับเอกสาร"
            />
          </div>

          <div>
            <label
              htmlFor="purchase-vat-tax-period"
              className="block font-medium text-slate-700 dark:text-slate-300 mb-1"
            >
              งวดเดือนภาษีที่ใช้สิทธิ์ *
            </label>
            <ThaiMonthPicker
              id="purchase-vat-tax-period"
              dataTestId="purchase-vat-tax-period"
              value={taxPeriod}
              onChange={setTaxPeriod}
              required
              size="sm"
              ariaLabel="งวดเดือนภาษีที่ใช้สิทธิ์"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              เลขที่ใบกำกับภาษีซื้อ *
            </label>
            <input
              type="text"
              placeholder="เช่น TI-202611-00901"
              value={invoiceNumber}
              onChange={(e) => setInvoiceNumber(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="sm:col-span-2">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              ชื่อผู้ขายสินค้า / ผู้ให้บริการ (Supplier Name) *
            </label>
            <input
              type="text"
              placeholder="เช่น บริษัท ซินเน็ค (ประเทศไทย) จำกัด (มหาชน)"
              value={supplierName}
              onChange={(e) => setSupplierName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              เลขผู้เสียภาษีผู้ขาย (13 หลัก) *
            </label>
            <input
              type="text"
              maxLength={13}
              placeholder="0107545000241"
              value={supplierTaxId}
              onChange={(e) => setSupplierTaxId(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              สถานประกอบการผู้ขาย
            </label>
            <div className="flex gap-1.5">
              <select
                value={branchType}
                onChange={(e) => {
                  const val = e.target.value as BranchType;
                  setBranchType(val);
                  if (val === 'HEAD_OFFICE') setBranchCode('00000');
                }}
                className="w-full px-2 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
              >
                <option value="HEAD_OFFICE">สำนักงานใหญ่</option>
                <option value="BRANCH">สาขา</option>
              </select>
              {branchType === 'BRANCH' && (
                <input
                  type="text"
                  maxLength={5}
                  value={branchCode}
                  onChange={(e) => setBranchCode(e.target.value)}
                  className="w-20 px-2 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              )}
            </div>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              มูลค่าสินค้า/บริการก่อน VAT (บาท) *
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={taxableBahtStr}
              onChange={(e) => handleTaxableChange(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 tabular-nums"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              ยอดภาษีซื้อตามใบกำกับ (แก้ไขตรงได้) *
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              value={vatBahtStr}
              onChange={(e) => setVatBahtStr(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 tabular-nums"
            />
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              สถานะการขอคืนภาษีซื้อ *
            </label>
            <select
              value={deductibilityStatus}
              onChange={(e) => setDeductibilityStatus(e.target.value as DeductibilityStatus)}
              className="w-full px-2.5 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            >
              <option value="DEDUCTIBLE">ขอคืนได้เต็มจำนวน (Deductible)</option>
              <option value="NON_DEDUCTIBLE">ภาษีซื้อต้องห้าม / ขอคืนไม่ได้</option>
              <option value="PARTIAL">ขอคืนได้บางส่วน (Partial)</option>
            </select>
          </div>

          <div>
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              ภาษีซื้อที่ขอคืนได้จริง (บาท)
            </label>
            <input
              type="number"
              min={0}
              step="0.01"
              disabled={deductibilityStatus !== 'PARTIAL'}
              value={
                deductibilityStatus === 'PARTIAL'
                  ? deductibleVatBahtStr
                  : satangToBaht(effectiveDeductibleSatang).toFixed(2)
              }
              onChange={(e) => setDeductibleVatBahtStr(e.target.value)}
              className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800 tabular-nums"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs items-center">
          <div className="md:col-span-6">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              หมายเหตุ / รายละเอียดสินค้าหรือค่าใช้จ่าย
            </label>
            <input
              type="text"
              placeholder="เช่น ค่าเครื่องโทรศัพท์ล็อต พ.ย. / ค่าอินเทอร์เน็ตร้าน"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block font-medium text-slate-700 dark:text-slate-300 mb-1">
              แนบไฟล์หลักฐาน (PDF / รูปถ่ายใบกำกับ)
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg cursor-pointer hover:bg-slate-50 dark:hover:bg-slate-800 w-full">
              <Paperclip className="w-3.5 h-3.5 text-blue-600" />
              <span className="truncate">
                {attachments.length > 0
                  ? `แนบแล้ว ${attachments.length} ไฟล์ (${attachments[0].fileName})`
                  : 'เลือกไฟล์สแกน / รูปถ่าย...'}
              </span>
              <input
                type="file"
                accept=".pdf,.jpg,.jpeg,.png"
                onChange={handleAttachmentFileSelect}
                className="hidden"
              />
            </label>
          </div>

          <div className="md:col-span-3 flex justify-end pt-5">
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" />
              บันทึกรายการภาษีซื้อ
            </button>
          </div>
        </div>
      </form>

      {/* Summary & Search Bar */}
      <div className="grid grid-cols-1 sm:grid-cols-4 gap-4 text-xs">
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-slate-500">มูลค่าซื้อก่อนภาษีรวม</span>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums">
            ฿{formatSatang(summary.taxable)}
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-slate-500">ภาษีซื้อทั้งหมด</span>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums">
            ฿{formatSatang(summary.totalVat)}
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-slate-500">ภาษีซื้อขอคืนได้ (Deductible)</span>
          <p className="mt-1 text-lg font-bold font-mono text-emerald-600 tabular-nums">
            ฿{formatSatang(summary.deductible)}
          </p>
        </div>
        <div className="p-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
          <span className="text-slate-500">ภาษีซื้อต้องห้าม (Non-Deductible)</span>
          <p className="mt-1 text-lg font-bold font-mono text-amber-600 tabular-nums">
            ฿{formatSatang(summary.nonDeductible)}
          </p>
        </div>
      </div>

      {/* Purchase VAT Table */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="relative w-full sm:w-80">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="ค้นหาเลขที่ใบกำกับซื้อ / ชื่อผู้ขาย / เลขผู้เสียภาษี..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="flex items-center gap-2">
            <span className="text-slate-500">งวดภาษี:</span>
            <select
              value={periodFilter}
              onChange={(e) => setPeriodFilter(e.target.value)}
              className="px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            >
              <option value="ALL">ทุกงวดภาษี</option>
              {availablePeriods.map((p) => (
                <option key={p} value={p}>
                  {formatTaxPeriodThai(p)} ({p})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                <th className="py-3 px-4">วันที่ใบกำกับ</th>
                <th className="py-3 px-3">งวดภาษี</th>
                <th className="py-3 px-3">เลขที่ใบกำกับภาษีซื้อ</th>
                <th className="py-3 px-3">ผู้ขาย / เลขผู้เสียภาษี</th>
                <th className="py-3 px-3 text-right">มูลค่าก่อนภาษี</th>
                <th className="py-3 px-3 text-right">ภาษีซื้อขอคืนได้</th>
                <th className="py-3 px-3 text-right">ภาษีซื้อต้องห้าม</th>
                <th className="py-3 px-4">หลักฐานแนบ / หมายเหตุ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredRecords.map((rec) => (
                <tr key={rec.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-3 px-4 whitespace-nowrap tabular-nums">
                    {formatThaiDateCompact(rec.invoiceDate)}
                  </td>
                  <td className="py-3 px-3 font-mono">{rec.taxPeriod}</td>
                  <td className="py-3 px-3 font-mono font-bold text-slate-900 dark:text-white">
                    {rec.invoiceNumber}
                  </td>
                  <td className="py-3 px-3">
                    <div className="font-semibold text-slate-900 dark:text-slate-100">
                      {rec.supplierName}
                    </div>
                    <div className="text-[11px] font-mono text-slate-500">
                      {rec.supplierTaxId} (
                      {rec.branchType === 'HEAD_OFFICE' ? 'สนญ.' : `สาขา ${rec.branchCode}`})
                    </div>
                  </td>
                  <td className="py-3 px-3 text-right font-mono tabular-nums">
                    {formatSatang(rec.taxableAmountSatang)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono font-bold text-emerald-600 tabular-nums">
                    {formatSatang(rec.deductibleVatSatang)}
                  </td>
                  <td className="py-3 px-3 text-right font-mono text-amber-600 tabular-nums">
                    {formatSatang(rec.nonDeductibleVatSatang)}
                  </td>
                  <td className="py-3 px-4">
                    <div>{rec.notes || '-'}</div>
                    {rec.attachments.length > 0 && (
                      <div className="text-[11px] font-mono text-blue-600 dark:text-blue-400">
                        ไฟล์แนบ: {rec.attachments.map((a) => a.fileName).join(', ')}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
