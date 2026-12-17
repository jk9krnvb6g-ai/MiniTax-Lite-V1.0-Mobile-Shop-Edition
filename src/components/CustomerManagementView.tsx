import React, { useMemo, useState } from 'react';
import {
  UserPlus,
  Search,
  Edit3,
  FileText,
  ShieldAlert,
  CheckCircle2,
} from 'lucide-react';
import {
  BranchType,
  Customer,
  CustomerType,
  FinancialDocument,
} from '../types/minitax';
import {
  formatBuddhistDate,
  formatSatang,
  isValidPhoneFormat,
  isValidThaiTaxIdFormat,
  normalizeTaxIdDigits,
  sanitizePhoneInput,
  sanitizeTaxIdInput,
} from '../utils/finance';

interface CustomerManagementViewProps {
  customers: Customer[];
  documents: FinancialDocument[];
  onSaveCustomer: (
    cust: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Customer;
  onPreviewDocument: (doc: FinancialDocument) => void;
}

export const CustomerManagementView: React.FC<CustomerManagementViewProps> = ({
  customers,
  documents,
  onSaveCustomer,
  onPreviewDocument,
}) => {
  const [editingId, setEditingId] = useState<string | undefined>(undefined);
  const [customerType, setCustomerType] = useState<CustomerType>('INDIVIDUAL');
  const [name, setName] = useState('');
  const [companyName, setCompanyName] = useState('');
  const [taxId, setTaxId] = useState('');
  const [address, setAddress] = useState('');
  const [branchType, setBranchType] = useState<BranchType>('HEAD_OFFICE');
  const [branchCode, setBranchCode] = useState('00000');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [notes, setNotes] = useState('');

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedHistoryCustomer, setSelectedHistoryCustomer] = useState<Customer | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const resetForm = () => {
    setEditingId(undefined);
    setCustomerType('INDIVIDUAL');
    setName('');
    setCompanyName('');
    setTaxId('');
    setAddress('');
    setBranchType('HEAD_OFFICE');
    setBranchCode('00000');
    setPhone('');
    setEmail('');
    setNotes('');
    setFormError(null);
  };

  const handleEdit = (c: Customer) => {
    setEditingId(c.id);
    setCustomerType(c.customerType);
    setName(c.name);
    setCompanyName(c.companyName || '');
    setTaxId(sanitizeTaxIdInput(c.taxId || ''));
    setAddress(c.address || '');
    setBranchType(c.branchType);
    setBranchCode(c.branchCode || '00000');
    setPhone(sanitizePhoneInput(c.phone || ''));
    setEmail(c.email || '');
    setNotes(c.notes || '');
    setFormError(null);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!name.trim() && !companyName.trim()) return;

    if (taxId && !isValidThaiTaxIdFormat(taxId)) {
      setFormError('เลขประจำตัวผู้เสียภาษีอากรต้องเป็นตัวเลขครบ 13 หลัก (หรือเว้นว่างหากไม่ระบุ)');
      return;
    }
    if (phone && !isValidPhoneFormat(phone)) {
      setFormError('เบอร์โทรศัพท์อนุญาตเฉพาะตัวเลข 0–9 และเครื่องหมายขีดกลาง (-) เท่านั้น');
      return;
    }

    const saved = onSaveCustomer({
      id: editingId,
      customerType,
      name: name.trim() || companyName.trim(),
      companyName: customerType === 'ORGANIZATION' ? companyName.trim() || name.trim() : undefined,
      taxId: normalizeTaxIdDigits(taxId) || undefined,
      address: address.trim() || undefined,
      branchType,
      branchCode: branchType === 'HEAD_OFFICE' ? '00000' : branchCode.trim(),
      phone: sanitizePhoneInput(phone) || undefined,
      email: email.trim() || undefined,
      notes: notes.trim() || undefined,
    });

    setStatusMessage(
      `บันทึกข้อมูลลูกค้า "${saved.companyName || saved.name}" เรียบร้อยแล้ว (เอกสารที่ออกไปแล้วจะยังคงใช้ข้อมูล Snapshot เดิม ณ วันออกเอกสาร)`
    );
    resetForm();
  };

  const filteredCustomers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return customers;
    return customers.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        (c.companyName && c.companyName.toLowerCase().includes(q)) ||
        (c.taxId && c.taxId.toLowerCase().includes(q)) ||
        (c.phone && c.phone.toLowerCase().includes(q))
    );
  }, [customers, searchQuery]);

  const getCustomerPurchaseStats = (cust: Customer) => {
    const relatedDocs = documents.filter(
      (d) =>
        d.status === 'ISSUED' &&
        (d.buyerSnapshot.customerId === cust.id ||
          (cust.taxId && d.buyerSnapshot.taxId === cust.taxId) ||
          d.buyerSnapshot.name === (cust.companyName || cust.name))
    );
    const totalSatang = relatedDocs
      .filter((d) => d.countsAsPrimarySale)
      .reduce((acc, d) => acc + d.grandTotalSatang, 0);
    return { relatedDocs, totalSatang };
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
          จัดการข้อมูลลูกค้าและประวัติการซื้อ (Customer Management)
        </h1>
        <p className="text-xs text-slate-500 dark:text-slate-400">
          บริหารทะเบียนลูกค้าบุคคลธรรมดาและนิติบุคคล ค้นหาด้วยชื่อ เบอร์โทรศัพท์ หรือเลขผู้เสียภาษี 13 หลัก
        </p>
      </div>

      {statusMessage && (
        <div
          role="status"
          className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs rounded-xl flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Customer Form */}
      <form
        onSubmit={handleSubmit}
        className="p-5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            {editingId ? 'แก้ไขข้อมูลลูกค้า' : 'เพิ่มข้อมูลลูกค้าใหม่'}
          </h2>
          <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
            <ShieldAlert className="w-3.5 h-3.5 text-blue-600" />
            การแก้ไขข้อมูลในทะเบียนลูกค้าจะไม่เปลี่ยนแปลงเอกสารภาษีที่ออกไปแล้ว (Immutable Snapshot)
          </span>
        </div>

        {formError && (
          <div
            role="alert"
            className="p-3 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-lg"
          >
            {formError}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 text-xs">
          <div className="md:col-span-3">
            <label className="block font-medium mb-1">ประเภทลูกค้า</label>
            <select
              value={customerType}
              onChange={(e) => setCustomerType(e.target.value as CustomerType)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            >
              <option value="INDIVIDUAL">บุคคลธรรมดา</option>
              <option value="ORGANIZATION">นิติบุคคล / บริษัท / หจก.</option>
            </select>
          </div>

          <div className="md:col-span-4">
            <label className="block font-medium mb-1">ชื่อลูกค้า / ผู้ติดต่อ *</label>
            <input
              type="text"
              required
              placeholder="ชื่อ-นามสกุล"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-5">
            <label className="block font-medium mb-1">ชื่อบริษัท / นิติบุคคล (กรณีออกในนามบริษัท)</label>
            <input
              type="text"
              placeholder="เช่น บริษัท ไทยดิจิทัล โซลูชั่นส์ จำกัด"
              value={companyName}
              onChange={(e) => setCompanyName(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block font-medium mb-1">เลขประจำตัวผู้เสียภาษี (13 หลัก)</label>
            <input
              type="text"
              inputMode="numeric"
              maxLength={17}
              placeholder="ตัวเลข 13 หลัก"
              value={taxId}
              onChange={(e) => {
                setTaxId(sanitizeTaxIdInput(e.target.value));
                setFormError(null);
              }}
              className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block font-medium mb-1">สำนักงานใหญ่ / สาขา</label>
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

          <div className="md:col-span-2">
            <label className="block font-medium mb-1">เบอร์โทรศัพท์</label>
            <input
              type="tel"
              inputMode="tel"
              placeholder="08X-XXX-XXXX"
              value={phone}
              onChange={(e) => {
                setPhone(sanitizePhoneInput(e.target.value));
                setFormError(null);
              }}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-3">
            <label className="block font-medium mb-1">อีเมล</label>
            <input
              type="email"
              placeholder="customer@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-8">
            <label className="block font-medium mb-1">ที่อยู่สำหรับออกใบกำกับภาษี</label>
            <input
              type="text"
              placeholder="ที่อยู่ตามทะเบียนภาษีมูลค่าเพิ่ม / บัตรประชาชน"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>

          <div className="md:col-span-4">
            <label className="block font-medium mb-1">หมายเหตุ</label>
            <input
              type="text"
              placeholder="บันทึกเพิ่มเติม"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2">
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 text-xs font-medium border border-slate-300 dark:border-slate-700 rounded-lg"
            >
              ยกเลิกการแก้ไข
            </button>
          )}
          <button
            type="submit"
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
          >
            <UserPlus className="w-4 h-4" />
            {editingId ? 'บันทึกการแก้ไขลูกค้า' : 'เพิ่มข้อมูลลูกค้า'}
          </button>
        </div>
      </form>

      {/* Customer List & Purchase History */}
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl overflow-hidden">
        <div className="p-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="relative w-full sm:w-96 text-xs">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="ค้นหาชื่อลูกค้า / บริษัท / เบอร์โทร / เลขผู้เสียภาษี..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
            />
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500">
                <th className="py-3 px-4">ชื่อลูกค้า / บริษัท</th>
                <th className="py-3 px-3">ประเภท</th>
                <th className="py-3 px-3">เลขผู้เสียภาษี</th>
                <th className="py-3 px-3">เบอร์โทรศัพท์</th>
                <th className="py-3 px-3 text-right">ยอดซื้อสะสมทั้งหมด</th>
                <th className="py-3 px-4 text-right">การจัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {filteredCustomers.map((c) => {
                const stats = getCustomerPurchaseStats(c);
                return (
                  <tr key={c.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">
                        {c.companyName || c.name}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-md">
                        {c.address || '-'}
                      </div>
                    </td>
                    <td className="py-3 px-3">
                      {c.customerType === 'ORGANIZATION' ? 'นิติบุคคล' : 'บุคคลธรรมดา'}
                    </td>
                    <td className="py-3 px-3 font-mono">{c.taxId || '-'}</td>
                    <td className="py-3 px-3">{c.phone || '-'}</td>
                    <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">
                      ฿{formatSatang(stats.totalSatang)} ({stats.relatedDocs.length} เอกสาร)
                    </td>
                    <td className="py-3 px-4 text-right whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectedHistoryCustomer(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-blue-600 bg-blue-50 dark:bg-blue-950/50 rounded-md"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          ประวัติการซื้อ
                        </button>
                        <button
                          type="button"
                          onClick={() => handleEdit(c)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 border border-slate-300 dark:border-slate-700 rounded-md"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          แก้ไข
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Customer Purchase History Panel */}
      {selectedHistoryCustomer && (
        <div className="p-5 bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-900 rounded-xl space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">
              ประวัติเอกสารของลูกค้า:{' '}
              {selectedHistoryCustomer.companyName || selectedHistoryCustomer.name}
            </h3>
            <button
              type="button"
              onClick={() => setSelectedHistoryCustomer(null)}
              className="text-xs text-slate-500 hover:underline"
            >
              ปิดประวัติ
            </button>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                  <th className="py-2 pr-3">เลขที่เอกสาร</th>
                  <th className="py-2 px-3">ประเภท</th>
                  <th className="py-2 px-3">วันที่</th>
                  <th className="py-2 px-3">รายการสินค้า</th>
                  <th className="py-2 px-3 text-right">ยอดเงิน</th>
                  <th className="py-2 pl-3 text-right">ดูเอกสาร</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {getCustomerPurchaseStats(selectedHistoryCustomer).relatedDocs.map((doc) => (
                  <tr key={doc.id}>
                    <td className="py-2 pr-3 font-mono font-bold text-blue-600">
                      {doc.documentNumber}
                    </td>
                    <td className="py-2 px-3">{doc.documentType}</td>
                    <td className="py-2 px-3">{formatBuddhistDate(doc.issueDate)}</td>
                    <td className="py-2 px-3">
                      {doc.items.map((i) => i.description).join(', ')}
                    </td>
                    <td className="py-2 px-3 text-right font-mono tabular-nums">
                      ฿{formatSatang(doc.grandTotalSatang)}
                    </td>
                    <td className="py-2 pl-3 text-right">
                      <button
                        type="button"
                        onClick={() => onPreviewDocument(doc)}
                        className="text-blue-600 hover:underline font-medium"
                      >
                        เปิดดู A4
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
