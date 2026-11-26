import React, { useState } from 'react';
import { CheckCircle2, ChevronLeft, ChevronRight, Store, ShieldCheck, X } from 'lucide-react';
import { ShopSettings } from '../types/minitax';

interface FirstTimeSetupWizardProps {
  initialSettings: ShopSettings;
  onComplete: (updated: Partial<ShopSettings>) => void;
  onClose?: () => void;
}

const STEPS = [
  { step: 1, title: 'ข้อมูลร้านค้า', desc: 'ชื่อร้าน ที่อยู่ และเลขผู้เสียภาษี 13 หลัก' },
  { step: 2, title: 'การจดทะเบียนภาษี', desc: 'ยืนยันสถานะจดทะเบียน VAT และราคาขายเริ่มต้น' },
  { step: 3, title: 'เลขที่เอกสาร', desc: 'รหัสนำหน้าเอกสารและการรันเลขที่รายปี พ.ศ.' },
  { step: 4, title: 'ตำแหน่งจัดเก็บข้อมูล', desc: 'โฟลเดอร์ฐานข้อมูล minitax.db และโฟลเดอร์สำรองข้อมูล' },
  { step: 5, title: 'การสำรองข้อมูล', desc: 'ตั้งค่าสำรองข้อมูลอัตโนมัติประจำวัน' },
  { step: 6, title: 'การพิมพ์', desc: 'ขนาดกระดาษ A4 และจำนวนชุดพิมพ์เริ่มต้น' },
  { step: 7, title: 'เริ่มใช้งาน', desc: 'ตรวจสอบความพร้อมและเข้าสู่ระบบ' },
];

export const FirstTimeSetupWizard: React.FC<FirstTimeSetupWizardProps> = ({
  initialSettings,
  onComplete,
  onClose,
}) => {
  const [currentStep, setCurrentStep] = useState(1);
  const [form, setForm] = useState<ShopSettings>({ ...initialSettings });
  const [vatConfirmed, setVatConfirmed] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleNext = () => {
    setErrorMsg(null);
    if (currentStep === 1) {
      if (!form.shopName.trim()) {
        setErrorMsg('กรุณาระบุชื่อร้านค้า');
        return;
      }
      if (!form.address.trim()) {
        setErrorMsg('กรุณาระบุที่อยู่ร้านค้าที่จดทะเบียน');
        return;
      }
    }
    if (currentStep === 2 && !vatConfirmed) {
      setErrorMsg('กรุณาติ๊กยืนยันสถานะการจดทะเบียนภาษีมูลค่าเพิ่มของกิจการ');
      return;
    }
    setCurrentStep((s) => Math.min(7, s + 1));
  };

  const handleFinish = () => {
    onComplete({
      ...form,
      firstTimeSetupCompleted: true,
    });
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="ตัวช่วยตั้งค่าเริ่มต้นใช้งานครั้งแรก (7 ขั้นตอน)"
    >
      <div className="w-full max-w-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl shadow-2xl overflow-hidden">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 bg-slate-900 text-white">
          <div className="flex items-center gap-3">
            <Store className="w-5 h-5 text-blue-400" />
            <div>
              <h2 className="text-base font-bold">
                ตัวช่วยตั้งค่าร้านค้าครั้งแรก — MiniTax Lite V1.0 (ขั้นตอนที่ {currentStep}/7)
              </h2>
              <p className="text-xs text-slate-300">
                {STEPS[currentStep - 1].title}: {STEPS[currentStep - 1].desc}
              </p>
            </div>
          </div>
          {onClose && (
            <button
              type="button"
              onClick={onClose}
              aria-label="ปิดหน้าต่างตัวช่วยตั้งค่า"
              className="p-1 text-slate-400 hover:text-white rounded"
            >
              <X className="w-5 h-5" />
            </button>
          )}
        </div>

        {/* Step Indicator Bar */}
        <div className="grid grid-cols-7 border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-xs">
          {STEPS.map((s) => (
            <button
              key={s.step}
              type="button"
              onClick={() => setCurrentStep(s.step)}
              className={`py-2.5 px-2 text-center font-medium border-b-2 transition-colors truncate ${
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
        <div className="p-6 space-y-4 min-h-[340px]">
          {errorMsg && (
            <div className="p-3 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-lg">
              {errorMsg}
            </div>
          )}

          {currentStep === 1 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ชื่อร้านค้า (Shop Name) *
                </label>
                <input
                  type="text"
                  value={form.shopName}
                  onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ชื่อนิติบุคคล / ชื่อจดทะเบียน (ถ้ามี)
                </label>
                <input
                  type="text"
                  value={form.legalName}
                  onChange={(e) => setForm({ ...form, legalName: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div className="md:col-span-2">
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  ที่อยู่สถานประกอบการ *
                </label>
                <input
                  type="text"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  เลขประจำตัวผู้เสียภาษีอากร (13 หลัก) *
                </label>
                <input
                  type="text"
                  maxLength={13}
                  value={form.taxId}
                  onChange={(e) => setForm({ ...form, taxId: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                    ประเภทสาขา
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
                    รหัสสาขา (5 หลัก)
                  </label>
                  <input
                    type="text"
                    maxLength={5}
                    value={form.branchCode}
                    onChange={(e) => setForm({ ...form, branchCode: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  เบอร์โทรศัพท์ (ไม่บังคับ)
                </label>
                <input
                  type="text"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1">
                  อีเมล (ไม่บังคับ)
                </label>
                <input
                  type="email"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                  className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {currentStep === 2 && (
            <div className="space-y-4 text-sm">
              <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg space-y-3">
                <label className="flex items-start gap-2.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.isVatRegistered}
                    onChange={(e) => setForm({ ...form, isVatRegistered: e.target.checked })}
                    className="mt-1"
                  />
                  <div>
                    <span className="font-semibold text-slate-900 dark:text-slate-100">
                      กิจการจดทะเบียนภาษีมูลค่าเพิ่ม (ภ.พ.20) แล้ว
                    </span>
                    <p className="text-xs text-slate-500">
                      หากยังไม่ได้จดทะเบียน VAT ระบบจะอนุญาตให้ออกเฉพาะ &ldquo;ใบเสร็จรับเงิน (REC)&rdquo; เท่านั้น
                      เพื่อป้องกันการออกใบกำกับภาษีโดยไม่มีสิทธิ์ตามกฎหมาย
                    </p>
                  </div>
                </label>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                  <div>
                    <label className="block text-xs font-medium mb-1">อัตรา VAT เริ่มต้น (%)</label>
                    <input
                      type="number"
                      value={form.defaultVatRate}
                      onChange={(e) =>
                        setForm({ ...form, defaultVatRate: Number(e.target.value) || 7 })
                      }
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">รูปแบบราคาขายหน้าร้าน</label>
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
                      <option value="INCLUSIVE">ราคาขายรวม VAT แล้ว (แนะนำสำหรับร้านมือถือ)</option>
                      <option value="EXCLUSIVE">ราคาขายแยก VAT</option>
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1">วันที่มีผลจดทะเบียน VAT</label>
                    <input
                      type="date"
                      value={form.vatEffectiveDate}
                      onChange={(e) => setForm({ ...form, vatEffectiveDate: e.target.value })}
                      className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-900"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 pt-2 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={form.canIssueAbbreviatedTaxInvoice}
                    disabled={!form.isVatRegistered}
                    onChange={(e) =>
                      setForm({ ...form, canIssueAbbreviatedTaxInvoice: e.target.checked })
                    }
                  />
                  <span className="text-xs text-slate-700 dark:text-slate-300">
                    กิจการเป็นร้านค้าปลีกที่มีสิทธิ์ออกใบกำกับภาษีอย่างย่อ (STAX) ตามมาตรา 86/6
                  </span>
                </label>
              </div>

              <label className="flex items-center gap-2 p-3 border border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/40 rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={vatConfirmed}
                  onChange={(e) => setVatConfirmed(e.target.checked)}
                />
                <span className="text-xs font-medium text-blue-900 dark:text-blue-200">
                  ข้าพเจ้ายืนยันว่าสถานะการจดทะเบียนภาษีมูลค่าเพิ่มข้างต้นถูกต้องตามความเป็นจริง *
                </span>
              </label>
            </div>
          )}

          {currentStep === 3 && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1">รูปแบบการรันเลขที่เอกสาร</label>
                  <select
                    value={form.numberingMode}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        numberingMode: e.target.value as ShopSettings['numberingMode'],
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="ANNUAL">รายปี พ.ศ. (เช่น TAX-2569-000001)</option>
                    <option value="MONTHLY">รายเดือน พ.ศ. (เช่น TAX-2569-11-000001)</option>
                    <option value="CONTINUOUS">ต่อเนื่องไม่แยกปี</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">จำนวนหลักตัวเลข (Digit Length)</label>
                  <input
                    type="number"
                    min={4}
                    max={8}
                    value={form.digitLength}
                    onChange={(e) =>
                      setForm({ ...form, digitLength: Math.max(4, Number(e.target.value) || 6) })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">
                    รหัสเครื่อง / ขอบเขตเลขที่ (กรณีใช้หลายเครื่อง)
                  </label>
                  <input
                    type="text"
                    placeholder="เว้นว่าง หรือระบุเช่น POS01"
                    value={form.numberingScope}
                    onChange={(e) => setForm({ ...form, numberingScope: e.target.value })}
                    className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <p className="text-xs text-slate-500">
                รหัสนำหน้ามาตรฐาน: TAX (ใบกำกับภาษีเต็มรูป), STAX (อย่างย่อ), REC (ใบเสร็จ), TR
                (ใบกำกับ/ใบเสร็จ), CN (ใบลดหนี้), DN (ใบเพิ่มหนี้)
              </p>
            </div>
          )}

          {currentStep === 4 && (
            <div className="space-y-4 text-sm">
              <div>
                <label className="block text-xs font-medium mb-1">
                  ตำแหน่งโฟลเดอร์ฐานข้อมูล (SQLite: minitax.db)
                </label>
                <input
                  type="text"
                  value={form.dataDirectory}
                  onChange={(e) => setForm({ ...form, dataDirectory: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block text-xs font-medium mb-1">
                  ตำแหน่งจัดเก็บไฟล์สำรองข้อมูล (Backup Archive ZIP)
                </label>
                <input
                  type="text"
                  value={form.backupDirectory}
                  onChange={(e) => setForm({ ...form, backupDirectory: e.target.value })}
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <p className="text-xs text-slate-500">
                คำแนะนำความปลอดภัย: ข้อมูลธุรกิจใน UserData แยกออกจากไฟล์โปรแกรม Application/MiniTax.exe
                อย่างเด็ดขาด และจะไม่ถูกลบเมื่ออัปเดตเวอร์ชัน
              </p>
            </div>
          )}

          {currentStep === 5 && (
            <div className="space-y-4 text-sm">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.autoBackupEnabled}
                  onChange={(e) => setForm({ ...form, autoBackupEnabled: e.target.checked })}
                />
                <span className="font-medium">เปิดใช้งานการสำรองข้อมูลอัตโนมัติ (แนะนำ: รายวัน เวลา 18:00 น.)</span>
              </label>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">ความถี่การสำรองอัตโนมัติ</label>
                  <select
                    value={form.autoBackupFrequency}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        autoBackupFrequency: e.target.value as ShopSettings['autoBackupFrequency'],
                      })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="DAILY">ทุกวัน (Daily)</option>
                    <option value="WEEKLY">ทุกสัปดาห์ (Weekly)</option>
                    <option value="MONTHLY">ทุกเดือน (Monthly)</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">เวลาสำรองข้อมูลประจำวัน</label>
                  <input
                    type="time"
                    value={form.autoBackupTime}
                    onChange={(e) => setForm({ ...form, autoBackupTime: e.target.value })}
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>
          )}

          {currentStep === 6 && (
            <div className="space-y-4 text-sm">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1">ขนาดกระดาษมาตรฐาน</label>
                  <input
                    type="text"
                    disabled
                    value="A4 (210 × 297 มม.)"
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-slate-100 dark:bg-slate-800"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1">จำนวนชุดพิมพ์เริ่มต้น</label>
                  <input
                    type="number"
                    min={1}
                    max={5}
                    value={form.defaultCopies}
                    onChange={(e) =>
                      setForm({ ...form, defaultCopies: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-full px-3 py-2 text-sm border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.showImeiOnDocument}
                  onChange={(e) => setForm({ ...form, showImeiOnDocument: e.target.checked })}
                />
                <span>แสดงหมายเลขเครื่อง (IMEI 1 / IMEI 2 / Serial Number) และการรับประกันบนใบกำกับภาษี</span>
              </label>
            </div>
          )}

          {currentStep === 7 && (
            <div className="p-5 bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-900 rounded-xl space-y-3">
              <div className="flex items-center gap-2 text-emerald-700 dark:text-emerald-400 font-bold">
                <ShieldCheck className="w-6 h-6" />
                <span>ระบบพร้อมใช้งานแล้ว — MiniTax Lite V1.0 — Mobile Shop Edition</span>
              </div>
              <ul className="text-xs text-slate-700 dark:text-slate-300 space-y-1.5 list-disc pl-5">
                <li>ร้านค้า: {form.shopName} (เลขผู้เสียภาษี: {form.taxId})</li>
                <li>
                  สถานะภาษีมูลค่าเพิ่ม:{' '}
                  {form.isVatRegistered
                    ? `จดทะเบียน VAT (${form.defaultVatRate}% • ${
                        form.defaultPricingMode === 'INCLUSIVE' ? 'ราคารวม VAT' : 'ราคาแยก VAT'
                      })`
                    : 'ไม่ได้จดทะเบียน VAT (ออกได้เฉพาะใบเสร็จรับเงิน REC)'}
                </li>
                <li>ฐานข้อมูล: {form.dataDirectory}/Data/minitax.db (SQLite Foreign Keys: ON)</li>
                <li>การสำรองข้อมูลอัตโนมัติ: {form.autoBackupEnabled ? `เปิด (${form.autoBackupTime} น.)` : 'ปิด'}</li>
              </ul>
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

          {currentStep < 7 ? (
            <button
              type="button"
              onClick={handleNext}
              className="inline-flex items-center gap-1 px-5 py-2 text-xs font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              ถัดไป (ขั้นตอนที่ {currentStep + 1})
              <ChevronRight className="w-4 h-4" />
            </button>
          ) : (
            <button
              type="button"
              onClick={handleFinish}
              className="inline-flex items-center gap-1.5 px-5 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
            >
              <CheckCircle2 className="w-4 h-4" />
              บันทึกและเริ่มใช้งานโปรแกรม
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
