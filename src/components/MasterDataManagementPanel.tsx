import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Check,
  Edit3,
  GitMerge,
  Plus,
  Search,
  Trash2,
  Users,
  Smartphone,
  Cpu,
  Palette,
  ShieldCheck,
  Package,
  X,
} from 'lucide-react';
import type {
  BranchType,
  Customer,
  CustomerType,
  MasterSuggestion,
  MasterSuggestionCategory,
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

type DataSubTab = 'CUSTOMERS' | 'PRODUCT_NAME' | 'BRAND_MODEL' | 'RAM_STORAGE' | 'COLOR' | 'WARRANTY';

interface MasterDataManagementPanelProps {
  customers: Customer[];
  suggestions: MasterSuggestion[];
  onSaveCustomer: (
    customer: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<Customer | void> | Customer | void;
  onDeleteCustomer: (customerId: string) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onMergeCustomers: (
    primaryId: string,
    duplicateIds: string[]
  ) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onSaveSuggestion: (input: SaveSuggestionInput) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onRenameSuggestion: (
    id: string,
    newValue: string,
    parentBrand?: string
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onDeleteSuggestion: (id: string) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onMergeSuggestions: (
    sourceId: string,
    targetId: string
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
}

const SUB_TABS: Array<{ id: DataSubTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'CUSTOMERS', label: 'ลูกค้า', icon: Users },
  { id: 'PRODUCT_NAME', label: 'ชื่อสินค้า/บริการ', icon: Package },
  { id: 'BRAND_MODEL', label: 'ยี่ห้อ & รุ่น', icon: Smartphone },
  { id: 'RAM_STORAGE', label: 'RAM & ความจุ', icon: Cpu },
  { id: 'COLOR', label: 'สี', icon: Palette },
  { id: 'WARRANTY', label: 'การรับประกัน', icon: ShieldCheck },
];

export const MasterDataManagementPanel: React.FC<MasterDataManagementPanelProps> = ({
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
  const [subTab, setSubTab] = useState<DataSubTab>('CUSTOMERS');
  const [searchQuery, setSearchQuery] = useState('');

  // Customer states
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

  // Merge duplicate customers UI state
  const [selectedPrimaryMap, setSelectedPrimaryMap] = useState<Record<number, string>>({});

  // Suggestion states
  const [newSuggestionText, setNewSuggestionText] = useState('');
  const [newSuggestionCategory, setNewSuggestionCategory] = useState<MasterSuggestionCategory>('PRODUCT_NAME');
  const [newModelBrand, setNewModelBrand] = useState('');
  const [selectedBrandFilter, setSelectedBrandFilter] = useState('');
  const [editingSugId, setEditingSugId] = useState<string | null>(null);
  const [editingSugText, setEditingSugText] = useState('');
  const [confirmDeleteSug, setConfirmDeleteSug] = useState<MasterSuggestion | null>(null);
  const [sugDuplicateConflict, setSugDuplicateConflict] = useState<{
    sourceId: string;
    target: MasterSuggestion;
  } | null>(null);

  const brandList = useMemo(
    () =>
      suggestions
        .filter((s) => s.category === 'BRAND')
        .sort((a, b) => a.value.localeCompare(b.value, 'th')),
    [suggestions]
  );

  const duplicateCustomerGroups = useMemo(
    () => findDuplicateCustomerGroups(customers),
    [customers]
  );

  const filteredCustomers = useMemo(() => {
    const q = normalizeSuggestionValue(searchQuery);
    if (!q) return customers;
    return customers.filter((c) =>
      [c.name, c.companyName, c.taxId, c.phone, c.address, c.branchCode]
        .filter(Boolean)
        .some((f) => normalizeSuggestionValue(f).includes(q))
    );
  }, [customers, searchQuery]);

  const activeCategoriesForSubTab = (tab: DataSubTab): MasterSuggestionCategory[] => {
    if (tab === 'PRODUCT_NAME') return ['PRODUCT_NAME'];
    if (tab === 'BRAND_MODEL') return ['BRAND', 'MODEL'];
    if (tab === 'RAM_STORAGE') return ['RAM', 'STORAGE'];
    if (tab === 'COLOR') return ['COLOR'];
    if (tab === 'WARRANTY') return ['WARRANTY'];
    return [];
  };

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

  const handleTabSwitch = (next: DataSubTab) => {
    setSubTab(next);
    setSearchQuery('');
    setEditingSugId(null);
    setConfirmDeleteSug(null);
    setSugDuplicateConflict(null);
    if (next === 'PRODUCT_NAME') setNewSuggestionCategory('PRODUCT_NAME');
    if (next === 'BRAND_MODEL') setNewSuggestionCategory('BRAND');
    if (next === 'RAM_STORAGE') setNewSuggestionCategory('RAM');
    if (next === 'COLOR') setNewSuggestionCategory('COLOR');
    if (next === 'WARRANTY') setNewSuggestionCategory('WARRANTY');
  };

  const handleAddSuggestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const val = cleanSuggestionValue(newSuggestionText);
    if (!val) return;
    const res = await onSaveSuggestion({
      category: newSuggestionCategory,
      value: val,
      parentBrand: newSuggestionCategory === 'MODEL' ? newModelBrand : undefined,
    });
    if (res.ok) {
      setNewSuggestionText('');
    }
  };

  const renderSuggestionTable = (cat: MasterSuggestionCategory, title: string) => {
    const q = normalizeSuggestionValue(searchQuery);
    const items = suggestions
      .filter((s) => s.category === cat)
      .filter((s) => {
        if (cat === 'MODEL' && selectedBrandFilter) {
          if (normalizeSuggestionValue(s.parentBrand) !== normalizeSuggestionValue(selectedBrandFilter)) {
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

    return (
      <div key={cat} className="border border-slate-200 rounded-xl overflow-hidden bg-white">
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 flex-wrap">
          <div className="text-xs font-bold text-slate-800">
            {title} ({items.length})
          </div>
          {cat === 'MODEL' && (
            <select
              value={selectedBrandFilter}
              onChange={(e) => setSelectedBrandFilter(e.target.value)}
              className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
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
        {items.length === 0 ? (
          <div className="px-4 py-6 text-center text-xs text-slate-400">
            ยังไม่มีข้อมูลในหมวดนี้
          </div>
        ) : (
          <div className="divide-y divide-slate-100 max-h-72 overflow-y-auto">
            {items.map((item) => (
              <div
                key={item.id}
                className="px-4 py-2 flex items-center justify-between gap-2 text-xs hover:bg-slate-50"
              >
                {editingSugId === item.id ? (
                  <div className="flex items-center gap-2 flex-1">
                    <input
                      type="text"
                      autoFocus
                      value={editingSugText}
                      onChange={(e) => setEditingSugText(e.target.value)}
                      onKeyDown={async (e) => {
                        if (e.key === 'Enter') {
                          const res = await onRenameSuggestion(item.id, editingSugText, item.parentBrand);
                          if (!res.ok && res.duplicateWith) {
                            setSugDuplicateConflict({ sourceId: item.id, target: res.duplicateWith });
                          } else if (res.ok) {
                            setEditingSugId(null);
                          }
                        }
                        if (e.key === 'Escape') {
                          setEditingSugId(null);
                          setSugDuplicateConflict(null);
                        }
                      }}
                      className="flex-1 px-2 py-1 border border-blue-400 rounded outline-none"
                    />
                    <button
                      type="button"
                      onClick={async () => {
                        const res = await onRenameSuggestion(item.id, editingSugText, item.parentBrand);
                        if (!res.ok && res.duplicateWith) {
                          setSugDuplicateConflict({ sourceId: item.id, target: res.duplicateWith });
                        } else if (res.ok) {
                          setEditingSugId(null);
                        }
                      }}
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
                      {cat === 'MODEL' && item.parentBrand && (
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                          {item.parentBrand}
                        </span>
                      )}
                      {item.usageCount > 0 && (
                        <span className="text-[10px] text-slate-400">ใช้ {item.usageCount} ครั้ง</span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingSugId(item.id);
                          setEditingSugText(item.value);
                          setSugDuplicateConflict(null);
                        }}
                        className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3 h-3" /> แก้ไข
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteSug(item)}
                        className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 inline-flex items-center gap-1"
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
    );
  };

  return (
    <div className="space-y-4">
      <div>
        <h3 className="text-base font-bold text-slate-900">จัดการข้อมูลหลักและข้อมูลแนะนำ</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          เพิ่ม แก้ไข รวมข้อมูลซ้ำ หรือลบถาวรได้ทันที (การลบไม่กระทบเอกสารที่ออกไปแล้ว และรายการเริ่มต้นที่ลบจะไม่กลับมาอีกหลังเปิดโปรแกรมใหม่)
        </p>
      </div>

      {/* Sub-tabs */}
      <div className="flex flex-wrap gap-1.5 border-b border-slate-200 pb-2">
        {SUB_TABS.map((t) => {
          const Icon = t.icon;
          const active = subTab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => handleTabSwitch(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors ${
                active
                  ? 'bg-blue-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              {t.label}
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
            placeholder="ค้นหาข้อมูล..."
            className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs bg-white focus:border-blue-500 outline-none"
          />
        </div>
        {subTab === 'CUSTOMERS' && (
          <button
            type="button"
            onClick={handleOpenNewCustomer}
            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" /> เพิ่มลูกค้าใหม่
          </button>
        )}
      </div>

      {/* Customers Tab */}
      {subTab === 'CUSTOMERS' && (
        <div className="space-y-4">
          {duplicateCustomerGroups.length > 0 && (
            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 space-y-2">
              <div className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 text-amber-600" />
                พบกลุ่มลูกค้าที่อาจซ้ำกัน ({duplicateCustomerGroups.length} กลุ่ม) — ระบบไม่รวมอัตโนมัติ กรุณาเลือกหลักฐานหลักก่อนยืนยัน
              </div>
              {duplicateCustomerGroups.map((group, gi) => {
                const chosenPrimaryId = selectedPrimaryMap[gi] || group[0].id;
                const dupIds = group.filter((c) => c.id !== chosenPrimaryId).map((c) => c.id);
                return (
                  <div key={gi} className="p-2.5 bg-white rounded-lg border border-amber-200 space-y-2">
                    <div className="space-y-1">
                      {group.map((c) => (
                        <label key={c.id} className="flex items-center gap-2 text-xs text-slate-800 cursor-pointer">
                          <input
                            type="radio"
                            name={`dup-group-${gi}`}
                            checked={chosenPrimaryId === c.id}
                            onChange={() => setSelectedPrimaryMap((p) => ({ ...p, [gi]: c.id }))}
                          />
                          <span className="font-medium">{c.companyName || c.name}</span>
                          {c.taxId && <span className="text-slate-500 font-mono">({c.taxId})</span>}
                          <span className="text-slate-400">
                            {c.branchType === 'BRANCH' ? `สาขา ${c.branchCode || '00001'}` : 'สำนักงานใหญ่'}
                          </span>
                        </label>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => onMergeCustomers(chosenPrimaryId, dupIds)}
                      className="px-2.5 py-1 rounded bg-amber-600 hover:bg-amber-700 text-white text-xs font-medium inline-flex items-center gap-1"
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
                    มีลูกค้า &ldquo;{custDuplicates[0].companyName || custDuplicates[0].name}&rdquo; ตรงกันอยู่แล้ว ต้องการอัปเดตข้อมูลเดิมหรือไม่?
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
                  <label className="block font-medium text-slate-700 mb-1">ชื่อ-นามสกุล / ผู้ติดต่อ</label>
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
                  <label className="block font-medium text-slate-700 mb-1">เลขประจำตัวผู้เสียภาษี (13 หลัก)</label>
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
                        onChange={(e) => setCustBranchCode(e.target.value.replace(/[^0-9]/g, '').slice(0, 5))}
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
            <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 text-xs font-bold text-slate-800">
              รายชื่อลูกค้าทั้งหมด ({filteredCustomers.length})
            </div>
            {filteredCustomers.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-slate-400">
                ไม่พบรายชื่อลูกค้า
              </div>
            ) : (
              <div className="divide-y divide-slate-100 max-h-96 overflow-y-auto">
                {filteredCustomers.map((c) => (
                  <div key={c.id} className="px-4 py-2.5 flex items-start justify-between gap-3 hover:bg-slate-50">
                    <div className="min-w-0 flex-1">
                      <div className="text-xs font-bold text-slate-900">
                        {c.companyName || c.name}
                      </div>
                      <div className="text-[11px] text-slate-500 flex flex-wrap gap-x-3 gap-y-0.5 mt-0.5">
                        {c.taxId && <span className="font-mono">เลขภาษี: {c.taxId}</span>}
                        <span>
                          {c.branchType === 'BRANCH' ? `สาขา ${c.branchCode || '00001'}` : 'สำนักงานใหญ่'}
                        </span>
                        {c.phone && <span>โทร: {c.phone}</span>}
                      </div>
                      {c.address && <div className="text-[11px] text-slate-400 truncate mt-0.5">{c.address}</div>}
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenEditCustomer(c)}
                        className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs inline-flex items-center gap-1"
                      >
                        <Edit3 className="w-3 h-3" /> แก้ไข
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteCust(c)}
                        className="px-2 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs inline-flex items-center gap-1"
                      >
                        <Trash2 className="w-3 h-3" /> ลบ
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Suggestion Tabs */}
      {subTab !== 'CUSTOMERS' && (
        <div className="space-y-4">
          <form onSubmit={handleAddSuggestion} className="p-3 bg-slate-50 border border-slate-200 rounded-xl flex flex-wrap items-end gap-2">
            {(subTab === 'BRAND_MODEL' || subTab === 'RAM_STORAGE') && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">หมวดหมู่</label>
                <select
                  value={newSuggestionCategory}
                  onChange={(e) => setNewSuggestionCategory(e.target.value as MasterSuggestionCategory)}
                  className="px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white"
                >
                  {subTab === 'BRAND_MODEL' ? (
                    <>
                      <option value="BRAND">ยี่ห้อ (Brand)</option>
                      <option value="MODEL">รุ่น (Model)</option>
                    </>
                  ) : (
                    <>
                      <option value="RAM">RAM</option>
                      <option value="STORAGE">ความจุ (Storage)</option>
                    </>
                  )}
                </select>
              </div>
            )}
            {newSuggestionCategory === 'MODEL' && (
              <div>
                <label className="block text-[11px] font-medium text-slate-600 mb-1">ผูกกับยี่ห้อ</label>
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
            <div className="flex-1 min-w-[180px]">
              <label className="block text-[11px] font-medium text-slate-600 mb-1">เพิ่มรายการใหม่</label>
              <input
                type="text"
                value={newSuggestionText}
                onChange={(e) => setNewSuggestionText(e.target.value)}
                placeholder="พิมพ์ชื่อรายการที่ต้องการเพิ่ม..."
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded-lg text-xs bg-white outline-none focus:border-blue-500"
              />
            </div>
            <button
              type="submit"
              className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-medium inline-flex items-center gap-1"
            >
              <Plus className="w-3.5 h-3.5" /> เพิ่มรายการ
            </button>
          </form>

          {sugDuplicateConflict && (
            <div className="p-3 rounded-xl border border-amber-200 bg-amber-50 flex items-center justify-between gap-2 text-xs text-amber-900">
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

          <div className="space-y-4">
            {activeCategoriesForSubTab(subTab).map((cat) => {
              const labelMap: Record<MasterSuggestionCategory, string> = {
                PRODUCT_NAME: 'ชื่อสินค้า / บริการ',
                BRAND: 'ยี่ห้อ (Brand)',
                MODEL: 'รุ่น (Model)',
                RAM: 'RAM',
                STORAGE: 'ความจุ (Storage)',
                COLOR: 'สี (Color)',
                WARRANTY: 'การรับประกัน (Warranty)',
              };
              return renderSuggestionTable(cat, labelMap[cat]);
            })}
          </div>
        </div>
      )}

      {/* Confirm Delete Customer Modal */}
      {confirmDeleteCust && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 shadow-xl">
            <h4 className="text-sm font-bold text-slate-900">ยืนยันลบข้อมูลลูกค้าถาวร</h4>
            <p className="text-xs text-slate-600">
              ต้องการลบลูกค้า &ldquo;{confirmDeleteCust.companyName || confirmDeleteCust.name}&rdquo; ออกจากฐานข้อมูลถาวรใช่หรือไม่?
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

      {/* Confirm Delete Suggestion Modal */}
      {confirmDeleteSug && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-xl max-w-md w-full p-5 space-y-3 shadow-xl">
            <h4 className="text-sm font-bold text-slate-900">ยืนยันลบรายการแนะนำถาวร</h4>
            <p className="text-xs text-slate-600">
              ต้องการลบ &ldquo;{confirmDeleteSug.value}&rdquo; ออกจากฐานข้อมูลถาวรใช่หรือไม่?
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
};
