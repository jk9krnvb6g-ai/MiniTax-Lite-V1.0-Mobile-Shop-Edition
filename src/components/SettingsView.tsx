import React, { useEffect, useRef, useState } from 'react';
import {
  Store,
  FileText,
  HardDriveDownload,
  RefreshCw,
  Sliders,
  Save,
  CheckCircle2,
  FolderOpen,
  Upload,
  ShieldCheck,
  AlertTriangle,
  ChevronDown,
  ChevronUp,
  Wrench,
  RotateCcw,
  Power,
  Activity,
  Globe,
  ShieldAlert,
  Database,
  Users,
  Smartphone,
  Printer,
  Info,
} from 'lucide-react';
import {
  PageHeader,
  StatusBadge,
  StatusCard,
  SemanticTone,
} from './ui/DesignSystem';
import {
  ShopSettings,
  FinancialDocument,
  Customer,
  PurchaseVatRecord,
  AuditLogRecord,
  BackupHistoryItem,
  DocumentType,
  PrintLayoutMode,
  UpdateHistoryItem,
  RollbackCandidate,
  SystemHealthReport,
  MasterSuggestion,
  SaveSuggestionInput,
  SuggestionMutationResult,
} from '../types/minitax';
import {
  CustomerManagementPanel,
  ProductMasterManagementPanel,
} from './MasterDataManagementPanel';
import {
  resolveSettingsSection,
  SettingsSectionId,
} from '../utils/settingsNavigation';
import {
  formatBuddhistDate,
  isValidPhoneFormat,
  isValidThaiTaxIdFormat,
  normalizeTaxIdDigits,
  sanitizePhoneInput,
  sanitizeTaxIdInput,
} from '../utils/finance';
import { DOCUMENT_TYPE_LABELS_TH } from '../utils/documentLabels';
import {
  normalizeSelectablePrintLayout,
  PRINT_LAYOUT_OPTIONS,
  PRINT_LAYOUT_SPECS,
} from '../utils/printLayout';
import {
  GithubReleaseCheckResult,
  MINITAX_APP_VERSION,
  MINITAX_SCHEMA_VERSION,
  UpdateZipVerificationResult,
  isProductionUpdateSigningConfigured,
  normalizeTrustedGithubRepo,
  parseGithubReleasePayload,
  verifyUpdateZipArchive,
} from '../utils/maintenance';
import { getElectronBridge } from '../repositories/electronRepository';

interface SettingsViewProps {
  settings: ShopSettings;
  documents: FinancialDocument[];
  customers: Customer[];
  purchaseVatRecords: PurchaseVatRecord[];
  auditLogs: AuditLogRecord[];
  backupHistory: BackupHistoryItem[];
  updateHistory: UpdateHistoryItem[];
  rollbackCandidates: RollbackCandidate[];
  healthReport: SystemHealthReport;
  onSaveSettings: (newSettings: Partial<ShopSettings>) => void;
  onBackupNow: () => void;
  onRestoreBackupJson: (jsonContent: string) => Promise<void> | void;
  onRecordUpdateAttempt: (
    item: Omit<UpdateHistoryItem, 'id' | 'executedAt'>
  ) => void;
  onRunIntegrityCheck: () =>
    | Promise<{ ok: boolean; messageTh: string; checkedAt: string }>
    | { ok: boolean; messageTh: string; checkedAt: string };
  onReconcileSequences: () => Promise<void> | void;
  onRefreshHealth?: () => void;
  onRestartApp?: () => Promise<string | null> | string | null;
  onClearAllData: () => Promise<void> | void;
  masterSuggestions?: MasterSuggestion[];
  onSaveCustomer?: (
    customer: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ) => Promise<Customer | void> | Customer | void;
  onDeleteCustomer?: (
    customerId: string
  ) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onMergeCustomers?: (
    primaryId: string,
    duplicateIds: string[]
  ) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onSaveSuggestion?: (
    input: SaveSuggestionInput
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onRenameSuggestion?: (
    id: string,
    newValue: string,
    parentBrand?: string
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onDeleteSuggestion?: (
    id: string
  ) => Promise<{ ok: boolean; messageTh: string }> | { ok: boolean; messageTh: string };
  onMergeSuggestions?: (
    sourceId: string,
    targetId: string
  ) => Promise<SuggestionMutationResult> | SuggestionMutationResult;
  onSectionActivated?: (section: SettingsSectionId) => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  documents,
  customers,
  purchaseVatRecords,
  auditLogs,
  backupHistory,
  updateHistory,
  rollbackCandidates,
  healthReport,
  onSaveSettings,
  onBackupNow,
  onRestoreBackupJson,
  onRecordUpdateAttempt,
  onRunIntegrityCheck,
  onReconcileSequences,
  onRefreshHealth,
  onRestartApp,
  onClearAllData,
  masterSuggestions = [],
  onSaveCustomer,
  onDeleteCustomer,
  onMergeCustomers,
  onSaveSuggestion,
  onRenameSuggestion,
  onDeleteSuggestion,
  onMergeSuggestions,
  onSectionActivated,
}) => {
  const [activeSection, setActiveSection] = useState<SettingsSectionId>('SHOP_INFO');
  const safeSection = resolveSettingsSection(activeSection);
  const [formState, setFormState] = useState<ShopSettings>(settings);
  const [savedBanner, setSavedBanner] = useState<string | null>(null);

  useEffect(() => {
    setFormState(settings);
  }, [settings]);

  // Expand Database / Advanced diagnostics cleanly when entering DATABASE card
  const [isAdvancedExpanded, setIsAdvancedExpanded] = useState(true);
  const [showHealthTechDetails, setShowHealthTechDetails] = useState(false);

  // Restore staging preview state (.zip and .json supported)
  const restoreInputRef = useRef<HTMLInputElement | null>(null);
  const [stagedBackup, setStagedBackup] = useState<{
    fileName: string;
    backupDate: string;
    docCount: number;
    verifiedFileCount: number;
    rawJson: string;
  } | null>(null);
  const [restoreError, setRestoreError] = useState<string | null>(null);

  // Group 4 (อัปเดตโปรแกรม) state
  const updateInputRef = useRef<HTMLInputElement | null>(null);
  const [selectedUpdateFile, setSelectedUpdateFile] = useState<string | null>(null);
  const [zipVerification, setZipVerification] =
    useState<UpdateZipVerificationResult | null>(null);
  const [checkingGithub, setCheckingGithub] = useState<boolean>(false);
  const [githubRelease, setGithubRelease] =
    useState<GithubReleaseCheckResult | null>(null);
  const [repoInput, setRepoInput] = useState<string>(settings.trustedUpdateRepo || '');
  const [repoError, setRepoError] = useState<string | null>(null);

  // Diagnostics & restart feedback
  const [diagnosticResult, setDiagnosticResult] = useState<string | null>(null);
  const [restartNotice, setRestartNotice] = useState<string | null>(null);

  const lastSuccessBackup = backupHistory.find((b) => b.status === 'SUCCESS');
  const signingConfigured = isProductionUpdateSigningConfigured();
  const selectableLayout = normalizeSelectablePrintLayout(formState.printLayout);
  const isLegacyLayoutStored = formState.printLayout !== selectableLayout;
  const selectedLayoutSpec =
    PRINT_LAYOUT_SPECS[selectableLayout] ||
    PRINT_LAYOUT_SPECS.A4_PORTRAIT_ORIGINAL_AND_COPY;

  const [formError, setFormError] = useState<string | null>(null);

  const savedBannerTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (savedBannerTimerRef.current) {
        clearTimeout(savedBannerTimerRef.current);
      }
    };
  }, []);

  const showSavedToast = (msg: string) => {
    setSavedBanner(msg);
    if (savedBannerTimerRef.current) {
      clearTimeout(savedBannerTimerRef.current);
    }
    savedBannerTimerRef.current = setTimeout(() => {
      setSavedBanner(null);
      savedBannerTimerRef.current = null;
    }, 4000);
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!isValidThaiTaxIdFormat(formState.taxId)) {
      setFormError('กรุณากรอกเลขประจำตัวผู้เสียภาษีอากรให้ครบ 13 หลัก (ตัวเลข 0–9 และขีดกลาง - เท่านั้น)');
      return;
    }
    if (formState.phone && !isValidPhoneFormat(formState.phone)) {
      setFormError('เบอร์โทรศัพท์อนุญาตเฉพาะตัวเลข 0–9 และเครื่องหมายขีดกลาง (-) เท่านั้น');
      return;
    }
    const normalizedSettings: ShopSettings = {
      ...formState,
      taxId: normalizeTaxIdDigits(formState.taxId),
      phone: sanitizePhoneInput(formState.phone),
    };
    setFormState(normalizedSettings);
    onSaveSettings(normalizedSettings);
    showSavedToast('บันทึกการตั้งค่าเรียบร้อยแล้ว');
  };

  const handleLogoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setFormState((prev) => ({
          ...prev,
          logoDataUrl: reader.result as string,
          showLogoOnDocument: true,
        }));
      }
    };
    reader.readAsDataURL(file);
  };

  const handleSelectBackupFolder = async () => {
    const bridge = getElectronBridge();
    if (bridge?.selectFolder) {
      const folder = await bridge.selectFolder();
      if (folder) {
        const updated = { ...formState, backupDirectory: folder };
        setFormState(updated);
        onSaveSettings(updated);
        showSavedToast(`เปลี่ยนโฟลเดอร์สำรองข้อมูลเป็น ${folder}`);
        return;
      }
    }

    const updated = { ...formState, backupDirectory: 'MiniTax/Backup' };
    setFormState(updated);
    onSaveSettings(updated);
    showSavedToast('ตั้งค่าตำแหน่งจัดเก็บเป็น MiniTax/Backup เรียบร้อยแล้ว');
  };

  const handleRestoreFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setRestoreError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';

    const { parseAndVerifyBackupFile } = await import('../utils/exportEngine');
    const result = await parseAndVerifyBackupFile(file);
    if (!result.ok || !result.rawJson) {
      setStagedBackup(null);
      setRestoreError(result.errorTh || 'ไม่สามารถตรวจสอบไฟล์สำรองข้อมูลได้');
      return;
    }

    setStagedBackup({
      fileName: file.name,
      backupDate: result.backupDate || new Date().toISOString().slice(0, 10),
      docCount: result.docCount ?? 0,
      verifiedFileCount: result.verifiedFileCount ?? 1,
      rawJson: result.rawJson,
    });
  };

  const handleConfirmRestore = async () => {
    if (!stagedBackup) return;
    try {
      await onRestoreBackupJson(stagedBackup.rawJson);
      setStagedBackup(null);
      showSavedToast('กู้คืนข้อมูลสำเร็จ และสำรองข้อมูลชุดเดิมไว้เรียบร้อยแล้ว');
    } catch (err) {
      setRestoreError(err instanceof Error ? err.message : 'กู้คืนข้อมูลไม่สำเร็จ');
    }
  };

  const handleCheckGithubRelease = async () => {
    const cleanRepo = normalizeTrustedGithubRepo(settings.trustedUpdateRepo || '');
    if (!cleanRepo) {
      setGithubRelease({
        ok: false,
        repo: settings.trustedUpdateRepo || '',
        currentVersion: MINITAX_APP_VERSION,
        hasNewerVersion: false,
        signingKeyConfigured: signingConfigured,
        errorTh: 'รูปแบบ GitHub Repository ไม่ถูกต้อง กรุณาตรวจสอบในเมนู ตั้งค่าขั้นสูง',
      });
      return;
    }

    setCheckingGithub(true);
    try {
      const bridge = getElectronBridge();
      let payload: Record<string, unknown>;
      if (bridge?.checkGithubRelease) {
        payload = await bridge.checkGithubRelease(cleanRepo);
      } else {
        const res = await fetch(
          `https://api.github.com/repos/${cleanRepo}/releases/latest`,
          {
            headers: { Accept: 'application/vnd.github+json' },
          }
        );
        if (!res.ok) {
          throw new Error(
            res.status === 404
              ? 'ยังไม่พบ Release อย่างเป็นทางการบน GitHub Releases สำหรับ Repository นี้'
              : `ไม่สามารถเชื่อมต่อ GitHub Releases ได้ (HTTP ${res.status})`
          );
        }
        payload = (await res.json()) as Record<string, unknown>;
      }

      const parsed = parseGithubReleasePayload({
        repo: cleanRepo,
        currentVersion: MINITAX_APP_VERSION,
        releaseJson: payload as Parameters<typeof parseGithubReleasePayload>[0]['releaseJson'],
        signingKeyConfigured: signingConfigured,
      });
      setGithubRelease(parsed);
    } catch (err) {
      setGithubRelease({
        ok: false,
        repo: cleanRepo,
        currentVersion: MINITAX_APP_VERSION,
        hasNewerVersion: false,
        signingKeyConfigured: signingConfigured,
        errorTh: `ไม่สามารถตรวจสอบออนไลน์ได้ (${
          err instanceof Error ? err.message : 'ไม่มีอินเทอร์เน็ต'
        }) สามารถใช้การอัปเดตด้วยไฟล์ ZIP แบบออฟไลน์แทนได้`,
      });
    } finally {
      setCheckingGithub(false);
    }
  };

  const handleSelectUpdatePackage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    e.target.value = '';
    setSelectedUpdateFile(file.name);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const result = await verifyUpdateZipArchive({
      zipBytes: bytes,
      currentAppVersion: MINITAX_APP_VERSION,
      currentSchemaVersion: MINITAX_SCHEMA_VERSION,
    });
    setZipVerification(result);

    if (!result.valid) {
      onRecordUpdateAttempt({
        fromVersion: MINITAX_APP_VERSION,
        toVersion: result.manifest?.targetApplicationVersion || '-',
        sourceType: 'LOCAL_ZIP',
        packageName: file.name,
        status: 'FAILED_VALIDATION',
        messageTh: result.errors[0] || 'ไม่ผ่านการตรวจสอบลายเซ็นและความปลอดภัย',
      });
    }
  };

  const handleSaveTrustedRepo = () => {
    setRepoError(null);
    const normalized = normalizeTrustedGithubRepo(repoInput);
    if (!normalized) {
      setRepoError('กรุณาระบุในรูปแบบ owner/repo เช่น jk9krnvb6g-ai/MiniTax-Lite-V1.0-Mobile-Shop-Edition');
      return;
    }
    setRepoInput(normalized);
    onSaveSettings({ trustedUpdateRepo: normalized });
    showSavedToast(`บันทึก GitHub Repository ที่เชื่อถือได้: ${normalized}`);
  };

  const handleSelectSection = (nextSection: SettingsSectionId) => {
    const resolved = resolveSettingsSection(nextSection);
    setActiveSection(resolved);
    if (resolved === 'DATABASE') {
      setIsAdvancedExpanded(true);
    }
    onSectionActivated?.(resolved);
  };

  const settingsCards: Array<{
    id: SettingsSectionId;
    title: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    tone: SemanticTone;
    meta?: string;
  }> = [
    {
      id: 'SHOP_INFO',
      title: 'ข้อมูลร้านค้า',
      description: 'ชื่อร้าน เลขผู้เสียภาษี ที่อยู่ และการออกบิล',
      icon: Store,
      tone: 'blue',
    },
    {
      id: 'CUSTOMERS',
      title: 'จัดการลูกค้า',
      description: 'เพิ่ม แก้ไข รวมข้อมูล และลบลูกค้า',
      icon: Users,
      tone: 'emerald',
      meta: `${customers.length}`,
    },
    {
      id: 'PRODUCTS_BRANDS',
      title: 'จัดการสินค้าและแบรนด์',
      description: 'ชื่อสินค้า ยี่ห้อ รุ่น RAM ความจุ สี ประกัน',
      icon: Smartphone,
      tone: 'cyan',
      meta: `${masterSuggestions.length}`,
    },
    {
      id: 'PRINTING',
      title: 'ตั้งค่าการพิมพ์',
      description: 'รูปแบบหน้ากระดาษ เลขที่เอกสาร และตัวอย่าง',
      icon: Printer,
      tone: 'purple',
    },
    {
      id: 'DATABASE',
      title: 'ฐานข้อมูล',
      description: 'ตรวจสอบความสมบูรณ์ SQLite และเลขที่รัน',
      icon: Database,
      tone: 'amber',
    },
    {
      id: 'BACKUP_RESTORE',
      title: 'สำรองและกู้คืนข้อมูล',
      description: 'สำรองข้อมูลอัตโนมัติ ZIP และกู้คืนระบบ',
      icon: HardDriveDownload,
      tone: 'orange',
      meta: `${backupHistory.length}`,
    },
    {
      id: 'APP_UPDATE',
      title: 'อัปเดตโปรแกรม',
      description: 'ตรวจสอบรุ่นใหม่และติดตั้งอย่างปลอดภัย',
      icon: RefreshCw,
      tone: 'blue',
    },
    {
      id: 'ABOUT',
      title: 'ข้อมูลโปรแกรม',
      description: 'เวอร์ชันระบบ โครงสร้างฐานข้อมูล และสภาพแวดล้อม',
      icon: Info,
      tone: 'slate',
      meta: `v${MINITAX_APP_VERSION}`,
    },
  ];

  return (
    <div className="space-y-5">
      <PageHeader
        title="ตั้งค่าระบบ"
        description="จัดการข้อมูลร้านค้า ลูกค้า สินค้า การพิมพ์ ฐานข้อมูล การสำรองข้อมูล และการอัปเดต"
        icon={Sliders}
        iconTone="blue"
        actions={
          savedBanner ? (
            <StatusBadge label={savedBanner} tone="emerald" icon={CheckCircle2} />
          ) : undefined
        }
      />

      {/* 8 Color-Coded Settings Category Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {settingsCards.map((card) => (
          <StatusCard
            key={card.id}
            title={card.title}
            description={card.description}
            icon={card.icon}
            tone={card.tone}
            meta={card.meta}
            dataTestId={`settings-card-${card.id}`}
            active={safeSection === card.id}
            onClick={() => handleSelectSection(card.id)}
          />
        ))}
      </div>

      {/* =====================================================================
          ABOUT — ข้อมูลโปรแกรม
         ===================================================================== */}
      {safeSection === 'ABOUT' && (
        <section className="mt-card p-6 space-y-5" data-testid="settings-panel-ABOUT">
          <div className="flex items-center justify-between border-b border-[#E2E8F0] pb-3">
            <div>
              <h2 className="text-base font-bold text-[#0F172A]">ข้อมูลโปรแกรม MiniTax Lite</h2>
              <p className="text-xs text-[#64748B] mt-0.5">
                ข้อมูลจริงจาก Runtime และฐานข้อมูลที่กำลังใช้งานอยู่
              </p>
            </div>
            <StatusBadge
              label={getElectronBridge() ? 'Production (Desktop SQLite)' : 'DEV Preview (Browser)'}
              tone={getElectronBridge() ? 'emerald' : 'amber'}
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[#64748B]">ชื่อโปรแกรม</div>
              <div className="font-bold text-sm text-[#0F172A] mt-1">
                MiniTax Lite — Mobile Shop Edition
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[#64748B]">เวอร์ชัน / Build</div>
              <div className="font-mono font-bold text-sm text-[#2563EB] mt-1 tabular-nums">
                v{MINITAX_APP_VERSION} (MiniTax Lite V2.0)
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[#64748B]">Schema ฐานข้อมูล</div>
              <div className="font-mono font-bold text-sm text-[#0F172A] mt-1 tabular-nums">
                Version {MINITAX_SCHEMA_VERSION}
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[#64748B]">จำนวนเอกสารทั้งหมด</div>
              <div className="font-mono font-bold text-sm text-[#059669] mt-1 tabular-nums">
                {documents.length} ฉบับ
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[#64748B]">ข้อมูลลูกค้า / ตัวเลือกสินค้า</div>
              <div className="font-mono font-bold text-sm text-[#0891B2] mt-1 tabular-nums">
                {customers.length} ราย / {masterSuggestions.length} รายการ
              </div>
            </div>
            <div className="p-4 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
              <div className="text-[#64748B]">ตำแหน่งฐานข้อมูล</div>
              <div
                className="font-mono text-[11px] font-semibold text-[#334155] mt-1 truncate"
                title={healthReport.databaseLocation}
              >
                {healthReport.databaseLocation || '-'}
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =====================================================================
          GROUP 1 — ข้อมูลร้านค้า
         ===================================================================== */}
      {safeSection === 'SHOP_INFO' && (
        <form
          onSubmit={handleSave}
          data-testid="settings-panel-SHOP_INFO"
          className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5"
        >
          <h2 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3">
            ข้อมูลร้านค้า
          </h2>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ชื่อร้านค้า (แสดงหน้าร้านและหัวบิล) *
              </label>
              <input
                type="text"
                required
                value={formState.shopName}
                onChange={(e) => setFormState({ ...formState, shopName: e.target.value })}
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ชื่อนิติบุคคล / ชื่อจดทะเบียนภาษี *
              </label>
              <input
                type="text"
                required
                value={formState.legalName}
                onChange={(e) => setFormState({ ...formState, legalName: e.target.value })}
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                เลขประจำตัวผู้เสียภาษี (13 หลัก) *
              </label>
              <input
                type="text"
                inputMode="numeric"
                maxLength={17}
                required
                value={formState.taxId}
                onChange={(e) => {
                  setFormState({ ...formState, taxId: sanitizeTaxIdInput(e.target.value) });
                  setFormError(null);
                }}
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
              {formError && (
                <p className="mt-1 text-[11px] text-red-600">{formError}</p>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  ประเภทสาขา
                </label>
                <select
                  value={formState.branchType}
                  onChange={(e) =>
                    setFormState({
                      ...formState,
                      branchType: e.target.value as 'HEAD_OFFICE' | 'BRANCH',
                      branchCode:
                        e.target.value === 'HEAD_OFFICE' ? '00000' : formState.branchCode,
                    })
                  }
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm bg-white"
                >
                  <option value="HEAD_OFFICE">สำนักงานใหญ่</option>
                  <option value="BRANCH">สาขา</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  รหัสสาขา *
                </label>
                <input
                  type="text"
                  maxLength={5}
                  required
                  value={formState.branchCode}
                  onChange={(e) => setFormState({ ...formState, branchCode: e.target.value })}
                  className="w-full px-3 py-2 border border-slate-300 rounded-lg text-sm font-mono"
                />
              </div>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">
                ที่อยู่สถานประกอบการ *
              </label>
              <textarea
                rows={2}
                required
                value={formState.address}
                onChange={(e) => setFormState({ ...formState, address: e.target.value })}
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                เบอร์โทรศัพท์ *
              </label>
              <input
                type="tel"
                inputMode="tel"
                required
                value={formState.phone}
                onChange={(e) => {
                  setFormState({ ...formState, phone: sanitizePhoneInput(e.target.value) });
                  setFormError(null);
                }}
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                โลโก้ร้านค้า (แสดงบนหัวเอกสาร)
              </label>
              <div className="flex items-center gap-3">
                {formState.logoDataUrl && (
                  <img
                    src={formState.logoDataUrl}
                    alt="Shop Logo"
                    className="w-10 h-10 object-contain border border-slate-200 rounded-lg p-1"
                  />
                )}
                <input
                  type="file"
                  accept="image/*"
                  onChange={handleLogoUpload}
                  className="text-xs text-slate-600 file:mr-2 file:py-1.5 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-semibold file:bg-blue-50 file:text-blue-700"
                />
              </div>
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-100">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-xs"
            >
              <Save className="w-4 h-4" />
              บันทึกข้อมูลร้านค้า
            </button>
          </div>
        </form>
      )}

      {/* =====================================================================
          GROUP 2 — เอกสารและการพิมพ์ (รวม 5 รูปแบบการพิมพ์)
         ===================================================================== */}
      {safeSection === 'PRINTING' && (
        <form
          onSubmit={handleSave}
          data-testid="settings-panel-PRINTING"
          className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5"
        >
          <h2 className="text-base font-bold text-slate-900 border-b border-slate-100 pb-3">
            เอกสารและการพิมพ์
          </h2>

          {/* Default Print Layout (5 A4 Portrait layouts, recommended: A4 แนวตั้ง ต้นฉบับบน / สำเนาล่าง) */}
          <div className="p-4 bg-blue-50/70 border border-blue-200 rounded-xl space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
              <div>
                <label
                  htmlFor="default-print-layout-select"
                  className="block text-xs font-bold text-slate-800 mb-1"
                >
                  รูปแบบการพิมพ์เริ่มต้น (5 รูปแบบ A4 แนวตั้ง)
                </label>
                <select
                  id="default-print-layout-select"
                  value={selectableLayout}
                  onChange={(e) => {
                    const mode = e.target.value as PrintLayoutMode;
                    const spec = PRINT_LAYOUT_SPECS[mode];
                    setFormState({
                      ...formState,
                      printLayout: mode,
                      paperSize: spec.pageSize,
                      orientation: spec.orientation,
                    });
                  }}
                  className="w-full px-3.5 py-2.5 border border-slate-300 rounded-lg text-sm font-semibold bg-white"
                >
                  {PRINT_LAYOUT_OPTIONS.map((opt) => (
                    <option key={opt.id} value={opt.id}>
                      {opt.labelTh}
                    </option>
                  ))}
                </select>
              </div>
              <div className="text-xs text-slate-700 bg-white p-3 rounded-lg border border-blue-100 space-y-1">
                <div className="font-bold text-blue-900">
                  {selectedLayoutSpec.labelTh} ({selectedLayoutSpec.sheetWidthMm} ×{' '}
                  {selectedLayoutSpec.sheetHeightMm} มม.)
                </div>
                <p className="text-slate-600">{selectedLayoutSpec.shortDescTh}</p>
              </div>
            </div>
            {isLegacyLayoutStored && (
              <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                ระบบยังคงรองรับการเปิดไฟล์ PDF เก่าที่เคยสร้างไว้ก่อนหน้านี้ แต่รูปแบบการพิมพ์ใหม่ทั้งหมดใช้กระดาษ A4 แนวตั้ง 5 รูปแบบด้านบน
              </p>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                สถานะจดทะเบียนภาษีมูลค่าเพิ่ม (VAT)
              </label>
              <select
                value={formState.isVatRegistered ? 'YES' : 'NO'}
                onChange={(e) =>
                  setFormState({ ...formState, isVatRegistered: e.target.value === 'YES' })
                }
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="YES">จดทะเบียน VAT 7%</option>
                <option value="NO">ไม่ได้จดทะเบียน VAT</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                อัตราภาษีมูลค่าเพิ่ม (%)
              </label>
              <input
                type="number"
                step="0.01"
                value={formState.defaultVatRate}
                onChange={(e) =>
                  setFormState({ ...formState, defaultVatRate: Number(e.target.value) || 7 })
                }
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                วิธีคำนวณราคาสินค้าเริ่มต้น
              </label>
              <select
                value={formState.defaultPricingMode}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    defaultPricingMode: e.target.value as 'INCLUSIVE' | 'EXCLUSIVE',
                  })
                }
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="INCLUSIVE">ราคารวม VAT แล้ว</option>
                <option value="EXCLUSIVE">ราคาก่อน VAT (แยก VAT)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                รูปแบบเลขรันเอกสาร
              </label>
              <select
                value={formState.numberingMode}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    numberingMode: e.target.value as 'ANNUAL' | 'MONTHLY' | 'CONTINUOUS',
                  })
                }
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm bg-white"
              >
                <option value="ANNUAL">รันเลขรายปี พ.ศ.</option>
                <option value="MONTHLY">รันเลขรายเดือน พ.ศ.</option>
                <option value="CONTINUOUS">รันเลขต่อเนื่อง</option>
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                เครื่องพิมพ์เริ่มต้น
              </label>
              <input
                type="text"
                value={formState.printerName}
                onChange={(e) =>
                  setFormState({ ...formState, printerName: e.target.value })
                }
                placeholder="เครื่องพิมพ์เริ่มต้นของระบบ (A4)"
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                จำนวนสำเนาเริ่มต้นต่อการพิมพ์
              </label>
              <input
                type="number"
                min={1}
                max={5}
                value={formState.defaultCopies}
                onChange={(e) =>
                  setFormState({
                    ...formState,
                    defaultCopies: Math.max(1, Number(e.target.value) || 2),
                  })
                }
                className="w-full px-3.5 py-2 border border-slate-300 rounded-lg text-sm font-mono"
              />
            </div>
          </div>

          {/* Document prefixes */}
          <div>
            <div className="text-xs font-bold text-slate-700 mb-2">
              อักษรย่อเลขที่เอกสาร (Document Numbering)
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {(Object.keys(DOCUMENT_TYPE_LABELS_TH) as DocumentType[]).map((code) => (
                <div
                  key={code}
                  className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex items-center justify-between gap-2"
                >
                  <span className="text-xs text-slate-700 font-medium truncate">
                    {DOCUMENT_TYPE_LABELS_TH[code].shortLabel}
                  </span>
                  <input
                    type="text"
                    value={formState.prefixes[code]}
                    onChange={(e) =>
                      setFormState({
                        ...formState,
                        prefixes: {
                          ...formState.prefixes,
                          [code]: e.target.value.toUpperCase(),
                        },
                      })
                    }
                    className="w-20 px-2 py-1 border border-slate-300 rounded text-xs font-mono text-center bg-white"
                  />
                </div>
              ))}
            </div>
          </div>

          <div className="flex justify-end pt-3 border-t border-slate-100">
            <button
              type="submit"
              className="inline-flex items-center gap-2 px-5 py-2.5 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-xs"
            >
              <Save className="w-4 h-4" />
              บันทึกตั้งค่าเอกสารและการพิมพ์
            </button>
          </div>
        </form>
      )}

      {/* =====================================================================
          GROUP 3 — สำรองและกู้คืนข้อมูล
         ===================================================================== */}
      {safeSection === 'BACKUP_RESTORE' && (
        <div
          data-testid="settings-panel-BACKUP_RESTORE"
          className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-6"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">ศูนย์สำรองและกู้คืนข้อมูล</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                สำรองฐานข้อมูล ไฟล์ใบกำกับภาษี PDF ไฟล์แนบ และการตั้งค่าทั้งหมดเป็นไฟล์ ZIP พร้อมตรวจสอบ SHA-256
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="text-xs text-slate-500">สำรองข้อมูลอัตโนมัติ</div>
              <div className="mt-1.5 flex items-center justify-between">
                <span
                  className={`text-sm font-bold ${
                    formState.autoBackupEnabled ? 'text-emerald-700' : 'text-slate-600'
                  }`}
                >
                  {formState.autoBackupEnabled ? 'เปิด' : 'ปิด'}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    const updated = {
                      ...formState,
                      autoBackupEnabled: !formState.autoBackupEnabled,
                    };
                    setFormState(updated);
                    onSaveSettings(updated);
                  }}
                  className="px-2.5 py-1 bg-white border border-slate-300 rounded-md text-xs font-semibold hover:bg-slate-100"
                >
                  สลับเปิด/ปิด
                </button>
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="text-xs text-slate-500">ตำแหน่งจัดเก็บ</div>
              <div className="text-sm font-bold font-mono text-slate-900 mt-1.5 truncate">
                {formState.backupDirectory || 'MiniTax/Backup'}
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="text-xs text-slate-500">สำรองล่าสุด</div>
              <div className="text-sm font-bold text-slate-900 mt-1.5">
                {lastSuccessBackup
                  ? formatBuddhistDate(lastSuccessBackup.createdAt.slice(0, 10))
                  : 'ยังไม่ได้สำรองข้อมูล'}
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="text-xs text-slate-500">สถานะการสำรองข้อมูล</div>
              <div className="mt-1.5">
                {lastSuccessBackup ? (
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-emerald-700">
                    <CheckCircle2 className="w-4 h-4" />
                    ข้อมูลปลอดภัย
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-700">
                    <AlertTriangle className="w-4 h-4" />
                    ควรสำรองข้อมูลทันที
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3 p-4 bg-slate-50 border border-slate-200 rounded-xl">
            <span className="text-xs font-bold text-slate-700">
              ความถี่การสำรองข้อมูลอัตโนมัติ:
            </span>
            {(
              [
                { id: 'DAILY', label: 'รายวัน (เมื่อเปิด/ปิดโปรแกรม)' },
                { id: 'WEEKLY', label: 'รายสัปดาห์' },
                { id: 'MONTHLY', label: 'รายเดือน' },
              ] as { id: 'DAILY' | 'WEEKLY' | 'MONTHLY'; label: string }[]
            ).map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => {
                  const updated = { ...formState, autoBackupFrequency: s.id };
                  setFormState(updated);
                  onSaveSettings(updated);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold border ${
                  formState.autoBackupFrequency === s.id
                    ? 'bg-blue-600 text-white border-blue-600'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {s.label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => {
                onBackupNow();
                showSavedToast('สร้างไฟล์สำรองข้อมูล ZIP ครบชุดเรียบร้อยแล้ว');
              }}
              className="inline-flex items-center gap-2 px-5 py-3 bg-blue-600 hover:bg-blue-700 text-white rounded-xl text-sm font-bold shadow-xs transition-colors"
            >
              <HardDriveDownload className="w-4 h-4" />
              สำรองข้อมูลทันที
            </button>

            <button
              type="button"
              onClick={handleSelectBackupFolder}
              className="inline-flex items-center gap-2 px-4 py-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl text-sm font-semibold transition-colors"
            >
              <FolderOpen className="w-4 h-4 text-slate-600" />
              เลือกโฟลเดอร์
            </button>

            <input
              ref={restoreInputRef}
              type="file"
              accept=".zip,.json"
              onChange={handleRestoreFileChange}
              className="hidden"
            />
            <button
              type="button"
              onClick={() => restoreInputRef.current?.click()}
              className="inline-flex items-center gap-2 px-4 py-3 bg-white hover:bg-slate-50 text-slate-800 border border-slate-300 rounded-xl text-sm font-semibold transition-colors"
            >
              <Upload className="w-4 h-4 text-slate-600" />
              กู้คืนข้อมูล (.zip / .json)
            </button>
          </div>

          {restoreError && (
            <div className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs font-medium">
              {restoreError}
            </div>
          )}

          {stagedBackup && (
            <div className="p-5 bg-amber-50 border border-amber-300 rounded-xl space-y-3">
              <div className="font-bold text-sm text-amber-950">
                ผ่านการตรวจสอบ SHA-256 — ตรวจสอบข้อมูลก่อนยืนยันการกู้คืน ({stagedBackup.fileName})
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs text-amber-900">
                <div className="bg-white/80 p-3 rounded-lg border border-amber-200">
                  วันที่สำรองข้อมูล:{' '}
                  <strong>{formatBuddhistDate(stagedBackup.backupDate)}</strong>
                </div>
                <div className="bg-white/80 p-3 rounded-lg border border-amber-200">
                  จำนวนเอกสาร: <strong>{stagedBackup.docCount} ฉบับ</strong>
                </div>
                <div className="bg-white/80 p-3 rounded-lg border border-amber-200">
                  ตรวจสอบไฟล์ครบถ้วน: <strong>{stagedBackup.verifiedFileCount} รายการ</strong>
                </div>
              </div>
              <p className="text-xs text-amber-800">
                * ระบบจะสำรองข้อมูลปัจจุบันเก็บไว้ให้อัตโนมัติ 1 ชุด และซิงค์เลขที่เอกสารเพื่อป้องกันเลขซ้ำหลังกู้คืน
              </p>
              <div className="flex items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={handleConfirmRestore}
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-bold"
                >
                  ยืนยันการกู้คืนข้อมูล
                </button>
                <button
                  type="button"
                  onClick={() => setStagedBackup(null)}
                  className="px-4 py-2 bg-white border border-amber-300 text-amber-900 rounded-lg text-xs font-semibold"
                >
                  ยกเลิก
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* =====================================================================
          GROUP 4 — อัปเดตโปรแกรม (GitHub Releases + Offline ZIP + Rollback)
         ===================================================================== */}
      {safeSection === 'APP_UPDATE' && (
        <div
          data-testid="settings-panel-APP_UPDATE"
          className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs space-y-5"
        >
          <div className="border-b border-slate-100 pb-4">
            <h2 className="text-base font-bold text-slate-900">อัปเดตโปรแกรม</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              ตรวจสอบเวอร์ชันใหม่จาก GitHub Releases หรือเลือกไฟล์อัปเดต ZIP แบบออฟไลน์ พร้อมตรวจสอบลายเซ็นดิจิทัล Ed25519
            </p>
          </div>

          {!signingConfigured && (
            <div className="p-4 bg-amber-50 border border-amber-300 rounded-xl flex items-start gap-3 text-xs text-amber-950">
              <ShieldAlert className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold">
                  ปิดการติดตั้งอัปเดตจริงไว้ชั่วคราว (ยังไม่ได้ตั้งค่ากุญแจตรวจสอบลายเซ็นรุ่นผลิตจริง)
                </div>
                <p className="text-amber-800">
                  เพื่อความปลอดภัยของฐานข้อมูลร้านค้า ระบบจะตรวจสอบความสมบูรณ์ของแพ็กเกจและลายเซ็นดิจิทัล Ed25519 จริงเท่านั้น หากยังไม่มีกุญแจสาธารณะที่เชื่อถือได้ ระบบจะปฏิเสธการติดตั้งจริงและไม่จำลองผลสำเร็จ
                </p>
              </div>
            </div>
          )}

          {/* Version & Release Notes Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="text-xs text-slate-500">เวอร์ชันปัจจุบัน</div>
              <div className="text-lg font-bold font-mono text-slate-900 mt-1">
                MiniTax Lite V{MINITAX_APP_VERSION}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Schema ฐานข้อมูล v{MINITAX_SCHEMA_VERSION}
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="text-xs text-slate-500">เวอร์ชันใหม่</div>
              <div className="text-lg font-bold font-mono text-slate-900 mt-1">
                {githubRelease?.latestVersion
                  ? `V${githubRelease.latestVersion}`
                  : zipVerification?.manifest?.targetApplicationVersion
                  ? `V${zipVerification.manifest.targetApplicationVersion}`
                  : 'รอตรวจสอบ'}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {githubRelease?.hasNewerVersion
                  ? 'พบเวอร์ชันใหม่ที่พร้อมให้ตรวจสอบ'
                  : githubRelease?.ok
                  ? 'ใช้งานเวอร์ชันล่าสุดแล้ว'
                  : 'ตรวจสอบจาก GitHub Releases หรือไฟล์ ZIP'}
              </div>
            </div>

            <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl">
              <div className="text-xs text-slate-500">รายละเอียดการอัปเดต</div>
              <div className="text-xs text-slate-700 mt-1 leading-relaxed line-clamp-3">
                {zipVerification?.manifest?.releaseNotesTh ||
                  githubRelease?.releaseNotesTh ||
                  'รองรับเลขที่สัญญา, การพิมพ์ 9 รูปแบบ (แนะนำ A4 แนวตั้ง ต้นฉบับบน / สำเนาล่าง), ชุดบำรุงรักษา SAM-DEV V1.3 และความปลอดภัยการสำรองข้อมูล'}
              </div>
            </div>
          </div>

          {/* Primary Actions: Check Online (GitHub Releases) + Select Local Update ZIP */}
          <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                disabled={checkingGithub}
                onClick={() => void handleCheckGithubRelease()}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-400 text-white rounded-xl text-xs font-bold"
              >
                <Globe className="w-4 h-4" />
                {checkingGithub ? 'กำลังตรวจสอบ...' : 'ตรวจสอบและอัปเดต'}
              </button>

              <input
                ref={updateInputRef}
                type="file"
                accept=".zip"
                onChange={(e) => void handleSelectUpdatePackage(e)}
                className="hidden"
              />
              <button
                type="button"
                onClick={() => updateInputRef.current?.click()}
                className="inline-flex items-center gap-2 px-4 py-2.5 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-xl text-xs font-bold"
              >
                <Upload className="w-4 h-4" />
                เลือกไฟล์อัปเดต ZIP
              </button>
            </div>

            {githubRelease && (
              <div
                className={`p-3.5 rounded-lg border text-xs ${
                  githubRelease.ok
                    ? 'bg-white border-slate-200 text-slate-800'
                    : 'bg-amber-50 border-amber-200 text-amber-900'
                }`}
              >
                <div className="font-bold">
                  แหล่งตรวจสอบ: {githubRelease.repo}
                </div>
                {githubRelease.errorTh ? (
                  <p className="mt-1">{githubRelease.errorTh}</p>
                ) : (
                  <p className="mt-1">
                    พบ Release: {githubRelease.releaseName} (V{githubRelease.latestVersion}){' '}
                    {githubRelease.updateZipName ? `· ไฟล์แพ็กเกจ: ${githubRelease.updateZipName}` : ''}
                  </p>
                )}
              </div>
            )}

            {selectedUpdateFile && zipVerification && (
              <div
                className={`p-4 rounded-xl border text-xs space-y-2 ${
                  zipVerification.valid
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-950'
                    : 'bg-rose-50 border-rose-300 text-rose-950'
                }`}
              >
                <div className="font-bold flex items-center gap-2">
                  {zipVerification.valid ? (
                    <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  ) : (
                    <AlertTriangle className="w-4 h-4 text-rose-600" />
                  )}
                  <span>
                    ไฟล์ที่เลือก: {selectedUpdateFile} (SHA-256: {zipVerification.packageSha256.slice(0, 16)}...)
                  </span>
                </div>

                {zipVerification.errors.length > 0 ? (
                  <ul className="list-disc pl-5 space-y-0.5 text-rose-800">
                    {zipVerification.errors.map((err, i) => (
                      <li key={i}>{err}</li>
                    ))}
                  </ul>
                ) : (
                  <div className="space-y-2">
                    <p>
                      ผ่านการตรวจสอบ SHA-256 และลายเซ็นดิจิทัล Ed25519 (เป้าหมาย V
                      {zipVerification.manifest?.targetApplicationVersion})
                    </p>
                    <p className="text-emerald-800">
                      พร้อมสำหรับโปรแกรมติดตั้งแยก (System/MiniTaxUpdater.exe) โดยจะสำรองฐานข้อมูลก่อนอัปเดตอัตโนมัติ
                    </p>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Rollback Section */}
          <div className="border-t border-slate-100 pt-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
                <RotateCcw className="w-4 h-4 text-slate-600" />
                ย้อนกลับเวอร์ชัน (Rollback — เฉพาะไฟล์โปรแกรม ไม่ทับฐานข้อมูล)
              </h3>
            </div>

            {rollbackCandidates.length === 0 ? (
              <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-600">
                ยังไม่มีชุดสำรองโปรแกรมเวอร์ชันก่อนหน้าใน System/Recovery/ (จะถูกสร้างอัตโนมัติเมื่อมีการอัปเดตจริง)
              </div>
            ) : (
              <div className="space-y-2">
                {rollbackCandidates.map((cand) => (
                  <div
                    key={cand.id}
                    className="p-3 bg-slate-50 border border-slate-200 rounded-lg flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <span className="font-mono font-bold text-slate-900">V{cand.version}</span>{' '}
                      <span className="text-slate-500">
                        · สำรองเมื่อ {cand.backupDate.slice(0, 16).replace('T', ' ')}
                      </span>
                      <div className="text-[11px] text-slate-600 mt-0.5">
                        {cand.compatibilityMessageTh}
                      </div>
                    </div>
                    <button
                      type="button"
                      disabled={!cand.compatibleWithCurrentDb}
                      className="px-3 py-1.5 bg-white border border-slate-300 disabled:opacity-50 rounded-lg font-semibold text-slate-700"
                    >
                      ย้อนกลับไปยัง V{cand.version}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Update History */}
          <div className="border-t border-slate-100 pt-4 space-y-2">
            <h3 className="text-xs font-bold text-slate-800">ประวัติการอัปเดต</h3>
            {updateHistory.length === 0 ? (
              <div className="text-xs text-slate-500">ยังไม่มีประวัติการอัปเดตในเครื่องนี้</div>
            ) : (
              <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                {updateHistory.slice(0, 8).map((item) => (
                  <div key={item.id} className="p-2.5 flex items-center justify-between gap-2">
                    <div>
                      <span className="font-mono font-bold">{item.packageName}</span>{' '}
                      <span className="text-slate-500">
                        ({item.fromVersion} → {item.toVersion})
                      </span>
                      <div className="text-slate-600 mt-0.5">{item.messageTh}</div>
                    </div>
                    <span className="font-mono text-slate-400 shrink-0">
                      {item.executedAt.slice(0, 16).replace('T', ' ')}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {/* =====================================================================
          GROUP 5 — ตั้งค่าขั้นสูง (Collapsed by default)
         ===================================================================== */}
      {safeSection === 'DATABASE' && (
        <div
          data-testid="settings-panel-DATABASE"
          className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden"
        >
          <button
            type="button"
            onClick={() => setIsAdvancedExpanded(!isAdvancedExpanded)}
            className="w-full px-6 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition-colors"
          >
            <div>
              <h2 className="text-base font-bold text-slate-900">
                ตั้งค่าขั้นสูง (สำหรับผู้ดูแลระบบ / ตรวจสอบสุขภาพระบบ)
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                ตรวจสุขภาพระบบ แหล่งอัปเดต GitHub ที่เชื่อถือได้ ความสมบูรณ์ฐานข้อมูล และรีสตาร์ทโปรแกรม
              </p>
            </div>
            {isAdvancedExpanded ? (
              <ChevronUp className="w-5 h-5 text-slate-500" />
            ) : (
              <ChevronDown className="w-5 h-5 text-slate-500" />
            )}
          </button>

          {isAdvancedExpanded && (
            <div className="p-6 border-t border-slate-200 space-y-6 bg-slate-50/40">
              {/* System Health Check Diagnostics */}
              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Activity className="w-4 h-4 text-blue-600" />
                    <span className="text-xs font-bold text-slate-900">
                      ผลการตรวจสุขภาพระบบ (System Health Check)
                    </span>
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className={`px-2.5 py-1 rounded-md text-xs font-bold ${
                        healthReport.overallStatus === 'HEALTHY'
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : healthReport.overallStatus === 'NEEDS_CHECK'
                          ? 'bg-amber-50 text-amber-700 border border-amber-200'
                          : 'bg-rose-50 text-rose-700 border border-rose-200'
                      }`}
                    >
                      {healthReport.overallLabelTh}
                    </span>
                    {onRefreshHealth && (
                      <button
                        type="button"
                        onClick={onRefreshHealth}
                        className="px-2.5 py-1 bg-slate-100 hover:bg-slate-200 rounded-md text-xs font-semibold text-slate-700"
                      >
                        ตรวจสุขภาพอีกครั้ง
                      </button>
                    )}
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="text-slate-500">ตำแหน่งฐานข้อมูล</div>
                    <div className="font-mono font-bold text-slate-900 mt-0.5 truncate">
                      {healthReport.databaseLocation}
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="text-slate-500">เวอร์ชัน / Schema</div>
                    <div className="font-mono font-bold text-slate-900 mt-0.5">
                      V{healthReport.applicationVersion} (Schema v{healthReport.schemaVersion})
                    </div>
                  </div>
                  <div className="p-3 bg-slate-50 rounded-lg border border-slate-200">
                    <div className="text-slate-500">ข้อมูลในระบบ</div>
                    <div className="font-semibold text-slate-900 mt-0.5">
                      บิล {documents.length} • ลูกค้า {customers.length} • ภาษีซื้อ{' '}
                      {purchaseVatRecords.length}
                    </div>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => setShowHealthTechDetails((v) => !v)}
                  className="text-xs font-semibold text-blue-600 hover:underline"
                >
                  {showHealthTechDetails
                    ? 'ซ่อนรายละเอียดเชิงเทคนิค'
                    : 'ดูรายละเอียดการตรวจสอบเชิงเทคนิค'}
                </button>

                {showHealthTechDetails && (
                  <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg text-xs">
                    {healthReport.items.map((it) => (
                      <div key={it.id} className="p-2.5 flex items-center justify-between gap-3">
                        <div>
                          <div className="font-semibold text-slate-800">{it.labelTh}</div>
                          <div className="text-slate-600">{it.detailTh}</div>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded font-semibold shrink-0 ${
                            it.status === 'HEALTHY'
                              ? 'bg-emerald-50 text-emerald-700'
                              : it.status === 'NEEDS_CHECK'
                              ? 'bg-amber-50 text-amber-700'
                              : 'bg-rose-50 text-rose-700'
                          }`}
                        >
                          {it.status === 'HEALTHY'
                            ? 'ปกติ'
                            : it.status === 'NEEDS_CHECK'
                            ? 'ตรวจสอบ'
                            : 'ผิดพลาด'}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Configurable Trusted GitHub Repository */}
              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  แหล่งตรวจสอบ GitHub Releases ที่เชื่อถือได้ (Trusted Repository)
                </div>
                <p className="text-[11px] text-slate-500">
                  ใช้เฉพาะสำหรับค้นหารุ่น Release อย่างเป็นทางการ การเปลี่ยนชื่อ Repository จะไม่ยกเว้นการตรวจสอบลายเซ็นดิจิทัล Ed25519
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    type="text"
                    value={repoInput}
                    onChange={(e) => setRepoInput(e.target.value)}
                    placeholder="owner/repository"
                    className="flex-1 min-w-[240px] px-3 py-2 border border-slate-300 rounded-lg text-xs font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleSaveTrustedRepo}
                    className="px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold"
                  >
                    บันทึก Repository
                  </button>
                </div>
                {repoError && <p className="text-xs text-rose-600">{repoError}</p>}
              </div>

              {/* Safe Restart & Integrity Tools */}
              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-3">
                <div className="text-xs font-bold text-slate-800">
                  เครื่องมือบำรุงรักษาฐานข้อมูลและรีสตาร์ทโปรแกรม
                </div>
                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await onReconcileSequences();
                        const res = await onRunIntegrityCheck();
                        setDiagnosticResult(res.messageTh);
                      } catch (err) {
                        setDiagnosticResult(
                          err instanceof Error ? err.message : 'ตรวจสอบฐานข้อมูลไม่สำเร็จ'
                        );
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-slate-900 hover:bg-slate-800 text-white rounded-lg text-xs font-semibold"
                  >
                    <Wrench className="w-3.5 h-3.5" />
                    ตรวจสอบความสมบูรณ์ฐานข้อมูลและซิงค์เลขรันเอกสาร
                  </button>

                  {onRestartApp && (
                    <button
                      type="button"
                      onClick={async () => {
                        const msg = await onRestartApp();
                        if (msg) setRestartNotice(msg);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 rounded-lg text-xs font-semibold"
                    >
                      <Power className="w-3.5 h-3.5" />
                      รีสตาร์ทโปรแกรม MiniTax
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={async () => {
                      await onClearAllData();
                      setDiagnosticResult(
                        'ล้างข้อมูลทั้งหมดในระบบเรียบร้อยแล้ว (เริ่มนับเลขที่เอกสารใหม่ตั้งแต่ 0)'
                      );
                      showSavedToast('ล้างข้อมูลทั้งหมดเรียบร้อยแล้ว');
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-semibold"
                  >
                    ล้างข้อมูลทั้งหมด
                  </button>
                </div>

                {diagnosticResult && (
                  <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-800 rounded-lg text-xs font-medium">
                    {diagnosticResult}
                  </div>
                )}

                {restartNotice && (
                  <div className="p-3 bg-blue-50 border border-blue-200 text-blue-900 rounded-lg text-xs font-medium">
                    {restartNotice}
                  </div>
                )}
              </div>

              {/* Audit History (Recent 10 logs) */}
              <div className="p-4 bg-white border border-slate-200 rounded-xl space-y-2">
                <div className="text-xs font-bold text-slate-800">
                  ประวัติการทำงานของระบบล่าสุด (Audit History)
                </div>
                <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 text-xs">
                  {auditLogs.slice(0, 10).map((log) => (
                    <div key={log.id} className="py-2 flex items-center justify-between gap-2">
                      <span className="text-slate-700">{log.details}</span>
                      <span className="text-slate-400 font-mono shrink-0">
                        {log.timestamp.slice(0, 16).replace('T', ' ')}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Section: จัดการลูกค้า (Isolated — zero product tabs) */}
      {safeSection === 'CUSTOMERS' &&
        onSaveCustomer &&
        onDeleteCustomer &&
        onMergeCustomers && (
          <div
            data-testid="settings-panel-CUSTOMERS"
            className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs"
          >
            <CustomerManagementPanel
              key="settings-customers"
              customers={customers}
              onSaveCustomer={onSaveCustomer}
              onDeleteCustomer={onDeleteCustomer}
              onMergeCustomers={onMergeCustomers}
            />
          </div>
        )}

      {/* Section: จัดการสินค้าและแบรนด์ (Isolated — 7 separated product tabs, zero customer tabs) */}
      {safeSection === 'PRODUCTS_BRANDS' &&
        onSaveSuggestion &&
        onRenameSuggestion &&
        onDeleteSuggestion &&
        onMergeSuggestions && (
          <div
            data-testid="settings-panel-PRODUCTS_BRANDS"
            className="bg-white border border-slate-200 rounded-xl p-6 shadow-xs"
          >
            <ProductMasterManagementPanel
              key="settings-products-brands"
              suggestions={masterSuggestions}
              onSaveSuggestion={onSaveSuggestion}
              onRenameSuggestion={onRenameSuggestion}
              onDeleteSuggestion={onDeleteSuggestion}
              onMergeSuggestions={onMergeSuggestions}
            />
          </div>
        )}
    </div>
  );
};
