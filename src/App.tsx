import React, { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import {
  Home,
  FilePlus2,
  History,
  BarChart3,
  Settings,
} from 'lucide-react';
import {
  AppShell,
  LoadingState,
  Notification,
  Sidebar,
} from './components/ui/DesignSystem';
import {
  AuditLogRecord,
  BackupHistoryItem,
  BulkDocumentActionResult,
  Customer,
  DocumentAuditAction,
  DocumentEditOptions,
  FinancialDocument,
  MasterSuggestion,
  PrintLayoutMode,
  PurchaseVatRecord,
  ReplaceDocumentOptions,
  RollbackCandidate,
  SaveSuggestionInput,
  ShopSettings,
  SuggestionMutationResult,
  SystemHealthReport,
  UpdateHistoryItem
} from './types/minitax';
import { THAI_FEEDBACK_MESSAGES } from './utils/masterData';
import { DEFAULT_SHOP_SETTINGS, repository } from './repositories/browserRepository';
import {
  createElectronRepository,
  getElectronBridge,
  isElectronDesktop
} from './repositories/electronRepository';
import { evaluateSystemHealth, MINITAX_APP_VERSION, MINITAX_SCHEMA_VERSION } from './utils/maintenance';
import { DashboardView } from './components/DashboardView';
import type { RelatedDocumentMode } from './components/DocumentIssuanceView';
import {
  ToastItem,
  ToastNotificationContainer,
  ToastVariant
} from './components/ToastNotification';
import { UnsavedExitConfirmationDialog } from './components/ConfirmationDialog';
import { DEFAULT_PRINT_LAYOUT } from './utils/printLayout';

const DocumentIssuanceView = React.lazy(() =>
  import('./components/DocumentIssuanceView').then((m) => ({ default: m.DocumentIssuanceView }))
);
const DocumentHistoryView = React.lazy(() =>
  import('./components/DocumentHistoryView').then((m) => ({ default: m.DocumentHistoryView }))
);
const ReportsAndTaxView = React.lazy(() =>
  import('./components/ReportsAndTaxView').then((m) => ({ default: m.ReportsAndTaxView }))
);
const SettingsView = React.lazy(() =>
  import('./components/SettingsView').then((m) => ({ default: m.SettingsView }))
);
const A4DocumentPreviewModal = React.lazy(() =>
  import('./components/A4DocumentPreviewModal').then((m) => ({ default: m.A4DocumentPreviewModal }))
);
const FirstTimeSetupWizard = React.lazy(() =>
  import('./components/FirstTimeSetupWizard').then((m) => ({ default: m.FirstTimeSetupWizard }))
);

function LazyViewFallback() {
  return <LoadingState label="กำลังโหลดหน้าจอ..." />;
}

export type MainMenuTab =
  | 'HOME'
  | 'ISSUE_BILL'
  | 'HISTORY'
  | 'REPORTS'
  | 'SETTINGS';

export function App() {
  const electronMode = isElectronDesktop();
  const [activeTab, setActiveTab] = useState<MainMenuTab>('HOME');
  const [isElectronLoading, setIsElectronLoading] = useState<boolean>(electronMode);
  const [desktopDbError, setDesktopDbError] = useState<string | null>(null);

  const [settings, setSettings] = useState<ShopSettings>(() =>
    electronMode
      ? { ...DEFAULT_SHOP_SETTINGS, firstTimeSetupCompleted: true }
      : repository.getSettings()
  );
  const [customers, setCustomers] = useState<Customer[]>(() =>
    electronMode ? [] : repository.getCustomers()
  );
  const [masterSuggestions, setMasterSuggestions] = useState<MasterSuggestion[]>(() =>
    electronMode ? [] : repository.getMasterSuggestions()
  );
  const [documents, setDocuments] = useState<FinancialDocument[]>(() =>
    electronMode ? [] : repository.getDocuments()
  );
  const [purchaseVatRecords, setPurchaseVatRecords] = useState<PurchaseVatRecord[]>(() =>
    electronMode ? [] : repository.getPurchaseVatRecords()
  );
  const [auditLogs, setAuditLogs] = useState<AuditLogRecord[]>(() =>
    electronMode ? [] : repository.getAuditLogs()
  );
  const [backupHistory, setBackupHistory] = useState<BackupHistoryItem[]>(() =>
    electronMode ? [] : repository.getBackupHistory()
  );
  const [updateHistory, setUpdateHistory] = useState<UpdateHistoryItem[]>(() =>
    electronMode ? [] : repository.getUpdateHistory()
  );
  const [rollbackCandidates, setRollbackCandidates] = useState<RollbackCandidate[]>(() =>
    electronMode ? [] : repository.getRollbackCandidates()
  );
  const [healthReport, setHealthReport] = useState<SystemHealthReport>(() =>
    electronMode
      ? evaluateSystemHealth({
          applicationVersion: MINITAX_APP_VERSION,
          schemaVersion: MINITAX_SCHEMA_VERSION,
          databaseLocation: 'MiniTax/Data/minitax.db',
          databaseAccessible: false,
          integrityOk: true,
          integrityMessageTh: 'กำลังเชื่อมต่อฐานข้อมูล SQLite...',
          availableDiskSpaceBytes: null,
          documents: [],
          backupHistory: [],
          autoBackupEnabled: true,
          pendingRecovery: false,
          recentErrorsCount: 0,
          missingPdfCount: 0
        })
      : repository.getHealthReport()
  );

  const [previewState, setPreviewState] = useState<{
    documents: FinancialDocument[];
    initialLayout?: PrintLayoutMode;
    initialCopyMode?: 'ORIGINAL' | 'COPY';
  } | null>(null);
  const [relationContext, setRelationContext] = useState<{
    mode: RelatedDocumentMode;
    sourceDocument: FinancialDocument;
  } | null>(null);

  // Dirty-form navigation protection state for ISSUE_BILL
  const [isIssueFormDirty, setIsIssueFormDirty] = useState(false);
  const [pendingNavTab, setPendingNavTab] = useState<MainMenuTab | null>(null);

  // Toast Notification Queue
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const dismissToast = useCallback((id: string) => {
    if (toastTimersRef.current[id]) {
      clearTimeout(toastTimersRef.current[id]);
      delete toastTimersRef.current[id];
    }
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (
      toast: { variant: ToastVariant; title: string; description?: string },
      autoCloseMs?: number
    ): string => {
      const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);

      const duration =
        autoCloseMs !== undefined
          ? autoCloseMs
          : toast.variant === 'loading'
          ? 0
          : toast.variant === 'error'
          ? 8000
          : 5500;

      if (duration > 0) {
        toastTimersRef.current[id] = setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
      return id;
    },
    [dismissToast]
  );

  const updateToast = useCallback(
    (
      id: string,
      patch: { variant: ToastVariant; title: string; description?: string },
      autoCloseMs?: number
    ) => {
      if (toastTimersRef.current[id]) {
        clearTimeout(toastTimersRef.current[id]);
        delete toastTimersRef.current[id];
      }
      setToasts((prev) =>
        prev.map((t) => (t.id === id ? { ...t, ...patch } : t))
      );

      const duration =
        autoCloseMs !== undefined
          ? autoCloseMs
          : patch.variant === 'loading'
          ? 0
          : patch.variant === 'error'
          ? 8000
          : 5500;

      if (duration > 0) {
        toastTimersRef.current[id] = setTimeout(() => {
          dismissToast(id);
        }, duration);
      }
    },
    [dismissToast]
  );

  useEffect(() => {
    return () => {
      Object.values(toastTimersRef.current).forEach((timer) => clearTimeout(timer));
    };
  }, []);

  // Warn before browser refresh / window close when ISSUE_BILL has unsaved edits
  useEffect(() => {
    if (activeTab !== 'ISSUE_BILL' || !isIssueFormDirty) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [activeTab, isIssueFormDirty]);

  const dashboardReadyReportedRef = useRef(false);
  const startupHealthLoadedRef = useRef(false);

  const reloadElectronState = useCallback(async (options?: { includeHealth?: boolean }) => {
    const electronRepo = createElectronRepository();
    const state = await electronRepo.loadInitialState();
    if (!state) {
      setDesktopDbError('ไม่สามารถเชื่อมต่อกระบวนการหลักของฐานข้อมูล SQLite ได้');
      setIsElectronLoading(false);
      return null;
    }
    if (state.dbError) {
      setDesktopDbError(state.dbError);
    } else {
      setDesktopDbError(null);
    }
    setSettings(state.settings);
    setCustomers(state.customers);
    setMasterSuggestions(state.masterSuggestions || []);
    setDocuments(state.documents);
    setPurchaseVatRecords(state.purchaseVatRecords);
    setAuditLogs(state.auditLogs);
    setBackupHistory(state.backupHistory || []);

    if (options?.includeHealth) {
      try {
        const [health, candidates] = await Promise.all([
          electronRepo.getHealthReport(),
          electronRepo.getRollbackCandidates()
        ]);
        if (health) {
          setHealthReport(health);
          startupHealthLoadedRef.current = true;
        }
        if (candidates) setRollbackCandidates(candidates);
      } catch {
        // ignore optional health refresh failure
      }
    }
    setIsElectronLoading(false);
    return state;
  }, []);

  const reloadCustomersOnly = useCallback(async () => {
    const list = await createElectronRepository().getCustomers();
    setCustomers(list);
  }, []);

  const reloadSuggestionsOnly = useCallback(async () => {
    const list = await createElectronRepository().getMasterSuggestions();
    setMasterSuggestions(list);
  }, []);

  const handleSettingsSectionActivated = useCallback(
    (section: string) => {
      if (!electronMode) return;
      if (section === 'CUSTOMERS' && customers.length === 0) {
        void reloadCustomersOnly();
      } else if (section === 'PRODUCTS_BRANDS' && masterSuggestions.length === 0) {
        void reloadSuggestionsOnly();
      }
    },
    [electronMode, customers.length, masterSuggestions.length, reloadCustomersOnly, reloadSuggestionsOnly]
  );

  const refreshState = () => {
    if (electronMode) {
      void reloadElectronState({ includeHealth: activeTab === 'SETTINGS' });
      return;
    }
    setSettings(repository.getSettings());
    setCustomers(repository.getCustomers());
    setMasterSuggestions(repository.getMasterSuggestions());
    setDocuments(repository.getDocuments());
    setPurchaseVatRecords(repository.getPurchaseVatRecords());
    setAuditLogs(repository.getAuditLogs());
    setBackupHistory(repository.getBackupHistory());
    setUpdateHistory(repository.getUpdateHistory());
    setRollbackCandidates(repository.getRollbackCandidates());
    setHealthReport(repository.getHealthReport());
  };

  // Fast 2-Phase Startup: critical snapshot first -> render Dashboard -> async full hydration + background backup
  useEffect(() => {
    if (electronMode) {
      let cancelled = false;
      let readyTimer: ReturnType<typeof setTimeout> | null = null;
      let hydrateTimer: ReturnType<typeof setTimeout> | null = null;
      let readyRaf: number | null = null;
      const electronRepo = createElectronRepository();

      void (async () => {
        const snapshot = await electronRepo.loadStartupSnapshot();
        if (cancelled) return;

        if (!snapshot) {
          setDesktopDbError('ไม่สามารถเชื่อมต่อกระบวนการหลักของฐานข้อมูล SQLite ได้');
          setIsElectronLoading(false);
          return;
        }
        if (snapshot.dbError) {
          setDesktopDbError(snapshot.dbError);
        } else {
          setDesktopDbError(null);
        }

        setSettings(snapshot.settings);
        setDocuments(snapshot.documents);
        setBackupHistory(snapshot.backupHistory || []);
        setIsElectronLoading(false);

        if (!dashboardReadyReportedRef.current) {
          dashboardReadyReportedRef.current = true;
          readyRaf = requestAnimationFrame(() => {
            readyTimer = setTimeout(() => {
              void electronRepo.reportDashboardReady();
            }, 0);
          });
        }

        if (snapshot.dbError) return;

        // Non-blocking background hydration + single-flight catch-up backup after dashboard is interactive
        hydrateTimer = setTimeout(() => {
          if (cancelled) return;
          void (async () => {
            const fullState = await reloadElectronState({ includeHealth: false });
            if (cancelled || !fullState || fullState.dbError) return;

            try {
              const candidates = await electronRepo.getRollbackCandidates();
              if (!cancelled && candidates) {
                setRollbackCandidates(candidates);
              }
            } catch {
              // ignore optional rollback candidate refresh
            }

            try {
              const maintenanceRes = await electronRepo.runBackgroundMaintenance();
              if (!cancelled && maintenanceRes?.ran) {
                await reloadElectronState({ includeHealth: false });
              }
            } catch {
              // ignore background maintenance error
            }
          })();
        }, 0);
      })();

      return () => {
        cancelled = true;
        if (readyRaf !== null) cancelAnimationFrame(readyRaf);
        if (readyTimer !== null) clearTimeout(readyTimer);
        if (hydrateTimer !== null) clearTimeout(hydrateTimer);
      };
    }

    const currentSettings = repository.getSettings();
    const docs = repository.getDocuments().filter((d) => d.status !== 'DRAFT');
    if (!currentSettings.autoBackupEnabled || docs.length === 0) return;

    const history = repository.getBackupHistory();
    const lastSuccess = history.find((b) => b.status === 'SUCCESS');
    const needsCatchUp =
      !lastSuccess ||
      Date.now() - new Date(lastSuccess.createdAt).getTime() > 24 * 60 * 60 * 1000;

    if (needsCatchUp) {
      const catchUpTimer = setTimeout(() => {
        repository.createBackup('CATCH_UP');
        refreshState();
      }, 0);
      return () => clearTimeout(catchUpTimer);
    }
  }, [electronMode, reloadElectronState]);

  const handleSaveSettings = (partial: Partial<ShopSettings>) => {
    if (electronMode) {
      setSettings((prev) => ({ ...prev, ...partial }));
      void createElectronRepository()
        .saveSettings(partial)
        .then((saved) => {
          if (saved) setSettings(saved);
        })
        .catch((err) => {
          showToast({
            variant: 'error',
            title: 'บันทึกการตั้งค่าลง SQLite ไม่สำเร็จ',
            description: err instanceof Error ? err.message : undefined
          });
        });
      return;
    }
    repository.saveSettings(partial);
    refreshState();
  };

  const handleCompleteFirstTimeSetup = (updated: Partial<ShopSettings>) => {
    const payload = { ...updated, firstTimeSetupCompleted: true };
    if (electronMode) {
      setSettings((prev) => ({ ...prev, ...payload }));
      void createElectronRepository()
        .saveSettings(payload)
        .then((saved) => {
          if (saved) setSettings(saved);
        })
        .catch((err) => {
          showToast({
            variant: 'error',
            title: 'บันทึกการตั้งค่าเริ่มต้นไม่สำเร็จ',
            description: err instanceof Error ? err.message : undefined
          });
        });
      setActiveTab('HOME');
      return;
    }
    repository.saveSettings(payload);
    refreshState();
    setActiveTab('HOME');
  };

  const handleSaveCustomer = async (
    cust: Omit<Customer, 'id' | 'createdAt' | 'updatedAt'> & { id?: string }
  ): Promise<Customer> => {
    const isEdit = Boolean(cust.id);
    if (electronMode) {
      try {
        const saved = await createElectronRepository().saveCustomer(cust);
        await reloadCustomersOnly();
        showToast({
          variant: 'success',
          title: isEdit ? THAI_FEEDBACK_MESSAGES.EDIT_SUCCESS : THAI_FEEDBACK_MESSAGES.ADD_SUCCESS,
        });
        return saved;
      } catch (err) {
        showToast({
          variant: 'error',
          title: THAI_FEEDBACK_MESSAGES.SAVE_FAILED,
          description: err instanceof Error ? err.message : undefined,
        });
        throw err;
      }
    }

    try {
      const saved = repository.saveCustomer(cust);
      refreshState();
      showToast({
        variant: 'success',
        title: isEdit ? THAI_FEEDBACK_MESSAGES.EDIT_SUCCESS : THAI_FEEDBACK_MESSAGES.ADD_SUCCESS,
      });
      return saved;
    } catch (err) {
      showToast({
        variant: 'error',
        title: THAI_FEEDBACK_MESSAGES.SAVE_FAILED,
        description: err instanceof Error ? err.message : undefined,
      });
      throw err;
    }
  };

  const handleDeleteCustomer = async (
    customerId: string
  ): Promise<{ ok: boolean; messageTh: string }> => {
    try {
      if (electronMode) {
        const res = await createElectronRepository().deleteCustomer(customerId);
        await reloadCustomersOnly();
        showToast({
          variant: res.ok ? 'success' : 'error',
          title: res.ok ? THAI_FEEDBACK_MESSAGES.DELETE_SUCCESS : THAI_FEEDBACK_MESSAGES.DELETE_FAILED,
        });
        return res;
      }
      const res = repository.deleteCustomer(customerId);
      refreshState();
      showToast({
        variant: res.ok ? 'success' : 'error',
        title: res.ok ? THAI_FEEDBACK_MESSAGES.DELETE_SUCCESS : THAI_FEEDBACK_MESSAGES.DELETE_FAILED,
      });
      return res;
    } catch (err) {
      showToast({
        variant: 'error',
        title: THAI_FEEDBACK_MESSAGES.DELETE_FAILED,
        description: err instanceof Error ? err.message : undefined,
      });
      return { ok: false, messageTh: THAI_FEEDBACK_MESSAGES.DELETE_FAILED };
    }
  };

  const handleMergeCustomers = async (
    primaryId: string,
    duplicateIds: string[]
  ): Promise<{ ok: boolean; messageTh: string }> => {
    try {
      if (electronMode) {
        const res = await createElectronRepository().mergeCustomers(primaryId, duplicateIds);
        await reloadCustomersOnly();
        showToast({ variant: 'success', title: THAI_FEEDBACK_MESSAGES.MERGE_SUCCESS });
        return res;
      }
      const res = repository.mergeCustomers(primaryId, duplicateIds);
      refreshState();
      showToast({ variant: 'success', title: THAI_FEEDBACK_MESSAGES.MERGE_SUCCESS });
      return res;
    } catch (err) {
      showToast({
        variant: 'error',
        title: THAI_FEEDBACK_MESSAGES.SAVE_FAILED,
        description: err instanceof Error ? err.message : undefined,
      });
      return { ok: false, messageTh: THAI_FEEDBACK_MESSAGES.SAVE_FAILED };
    }
  };

  const handleSaveSuggestion = async (
    input: SaveSuggestionInput
  ): Promise<SuggestionMutationResult> => {
    try {
      if (electronMode) {
        const res = await createElectronRepository().saveMasterSuggestion(input);
        if (res.ok) await reloadSuggestionsOnly();
        showToast({
          variant: res.ok ? 'success' : res.duplicateWith ? 'warning' : 'error',
          title: res.messageTh,
        });
        return res;
      }
      const res = repository.saveMasterSuggestion(input);
      if (res.ok) refreshState();
      showToast({
        variant: res.ok ? 'success' : res.duplicateWith ? 'warning' : 'error',
        title: res.messageTh,
      });
      return res;
    } catch (err) {
      showToast({
        variant: 'error',
        title: THAI_FEEDBACK_MESSAGES.SAVE_FAILED,
        description: err instanceof Error ? err.message : undefined,
      });
      return { ok: false, messageTh: THAI_FEEDBACK_MESSAGES.SAVE_FAILED };
    }
  };

  const handleRenameSuggestion = async (
    id: string,
    newValue: string,
    parentBrand?: string
  ): Promise<SuggestionMutationResult> => {
    try {
      if (electronMode) {
        const res = await createElectronRepository().renameMasterSuggestion(id, newValue, parentBrand);
        if (res.ok) await reloadSuggestionsOnly();
        showToast({
          variant: res.ok ? 'success' : res.duplicateWith ? 'warning' : 'error',
          title: res.messageTh,
        });
        return res;
      }
      const res = repository.renameMasterSuggestion(id, newValue, parentBrand);
      if (res.ok) refreshState();
      showToast({
        variant: res.ok ? 'success' : res.duplicateWith ? 'warning' : 'error',
        title: res.messageTh,
      });
      return res;
    } catch (err) {
      showToast({
        variant: 'error',
        title: THAI_FEEDBACK_MESSAGES.SAVE_FAILED,
        description: err instanceof Error ? err.message : undefined,
      });
      return { ok: false, messageTh: THAI_FEEDBACK_MESSAGES.SAVE_FAILED };
    }
  };

  const handleDeleteSuggestion = async (
    id: string
  ): Promise<{ ok: boolean; messageTh: string }> => {
    try {
      if (electronMode) {
        const res = await createElectronRepository().deleteMasterSuggestion(id);
        await reloadSuggestionsOnly();
        showToast({
          variant: res.ok ? 'success' : 'error',
          title: res.ok ? THAI_FEEDBACK_MESSAGES.DELETE_SUCCESS : THAI_FEEDBACK_MESSAGES.DELETE_FAILED,
        });
        return res;
      }
      const res = repository.deleteMasterSuggestion(id);
      refreshState();
      showToast({
        variant: res.ok ? 'success' : 'error',
        title: res.ok ? THAI_FEEDBACK_MESSAGES.DELETE_SUCCESS : THAI_FEEDBACK_MESSAGES.DELETE_FAILED,
      });
      return res;
    } catch (err) {
      showToast({
        variant: 'error',
        title: THAI_FEEDBACK_MESSAGES.DELETE_FAILED,
        description: err instanceof Error ? err.message : undefined,
      });
      return { ok: false, messageTh: THAI_FEEDBACK_MESSAGES.DELETE_FAILED };
    }
  };

  const handleMergeSuggestions = async (
    sourceId: string,
    targetId: string
  ): Promise<SuggestionMutationResult> => {
    try {
      if (electronMode) {
        const res = await createElectronRepository().mergeMasterSuggestions(sourceId, targetId);
        await reloadSuggestionsOnly();
        showToast({ variant: res.ok ? 'success' : 'error', title: res.messageTh });
        return res;
      }
      const res = repository.mergeMasterSuggestions(sourceId, targetId);
      refreshState();
      showToast({ variant: res.ok ? 'success' : 'error', title: res.messageTh });
      return res;
    } catch (err) {
      showToast({
        variant: 'error',
        title: THAI_FEEDBACK_MESSAGES.SAVE_FAILED,
        description: err instanceof Error ? err.message : undefined,
      });
      return { ok: false, messageTh: THAI_FEEDBACK_MESSAGES.SAVE_FAILED };
    }
  };

  const handleDeleteDraftDocument = async (draftId: string) => {
    try {
      if (electronMode) {
        await createElectronRepository().deleteDraftDocument(draftId);
        await reloadElectronState();
      } else {
        repository.deleteDraftDocument(draftId);
        refreshState();
      }
      showToast({ variant: 'success', title: THAI_FEEDBACK_MESSAGES.DELETE_SUCCESS });
    } catch (err) {
      showToast({
        variant: 'error',
        title: THAI_FEEDBACK_MESSAGES.DELETE_FAILED,
        description: err instanceof Error ? err.message : undefined,
      });
    }
  };

  const handleSaveDraft = (
    doc: FinancialDocument,
    options?: DocumentEditOptions
  ): FinancialDocument => {
    if (electronMode) {
      const nowIso = new Date().toISOString();
      const draftDoc: FinancialDocument = {
        ...doc,
        id: doc.id || `draft-${Date.now()}`,
        documentNumber:
          doc.documentNumber && doc.documentNumber.startsWith('DRAFT-')
            ? doc.documentNumber
            : `DRAFT-${Date.now().toString().slice(-6)}`,
        status: 'DRAFT',
        createdAt: doc.createdAt || nowIso,
        updatedAt: nowIso
      };
      setIsIssueFormDirty(false);
      void createElectronRepository()
        .saveDraftDocument(draftDoc, options)
        .then(() => reloadElectronState())
        .catch((err) => {
          showToast({
            variant: 'error',
            title: 'บันทึกฉบับร่างลง SQLite ไม่สำเร็จ',
            description: err instanceof Error ? err.message : undefined
          });
        });
      return draftDoc;
    }

    const saved = repository.saveDraftDocument(doc, options);
    refreshState();
    setIsIssueFormDirty(false);
    return saved;
  };

  const handleIssueDocument = async (
    payload: Omit<
      FinancialDocument,
      'id' | 'documentNumber' | 'status' | 'createdAt' | 'updatedAt'
    >,
    options?: ReplaceDocumentOptions
  ): Promise<FinancialDocument> => {
    if (electronMode) {
      const electronRepo = createElectronRepository();
      const sqliteCreated = await electronRepo.createDocument(payload, options);
      if (!sqliteCreated || !sqliteCreated.id || !sqliteCreated.documentNumber) {
        throw new Error('ไม่สามารถบันทึกเอกสารลงฐานข้อมูล SQLite ได้');
      }
      const verifiedSqlite = await electronRepo.verifyDocument(sqliteCreated.id);
      if (!verifiedSqlite?.exists) {
        throw new Error('ไม่สามารถตรวจสอบความถูกต้องของข้อมูลในฐานข้อมูล SQLite ได้');
      }
      await reloadElectronState();
      return sqliteCreated;
    }

    const created = repository.issueDocument(payload, options);
    refreshState();
    return created;
  };

  const handleVerifyDocumentSaved = async (saved: FinancialDocument): Promise<boolean> => {
    if (electronMode) {
      const electronRepo = createElectronRepository();
      const sqliteCheck = await electronRepo.verifyDocument(saved.id);
      return Boolean(sqliteCheck?.exists);
    }

    const existsLocal = repository
      .getDocuments()
      .some((d) => d.id === saved.id && d.documentNumber === saved.documentNumber);
    return existsLocal;
  };

  const handlePrintIssuedDocument = async (
    doc: FinancialDocument
  ): Promise<{ ok: boolean; error?: string }> => {
    const activeLayout = settings.printLayout || DEFAULT_PRINT_LAYOUT;
    const bridge = getElectronBridge();

    // Desktop Electron real print path via hidden BrowserWindow + webContents.print callback
    if (bridge?.printDocument) {
      const { buildPrintableDocumentHtml } = await import('./utils/printDocumentHtml');
      const htmlContent = buildPrintableDocumentHtml({
        document: doc,
        settings,
        copyMode: 'ORIGINAL',
        layout: activeLayout
      });
      const printRes = await bridge.printDocument({ htmlContent, printLayout: activeLayout });
      if (printRes.ok) {
        void handleRecordDocumentAuditEvent({
          documentId: doc.id,
          documentNumber: doc.documentNumber,
          action: 'PRINT',
          details: `พิมพ์เอกสาร ${doc.documentNumber} (${activeLayout})`
        });
      }
      return printRes;
    }

    // Browser Mode: open preview & ensure dedicated @media print portal mounted cleanly before window.print()
    setPreviewState({
      documents: [doc],
      initialLayout: activeLayout,
      initialCopyMode: 'ORIGINAL'
    });

    const waitForPrintPortalReady = async (): Promise<boolean> => {
      for (let attempt = 0; attempt < 25; attempt++) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        const host = document.getElementById('minitax-print-root');
        if (host && host.querySelector('.minitax-print-sheet')) {
          return true;
        }
      }
      return false;
    };

    const ready = await waitForPrintPortalReady();
    if (!ready) {
      return { ok: false, error: 'ไม่สามารถเตรียมหน้าเอกสารสำหรับสั่งพิมพ์ได้' };
    }

    if (typeof window.print !== 'function') {
      return { ok: false, error: 'เบราว์เซอร์ไม่รองรับฟังก์ชันการพิมพ์' };
    }

    try {
      window.print();
      void handleRecordDocumentAuditEvent({
        documentId: doc.id,
        documentNumber: doc.documentNumber,
        action: 'PRINT',
        details: `พิมพ์เอกสาร ${doc.documentNumber} (${activeLayout})`
      });
      return { ok: true };
    } catch (err) {
      return {
        ok: false,
        error: err instanceof Error ? err.message : 'ไม่สามารถเปิดหน้าต่างพิมพ์ของระบบได้'
      };
    }
  };

  const handleBulkPrintDocuments = async (
    selectedDocs: FinancialDocument[],
    layout: PrintLayoutMode,
    copyMode: 'ORIGINAL' | 'COPY'
  ) => {
    if (selectedDocs.length === 0) return;

    const bridge = getElectronBridge();
    if (bridge?.printDocument) {
      const { buildBulkPrintableDocumentHtml } = await import('./utils/printDocumentHtml');
      const htmlContent = buildBulkPrintableDocumentHtml({
        documents: selectedDocs,
        settings,
        copyMode,
        layout
      });
      const result = await bridge.printDocument({ htmlContent, printLayout: layout });
      if (!result.ok) {
        showToast({
          variant: 'warning',
          title: 'ไม่สามารถพิมพ์เอกสารที่เลือกได้',
          description: result.error
        });
      } else {
        for (const doc of selectedDocs) {
          void handleRecordDocumentAuditEvent({
            documentId: doc.id,
            documentNumber: doc.documentNumber,
            action: 'PRINT',
            details: `พิมพ์แบบกลุ่ม ${selectedDocs.length} เอกสาร (${layout}, ${copyMode})`
          });
        }
        showToast({
          variant: 'success',
          title: `ส่งคำสั่งพิมพ์ ${selectedDocs.length} เอกสารเรียบร้อยแล้ว`
        });
      }
      return;
    }

    setPreviewState({
      documents: selectedDocs,
      initialLayout: layout,
      initialCopyMode: copyMode
    });

    let portalReady = false;
    for (let attempt = 0; attempt < 30; attempt++) {
      await new Promise((resolve) => requestAnimationFrame(resolve));
      const host = document.getElementById('minitax-print-root');
      if (host && host.querySelector('.minitax-print-sheet')) {
        portalReady = true;
        break;
      }
    }

    if (!portalReady) {
      showToast({
        variant: 'warning',
        title: 'ไม่สามารถเตรียมเอกสารสำหรับพิมพ์ได้',
        description: 'คุณสามารถกดปุ่ม พิมพ์ ในหน้าตัวอย่างเอกสารได้อีกครั้ง'
      });
      return;
    }

    if (typeof window.print !== 'function') {
      showToast({
        variant: 'warning',
        title: 'เบราว์เซอร์ไม่รองรับคำสั่งพิมพ์โดยตรง',
        description: 'สามารถกดปุ่ม PDF รวมไฟล์ เพื่อนำไปพิมพ์แทนได้'
      });
      return;
    }

    try {
      window.print();
      for (const doc of selectedDocs) {
        void handleRecordDocumentAuditEvent({
          documentId: doc.id,
          documentNumber: doc.documentNumber,
          action: 'PRINT',
          details: `พิมพ์แบบกลุ่ม ${selectedDocs.length} เอกสาร (${layout}, ${copyMode})`
        });
      }
      showToast({
        variant: 'success',
        title: `เตรียมพิมพ์ ${selectedDocs.length} เอกสารเรียบร้อยแล้ว`
      });
    } catch (err) {
      showToast({
        variant: 'warning',
        title: 'ไม่สามารถเปิดหน้าต่างพิมพ์ของระบบได้',
        description: err instanceof Error ? err.message : undefined
      });
    }
  };

  const handleRecordDocumentAuditEvent = async (input: {
    documentId: string;
    documentNumber?: string;
    action: DocumentAuditAction;
    reason?: string;
    details?: string;
    previousValues?: Record<string, unknown> | null;
    newValues?: Record<string, unknown> | null;
    relatedDocumentId?: string;
  }) => {
    try {
      if (electronMode) {
        const entry = await createElectronRepository().recordDocumentAuditEvent(input);
        if (entry) {
          setAuditLogs((prev) => [entry, ...prev].slice(0, 1000));
        }
      } else {
        repository.recordDocumentAuditEvent(input);
        refreshState();
      }
    } catch {
      // Non-fatal audit logging failure on print/pdf UI feedback
    }
  };

  const handleCancelDocument = async (docId: string, reason: string, detail?: string) => {
    try {
      if (electronMode) {
        await createElectronRepository().cancelDocument(docId, reason, detail);
        await reloadElectronState();
      } else {
        repository.cancelDocument(docId, reason, detail);
        refreshState();
      }
      showToast({ variant: 'success', title: 'ยกเลิกเอกสารสำเร็จ' });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'ยกเลิกเอกสารไม่สำเร็จ',
        description: err instanceof Error ? err.message : undefined
      });
    }
  };

  const handleSoftDeleteDocument = async (docId: string, reason: string) => {
    try {
      if (electronMode) {
        await createElectronRepository().softDeleteDocument(docId, reason);
        await reloadElectronState();
      } else {
        repository.softDeleteDocument(docId, reason);
        refreshState();
      }
      showToast({
        variant: 'success',
        title: 'ลบเอกสาร (ซ่อนจากรายการปกติ) สำเร็จ',
        description: 'สามารถค้นหาและกู้คืนได้ที่ตัวกรองเอกสารที่ลบแล้ว'
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'ลบเอกสารไม่สำเร็จ',
        description: err instanceof Error ? err.message : undefined
      });
    }
  };

  const handleRestoreDocument = async (docId: string, reason: string) => {
    try {
      if (electronMode) {
        await createElectronRepository().restoreDocument(docId, reason);
        await reloadElectronState();
      } else {
        repository.restoreDocument(docId, reason);
        refreshState();
      }
      showToast({
        variant: 'success',
        title: 'กู้คืนเอกสารสำเร็จ',
        description: 'เอกสารกลับมาแสดงตามสถานะทางภาษีเดิมแล้ว'
      });
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'กู้คืนเอกสารไม่สำเร็จ',
        description: err instanceof Error ? err.message : undefined
      });
    }
  };

  const handleBulkCancelDocuments = async (
    docIds: string[],
    reason: string,
    detail?: string
  ): Promise<BulkDocumentActionResult | void> => {
    try {
      const res = electronMode
        ? await createElectronRepository().bulkCancelDocuments(docIds, reason, detail)
        : repository.bulkCancelDocuments(docIds, reason, detail);
      if (electronMode) await reloadElectronState();
      else refreshState();
      showToast({
        variant: res.succeededIds.length > 0 ? 'success' : 'warning',
        title: res.messageTh
      });
      return res;
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'ยกเลิกหลายเอกสารไม่สำเร็จ',
        description: err instanceof Error ? err.message : undefined
      });
    }
  };

  const handleBulkSoftDeleteDocuments = async (
    docIds: string[],
    reason: string
  ): Promise<BulkDocumentActionResult | void> => {
    try {
      const res = electronMode
        ? await createElectronRepository().bulkSoftDeleteDocuments(docIds, reason)
        : repository.bulkSoftDeleteDocuments(docIds, reason);
      if (electronMode) await reloadElectronState();
      else refreshState();
      showToast({
        variant: res.succeededIds.length > 0 ? 'success' : 'warning',
        title: res.messageTh
      });
      return res;
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'ลบหลายเอกสารไม่สำเร็จ',
        description: err instanceof Error ? err.message : undefined
      });
    }
  };

  const handleBulkRestoreDocuments = async (
    docIds: string[],
    reason: string
  ): Promise<BulkDocumentActionResult | void> => {
    try {
      const res = electronMode
        ? await createElectronRepository().bulkRestoreDocuments(docIds, reason)
        : repository.bulkRestoreDocuments(docIds, reason);
      if (electronMode) await reloadElectronState();
      else refreshState();
      showToast({
        variant: res.succeededIds.length > 0 ? 'success' : 'warning',
        title: res.messageTh
      });
      return res;
    } catch (err) {
      showToast({
        variant: 'error',
        title: 'กู้คืนหลายเอกสารไม่สำเร็จ',
        description: err instanceof Error ? err.message : undefined
      });
    }
  };

  const handleAddPurchaseVat = (
    record: Omit<PurchaseVatRecord, 'id' | 'createdAt'>
  ) => {
    if (electronMode) {
      void createElectronRepository()
        .savePurchaseVatRecord(record)
        .then((saved) => {
          if (!saved) return;
          setPurchaseVatRecords((prev) => {
            const idx = prev.findIndex((r) => r.id === saved.id);
            if (idx >= 0) {
              const next = [...prev];
              next[idx] = saved;
              return next;
            }
            return [saved, ...prev];
          });
        })
        .catch((err) => {
          showToast({
            variant: 'error',
            title: 'บันทึกภาษีซื้อลง SQLite ไม่สำเร็จ',
            description: err instanceof Error ? err.message : undefined
          });
        });
      return;
    }
    repository.savePurchaseVatRecord(record);
    refreshState();
  };

  const handleBackupNow = () => {
    if (electronMode) {
      void createElectronRepository()
        .runBackupNow()
        .then(() => reloadElectronState())
        .catch((err) => {
          showToast({
            variant: 'error',
            title: 'สำรองข้อมูล SQLite ไม่สำเร็จ',
            description: err instanceof Error ? err.message : undefined
          });
        });
      return;
    }

    const backupItem = repository.createBackup('MANUAL');
    const fullJsonState = repository.exportFullJsonState();
    refreshState();

    void import('./utils/exportEngine').then(({ downloadSystemBackupZip }) =>
      downloadSystemBackupZip({
        fileName: backupItem.fileName,
        manifest: backupItem.manifest,
        fullJsonState,
        settings: repository.getSettings(),
        documents: repository.getDocuments()
      })
    );
  };

  const handleRestoreBackupJson = async (jsonContent: string) => {
    if (electronMode) {
      await createElectronRepository().restoreBackupJson(jsonContent);
      await reloadElectronState();
      return;
    }
    repository.importFullJsonState(jsonContent, 'CURRENT');
    refreshState();
  };

  const handleRecordUpdateAttempt = (
    item: Omit<UpdateHistoryItem, 'id' | 'executedAt'>
  ) => {
    if (electronMode) {
      setUpdateHistory((prev) => [
        { ...item, id: `upd-${Date.now()}`, executedAt: new Date().toISOString() },
        ...prev
      ]);
      return;
    }
    repository.recordUpdateAttempt(item);
    refreshState();
  };

  const handleRefreshHealth = () => {
    if (electronMode) {
      void createElectronRepository()
        .getHealthReport()
        .then((electronHealth) => {
          if (electronHealth) setHealthReport(electronHealth);
        });
      return;
    }
    setHealthReport(repository.getHealthReport());
  };

  const handleRestartApp = async (): Promise<string | null> => {
    if (isElectronDesktop()) {
      await createElectronRepository().restartApp();
      return null;
    }
    return 'อยู่ในโหมดเบราว์เซอร์พรีวิว (บน Windows Desktop จะปิด SQLite อย่างปลอดภัยแล้วเปิดเฉพาะโปรแกรม MiniTax ใหม่โดยไม่รีสตาร์ทเครื่อง)';
  };

  const handleCreateRelatedDocument = (
    refDoc: FinancialDocument,
    mode: RelatedDocumentMode
  ) => {
    setRelationContext({
      mode,
      sourceDocument: refDoc
    });
    setActiveTab('ISSUE_BILL');
  };

  const handleSelectNavTab = (targetTab: MainMenuTab) => {
    if (targetTab === activeTab) return;
    if (activeTab === 'ISSUE_BILL' && isIssueFormDirty) {
      setPendingNavTab(targetTab);
      return;
    }
    if (targetTab !== 'ISSUE_BILL') {
      setRelationContext(null);
    }
    if (targetTab === 'SETTINGS' && electronMode && !startupHealthLoadedRef.current) {
      void handleRefreshHealth();
    }
    setActiveTab(targetTab);
  };

  // EXACTLY FIVE MAIN MENUS (หน้าหลัก, ออกบิล, ประวัติ, รายงาน, ตั้งค่า)
  const navItems: {
    id: MainMenuTab;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'HOME', label: 'หน้าหลัก', icon: Home },
    { id: 'ISSUE_BILL', label: 'ออกบิล', icon: FilePlus2 },
    { id: 'HISTORY', label: 'ประวัติ', icon: History },
    { id: 'REPORTS', label: 'รายงาน', icon: BarChart3 },
    { id: 'SETTINGS', label: 'ตั้งค่า', icon: Settings }
  ];

  const runtimeLabel: 'DEV' | 'Production' = electronMode ? 'Production' : 'DEV';
  const databaseHealthy = !desktopDbError;
  const databaseStatusLabel = desktopDbError
    ? 'SQLite ขัดข้อง'
    : isElectronLoading
    ? 'กำลังเชื่อมต่อ SQLite...'
    : electronMode
    ? 'ฐานข้อมูล SQLite ปกติ'
    : 'โหมดตัวอย่าง (Local)';

  return (
    <AppShell
      id="minitax-app-shell"
      hasActivePrintDoc={Boolean(previewState)}
      overlays={
        <>
          {/* First-Time 3-Step Setup Wizard */}
          {!isElectronLoading && !desktopDbError && !settings.firstTimeSetupCompleted && (
            <Suspense fallback={null}>
              <FirstTimeSetupWizard
                initialSettings={settings}
                onComplete={handleCompleteFirstTimeSetup}
              />
            </Suspense>
          )}

          {/* Shared Toast Notifications */}
          <ToastNotificationContainer toasts={toasts} onDismiss={dismissToast} />

          {/* Unsaved Changes Exit Guard when leaving ISSUE_BILL */}
          <UnsavedExitConfirmationDialog
            open={pendingNavTab !== null}
            onStay={() => setPendingNavTab(null)}
            onLeaveWithoutSaving={() => {
              const target = pendingNavTab;
              setPendingNavTab(null);
              setIsIssueFormDirty(false);
              if (target && target !== 'ISSUE_BILL') {
                setRelationContext(null);
              }
              if (target) {
                setActiveTab(target);
              }
            }}
          />

          {/* Print / PDF Preview Modal (Single or Bulk Documents) */}
          {previewState && (
            <Suspense fallback={null}>
              <A4DocumentPreviewModal
                documents={previewState.documents}
                settings={settings}
                initialLayout={previewState.initialLayout}
                initialCopyMode={previewState.initialCopyMode}
                onClose={() => setPreviewState(null)}
                onNotifyToast={showToast}
              />
            </Suspense>
          )}
        </>
      }
      sidebar={
        <Sidebar
          shopName={settings.shopName || 'MiniTax Lite'}
          subtitle="โปรแกรมออกใบกำกับภาษีมือถือ"
          items={navItems}
          activeId={activeTab}
          onSelect={handleSelectNavTab}
          appVersion={MINITAX_APP_VERSION}
          runtimeLabel={runtimeLabel}
          databaseStatusLabel={databaseStatusLabel}
          databaseHealthy={databaseHealthy}
        />
      }
      banner={
        desktopDbError ? (
          <div className="px-4 pt-4 md:px-6 md:pt-5 no-print">
            <Notification
              variant="error"
              title="ไม่สามารถเชื่อมต่อฐานข้อมูล SQLite ของระบบได้"
              description={`${desktopDbError} — ระบบไม่สลับไปใช้ข้อมูลชั่วคราวเพื่อป้องกันข้อมูลร้านค้าสูญหาย กรุณาตรวจสอบสิทธิ์โฟลเดอร์ Data\\ หรือเรียกใช้ Check_MiniTax.bat`}
            />
          </div>
        ) : undefined
      }
    >
      {activeTab === 'HOME' && (
        <DashboardView
          settings={settings}
          documents={documents}
          customers={customers}
          purchaseVatRecords={purchaseVatRecords}
          backupHistory={backupHistory}
          onNavigateToIssueDoc={() => {
            setRelationContext(null);
            setActiveTab('ISSUE_BILL');
          }}
          onNavigateToHistory={() => setActiveTab('HISTORY')}
          onNavigateToReports={() => setActiveTab('REPORTS')}
          onNavigateToBackupSettings={() => setActiveTab('SETTINGS')}
          onSelectDocumentForPreview={(doc) => setPreviewState({ documents: [doc] })}
        />
      )}

          {activeTab === 'ISSUE_BILL' && (
            <Suspense fallback={<LazyViewFallback />}>
              <DocumentIssuanceView
                settings={settings}
                customers={customers}
                masterSuggestions={masterSuggestions}
                existingDocuments={documents}
                initialRelationContext={relationContext}
                onClearRelationContext={() => setRelationContext(null)}
                onSaveCustomer={handleSaveCustomer}
                onDeleteCustomer={handleDeleteCustomer}
                onSaveSuggestion={handleSaveSuggestion}
                onRenameSuggestion={handleRenameSuggestion}
                onDeleteSuggestion={handleDeleteSuggestion}
                onMergeSuggestions={handleMergeSuggestions}
                onSaveDraft={handleSaveDraft}
                onIssueDocument={handleIssueDocument}
                onVerifyDocumentSaved={handleVerifyDocumentSaved}
                onPrintDocument={handlePrintIssuedDocument}
                onPreviewDocument={(doc) => setPreviewState({ documents: [doc] })}
                onDirtyChange={setIsIssueFormDirty}
                onShowToast={showToast}
                onUpdateToast={updateToast}
                onDismissToast={dismissToast}
              />
            </Suspense>
          )}

          {activeTab === 'HISTORY' && (
            <Suspense fallback={<LazyViewFallback />}>
              <DocumentHistoryView
                documents={documents}
                auditLogs={auditLogs}
                settings={settings}
                onViewDocument={(doc) => setPreviewState({ documents: [doc] })}
                onBulkPrintDocuments={handleBulkPrintDocuments}
                onCreateRelatedDocument={handleCreateRelatedDocument}
                onOpenDraftDocument={(draft) => handleCreateRelatedDocument(draft, 'EDIT_DRAFT')}
                onEditDocument={(doc) =>
                  handleCreateRelatedDocument(
                    doc,
                    doc.status === 'DRAFT' ? 'EDIT_DRAFT' : 'EDIT_ISSUED_CORRECTION'
                  )
                }
                onDeleteDraftDocument={handleDeleteDraftDocument}
                onCancelDocument={handleCancelDocument}
                onSoftDeleteDocument={handleSoftDeleteDocument}
                onRestoreDocument={handleRestoreDocument}
                onBulkCancelDocuments={handleBulkCancelDocuments}
                onBulkSoftDeleteDocuments={handleBulkSoftDeleteDocuments}
                onBulkRestoreDocuments={handleBulkRestoreDocuments}
                onRecordAuditEvent={handleRecordDocumentAuditEvent}
                onNotifyToast={showToast}
              />
            </Suspense>
          )}

          {activeTab === 'REPORTS' && (
            <Suspense fallback={<LazyViewFallback />}>
              <ReportsAndTaxView
                documents={documents}
                purchaseVatRecords={purchaseVatRecords}
                settings={settings}
                onAddPurchaseVat={handleAddPurchaseVat}
                onViewDocument={(doc) => setPreviewState({ documents: [doc] })}
              />
            </Suspense>
          )}

          {activeTab === 'SETTINGS' && (
            <Suspense fallback={<LazyViewFallback />}>
              <SettingsView
                settings={settings}
                documents={documents}
                customers={customers}
                masterSuggestions={masterSuggestions}
                purchaseVatRecords={purchaseVatRecords}
                auditLogs={auditLogs}
                backupHistory={backupHistory}
                updateHistory={updateHistory}
                rollbackCandidates={rollbackCandidates}
                healthReport={healthReport}
                onSaveCustomer={handleSaveCustomer}
                onDeleteCustomer={handleDeleteCustomer}
                onMergeCustomers={handleMergeCustomers}
                onSaveSuggestion={handleSaveSuggestion}
                onRenameSuggestion={handleRenameSuggestion}
                onDeleteSuggestion={handleDeleteSuggestion}
                onMergeSuggestions={handleMergeSuggestions}
                onSectionActivated={handleSettingsSectionActivated}
                onSaveSettings={handleSaveSettings}
                onBackupNow={handleBackupNow}
                onRestoreBackupJson={handleRestoreBackupJson}
                onRecordUpdateAttempt={handleRecordUpdateAttempt}
                onRunIntegrityCheck={async () => {
                  if (electronMode) {
                    const res = await createElectronRepository().runIntegrityCheck();
                    await reloadElectronState({ includeHealth: true });
                    return res;
                  }
                  return repository.runIntegrityCheck();
                }}
                onReconcileSequences={async () => {
                  if (electronMode) {
                    await createElectronRepository().reconcileSequences();
                    await reloadElectronState({ includeHealth: true });
                    return;
                  }
                  repository.reconcileSequences();
                }}
                onRefreshHealth={handleRefreshHealth}
                onRestartApp={handleRestartApp}
                onClearAllData={async () => {
                  if (electronMode) {
                    await createElectronRepository().clearAllData();
                    await reloadElectronState({ includeHealth: true });
                    return;
                  }
                  repository.clearAllData();
                  refreshState();
                }}
              />
            </Suspense>
          )}
        </AppShell>
  );
}

export default App;
