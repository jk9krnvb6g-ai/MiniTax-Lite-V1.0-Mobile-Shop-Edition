# REGRESSION_TEST_REPORT.md — MiniTax Lite V2.0

**Date:** 2026-12-23  
**Standard:** SAM-DEV V1.3  
**Policy:** FEATURE FREEZE — Performance & Stability Verification  
**Version:** `2.0.0` (Build Revision `2.0.0-hotfix-unified-engine.1`, DB Schema `v4`)

## Summary

| Category | Status | Details |
|---|---|---|
| TypeScript Check (`npm run lint`) | **PASS** | 0 errors |
| Automated Test Suite (`npm test`) | **PASS** | **65 / 65 PASS** (0 fail, 0 skipped, ~3.77 s) |
| Production Frontend Build (`npm run build`) | **PASS** | `dist/` = 2.9 MB, built in 1.19 s, 0 Vite dynamic-import warnings |
| New Performance Regression Tests (`performance.test.ts`) | **PASS** | 3 / 3 PASS (labels, SQLite indexes/query plans, CSS/lazy-import/pagination/chart checks) |
| SQLite Durability Pragmas | **PASS** | `WAL`, `foreign_keys = ON`, `busy_timeout = 5000` unchanged |
| PowerShell UTF-8 BOM (`Tools/MiniTaxMaintenance.ps1`) | **PASS** | Verified `EF BB BF` |
| Static UI Heavy-Engine Imports | **PASS** | 0 remaining in `src/App.tsx` and `src/components/` |
| `backdrop-blur` in `src/` | **PASS** | 0 remaining |
| Ed25519 Signed Production Update ZIP | **BLOCKED** | No production Ed25519 private signing key configured in this environment |
| Vite Config Native Loader Warning | **WARNING** | `vite.config.ts` uses `__dirname` (future Vite major notice; does not affect build) |
| Windows x64 Portable EXE / Update ZIP Packaging | **NOT RUN** | Linux sandbox; no Windows runner available |
| Real Electron GUI / GPU / Scroll FPS / Printer / 60-min Soak | **NOT RUN** | Linux headless sandbox; no physical display, GPU, or printer |

## Verified Regression Coverage (65 / 65 PASS)
- `src/utils/finance.test.ts` — VAT math, Satang integer accuracy, Thai baht words, formatting
- `src/utils/maintenance.test.ts` — Migration safety, backup/restore integrity, rollback guards, Ed25519 tamper rejection
- `src/utils/issuanceWorkflow.test.ts` — Save/verify/print pipeline & idempotency
- `src/utils/printBulk.test.ts` — 5 A4 Portrait layouts, 2-docs-per-sheet planning, multi-page overflow, bulk PDF/ZIP
- `src/utils/hotfix05.test.ts` — Input validation & invoice layout refinement
- `src/utils/hotfix06.test.ts` — Smart data management & autocomplete
- `src/utils/hotfix062.test.ts` — Document editing, soft delete, restore, audit history
- `src/utils/v2Analytics.test.ts` — V2.0 analytics filters, KPI consistency, Report Page optimization, V1.1→V2.0 upgrade gate
- `src/utils/masterHotfix.test.ts` — Unified Thai HTML/PDF engine, 6-sheet ExcelJS workbook, 18-item Accountant ZIP, master data deletion safety
- `src/utils/performance.test.ts` — Composite indexes + `EXPLAIN QUERY PLAN` proof, zero `backdrop-blur`, zero static heavy-engine imports in UI, pagination/debounce in `DocumentHistoryView`, disabled Recharts entry animations in `DashboardView`
- `electron/electron.test.ts` — Electron SQLite schema, sequences, and IPC contract checks

## Production Release Status
**HOLD (Windows Verification & Signing Pending):** Code optimizations and all automated Linux/Node tests pass (65/65). Final production sign-off still requires:
1. Windows x64 Fast Portable build & GUI/GPU/printer/60-min soak run (currently **NOT RUN**).
2. Ed25519 production signing key configuration for Update ZIP (currently **BLOCKED**).
