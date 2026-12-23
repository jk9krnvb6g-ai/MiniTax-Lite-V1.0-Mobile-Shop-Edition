# PERFORMANCE_AUDIT.md — MiniTax Lite V2.0

**Date:** 2026-12-23  
**Standard:** SAM-DEV V1.3  
**Policy:** FEATURE FREEZE (P0 Runtime Performance)  
**Application Version:** `2.0.0` (Build Revision `2.0.0-hotfix-unified-engine.1`)  
**Database Schema Version:** `4` (unchanged — safe `CREATE INDEX IF NOT EXISTS` only)

## 1. Root Causes Found & Exact Fixes Applied

### A. SQLite Query Plans & Missing Composite Indexes (P0)
- **Root Cause:** `EXPLAIN QUERY PLAN` on temp databases (100–100,000 docs) exposed:
  1. `SCAN dev` full-table scan on `device_identifiers` because `document_item_id` lacked an index.
  2. `USE TEMP B-TREE FOR ORDER BY` on `page50_issued` because `idx_documents_status_deleted` did not include sort columns `(issue_date DESC, created_at DESC)`.
  3. `period_agg_2026_12` used `idx_documents_status_deleted (status=?)` and ignored `tax_period`.
- **Fix:** Added 3 safe composite indexes in both `electron/schema.sql` and the fast-startup path of `electron/main.cjs` while preserving `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = ON`, `PRAGMA busy_timeout = 5000`, and Schema Version `4`:
  - `idx_device_identifiers_item_id` on `device_identifiers(document_item_id)`
  - `idx_documents_status_deleted_issue_created` on `documents(status, is_deleted, issue_date DESC, created_at DESC)`
  - `idx_documents_period_status` on `documents(tax_period, status, is_deleted)`

### B. Electron IPC Over-Fetching on Single-Entity Mutations (P0)
- **Root Cause:** `src/App.tsx` called full `reloadElectronState()` (dumping all documents, items, devices, customers, suggestions, purchase VAT, and 1,000 audit logs across IPC) even when saving a single shop setting, customer, product suggestion, purchase VAT row, or audit event.
- **Fix:**
  - Added targeted IPC handlers in `electron/main.cjs`, `electron/preload.cjs`, and `src/repositories/electronRepository.ts`:
    - `minitax:get-customers`
    - `minitax:get-purchase-vat`
    - `minitax:get-audit-logs`
    - `minitax:query-documents-page` (server-side SQLite pagination + SQL `COUNT`/`SUM` aggregation, limit capped 1–500)
    - `minitax:get-gpu-diagnostics` (read-only GPU feature status + RSS/heap memory metrics)
  - Updated `src/App.tsx` mutation handlers (`handleSaveSettings`, `handleCompleteFirstTimeSetup`, `handleSaveCustomer`, `handleDeleteCustomer`, `handleMergeCustomers`, `handleSaveSuggestion`, `handleRenameSuggestion`, `handleDeleteSuggestion`, `handleMergeSuggestions`, `handleRecordDocumentAuditEvent`, `handleAddPurchaseVat`) to apply direct state updates or targeted single-table reloads instead of dumping the full database.
  - Added opt-in software-rendering fallback when launched with `MINITAX_DISABLE_GPU=1` or `--disable-gpu`, without disabling hardware acceleration unconditionally.

### C. Eager Heavy-Engine Bundle Loading (P0)
- **Root Cause:** Static imports of `exportEngine.ts` (`exceljs` 929 kB + `jszip` 96 kB), `reportEngine.ts`, and `pdfEngine.ts` (pulled in by 8 UI files solely for `DOCUMENT_TYPE_LABELS_TH` and desktop capability checks) bloated the eager startup bundle and caused Vite `INEFFECTIVE_DYNAMIC_IMPORT` warnings.
- **Fix:**
  - Extracted zero-dependency `DOCUMENT_TYPE_LABELS_TH`, `PDF_DEV_BROWSER_LIMITATION_TH`, `isDesktopPdfEngineAvailable`, and `getPdfExportLimitationNoticeTh` into `src/utils/documentLabels.ts` (re-exported from `src/utils/pdfEngine.ts` for backwards compatibility).
  - Converted every UI usage of `exportEngine`, `reportEngine`, and `pdfEngine` across `DashboardView.tsx`, `DocumentDrilldownModal.tsx`, `DocumentHistoryView.tsx`, `DocumentIssuanceView.tsx`, `ReportsAndTaxView.tsx`, `PurchaseVatView.tsx`, `SettingsView.tsx`, `A4DocumentPreviewModal.tsx`, and `PrintableDocumentSheet.tsx` to dynamic `await import(...)`.
  - Verified zero static imports of `exportEngine`/`reportEngine`/`pdfEngine` remain anywhere in `src/App.tsx` or `src/components/`.

### D. Unbounded DOM Rendering, Input Lag & Recharts Animations (P0)
- **Root Cause:**
  - `DocumentHistoryView.tsx` rendered ALL `filteredDocuments.map(...)` with zero pagination.
  - `DocumentHistoryView.tsx` and `ReportsAndTaxView.tsx` filtered synchronously on every keystroke.
  - `DashboardView.tsx` ran Recharts entry animations on both `<Bar>` and `<Pie>` series during mount and period switches.
- **Fix:**
  - Created `src/hooks/useDebouncedValue.ts` (150ms debounce) and applied it to search filtering in `DocumentHistoryView.tsx` and `ReportsAndTaxView.tsx` while keeping input typing responsive at 0ms.
  - Added pagination (`25 / 50 / 100` rows per page) using existing `paginateItems` + `<Pagination>` in `DocumentHistoryView.tsx`, resetting to page 1 on filter changes while preserving "Select All Filtered" across all pages.
  - Disabled Recharts entry animations (`isAnimationActive={false}`) on `<Bar>` and `<Pie>` in `DashboardView.tsx`.

### E. Expensive CSS Filters & Timer Cleanup (P1)
- **Root Cause:**
  - `backdrop-blur-[1px]` in `src/components/ui/DesignSystem.tsx` and `backdrop-blur-[1.5px]` in `src/components/ui/InteractiveAnalytics.tsx`.
  - Broad `transition-all` classes in shared UI controls.
  - Untracked `setTimeout` calls in `src/components/SettingsView.tsx` and startup effect of `src/App.tsx`.
- **Fix:**
  - Removed all `backdrop-blur` classes across `src/` (replaced with crisp translucent scrim `bg-slate-900/65`).
  - Replaced `transition-all` in `DesignSystem.tsx` and `InteractiveAnalytics.tsx` with targeted `transition-colors` / `transition-transform`.
  - Added unmount cleanup for `savedBannerTimerRef` in `SettingsView.tsx` and startup `readyRaf` / `readyTimer` / `hydrateTimer` / `catchUpTimer` in `App.tsx`.

## 2. Scope & Design Lock Preservation
- Application Version kept at `2.0.0`.
- DB Schema kept at `v4` (no destructive migration, no reset).
- All 5 main menus, V2.0 colors, gradients, icons, typography, layouts, and popups preserved.
- Zero new business features added.
