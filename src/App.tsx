import React, { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  FilePlus2,
  History,
  FileSpreadsheet,
  Users,
  BarChart3,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  Smartphone,
  Sun,
  Moon,
  Database,
  Wand2,
} from 'lucide-react';
import { repository } from './repositories/browserRepository';
import {
  AuditLogRecord,
  BackupHistoryItem,
  Customer,
  DatabaseProfileInfo,
  FinancialDocument,
  PurchaseVatRecord,
  SequenceRecord,
  ShopSettings,
  UpdateHistoryItem,
} from './types/minitax';
import { DashboardView } from './components/DashboardView';
import { DocumentIssuanceView } from './components/DocumentIssuanceView';
import { DocumentHistoryView } from './components/DocumentHistoryView';
import { PurchaseVatView } from './components/PurchaseVatView';
import { CustomerManagementView } from './components/CustomerManagementView';
import { ReportsAndTaxView } from './components/ReportsAndTaxView';
import { SettingsView } from './components/SettingsView';
import { A4DocumentPreviewModal } from './components/A4DocumentPreviewModal';
import { FirstTimeSetupWizard } from './components/FirstTimeSetupWizard';

export type PrimaryMenuId =
  | '01_DASHBOARD'
  | '02_ISSUE_DOC'
  | '03_DOC_HISTORY'
  | '04_PURCHASE_VAT'
  | '05_CUSTOMERS'
  | '06_REPORTS_TAX'
  | '07_SETTINGS';

const PRIMARY_NAVIGATION: Array<{
  id: PrimaryMenuId;
  label: string;
  subtitle: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    id: '01_DASHBOARD',
    label: '1. ภาพรวมและสถิติ',
    subtitle: 'Dashboard & VAT Summary',
    icon: LayoutDashboard,
  },
  {
    id: '02_ISSUE_DOC',
    label: '2. ออกเอกสารใหม่',
    subtitle: 'ใบกำกับภาษี / ใบเสร็จรับเงิน',
    icon: FilePlus2,
  },
  {
    id: '03_DOC_HISTORY',
    label: '3. ประวัติเอกสาร',
    subtitle: 'ค้นหาเอกสาร & IMEI ย้อนหลัง',
    icon: History,
  },
  {
    id: '04_PURCHASE_VAT',
    label: '4. บันทึกภาษีซื้อ',
    subtitle: 'บันทึกใบกำกับภาษีซื้อ',
    icon: FileSpreadsheet,
  },
  {
    id: '05_CUSTOMERS',
    label: '5. ข้อมูลลูกค้า',
    subtitle: 'ทะเบียนลูกค้าและประวัติซื้อ',
    icon: Users,
  },
  {
    id: '06_REPORTS_TAX',
    label: '6. รายงานและภาษี',
    subtitle: 'รายงาน 17 แบบ & ชุดส่งบัญชี',
    icon: BarChart3,
  },
  {
    id: '07_SETTINGS',
    label: '7. ตั้งค่าโปรแกรม',
    subtitle: 'ร้านค้า ฐานข้อมูล สำรอง & อัปเดต',
    icon: Settings,
  },
];

export default function App() {
  const [activeMenu, setActiveMenu] = useState<PrimaryMenuId>('01_DASHBOARD');
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const [settings, setSettings] = useState<ShopSettings>(() => repository.getSettings());
  const [customers, setCustomers] = useState<Customer[]>(() => repository.getCustomers());
  const [documents, setDocuments] = useState<FinancialDocument[]>(() => repository.getDocuments());
  const [purchaseVatRecords, setPurchaseVatRecords] = useState<PurchaseVatRecord[]>(() =>
    repository.getPurchaseVatRecords()
  );
  const [sequences, setSequences] = useState<SequenceRecord[]>(() => repository.getSequences());
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>(() => repository.getAuditLogs());
  const [profiles, setProfiles] = useState<DatabaseProfileInfo[]>(() => repository.getProfiles());
  const [activeProfile, setActiveProfile] = useState<DatabaseProfileInfo>(() =>
    repository.getActiveProfile()
  );
  const [backupHistory, setBackupHistory] = useState<BackupHistoryItem[]>(() =>
    repository.getBackupHistory()
  );
  const [updateHistory, setUpdateHistory] = useState<UpdateHistoryItem[]>(() =>
    repository.getUpdateHistory()
  );

  // Modal states
  const [previewDocState, setPreviewDocState] = useState<{
    doc: FinancialDocument;
    copyMode: 'ORIGINAL' | 'COPY';
  } | null>(null);

  const [showSetupWizard, setShowSetupWizard] = useState<boolean>(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') return false;
    if (params.get('wizard') === '1') return true;
    return !repository.getSettings().firstTimeSetupCompleted;
  });

  // Related document creation context (e.g. Follow-up Receipt or Credit Note)
  const [relationContext, setRelationContext] = useState<{
    mode: 'FOLLOW_UP_RECEIPT' | 'CREDIT_NOTE' | 'REPLACE_STAX_WITH_TAX';
    sourceDocument: FinancialDocument;
  } | null>(null);

  const refreshAllState = () => {
    setSettings(repository.getSettings());
    setCustomers(repository.getCustomers());
    setDocuments(repository.getDocuments());
    setPurchaseVatRecords(repository.getPurchaseVatRecords());
    setSequences(repository.getSequences());
    setAuditLogs(repository.getAuditLogs());
    setProfiles(repository.getProfiles());
    setActiveProfile(repository.getActiveProfile());
    setBackupHistory(repository.getBackupHistory());
    setUpdateHistory(repository.getUpdateHistory());
  };

  // Sync dark mode class on <html>
  useEffect(() => {
    const root = window.document.documentElement;
    if (settings.theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [settings.theme]);

  const handleSaveSettings = (partial: Partial<ShopSettings>) => {
    repository.saveSettings(partial);
    refreshAllState();
  };

  const handleToggleTheme = () => {
    const nextTheme = settings.theme === 'dark' ? 'light' : 'dark';
    handleSaveSettings({ theme: nextTheme });
  };

  const envMode = repository.getEnvironmentMode();

  return (
    <div className="min-h-screen flex bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100">
      {/* Left Desktop Navigation Sidebar ( exactement 7 primary menus ) */}
      <aside
        aria-label="เมนูหลักของโปรแกรม"
        className={`no-print flex flex-col justify-between bg-slate-900 text-slate-100 border-r border-slate-800 shrink-0 transition-all ${
          sidebarCollapsed ? 'w-20' : 'w-68'
        }`}
      >
        <div>
          {/* Brand Header */}
          <div className="flex items-center justify-between px-4 py-4 border-b border-slate-800">
            <div className="flex items-center gap-2.5 overflow-hidden">
              <div className="w-9 h-9 rounded-lg bg-blue-600 flex items-center justify-center shrink-0">
                <Smartphone className="w-5 h-5 text-white" />
              </div>
              {!sidebarCollapsed && (
                <div className="truncate">
                  <div className="text-sm font-bold tracking-tight text-white">MiniTax Lite</div>
                  <div className="text-[11px] text-slate-400 truncate">
                    V1.0 — Mobile Shop Edition
                  </div>
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => setSidebarCollapsed((c) => !c)}
              aria-label={sidebarCollapsed ? 'ขยายแถบเมนูด้านข้าง' : 'ย่อแถบเมนูด้านข้าง'}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg"
            >
              {sidebarCollapsed ? (
                <PanelLeftOpen className="w-4 h-4" />
              ) : (
                <PanelLeftClose className="w-4 h-4" />
              )}
            </button>
          </div>

          {/* Active Database Profile Indicator */}
          {!sidebarCollapsed && (
            <div className="px-4 py-3 bg-slate-950/60 border-b border-slate-800/80 text-xs">
              <div className="flex items-center gap-1.5 text-slate-400">
                <Database className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                <span className="truncate">โปรไฟล์: {activeProfile.name}</span>
              </div>
              <div className="text-[11px] text-slate-500 font-mono truncate mt-0.5">
                {activeProfile.dbFilename} · Schema v{activeProfile.schemaVersion}
              </div>
            </div>
          )}

          {/* 7 Primary Navigation Items */}
          <nav className="p-2.5 space-y-1">
            {PRIMARY_NAVIGATION.map((item) => {
              const Icon = item.icon;
              const isActive = activeMenu === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveMenu(item.id)}
                  className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-left transition-colors ${
                    isActive
                      ? 'bg-blue-600 text-white font-semibold'
                      : 'text-slate-300 hover:bg-slate-800/70 hover:text-white'
                  }`}
                >
                  <Icon className="w-5 h-5 shrink-0" />
                  {!sidebarCollapsed && (
                    <div className="truncate">
                      <div className="text-xs leading-tight truncate">{item.label}</div>
                      <div
                        className={`text-[10px] truncate ${
                          isActive ? 'text-blue-100' : 'text-slate-400'
                        }`}
                      >
                        {item.subtitle}
                      </div>
                    </div>
                  )}
                </button>
              );
            })}
          </nav>
        </div>

        {/* Sidebar Footer */}
        <div className="p-3 border-t border-slate-800 text-[11px] text-slate-400 space-y-2">
          {!sidebarCollapsed && (
            <>
              <button
                type="button"
                onClick={() => setShowSetupWizard(true)}
                className="w-full flex items-center justify-center gap-1.5 px-3 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 rounded-lg font-medium transition-colors"
              >
                <Wand2 className="w-3.5 h-3.5 text-blue-400" />
                ตั้งค่าร้านค้า 7 ขั้นตอน
              </button>
              <div className="text-center text-[10px] text-slate-500">
                MiniTax Lite V1.0 — Mobile Shop Edition
              </div>
            </>
          )}
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract */}
        <header className="no-print flex items-center justify-between gap-8 px-6 py-3.5 bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-3 min-w-0">
            <span className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
              {settings.shopName}
            </span>
            <span className="text-xs text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 font-mono whitespace-nowrap">
              เลขผู้เสียภาษี: {settings.taxId}
            </span>
            <span className="text-xs text-slate-400" aria-hidden="true">
              ·
            </span>
            <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              { envMode === 'DEVELOPMENT_BROWSER'
                ? 'โหมดตัวอย่างบนเบราว์เซอร์ (Development Preview • LocalStorage Adapter)'
                : 'Windows Desktop Production (SQLite: minitax.db)' }
            </span>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={
                settings.theme === 'dark' ? 'สลับเป็นโหมดสว่าง' : 'สลับเป็นโหมดมืด'
              }
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors whitespace-nowrap"
            >
              {settings.theme === 'dark' ? (
                <>
                  <Sun className="w-3.5 h-3.5 text-amber-400" />
                  โหมดสว่าง
                </>
              ) : (
                <>
                  <Moon className="w-3.5 h-3.5 text-slate-600" />
                  โหมดมืด
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => {
                setRelationContext(null);
                setActiveMenu('02_ISSUE_DOC');
              }}
              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg transition-colors whitespace-nowrap"
            >
              <FilePlus2 className="w-3.5 h-3.5" />
              ออกเอกสารใหม่
            </button>
          </div>
        </header>

        {/* Main Workspace Canvas */}
        <main className="flex-1 p-6 max-w-7xl w-full mx-auto">
          {activeMenu === '01_DASHBOARD' && (
            <DashboardView
              settings={settings}
              documents={documents}
              purchaseVatRecords={purchaseVatRecords}
              customers={customers}
              onNavigateToIssueDoc={() => {
                setRelationContext(null);
                setActiveMenu('02_ISSUE_DOC');
              }}
              onSelectDocumentForPreview={(doc) =>
                setPreviewDocState({ doc, copyMode: 'ORIGINAL' })
              }
            />
          )}

          {activeMenu === '02_ISSUE_DOC' && (
            <DocumentIssuanceView
              settings={settings}
              customers={customers}
              existingDocuments={documents}
              initialRelationContext={relationContext}
              onClearRelationContext={() => setRelationContext(null)}
              onSaveCustomer={(c) => {
                const saved = repository.saveCustomer(c);
                refreshAllState();
                return saved;
              }}
              onSaveDraft={(d) => {
                const saved = repository.saveDraftDocument(d);
                refreshAllState();
                return saved;
              }}
              onIssueDocument={(docPayload, openPrintAfter) => {
                const issued = repository.issueDocument(docPayload);
                refreshAllState();
                if (openPrintAfter) {
                  setPreviewDocState({ doc: issued, copyMode: 'ORIGINAL' });
                }
                return issued;
              }}
              onPreviewDocument={(doc) =>
                setPreviewDocState({ doc, copyMode: 'ORIGINAL' })
              }
            />
          )}

          {activeMenu === '03_DOC_HISTORY' && (
            <DocumentHistoryView
              settings={settings}
              documents={documents}
              auditLogs={auditLogs}
              onPreviewDocument={(doc, copyMode = 'ORIGINAL') =>
                setPreviewDocState({ doc, copyMode })
              }
              onCancelDocument={(docId, reason) => {
                repository.cancelDocument(docId, reason);
                refreshAllState();
              }}
              onCreateRelatedDocument={(mode, sourceDocument) => {
                setRelationContext({ mode, sourceDocument });
                setActiveMenu('02_ISSUE_DOC');
              }}
            />
          )}

          {activeMenu === '04_PURCHASE_VAT' && (
            <PurchaseVatView
              settings={settings}
              records={purchaseVatRecords}
              onSaveRecord={(rec) => {
                const saved = repository.savePurchaseVatRecord(rec);
                refreshAllState();
                return saved;
              }}
            />
          )}

          {activeMenu === '05_CUSTOMERS' && (
            <CustomerManagementView
              customers={customers}
              documents={documents}
              onSaveCustomer={(cust) => {
                const saved = repository.saveCustomer(cust);
                refreshAllState();
                return saved;
              }}
              onPreviewDocument={(doc) =>
                setPreviewDocState({ doc, copyMode: 'ORIGINAL' })
              }
            />
          )}

          {activeMenu === '06_REPORTS_TAX' && (
            <ReportsAndTaxView
              settings={settings}
              documents={documents}
              purchaseVatRecords={purchaseVatRecords}
            />
          )}

          {activeMenu === '07_SETTINGS' && (
            <SettingsView
              settings={settings}
              profiles={profiles}
              activeProfile={activeProfile}
              sequences={sequences}
              backupHistory={backupHistory}
              updateHistory={updateHistory}
              onSaveSettings={handleSaveSettings}
              onSwitchProfile={(profileId) => {
                repository.switchProfile(profileId);
                refreshAllState();
              }}
              onCreateProfile={(name, shopName) => {
                repository.createProfile(name, shopName);
                refreshAllState();
              }}
              onRunIntegrityCheck={() => {
                const res = repository.runIntegrityCheck();
                refreshAllState();
                return res;
              }}
              onReconcileSequences={() => {
                repository.reconcileSequences();
                refreshAllState();
              }}
              onCreateBackup={(trigger, protect) => {
                const item = repository.createBackup(trigger, protect);
                refreshAllState();
                return item;
              }}
              onToggleBackupProtection={(id) => {
                repository.toggleBackupProtection(id);
                refreshAllState();
              }}
              onExportFullJsonState={() => repository.exportFullJsonState()}
              onImportFullJsonState={(json, mode, newName) => {
                repository.importFullJsonState(json, mode, newName);
                refreshAllState();
              }}
              onRecordUpdateAttempt={(item) => {
                repository.recordUpdateAttempt(item);
                refreshAllState();
              }}
              onOpenSetupWizard={() => setShowSetupWizard(true)}
            />
          )}
        </main>

        {/* Quiet Application Footer */}
        <footer className="no-print px-6 py-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-500 flex flex-wrap items-center justify-between gap-2">
          <span>MiniTax Lite V1.0 — Mobile Shop Edition</span>
          <span>
            ระบบออกใบกำกับภาษีและจัดการภาษีสำหรับร้านโทรศัพท์มือถือ · ฐานข้อมูล:{' '}
            {activeProfile.dbPath}
          </span>
        </footer>
      </div>

      {/* First-Time Setup Wizard Modal */}
      {showSetupWizard && (
        <FirstTimeSetupWizard
          initialSettings={settings}
          onComplete={(updated) => {
            handleSaveSettings(updated);
            setShowSetupWizard(false);
          }}
          onClose={() => setShowSetupWizard(false)}
        />
      )}

      {/* A4 Document Print & Preview Modal */}
      {previewDocState && (
        <A4DocumentPreviewModal
          document={previewDocState.doc}
          settings={settings}
          initialCopyMode={previewDocState.copyMode}
          onClose={() => setPreviewDocState(null)}
        />
      )}
    </div>
  );
}
