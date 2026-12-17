import React, { useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Store,
  FolderOpen,
  AlertTriangle,
  X,
} from 'lucide-react';
import { ShopSettings } from '../types/minitax';
import {
  isValidPhoneFormat,
  isValidThaiTaxIdFormat,
  normalizeTaxIdDigits,
  sanitizePhoneInput,
  sanitizeTaxIdInput,
} from '../utils/finance';

interface FirstTimeSetupWizardProps {
  initialSettings: ShopSettings;
  onComplete: (updated: Partial<ShopSettings>) => void;
  onClose?: () => void;
}

const STEPS = [
  { step: 1, title: 'ข้อมูลร้านค้า' },
  { step: 2, title: 'ภาษีและเอกสาร' },
  { step: 3, title: 'สำรองข้อมูล' },
];

export const FirstTimeSetupWizard: React.FC<FirstTimeSetupWizardProps> = ({
  initialSettings,
  onComplete,
  onClose,
}) => {
  const [currentStep, setCurrentStep] = useState(1);
  const [form, setForm] = useState<ShopSettings>({ ...initialSettings });
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleChooseBackupFolder = async () => {
    const win = window as unknown as {
      minitaxElectronAPI?: {
        selectFolder?: () => Promise<string | null>;
        selectDirectory?: () => Promise<string | null>;
      };
    };
    const picker =
      win.minitaxElectronAPI?.selectFolder || win.minitaxElectronAPI?.selectDirectory;
    if (picker) {
      const selected = await picker();
      if (selected) {
        setForm((prev) => ({ ...prev, backupDirectory: selected }));
      }
    }
  };

  const handleNext = () => {
    setErrorMsg(null);
    if (currentStep === 1) {
      if (!form.shopName.trim()) {
        setErrorMsg('กรุณากรอกชื่อร้านค้า');
        return;
      }
      if (!form.address.trim()) {
        setErrorMsg('กรุณากรอกที่อยู่ร้านค้า');
        return;
      }
      if (!isValidThaiTaxIdFormat(form.taxId)) {
        setErrorMsg('กรุณากรอกเลขประจำตัวผู้เสียภาษีให้ครบ 13 หลัก');
        return;
      }
      if (form.phone && !isValidPhoneFormat(form.phone)) {
        setErrorMsg('เบอร์โทรศัพท์อนุญาตเฉพาะตัวเลข 0–9 และเครื่องหมายขีดกลาง (-) เท่านั้น');
        return;
      }
    }
    setCurrentStep((s) => Math.min(3, s + 1));
  };

  const handleFinish = () => {
    onComplete({
      ...form,
      taxId: normalizeTaxIdDigits(form.taxId),
      phone: sanitizePhoneInput(form.phone),
      firstTimeSetupCompleted: true,
    });
  };

  const isSameDriveBackup =
    !form.backupDirectory.trim() ||
    form.backupDirectory.startsWith('MiniTax/') ||
    form.backupDestinationType === 'LOCAL_DISK';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="ตั้งค่าเริ่มต้นใช้งาน 3 ขั้นตอน"
    >
      <div className="w-full max-w-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-blue-600 text-white flex items-center justify-center">
              <Store className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                ตั้งค่าร้านค้าเริ่มต้นใช้งาน ({currentStep}/3)
              </h2>
              <p className="text-xs text-slate-500">
                ขั้นตอนที่ {currentStep}: {STEPS[currentStep - 1].title}
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างตั้งค่าเริ่มต้น"
              className="p-1.5 text-slate-400 hover:text-slate-700 dark:hover:text-white rounded-lg"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* 3-Step Indicator Bar */}
        <div className="grid grid-cols-3 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs">
          {STEPS.map((s) => (
            <button
              key={s.step}
              type="button"
              onClick={() => setCurrentStep(s.step)}
              className={`py-3 px-3 text-center font-semibold border-b-2 transition-colors ${
                currentStep === s.step
                  ? 'border-blue-600 text-blue-600 dark:text-blue-400 bg-white dark:bg-slate-900'
                  : currentStep > s.step
                  ? 'border-emerald-500 text-emerald-700 dark:text-emerald-400'
                  : 'border-transparent text-slate-500'
              }`}
            >
              {s.step}. {s.title}
            </button>
          ))}
        </div>

        {/* Step Content */}
        <div className="p-6 space-y-4 min-h-[300px]">
          {errorMsg && (
            <div
              role="alert"
              className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-lg"
            >
              {errorMsg}
            </div>
          )}

          {/* STEP 1 — ข้อมูลร้านค้า */}
          {currentStep === 1 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ชื่อร้านค้า *
                </label>
                <input
                  type="text"
                  placeholder="เช่น สยามโมบาย"
                  value={form.shopName}
                  onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ชื่อบริษัท / ชื่อจดทะเบียน (ถ้ามี)
                </label>
                <input
                  type="text"
                  placeholder="เช่น บริษัท สยามโมบาย จำกัด"
                  value={form.legalName}
                  onChange={(e) => setForm({ ...form, legalName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ที่อยู่ร้านค้า *
                </label>
                <input
                  type="text"
                  placeholder="เลขที่ ถนน แขวง/ตำบล เขต/อำเภอ จังหวัด รหัสไปรษณีย์"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  เลขประจำตัวผู้เสียภาษี 13 หลัก *
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={17}
                  placeholder="ตัวเลข 13 หลัก"
                  value={form.taxId}
                  onChange={(e) => setForm({ ...form, taxId: sanitizeTaxIdInput(e.target.value) })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    สาขา
                  </label>
                  <select
                    value={form.branchType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        branchType: e.target.value as 'HEAD_OFFICE' | 'BRANCH',
                        branchCode: e.target.value === 'HEAD_OFFICE' ? '00000' : form.branchCode,
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="HEAD_OFFICE">สำนักงานใหญ่</option>
                    <option value="BRANCH">สาขา</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    รหัสสาขา
                  </label>
                  <input
                    type="text"
                    maxLength={5}
                    disabled={form.branchType === 'HEAD_OFFICE'}
                    value={form.branchCode}
                    onChange={(e) => setForm({ ...form, branchCode: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950 disabled:bg-slate-100 dark:disabled:bg-slate-800"
                  />
                </div>
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  เบอร์โทรศัพท์ร้านค้า
                </label>
                <input
                  type="tel"
                  inputMode="tel"
                  placeholder="เช่น 02-123-4567 หรือ 081-234-5678"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: sanitizePhoneInput(e.target.value) })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {/* STEP 2 — ภาษีและเอกสาร */}
          {currentStep === 2 && (
            <div className="space-y-4 text-sm">
              <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isVatRegistered}
                    onChange={(e) => setForm({ ...form, isVatRegistered: e.target.checked })}
                    className="mt-1"
                  />
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      ร้านค้าจดทะเบียนภาษีมูลค่าเพิ่ม (VAT) แล้ว
                    </span>
                    <p className="text-xs text-slate-500 mt-0.5">
                      หากยังไม่ได้จดทะเบียน VAT ระบบจะเปิดให้ออกเฉพาะ &ldquo;ใบเสร็จรับเงิน&rdquo; เท่านั้น
                    </p>
                  </div>
                </label>

                {form.isVatRegistered && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-slate-200 dark:border-slate-800">
                    <div>
                      <label className="block text-xs font-medium mb-1">อัตราภาษีมูลค่าเพิ่ม (%)</label>
                      <input
                        type="number"
                        value={form.defaultVatRate}
                        onChange={(e) =>
                          setForm({ ...form, defaultVatRate: Number(e.target.value) || 7 })
                        }
                        className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-medium mb-1">ราคาสินค้าเริ่มต้น</label>
                      <select
                        value={form.defaultPricingMode}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            defaultPricingMode: e.target.value as 'INCLUSIVE' | 'EXCLUSIVE',
                          })
                        }
                        className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                      >
                        <option value="INCLUSIVE">ราคารวม VAT แล้ว (แนะนำสำหรับร้านมือถือ)</option>
                        <option value="EXCLUSIVE">ราคาแยก VAT</option>
                      </select>
                    </div>
                  </div>
                )}

                {form.isVatRegistered && (
                  <label className="flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={form.canIssueAbbreviatedTaxInvoice}
                      onChange={(e) =>
                        setForm({ ...form, canIssueAbbreviatedTaxInvoice: e.target.checked })
                      }
                    />
                    <span className="text-xs text-slate-700 dark:text-slate-300">
                      อนุญาตให้ออกใบกำกับภาษีอย่างย่อสำหรับลูกค้าขายปลีกหน้าร้าน
                    </span>
                  </label>
                )}
              </div>

              <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-2">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  รูปแบบเลขที่เอกสารเริ่มต้น
                </label>
                <select
                  value={form.numberingMode}
                  onChange={(e) =>
                    setForm({
                      ...form,
                      numberingMode: e.target.value as ShopSettings['numberingMode'],
                    })
                  }
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                >
                  <option value="ANNUAL">รันเลขรายปี พ.ศ. (เช่น TR-2569-000001) — แนะนำ</option>
                  <option value="MONTHLY">รันเลขรายเดือน พ.ศ. (เช่น TR-2569-11-000001)</option>
                </select>
                <p className="text-xs text-slate-500">
                  ระบบจะรันเลขที่เอกสารให้อัตโนมัติทุกครั้งที่กดออกบิล โดยไม่ต้องตั้งค่าเลขรันเอง
                </p>
              </div>
            </div>
          )}

          {/* STEP 3 — สำรองข้อมูล */}
          {currentStep === 3 && (
            <div className="space-y-4 text-sm">
              <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
                <label className="flex items-center gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.autoBackupEnabled}
                    onChange={(e) => setForm({ ...form, autoBackupEnabled: e.target.checked })}
                  />
                  <span className="font-semibold text-slate-900 dark:text-slate-100">
                    เปิดสำรองข้อมูลอัตโนมัติทุกวัน (แนะนำ)
                  </span>
                </label>

                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    โฟลเดอร์เก็บไฟล์สำรองข้อมูล
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={form.backupDirectory}
                      onChange={(e) => setForm({ ...form, backupDirectory: e.target.value })}
                      placeholder="เช่น D:\MiniTax_Backup หรือ แฟลชไดรฟ์ E:\MiniTax_Backup"
                      className="flex-1 px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                    />
                    <button
                      type="button"
                      onClick={handleChooseBackupFolder}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 hover:bg-slate-100 rounded-lg whitespace-nowrap"
                    >
                      <FolderOpen className="w-4 h-4 text-blue-600" />
                      เลือกโฟลเดอร์
                    </button>
                  </div>
                </div>
              </div>

              <div className="p-3.5 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-xl text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2.5">
                <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    คำแนะนำ: ควรเลือกโฟลเดอร์สำรองข้อมูลไว้คนละไดรฟ์กับตัวโปรแกรม (เช่น ไดรฟ์ D:, แฟลชไดรฟ์ USB หรือ External HDD)
                  </p>
                  {isSameDriveBackup && (
                    <p>
                      คุณสามารถเริ่มใช้งานโปรแกรมได้ทันที และค่อยเปลี่ยนโฟลเดอร์สำรองข้อมูลภายหลังในเมนู &ldquo;ตั้งค่า &rarr; สำรองและกู้คืนข้อมูล&rdquo;
                    </p>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Footer Buttons */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-50 dark:bg-slate-950 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            disabled={currentStep === 1}
            onClick={() => setCurrentStep((s) => Math.max(1, s - 1))}
            className="inline-flex items-center gap-1 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-300 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg disabled:opacity-40"
          >
            <ChevronLeft className="w-4 h-4" />
            ย้อนกลับ
          </button>

          {currentStep < 3 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              ถัดไป
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4" />
              บันทึกและเข้าสู่หน้าหลัก
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
