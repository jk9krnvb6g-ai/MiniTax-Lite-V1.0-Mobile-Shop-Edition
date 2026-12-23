# PERFORMANCE_BASELINE.md — MiniTax Lite V2.0

**Date:** 2026-12-23  
**Version:** `2.0.0` (Build Revision `2.0.0-hotfix-unified-engine.1`, DB Schema `v4`)  
**Environment:** Linux x64 sandbox (`Node.js v22.24.0`, `better-sqlite3`, Vite `8.4.0`, TypeScript `5.9.3`)  
**Status Note:** Windows x64 Electron GUI / GPU / Hardware Acceleration / physical printer / 60-minute soak / Scroll FPS are marked **NOT RUN** in this sandbox — no values are fabricated.

## 1. Production Frontend Bundle Baseline (`npm run build`)
- Total `dist/`: **2.9 MB**
- Main entry chunk (`dist/assets/index-*.js`): **789.05 kB** (gzip `205.09 kB`)
- `vendor-exceljs-*.js`: **929.36 kB** (gzip `256.09 kB`) — **statically imported** by `DocumentDrilldownModal.tsx` (used in Dashboard & Reports), `ReportsAndTaxView.tsx`, `DocumentHistoryView.tsx`, `SettingsView.tsx`, and `PurchaseVatView.tsx`
- `vendor-jszip-*.js`: **95.90 kB** (gzip `28.47 kB`) — **statically imported** via `exportEngine.ts`
- `DashboardView.tsx`: **516+ lines** + Recharts `BarChart` / `PieChart` with default entry animations enabled
- `pdfEngine.ts`: statically imported across 8 UI files solely for the 30-line `DOCUMENT_TYPE_LABELS_TH` constant (causing Vite warning: `INEFFECTIVE_DYNAMIC_IMPORT` for `printDocumentHtml.ts` and `exportEngine.ts`)

## 2. React / UI / CSS Baseline Findings
- **`DocumentHistoryView.tsx:949`**: Renders ALL `filteredDocuments` via `.map()` with **no pagination** (unbounded DOM nodes at 1,000–100,000 documents).
- **`src/App.tsx`**: **26 call sites** invoke `reloadElectronState()`, dumping the entire SQLite database (`documents` + `document_items` + `device_identifiers` + `customers` + `master_suggestions` + `purchase_vat` + 1,000 `audit_logs`) across Electron IPC even when saving a single shop setting, customer, or product suggestion.
- **Backdrop Blur / Expensive Compositing**:
  - `src/components/ui/DesignSystem.tsx:605`: `backdrop-blur-[1px]`
  - `src/components/ui/InteractiveAnalytics.tsx:639`: `backdrop-blur-[1.5px]`
  - Multiple `transition-all` classes across `DesignSystem.tsx`, `InteractiveAnalytics.tsx`, `DashboardView.tsx`, `DocumentHistoryView.tsx`, `ReportsAndTaxView.tsx`, `ToastNotification.tsx`
- **Search Inputs**: `DocumentHistoryView.tsx` and `ReportsAndTaxView.tsx` filter synchronously on every keystroke without debouncing.
- **Timers**: `src/components/SettingsView.tsx:227` creates an untracked `setTimeout` without unmount cleanup.

## 3. SQLite Scale Benchmark Baseline (Temp DB in `/tmp`, Production DB Untouched)

| Docs | DB Size | `startup150_dev_join` (Median / P95) | `page50_issued` (Median / P95) | `period_agg_2026_12` (Median / P95) | `select_all_docs` (Median / P95) |
|---:|---:|---:|---:|---:|---:|
| 100 | < 0.5 MB | 0.23 ms / 0.50 ms | 0.10 ms / 0.26 ms | 0.02 ms / 0.14 ms | 0.67 ms / 1.23 ms |
| 1,000 | < 1.5 MB | 0.83 ms / 2.01 ms | 0.43 ms / 0.79 ms | 0.16 ms / 0.36 ms | 6.58 ms / 7.48 ms |
| 10,000 | 9.83 MB | 4.71 ms / 6.03 ms | 2.98 ms / 5.64 ms | 1.60 ms / 1.85 ms | 79.82 ms / 98.52 ms |
| 50,000 | 49.36 MB | 31.59 ms / 57.02 ms | 31.12 ms / 49.50 ms | 23.69 ms / 24.49 ms | NOT RUN (>10k cap) |
| 100,000 | 99.23 MB | **71.45 ms / 73.73 ms** | **60.19 ms / 64.85 ms** | **47.04 ms / 48.80 ms** | NOT RUN (>10k cap) |

### Root-Cause `EXPLAIN QUERY PLAN` Evidence (10,000 rows)
1. **`startup150_dev_join`**: `SCAN dev` — **FULL TABLE SCAN** of `device_identifiers` because there is **NO index on `device_identifiers(document_item_id)`**.
2. **`page50_issued`**: `SEARCH documents USING INDEX idx_documents_status_deleted (status=? AND is_deleted=?)` + **`USE TEMP B-TREE FOR ORDER BY`** — sorts all matching rows in memory because composite index does not include `(issue_date DESC, created_at DESC)`.
3. **`period_agg_2026_12`**: `SEARCH documents USING INDEX idx_documents_status_deleted (status=?)` — ignores `tax_period` filter and scans nearly the entire table because there is no `(tax_period, status, is_deleted)` composite index.

## 4. Metrics Not Measurable in Linux Headless Sandbox
| Metric | Status |
|---|---|
| Electron Startup Duration / Time to Interactive (Windows x64) | NOT RUN |
| CPU Usage / GPU Usage / GPU Process Status (Windows x64) | NOT RUN |
| Scroll FPS (60 Hz Windows display) | NOT RUN |
| Real Electron Hardware Acceleration Enabled vs Disabled | NOT RUN |
| React Profiler Commit Duration / Input Latency (GUI) | NOT RUN |
| 60-minute Continuous Soak / Memory Growth | NOT RUN |
