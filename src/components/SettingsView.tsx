import React, { useState } from 'react';
import JSZip from 'jszip';
import {
  Store,
  Percent,
  Hash,
  FileText,
  Printer,
  Database,
  HardDriveDownload,
  RefreshCw,
  Sun,
  Info,
  ShieldCheck,
  AlertTriangle,
  Lock,
  Unlock,
  Upload,
  Download,
  CheckCircle2,
} from 'lucide-react';
import {
  BackupHistoryItem,
  DatabaseProfileInfo,
  SequenceRecord,
  ShopSettings,
  UpdateHistoryItem,
  UpdateManifest,
} from '../types/minitax';
import {
  computeDeterministicChecksum,
  formatBuddhistDate,
  TRUSTED_RELEASE_PUBLIC_KEY_ID,
  verifyOfflineUpdatePackage,
} from '../utils/finance';
import {
  downloadSampleOfflineUpdateZip,
  downloadSystemBackupZip,
} from '../utils/exportEngine';

export type SettingsTabId =
  | 'SHOP_INFO'
  | 'VAT_CONFIG'
  | 'NUMBERING'
  | 'DOC_TEMPLATE'
  | 'PRINTING'
  | 'DATABASE'
  | 'BACKUP_RESTORE'
  | 'OFFLINE_UPDATE'
  | 'DISPLAY'
  | 'ABOUT';

const SETTINGS_TABS: Array<{ id: SettingsTabId; label: string }> = [
  { id: 'SHOP_INFO', label: '1. ข้อมูลร้านค้า' },
  { id: 'VAT_CONFIG', label: '2. ภาษีมูลค่าเพิ่ม' },
  { id: 'NUMBERING', label: '3. เลขที่เอกสาร' },
  { id: 'DOC_TEMPLATE', label: '4. รูปแบบเอกสาร' },
  { id: 'PRINTING', label: '5. การพิมพ์' },
  { id: 'DATABASE', label: '6. ฐานข้อมูล' },
  { id: 'BACKUP_RESTORE', label: '7. สำรองและกู้คืนข้อมูล' },
  { id: 'OFFLINE_UPDATE', label: '8. อัปเดตโปรแกรม' },
  { id: 'DISPLAY', label: '9. การแสดงผล' },
  { id: 'ABOUT', label: '10. เกี่ยวกับโปรแกรม & คู่มือ' },
];

interface SettingsViewProps {
  settings: ShopSettings;
  profiles: DatabaseProfileInfo[];
  activeProfile: DatabaseProfileInfo;
  sequences: SequenceRecord[];
  backupHistory: BackupHistoryItem[];
  updateHistory: UpdateHistoryItem[];
  onSaveSettings: (partial: Partial<ShopSettings>) => void;
  onSwitchProfile: (profileId: string) => void;
  onCreateProfile: (name: string, shopName: string) => void;
  onRunIntegrityCheck: () => { ok: boolean; messageTh: string; checkedAt: string };
  onReconcileSequences: () => void;
  onCreateBackup: (
    triggerType: BackupHistoryItem['triggerType'],
    protect?: boolean
  ) => BackupHistoryItem;
  onToggleBackupProtection: (backupId: string) => void;
  onExportFullJsonState: () => string;
  onImportFullJsonState: (
    jsonContent: string,
    targetMode: 'CURRENT' | 'NEW_PROFILE',
    newProfileName?: string
  ) => void;
  onRecordUpdateAttempt: (item: Omit<UpdateHistoryItem, 'id' | 'executedAt'>) => void;
  onOpenSetupWizard: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  profiles,
  activeProfile,
  sequences,
  backupHistory,
  updateHistory,
  onSaveSettings,
  onSwitchProfile,
  onCreateProfile,
  onRunIntegrityCheck,
  onReconcileSequences,
  onCreateBackup,
  onToggleBackupProtection,
  onExportFullJsonState,
  onImportFullJsonState,
  onRecordUpdateAttempt,
  onOpenSetupWizard,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('SHOP_INFO');
  const [form, setForm] = useState<ShopSettings>({ ...settings });
  const [feedbackMsg, setFeedbackMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Database profile creation state
  const [newProfileName, setNewProfileName] = useState('');
  const [newProfileShopName, setNewProfileShopName] = useState('');
  const [integrityResult, setIntegrityResult] = useState<string | null>(null);

  // Restore state
  const [restoreTargetMode, setRestoreTargetMode] = useState<'CURRENT' | 'NEW_PROFILE'>('CURRENT');
  const [restoreNewProfileName, setRestoreNewProfileName] = useState('');

  // Offline Update verification state
  const [inspectedUpdatePkg, setInspectedUpdatePkg] = useState<{
    fileName: string;
    manifest: UpdateManifest;
    signature: string;
    valid: boolean;
    errors: string[];
  } | null>(null);

  const handleSaveForm = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    onSaveSettings(form);
    setFeedbackMsg('บันทึกการตั้งค่าระบบเรียบร้อยแล้ว');
  };

  const handleManualBackupAndDownload = async () => {
    setErrorMsg(null);
    const created = onCreateBackup('MANUAL', false);
    const fullState = onExportFullJsonState();
    await downloadSystemBackupZip({
      fileName: created.fileName,
      manifest: created.manifest,
      fullJsonState: fullState,
      settings,
    });
    setFeedbackMsg(`สร้างและดาวน์โหลดไฟล์สำรองข้อมูล ${created.fileName} เรียบร้อยแล้ว`);
  };

  const handleRestoreFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setFeedbackMsg(null);

    try {
      if (file.name.endsWith('.zip')) {
        const zip = await JSZip.loadAsync(file);
        const snapshotFile = zip.file('Data/minitax.db.snapshot.json');
        if (!snapshotFile) {
          throw new Error(
            'ไฟล์สำรองข้อมูลไม่สมบูรณ์: ไม่พบไฟล์ Data/minitax.db.snapshot.json ในแพ็กเกจ ZIP'
          );
        }
        const jsonContent = await snapshotFile.async('string');
        onImportFullJsonState(jsonContent, restoreTargetMode, restoreNewProfileName);
        setFeedbackMsg(`กู้คืนข้อมูลจากไฟล์ ZIP (${file.name}) สำเร็จแล้ว`);
      } else {
        const text = await file.text();
        onImportFullJsonState(text, restoreTargetMode, restoreNewProfileName);
        setFeedbackMsg(`กู้คืนข้อมูลจากไฟล์ ${file.name} สำเร็จแล้ว`);
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'การกู้คืนข้อมูลไม่สำเร็จ');
    } finally {
      e.target.value = '';
    }
  };

  const handleUpdatePackageUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMsg(null);
    setFeedbackMsg(null);

    try {
      const zip = await JSZip.loadAsync(file);
      const manifestEntry = zip.file('update-manifest.json');
      const sigEntry = zip.file('manifest.sig');

      if (!manifestEntry) {
        throw new Error('ไม่พบไฟล์ update-manifest.json ในแพ็กเกจอัปเดต');
      }

      const manifestText = await manifestEntry.async('string');
      const manifest: UpdateManifest = JSON.parse(manifestText);
      const signature = sigEntry ? await sigEntry.async('string') : '';

      const actualFileChecksums: Record<string, string> = {};
      for (const relPath of manifest.authorizedFilePaths) {
        const f = zip.file(relPath);
        if (f) {
          const content = await f.async('string');
          actualFileChecksums[relPath] = computeDeterministicChecksum(content);
        }
      }

      const check = verifyOfflineUpdatePackage({
        currentAppVersion: activeProfile.applicationVersion,
        currentSchemaVersion: activeProfile.schemaVersion,
        manifest,
        signature,
        actualFileChecksums,
      });

      setInspectedUpdatePkg({
        fileName: file.name,
        manifest,
        signature,
        valid: check.valid,
        errors: check.errors,
      });

      if (!check.valid) {
        onRecordUpdateAttempt({
          fromVersion: activeProfile.applicationVersion,
          toVersion: manifest.targetApplicationVersion,
          packageName: file.name,
          status: 'FAILED_VALIDATION',
          messageTh: check.errors.join(' | '),
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'ไม่สามารถตรวจสอบแพ็กเกจอัปเดตได้');
    } finally {
      e.target.value = '';
    }
  };

  const handleExecuteSimulatedOfflineUpdate = () => {
    if (!inspectedUpdatePkg || !inspectedUpdatePkg.valid) return;
    // Step 13: Mandatory pre-update backup
    const preBackup = onCreateBackup('PRE_UPDATE', true);
    onRecordUpdateAttempt({
      fromVersion: activeProfile.applicationVersion,
      toVersion: inspectedUpdatePkg.manifest.targetApplicationVersion,
      packageName: inspectedUpdatePkg.fileName,
      status: 'COMMITTED',
      preUpdateBackupId: preBackup.id,
      messageTh: `สำรองข้อมูลก่อนอัปเดต (${preBackup.fileName}) และตรวจสอบลายเซ็นดิจิทัลผ่านเรียบร้อย (ในโหมดตัวอย่างเว็บเบราว์เซอร์ ระบบจำลองการเรียก MiniTaxUpdater.exe โดยไม่เขียนทับไฟล์จริง)`,
    });
    setFeedbackMsg(
      `ตรวจสอบแพ็กเกจ ${inspectedUpdatePkg.fileName} และสำรองข้อมูลอัตโนมัติก่อนอัปเดตสำเร็จ`
    );
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">
            ตั้งค่าโปรแกรม ฐานข้อมูล สำรองข้อมูล และอัปเดตระบบ (Settings)
          </h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            จัดการข้อมูลร้านค้า ภาษีมูลค่าเพิ่ม ลำดับเลขที่เอกสาร โปรไฟล์ฐานข้อมูล SQLite สำรอง/กู้คืนข้อมูล และอัปเดตแบบ Offline
          </p>
        </div>

        <button
          type="button"
          onClick={onOpenSetupWizard}
          className="px-3.5 py-2 text-xs font-medium text-blue-700 dark:text-blue-300 bg-blue-50 dark:bg-blue-950/60 border border-blue-200 dark:border-blue-800 rounded-lg"
        >
          เปิดตัวช่วยตั้งค่า 7 ขั้นตอน (Setup Wizard)
        </button>
      </div>

      {feedbackMsg && (
        <div
          role="status"
          className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 text-xs rounded-xl flex items-center gap-2"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{feedbackMsg}</span>
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="p-3.5 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-red-700 dark:text-red-300 text-xs rounded-xl flex items-center gap-2"
        >
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* 10 Tabs Bar */}
      <div className="flex flex-wrap items-center gap-1.5 p-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl">
        {SETTINGS_TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => {
              setActiveTab(t.id);
              setFeedbackMsg(null);
              setErrorMsg(null);
            }}
            className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap ${
              activeTab === t.id
                ? 'bg-blue-600 text-white'
                : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1–5 & 9: Settings Form Tabs */}
      {['SHOP_INFO', 'VAT_CONFIG', 'NUMBERING', 'DOC_TEMPLATE', 'PRINTING', 'DISPLAY'].includes(
        activeTab
      ) && (
        <form
          onSubmit={handleSaveForm}
          className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5 text-xs"
        >
          {activeTab === 'SHOP_INFO' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Store className="w-4 h-4 text-blue-600" />
                <span>ข้อมูลร้านค้าและสถานประกอบการ</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div>
                  <label className="block font-medium mb-1">ชื่อร้านค้า *</label>
                  <input
                    type="text"
                    value={form.shopName}
                    onChange={(e) => setForm({ ...form, shopName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">ชื่อนิติบุคคล / ชื่อจดทะเบียน</label>
                  <input
                    type="text"
                    value={form.legalName}
                    onChange={(e) => setForm({ ...form, legalName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="block font-medium mb-1">ที่อยู่จดทะเบียน *</label>
                  <input
                    type="text"
                    value={form.address}
                    onChange={(e) => setForm({ ...form, address: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">เลขประจำตัวผู้เสียภาษีอากร (13 หลัก) *</label>
                  <input
                    type="text"
                    maxLength={13}
                    value={form.taxId}
                    onChange={(e) => setForm({ ...form, taxId: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="block font-medium mb-1">สำนักงานใหญ่ / สาขา</label>
                    <select
                      value={form.branchType}
                      onChange={(e) =>
                        setForm({
                          ...form,
                          branchType: e.target.value as 'HEAD_OFFICE' | 'BRANCH',
                        })
                      }
                      className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                    >
                      <option value="HEAD_OFFICE">สำนักงานใหญ่</option>
                      <option value="BRANCH">สาขา</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-medium mb-1">รหัสสาขา</label>
                    <input
                      type="text"
                      maxLength={5}
                      value={form.branchCode}
                      onChange={(e) => setForm({ ...form, branchCode: e.target.value })}
                      className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                    />
                  </div>
                </div>
                <div>
                  <label className="block font-medium mb-1">เบอร์โทรศัพท์</label>
                  <input
                    type="text"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">อีเมล</label>
                  <input
                    type="email"
                    value={form.email}
                    onChange={(e) => setForm({ ...form, email: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'VAT_CONFIG' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Percent className="w-4 h-4 text-blue-600" />
                <span>การตั้งค่าภาษีมูลค่าเพิ่ม (VAT Engine)</span>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.isVatRegistered}
                  onChange={(e) => setForm({ ...form, isVatRegistered: e.target.checked })}
                />
                <span className="font-semibold">
                  กิจการจดทะเบียนภาษีมูลค่าเพิ่ม (หากปิด ระบบจะอนุญาตให้ออกเฉพาะใบเสร็จรับเงิน REC)
                </span>
              </label>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium mb-1">อัตรา VAT (%)</label>
                  <input
                    type="number"
                    value={form.defaultVatRate}
                    onChange={(e) =>
                      setForm({ ...form, defaultVatRate: Number(e.target.value) || 7 })
                    }
                    className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">โหมดการตั้งราคาขาย</label>
                  <select
                    value={form.defaultPricingMode}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        defaultPricingMode: e.target.value as 'INCLUSIVE' | 'EXCLUSIVE',
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="INCLUSIVE">ราคาขายรวม VAT แล้ว</option>
                    <option value="EXCLUSIVE">ราคาขายแยก VAT</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">วันที่มีผล</label>
                  <input
                    type="date"
                    value={form.vatEffectiveDate}
                    onChange={(e) => setForm({ ...form, vatEffectiveDate: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.canIssueAbbreviatedTaxInvoice}
                  onChange={(e) =>
                    setForm({ ...form, canIssueAbbreviatedTaxInvoice: e.target.checked })
                  }
                />
                <span>เปิดสิทธิ์การออกใบกำกับภาษีอย่างย่อ (STAX) ตามมาตรา 86/6</span>
              </label>
            </div>
          )}

          {activeTab === 'NUMBERING' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Hash className="w-4 h-4 text-blue-600" />
                <span>การตั้งค่าเลขที่เอกสารอัตโนมัติ (Atomic Numbering)</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium mb-1">รูปแบบการรันเลขที่</label>
                  <select
                    value={form.numberingMode}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        numberingMode: e.target.value as ShopSettings['numberingMode'],
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="ANNUAL">รายปี พ.ศ. (เช่น TAX-2569-000001)</option>
                    <option value="MONTHLY">รายเดือน พ.ศ. (เช่น TAX-2569-11-000001)</option>
                    <option value="CONTINUOUS">ต่อเนื่องไม่แยกปี</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">จำนวนหลักตัวเลข</label>
                  <input
                    type="number"
                    min={4}
                    max={8}
                    value={form.digitLength}
                    onChange={(e) =>
                      setForm({ ...form, digitLength: Math.max(4, Number(e.target.value) || 6) })
                    }
                    className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">
                    รหัสขอบเขตเครื่อง (กรณีใช้หลายเครื่องแยกกัน)
                  </label>
                  <input
                    type="text"
                    placeholder="เช่น POS01"
                    value={form.numberingScope}
                    onChange={(e) => setForm({ ...form, numberingScope: e.target.value })}
                    className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>

              <div className="pt-2">
                <h4 className="font-semibold mb-2">ลำดับเลขที่เอกสารปัจจุบันในฐานข้อมูล:</h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                  {sequences.map((seq) => (
                    <div
                      key={seq.id}
                      className="p-2.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg"
                    >
                      <span className="font-bold text-blue-600">{seq.documentType}</span>
                      <p className="font-mono text-[11px] text-slate-500">
                        งวด {seq.periodKey}: ล่าสุด #{seq.currentSequence}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {activeTab === 'DOC_TEMPLATE' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold">
                <FileText className="w-4 h-4 text-blue-600" />
                <span>รูปแบบเอกสารและข้อความท้ายบิล</span>
              </div>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.showImeiOnDocument}
                  onChange={(e) => setForm({ ...form, showImeiOnDocument: e.target.checked })}
                />
                <span>แสดงหมายเลขเครื่อง (IMEI 1 / IMEI 2 / Serial Number) บนเอกสาร</span>
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.showSignatureBlocks}
                  onChange={(e) => setForm({ ...form, showSignatureBlocks: e.target.checked })}
                />
                <span>แสดงช่องลงลายมือชื่อผู้รับสินค้า ผู้รับเงิน และผู้มีอำนาจลงนาม</span>
              </label>
              <div>
                <label className="block font-medium mb-1">ข้อความหมายเหตุท้ายเอกสารมาตรฐาน</label>
                <input
                  type="text"
                  value={form.templateFooterNote}
                  onChange={(e) => setForm({ ...form, templateFooterNote: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
            </div>
          )}

          {activeTab === 'PRINTING' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Printer className="w-4 h-4 text-blue-600" />
                <span>การตั้งค่าเครื่องพิมพ์และกระดาษ A4</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <div>
                  <label className="block font-medium mb-1">เครื่องพิมพ์เริ่มต้น</label>
                  <input
                    type="text"
                    value={form.printerName}
                    onChange={(e) => setForm({ ...form, printerName: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
                <div>
                  <label className="block font-medium mb-1">การวางแนวกระดาษ A4</label>
                  <select
                    value={form.orientation}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        orientation: e.target.value as 'PORTRAIT' | 'LANDSCAPE',
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  >
                    <option value="PORTRAIT">แนวตั้ง (Portrait)</option>
                    <option value="LANDSCAPE">แนวนอน (Landscape)</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium mb-1">จำนวนชุดพิมพ์เริ่มต้น</label>
                  <input
                    type="number"
                    min={1}
                    max={10}
                    value={form.defaultCopies}
                    onChange={(e) =>
                      setForm({ ...form, defaultCopies: Math.max(1, Number(e.target.value) || 1) })
                    }
                    className="w-full px-3 py-2 font-mono border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              </div>
            </div>
          )}

          {activeTab === 'DISPLAY' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 text-sm font-bold">
                <Sun className="w-4 h-4 text-blue-600" />
                <span>โหมดการแสดงผล (Light Mode / Dark Mode)</span>
              </div>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setForm({ ...form, theme: 'light' });
                    onSaveSettings({ theme: 'light' });
                  }}
                  className={`px-4 py-2.5 rounded-lg border font-medium ${
                    settings.theme === 'light'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  โหมดสว่าง (Light Mode)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setForm({ ...form, theme: 'dark' });
                    onSaveSettings({ theme: 'dark' });
                  }}
                  className={`px-4 py-2.5 rounded-lg border font-medium ${
                    settings.theme === 'dark'
                      ? 'border-blue-600 bg-blue-600 text-white'
                      : 'border-slate-300 dark:border-slate-700'
                  }`}
                >
                  โหมดมืด (Dark Mode)
                </button>
              </div>
            </div>
          )}

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 flex justify-end">
            <button
              type="submit"
              className="px-5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
            >
              บันทึกการตั้งค่า
            </button>
          </div>
        </form>
      )}

      {/* Tab 6: DATABASE MANAGEMENT (Section 33) */}
      {activeTab === 'DATABASE' && (
        <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-6 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm font-bold">
              <Database className="w-5 h-5 text-blue-600" />
              <span>จัดการฐานข้อมูล SQLite (minitax.db) และโปรไฟล์ธุรกิจ</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const res = onRunIntegrityCheck();
                  setIntegrityResult(res.messageTh);
                }}
                className="px-3.5 py-2 font-medium text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                ตรวจสอบความสมบูรณ์ (Integrity Check)
              </button>
              <button
                type="button"
                onClick={() => {
                  onReconcileSequences();
                  setFeedbackMsg('ซิงค์ลำดับเลขที่เอกสารกับข้อมูลเอกสารในฐานข้อมูลเรียบร้อยแล้ว');
                }}
                className="px-3.5 py-2 font-medium border border-slate-300 dark:border-slate-700 rounded-lg hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                ตรวจสอบ/ซิงค์ลำดับเลขที่เอกสาร
              </button>
            </div>
          </div>

          {integrityResult && (
            <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 text-emerald-800 dark:text-emerald-200 rounded-lg font-medium">
              {integrityResult}
            </div>
          )}

          {/* Active Database Details Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-slate-500">โปรไฟล์ที่ใช้งานอยู่ / ชื่อไฟล์</span>
              <p className="font-bold text-sm mt-1">
                {activeProfile.name} ({activeProfile.dbFilename})
              </p>
              <p className="font-mono text-[11px] text-slate-500 truncate">
                {activeProfile.dbPath}
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-slate-500">ขนาดฐานข้อมูล / Schema Version</span>
              <p className="font-bold font-mono text-sm mt-1 tabular-nums">
                {(activeProfile.sizeBytes / 1024).toFixed(1)} KB · Schema v
                {activeProfile.schemaVersion}
              </p>
              <p className="text-[11px] text-emerald-600 font-semibold">
                สถานะ: ปกติ ({activeProfile.healthStatus})
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-slate-500">จำนวนเอกสาร / จำนวนลูกค้า</span>
              <p className="font-bold font-mono text-sm mt-1 tabular-nums">
                {activeProfile.totalDocuments} เอกสาร · {activeProfile.totalCustomers} ลูกค้า
              </p>
              <p className="text-[11px] text-slate-500">
                สำรองล่าสุด:{' '}
                {activeProfile.lastBackupAt
                  ? formatBuddhistDate(activeProfile.lastBackupAt.slice(0, 10))
                  : 'ยังไม่เคยสำรอง'}
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-slate-500">ช่วงวันที่เอกสารในฐานข้อมูล</span>
              <p className="font-bold text-sm mt-1">
                {activeProfile.earliestDocumentDate
                  ? `${formatBuddhistDate(activeProfile.earliestDocumentDate)} – ${formatBuddhistDate(
                      activeProfile.latestDocumentDate || ''
                    )}`
                  : 'ยังไม่มีเอกสาร'}
              </p>
            </div>
          </div>

          {/* Switch or Create Profile */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6 pt-4 border-t border-slate-200 dark:border-slate-800">
            <div className="space-y-3">
              <h3 className="font-bold text-sm">สลับโปรไฟล์ฐานข้อมูล (Multiple Business Profiles)</h3>
              <div className="space-y-2">
                {profiles.map((p) => (
                  <div
                    key={p.id}
                    className={`p-3 border rounded-lg flex items-center justify-between ${
                      p.id === activeProfile.id
                        ? 'border-blue-600 bg-blue-50/50 dark:bg-blue-950/30'
                        : 'border-slate-200 dark:border-slate-800'
                    }`}
                  >
                    <div>
                      <p className="font-bold">{p.name}</p>
                      <p className="text-[11px] text-slate-500">
                        {p.shopName} · {p.totalDocuments} เอกสาร
                      </p>
                    </div>
                    {p.id === activeProfile.id ? (
                      <span className="text-blue-600 font-bold">กำลังใช้งาน</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          onSwitchProfile(p.id);
                          setFeedbackMsg(`สลับฐานข้อมูลไปยังโปรไฟล์ ${p.name} เรียบร้อยแล้ว`);
                        }}
                        className="px-3 py-1.5 bg-slate-900 text-white dark:bg-slate-100 dark:text-slate-900 rounded-md font-medium"
                      >
                        เปิดฐานข้อมูลนี้
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-bold text-sm">สร้างฐานข้อมูลใหม่ (แยกโปรไฟล์ร้านค้า/สาขาอิสระ)</h3>
              <div>
                <label className="block font-medium mb-1">รหัส/ชื่อโปรไฟล์ใหม่</label>
                <input
                  type="text"
                  placeholder="เช่น Branch_2 หรือ Shop_2570"
                  value={newProfileName}
                  onChange={(e) => setNewProfileName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <div>
                <label className="block font-medium mb-1">ชื่อร้านค้าในโปรไฟล์ใหม่</label>
                <input
                  type="text"
                  placeholder="เช่น สยามโมบาย สาขา 2"
                  value={newProfileShopName}
                  onChange={(e) => setNewProfileShopName(e.target.value)}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
              <button
                type="button"
                disabled={!newProfileName.trim()}
                onClick={() => {
                  try {
                    onCreateProfile(newProfileName, newProfileShopName || newProfileName);
                    setNewProfileName('');
                    setNewProfileShopName('');
                    setFeedbackMsg('สร้างและสลับไปยังโปรไฟล์ฐานข้อมูลใหม่เรียบร้อยแล้ว');
                  } catch (err) {
                    setErrorMsg(err instanceof Error ? err.message : 'สร้างโปรไฟล์ไม่สำเร็จ');
                  }
                }}
                className="px-4 py-2 font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg disabled:opacity-40"
              >
                สร้างฐานข้อมูลใหม่
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tab 7: INTEGRATED BACKUP & RESTORE MANAGER (Sections 35–39) */}
      {activeTab === 'BACKUP_RESTORE' && (
        <div className="space-y-6 text-xs">
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-sm font-bold">
                <HardDriveDownload className="w-5 h-5 text-blue-600" />
                <span>ระบบสำรองข้อมูลอัตโนมัติและสำรองข้อมูลทันที (Integrated Backup Manager)</span>
              </div>

              <button
                type="button"
                onClick={handleManualBackupAndDownload}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg"
              >
                <Download className="w-4 h-4" />
                สำรองข้อมูลทันที (สร้างไฟล์ .ZIP พร้อม Manifest & Checksum)
              </button>
            </div>

            {form.backupDestinationType === 'LOCAL_DISK' && (
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 text-amber-800 dark:text-amber-300 rounded-lg flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>
                  คำแนะนำความปลอดภัย: ตำแหน่งสำรองข้อมูลปัจจุบันอยู่ในดิสก์เดียวกับฐานข้อมูลหลัก แนะนำให้เก็บไฟล์สำรองอย่างน้อย 1 ชุดไว้ใน External HDD, USB หรือโฟลเดอร์ Cloud Sync
                </span>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div>
                <label className="block font-medium mb-1">ประเภทปลายทางจัดเก็บไฟล์สำรอง (9 รูปแบบ)</label>
                <select
                  value={form.backupDestinationType}
                  onChange={(e) => {
                    const val = e.target.value as ShopSettings['backupDestinationType'];
                    setForm({ ...form, backupDestinationType: val });
                    onSaveSettings({ backupDestinationType: val });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  <option value="LOCAL_DISK">1. ดิสก์ในเครื่อง (Local Disk)</option>
                  <option value="SEPARATE_DISK">2. ฮาร์ดดิสก์ลูกที่สองในเครื่อง (Separate Internal Disk)</option>
                  <option value="EXTERNAL_HDD">3. ฮาร์ดดิสก์พกพา (External Hard Drive)</option>
                  <option value="USB_STORAGE">4. แฟลชไดรฟ์ (USB Storage)</option>
                  <option value="NETWORK_SHARE">5. โฟลเดอร์แชร์ในเครือข่าย (Network Shared Folder)</option>
                  <option value="NAS">6. อุปกรณ์จัดเก็บข้อมูลเครือข่าย (NAS Archive Folder)</option>
                  <option value="GOOGLE_DRIVE_SYNC">7. โฟลเดอร์ Google Drive ในเครื่อง (Local Sync)</option>
                  <option value="ONEDRIVE_SYNC">8. โฟลเดอร์ OneDrive ในเครื่อง (Local Sync)</option>
                  <option value="DROPBOX_SYNC">9. โฟลเดอร์ Dropbox ในเครื่อง (Local Sync)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">ตารางสำรองข้อมูลอัตโนมัติ</label>
                <select
                  value={form.autoBackupFrequency}
                  onChange={(e) => {
                    const val = e.target.value as ShopSettings['autoBackupFrequency'];
                    setForm({ ...form, autoBackupFrequency: val });
                    onSaveSettings({ autoBackupFrequency: val });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  <option value="DAILY">รายวัน (เก็บย้อนหลัง {form.retentionDailyDays} วัน)</option>
                  <option value="WEEKLY">รายสัปดาห์ (เก็บย้อนหลัง {form.retentionWeeklyWeeks} สัปดาห์)</option>
                  <option value="MONTHLY">รายเดือน (เก็บย้อนหลัง {form.retentionMonthlyMonths} เดือน)</option>
                </select>
              </div>
              <div>
                <label className="block font-medium mb-1">เวลาสำรองอัตโนมัติ (พร้อม Catch-up เมื่อเปิดเครื่อง)</label>
                <input
                  type="time"
                  value={form.autoBackupTime}
                  onChange={(e) => {
                    setForm({ ...form, autoBackupTime: e.target.value });
                    onSaveSettings({ autoBackupTime: e.target.value });
                  }}
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                />
              </div>
            </div>

            {/* Backup History Table */}
            <div className="pt-2">
              <h3 className="font-bold mb-2">ประวัติการสำรองข้อมูล (Backup History & Verification)</h3>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse">
                  <thead>
                    <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500">
                      <th className="py-2 pr-3">ชื่อไฟล์สำรองข้อมูล</th>
                      <th className="py-2 px-3">ประเภท</th>
                      <th className="py-2 px-3">จำนวนข้อมูล</th>
                      <th className="py-2 px-3">การตรวจสอบ</th>
                      <th className="py-2 pl-3 text-right">ป้องกันการลบอัตโนมัติ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                    {backupHistory.map((bk) => (
                      <tr key={bk.id}>
                        <td className="py-2.5 pr-3 font-mono font-semibold text-blue-600">
                          {bk.fileName}
                        </td>
                        <td className="py-2.5 px-3">{bk.triggerType}</td>
                        <td className="py-2.5 px-3 tabular-nums">
                          {bk.documentCount} เอกสาร · {bk.customerCount} ลูกค้า
                        </td>
                        <td className="py-2.5 px-3 text-emerald-600 font-medium">
                          {bk.verified ? 'Checksum Verified (OK)' : 'รอตรวจสอบ'}
                        </td>
                        <td className="py-2.5 pl-3 text-right">
                          <button
                            type="button"
                            onClick={() => onToggleBackupProtection(bk.id)}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border ${
                              bk.isProtected
                                ? 'border-amber-300 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                : 'border-slate-300 text-slate-600'
                            }`}
                          >
                            {bk.isProtected ? (
                              <>
                                <Lock className="w-3 h-3" /> ป้องกันการลบแล้ว
                              </>
                            ) : (
                              <>
                                <Unlock className="w-3 h-3" /> ปกติ
                              </>
                            )}
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>

          {/* Integrated Restore Manager (Section 39) */}
          <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-4">
            <h3 className="text-sm font-bold">
              กู้คืนข้อมูลและย้ายเครื่องคอมพิวเตอร์ (Integrated Restore & Computer Migration)
            </h3>
            <p className="text-slate-500">
              ระบบจะสร้างไฟล์สำรองข้อมูลความปลอดภัย (Safety Backup) ของข้อมูลปัจจุบันโดยอัตโนมัติก่อนทับข้อมูล และตรวจสอบความสมบูรณ์ของ Manifest รวมถึงซิงค์ลำดับเลขที่เอกสาร
            </p>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
              <div>
                <label className="block font-medium mb-1">รูปแบบการกู้คืนข้อมูล</label>
                <select
                  value={restoreTargetMode}
                  onChange={(e) =>
                    setRestoreTargetMode(e.target.value as 'CURRENT' | 'NEW_PROFILE')
                  }
                  className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                >
                  <option value="CURRENT">กู้คืนทับโปรไฟล์ปัจจุบัน (พร้อมสำรองข้อมูลเดิมอัตโนมัติ)</option>
                  <option value="NEW_PROFILE">กู้คืนเป็นโปรไฟล์ฐานข้อมูลใหม่ (ปลอดภัยสูงสุด)</option>
                </select>
              </div>

              {restoreTargetMode === 'NEW_PROFILE' && (
                <div>
                  <label className="block font-medium mb-1">ชื่อโปรไฟล์ใหม่สำหรับข้อมูลที่กู้คืน</label>
                  <input
                    type="text"
                    placeholder="เช่น Migrated_PC2"
                    value={restoreNewProfileName}
                    onChange={(e) => setRestoreNewProfileName(e.target.value)}
                    className="w-full px-3 py-2 border border-slate-300 dark:border-slate-700 rounded-lg bg-white dark:bg-slate-950"
                  />
                </div>
              )}

              <div>
                <label className="inline-flex items-center gap-2 px-4 py-2.5 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg cursor-pointer">
                  <Upload className="w-4 h-4" />
                  <span>เลือกไฟล์สำรองข้อมูล (.ZIP หรือ .JSON) เพื่อกู้คืน</span>
                  <input
                    type="file"
                    accept=".zip,.json"
                    onChange={handleRestoreFileUpload}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Tab 8: OFFLINE UPDATE MANAGER (Sections 41–44) */}
      {activeTab === 'OFFLINE_UPDATE' && (
        <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-sm font-bold">
              <RefreshCw className="w-5 h-5 text-blue-600" />
              <span>อัปเดตโปรแกรมแบบ Offline และการกู้คืนอัตโนมัติ (Offline Update Manager)</span>
            </div>
            <span className="font-mono text-slate-500">
              Trusted Public Key ID: {TRUSTED_RELEASE_PUBLIC_KEY_ID}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-slate-500">เวอร์ชันโปรแกรมปัจจุบัน</span>
              <p className="text-base font-bold font-mono mt-1">
                V{activeProfile.applicationVersion} (Windows x64)
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-slate-500">เวอร์ชันโครงสร้างฐานข้อมูล (SQLite Schema)</span>
              <p className="text-base font-bold font-mono mt-1">
                Schema v{activeProfile.schemaVersion}
              </p>
            </div>
            <div className="p-3.5 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg">
              <span className="text-slate-500">โปรแกรมจัดการอัปเดตแยกอิสระ</span>
              <p className="text-base font-bold font-mono mt-1">Updater/MiniTaxUpdater.exe</p>
            </div>
          </div>

          {/* Sample Update Package Generators for Interactive Verification */}
          <div className="p-4 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-xl space-y-3">
            <h3 className="font-bold">
              ทดสอบระบบตรวจสอบลายเซ็นดิจิทัลและความปลอดภัยแพ็กเกจอัปเดต (Offline Package Verifier)
            </h3>
            <p className="text-slate-500">
              คุณสามารถดาวน์โหลดไฟล์แพ็กเกจอัปเดตตัวอย่างด้านล่าง แล้วอัปโหลดกลับมาเพื่อทดสอบการตรวจสอบลายเซ็นดิจิทัล (manifest.sig) การตรวจจับไฟล์ถูกแก้ไข (Tampered) และการป้องกันการลดเวอร์ชัน (Downgrade)
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => downloadSampleOfflineUpdateZip('VALID_SIGNED')}
                className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-100"
              >
                1. ดาวน์โหลดแพ็กเกจ V1.1.0 ที่ลงนามถูกต้อง (.zip)
              </button>
              <button
                type="button"
                onClick={() => downloadSampleOfflineUpdateZip('TAMPERED')}
                className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-100"
              >
                2. ดาวน์โหลดแพ็กเกจที่ไฟล์ถูกดัดแปลง (Tampered .zip)
              </button>
              <button
                type="button"
                onClick={() => downloadSampleOfflineUpdateZip('DOWNGRADE')}
                className="px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 rounded-lg font-medium hover:bg-slate-100"
              >
                3. ดาวน์โหลดแพ็กเกจลดเวอร์ชัน V0.9.0 (Downgrade .zip)
              </button>
            </div>

            <div className="pt-2">
              <label className="inline-flex items-center gap-2 px-4 py-2.5 font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer">
                <Upload className="w-4 h-4" />
                <span>เลือกไฟล์แพ็กเกจอัปเดต (MiniTax_Update_V1.1.0.zip) เพื่อตรวจสอบ</span>
                <input
                  type="file"
                  accept=".zip"
                  onChange={handleUpdatePackageUpload}
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {inspectedUpdatePkg && (
            <div
              className={`p-4 border rounded-xl space-y-3 ${
                inspectedUpdatePkg.valid
                  ? 'border-emerald-300 bg-emerald-50/70 dark:bg-emerald-950/30'
                  : 'border-red-300 bg-red-50/70 dark:bg-red-950/30'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-sm">
                  ผลการตรวจสอบแพ็กเกจ: {inspectedUpdatePkg.fileName} (Target: V
                  {inspectedUpdatePkg.manifest.targetApplicationVersion})
                </span>
                <span
                  className={`font-bold ${
                    inspectedUpdatePkg.valid ? 'text-emerald-700' : 'text-red-700'
                  }`}
                >
                  {inspectedUpdatePkg.valid
                    ? 'ผ่านการตรวจสอบลายเซ็นดิจิทัลและ Checksum'
                    : 'ปฏิเสธแพ็กเกจอัปเดต'}
                </span>
              </div>

              <pre className="p-3 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded text-xs whitespace-pre-wrap font-sans">
                {inspectedUpdatePkg.manifest.releaseNotesTh}
              </pre>

              {!inspectedUpdatePkg.valid && (
                <ul className="list-disc pl-5 text-red-700 dark:text-red-300 space-y-1">
                  {inspectedUpdatePkg.errors.map((e, idx) => (
                    <li key={idx}>{e}</li>
                  ))}
                </ul>
              )}

              {inspectedUpdatePkg.valid && (
                <button
                  type="button"
                  onClick={handleExecuteSimulatedOfflineUpdate}
                  className="px-4 py-2 font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg"
                >
                  ยืนยันสำรองข้อมูลอัตโนมัติและเริ่มขั้นตอนอัปเดตโปรแกรม
                </button>
              )}
            </div>
          )}

          {updateHistory.length > 0 && (
            <div className="pt-2">
              <h4 className="font-bold mb-2">ประวัติการอัปเดตและกู้คืน (Update & Rollback Journal)</h4>
              <div className="space-y-2">
                {updateHistory.map((u) => (
                  <div
                    key={u.id}
                    className="p-3 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg flex items-center justify-between"
                  >
                    <div>
                      <span className="font-mono font-bold">
                        {u.packageName} ({u.fromVersion} → {u.toVersion})
                      </span>
                      <p className="text-slate-600 dark:text-slate-400">{u.messageTh}</p>
                    </div>
                    <span className="font-mono text-[11px] text-slate-400">
                      {u.executedAt.slice(0, 19).replace('T', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* Tab 10: ABOUT, THAI USER GUIDE & DEV/PROD CHECKLIST (Sections 48, 53, 56) */}
      {activeTab === 'ABOUT' && (
        <div className="p-6 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-xl space-y-6 text-xs">
          <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-200 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
                MiniTax Lite V1.0 — Mobile Shop Edition (Version 1.0.0)
              </h2>
              <p className="text-slate-500 mt-1">
                ระบบออกใบกำกับภาษี ใบเสร็จรับเงิน และจัดการภาษีสำหรับร้านโทรศัพท์มือถือ (Offline-First • Portable Windows x64 • SQLite)
              </p>
            </div>
            <ShieldCheck className="w-8 h-8 text-blue-600 shrink-0" />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="space-y-2">
              <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                คู่มือการใช้งานภาษาไทยฉบับย่อ (สำหรับเจ้าของร้านมือถือ)
              </h3>
              <ul className="list-disc pl-5 space-y-1.5 text-slate-700 dark:text-slate-300 leading-relaxed">
                <li>
                  <strong>ฐานข้อมูล minitax.db:</strong> ข้อมูลทั้งหมดถูกเก็บในไฟล์ SQLite ชื่อ{' '}
                  <code>minitax.db</code> ภายในโฟลเดอร์ <code>UserData/Profiles/Default/Data/</code>{' '}
                  ซึ่งแยกออกจากตัวโปรแกรม <code>Application/MiniTax.exe</code> อย่างเด็ดขาด
                </li>
                <li>
                  <strong>ห้ามแก้ไขฐานข้อมูลโดยตรง:</strong> เพื่อความถูกต้องทางบัญชีและภาษี
                  ห้ามใช้โปรแกรมแก้ไข SQLite ภายนอกแก้ไขเอกสารที่ออกเลขที่แล้วโดยตรง
                  หากต้องการแก้ไขให้ใช้ขั้นตอนยกเลิกเอกสารหรือออกใบลดหนี้/ใบเพิ่มหนี้
                </li>
                <li>
                  <strong>การค้นหา IMEI ย้อนหลัง:</strong> เข้าที่เมนู &ldquo;ประวัติเอกสาร&rdquo;
                  แล้วพิมพ์หมายเลข IMEI 15 หลักในช่องค้นหา IMEI ด่วนเพื่อตรวจสอบประวัติการขายและเงื่อนไขรับประกันทันที
                </li>
                <li>
                  <strong>การย้ายเครื่องคอมพิวเตอร์:</strong> สร้างไฟล์สำรองข้อมูล (.ZIP) จากเครื่องเดิม
                  แล้วนำมากู้คืนที่เครื่องใหม่ผ่านเมนู &ldquo;สำรองและกู้คืนข้อมูล&rdquo;
                  จากนั้นหยุดออกเอกสารจากเครื่องเดิมเพื่อไม่ให้เลขที่เอกสารชนกัน
                </li>
              </ul>
            </div>

            <div className="space-y-2">
              <h3 className="font-bold text-sm text-slate-900 dark:text-slate-100">
                ข้อกำหนดทางกฎหมายภาษีอากรและสถาปัตยกรรม (Section 48 & 56 Checklist)
              </h3>
              <ul className="list-disc pl-5 space-y-1.5 text-slate-700 dark:text-slate-300 leading-relaxed">
                <li>
                  <strong>อ้างอิงประมวลรัษฎากร:</strong> ตรวจสอบรายการในใบกำกับภาษีเต็มรูปแบบตามมาตรา 86/4,
                  ใบกำกับภาษีอย่างย่อตามมาตรา 86/6, ใบเพิ่มหนี้ตามมาตรา 86/9 และใบลดหนี้ตามมาตรา 86/10
                </li>
                <li>
                  <strong>ขอบเขตทางกฎหมาย:</strong> โปรแกรมนี้ช่วยจัดทำเอกสารและรายงานเพื่อเตรียมส่งให้สำนักงานบัญชี
                  ไม่ใช่ระบบยื่นแบบ ภ.พ.30 อัตโนมัติ และไฟล์ PDF ปกติไม่ใช่ e-Tax Invoice
                  ที่ลงลายมือชื่อดิจิทัลรับรองโดยกรมสรรพากร ร้านค้าอาจต้องจัดทำรายงานสินค้าและวัตถุดิบเพิ่มเติมตามที่กฎหมายกำหนด
                </li>
                <li>
                  <strong>สถานะการทำงาน (Development Preview vs Windows Production):</strong>{' '}
                  ในหน้าต่างตัวอย่างบนเว็บเบราว์เซอร์ ระบบใช้ Browser LocalStorage Adapter
                  พร้อมข้อมูลสาธิตจำลอง ส่วนโค้ด Production สำหรับ Windows Desktop (Electron Main,
                  Preload, SQLite Adapter <code>better-sqlite3</code>, และ{' '}
                  <code>MiniTaxUpdater.exe</code>) อยู่ในโฟลเดอร์ <code>/electron</code> พร้อมสั่ง Build
                  เป็นไฟล์ Portable EXE
                </li>
              </ul>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
