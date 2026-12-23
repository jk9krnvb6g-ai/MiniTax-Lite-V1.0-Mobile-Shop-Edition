import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Cpu,
  Edit3,
  GitMerge,
  HardDrive,
  Package,
  Palette,
  Plus,
  Search,
  ShieldCheck,
  Smartphone,
  Tag,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import type {
  BranchType,
  Customer,
  CustomerType,
  MasterSuggestion,
  SaveSuggestionInput,
  SuggestionMutationResult,
} from '../types/minitax';
import {
  cleanSuggestionValue,
  findDuplicateCustomerGroups,
  findDuplicateCustomers,
  normalizeSuggestionValue,
} from '../utils/masterData';
import {
  isValidPhoneFormat,
  isValidThaiTaxIdFormat,
  sanitizePhoneInput,
  sanitizeTaxIdInput,
} from '../utils/finance';
import {
  getProductMasterTabMeta,
  PRODUCT_MASTER_TABS,
  ProductMasterTabId,
  resolveProductMasterTab,
} from '../utils/settingsNavigation';
import { useDebouncedValue } from '../hooks/useDebouncedValue';

export interface CustomerManagementPanelProps {
  customers: Customer[];
  onSaveCustomer: (
    customer: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<Customer | void> | Customer | void;
  onDeleteCustomer: (
    customerId: string
  ) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onMergeCustomers: (
    primaryId: string,
    duplicateIds: string[]
  ) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
}

export interface ProductMasterManagementPanelProps {
  suggestions: MasterSuggestion[];
  onSaveSuggestion: (
    input: SaveSuggestionInput
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onRenameSuggestion: (
    id: string,
    newValue: string,
    parentBrand?: string
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onDeleteSuggestion: (
    id: string
  ) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onMergeSuggestions: (
    sourceId: string,
    targetId: string
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
}

const PRODUCT_TAB_ICONS: Record<
  ProductMasterTabId,
  React.ComponentType<{ className?: string }>
> = {
  PRODUCT_NAME: Package,
  BRAND: Tag,
  MODEL: Smartphone,
  RAM: Cpu,
  STORAGE: HardDrive,
  COLOR: Palette,
  WARRANTY: ShieldCheck,
};

/**
 * Isolated Customer Management Panel — mounted ONLY when Settings card "จัดการลูกค้า" is active.
 * Contains zero product tabs or suggestion queries; typing in search never re-renders SettingsView.
 */
export const CustomerManagementPanel: React.FC<CustomerManagementPanelProps> = React.memo(
  ({ customers, onSaveCustomer, onDeleteCustomer, onMergeCustomers }) => {
    const [searchQuery, setSearchQuery] = useState('');
    const debouncedSearch = useDebouncedValue(searchQuery, 150);

    const [editingCustomerId, setEditingCustomerId] = useState<string | null>(null);
    const [customerFormOpen, setCustomerFormOpen] = useState(false);
    const [custType, setCustType] = useState<CustomerType>('INDIVIDUAL');
    const [custName, setCustName] = useState('');
    const [custCompany, setCustCompany] = useState('');
    const [custTaxId, setCustTaxId] = useState('');
    const [custBranchType, setCustBranchType] = useState<BranchType>('HEAD_OFFICE');
    const [custBranchCode, setCustBranchCode] = useState('00000');
    const [custAddress, setCustAddress] = useState('');
    const [custPhone, setCustPhone] = useState('');
    const [custEmail, setCustEmail] = useState('');
    const [custFormError, setCustFormError] = useState('');
    const [custDuplicates, setCustDuplicates] = useState<Customer[]>([]);
    const [confirmDeleteCust, setConfirmDeleteCust] = useState<Customer | null>(null);
    const [selectedPrimaryMap, setSelectedPrimaryMap] = useState<Record<number, string>>({});

    const duplicateCustomerGroups = useMemo(
      () => findDuplicateCustomerGroups(customers),
      [customers]
    );

    const filteredCustomers = useMemo(() => {
      const q = normalizeSuggestionValue(debouncedSearch);
      if (!q) return customers;
      return customers.filter((c) =>
        [c.name, c.companyName, c.taxId, c.phone, c.address, c.branchCode]
          .filter(Boolean)
          .some((f) => normalizeSuggestionValue(f).includes(q))
      );
    }, [customers, debouncedSearch]);

    const handleOpenNewCustomer = () => {
      setEditingCustomerId(null);
      setCustType('INDIVIDUAL');
      setCustName('');
      setCustCompany('');
      setCustTaxId('');
      setCustBranchType('HEAD_OFFICE');
      setCustBranchCode('00000');
      setCustAddress('');
      setCustPhone('');
      setCustEmail('');
      setCustFormError('');
      setCustDuplicates([]);
      setCustomerFormOpen(true);
    };

    const handleOpenEditCustomer = (c: Customer) => {
      setEditingCustomerId(c.id);
      setCustType(c.customerType);
      setCustName(c.name || '');
      setCustCompany(c.companyName || '');
      setCustTaxId(c.taxId ? sanitizeTaxIdInput(c.taxId) : '');
      setCustBranchType(c.branchType || 'HEAD_OFFICE');
      setCustBranchCode(c.branchCode || '00000');
      setCustAddress(c.address || '');
      setCustPhone(c.phone || '');
      setCustEmail(c.email || '');
      setCustFormError('');
      setCustDuplicates([]);
      setCustomerFormOpen(true);
    };

    const handleSubmitCustomer = async (e: React.FormEvent, forceUpdateId?: string) => {
      e.preventDefault();
      setCustFormError('');
      if (!custName.trim() && !custCompany.trim()) {
        setCustFormError('กรุณากรอกชื่อลูกค้าหรือชื่อบริษัท');
        return;
      }
      if (custPhone && !isValidPhoneFormat(custPhone)) {
        setCustFormError('เบอร์โทรศัพท์อนุญาตเฉพาะตัวเลข 0–9 และเครื่องหมายขีดกลาง (-)');
        return;
      }
      if (custTaxId && !isValidThaiTaxIdFormat(custTaxId)) {
        setCustFormError('เลขประจำตัวผู้เสียภาษีอากรต้องครบ 13 หลัก');
        return;
      }

      const payload = {
        id: forceUpdateId || editingCustomerId || undefined,
        customerType: custType,
        name: custName.trim() || custCompany.trim(),
        companyName: custCompany.trim() || undefined,
        taxId: custTaxId.trim() || undefined,
        branchType: custBranchType,
        branchCode: custBranchType === 'BRANCH' ? custBranchCode.trim() || '00001' : '00000',
        address: custAddress.trim() || undefined,
        phone: custPhone.trim() || undefined,
        email: custEmail.trim() || undefined,
      };

      if (!forceUpdateId && !editingCustomerId) {
        const dups = findDuplicateCustomers(customers, payload);
        if (dups.length > 0) {
          setCustDuplicates(dups);
          return;
        }
      }

      await onSaveCustomer(payload);
      setCustomerFormOpen(false);
      setCustDuplicates([]);
      setEditingCustomerId(null);
    };

    return (
      <div className="space-y-4" data-testid="settings-panel-customers">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-3">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <Users className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900">
                จัดการลูกค้า ({customers.length} ราย)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ค้นหา เพิ่ม แก้ไข รวมข้อมูลลูกค้าซ้ำ หรือลบถาวร (ไม่กระทบข้อมูลผู้ซื้อในเอกสารย้อนหลัง)
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={handleOpenNewCustomer}
            className="px-3.5 py-2 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> เพิ่มลูกค้าใหม่
          </button>
        </div>

        {/* Search bar */}
        <div className="relative">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="ค้นหาชื่อลูกค้า บริษัท เลขประจำตัวผู้เสียภาษี เบอร์โทร หรือที่อยู่..."
            aria-label="ค้นหาลูกค้า"
            className="w-full pl-8 pr-8 py-2 border border-slate-300 rounded-lg text-xs bg-white focus:border-blue-500 outline-none transition-colors"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => setSearchQuery('')}
              aria-label="ล้างคำค้นหา"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {duplicateCustomerGroups.length > 0 && (
          <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 space-y-2">
            <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
              พบกลุ่มลูกค้าที่อาจซ้ำกัน ({duplicateCustomerGroups.length} กลุ่ม) — กรุณาเลือกรายการหลักก่อนยืนยันการรวม
            </div>
            {duplicateCustomerGroups.map((group, gi) => {
              const chosenPrimaryId = selectedPrimaryMap[gi] || group[0].id;
              const dupIds = group.filter((c) => c.id !== chosenPrimaryId).map((c) => c.id);
              return (
                <div
                  key={gi}
                  className="p-2.5 bg-white rounded-lg border border-amber-200 space-y-2"
                >
                  <div className="space-y-1">
                    {group.map((c) => (
                      <label
                        key={c.id}
                        className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer"
                      >
                        <input
                          type="radio"
                          name={`dup-group-${gi}`}
                          checked={chosenPrimaryId === c.id}
                          onChange={() => setSelectedPrimaryMap((p) => ({ ...p, [gi]: c.id }))}
                        />
                        <span className="font-medium">{c.companyName || c.name}</span>
                        {c.taxId && <span className="text-slate-500 font-mono">({c.taxId})</span>}
                        <span className="text-slate-400">
                          {c.branchType === 'BRANCH'
                            ? `สาขา ${c.branchCode || '00001'}`
                            : 'สำนักงานใหญ่'}
                        </span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    onClick={() => onMergeCustomers(chosenPrimaryId, dupIds)}
                    className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1 transition-colors"
                  >
                    <GitMerge className="w-3.5 h-3.5" /> ยืนยันรวมข้อมูลซ้ำเข้าสู่รายการหลัก
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {customerFormOpen && (
          <form
            onSubmit={(e) => handleSubmitCustomer(e)}
            className="p-4 border border-blue-200 bg-blue-50/40 rounded-xl space-y-3"
          >
            <div className="flex items-center justify-between">
              <div className="text-sm font-bold text-slate-900">
                {editingCustomerId ? 'แก้ไขข้อมูลลูกค้า' : 'เพิ่มลูกค้าใหม่'}
              </div>
              <button
                type="button"
                onClick={() => {
                  setCustomerFormOpen(false);
                  setCustDuplicates([]);
                }}
                aria-label="ปิดฟอร์มลูกค้า"
                className="p-1 text-slate-500 hover:text-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {custFormError && (
              <div className="p-2 text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded">
                {custFormError}
              </div>
            )}
            {custDuplicates.length > 0 && (
              <div className="p-2.5 text-xs bg-amber-50 border border-amber-200 rounded-lg space-y-2">
                <div className="font-bold text-amber-900">พบข้อมูลซ้ำในระบบ</div>
                <div className="text-amber-800">
                  มีลูกค้า &ldquo;{custDuplicates[0].companyName || custDuplicates[0].name}&rdquo;
                  ตรงกันอยู่แล้ว ต้องการอัปเดตข้อมูลเดิมหรือไม่?
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={(e) => handleSubmitCustomer(e, custDuplicates[0].id)}
                    className="px-2.5 py-1 rounded bg-amber-600 text-white hover:bg-amber-700"
                  >
                    อัปเดตข้อมูลเดิม
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setCustDuplicates([]);
                      setCustomerFormOpen(false);
                    }}
                    className="px-2.5 py-1 rounded border border-slate-300 bg-white text-slate-700"
                  >
                    ยกเลิก
                  </button>
                </div>
              </div>
            )}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div>
                <label className="block font-medium text-slate-700 mb-1">ประเภท</label>
                <select
                  value={custType}
                  onChange={(e) => setCustType(e.target.value as CustomerType)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                >
                  <option value="INDIVIDUAL">บุคคลธรรมดา</option>
                  <option value="ORGANIZATION">นิติบุคคล</option>
                </select>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  ชื่อ-นามสกุล / ผู้ติดต่อ
                </label>
                <input
                  type="text"
                  value={custName}
                  onChange={(e) => setCustName(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">ชื่อบริษัท / ร้านค้า</label>
                <input
                  type="text"
                  value={custCompany}
                  onChange={(e) => setCustCompany(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">
                  เลขประจำตัวผู้เสียภาษี (13 หลัก)
                </label>
                <input
                  type="text"
                  value={custTaxId}
                  onChange={(e) => setCustTaxId(sanitizeTaxIdInput(e.target.value))}
                  placeholder="เว้นว่างได้"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                />
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">สำนักงาน/สาขา</label>
                <div className="flex gap-2">
                  <select
                    value={custBranchType}
                    onChange={(e) => setCustBranchType(e.target.value as BranchType)}
                    className="flex-1 px-2 py-1.5 border border-slate-300 rounded-lg bg-white"
                  >
                    <option value="HEAD_OFFICE">สำนักงานใหญ่</option>
                    <option value="BRANCH">สาขา</option>
                  </select>
                  {custBranchType === 'BRANCH' && (
                    <input
                      type="text"
                      value={custBranchCode}
                      onChange={(e) =>
                        setCustBranchCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))
                      }
                      placeholder="00001"
                      className="w-24 px-2 py-1.5 border border-slate-300 rounded-lg bg-white font-mono"
                    />
                  )}
                </div>
              </div>
              <div>
                <label className="block font-medium text-slate-700 mb-1">เบอร์โทรศัพท์</label>
                <input
                  type="text"
                  value={custPhone}
                  onChange={(e) => setCustPhone(sanitizePhoneInput(e.target.value))}
                  placeholder="081-234-5678"
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block font-medium text-slate-700 mb-1">ที่อยู่</label>
                <textarea
                  rows={2}
                  value={custAddress}
                  onChange={(e) => setCustAddress(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg bg-white"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setCustomerFormOpen(false);
                  setCustDuplicates([]);
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="submit"
                className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium"
              >
                บันทึกข้อมูลลูกค้า
              </button>
            </div>
          </form>
        )}

        <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between text-xs font-bold text-slate-800">
            <span>
              รายชื่อลูกค้าทั้งหมด ({filteredCustomers.length}
              {debouncedSearch.trim() ? ` / ${customers.length}` : ''} ราย)
            </span>
          </div>
          {filteredCustomers.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              ไม่พบรายชื่อลูกค้า
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[28rem] overflow-y-auto">
              {filteredCustomers.map((c) => (
                <div
                  key={c.id}
                  className="px-4 py-2.5 flex items-start justify-between gap-3 hover:bg-slate-50"
                >
                  <div className="min-w-0 flex-1">
                    <div className="text-xs font-bold text-slate-900">
                      {c.companyName || c.name}
                    </div>
                    <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                      {c.taxId && <span className="font-mono">เลขภาษี: {c.taxId}</span>}
                      <span>
                        {c.branchType === 'BRANCH'
                          ? `สาขา ${c.branchCode || '00001'}`
                          : 'สำนักงานใหญ่'}
                      </span>
                      {c.phone && <span>โทร: {c.phone}</span>}
                    </div>
                    {c.address && (
                      <div className="text-[11px] text-slate-400 truncate mt-0.5">{c.address}</div>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleOpenEditCustomer(c)}
                      className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs inline-flex items-center gap-1 transition-colors"
                    >
                      <Edit3 className="w-3 h-3" /> แก้ไข
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteCust(c)}
                      className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs inline-flex items-center gap-1 transition-colors"
                    >
                      <Trash2 className="w-3 h-3" /> ลบ
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Confirm Delete Customer Modal */}
        {confirmDeleteCust && (
          <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 shadow-xl">
              <h4 className="text-sm font-bold text-slate-900">ยืนยันลบข้อมูลลูกค้าถาวร</h4>
              <p className="text-xs text-slate-600">
                ต้องการลบลูกค้า &ldquo;{confirmDeleteCust.companyName || confirmDeleteCust.name}&rdquo;
                ออกจากฐานข้อมูลถาวรใช่หรือไม่?
                เอกสารที่ออกไปแล้วจะยังคงเก็บข้อมูลสำเนาผู้ซื้อ (Snapshot) และไฟล์ PDF ไว้ครบถ้วนตามกฎหมาย
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteCust(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteCustomer(confirmDeleteCust.id);
                    setConfirmDeleteCust(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> ยืนยันลบถาวร
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
CustomerManagementPanel.displayName = 'CustomerManagementPanel';

/**
 * Isolated Product & Brand Master Panel — mounted ONLY when Settings card "จัดการสินค้าและแบรนด์" is active.
 * Contains exact 7 separated categories:
 *   1. ชื่อสินค้า/บริการ (PRODUCT_NAME)
 *   2. ยี่ห้อ (BRAND)
 *   3. รุ่น (MODEL — linked to BRAND via parentBrand)
 *   4. RAM (RAM)
 *   5. ความจุ (STORAGE)
 *   6. สี (COLOR)
 *   7. การรับประกัน (WARRANTY)
 * Zero customer tabs or customer queries.
 */
export const ProductMasterManagementPanel: React.FC<ProductMasterManagementPanelProps> = React.memo(
  ({
    suggestions,
    onSaveSuggestion,
    onRenameSuggestion,
    onDeleteSuggestion,
    onMergeSuggestions,
  }) => {
    const [activeTab, setActiveTab] = useState<ProductMasterTabId>('PRODUCT_NAME');
    const [searchQuery, setSearchQuery] = useState('');
    const debouncedSearch = useDebouncedValue(searchQuery, 150);

    const [newSuggestionText, setNewSuggestionText] = useState('');
    const [newModelBrand, setNewModelBrand] = useState('');
    const [selectedBrandFilter, setSelectedBrandFilter] = useState('');

    const [editingSugId, setEditingSugId] = useState<string | null>(null);
    const [editingSugText, setEditingSugText] = useState('');
    const [editingSugBrand, setEditingSugBrand] = useState('');

    const [confirmDeleteSug, setConfirmDeleteSug] = useState<MasterSuggestion | null>(null);
    const [sugDuplicateConflict, setSugDuplicateConflict] = useState<{
      sourceId: string;
      target: MasterSuggestion;
    } | null>(null);

    const safeActiveTab = resolveProductMasterTab(activeTab);
    const activeMeta = getProductMasterTabMeta(safeActiveTab);

    const countsByTab = useMemo(() => {
      const counts: Record<ProductMasterTabId, number> = {
        PRODUCT_NAME: 0,
        BRAND: 0,
        MODEL: 0,
        RAM: 0,
        STORAGE: 0,
        COLOR: 0,
        WARRANTY: 0,
      };
      for (const s of suggestions) {
        if (s.category in counts) {
          counts[s.category as ProductMasterTabId] += 1;
        }
      }
      return counts;
    }, [suggestions]);

    const brandList = useMemo(
      () =>
        suggestions
          .filter((s) => s.category === 'BRAND')
          .sort((a, b) => a.value.localeCompare(b.value, 'th')),
      [suggestions]
    );

    const visibleItems = useMemo(() => {
      const q = normalizeSuggestionValue(debouncedSearch);
      return suggestions
        .filter((s) => s.category === safeActiveTab)
        .filter((s) => {
          if (safeActiveTab === 'MODEL' && selectedBrandFilter) {
            if (
              normalizeSuggestionValue(s.parentBrand) !==
              normalizeSuggestionValue(selectedBrandFilter)
            ) {
              return false;
            }
          }
          if (!q) return true;
          return (
            normalizeSuggestionValue(s.value).includes(q) ||
            normalizeSuggestionValue(s.parentBrand).includes(q)
          );
        })
        .sort((a, b) => {
          if (b.usageCount !== a.usageCount) return b.usageCount - a.usageCount;
          return a.value.localeCompare(b.value, 'th');
        });
    }, [suggestions, safeActiveTab, selectedBrandFilter, debouncedSearch]);

    const handleTabSwitch = (next: ProductMasterTabId) => {
      const resolved = resolveProductMasterTab(next);
      setActiveTab(resolved);
      setSearchQuery('');
      setNewSuggestionText('');
      setEditingSugId(null);
      setConfirmDeleteSug(null);
      setSugDuplicateConflict(null);
      if (resolved !== 'MODEL') {
        setSelectedBrandFilter('');
      }
    };

    const handleAddSuggestion = async (e: React.FormEvent) => {
      e.preventDefault();
      const val = cleanSuggestionValue(newSuggestionText);
      if (!val) return;
      const res = await onSaveSuggestion({
        category: safeActiveTab,
        value: val,
        parentBrand: safeActiveTab === 'MODEL' ? newModelBrand : undefined,
      });
      if (res.ok) {
        setNewSuggestionText('');
      }
    };

    const handleCommitEdit = async (item: MasterSuggestion) => {
      const cleanVal = cleanSuggestionValue(editingSugText);
      if (!cleanVal) return;
      const nextBrand = safeActiveTab === 'MODEL' ? editingSugBrand : item.parentBrand;
      const res = await onRenameSuggestion(item.id, cleanVal, nextBrand);
      if (!res.ok && res.duplicateWith) {
        setSugDuplicateConflict({ sourceId: item.id, target: res.duplicateWith });
      } else if (res.ok) {
        setEditingSugId(null);
        setSugDuplicateConflict(null);
      }
    };

    return (
      <div className="space-y-4" data-testid="settings-panel-products">
        <div className="flex items-center gap-2.5 border-b border-slate-100 pb-3">
          <div className="w-9 h-9 rounded-xl bg-cyan-50 text-cyan-600 flex items-center justify-center shrink-0">
            <Smartphone className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-base font-bold text-slate-900">
              จัดการสินค้าและแบรนด์ ({suggestions.length} รายการ)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              แยกหมวดหมู่สินค้า ยี่ห้อ รุ่น RAM ความจุ สี และการรับประกันอย่างชัดเจน (รายการเริ่มต้นที่ลบจะไม่กลับมาอีกหลังเปิดโปรแกรมใหม่)
            </p>
          </div>
        </div>

        {/* Exact 7 separated product tabs */}
        <div
          className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2.5"
          role="tablist"
          aria-label="หมวดหมู่สินค้าและแบรนด์"
        >
          {PRODUCT_MASTER_TABS.map((t) => {
            const Icon = PRODUCT_TAB_ICONS[t.id];
            const active = safeActiveTab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`product-tab-${t.id}`}
                onClick={() => handleTabSwitch(t.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                  active
                    ? 'bg-blue-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                <span>{t.label}</span>
                <span
                  className={`text-[10px] tabular-nums px-1.5 py-0.5 rounded ${
                    active ? 'bg-white/20 text-white' : 'bg-white text-slate-500'
                  }`}
                >
                  {countsByTab[t.id]}
                </span>
              </button>
            );
          })}
        </div>

        {/* Search bar */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={`ค้นหาในหมวด${activeMeta.label}...`}
              aria-label={`ค้นหา${activeMeta.label}`}
              className="w-full pl-8 pr-8 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:border-blue-500 outline-none transition-colors"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="ล้างคำค้นหา"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {safeActiveTab === 'MODEL' && (
            <select
              value={selectedBrandFilter}
              onChange={(e) => setSelectedBrandFilter(e.target.value)}
              aria-label="กรองตามยี่ห้อ"
              className="px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg bg-white"
            >
              <option value="">ทุกยี่ห้อ</option>
              {brandList.map((b) => (
                <option key={b.id} value={b.value}>
                  {b.value}
                </option>
              ))}
            </select>
          )}
        </div>

        {/* Add form */}
        <form
          onSubmit={handleAddSuggestion}
          className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-end gap-2"
        >
          {safeActiveTab === 'MODEL' && (
            <div>
              <label className="block text-[11px] font-medium text-slate-600 mb-1">
                ผูกกับยี่ห้อ
              </label>
              <select
                value={newModelBrand}
                onChange={(e) => setNewModelBrand(e.target.value)}
                className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
              >
                <option value="">ไม่ระบุยี่ห้อ</option>
                {brandList.map((b) => (
                  <option key={b.id} value={b.value}>
                    {b.value}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="flex-1 min-w-[200px]">
            <label className="block text-[11px] font-medium text-slate-600 mb-1">
              เพิ่ม{activeMeta.label}ใหม่
            </label>
            <input
              type="text"
              value={newSuggestionText}
              onChange={(e) => setNewSuggestionText(e.target.value)}
              placeholder={activeMeta.placeholder}
              className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white outline-none focus:border-blue-500"
            />
          </div>
          <button
            type="submit"
            className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1 transition-colors"
          >
            <Plus className="w-3.5 h-3.5" /> เพิ่มรายการ
          </button>
        </form>

        {sugDuplicateConflict && (
          <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              พบข้อมูลซ้ำ &ldquo;{sugDuplicateConflict.target.value}&rdquo; — ต้องการรวมรายการเข้าด้วยกันหรือไม่?
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setSugDuplicateConflict(null)}
                className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-700"
              >
                ยกเลิก
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await onMergeSuggestions(
                    sugDuplicateConflict.sourceId,
                    sugDuplicateConflict.target.id
                  );
                  if (res.ok) {
                    setSugDuplicateConflict(null);
                    setEditingSugId(null);
                  }
                }}
                className="px-2.5 py-1 rounded bg-amber-600 text-white hover:bg-amber-700 inline-flex items-center gap-1"
              >
                <GitMerge className="w-3 h-3" /> รวมข้อมูล
              </button>
            </div>
          </div>
        )}

        {/* Single category table */}
        <div className="border border-slate-200 rounded-xl overflow-hidden bg-white">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 text-xs font-bold text-slate-800">
            <span>
              {activeMeta.heading} ({visibleItems.length}
              {debouncedSearch.trim() || selectedBrandFilter
                ? ` / ${countsByTab[safeActiveTab]}`
                : ''}{' '}
              รายการ)
            </span>
          </div>
          {visibleItems.length === 0 ? (
            <div className="px-4 py-8 text-center text-xs text-slate-400">
              ยังไม่มีข้อมูลในหมวด{activeMeta.label}
            </div>
          ) : (
            <div className="divide-y divide-slate-100 max-h-[28rem] overflow-y-auto">
              {visibleItems.map((item) => (
                <div
                  key={item.id}
                  className="px-4 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
                >
                  {editingSugId === item.id ? (
                    <div className="flex flex-wrap items-center gap-2 flex-1">
                      {safeActiveTab === 'MODEL' && (
                        <select
                          value={editingSugBrand}
                          onChange={(e) => setEditingSugBrand(e.target.value)}
                          className="px-2 py-1 border border-blue-400 rounded bg-white text-xs"
                        >
                          <option value="">ไม่ระบุยี่ห้อ</option>
                          {brandList.map((b) => (
                            <option key={b.id} value={b.value}>
                              {b.value}
                            </option>
                          ))}
                        </select>
                      )}
                      <input
                        type="text"
                        autoFocus
                        value={editingSugText}
                        onChange={(e) => setEditingSugText(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleCommitEdit(item);
                          }
                          if (e.key === 'Escape') {
                            setEditingSugId(null);
                            setSugDuplicateConflict(null);
                          }
                        }}
                        className="flex-1 min-w-[140px] px-2 py-1 border border-blue-400 rounded outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => void handleCommitEdit(item)}
                        className="px-2 py-1 rounded bg-emerald-600 text-white hover:bg-emerald-700 inline-flex items-center gap-1"
                      >
                        <Check className="w-3 h-3" /> บันทึก
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSugId(null);
                          setSugDuplicateConflict(null);
                        }}
                        className="px-2 py-1 rounded border border-slate-300 bg-white text-slate-600"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ) : (
                    <>
                      <div className="min-w-0 flex-1 flex items-center gap-2">
                        <span className="font-medium text-slate-900 truncate">{item.value}</span>
                        {safeActiveTab === 'MODEL' && item.parentBrand && (
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-cyan-50 text-cyan-700 border border-cyan-100">
                            {item.parentBrand}
                          </span>
                        )}
                        {item.usageCount > 0 && (
                          <span className="text-[10px] text-slate-400 tabular-nums">
                            ใช้ {item.usageCount} ครั้ง
                          </span>
                        )}
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingSugId(item.id);
                            setEditingSugText(item.value);
                            setEditingSugBrand(item.parentBrand || '');
                            setSugDuplicateConflict(null);
                          }}
                          className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1 transition-colors"
                        >
                          <Edit3 className="w-3 h-3" /> แก้ไข
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteSug(item)}
                          className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center gap-1 transition-colors"
                        >
                          <Trash2 className="w-3 h-3" /> ลบ
                        </button>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Confirm Delete Suggestion Modal */}
        {confirmDeleteSug && (
          <div className="fixed inset-0 z-50 bg-slate-900/55 flex items-center justify-center p-4">
            <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 shadow-xl">
              <h4 className="text-sm font-bold text-slate-900">ยืนยันลบรายการแนะนำถาวร</h4>
              <p className="text-xs text-slate-600">
                ต้องการลบ &ldquo;{confirmDeleteSug.value}&rdquo; ออกจากหมวด{activeMeta.label}ถาวรใช่หรือไม่?
                รายการที่ลบจะไม่กลับมาอีกเมื่อปิดแล้วเปิดโปรแกรมใหม่ และไม่กระทบเอกสารเก่า
              </p>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmDeleteSug(null)}
                  className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs text-slate-700"
                >
                  ยกเลิก
                </button>
                <button
                  type="button"
                  onClick={async () => {
                    await onDeleteSuggestion(confirmDeleteSug.id);
                    setConfirmDeleteSug(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-medium inline-flex items-center gap-1"
                >
                  <Trash2 className="w-3.5 h-3.5" /> ยืนยันลบถาวร
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    );
  }
);
ProductMasterManagementPanel.displayName = 'ProductMasterManagementPanel';

interface MasterDataManagementPanelProps
  extends CustomerManagementPanelProps,
    ProductMasterManagementPanelProps {
  mode?: 'CUSTOMERS' | 'PRODUCTS_BRANDS';
}

export const MasterDataManagementPanel: React.FC<MasterDataManagementPanelProps> = ({
  mode = 'CUSTOMERS',
  customers,
  suggestions,
  onSaveCustomer,
  onDeleteCustomer,
  onMergeCustomers,
  onSaveSuggestion,
  onRenameSuggestion,
  onDeleteSuggestion,
  onMergeSuggestions,
}) => {
  if (mode === 'PRODUCTS_BRANDS') {
    return (
      <ProductMasterManagementPanel
        suggestions={suggestions}
        onSaveSuggestion={onSaveSuggestion}
        onRenameSuggestion={onRenameSuggestion}
        onDeleteSuggestion={onDeleteSuggestion}
        onMergeSuggestions={onMergeSuggestions}
      />
    );
  }
  return (
    <CustomerManagementPanel
      customers={customers}
      onSaveCustomer={onSaveCustomer}
      onDeleteCustomer={onDeleteCustomer}
      onMergeCustomers={onMergeCustomers}
    />
  );
};
